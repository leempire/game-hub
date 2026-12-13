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
                       ("recruit", dict(source=2, target=4)), ("flag", dict(target=4)),
                       ("swap", dict(source=3, target=2))]:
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
    assert v["number"] == 2 and v["gold"] == 12 and v["anchor"] == 4
    assert v["market"][1] == dict(mine["market"][1], frozen=True)
    assert not v["ready"]["black"] and v["last"]["anchors"] == [4, 0] and v["last"]["steps"]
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
                  dict(op={}), dict(op="reroll"), dict(target=5), dict(op="flag"), dict(op="sell")]:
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
    for _ in range(7):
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
    p.update(team=[pet("fox"), pet("fox", hp=3), pet("ram"), pet("bear"), pet("bee")], gold=12)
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
    assert len(book["pets"]) == 33 and book["flags"].keys() == FLAGS.keys()
    assert len(book["supplies"]) == 6 and len(book["flags"]) == 3
    for k, spec in book["pets"].items():
        assert 1 <= spec["unlock"] <= 3 and len(spec["levels"]) == 3
        for i, level in enumerate(spec["levels"]):
            public = game.public_pet(pet(k, stars=i+1))
            assert (level["attack"], level["health"]) == (public["attack"], public["health"])
            assert str(PETS[k]["amounts"][i]) in level["detail"]


def fight(mine, foe, flag="sun", anchors=(1, 1), number=1):
    teams = [a+[None]*(5-len(a)) for a in [mine, foe]]
    before = deepcopy(teams)
    result = resolve(teams, flag, anchors, number)
    assert before == teams
    for step in result["steps"]:
        assert len(step["state"]) == 10
        assert all(0 <= slot < 10 for slot in step["sources"]+step["targets"])
        assert all(not s or s[0] >= 1 and min(s[1:3]) >= 0 for s in step["state"])
    return result


def event(r, token):
    return next(s for s in r["steps"] if token in s["text"])


def test_simultaneous_exchange_across_gaps_and_flag_order():
    r = fight([pet("fox")], [pet("fox")])
    assert r["winner"] == "draw" and r["remaining"] == [0, 0]
    assert len([s for s in r["steps"] if s["kind"] == "clash"]) == 1
    r = fight([None, pet("hare")], [None, None, pet("owl")])
    assert event(r, "对阵")["sources"] == [1, 7]
    r = fight([pet("fox"), None, pet("fox")], [pet("fox"), None, pet("fox")], number=2)
    assert [s["sources"] for s in r["steps"] if s["kind"] == "clash"] == [[0, 5], [2, 7]]
    r = fight([pet("turtle", charm="shell"), pet("ray")], [pet("tapir", 3)], "cloud", (0, 0))
    assert event(r, "映潮")["state"][:2] == [[4, 5, 9], [3, 6, 0]]
    assert event(r, "梦雾")["state"][0][0] == 1 and "-3" in event(r, "梦雾")["text"]
    r = fight([None, pet("fox")], [pet("fox")], "moon", (0, 0))
    assert event(r, "月华")["state"][1] == [4, 5, 0]


def test_defeat_triggers_revive_and_chained_bursts():
    r = fight([pet("ferret"), pet("fox")], [pet("ferret"), pet("fox")])
    assert r["winner"] == "draw" and sorted(event(r, "余烬")["targets"]) == [1, 6]
    r = fight([pet("ferret"), pet("fox")], [pet("ferret"), pet("fox", charm="seed")])
    assert r["winner"] == "white" and event(r, "新芽护身")["state"][6][1] == 2
    r = fight([pet("finch"), pet("bear"), pet("deer"), pet("fox")], [pet("owl", atk=2)])
    assert event(r, "加餐")["state"][2][1] == 7
    assert event(r, "回铃")["state"][1][:2] == [7, 6]
    assert event(r, "森歌")["state"][2][2] == 2
    r = fight([pet("whale"), pet("deer")], [pet("leopard", atk=1, hp=2)])
    assert event(r, "追风")["state"][5][2] == 4 and event(r, "云潮")["state"][1][:2] == [5, 6]


def test_injury_opening_support_and_whole_team_synergies():
    r = fight([pet("ram"), pet("hare"), pet("kirin")], [pet("turtle", hp=30)], "moon")
    assert len([s for s in r["steps"] if "草药" in s["text"]]) == 2
    assert len([s for s in r["steps"] if "冲劲" in s["text"]]) == 2
    assert len([s for s in r["steps"] if "乘风" in s["text"]]) == 3
    r = fight([pet("raccoon"), pet("owl")], [pet("lion", charm="feather"), pet("otter")])
    first = event(r, "飞墨")
    assert all(t in first["text"] for t in ["昂首", "赤羽", "星引"])
    assert first["state"][6][1] == 2 and first["state"][5][1:] == [4, 0]
    assert r["damage"][5] >= 13
    r = fight([pet("fox"), pet("ram"), pet("moth"), pet("finch"), pet("pup")], [pet("turtle")])
    assert event(r, "百花")["state"][1][0] == 5
    r = fight([pet("fox"), pet("ram"), pet("moth"), pet("ram"), pet("pup")], [pet("turtle")])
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
                        rng.randrange(4), rng.randrange(6)) if not i or rng.random() > .3 else None for i in range(5)]
        a, b = team(), team()
        anchors, flag = [rng.randrange(5), rng.randrange(5)], rng.choice(list(FLAGS))
        report = fight(a, b, flag, anchors, index+1)
        swapped = resolve([b, a], flag, anchors[::-1], index+1, recording=False)
        assert not swapped["steps"]
        assert report["winner"] == {"black": "white", "white": "black", "draw": "draw"}[swapped["winner"]]
        assert report["remaining"] == swapped["remaining"][::-1]
        assert report["damage"] == swapped["damage"][5:] + swapped["damage"][:5]
        assert min(report["remaining"]) == 0
        for i, p in enumerate(report["lineup"]):
            assert report["steps"][0]["state"][i] == ([p["attack"], p["health"], 0] if p else None)
        for side in range(2):
            frames = report["steps"][-1]["state"][side*5:side*5+5]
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


def test_every_opening_has_a_pair_and_can_field_three_then_five():
    for i in range(60):
        gs = start(i)
        v = game.view(gs, 1)
        first, second = [o["key"] for o in v["market"][:2]]
        assert any(set(c["keys"]) == {first, second} for c in v["links"])
        assert any(c["other"] == second for c in v["guide"]["pets"][first]["links"])
        for uid in (1, 2):
            for j in range(3):
                act(gs, "recruit", uid, source=j, target=j)
            act(gs, "ready", uid)
        for i in range(2):
            act(gs, "recruit", source=i, target=i+3)
        assert all(game.view(gs, 1)["team"])
        assert game.view(gs, 1)["gold"] == 5


def test_migrate_old_draft_maintains_lock_and_reconfirms_both():
    gs = start()
    for p in gs["captains"].values():
        p["team"] = [None, pet("owl"), None, pet("fox", 2)]
        for key in ("anchor", "uses", "voyage", "notice"):
            p.pop(key)
        p.update(lane=1, ready=True, gold=6, revision=9)
        p["market"][3]["frozen"] = True
    game.migrate(gs)
    copied = deepcopy(gs)
    game.migrate(gs)
    assert gs == copied
    for uid in [1, 2]:
        view = game.view(gs, uid)
        assert [t and t["key"] for t in view["team"]] == [None, "owl", None, "fox", None]
        assert view["revision"] == 10 and view["gold"] == 6 and view["anchor"] == 3
        assert view["market"][3]["frozen"] and not any(view["ready"].values())
    act(gs, "ready")
    act(gs, "ready", 2)
    assert len(gs["last"]["lineup"]) == 10


@pytest.mark.parametrize("key,token", [("frog", "dew"), ("bee", "nectar"), ("jelly", "ember")])
def test_summons_react_to_newcomer_and_departure(key, token):
    r = fight([pet(k) for k in [key, "pup", "penguin", "deer", "crab"]], [pet("lion", atk=11, hp=100)])
    assert r["feats"][0]["summons"] == 1
    assert r["feats"][0]["chain"] >= 4
    assert event(r, "召唤")["state"][0][3] == token
    assert event(r, "接力")["state"][1][:2] == [5, 5]
    assert event(r, "冰冠")["state"][0][2] == 2
    assert event(r, "森歌")["state"][0][2] == 4
    assert event(r, "潮蟹回潮")["targets"] == [5]
    if token == "nectar":
        assert event(r, "甘露")["state"][1][1] == 7
    if token == "ember":
        assert event(r, "焰灵余火")["targets"] == [5]


def test_mimic_uses_own_level_and_finds_room_for_second_summon():
    r = fight([pet("frog"), pet("chameleon", 2), None, pet("pup")], [pet("whale", atk=15, hp=22)])
    assert r["feats"][0]["summons"] == 2
    s = event(r, "霓蜥 · 召唤")
    assert s["state"][2] == [3, 3, 0, "dew"]
    assert len([s for s in r["steps"] if "接力" in s["text"]]) == 2
    r = fight([pet("ferret"), pet("chameleon", 3)], [pet("turtle", hp=40, atk=7)])
    assert "霓蜥余烬" in event(r, "焰貂余烬")["text"]
    r = fight([pet(k) for k in ("frog", "chameleon", "pup", "fox", "tapir")], [pet("lion", atk=12)])
    assert r["feats"][0]["summons"] == 1


def test_heal_burst_rear_target_and_sixth_strike():
    r = fight([pet("ram", hp=12), pet("hare"), pet("heron"), pet("octopus")],
              [pet("turtle", hp=60), pet("bear", hp=40)], "moon")
    assert r["feats"][0]["heals"] == 2
    assert event(r, "风鹭听泉")["targets"] == [6]
    assert [s["beat"] for s in r["steps"] if "观星" in s["text"]] == [2, 4, 6]
    r = fight([pet("bat", 3), pet("owl")], [pet("bat", 3), pet("ferret")])
    assert event(r, "逐月")["targets"] == [6, 1]
    assert event(r, "焰貂余烬")["targets"] == [0]


def test_training_shared_limit_predicted_stats_and_anchor_fallback():
    gs = start()
    p = gs["captains"]["black"]
    p.update(team=[pet("ram"), pet("alpaca"), pet("panda", 2), pet("panda"), pet("squirrel")],
             gold=30, anchor=4)
    act(gs, "sell", source=4)
    assert p["team"][0]["hp"] == 2 and p["anchor"] == 0 and "藏栗" in p["notice"]
    for n in range(3):
        p["market"][4] = dict(key="pudding", cost=2, frozen=False)
        before = deepcopy(p)
        move = dict(op="feed", source=4, target=0)
        projected = game.preview(p["team"], p["uses"], move, p["market"])
        assert before == p
        act(gs, **move)
        assert projected == p["team"]
        act(gs, "roll")
    assert p["team"][0] == pet("ram", atk=4, hp=11)
    assert p["team"][1] == pet("alpaca", hp=2) and p["uses"] == {"alpaca": 2, "panda": 2}


def test_dragon_upgrade_and_seal_recruit_do_not_repeat_or_grow_in_battle():
    gs = start()
    p = gs["captains"]["black"]
    p.update(team=[pet("seal"), pet("dragon"), pet("bear"), None, None], gold=17)
    p["market"][:4] = [dict(key=k, cost=3, frozen=False) for k in ("ram", "fox", "ram", "bear")]
    for i, op in enumerate(("recruit", "recruit", "upgrade", "upgrade")):
        act(gs, op, source=i, target=[3, 4, 3, 2][i])
    assert p["team"][3] == pet("ram", 2, atk=2, hp=3) and p["team"][4] == pet("fox", hp=1)
    assert p["uses"] == {"dragon": 1, "seal": 1}
    saved = deepcopy(p["team"])
    act(gs, "ready")
    act(gs, "recruit", 2, source=1, target=4)
    act(gs, "ready", 2)
    assert p["team"] == saved and not p["uses"]
    assert p["voyage"]["pets"]["ram"]["stars"] == 2
