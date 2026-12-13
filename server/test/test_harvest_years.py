"""三年模式重放、个人投入、多人轮作与跨年目标。"""

from copy import deepcopy
import pytest

from app import persistence
from app.game import harvest as g, harvest_years as years
from test_harvest_lab import farm as farm, park, run


def season(n=1, mode="years"):
    return g.create([dict(id=i + 1, nickname=f"农户{i + 1}") for i in range(n)], 883, mode)


def produce(gs, n, uid=1):
    gs["stock"] += n
    gs["players"][uid]["stock"] += n
    gs["players"][uid]["coins"] += n
    g._progress(gs)


def test_carry_progress_till_final_year():
    gs = season()
    p = gs["players"][1]
    produce(gs, gs["targets"][3])
    g.research(gs, 1, 0, 0)
    g.tune(gs, 1, 0)
    g.invest(gs, 1, 2, 0)
    g.buy(gs, 1, 0, 0)
    assert g.snapshot(gs)["players"][0]["available"] == 0
    for y in (1, 2):
        prior = deepcopy(p)
        target = gs["targets"][-1]
        extra = target - gs["stock"] + 15
        gs["order"]["batch"] += years.remaining(gs)
        gs["frame"] += 100
        produce(gs, extra)
        prior.update(coins=prior["coins"] + extra, stock=prior["stock"] + extra)
        assert p == prior
        assert gs["mills"] == 0 and not gs["finished"]
        m = g.snapshot(gs)
        assert m["years"]["index"] == y and m["years"]["base"] == target + 15
        assert m["pilot_ready"] and m["bonus"] == years.STAGES[y]["bonus"][0]
        assert m["players"][0]["available"] == 2 * y - 1
        assert m["players"][0]["papers"] >= 3
        assert m["years"]["remaining"] == y + 1
        assert gs == persistence.loads_state(persistence.dumps_state(gs))
    produce(gs, gs["targets"][-1])
    assert gs["mills"] == 4 and not gs["finished"]
    for i in range(3):
        gs["order"]["batch"] += 1
        g._progress(gs)
        assert gs["finished"] == (i == 2)
    assert gs["reason"] == "restored" and gs["mills"] == 5
    summary = g.summary(gs)
    assert summary["years"]["marks"] == [100, 200] and summary["years"]["remaining"] == 0
    assert summary["players"][0]["seals"] == [0, 0, 1] and summary["players"][0]["stock"] == gs["stock"]


def test_rotation_begins_next_frame_and_expires(farm):
    s = season(4)
    a, b, c, d = s["players"].values()
    for p, i in zip((a, b, c, d), (0, 1, 4, 8)):
        park(p, i)
    s["rare"].clear()
    run(s, farm)
    m = g.snapshot(s)
    assert [p["stock"] for p in m["players"]] == [1, 2, 4, 6] and a["credit"] == 5000
    assert m["years"]["rotation"] == 40
    a["levels"][3] = 1
    run(s, farm)
    assert a["assisted"] == 4 * 140 // 100
    for p in (a, b, c, d):
        p.update(x=0, z=0)
    run(s, farm, years.CATALOG["duration"] * g.HZ)
    assert g.snapshot(s)["years"]["rotation"] == 0


def test_paid_seals_cost_and_level_validation():
    s = season(2)
    p, q = s["players"].values()
    with pytest.raises(ValueError):
        g.invest(s, 1, None, 0)
    produce(s, years.CATALOG["costs"][0])
    g.invest(s, 1, None, 0)
    assert p["coins"] == 0 and p["extra_seals"] == 1 and q["extra_seals"] == 0
    g.invest(s, 1, 0, 0)
    g.invest(s, 1, 0, 1)
    g.invest(s, 2, 1, 0)
    old = deepcopy(s)
    for index, level in [
        (None, 0),
        (False, 0),
        (0, True),
        (0, 0),
        (0, 2),
        (-1, 0),
        (None, True),
        (None, 2),
        (3, 0),
        (1, 0),
    ]:
        with pytest.raises(ValueError):
            g.invest(s, 1, index, level)
        assert s == old
    assert g.snapshot(s)["players"][1]["available"] == 0
    produce(s, years.CATALOG["costs"][1])
    g.invest(s, 1, None, 1)
    g.invest(s, 1, 0, 2)
    g.activate(s, 1)
    assert p["power"] == (g.value(p, 4) + 3) * g.HZ
    assert q["power"] == 0 and p["coins"] == 0


def test_trade_processing_and_priority(farm):
    gs = season(2)
    a, b = gs["players"].values()
    a["seals"] = [0, 0, 3]
    b["seals"] = [0, 3, 0]
    b["levels"][3] = 1
    park(a, 0)
    park(b, 1)
    gs["rare"].clear()
    gs["order"].update(batch=3, until=99)
    run(gs, farm)
    assert a["fulfilled"] == 4 and b["fulfilled"] == 1
    assert gs["order"]["current"] == 5
    assert a["stock"] == 6
    assert b["assisted"] == 27
    assert b["stock"] == 29
    snapshot = g.snapshot(gs)
    assert snapshot["players"][1]["output"] == 20 * 162 // 100


def test_leaving_recalculates_only_current_targets():
    gs = season(6)
    produce(gs, gs["targets"][-1])
    gs["order"]["current"] = gs["order"]["goal"] - 1
    prior = deepcopy(gs["years"])
    g.depart(gs, 4)
    assert gs["years"] == prior
    assert gs["targets"] == years.goals(5, 1, prior["base"])
    assert gs["order"]["current"] < gs["order"]["goal"]
    with pytest.raises(ValueError):
        g.invest(gs, 4, 1, 0)


@pytest.mark.parametrize("mode", ["short", "standard", "long"])
def test_other_seasons_finish_at_five(mode):
    gs = season(1, mode)
    assert "years" not in g.snapshot(gs)
    with pytest.raises(ValueError):
        g.invest(gs, 1, 1, 0)
    produce(gs, gs["targets"][-1])
    assert gs["finished"] and "years" not in g.summary(gs)
