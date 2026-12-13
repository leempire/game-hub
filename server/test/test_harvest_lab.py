"""订单按成功收割的格数分配。研究决策和收益属于操作者，团队共享进度。"""

from copy import deepcopy
from pathlib import Path
import pytest

from app.game import harvest as g
from app.game.harvest_world import CELL, FIELDS, Prairie


@pytest.fixture(scope="module")
def farm():
    return Prairie(Path(g.__file__).with_name("harvest_land.bin").read_bytes())


def season(n=1):
    return g.create([dict(id=i + 1, nickname=str(i + 1)) for i in range(n)], 777)


def park(p, index):
    f = FIELDS[index]
    p.update(x=f["x"] + CELL / 2, z=f["z"] + CELL / 2)


def run(s, farm, n=g.HZ):
    for i in range(n):
        g.advance(s, s["players"].keys(), farm)


def test_a_cell_is_delivered_once_and_team_buff_starts_next_frame(farm):
    s = season(3)
    a, b, c = s["players"].values()
    for p in (a, b):
        park(p, 0)
    park(c, 1)
    s["rare"].clear()
    s["order"]["goal"] = 4
    run(s, farm)
    assert sorted([a["fulfilled"], b["fulfilled"]]) == [0, 3]
    assert c["fulfilled"] == 1
    assert s["stock"] == 3 and s["order"]["batch"] == 1
    assert s["order"]["current"] == 0 and s["order"]["crop"] == 1
    assert [p["papers"] for p in g.snapshot(s)["players"]] == [1] * 3
    for p in (a, b, c):
        p["levels"][3] = 3
    before = deepcopy(s)
    for i in range(g.HZ):
        g.advance(s, [], farm)
    assert s == before
    run(s, farm)
    extra = g.value(a, 3) * (100 + g.RESEARCH["festival"]) // 100
    assert a["assisted"] == b["assisted"] == c["assisted"] == extra
    assert s["stock"] == 3 + 3 * extra
    assert s["order"]["current"] == 0


@pytest.mark.parametrize("bad", [-1, True, False, 4, 1.0, {}, [], None, "1"])
def test_research_rejects_bad_input_even_with_points(bad):
    s = season()
    s["order"]["batch"] = 1
    old = deepcopy(s)
    for i, level in [(bad, 0), (0, bad)]:
        with pytest.raises(ValueError):
            g.research(s, 1, i, level)
    assert old == s


def test_personal_choices_and_costs():
    s = season(2)
    a, b = s["players"].values()
    with pytest.raises(ValueError):
        g.research(s, 1, 0, 0)
    s["order"]["batch"] = 1
    g.research(s, 1, 0, 0)
    with pytest.raises(ValueError):
        g.research(s, 1, 0, 0)
    with pytest.raises(ValueError):
        g.research(s, 1, 1, 0)
    g.research(s, 2, 2, 0)
    assert a["tech"] == [1, 0, 0] and b["tech"] == [0, 0, 1]
    g.activate(s, 1)
    assert a["ready"] == 18 * g.HZ
    s["mills"] = 4
    s["order"]["batch"] = 10
    g.research(s, 1, 0, 1)
    with pytest.raises(ValueError):
        g.research(s, 1, 0, 2)
    a["coins"] = sum(g.RESEARCH["costs"]) * 2
    for i, j in [(0, 2), (1, 0)]:
        for level in range(j, 4):
            g.research(s, 1, i, level)
    assert not a["coins"]
    assert g.effects(a, 1)[2] == 3
    assert g.effects(a, 1)[0] > g.value(a, 0) * g.POWER["width"]
    with pytest.raises(ValueError):
        g.research(s, 1, 0, 4)
    with pytest.raises(ValueError):
        g.research(s, 1, 2, 0)
    view = g.snapshot(s)
    assert [p["papers"] for p in view["players"]] == [0, 7]
    view["players"][0]["tech"][0] = 0
    assert a["tech"][0] == 4
    assert g.summary(s)["deliveries"] == 10
    g.depart(s, 2)
    with pytest.raises(ValueError):
        g.research(s, 2, 2, 1)


def test_seed_and_machine_combos_do_not_inflate_other_players(farm):
    s = season(2)
    a, b = s["players"].values()
    park(a, 0)
    park(b, 1)
    a["tech"] = [0, 4, 0]
    b["tech"] = [0, 0, 4]
    s["order"]["batch"] = 10
    s["rare"] = {0}
    b["levels"][3] = 2
    g.activate(s, 2)
    run(s, farm)
    # 金穗、双实、订单作物、丰年四项叠乘。机务获得助手加速和半份拾穗。
    assert a["stock"] == 42 and a["fertile"] == s["frame"] + 4 * g.HZ
    assert a["assisted"] == 0 and b["rare"] == 0
    assert b["assisted"] == (g.value(b, 3) * 7 // 5 + 2) * 4
    assert b["stock"] == 5 + b["assisted"] and b["credit"] == 0
    assert a["stock"] + b["stock"] == s["stock"]
    future = s["frame"] + 7 * g.HZ
    assert g._helper(b, future) == (g.value(b, 3) * 7 // 5 + 2)


def test_existing_season_without_order_uses_its_original_rules(farm):
    s = season()
    del s["order"]
    p = s["players"][1]
    for k in ["tech", "fulfilled", "credit", "fertile", "overtime"]:
        del p[k]
    park(p, 0)
    s["rare"] = {0}
    run(s, farm)
    assert p["coins"] == g.RARE
    with pytest.raises(ValueError):
        g.research(s, 1, 0, 0)
    assert "order" not in g.snapshot(s)
    assert "tech" not in g.summary(s)["players"][0]


def test_departure_cannot_complete_an_order():
    s = season(4)
    s["order"]["current"] = s["order"]["goal"] - 2
    g.depart(s, 2)
    assert s["order"]["batch"] == 0
    assert s["order"]["current"] == s["order"]["goal"] - 1


def test_fraction_is_retained_between_harvest_frames(farm):
    s = season()
    s["rare"].clear()
    s["order"]["batch"] = 3
    p = s["players"][1]
    p["tech"] = [0, 0, 2]
    park(p, 1)
    run(s, farm)
    assert p["credit"] == 5000 and p["stock"] - p["assisted"] == 2
    p["x"] += CELL
    run(s, farm)
    assert p["credit"] == 0 and p["stock"] - p["assisted"] == 5
