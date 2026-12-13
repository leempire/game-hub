"""浮岛兽团。纯引擎只用显式随机源，不依赖房间或机器时间。"""

from copy import deepcopy
import json
import random

import pytest

from app.game import isle_pack as game, isle_pack_ai as ai
from app.game.isle_pack_battle import resolve
from app.game.isle_pack_catalog import FLAGS, GOODS, PETS, PRESETS, guide


def pet(key, stars=1, charm=None, atk=0, hp=0):
    return dict(key=key, stars=stars, charm=charm, atk=atk, hp=hp)


def act(gs, op, uid=1, **kw):
    v = game.view(gs, uid)
    return game.apply(gs, uid, dict(op=op, revision=v["revision"], match_id=v["match_id"], **kw),
                      random.Random(145))


def start(seed=1, preset="standard"):
    return game.create([1, 2], "trip", random.Random(seed), preset)


def test_first_shop_freeze_income_cancel_and_hidden_state():
    gs = start()
    mine, other = (game.view(gs, i) for i in [1, 2])
    assert mine["market"] == other["market"]
    assert len(set(o["key"] for o in mine["market"][:4])) == 4
    assert all(PETS[o["key"]]["unlock"] == 1 for o in mine["market"][:4])
    for op, fields in [("freeze", dict(source=1)), ("roll", {}), ("recruit", dict(source=0, target=3)),
                       ("flag", dict(target=1)), ("swap", dict(source=3, target=2))]:
        assert act(gs, op, **fields) == "private"
        assert game.view(gs, 2) == other
    assert act(gs, "ready") == "ready"
    assert game.view(gs, 1)["legal"] == [dict(op="cancel")]
    assert act(gs, "cancel") == "ready"
    assert game.view(gs, 2) == other
    assert act(gs, "ready") == "ready"
    act(gs, "recruit", uid=2, source=0, target=0)
    assert act(gs, "ready", uid=2) == "battle"
    v = game.view(gs, 1)
    assert v["number"] == 2 and v["gold"] == 10 and v["first_lane"] == 1
    assert v["market"][1] == dict(mine["market"][1], frozen=True)
    assert not v["ready"]["black"] and v["last"]["lanes"] == [1, 0] and v["last"]["steps"]
    assert v["last"] == game.view(gs, 2)["last"]
    assert "guide" not in game.view(gs, 2, book=False)
    assert "last" not in game.view(gs, 2, report=False)
    old = deepcopy(v["last"])
    act(gs, "freeze", source=1)
    act(gs, "swap", source=2, target=1)
    assert game.view(gs, 2)["last"] == old and not game.view(gs, 1)["market"][1]["frozen"]


def test_bad_input_never_mutates_market_or_consumes_randomness():
    gs = start()
    before = deepcopy(gs)
    rng = random.Random(233)
    saved = rng.getstate()
    base = dict(match_id="trip", revision=0, op="recruit", source=0, target=0)
    for patch in [dict(revision=True), dict(revision=1), dict(target=False), dict(target=0.0),
                  dict(match_id="old"), dict(source=-1), dict(source=4), dict(source=[1]),
                  dict(op={}), dict(op="reroll"), dict(target=4), dict(op="flag"), dict(op="sell")]:
        with pytest.raises(ValueError):
            game.apply(gs, 1, dict(base, **patch), rng)
    for uid in (1, 2, 3):
        with pytest.raises(ValueError):
            game.apply(gs, uid, dict(op="ready", revision=0, match_id="trip"), rng)
    assert gs == before and saved == rng.getstate()
    assert game.apply(gs, 1, base, rng) == "private"
    with pytest.raises(ValueError):
        game.apply(gs, 1, base, rng)


def test_no_soft_lock_from_empty_team_all_frozen_or_selling_last():
    gs = start()
    player = gs["captains"]["black"]
    for _ in range(4):
        act(gs, "roll")
    with pytest.raises(ValueError):
        act(gs, "roll")
    act(gs, "recruit", source=1, target=2)
    assert player["gold"] == 0
    with pytest.raises(ValueError):
        act(gs, "sell", source=2)
    player["gold"] = 2
    player["market"][:4] = [None]*4
    with pytest.raises(ValueError):
        act(gs, "sell", source=2)
    player["gold"] += 1
    act(gs, "sell", source=2)
    act(gs, "roll")
    assert any(m["op"] == "recruit" for m in game.legal(player))
    for i in range(5):
        act(gs, "freeze", source=i)
    player["gold"] = 6
    assert all(m["op"] != "roll" for m in game.legal(player))
    act(gs, "recruit", source=0, target=0)
    assert player["market"][0] is None and any(m["op"] == "roll" for m in game.legal(player))


def test_snacks_charms_merge_and_replacement_price():
    gs = start()
    p = gs["captains"]["black"]
    p.update(team=[pet("fox"), pet("fox", hp=3), pet("ram"), pet("bear")], gold=12)
    p["market"] = [dict(key=k, frozen=False, cost=3 if k in PETS else 2)
                   for k in ["fox", "owl", "hare", "turtle", "maple"]]
    act(gs, "feed", source=4, target=0)
    p["market"][4] = dict(key="seed", cost=2, frozen=False)
    act(gs, "wear", source=4, target=1)
    act(gs, "merge", source=1, target=0)
    assert p["team"][0] == pet("fox", stars=2, charm="seed", atk=2, hp=3) and not p["team"][1]
    act(gs, "upgrade", source=0, target=0)
    assert p["team"][0]["stars"] == 3
    with pytest.raises(ValueError):
        act(gs, "replace", source=1, target=0)
    act(gs, "recruit", source=3, target=1)
    assert p["gold"] == 2 and game.view(gs, 1)["team"][0]["replace_cost"] == 0
    act(gs, "replace", source=1, target=0)
    assert p["team"][0] == pet("owl", charm="seed", atk=2, hp=3) and p["gold"] == 2
    act(gs, "replace", source=2, target=0)
    assert p["gold"] == 0
    p["team"][2] = pet("hare", charm="feather")
    with pytest.raises(ValueError):
        act(gs, "merge", source=2, target=0)
    p["team"][2] = pet("hare", stars=3)
    with pytest.raises(ValueError):
        act(gs, "merge", source=2, target=0)


def test_guide_unlocks_levels_and_economy():
    book = guide()
    assert len(book["pets"]) == 18 and book["flags"].keys() == FLAGS.keys()
    assert len(book["supplies"]) == 6 and len(book["flags"]) == 3
    for k, spec in book["pets"].items():
        assert 1 <= spec["unlock"] <= 3 and len(spec["levels"]) == 3
        for i, level in enumerate(spec["levels"]):
            public = game.public_pet(pet(k, stars=i+1))
            assert (level["attack"], level["health"]) == (public["attack"], public["health"])
            assert str(PETS[k]["amounts"][i]) in level["detail"]


def fight(mine, foe, flag="sun", lanes=(1, 1), number=1):
    teams = [a+[None]*(4-len(a)) for a in [mine, foe]]
    before = deepcopy(teams)
    result = resolve(teams, flag, lanes, number)
    assert before == teams
    for step in result["steps"]:
        assert len(step["state"]) == 8
        assert all(0 <= slot < 8 for slot in step["sources"]+step["targets"])
        assert all(not s or s[0] >= 1 and min(s[1:]) >= 0 for s in step["state"])
    return result


def event(r, token):
    return next(s for s in r["steps"] if token in s["text"])


def test_simultaneous_exchange_fallback_lane_and_flag_order():
    r = fight([pet("fox")], [pet("fox")])
    assert r["winner"] == "draw" and r["remaining"] == [0, 0]
    assert len([s for s in r["steps"] if s["kind"] == "clash"]) == 1
    r = fight([None, pet("hare")], [None, None, pet("owl")])
    assert event(r, "两路会合")["sources"] == [1, 6]
    r = fight([pet("fox"), None, pet("fox")], [pet("fox"), None, pet("fox")], number=2)
    assert [s["sources"] for s in r["steps"] if s["kind"] == "clash"] == [[2, 6], [0, 4]]
    r = fight([pet("turtle", charm="shell"), pet("ray")], [pet("tapir", 3)], "cloud", (0, 0))
    assert event(r, "映潮")["state"][:2] == [[4, 5, 8], [5, 6, 2]]
    assert event(r, "梦雾")["state"][0][0] == 1 and "-3" in event(r, "梦雾")["text"]
    r = fight([None, pet("fox")], [pet("fox")], "moon", (0, 0))
    assert event(r, "月华")["state"][1] == [5, 4, 0]


def test_defeat_triggers_revive_and_chained_bursts():
    r = fight([pet("ferret"), pet("fox")], [pet("ferret"), pet("fox")])
    assert r["winner"] == "draw" and event(r, "余烬")["targets"] == [1, 5]
    r = fight([pet("ferret"), pet("fox")], [pet("ferret"), pet("fox", charm="seed")])
    assert r["winner"] == "white" and event(r, "新芽护身")["state"][5][1] == 2
    r = fight([pet("finch"), pet("bear"), pet("deer"), pet("fox")], [pet("owl")])
    assert event(r, "加餐")["state"][2][1] == 7
    assert event(r, "回铃")["state"][1][:2] == [5, 6]
    assert event(r, "森歌")["state"][3][2] == 2
    r = fight([pet("whale"), pet("deer")], [pet("leopard", atk=1, hp=2)])
    assert event(r, "追风")["state"][4][2] == 4 and event(r, "云潮")["state"][1][:2] == [3, 6]


def test_injury_opening_support_and_cross_lane_synergies():
    r = fight([pet("ram"), pet("hare"), pet("kirin")], [pet("turtle", hp=30)])
    assert len([s for s in r["steps"] if "草药" in s["text"]]) == 2
    assert len([s for s in r["steps"] if "冲劲" in s["text"]]) == 2
    assert len([s for s in r["steps"] if "乘风" in s["text"]]) == 3
    r = fight([pet("raccoon"), pet("owl")], [pet("lion", charm="feather"), pet("otter")])
    first = event(r, "飞墨")
    assert all(t in first["text"] for t in ["昂首", "赤羽", "星引"])
    assert first["state"][5][1] == 2 and first["state"][4][1:] == [4, 0]
    assert r["damage"][4] >= 13
    r = fight([pet("fox"), pet("ram"), pet("moth"), pet("finch")], [pet("turtle")])
    assert event(r, "百花")["state"][1][0] == 5
    r = fight([pet("fox"), pet("ram"), pet("moth"), pet("ram")], [pet("turtle")])
    assert not any("百花" in s["text"] for s in r["steps"])


@pytest.mark.parametrize("preset", PRESETS)
def test_first_to_target_or_best_after_limit(preset):
    for win_early in (True, False):
        gs = start(preset=preset)
        for i in range(gs["limit"]):
            powerful = win_early or i == 1
            gs["captains"]["black"]["team"][0] = pet("fox", hp=10 if powerful else 0)
            gs["captains"]["white"]["team"][0] = pet("fox")
            act(gs, "ready")
            act(gs, "ready", uid=2)
            if gs["winner"]:
                break
        assert gs["winner"] == "black"
        assert gs["number"] == (gs["target"] if win_early else gs["limit"])
        assert gs["reason"] == ("victories" if win_early else "round_limit")
        assert not game.view(gs, 1)["legal"] and not game.view(gs, 2)["legal"]
        with pytest.raises(ValueError):
            act(gs, "cancel")


def test_mirror_and_replay_first_last_frames():
    rng = random.Random(555)
    for index in range(300):
        def team():
            return [pet(rng.choice(list(PETS)), rng.randint(1, 3), rng.choice([None, "feather", "shell", "seed"]),
                        rng.randrange(4), rng.randrange(6)) if not i or rng.random() > .3 else None for i in range(4)]
        a, b = team(), team()
        lanes, flag = [rng.randrange(2), rng.randrange(2)], rng.choice(list(FLAGS))
        report = fight(a, b, flag, lanes, index+1)
        swapped = resolve([b, a], flag, lanes[::-1], index+1, recording=False)
        assert not swapped["steps"]
        assert report["winner"] == {"black": "white", "white": "black", "draw": "draw"}[swapped["winner"]]
        assert report["remaining"] == swapped["remaining"][::-1]
        assert report["damage"] == swapped["damage"][4:] + swapped["damage"][:4]
        assert min(report["remaining"]) == 0
        for i, p in enumerate(report["lineup"]):
            assert report["steps"][0]["state"][i] == ([p["attack"], p["health"], 0] if p else None)
        for side in range(2):
            frames = report["steps"][-1]["state"][side*4:side*4+4]
            assert report["remaining"][side] == sum(1 for f in frames if f and f[1] > 0)


@pytest.mark.parametrize("preset", PRESETS)
def test_bot_only_needs_own_json_and_games_end(preset):
    levels = ["easy", "normal", "hard"]
    for seed in range(12):
        rng = random.Random(seed)
        gs = start(seed, preset)
        while not gs["winner"]:
            for uid in (1, 2):
                for _ in range(48):
                    original = game.view(gs, uid, book=False)
                    view = json.loads(json.dumps(original))
                    action = ai.choose(view, levels[(uid+seed) % 3], rng)
                    assert view == original and action in view["legal"]
                    message = dict(action, match_id=view["match_id"], revision=view["revision"])
                    if game.apply(gs, uid, message, rng) != "private":
                        break
                else:
                    pytest.fail("bot never readied")
                assert min(p["gold"] for p in gs["captains"].values()) >= 0
        assert len(gs["rounds"]) <= gs["limit"]
        assert all(item["key"] in PETS or item["key"] in GOODS
                   for item in game.view(gs, 2)["market"] if item)
