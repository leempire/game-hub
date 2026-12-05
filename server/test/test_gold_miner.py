from copy import deepcopy
from itertools import combinations
import math
from random import Random

import pytest


PLAYERS = [
    {"id": 41, "username": "host", "nickname": "小周"},
    {"id": 73, "username": "guest", "nickname": "小林"},
]


def test_initial_views_share_the_mine_and_hooks_but_keep_private_actions_out():
    from app.game import gold_miner

    game = gold_miner.create_game(PLAYERS, seed=8, match_id="sample")
    host = gold_miner.view_for(game, 41)
    guest = gold_miner.view_for(game, 73)
    assert set(host) == {
        "match_id", "revision", "stage", "stage_count", "phase", "elapsed_ms", "phase_end_ms",
        "width", "height", "pivot", "sweep_degrees", "sweep_period_ms", "your_seat", "solo",
        "target", "stage_targets", "objects", "hook", "hooks", "stage_score", "score", "stage_scores",
        "releases_left", "can_cast", "can_release", "standings", "last_gain", "last_blast", "reason", "finished", "paused",
    }
    assert (host["match_id"], host["stage"], host["stage_count"]) == ("sample", 1, 3)
    assert (host["phase"], host["elapsed_ms"], host["phase_end_ms"]) == ("countdown", 0, 3000)
    assert host["objects"] == guest["objects"] and len(host["objects"]) == 14
    assert [(row["seat"], row["pivot"]) for row in host["hooks"]] == [(0, [192, 44]), (1, [288, 44])]
    assert host["hooks"] == guest["hooks"] and host["pivot"] == [192, 44] and guest["pivot"] == [288, 44]
    assert [host["your_seat"], guest["your_seat"]] == [0, 1]
    assert host["target"] is None and host["stage_scores"] == [0] and not host["can_cast"]
    assert set(host["standings"][0]) == {
        "user_id", "seat", "username", "nickname", "is_bot", "ai_difficulty", "score",
        "stage_score", "stage_scores", "rank", "finish_reason", "connected",
    }
    baseline = deepcopy(guest)
    host["standings"][0]["stage_scores"][0] = 1000
    host["objects"][0]["value"] = 1000
    host["hook"]["angle"] = 40
    host["hooks"][1]["hook"]["angle"] = 40
    assert gold_miner.view_for(game, 73) == baseline
    assert gold_miner.view_for(game, 41)["hook"]["angle"] == 0


def test_solo_view_uses_first_stage_target_and_writes_only_public_history():
    from app.game import gold_miner

    game = gold_miner.create_game(PLAYERS[:1], seed=8, match_id="solo")
    view = gold_miner.view_for(game, 41)
    assert view["target"] == 500 and view["stage_targets"] == [500, 650, 800]
    history = gold_miner.snapshot(game)
    assert set(history) == {"game", "match_id", "solo", "stage", "stage_targets", "standings", "reason", "mineral_counts"}
    assert history["game"] == "gold_miner" and history["mineral_counts"] == {"41": {}}


def test_seeded_layouts_allow_an_unobstructed_crystal_window_in_each_layer():
    from app.game import gold_miner

    game = gold_miner.create_game(PLAYERS, seed=8, match_id="sample")
    mirror_seed = gold_miner.create_game(PLAYERS, seed=0, match_id="mirror")
    for stage, expected_count in enumerate([14, 16, 18], start=1):
        mine = gold_miner.view_for(game, 41)
        other_mine = gold_miner.view_for(mirror_seed, 41)
        assert mine["stage"] == other_mine["stage"] == stage
        assert len(mine["objects"]) == expected_count
        assert len({ore["id"] for ore in mine["objects"]}) == expected_count
        for ore in mine["objects"]:
            assert ore["radius"] <= ore["x"] <= mine["width"] - ore["radius"]
            assert mine["pivot"][1] + ore["radius"] <= ore["y"] <= mine["height"] - ore["radius"]
        for first, second in combinations(mine["objects"], 2):
            assert math.hypot(first["x"] - second["x"], first["y"] - second["y"]) >= first["radius"] + second["radius"]
        crystal = next(ore for ore in mine["objects"] if ore["id"] == 10)
        assert crystal["kind"] == "crystal"
        angle = math.degrees(math.atan2(crystal["x"] - 240, crystal["y"] - 44))
        for offset in [-3.13, 0, 3.13]:
            _, hit = gold_miner.first_contact(mine["objects"], angle + offset)
            assert hit == crystal
        for item, variant in zip(mine["objects"], other_mine["objects"]):
            assert (variant["id"], variant["kind"], variant["y"]) == (item["id"], item["kind"], item["y"])
            assert variant["x"] == item["x"] or variant["x"] + item["x"] == 480
        if stage < 3:
            gold_miner.advance(game, 51_000 if stage == 1 else 48_000)
            gold_miner.advance(mirror_seed, 51_000 if stage == 1 else 48_000)


def ore(ore_id, x, y, kind="small_gold"):
    radius, value, speed = {"small_gold": (22, 80, 430), "rock": (36, 15, 115)}[kind]
    return {"id": ore_id, "kind": kind, "x": x, "y": y, "radius": radius, "value": value, "return_speed": speed}


@pytest.mark.parametrize("guest_head_start, winner, next_winner", [(0, 41, 73), (50, 73, 41)])
def test_shared_ore_goes_to_first_contact_and_a_losing_hook_continues(guest_head_start, winner, next_winner):
    from app.game import gold_miner as miner
    from app.persistence import dumps_state, loads_state

    game = miner.create_game(PLAYERS, seed=0, match_id="shared")
    miner.advance(game, 3000)
    behind_x = 216 if next_winner == 73 else 264
    game["objects"] = [ore(1, 240, 244), ore(2, behind_x, 344)]
    angle = math.degrees(math.atan2(48, 200))
    game["players"][73]["hook"]["angle"] = -angle
    miner.apply_action(game, 73, "cast", 1, "guest")
    miner.advance(game, guest_head_start)
    game["players"][41]["hook"].update(angle=angle, started_ms=game["elapsed_ms"])
    miner.apply_action(game, 41, "cast", 1, "host")
    game = loads_state(dumps_state(game))
    miner.advance(game, miner.next_deadline(game) - game["elapsed_ms"])
    first = miner.view_for(game, winner)
    other = miner.view_for(game, next_winner)
    assert first["hook"]["cargo"]["id"] == 1
    assert other["hook"]["phase"] == "extend" and other["hook"]["to_length"] > 240
    assert first["hooks"] == other["hooks"]
    assert [item["id"] for item in first["objects"]] == [item["id"] for item in other["objects"]] == [2]
    miner.advance(game, 1500)
    assert miner.view_for(game, winner)["score"] == 80
    assert miner.view_for(game, next_winner)["score"] == 80
    assert miner.view_for(game, winner)["objects"] == []


def test_barrel_removes_ore_from_both_views_and_extends_the_other_cast():
    from app.game import gold_miner as miner

    game = miner.create_game(PLAYERS, seed=0, match_id="shared-blast")
    miner.advance(game, 3000)
    barrel = {**ore(1, 192, 174), "kind": "barrel", "value": 0}
    game["objects"] = [barrel, ore(2, 288, 197), ore(3, 288, 360)]
    for uid in (41, 73):
        miner.apply_action(game, uid, "cast", 1, "cast")
    miner.advance(game, 180)
    host, guest = (miner.view_for(game, uid) for uid in (41, 73))
    assert host["hook"]["phase"] == "empty" and guest["hook"]["phase"] == "extend"
    assert [item["id"] for item in host["objects"]] == [item["id"] for item in guest["objects"]] == [3]
    assert host["last_blast"] == guest["last_blast"]
    miner.advance(game, 230)
    assert miner.view_for(game, 73)["hook"]["cargo"]["id"] == 3


def test_already_saved_independent_mines_keep_their_progress():
    from app.game import gold_miner as miner
    from app.persistence import dumps_state, loads_state

    game = miner.create_game(PLAYERS, seed=0, match_id="old-mine")
    game.pop("objects", None)
    for player in game["players"].values():
        player["objects"] = [ore(1, 240, 204)]
    game = loads_state(dumps_state(game))
    miner.advance(game, 3000)
    miner.apply_action(game, 41, "cast", 1, "old-cast")
    miner.advance(game, 484)
    assert miner.view_for(game, 41)["score"] == 80
    assert len(miner.view_for(game, 73)["objects"]) == 1


def test_three_pivots_are_centered_on_one_horizontal_line_and_a_fourth_seat_is_rejected():
    from app.game import gold_miner as miner

    roster = PLAYERS + [{"id": 98}]
    game = miner.create_game(roster, seed=0, match_id="three")
    assert [seat["pivot"] for seat in miner.view_for(game, 73)["hooks"]] == [[144, 44], [240, 44], [336, 44]]
    with pytest.raises(ValueError, match="1–3"):
        miner.create_game(roster + [{"id": -1, "is_bot": True}], seed=0, match_id="too-many")


def test_a_moving_cave_mouse_can_intercept_a_hook_after_cast():
    from app.game import gold_miner as miner

    game = miner.create_game(PLAYERS[:1], seed=0, match_id="mouse")
    miner.advance(game, 3000)
    mouse = {**ore(2, 204, 284), "kind": "mouse", "radius": 19, "value": 10,
             "patrol_span": 48, "patrol_turn_ms": 600, "motion_started_ms": 3000}
    game["players"][41]["objects"] = [ore(1, 240, 390), mouse]
    miner.apply_action(game, 41, "cast", 1, "intercepted")
    miner.advance(game, 320)
    hooked = miner.view_for(game, 41)
    assert hooked["hook"]["phase"] == "loaded" and hooked["hook"]["cargo"]["id"] == 2
    assert [obj["id"] for obj in hooked["objects"]] == [1]


def test_a_barrel_blast_removes_nearby_ore_without_scoring_or_spending_a_release():
    from app.game import gold_miner as miner

    game = miner.create_game(PLAYERS[:1], seed=0, match_id="blast")
    miner.advance(game, 3000)
    barrel = {**ore(2, 240, 204), "kind": "barrel", "value": 0}
    game["players"][41]["objects"] = [barrel, ore(3, 295, 254), ore(4, 390, 204)]
    miner.apply_action(game, 41, "cast", 1, "bang")
    miner.advance(game, 200)
    view = miner.view_for(game, 41)
    assert view["hook"]["phase"] == "empty" and view["hook"]["cargo"] is None
    assert (view["score"], view["releases_left"]) == (0, 1)
    assert [obj["id"] for obj in view["objects"]] == [4]
    assert (view["last_blast"]["x"], view["last_blast"]["y"]) == (240, 204)


def test_swing_reflects_and_an_empty_hook_resumes_the_locked_angle_and_direction():
    from app.game import gold_miner as miner

    game = miner.create_game(PLAYERS[:1], seed=0, match_id="swing")
    miner.advance(game, 3000)
    game["players"][41]["objects"] = [ore(1, 240, 204)]
    hook = miner.view_for(game, 41)["hook"]
    assert miner.swing_at(hook, 4300) == (58, -1)
    assert miner.swing_at(hook, 6900) == (-58, 1)
    assert miner.swing_at(hook, 8200) == (0, 1)
    miner.advance(game, 1310)
    assert miner.apply_action(game, 41, "cast", 1, "far-right")
    extend = miner.view_for(game, 41)["hook"]
    assert (extend["phase"], extend["direction"], extend["cargo"]) == ("extend", -1, None)
    assert extend["angle"] == pytest.approx(57.554, abs=0.001)
    assert extend["to_length"] * math.sin(math.radians(extend["angle"])) == pytest.approx(240)
    miner.advance(game, extend["ends_ms"] - 4310)
    returning = miner.view_for(game, 41)["hook"]
    assert returning["phase"] == "empty" and returning["cargo"] is None
    miner.advance(game, returning["ends_ms"] - returning["started_ms"])
    view = miner.view_for(game, 41)
    assert view["hook"]["phase"] == "swing" and view["hook"]["ends_ms"] is None
    assert (view["hook"]["angle"], view["hook"]["direction"]) == (extend["angle"], -1)
    assert view["stage_score"] == 0 and len(view["objects"]) == 1


def test_hook_claims_the_nearest_intersection_and_ties_by_id():
    from app.game import gold_miner as miner

    game = miner.create_game(PLAYERS[:1], seed=0, match_id="collision")
    miner.advance(game, 3000)
    game["players"][41]["objects"] = deepcopy([ore(9, 240, 370, "rock"), ore(2, 225, 204), ore(1, 255, 204)])
    miner.apply_action(game, 41, "cast", 1, "closest")
    assert miner.view_for(game, 41)["hook"]["cargo"] is None
    assert miner.next_deadline(game) == 3187
    assert miner.advance(game, 186) == []
    assert miner.advance(game, 1)
    host = miner.view_for(game, 41)
    assert host["hook"]["phase"] == "loaded" and host["hook"]["cargo"]["id"] == 1
    assert host["score"] == 0 and [obj["id"] for obj in host["objects"]] == [9, 2]


@pytest.mark.parametrize("deadline,score", [(3484, 80), (3483, 0)])
def test_only_minerals_home_by_the_deadline_score(deadline, score):
    from app.game import gold_miner as miner

    game = miner.create_game(PLAYERS[:1], seed=0, match_id="exact")
    miner.advance(game, 3000)
    game["players"][41]["objects"] = [ore(1, 240, 204)]
    game["phase_end_ms"] = deadline
    miner.apply_action(game, 41, "cast", 1, "final-cast")
    miner.advance(game, deadline - 3000)
    result = miner.view_for(game, 41)
    assert result["finished"] and result["reason"] == "target_missed"
    assert result["score"] == score and result["stage_scores"] == [score]
    assert miner.snapshot(game)["mineral_counts"] == {"41": {"small_gold": 1} if score else {}}
    mine_at_finish = deepcopy(game)
    assert miner.advance(game, 10_000) == [] and game == mine_at_finish
    assert miner.next_deadline(game) is None
    with pytest.raises(ValueError, match="本层已结束"):
        miner.apply_action(game, 41, "cast", 1, "final-cast")


def test_releasing_heavy_cargo_once_spends_a_release_and_shortens_the_current_return():
    from app.game import gold_miner as miner

    game = miner.create_game(PLAYERS[:1], seed=3, match_id="release")
    miner.advance(game, 3000)
    game["players"][41]["objects"] = [ore(1, 240, 204, "rock"), ore(2, 240, 364, "rock")]
    with pytest.raises(ValueError, match="收绳"):
        miner.apply_action(game, 41, "release", 1, "too-early")
    miner.apply_action(game, 41, "cast", 1, "first")
    miner.advance(game, 200)
    loaded = miner.view_for(game, 41)["hook"]
    assert (loaded["started_ms"], loaded["ends_ms"]) == (3162, 4171)
    assert miner.apply_action(game, 41, "release", 1, "drop-one")
    dropped = miner.view_for(game, 41)
    assert dropped["hook"]["from_length"] == pytest.approx(111.63, abs=0.01)
    assert dropped["hook"]["ends_ms"] == 3415 and dropped["hook"]["phase"] == "empty"
    assert dropped["releases_left"] == 0 and not dropped["can_release"]
    assert not miner.apply_action(game, 41, "release", 1, "drop-one")
    miner.advance(game, 215)
    assert miner.view_for(game, 41)["score"] == 0
    assert miner.apply_action(game, 41, "cast", 1, "next")
    miner.advance(game, 384)
    assert miner.view_for(game, 41)["hook"]["phase"] == "loaded"
    with pytest.raises(ValueError, match="弃矿"):
        miner.apply_action(game, 41, "release", 1, "drop-two")


def test_action_ids_are_seat_scoped_and_do_not_record_invalid_attempts():
    from app.game import gold_miner as miner
    from app.persistence import dumps_state, loads_state

    game = miner.create_game(PLAYERS, seed=11, match_id="idempotency")
    miner.advance(game, 3000)
    before = deepcopy(game)
    with pytest.raises(ValueError, match="编号"):
        miner.apply_action(game, 41, "cast", 1, "x" * 65)
    assert game == before
    assert miner.apply_action(game, 41, "cast", 1, "__int__")
    accepted = dumps_state(game)
    restored = loads_state(accepted)
    assert not miner.apply_action(restored, 41, "cast", 1, "__int__")
    for i in range(120):
        with pytest.raises(ValueError, match="钩爪"):
            miner.apply_action(restored, 41, "cast", 1, f"rejected-{i}")
    assert dumps_state(restored) == accepted
    assert miner.apply_action(restored, 73, "cast", 1, "__int__")
    restored["paused"] = True
    assert miner.advance(restored, 500) == [] and miner.next_deadline(restored) is None
    assert miner.view_for(restored, 41)["elapsed_ms"] == 3000


def test_the_shared_mine_clearing_early_opens_intermission_and_resets_the_next_stage():
    from app.game import gold_miner as miner

    game = miner.create_game(PLAYERS, seed=7, match_id="clear")
    miner.advance(game, 3000)
    game["objects"] = [ore(1, 192, 204), ore(2, 288, 204)]
    for uid in [41, 73]:
        miner.apply_action(game, uid, "cast", 1, "one")
    miner.advance(game, 484)
    view = miner.view_for(game, 41)
    assert (view["phase"], view["stage"], view["phase_end_ms"], view["stage_scores"]) == ("intermission", 1, 6484, [80])
    assert view["objects"] == [] and view["last_gain"]["value"] == 80
    miner.advance(game, 3000)
    view = miner.view_for(game, 41)
    assert (view["phase"], view["stage"], view["stage_scores"], view["releases_left"]) == ("mining", 2, [80, 0], 1)
    assert view["objects"] == miner.view_for(game, 73)["objects"]
    assert view["last_gain"] is None and view["can_cast"]
    with pytest.raises(ValueError, match="本层已结束"):
        miner.apply_action(game, 41, "cast", 1, "one")
    assert miner.apply_action(game, 41, "cast", 2, "one")


def test_competition_ranks_ties_by_seat_and_forfeit_preserves_the_reason():
    from app.game import gold_miner as miner

    roster = PLAYERS + [{"id": 98}]
    game = miner.create_game(roster, seed=14, match_id="positions")
    miner.advance(game, 3000)
    assert miner.forfeit(game, 73, "left") and not miner.forfeit(game, 73, "quit")
    game["objects"] = [ore(1, 144, 204), ore(2, 336, 204)]
    for uid in [41, 98]:
        miner.apply_action(game, uid, "cast", 1, "point")
    miner.advance(game, 141_000)
    result = miner.snapshot(game)
    assert result["reason"] == "ranking"
    assert [(p["user_id"], p["rank"], p["score"]) for p in result["standings"]] == [
        (41, 1, 80), (98, 1, 80), (73, None, 0),
    ]
    assert result["standings"][-1]["finish_reason"] == "left"


def test_last_human_forfeit_aborts_without_awarding_a_bot_first_place():
    from app.game import gold_miner as miner

    game = miner.create_game(PLAYERS[:1] + [{"id": -1, "is_bot": True}], seed=0, match_id="aborted")
    miner.advance(game, 3000)
    miner.apply_action(game, -1, "cast", 1, "in-flight")
    assert miner.forfeit(game, 41, "timeout")
    assert miner.next_deadline(game) is None
    result = miner.view_for(game, -1)
    assert result["finished"] and result["reason"] == "aborted" and not result["can_cast"]
    assert all(p["rank"] is None for p in result["standings"])
    assert result["hook"]["phase"] == "swing" and result["hook"]["cargo"] is None


@pytest.mark.parametrize("difficulty,earliest_read", [("easy", 450), ("normal", 250), ("hard", 180)])
def test_bot_reacts_after_its_skill_delay_using_a_deterministic_personal_view(difficulty, earliest_read):
    from app.game import gold_miner as miner, gold_miner_ai as ai

    game = miner.create_game(PLAYERS[:1], seed=1, match_id="aiming")
    view = miner.view_for(game, 41)
    assert ai.plan_action(view, difficulty, Random(10)) is None
    miner.advance(game, 3000)
    game["players"][41]["objects"] = [ore(1, 240, 204)]
    view = miner.view_for(game, 41)
    comparison = deepcopy(view)
    action, due = ai.plan_action(view, difficulty, Random(10))
    assert action == "cast" and 3000 + earliest_read <= due < 8200
    assert ai.plan_action(view, difficulty, Random(10)) == (action, due)
    assert view == comparison
    view["phase_end_ms"] = 3200
    assert ai.plan_action(view, difficulty, Random(10)) is None


def test_advanced_bots_consider_dropping_a_deep_rock_while_there_is_time_for_other_ore():
    from app.game import gold_miner as miner, gold_miner_ai as ai

    game = miner.create_game(PLAYERS, seed=1, match_id="bot-release")
    miner.advance(game, 3000)
    game["objects"] = [ore(1, 192, 374, "rock"), ore(2, 112, 208)]
    miner.apply_action(game, 41, "cast", 1, "pick-rock")
    miner.advance(game, 400)
    view = miner.view_for(game, 41)
    assert view["can_release"]
    assert ai.plan_action(view, "easy", Random(20)) is None
    for difficulty in ("normal", "hard"):
        action, when = ai.plan_action(view, difficulty, Random(20))
        assert action == "release" and 3400 < when < view["hook"]["ends_ms"]
    view["objects"] = []
    assert ai.plan_action(view, "hard", Random(20)) is None


def test_hard_bot_can_clear_all_three_solo_layers_through_the_regular_actions():
    from app.game import gold_miner as miner, gold_miner_ai as ai

    game = miner.create_game(PLAYERS[:1], seed=3, match_id="solvable")
    rng = Random(30)
    action_count = 0
    while not game["finished"]:
        action = ai.plan_action(miner.view_for(game, 41), "hard", rng)
        if action is None:
            miner.advance(game, miner.next_deadline(game) - game["elapsed_ms"])
        else:
            command, when = action
            assert game["elapsed_ms"] <= when < miner.next_deadline(game)
            miner.advance(game, when - game["elapsed_ms"])
            action_count += 1
            assert miner.apply_action(game, 41, command, game["stage"], f"bot-{action_count}")
    assert game["reason"] == "cleared"
    scores = miner.view_for(game, 41)["stage_scores"]
    assert len(scores) == 3 and all(score >= target for score, target in zip(scores, [500, 650, 800]))


def test_a_bot_can_clear_the_last_barrel_without_waiting_for_the_layer_timer():
    from app.game import gold_miner as miner, gold_miner_ai as ai

    game = miner.create_game(PLAYERS[:1] + [{"id": -1, "is_bot": True}], seed=0, match_id="last-barrel")
    miner.advance(game, 3000)
    game["objects"] = [{**ore(1, 288, 204), "kind": "barrel", "value": 0}]
    action = ai.plan_action(miner.view_for(game, -1), "hard", Random(2))
    assert action is not None and action[0] == "cast" and action[1] < game["phase_end_ms"]
