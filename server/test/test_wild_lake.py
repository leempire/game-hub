"""碧流湖的游动、采贝、换气、口粮和账号隔离。"""

import math
from copy import deepcopy

import pytest

from app.game import wild_lake as game
from app.game.wild_lake_world import HOLTS, WATER as W
from app.routers.wild import lake
from test_ws_uttt import client, user  # noqa: F401

PATH = "/api/wild/otter"


def test_all_spawn_points_in_open_water():
    w = lake()
    assert len(w.data["spawns"]) == len(w.data["levels"]) == 121
    for d in HOLTS:
        assert w.terrain(d["x"], d["z"]) < -W["floor"] - 1
    for x, z in W["shells"]:
        assert w.terrain(x, z) < -1.6 and not w.blocked(x, w.terrain(x, z) + W["floor"], z, 0.5)
    for a in game.start(w)["beasts"]:
        assert w.terrain(a["x"], a["z"]) + 0.42 <= a["y"] <= -0.55
        assert not w.blocked(a["x"], a["y"], a["z"], 0.3)


def test_fish_depth_and_dash_cost():
    w = lake()
    s = game.start(w)
    # 高差大于锁定范围时，即使平面位置很近也不会捕获。
    for a in s["beasts"][:4]:
        a["y"] = -7.0
    assert game._target(s, 0) == -1
    s = game.start(w)
    game.advance(w, s, [(1, 0, -100, 4), (3, 0, -100, 4)])
    assert s["leaps"] == 1 and s["energy"] == 100 - w.data["hunt"]["cost"]
    game.advance(w, s, [(12, 0, 0, 0)])
    assert s["kills"] == [1, 0, 0] and s["chapter"] == 1 and not s["leap"]
    assert s["water"]["target"] == -1
    game.advance(w, s, [(36, 0, -100, 1)])
    assert s["chapter"] == 2 and s["water"]["shells"] == [0]
    first = s["xp"]
    game.advance(w, s, [(40, 0, 0, 1), (40, 0, 100, 1)])
    assert s["water"]["shells"] == [0] and s["xp"] == first
    game.travel(w, s, 0)
    assert s["stock"] == 2 and s["carry"] == 0 and s["water"]["oxygen"] == 100
    with pytest.raises(ValueError):
        game.travel(w, s, 2)


def test_forced_ascent_keeps_progress_and_recovers():
    w = lake()
    s = game.start(w)
    game.advance(w, s, [(17, 0, -100, 4), (36, 0, -100, 1)])
    took = 0
    for _ in range(600):
        game.advance(w, s, [(1, 0, 0, 1)])
        took += 1
        if s["water"]["gasping"]:
            break
    assert 490 < took < 590 and s["water"]["oxygen"] == 0
    leaps = s["leaps"]
    game.advance(w, s, [(12, 0, 0, 5)])
    assert s["leaps"] == leaps and s["water"]["vy"] > 0
    game.advance(w, s, [(145, 0, 0, 0)])
    assert s["y"] == W["surface"] and not s["water"]["gasping"] and s["water"]["oxygen"] == 100
    assert s["chapter"] == 2 and s["carry"] == 2
    game.learn(s, 3)
    game.advance(w, s, [(200, 0, 0, 1)] * 3)
    assert 10 < s["water"]["oxygen"] < 30 and s["y"] < -4


def test_wall_and_batching():
    w = lake()
    s = game.start(w)
    for x, z, flags in [(0, 100, 1)] * 3 + [(95, -63, 4)] * 4 + [(-98, -69, 1)] * 11 + [(0, 100, 6)] * 7:
        before = deepcopy(s)
        game.advance(w, s, [(168, x, z, flags)])
        game.advance(w, before, [(1, x, z, flags), (167, x, z, flags & 3)])
        assert s == before
        assert w.terrain(s["x"], s["z"]) + W["floor"] - 0.001 <= s["y"] <= W["surface"]
        assert 0 <= s["water"]["oxygen"] <= 100 and 0 <= s["energy"] <= 100
        assert not w.blocked(s["x"], s["y"], s["z"], w.rules["radius"])


def test_nine_chapters_with_controls():
    w = lake()
    s = game.start(w)

    def frame(x, z, mode):
        dx, dz = x - s["x"], z - s["z"]
        n = 100 / max(0.86, math.hypot(dx, dz))
        game.advance(w, s, [(1, round(n * dx), round(n * dz), mode)])

    def reach(x, z, sink=False):
        for _ in range(1100):
            if math.hypot(x - s["x"], z - s["z"]) < 0.61 and (not sink or s["y"] < w.terrain(x, z) + 1.27):
                return
            frame(x, z, 1 if sink and math.hypot(x - s["x"], z - s["z"]) < 9 else 2)
        raise AssertionError((x, z, s["x"], s["z"], s["y"]))

    def arrive(i):
        d = HOLTS[i]
        reach(d["x"], d["z"])
        assert i in s["found"]
        game.travel(w, s, i)

    def hunt(k):
        kills = s["kills"][k]
        for _ in range(550):
            a = min(
                (a for a, (kind, *_) in zip(s["beasts"], w.data["spawns"]) if kind == k and not a["down"]),
                key=lambda a: game._distance(s, a),
            )
            dy = a["y"] - s["y"]
            flags = 2 if dy > 1.36 else 1 if dy < -1.36 else 0
            if game._distance(s, a) < 13.7 and abs(dy) < 3.6:
                flags |= 4
            frame(a["x"], a["z"], flags)
            if kills < s["kills"][k]:
                return
        raise AssertionError((k, s["x"], s["z"]))

    game.advance(w, s, [(17, 0, -100, 4), (36, 0, -100, 1)])
    assert s["chapter"] == 2
    game.learn(s, 0)
    game.learn(s, 1)
    arrive(1)
    reach(*W["shells"][1], True)
    hunt(1)
    assert s["chapter"] == 4
    game.travel(w, s, 0)
    reach(0, 39)
    arrive(3)
    reach(*W["shells"][3], True)
    assert s["chapter"] == 5
    hunt(2)
    assert s["chapter"] == 7
    game.travel(w, s, 3)
    reach(-176, -100)
    arrive(2)
    reach(-27, -197)
    arrive(4)
    reach(72, -56)
    reach(59, 91)
    arrive(5)
    hunt(2)
    game.travel(w, s, 5)
    hunt(0)
    game.travel(w, s, 5)
    assert len(s["found"]) == 6 and s["stock"] >= 20 and s["chapter"] == 9
    assert s["water"]["deep"] and all(s["kills"]) and len(s["water"]["shells"]) >= 3
    assert 140 < s["tick"] / w.rules["rate"] < 300


def test_separate_save_and_validation(client):  # noqa: F811
    _, _, a = user(client, "lakeowner")
    _, _, b = user(client, "lakeneighbor")
    assert client.get(PATH).status_code in (401, 403)
    initial = client.get(PATH, headers=a).json()
    assert initial["revision"] == 0 and initial["world"]["water"]["shells"] == W["shells"]
    for cmd in [
        dict(travel=1),
        dict(learn=1),
        dict(water={}),
        dict(kills=[1, 2, 3]),
        dict(orders=[[1, 0, 0, 9]]),
        dict(orders=[[200, 0, 0, 1], [1, 0, 0, 1]]),
    ]:
        assert client.post(PATH, headers=a, json=dict(revision=0, **cmd)).status_code == 422
    cmd = dict(revision=0, orders=[[17, 0, -100, 4], [36, 0, -100, 1]])
    saved = client.post(PATH, headers=a, json=cmd).json()
    assert saved["revision"] == 1 and saved["state"]["chapter"] == 2
    assert client.post(PATH, headers=a, json=cmd).json() == saved
    assert client.post(PATH, headers=a, json=dict(revision=0, travel=0)).status_code == 409
    assert client.post(PATH, headers=a, json=dict(revision=1, learn=3)).json()["state"]["talents"][3] == 1
    for path in ("/api/wild", "/api/wild/eagle"):
        assert client.get(path, headers=a).json()["revision"] == 0
    assert client.get(PATH, headers=b).json() == initial
    assert client.get(PATH, headers=a).json()["state"]["water"]["shells"] == [0]
