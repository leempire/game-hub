"""班次、临界帧、收入归属与旧存档兼容。"""

import pytest

from app.game import harvest as g, harvest_rail as rail
from app.harvest_map import region_world
from app import persistence


def start(n=1, mode="standard"):
    return g.create([dict(id=i, nickname=f"车手{i}") for i in range(1, n + 1)], 987, mode, region="rail")


def test_partial_cars_and_expiry():
    q = rail.begin(1, g.HZ)
    q["bins"] = [71, 72, 189, 0]
    rail.settle(q, 499, g.HZ)
    assert q["bins"] == [71, 72, 189, 0] and q["wagons"] == 0
    rail.settle(q, 500, g.HZ)
    assert q["last"] == [1, 2] and q["bins"] == [71, 0, 117, 0] and q["wagons"] == 2
    assert q["wanted"] == 1 and q["permanent"] == 5 and q["extra"] == 20
    rail.settle(q, 500, g.HZ)
    assert q["no"] == 1
    rail.settle(q, q["until"], g.HZ)
    assert q["permanent"] == 5 and not q["extra"]
    q["bins"] = [2, 1, 0, 5]
    rail.settle(q, 1000, g.HZ)
    assert q["trips"] == 1 and q["no"] == 2 and q["bins"] == [2, 1, 0, 5] and q["last"] == []


@pytest.mark.parametrize("mode", ["short", "standard", "long", "years"])
def test_late_delivery_full_train_shared_once(mode):
    gs = start(4, mode)
    w = region_world(rail.KEY)
    q = gs["train"]
    assert q["need"] == 150
    gs["frame"] = 499
    for p, i in zip(gs["players"].values(), (0, 1, 2, 5)):
        a, b, c, d = w.areas[i]
        p.update(x=(a + c) * 0.5, z=(b + d) * 0.5)
    q["bins"] = [149] * 4
    before = g.snapshot(gs)
    g.advance(gs, set(), w)
    assert gs["frame"] == 499
    g.advance(gs, {1, 2, 3, 4}, w)
    assert q["last"] == [0, 1, 2, 3] and q["extra"] == 69 and q["permanent"] == 5
    assert q["full"] == q["no"] == q["trips"] == 1 and q["wagons"] == 4
    assert before["train"]["bins"] == [149] * 4
    assert sum(p["area"] for p in gs["players"].values()) == sum(q["bins"]) + 4
    assert g.summary(gs)["train"] == q
    copy = persistence.loads_state(persistence.dumps_state(gs))
    assert g.snapshot(copy)["train"] == g.snapshot(gs, 499)["train"] == q
    for _ in range(9):
        q["bins"] = [q["need"]] * 4
        rail.settle(q, q["due"], g.HZ)
    assert q["permanent"] == 30 and q["full"] == 10 and q["wagons"] == 40


def test_exactly_once_per_cell_and_multipliers():
    w = region_world(rail.KEY)
    gs = start(2)
    for p in gs["players"].values():
        p.update(x=6.25, z=75.75)
    gs["frame"] = 19
    g.advance(gs, {1, 2}, w)
    assert gs["train"]["bins"][0] == len(gs["cuts"]) > 0
    assert gs["millhouse"]["raw"] == gs["train"]["bins"]

    def cut(permanent, extra):
        match = start()
        match["frame"] = 19
        match["rare"].clear()
        match["players"][1].update(x=6.25, z=75.75)
        match["train"].update(permanent=permanent, extra=extra, until=45)
        g.advance(match, {1}, w)
        p = match["players"][1]
        return p["stock"] * 10_000 + p["credit"]

    assert cut(5, 22) * 100 == cut(0, 0) * 127
    for key in ("prairie", "terrace"):
        old = g.create([dict(id=1, nickname="平原")], 13, region=key)
        assert "train" not in g.snapshot(old) and "rail" not in region_world(key).data


def test_adjust_only_for_departure():
    gs = start(3)
    t = gs["train"]
    t["bins"][1] = 101
    g.advance(gs, {1, 2}, region_world("rail"))
    assert t["need"] == 124
    g.depart(gs, 3)
    assert t["need"] == 98 and t["bins"][1] == 101 and not t["trips"]
    rail.settle(t, t["due"], g.HZ)
    assert t["trips"] == 1 and t["bins"][1] == 3
