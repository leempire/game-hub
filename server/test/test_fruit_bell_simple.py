import random

import pytest

from app.game import fruit_bell_simple as simple
from app.persistence import dumps_state, loads_state


PLAYERS = [17, 29, 41, 53]
FRUITS = {"lemon", "pear", "peach", "pineapple"}


def _game(pace="standard", players=PLAYERS, rng=None):
    return simple.create_game(players, "round", pace, rng or random.Random(8))


def _expire(state):
    state["now_ms"] = state["deadline_ms"]
    assert simple.expire(state)
    return simple.view(state, PLAYERS[0])


def _open_first(state, count):
    fruit = simple.view(state, PLAYERS[0])["order"]["fruit"]
    other = next(key for key in ("pear", "lemon") if key != fruit)
    state["sequence"][0] = [{"fruit": fruit, "count": count}] + [
        {"fruit": other, "count": value} for value in (1, 2, 3)
    ]
    return _expire(state)["reveal_id"]


def _rows(state):
    return {row["id"]: row for row in simple.snapshot(state)["scores"]}


def test_first_hit_opens_a_private_hundred_millisecond_tie_window():
    state = _game()
    reveal_id = _open_first(state, count=3)
    state["now_ms"] += 210
    peer = simple.view(state, 29)
    assert simple.ring(state, 17, reveal_id) == "recorded"
    assert simple.view(state, 29) == peer
    assert simple.view(state, 17)["submitted"]
    assert not simple.view(state, 17)["can_ring"]
    assert not simple.view(state, 17)["last_result"]
    assert _rows(state)[17]["score"] == 0

    with pytest.raises(simple.ActionError) as duplicate:
        simple.ring(state, 17, reveal_id)
    assert duplicate.value.status == "taken"
    state["now_ms"] += 99
    assert not simple.expire(state)
    assert simple.ring(state, 29, reveal_id) == "recorded"
    state["now_ms"] += 1
    with pytest.raises(simple.ActionError):
        simple.ring(state, 41, reveal_id)
    assert simple.expire(state)

    assert simple.view(state, 41)["last_result"] == {
        "reveal_id": reveal_id, "kind": "scored", "actual_count": 3,
        "winners": [17, 29], "wrong": [],
    }
    scores = _rows(state)
    assert [scores[uid]["score"] for uid in PLAYERS] == [1, 1, 0, 0]
    assert [scores[uid]["correct"] for uid in PLAYERS] == [1, 1, 0, 0]


def test_late_correct_ring_cannot_extend_the_nominal_deadline():
    state = _game()
    reveal_id = _open_first(state, count=3)
    deadline = state["deadline_ms"]
    state["now_ms"] = deadline - 40
    simple.ring(state, 17, reveal_id)
    assert state["deadline_ms"] == deadline
    state["now_ms"] = deadline - 1
    simple.ring(state, 29, reveal_id)
    state["now_ms"] = deadline
    with pytest.raises(simple.ActionError):
        simple.ring(state, 41, reveal_id)
    assert simple.expire(state)
    assert simple.view(state, 41)["last_result"]["winners"] == [17, 29]


def test_wrong_rings_settle_to_negative_points_at_nominal_deadline():
    state = _game()
    reveal_id = _open_first(state, count=2)
    deadline = state["deadline_ms"]
    simple.ring(state, 29, reveal_id)
    simple.ring(state, 41, reveal_id)
    assert state["deadline_ms"] == deadline
    assert [row["score"] for row in _rows(state).values()] == [0, 0, 0, 0]

    view = _expire(state)
    assert view["last_result"] == {
        "reveal_id": reveal_id, "kind": "scored", "actual_count": 2,
        "winners": [], "wrong": [29, 41],
    }
    assert _rows(state)[29] == {
        "id": 29, "score": -1, "correct": 0, "wrong": 1,
        "rank": None, "forfeited": False,
    }


def test_invalid_rings_do_not_change_an_open_beat():
    state = _game()
    reveal_id = _open_first(state, count=3)
    before = dumps_state(state)
    for uid, attempt, status in (
        (17, reveal_id - 1, "stale"), (17, str(reveal_id), "stale"),
        (17, True, "stale"), (999, reveal_id, "unavailable"),
    ):
        with pytest.raises(simple.ActionError) as invalid:
            simple.ring(state, uid, attempt)
        assert invalid.value.status == status
    assert dumps_state(state) == before


class RepeatedCardRandom(random.Random):
    def choices(self, population, weights=None, *, cum_weights=None, k=1):
        return [population[0]] * k


@pytest.mark.parametrize("rng", [random.Random(24), RepeatedCardRandom(24)])
def test_all_thirty_beats_obey_the_fruit_order_quotas_and_change_one_slot(rng):
    state = _game(rng=rng)
    previous = [None] * 4
    orders = []
    for index, target in enumerate((3, 4, 5), start=1):
        preview = simple.view(state, 17)
        assert preview["phase"] == "preview"
        assert preview["order"]["index"] == index
        assert preview["order"]["target"] == target
        fruit = preview["order"]["fruit"]
        orders.append(fruit)
        hits = []
        near_misses = 0
        for beat in range(10):
            view = _expire(state)
            assert view["beat_index"] == (index - 1) * 10 + beat + 1
            assert view["phase"] == "open"
            slots = view["slots"]
            assert len(slots) == 4
            assert all(card["fruit"] in FRUITS and 1 <= card["count"] <= 3 for card in slots)
            changed = [i for i in range(4) if previous[i] != slots[i]]
            if view["beat_index"] == 1:
                assert changed == list(range(4))
                assert view["changed_slot"] is None
            else:
                assert changed == [view["changed_slot"]]
            previous = slots
            actual = sum(card["count"] for card in slots if card["fruit"] == fruit)
            if actual == target:
                hits.append(beat)
            elif abs(actual - target) == 1:
                near_misses += 1
            assert _expire(state)["last_result"]["actual_count"] == actual
        assert 2 <= len(hits) <= 4
        assert near_misses >= 2
        assert all(right - left >= 2 for left, right in zip(hits, hits[1:]))
        boundaries = [-1, *hits, 10]
        assert all(right - left <= 6 for left, right in zip(boundaries, boundaries[1:]))
        _expire(state)

    assert len(set(orders)) == 3
    assert simple.view(state, 17)["finished"]
    assert simple.view(state, 17)["winner"] == "draw"
    assert state["deadline_ms"] is None
    assert [row["rank"] for row in _rows(state).values()] == [1, 1, 1, 1]


@pytest.mark.parametrize("pace,durations", [("standard", (1500, 2000, 800)), ("relaxed", (2500, 3200, 1100))])
def test_pace_controls_preview_open_and_review_durations(pace, durations):
    state = _game(pace=pace)
    assert simple.view(state, 17)["remaining_ms"] == durations[0]
    assert _expire(state)["remaining_ms"] == durations[1]
    assert _expire(state)["remaining_ms"] == durations[2]


def test_resume_voids_an_unsealed_open_beat_exactly_once():
    state = _game()
    first = _open_first(state, count=3)
    simple.ring(state, 17, first)
    simple.pause(state)
    state = loads_state(dumps_state(state))
    assert not simple.expire(state)
    assert not simple.view(state, 29)["can_ring"]

    simple.resume(state)
    resumed = simple.view(state, 17)
    assert resumed["beat_index"] == 2
    assert resumed["reveal_id"] != first
    assert resumed["last_result"] == {
        "reveal_id": first, "kind": "void", "actual_count": None, "winners": [], "wrong": [],
    }
    assert resumed["can_ring"]
    assert not resumed["submitted"]
    assert _rows(state)[17]["score"] == 0
    simple.resume(state)
    assert simple.view(state, 17) == resumed


def test_resume_preserves_a_sealed_review_and_its_score():
    state = _game()
    reveal_id = _open_first(state, count=3)
    simple.ring(state, 17, reveal_id)
    _expire(state)
    state["now_ms"] += 135
    simple.pause(state)
    simple.resume(state)
    view = simple.view(state, 17)
    assert view["phase"] == "review"
    assert view["remaining_ms"] == 665
    assert view["last_result"]["winners"] == [17]
    assert _rows(state)[17]["score"] == 1


@pytest.mark.parametrize("last_beat", [10, 30])
def test_resume_at_order_boundary_previews_or_finishes(last_beat):
    state = _game()
    _open_first(state, count=3)
    simple.ring(state, 17, state["reveal_id"])
    while state["beat_index"] < last_beat:
        _expire(state)
    simple.ring(state, 29, state["reveal_id"])
    simple.pause(state)
    simple.resume(state)
    view = simple.view(state, 29)
    assert view["beat_index"] == last_beat
    assert view["phase"] == ("finished" if last_beat == 30 else "preview")
    assert view["order"]["index"] == (3 if last_beat == 30 else 2)
    assert _rows(state)[17]["score"] == 1
    assert _rows(state)[29]["score"] == 0
    if last_beat == 30:
        assert view["winner"] == 17


def test_forfeit_during_continuing_match_preserves_already_accepted_rings():
    state = _game()
    reveal_id = _open_first(state, count=3)
    simple.ring(state, 17, reveal_id)
    assert simple.forfeit(state, 17, "leave")
    assert not simple.view(state, 17)["can_ring"]
    second = state["deadline_ms"] - 1
    state["now_ms"] = second
    simple.ring(state, 29, reveal_id)
    assert _expire(state)["last_result"]["winners"] == [17, 29]
    simple.finish(state, "leave")
    assert _rows(state)[17]["score"] == 1
    assert _rows(state)[17]["rank"] is None
    assert _rows(state)[17]["forfeited"]
    assert _rows(state)[29]["rank"] == 1
    assert simple.view(state, 29)["winner"] == 29


def test_last_remaining_seat_wins_without_settling_an_open_beat():
    state = _game(players=[17, 29])
    reveal_id = _open_first(state, count=3)
    simple.ring(state, 17, reveal_id)
    assert simple.forfeit(state, 29, "leave")
    assert not simple.forfeit(state, 29, "leave")
    assert simple.view(state, 17)["winner"] == 17
    assert _rows(state)[17]["score"] == 0


def test_public_view_and_snapshot_detach_nested_containers():
    state = _game()
    reveal_id = _open_first(state, count=3)
    open_view = simple.view(state, 17)
    hidden = {"orders", "sequence", "submissions", "deadline_ms", "nominal_deadline_ms"}
    assert hidden.isdisjoint(open_view)
    open_view["slots"][0]["count"] = 0
    open_view["order"]["target"] = 0
    open_view["scores"][0]["score"] = 30
    assert simple.ring(state, 17, reveal_id) == "recorded"
    result_view = _expire(state)
    result_view["last_result"]["winners"].clear()
    summary = simple.snapshot(state)
    summary["scores"][0]["score"] = 30
    assert simple.view(state, 17)["last_result"]["winners"] == [17]
    assert _rows(state)[17]["score"] == 1
