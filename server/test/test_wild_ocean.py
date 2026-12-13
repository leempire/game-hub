"""虎鲸、鲸群围猎与跨海湾实走。"""

import math
from copy import deepcopy
from app.game import wild_ocean as game
from app.game.wild_ocean_world import BAYS, REEFS, POD, TIDE, ORCA
from app.routers.wild import ocean
from test_ws_uttt import client as client, user


def test_whale_route():
    w = ocean()
    s = game.start(w)

    def frame(x, z, flags):
        dx, dz = x - s["x"], z - s["z"]
        k = 100 / max(0.72, math.hypot(dx, dz))
        game.advance(w, s, [(1, round(dx * k), round(dz * k), flags)])

    def reach(x, z, reef=False):
        for _ in range(1100):
            d = math.hypot(x - s["x"], z - s["z"])
            if d < 0.81 and (not reef or s["y"] <= w.terrain(x, z) + 2.1):
                return
            frame(x, z, 1 if reef and d < 9 else 2)
        raise AssertionError((s["x"], s["y"], s["z"], x, z, s["chapter"]))

    def arrive(i):
        site = BAYS[i]
        reach(site["x"], site["z"])
        assert i in s["found"]
        game.travel(w, s, i)

    def hunt(i):
        k = 4 * i
        v = s["pod"]
        score = v["sweeps"]
        a = s["beasts"][k]
        for _ in range(620):
            x, y, z = a["x"], a["y"], a["z"]
            dy = y - s["y"]
            near = math.hypot(x - s["x"], z - s["z"])
            key = 1 if dy < -2 else 2 if dy > 2 else 0
            if v["school"] < 0 and abs(dy) < 8 and near < 30:
                key |= 8
            if v["school"] >= 0 and v["formed"] and abs(dy) < 6 and near < 25:
                key |= 4
            if near > 21 or key & 4:
                frame(x, z, key)
            else:
                game.advance(w, s, [(1, 0, 0, key)])
            if v["sweeps"] > score:
                return
        raise AssertionError((i, s["kills"], s["chapter"], s["pod"]))

    hunt(0)
    assert s["chapter"] == 2
    reach(*REEFS[0], True)
    assert s["chapter"] == 3
    game.learn(s, 0)
    game.learn(s, 3)
    arrive(1)
    hunt(1)
    reach(*REEFS[1], True)
    assert s["chapter"] == 5
    reach(-173, -81)
    arrive(2)
    reach(*REEFS[2], True)
    assert s["chapter"] == 6
    arrive(3)
    hunt(3)
    assert s["chapter"] == 8
    game.travel(w, s, 3)
    arrive(4)
    hunt(4)
    assert s["chapter"] == 10
    reach(283, -418)
    reach(273, -196)
    arrive(5)
    hunt(5)
    game.travel(w, s, 5)
    assert s["chapter"] == len(ORCA["story"])
    assert len(s["found"]) == 6 and all(s["kills"]) and s["stock"] >= 32 and s["pod"]["sweeps"] >= 3
    print(s["tick"] / w.rules["rate"], s["stock"], round(s["meters"]), s["pod"]["sweeps"])


def test_mesh_tiles_fish_and_spawn_clearance():
    w = ocean()
    # 渲染层地表每块 48 格，水面每块 12 格，分块末端必须恰好落在最外一圈。
    assert (w.side - 1) % 48 == 0 and w.side % 2 == 1
    assert len(w.data["spawns"]) == 168 and len(w.data["levels"]) == 168
    for (_, x, z), y in zip(w.data["spawns"], w.data["levels"]):
        assert w.terrain(x, z) + 0.5 < y < 0
        assert not w.blocked(x, y, z, 0.5)
    for x, z in REEFS:
        assert w.terrain(x, z) < -4 and not w.blocked(x, w.terrain(x, z) + 1.5, z, w.rules["radius"])


def test_gather_contact_timing_copy_and_recovery():
    w = ocean()
    s = game.start(w)
    game.advance(w, s, [(1, 0, 0, 8)])
    early = deepcopy(s)
    game.advance(w, early, [(20, 0, 0, 4)])
    assert early["kills"] == [1, 0, 0] and not early["pod"]["sweeps"]
    game.advance(w, s, [(POD["roundup"] + 8, 0, 0, 8)])
    assert s["pod"]["calls"] == 1 and s["pod"]["formed"] and not sum(s["kills"])
    copy = deepcopy(s)
    for state in [copy, s]:
        game.advance(w, state, [(21, 0, 0, 4)])
        assert state["kills"] == [3, 0, 0] and state["pod"]["sweeps"] == 1
        assert state["pod"]["best"] == POD["limit"] and state["chapter"] == 2
    assert s == copy
    game.travel(w, s, 0)
    assert s["pod"]["school"] == -1 and s["pod"]["ready"] == 1 + POD["reuse"]
    game.advance(w, s, [(98, 0, 0, 1)])
    assert s["y"] < -10
    s["water"]["oxygen"] = 0.01
    game.advance(w, s, [(1, 0, 0, 12)])
    assert s["water"]["gasping"] and not s["leap"] and s["pod"]["school"] == -1
    game.advance(w, s, [(120, 0, 0, 0)])
    assert s["y"] >= TIDE["breath"] and s["water"]["oxygen"] == 100


def test_independent_slot_retries_during_gathering(client):
    _, _, headers = user(client, "orca")
    path = "/api/wild/orca"
    start = client.get(path, headers=headers).json()
    assert start["revision"] == 0 and start["world"]["pod"] == POD
    a = dict(revision=0, orders=[[58, 0, 0, 8]])
    gathering = client.post(path, headers=headers, json=a).json()
    assert gathering["state"]["pod"]["formed"]
    assert client.post(path, headers=headers, json=a).json() == gathering
    assert client.get(path, headers=headers).json()["state"] == gathering["state"]
    assert client.post(path, headers=headers, json=dict(revision=1, pod={"sweeps": 99})).status_code == 422
    b = dict(revision=1, orders=[[25, 0, 0, 4]])
    attack = client.post(path, headers=headers, json=b).json()
    assert attack["state"]["kills"] == [3, 0, 0]
    assert client.post(path, headers=headers, json=b).json() == attack
    assert client.post(path, headers=headers, json=a).status_code == 409
    assert client.post(path, headers=headers, json=dict(revision=2, travel=4)).status_code in (400, 422)
    for animal in ("", "/otter", "/leopard", "/eagle"):
        assert client.get("/api/wild" + animal, headers=headers).json()["revision"] == 0
