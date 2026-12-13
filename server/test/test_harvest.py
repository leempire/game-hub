"""农场引擎与全量／增量状态对账。测试不需要联网。"""

from copy import deepcopy
import math
from pathlib import Path
import random

import pytest

from app.game import harvest as g
from app.game.harvest_world import (
    CELL,
    CROPS,
    FIELDS,
    FIELD_BOUNDS,
    HUTS,
    LIMIT,
    MILLS,
    SIZE,
    SPAWN_Z,
    Prairie,
)


@pytest.fixture(scope="module")
def world():
    return Prairie(Path(g.__file__).with_name("harvest_land.bin").read_bytes())


def new(n=1, mode="standard"):
    return g.create([dict(id=i + 1, nickname=f"测试{i}") for i in range(n)], 42, mode)


def run(gs, world, frames, online=None):
    for _ in range(frames):
        g.advance(gs, gs["players"].keys() if online is None else online, world)


def test_map_can_be_harvested(world):
    total = 0
    for i, (a, b, c, d) in enumerate(FIELD_BOUNDS):
        f = FIELDS[i]
        assert -LIMIT <= a < c <= LIMIT and -LIMIT <= b < d <= LIMIT
        assert f["start"] == total
        assert all(c <= x or d <= z or a >= u or b >= v for x, z, u, v in FIELD_BOUNDS[:i])
        for row in range(f["rows"]):
            for col in range(f["cols"]):
                x = a + (col + 0.5) * CELL
                z = b + (row + 0.5) * CELL
                assert world.ground(x, z) > 0
                assert not world.blocked(x, world.ground(x, z) + 0.55, z, world.rules["radius"])
                total += 1
    assert total == SIZE
    assert len(MILLS) == len(g.MILESTONES)
    assert len(HUTS) == len(world.data["huts"])
    for p in new(6)["players"].values():
        assert not world.blocked(p["x"], 0, p["z"], 1)


def test_one_crop_per_cut_and_regrowth(world):
    gs = new(2)
    f = FIELDS[0]
    for p in gs["players"].values():
        p.update(x=f["x"] + CELL * 0.5, z=f["z"] + CELL * 0.5)
    gs["rare"].add(0)
    run(gs, world, g.HZ)
    assert sum(p["area"] for p in gs["players"].values()) == 1
    assert gs["stock"] == g.RARE and sum(p["rare"] for p in gs["players"].values()) == 1
    run(gs, world, CROPS[0]["seconds"] * g.HZ - 1)
    assert gs["stock"] == g.RARE
    run(gs, world, 1)
    assert gs["stock"] == 2 * g.RARE
    assert gs["stock"] == sum(p["stock"] for p in gs["players"].values())


def test_idle_stop_switch_and_limits(world):
    gs = new()
    p = gs["players"][1]
    g.drive(gs, 1, 0, -100, 4)
    run(gs, world, 3 * g.HZ, online=[])
    assert gs["frame"] == 0 and p["z"] == SPAWN_Z
    run(gs, world, 3 * g.HZ)
    assert gs["stock"] > 0 and p["area"] > 0 and p["speed"] == 0
    assert math.isclose(p["z"], SPAWN_Z - world.rules["speed"] * g.MAX_AGE / g.HZ)
    g.drive(gs, 1, 100, 100, 6)
    run(gs, world, 1)
    assert math.isclose(p["speed"], world.rules["speed"])
    g.stop(gs, 1)
    assert p["dx"] == p["dz"] == p["speed"] == 0
    g.home(gs, 1)
    assert p["x"] == 0 and p["z"] == SPAWN_Z and p["stock"] > 0
    p.update(x=LIMIT, z=LIMIT)
    g.drive(gs, 1, 100, 100, 7)
    run(gs, world, 4)
    assert p["x"] == p["z"] == LIMIT


def test_personal_upgrades_and_wind(world):
    gs = new(2)
    p = gs["players"][1]
    other = deepcopy(gs["players"][2])
    p["coins"] = 1_000_000
    for i, t in enumerate(g.TRAITS):
        stock = p["coins"]
        g.buy(gs, 1, i, 0)
        assert stock - p["coins"] == t["prices"][0]
        with pytest.raises(ValueError):
            g.buy(gs, 1, i, 0)
        assert p["levels"][i] == 1
    assert gs["players"][2] == other and gs["stock"] == 0
    g.activate(gs, 1)
    assert g.effects(p, 0)[2] == g.value(p, 2) * g.POWER["value"]
    assert g.effects(p, p["power"])[2] == g.value(p, 2)
    with pytest.raises(ValueError):
        g.activate(gs, 1)
    run(gs, world, g.HZ)
    assert gs["stock"] == g.value(p, 3) == p["assisted"]
    g.drive(gs, 1, 100, 0, 12)
    run(gs, world, 4 * g.HZ, online=[2])
    assert gs["stock"] == g.value(p, 3)
    assert not p["online"] and p["dx"] == 0
    with pytest.raises(ValueError):
        g.buy(gs, 2, 1, 0)


@pytest.mark.parametrize("bad", [None, True, "1", float("nan"), [], {}, 1000, -1000, 0.5])
def test_reject_untrusted_inputs(bad):
    gs = new()
    old = deepcopy(gs)
    with pytest.raises(ValueError):
        g.drive(gs, 1, bad, 0, 1)
    with pytest.raises(ValueError):
        g.buy(gs, 1, bad, 0)
    assert gs == old


def test_delta_survives_skipped_packets(world):
    gs = new(4)
    rng = random.Random(207)
    view = g.snapshot(gs)
    assert view["full"] and view["rare"] and not view["cuts"]
    last = view["frame"]
    known = {}
    for frame in range(1220):
        if frame % 12 == 0:
            for uid in gs["players"]:
                g.drive(gs, uid, rng.randint(-80, 80), -100 if frame < 300 else rng.randint(-100, 100), frame)
        run(gs, world, 1)
        if frame % 16 != 0 or 45 < frame < 180:
            continue
        packet = g.snapshot(gs, last)
        now = packet["frame"]
        if now - last > g.HISTORY:
            assert packet["full"]
            known = {}
        else:
            assert packet["base"] == last
        known = {k: v for k, v in known.items() if v > now}
        known.update(packet["cuts"])
        assert known == dict(g.snapshot(gs)["cuts"])
        last = now
    assert gs["stock"] > 0
    assert len(gs["recent"]) <= g.HISTORY


def test_departure_goal_and_final_summary(world):
    gs = new(2)
    gs["stock"] = g.goals(1, "standard")[-1] - 1
    gs["players"][1]["levels"][3] = 1
    g.depart(gs, 2)
    assert not gs["finished"]
    with pytest.raises(ValueError):
        g.drive(gs, 2, 100, 0, 42)
    run(gs, world, 3 * g.HZ)
    assert gs["reason"] == "restored" and gs["mills"] == len(MILLS) and gs["finished"]
    assert g.snapshot(gs, gs["frame"] - 2)["full"]
    summary = g.summary(gs)
    assert summary["players"][1]["departed"] and "cuts" not in summary
    old = deepcopy(gs)
    run(gs, world, 60)
    assert gs == old
    empty = new()
    g.depart(empty, 1)
    assert empty["finished"] and empty["reason"] == "abandoned"
