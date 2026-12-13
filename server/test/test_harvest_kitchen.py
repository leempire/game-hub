"""加工队列、磨粉、并行玩家、幂等、防伪和断线。"""

from copy import deepcopy
import pytest

from app import persistence
from app.game import harvest as g, harvest_kitchen as kit
from app.harvest_map import region_world
from app.ws import _harvest_action


def start(n=2, region="prairie", mode="standard"):
    return g.create([dict(id=i + 1, nickname=str(i)) for i in range(n)], 7531, mode, region=region)


@pytest.mark.parametrize("region", ["prairie", "terrace", "rail"])
@pytest.mark.parametrize("mode", list(g.MODES))
def test_shared_and_private(region, mode):
    w = region_world(region)
    gs = start(region=region, mode=mode)
    x, y = gs["players"].values()
    for i in (1, 2):
        g.activate(gs, i)
    g.cook(gs, 1, 0, 0)
    g.cook(gs, 2, 3, 0)
    for frame in range(21 * g.HZ):
        if not frame % 4:
            for i in (1, 2):
                g.drive(gs, i, 0, -100, frame)
        g.advance(gs, {1, 2}, w)
        if gs["millhouse"]["bags"][0]:
            break
    h = gs["millhouse"]
    assert h["bags"][0] == 1
    assert x["kitchen"]["field"] == 12 and x["kitchen"]["stock"] == [0] * 4
    assert y["kitchen"]["field"] == 0 and y["kitchen"]["stock"] == [1, 0, 0, 0]
    assert sum(h["raw"]) + h["dose"] * (sum(h["bags"]) + sum(map(bool, h["until"]))) == x["area"] + y["area"]
    old = g.snapshot(gs)
    assert old == g.snapshot(persistence.loads_state(persistence.dumps_state(gs)))
    h["raw"][0] += 2
    g.advance(gs, {1, 2}, w)
    assert old["millhouse"]["raw"][0] + 2 <= h["raw"][0]
    assert old["players"][0]["kitchen"]["made"] == g.summary(gs)["players"][0]["made"]


def test_recipe_costs_level_up_and_stop():
    gs = start(1)
    w = region_world("prairie")
    me = gs["players"][1]
    k = me["kitchen"]
    k["stock"] = [7, 6, 7, 8]
    g.cook(gs, 1, 3, 0)
    for i, tier in enumerate((0, 0, 1, 1, 1, 2)):
        g.advance(gs, {1}, w)
        assert k["field"] == k["helper"] == kit.RECIPES[3]["field"][tier]
        assert k["made"] == [0, 0, 0, i + 1]
        gs["frame"] = k["until"] - 1
    g.advance(gs, {1}, w)
    assert not k["field"] and k["active"] == -1 and k["stock"] == [1, 0, 1, 2]
    g.cook(gs, 1, 0, 1)
    g.advance(gs, {1}, w)
    assert k["active"] == 0 and k["stock"] == [1, 0, 1, 1]
    g.cook(gs, 1, 2, 2)
    g.advance(gs, {1}, w)
    assert k["active"] == 0
    gs["frame"] = k["until"] - 1
    g.advance(gs, {1}, w)
    assert k["active"] == 2 and k["helper"] == 108 and not k["field"]
    g.cook(gs, 1, -1, 3)
    gs["frame"] = k["until"] - 1
    g.advance(gs, {1}, w)
    assert k["active"] == -1 and not k["helper"] and k["stock"] == [1, 0, 0, 1]


def test_yield_and_helper_apply_without_retroactive_gain():
    a = start(1)
    w = region_world("prairie")
    me = a["players"][1]
    me["levels"][3] = 4
    me["kitchen"]["stock"] = [1] * 4
    b = deepcopy(a)
    g.cook(b, 1, 3, 0)
    for frame in range(160):
        for gs in (a, b):
            if not frame % 5:
                g.drive(gs, 1, 0, -100, frame)
            g.advance(gs, {1}, w)
    p = b["players"][1]
    assert p["area"] == me["area"] > 0 and p["assisted"] > me["assisted"]
    assert p["stock"] - p["assisted"] > me["stock"] - me["assisted"]
    assert p["stock"] == b["stock"] == p["coins"]
    # 订单提前交付，先有双重加成，订单先到期，最后只剩磨坊。
    assert b["frame"] < b["order"]["until"] < p["kitchen"]["until"]

    def output():
        return g.snapshot(b)["players"][0]["output"]

    assert output() == 167 * g.MULTIPLIERS[b["mills"]] * (100 + g.RESEARCH["festival"]) // 100
    g.stop(b, 1)
    while b["frame"] < b["order"]["until"]:
        g.advance(b, {1}, w)
    assert output() == 167 * g.MULTIPLIERS[b["mills"]]
    while b["frame"] < 36 * g.HZ + 1:
        g.advance(b, {1}, w)
    assert output() == 102 * g.MULTIPLIERS[b["mills"]]
    assert p["kitchen"]["active"] == -1


def test_offline_independent_lines_and_old_season():
    gs = start()
    w = region_world("prairie")
    g.cook(gs, 2, 0, 0)
    h = gs["millhouse"]
    h["raw"] = [h["dose"]] * 4
    g.advance(gs, {1}, w)
    assert h["until"] == [gs["frame"] + kit.CATALOG["seconds"] * g.HZ] * 4
    frozen = deepcopy(gs)
    g.advance(gs, set(), w)
    assert frozen == gs
    for _ in range(kit.CATALOG["seconds"] * g.HZ):
        g.advance(gs, {1}, w)
    assert gs["players"][2]["kitchen"]["stock"] == [1] * 4
    g.advance(gs, {1, 2}, w)
    assert sum(gs["players"][2]["kitchen"]["stock"]) == 3
    g.depart(gs, 1)
    assert h["dose"] == kit.dose(1)
    del gs["millhouse"]
    for p in gs["players"].values():
        del p["kitchen"]
    with pytest.raises(ValueError):
        g.cook(gs, 2, 0, 1)
    g.advance(gs, {2}, w)
    assert "millhouse" not in g.snapshot(gs) and "millhouse" not in g.summary(gs)


def test_server_only_recipe_selection(monkeypatch):
    monkeypatch.setattr("app.ws.rm._touch_activity", lambda room: None)
    gs = start()
    cmd = dict(type="harvest_action", op="cook", seed=gs["seed"], index=1, revision=0)

    def send(**args):
        _harvest_action(dict(game_state=gs, code="kitchen"), 1, cmd | args)

    for bad in (
        dict(seed=1),
        dict(index=-2),
        dict(index=4),
        dict(index=False),
        dict(index="1"),
        dict(revision=True),
        dict(revision=1),
    ):
        with pytest.raises(ValueError):
            send(**bad)
    send(remaining=999, stock=[100] * 4, field=100)
    assert gs["players"][1]["kitchen"]["stock"] == [0] * 4
    with pytest.raises(ValueError):
        send()
    with pytest.raises(ValueError):
        send(revision=1)
    send(index=-1, revision=1)
    g.depart(gs, 1)
    with pytest.raises(ValueError):
        send(revision=2)
