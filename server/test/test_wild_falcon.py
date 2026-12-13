"""追风列岛。除边界测试外只通过玩家方向、按键和已发现的岛屿推进。"""

from copy import deepcopy
import math
import pytest

from app.game import wild_sky as game
from app.game.wild_falcon_world import ROOSTS, RIDE, SKY
from app.routers.wild import isles
from test_ws_uttt import client, user  # noqa: F401

PATH = "/api/wild/falcon"


def test_airborne_groups_and_reefs():
    w = isles()
    s = game.start(w)
    assert len(s["beasts"]) == 117 and len(w.data["ride"]["lanes"]) == 117
    starts = deepcopy(s["beasts"])
    for _ in range(41):
        game.advance(w, s, [[11, 0, 0, 0]])
        for b in s["beasts"]:
            assert max(abs(b["x"]), abs(b["z"])) < w.limit
            assert b["y"] > w.ground(b["x"], b["z"]) + SKY["floor"]
    assert not s["air"]["flying"] and not s["meters"]
    assert all(abs(b["y"] - a["y"]) > 0.001 for b, a in zip(s["beasts"], starts))


def test_diving_recovers_altitude_once():
    w = isles()
    s = game.start(w)
    game.advance(w, s, [[1, 0, -100, 4], [22, 0, 0, 0]])
    assert s["kills"] == [1, 0, 0] and s["chapter"] == 1
    q = s["sail"]
    assert q["charges"] == 1 and q["streak"] == 1 and q["steep"] == 1
    y = s["y"]
    other = deepcopy(s)
    game.advance(w, s, [[29, 0, -100, 8]])
    game.advance(w, other, [[1, 0, -100, 8], [28, 0, -100, 0]])
    assert s == other and q["charges"] == 0 and q["climbs"] == 1
    assert s["chapter"] == 2 and s["y"] >= y + 27 and s["energy"] == 100
    game.advance(w, s, [[117, 0, 0, 8], [133, 0, 0, 8]])
    assert q["climbs"] == 1 and q["streak"] == 0 and q["best"] == 1
    game.travel(w, s, 0)
    assert not s["air"]["flying"] and q["until"] == q["chain"] == 0


def test_no_touch_from_wrong_altitude_or_behind():
    w = isles()
    for extra in [dict(y=230), dict(y=12), dict(yaw=math.pi)]:
        s = game.start(w)
        s.update(extra)
        game.advance(w, s, [[1, 0, -100, 4]])
        assert s["air"]["target"] == -1 and not s["sail"]["high"]
    s = game.start(w)
    game.advance(w, s, [[1, 0, 0, 8]])
    assert not s["sail"]["climbs"]
    with pytest.raises(ValueError):
        game.travel(w, s, 3)


def test_12_chapters_with_direction_and_inputs():
    w = isles()
    s = game.start(w)

    def step(dx, dz, flags, power=100):
        scale = power / max(0.01, math.hypot(dx, dz))
        game.advance(w, s, [[1, round(scale * dx), round(scale * dz), flags]])

    def land(i):
        d = ROOSTS[i]
        for _ in range(1300):
            dx, dz = d["x"] - s["x"], d["z"] - s["z"]
            n = math.hypot(dx, dz)
            dy = w.ground(d["x"], d["z"]) + 9 - s["y"]
            if n < 14 and abs(dy) < 11:
                break
            step(dx, dz, 2 if dy > 2 else 1 if dy < -max(4, n * 0.33) else 0, min(100, max(56, n * 2)))
        assert i in s["found"], (i, s["x"], s["z"], s["y"])
        game.travel(w, s, i)

    def hunt(idx):
        a = s["beasts"][idx]
        assert not a["down"]
        for _ in range(720):
            dx, dz = a["x"] - s["x"], a["z"] - s["z"]
            n = math.hypot(dx, dz)
            y = s["y"] - a["y"]
            off = abs(math.remainder(math.atan2(dx, -dz) - s["yaw"], math.tau))
            flags = 4 if n < 56 and off < 0.61 and 0 < y < 49 else 2 if y < 9 else 1 if y > 32 else 0
            step(dx, dz, flags)
            if a["down"]:
                return
        raise AssertionError((idx, s["kills"], s["energy"]))

    game.advance(w, s, [[1, 0, -100, 4], [22, 0, 0, 0], [16, 0, -100, 8]])
    hunt(1)
    assert s["sail"]["best"] >= 2
    game.travel(w, s, 0)
    game.advance(w, s, [[120, 0, -100, 0]])
    assert s["air"]["used"]
    land(1)
    hunt(3)
    hunt(4)
    land(2)
    hunt(6)
    hunt(7)
    hunt(8)
    land(3)
    land(4)
    land(5)
    assert len(s["found"]) == 6 and s["stock"] >= 20 and s["chapter"] == 12
    print(s["tick"] / w.rules["rate"], s["meters"], s["stock"], s["kills"], s["sail"])


def test_account_replays_only_inputs(client):  # noqa:F811
    _, _, a = user(client, "birdisland")
    _, _, b = user(client, "coastwind")
    assert client.get(PATH).status_code in (401, 403)
    initial = client.get(PATH, headers=a).json()
    assert initial["revision"] == 0 and initial["world"]["ride"]["frames"] == RIDE["frames"]
    for cmd in [dict(sail={"charges": 2}), dict(climbs=9), dict(travel=5), dict(orders=[[1, 0, 0, 16]])]:
        assert client.post(PATH, headers=a, json=dict(revision=0, **cmd)).status_code == 422
    body = dict(revision=0, orders=[[1, 0, -100, 4], [22, 0, 0, 0], [29, 0, -100, 8]])
    saved = client.post(PATH, headers=a, json=body).json()
    assert saved["revision"] == 1 and saved["state"]["chapter"] == 2
    assert client.post(PATH, headers=a, json=body).json() == saved
    assert client.post(PATH, headers=a, json=dict(revision=0, travel=0)).status_code == 409
    assert client.get(PATH, headers=b).json() == initial
    eagle = client.get("/api/wild/eagle", headers=a).json()
    assert eagle["revision"] == 0 and "sail" not in eagle["state"] and "ride" not in eagle["world"]
