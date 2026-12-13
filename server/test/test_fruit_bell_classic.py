import json
from collections import Counter
from copy import deepcopy

import pytest

from app.game import fruit_bell as classic


class FixedDeal:
    def shuffle(self, deck):
        pass

    def choice(self, seats):
        return seats[0]


def card(fruit, count):
    return {"fruit": fruit, "count": count}


def arranged(*piles, pace="standard", pot=()):
    state = classic.create_game(list(range(1, len(piles) + 1)), "test", pace, FixedDeal())
    for uid, (dark, opened) in enumerate(piles, 1):
        state["piles"][uid].update(dark=list(dark), open=list(opened))
    state["pot"] = list(pot)
    return state


def flip(state):
    uid = state["next_flipper"]
    classic.flip(state, uid, state["turn_id"])


def ring(state, uid):
    return classic.ring(state, uid, state["reveal_id"])


def expire_at(state, now):
    state["now_ms"] = now
    return classic.expire(state)


def cards_in_play(state):
    cards = [card for pile in state["piles"].values() for stack in pile.values()
             for card in stack] + state["pot"]
    return Counter((card["fruit"], card["count"]) for card in cards)


@pytest.mark.parametrize("player_count", range(2, 7))
def test_deal_uses_the_fixed_60_card_distribution(player_count):
    uids = list(range(1, player_count + 1))
    state = classic.create_game(uids, "deal", "standard", FixedDeal())
    assert cards_in_play(state) == Counter({
        (fruit, count): copies
        for fruit in ("lemon", "pear", "peach", "pineapple", "cherry")
        for count, copies in enumerate((4, 3, 2, 2, 1), 1)
    })
    public = classic.view(state, 1)
    assert [seat["dark_count"] for seat in public["seats"]] == [60 // player_count] * player_count
    assert [seat["top"] for seat in public["seats"]] == [None] * player_count
    assert public["next_flipper"] == 1 and public["can_flip"] and not public["can_ring"]
    assert '"fruit":' not in json.dumps(public)
    assert '"fruit":' not in json.dumps(classic.snapshot(state))


def test_first_correct_ring_takes_all_stacks_once_in_clockwise_order():
    pineapple = card("pineapple", 1)
    lemon1, lemon2, lemon3 = (card("lemon", amount) for amount in (1, 2, 3))
    peach, pear = card("peach", 4), card("pear", 5)
    cherry1, cherry2 = card("cherry", 1), card("cherry", 2)
    state = arranged(([lemon3, cherry2], [peach, lemon1]),
                     ([cherry2], [pineapple, lemon2]), ([peach], [pear]), pot=[cherry1])
    original = cards_in_play(state)
    flip(state)
    observed = classic.view(state, 2)
    assert observed["last_result"] is None and observed["can_ring"]

    assert ring(state, 2) == "applied"
    with pytest.raises(classic.ActionError) as rejected:
        ring(state, 3)
    assert rejected.value.status == "taken"
    assert state["piles"][2]["dark"] == [cherry2, pineapple, lemon2, pear, peach, lemon1, lemon3, cherry1]
    assert cards_in_play(state) == original
    result = classic.view(state, 2)["last_result"]
    assert result == {"reveal_id": observed["reveal_id"], "kind": "correct", "actor_id": 2,
                      "cards_won": 7, "matching_fruits": ["lemon", "pear"],
                      "fruit_counts": {"lemon": 5, "pear": 5}, "penalized_to": [], "eliminated": False}
    result["matching_fruits"].clear()
    result["fruit_counts"].clear()
    observed["seats"][0]["top"]["count"] = 99
    intact = classic.view(state, 2)["last_result"]
    assert intact["matching_fruits"] == ["lemon", "pear"]
    assert intact["fruit_counts"] == {"lemon": 5, "pear": 5}
    assert cards_in_play(state) == original
    assert expire_at(state, 700)
    assert classic.view(state, 2)["can_flip"]


def test_covering_a_top_card_can_turn_six_into_five():
    lemon2, lemon3, lemon4 = (card("lemon", amount) for amount in (2, 3, 4))
    state = arranged(([lemon4, lemon3], []), ([lemon2], []))
    flip(state)
    assert expire_at(state, 1100)
    flip(state)
    early = deepcopy(state)
    assert ring(early, 1) == "applied"
    wrong = classic.view(early, 1)["last_result"]
    assert wrong["kind"] == "wrong" and wrong["fruit_counts"] == {"lemon": 6}
    assert expire_at(state, 2200)
    flip(state)
    assert ring(state, 2) == "applied"
    assert classic.view(state, 2)["last_result"]["matching_fruits"] == ["lemon"]


def test_exact_wrong_penalty_deals_clockwise_and_eliminates_empty_seat():
    lemon, pear, peach, cherry = (card(fruit, 1) for fruit in ("lemon", "pear", "peach", "cherry"))
    state = arranged(([lemon, lemon], []), ([lemon], []), ([lemon], []), ([pear, peach, cherry], []))
    original = cards_in_play(state)
    flip(state)
    assert ring(state, 4) == "applied"
    assert [state["piles"][uid]["dark"][-1] for uid in (1, 2, 3)] == [pear, peach, cherry]
    public = classic.view(state, 4)
    assert public["last_result"]["penalized_to"] == [1, 2, 3]
    assert public["last_result"]["eliminated"]
    assert public["seats"][3]["eliminated"] and not public["can_ring"]
    assert public["pot_count"] == 0 and cards_in_play(state) == original
    assert expire_at(state, 700)
    assert classic.view(state, 2)["can_flip"]


def test_unaffordable_penalty_moves_visible_then_hidden_cards_to_collectable_pot():
    lemon1, lemon4 = card("lemon", 1), card("lemon", 4)
    pear, peach, cherry = card("pear", 2), card("peach", 1), card("cherry", 3)
    state = arranged(([lemon1, pear], []), ([lemon4, pear], []),
                     ([peach], [pear, cherry]), ([pear], []), pot=[peach])
    original = cards_in_play(state)
    flip(state)
    assert ring(state, 3) == "applied"
    public = classic.view(state, 1)
    assert public["pot_count"] == 4
    assert public["last_result"]["penalized_to"] == [] and public["last_result"]["eliminated"]
    assert cards_in_play(state) == original
    assert expire_at(state, 700)
    flip(state)
    assert ring(state, 2) == "applied"
    assert classic.view(state, 2)["pot_count"] == 0
    assert state["piles"][2]["dark"] == [pear, lemon4, lemon1, peach, pear, cherry, peach]
    assert cards_in_play(state) == original


def test_darkless_flipper_can_ring_to_restore_their_stack_and_open_finale():
    lemon, pear = card("lemon", 5), card("pear", 1)
    state = arranged(([lemon], []), ([pear, pear], []))
    flip(state)
    public = classic.view(state, 1)
    assert public["next_flipper"] == 2 and public["can_ring"]
    assert public["finale_rings_left"] == 2
    assert ring(state, 1) == "applied"
    assert classic.view(state, 1)["finale_rings_left"] == 1
    assert expire_at(state, 700)
    assert classic.view(state, 1)["can_flip"]


def test_the_ring_that_leaves_two_seats_does_not_spend_a_finale_ring():
    a = [card("lemon", 1), card("pear", 5), card("lemon", 2), card("lemon", 3)]
    b = [card("pear", 1), card("pear", 2), card("cherry", 1), card("cherry", 2)]
    state = arranged((a, []), (b, []), ([card("pineapple", 1)], []))
    flip(state)
    ring(state, 3)
    assert classic.view(state, 1)["finale_rings_left"] == 2
    assert expire_at(state, 700)
    flip(state)
    ring(state, 1)
    assert classic.view(state, 1)["finale_rings_left"] == 1
    assert expire_at(state, 1400)
    flip(state)
    ring(state, 2)
    public = classic.view(state, 1)
    assert public["finale_rings_left"] == 0
    assert public["finished"] and public["reason"] == "finale" and public["winner"] == "draw"
    assert [row["rank"] for row in public["scores"]] == [1, 1, 3]


def test_only_dark_stack_can_flip_again_then_no_dark_window_survives_forfeit_and_resume():
    pear, peach, cherry, pineapple = (card(fruit, 1) for fruit in ("pear", "peach", "cherry", "pineapple"))
    state = arranged(([pear, pear], []), ([], [peach]), ([], [cherry]), ([], [pineapple]), pace="relaxed")
    flip(state)
    assert classic.view(state, 1)["next_flipper"] == 1
    assert expire_at(state, 1800)
    flip(state)
    assert classic.view(state, 1)["remaining_ms"] == 4500
    assert not expire_at(state, 2300)
    old_reveal = state["reveal_id"]
    assert classic.forfeit(state, 2, "left")
    assert classic.view(state, 1)["remaining_ms"] == 4000
    assert state["reveal_id"] != old_reveal
    assert classic.pause(state)
    assert not classic.view(state, 1)["can_ring"]
    assert classic.resume(state)
    assert classic.view(state, 1)["remaining_ms"] == 4000
    assert not expire_at(state, 6299)
    assert classic.view(state, 1)["can_ring"]
    state["now_ms"] = 6300
    with pytest.raises(ValueError):
        ring(state, 1)
    assert classic.expire(state)
    final = classic.snapshot(state)
    assert final["winner"] == 1 and final["reason"] == "exhausted" and final["pot_count"] == 1
    assert [(row["card_count"], row["rank"], row["forfeited"]) for row in final["scores"]] == [
        (2, 1, False), (1, None, True), (1, 2, False), (1, 2, False),
    ]


def test_a_valid_ring_in_the_no_dark_window_ranks_simultaneously_eliminated_seats():
    state = arranged(([card("lemon", 5)], []), ([], [card("pear", 2)]), ([], [card("cherry", 2)]))
    flip(state)
    assert classic.view(state, 1)["remaining_ms"] == 3000
    assert ring(state, 1) == "applied"
    final = classic.view(state, 1)
    assert final["finished"] and final["winner"] == 1
    assert [row["rank"] for row in final["scores"]] == [1, 2, 2]
    assert [row["eliminated"] for row in final["scores"]] == [False, True, True]


def test_observation_unlock_offline_reconnect_and_due_flip_do_not_reuse_ids():
    state = classic.create_game([1, 2, 3], "timing", "standard", FixedDeal())
    initial_turn = state["turn_id"]
    flip(state)
    turn, reveal = state["turn_id"], state["reveal_id"]
    with pytest.raises(classic.ActionError) as rejected:
        classic.flip(state, 2, initial_turn)
    assert rejected.value.status == "stale"
    assert not expire_at(state, 1099)
    with pytest.raises(classic.ActionError) as rejected:
        classic.flip(state, 2, turn)
    assert rejected.value.status == "unavailable"
    assert expire_at(state, 1100)
    assert classic.view(state, 2)["can_flip"] and state["deadline_ms"] == 9100
    state["now_ms"] = 1300
    classic.set_flipper_offline(state, True)
    assert state["deadline_ms"] == 3300
    state["now_ms"] = 3299
    classic.set_flipper_offline(state, False)
    assert classic.view(state, 2)["can_flip"] and state["deadline_ms"] == 9100
    state["now_ms"] = 9100
    with pytest.raises(ValueError):
        classic.flip(state, 2, turn)
    assert classic.expire(state)
    assert classic.view(state, 1)["last_revealed"] == 2
    assert classic.view(state, 1)["last_flip_reason"] == "timeout"
    with pytest.raises(classic.ActionError) as rejected:
        classic.ring(state, 1, reveal)
    assert rejected.value.status == "stale"
    assert sum(cards_in_play(state).values()) == 60


def test_offline_auto_flip_counts_two_seconds_after_unlock():
    state = classic.create_game([1, 2, 3], "offline", "standard", FixedDeal())
    flip(state)
    assert not expire_at(state, 500)
    classic.set_flipper_offline(state, True)
    assert expire_at(state, 1100)
    assert state["deadline_ms"] == 3100
    assert not expire_at(state, 3099)
    assert expire_at(state, 3100)
    assert classic.view(state, 1)["last_flip_reason"] == "offline"
    assert expire_at(state, 4200)
    flip(state)
    assert classic.view(state, 1)["last_flip_reason"] is None


def test_forfeit_refreshes_changed_face_and_credits_its_first_finale_ring():
    lemon2, lemon3, pear = card("lemon", 2), card("lemon", 3), card("pear", 1)
    state = arranged(([lemon2, pear], []), ([pear], [pear]), ([pear], [lemon3]))
    flip(state)
    turn, reveal = state["turn_id"], state["reveal_id"]
    state["now_ms"] = 900
    assert classic.forfeit(state, 2, "left")
    public = classic.view(state, 3)
    assert public["next_flipper"] == 3 and public["flip_in_ms"] == 1100
    assert public["finale_rings_left"] == 2
    assert public["reveal_id"] != reveal and public["turn_id"] != turn
    ring(state, 3)
    assert classic.view(state, 3)["finale_rings_left"] == 1


def test_resume_reissues_open_face_keeps_remaining_flip_time_and_never_repays_result():
    lemon, pear = card("lemon", 5), card("pear", 1)
    state = arranged(([lemon, pear], []), ([pear], []))
    flip(state)
    old_reveal, old_turn = state["reveal_id"], state["turn_id"]
    assert expire_at(state, 1100)
    state["now_ms"] = 2100
    assert classic.pause(state)
    assert not classic.view(state, 1)["can_ring"] and not classic.view(state, 2)["can_flip"]
    assert classic.resume(state)
    public = classic.view(state, 2)
    assert public["reveal_id"] != old_reveal and public["turn_id"] != old_turn
    assert public["remaining_ms"] == 8100 and public["flip_in_ms"] == 1100
    assert public["seats"][0]["top"] == lemon
    assert ring(state, 2) == "applied"
    review = classic.view(state, 2)
    assert review["last_result"]["cards_won"] == 1
    state["now_ms"] = 2300
    assert classic.pause(state) and classic.resume(state)
    assert classic.view(state, 2)["remaining_ms"] == 500
    assert expire_at(state, 2800)
    assert classic.view(state, 2)["can_flip"]
    assert classic.snapshot(state)["scores"][1]["card_count"] == 2
    with pytest.raises(classic.ActionError) as rejected:
        classic.ring(state, 1, review["reveal_id"])
    assert rejected.value.status == "taken"
