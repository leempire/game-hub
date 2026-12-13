"""云脊雪岭跳跃、首旅、累积奖励与四种足迹隔离。"""

import math
from copy import deepcopy

from app.game import wild_frost as game
from app.routers.wild import massif
from test_ws_uttt import client as client, user


def test_opening_and_mid_jump_persistence():
    w = massif()
    s = game.start(w)
    assert len(w.data["spawns"]) == 78
    assert all(
        w.terrain(x, z) > 0 and not w.blocked(x, w.ground(x, z), z, 0.4) for _, x, z in w.data["spawns"]
    )
    game.advance(w, s, [[8, 0, 0, 4]])
    assert s["leap"] == 8 and s["y"] > w.ground(s["x"], s["z"]) + 2
    assert sum(s["kills"]) == 0 and s["cat"]["target"] == 0
    fork = deepcopy(s)
    game.advance(w, s, [[8, 0, 0, 0]])
    game.advance(w, fork, [[4, 75, 32, 4], [4, 0, -100, 8]])
    assert s == fork and s["cat"]["drops"] == 1 and s["carry"] == 3 and s["chapter"] == 1
    assert s["leap"] == 0 and s["leaps"] == 1 and s["y"] == w.ground(s["x"], s["z"])
    game.travel(w, s, 0)
    assert s["stock"] == 3 and s["y"] == w.ground(s["x"], s["z"])


def test_six_pairs_three_dimensional_clearance():
    w = massif()
    s = game.start(w)
    s["found"] = list(range(6))
    for i in range(6):
        game.travel(w, s, i)
        for j in range(2):
            index = i * 2 + j
            game.advance(w, s, [[13, 0, 0, 0]])
            expected = w.data["cat"]["shelves"][index]
            assert game.ledge(w, s) == index
            for k in range(16):
                game.advance(w, s, [[1, 0, 0, 8]])
                assert s["leap"] == 15 - k and s["y"] + 1e-6 >= w.ground(s["x"], s["z"])
                assert not w.blocked(s["x"], s["y"] + 0.05, s["z"], w.rules["radius"])
            assert [s["x"], s["z"]] == expected
            assert s["cat"]["prints"] == list(range(index + 1))
            assert s["cat"]["streak"] == j + 1
    assert s["cat"]["best"] == 2 and s["cat"]["drops"] == 0
    xp = s["xp"]
    game.travel(w, s, 0)
    game.advance(w, s, [[40, 0, 0, 0], [32, 0, 0, 8], [32, 0, 0, 8]])
    assert s["xp"] == xp
    s["energy"] = 0
    game.advance(w, s, [[1, 0, 0, 8]])
    assert not s["leap"]


def test_blocked_arc_does_not_charge_or_phase_through_rock(monkeypatch):
    w = massif()
    s = game.start(w)
    original = w.blocked
    monkeypatch.setattr(w, "blocked", lambda x, y, z, r: 208 < z < 212 or original(x, y, z, r))
    game.advance(w, s, [[1, 0, -100, 4]])
    assert s["leaps"] == 0 and s["energy"] == 100 and s["ready"] == 0
    assert s["z"] > 215
    game.travel(w, s, 0)
    game.advance(w, s, [[5, 0, 0, 8]])
    assert not s["cat"]["prints"]


def test_all_story_by_input():
    w = massif()
    s = game.start(w)

    def step(dx=0, dz=0, mode=0, n=1):
        k = 100 / max(0.65, math.hypot(dx, dz))
        game.advance(w, s, [[n, round(dx * k), round(dz * k), mode]])

    def walk(x, z, tolerance=2.0):
        for _ in range(2400):
            dx, dz = x - s["x"], z - s["z"]
            dist = math.hypot(dx, dz)
            if dist < tolerance:
                return
            old = s["meters"]
            step(dx, dz, 2)
            if s["meters"] - old < 0.05 and dist >= 7:
                step(dz, -dx, 2, 6)
        raise AssertionError(("walk", x, z, s["x"], s["z"]))

    def den(i):
        p = w.data["places"][i]
        walk(p["x"], p["z"], 8)
        assert i in s["found"]
        game.travel(w, s, i)

    def pair():
        step(n=31)
        step(mode=8, n=30)
        step(mode=8, n=29)
        assert s["cat"]["streak"] == 2

    def hunt(i):
        a = s["beasts"][i]
        for _ in range(780):
            if a["down"] and not s["leap"]:
                return
            dx, dz = a["x"] - s["x"], a["z"] - s["z"]
            dist = math.hypot(dx, dz)
            flags = 5 if dist < 14 else 1 if dist < 22 else 2
            step(dx, dz, flags)
        raise AssertionError(("hunt", i, s["x"], s["z"], a["x"], a["z"]))

    hunt(0)
    game.travel(w, s, 0)
    pair()
    assert s["chapter"] == 2
    den(1)
    hunt(5)
    game.travel(w, s, 1)
    pair()
    assert s["chapter"] == 5
    den(2)
    hunt(9)
    game.travel(w, s, 2)
    pair()
    assert s["chapter"] == 7
    den(3)
    pair()
    den(4)
    hunt(18)
    game.travel(w, s, 4)
    pair()
    den(5)
    pair()
    assert s["chapter"] == 10 and len(s["found"]) == 6 and len(s["cat"]["prints"]) == 12
    print(round(s["tick"] / 20, 1), round(s["meters"]), s["kills"], s["stock"])


def test_independent_save_and_midair_return(client):
    _, _, auth = user(client, "frost")
    path = "/api/wild/leopard"
    start = client.get(path, headers=auth).json()
    assert start["revision"] == 0 and "cat" in start["world"]
    one = dict(revision=0, orders=[[7, 0, 0, 8]])
    mid = client.post(path, headers=auth, json=one).json()
    assert mid["state"]["leap"] == 9 and mid["state"]["cat"]["shelf"] == 0
    assert client.post(path, headers=auth, json=one).json() == mid
    assert client.get(path, headers=auth).json()["state"] == mid["state"]
    assert client.post(path, headers=auth, json=dict(revision=1, cat={"prints": [1]})).status_code == 422
    home = client.post(path, headers=auth, json=dict(revision=1, travel=0)).json()["state"]
    assert home["leap"] == 0 and home["cat"]["origin"] == [] and not home["cat"]["prints"]
    for route in ("/api/wild", "/api/wild/eagle", "/api/wild/otter"):
        assert client.get(route, headers=auth).json()["revision"] == 0
