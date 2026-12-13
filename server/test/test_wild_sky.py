"""金雕的八段故事只通过方向、姿态、俯冲和已解锁岩巢完成。"""

from copy import deepcopy
import math

import pytest

from app.game import wild_sky as game
from app.game.wild_sky_world import NESTS, FLIGHT
from app.routers.wild import plateau
from test_ws_uttt import client, user  # noqa: F401

PATH = "/api/wild/eagle"


def test_live_habitat_and_first_dive():
    w = plateau()
    assert len(w.data["spawns"]) == 85
    for _, x, z in w.data["spawns"]:
        assert w.terrain(x, z) > 0.3 and not w.blocked(x, w.ground(x, z) + 0.13, z, 0.3)
    for x, z, r, lift in FLIGHT["lift"]:
        assert max(abs(x), abs(z)) + r < w.limit and lift > FLIGHT["sink"]
    s = game.start(w)
    game.advance(w, s, [(5, 0, 0, 0)])
    assert not s["air"]["flying"] and not s["meters"]
    game.advance(w, s, [(1, 0, -100, 4), (29, 0, -100, 0)])
    assert s["kills"] == [1, 0, 0] and s["carry"] == 2 and s["chapter"] == 1
    game.advance(w, s, [(85, 0, -100, 0)])
    assert s["chapter"] == 2 and s["air"]["used"] == [0] and s["air"]["vy"] > 0
    game.learn(s, 1)
    assert s["talents"] == [0, 1, 0, 0]
    with pytest.raises(ValueError):
        game.travel(w, s, 4)
    game.travel(w, s, 0)
    assert s["stock"] == 2 and not s["air"]["flying"] and not s["carry"]
    assert s["air"]["used"] == [0] and s["energy"] == 100


def test_no_capture_from_above_or_behind_and_no_repeated_dive():
    w = plateau()
    high = game.start(w)
    high["y"] = 205
    game.advance(w, high, [(2, 0, -100, 4)])
    assert high["air"]["target"] == -1 and not any(high["kills"])
    back = game.start(w)
    back["yaw"] = math.pi
    game.advance(w, back, [(80, 0, 100, 4)])
    assert back["leaps"] == 1 and not any(back["kills"])
    low = game.start(w)
    low["energy"] = 3
    game.advance(w, low, [(26, 0, 0, 4)])
    assert not low["leaps"]


def test_flight_boundaries_energy_and_replay():
    w = plateau()
    s = game.start(w)
    for ax, az, flags in [(100, 0, 2)] * 8 + [(0, 100, 1)] * 8 + [(-100, -90, 6)] * 10:
        other = deepcopy(s)
        game.advance(w, s, [(175, ax, az, flags)])
        game.advance(w, other, [(1, ax, az, flags), (174, ax, az, flags & 3)])
        assert s == other
        assert max(abs(s["x"]), abs(s["z"])) <= w.limit
        assert (
            w.ground(s["x"], s["z"]) + FLIGHT["floor"] - 0.001
            <= s["y"]
            <= max(FLIGHT["ceiling"], w.footing(s["x"], s["z"]) + 2)
        )
        assert 0 <= s["energy"] <= 100
        assert len(s["air"]["used"]) == len(set(s["air"]["used"]))


def test_story_with_flight_inputs():
    w = plateau()
    s = game.start(w)

    def step(dx, dz, power, mode):
        length = max(0.01, math.hypot(dx, dz))
        game.advance(w, s, [(1, round(dx * power / length), round(dz * power / length), mode)])

    def land(i):
        d = NESTS[i]
        for _ in range(1800):
            dx, dz = d["x"] - s["x"], d["z"] - s["z"]
            length = math.hypot(dx, dz)
            dy = w.ground(d["x"], d["z"]) + 9 - s["y"]
            if length < 14 and -10 < dy < 12:
                break
            mode = 2 if dy > 2 else 1 if dy < -max(4, length * 0.33) else 0
            step(dx, dz, min(100, max(56, length * 2)), mode)
        assert i in s["found"]
        game.travel(w, s, i)

    def hunt(idx):
        a = s["beasts"][idx]
        old = sum(s["kills"])
        for _ in range(360):
            dx, dz = a["x"] - s["x"], a["z"] - s["z"]
            length = math.hypot(dx, dz)
            y = s["y"] - w.ground(a["x"], a["z"])
            delta = abs(math.remainder(math.atan2(dx, -dz) - s["yaw"], math.tau))
            op = 4 if length < 56 and delta < 0.61 and 0 < y < 49 else 2 if y < 9 else 1 if y > 32 else 0
            step(dx, dz, 100, op)
            if sum(s["kills"]) > old:
                return
        raise AssertionError(idx)

    hunt(0)
    game.advance(w, s, [(85, 0, -100, 0)])
    land(1)
    hunt(5)
    hunt(6)
    land(2)
    land(3)
    hunt(11)
    hunt(12)
    land(0)
    hunt(0)
    game.travel(w, s, 0)
    assert s["chapter"] == 8 and s["stock"] >= 18 and len(s["air"]["used"]) >= 3
    land(4)
    land(5)
    assert len(s["found"]) == 6


def test_account_wolf_and_eagle_are_independent(client):  # noqa: F811
    _, _, a = user(client, "western")
    _, _, other = user(client, "otherwing")
    assert client.get(PATH).status_code in (401, 403)
    initial = client.get(PATH, headers=a).json()
    assert initial["revision"] == 0 and initial["world"]["air"]["lift"] == FLIGHT["lift"]
    assert client.get("/api/wild/unknown", headers=a).status_code in (404, 422)
    for cmd in [
        dict(travel=1),
        dict(learn=1),
        dict(air={}),
        dict(y=99),
        dict(orders=[[201, 0, 0, 4]]),
        dict(orders=[[1, 0, -100, 8]]),
    ]:
        assert client.post(PATH, headers=a, json=dict(revision=0, **cmd)).status_code == 422
    body = dict(revision=0, orders=[[1, 0, -100, 4], [115, 0, -100, 0]])
    saved = client.post(PATH, headers=a, json=body).json()
    assert saved["revision"] == 1 and saved["state"]["chapter"] == 2
    assert client.post(PATH, headers=a, json=body).json() == saved
    assert client.post(PATH, headers=a, json=dict(revision=0, travel=0)).status_code == 409
    assert client.post(PATH, headers=a, json=dict(revision=1, learn=3)).json()["state"]["talents"][3] == 1
    wolf = client.get("/api/wild", headers=a).json()
    assert wolf["revision"] == 0 and "air" not in wolf["state"]
    assert client.post("/api/wild", headers=a, json=body).json()["revision"] == 1
    assert client.get(PATH, headers=a).json()["revision"] == 2
    assert client.get(PATH, headers=other).json() == initial
