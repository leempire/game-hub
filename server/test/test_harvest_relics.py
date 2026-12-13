"""风仪的区域、共享、边界、旧存档与重放审计。"""

import pytest

from app import persistence
from app.game import harvest as g, harvest_relics as r
from app.harvest_map import region_world


def begin(region="prairie", seed=810):
    return g.create([dict(id=i + 1, nickname=str(i)) for i in range(2)], seed, region=region)


@pytest.mark.parametrize("region", ["prairie", "terrace", "rail"])
def test_all_seeds_obtainable(region):
    world = region_world(region)
    chosen = set()
    for seed in range(80):
        gs = begin(region, seed)
        pieces = gs["relics"]["pieces"]
        assert len({q["field"] for q in pieces}) == 6
        assert all(set(q) == {"field"} for q in g.snapshot(gs)["relics"]["pieces"])
        for i, item in enumerate(pieces):
            field, x, z = item["field"], item["x"], item["z"]
            chosen.add(field)
            a, b, c, d = world.areas[field]
            assert a + 4 <= x <= c - 4 and b + 4 <= z <= d - 4
            assert not world.blocked(x, world.ground(x, z) + 0.55, z, 1)
            if i == 0:
                assert x == 0
            else:
                assert (x - (a + c) / 2) ** 2 + (z - (b + d) / 2) ** 2 < r.CATALOG["reveal"] ** 2
    assert len(chosen) >= 12


def test_shared_without_double_charge():
    gs = begin()
    world = region_world("prairie")
    item = gs["relics"]["pieces"][0]
    a, b = gs["players"].values()
    a.update(x=34, z=item["z"])
    g.advance(gs, [1], world)
    info = g.snapshot(gs, 0)["relics"]
    assert info["pieces"][0]["x"] == 0 and not info["count"]
    a["x"] = 4.001
    b.update(x=0, z=a["z"])
    g.advance(gs, [1], world)
    assert not item["by"]
    a["x"] = 4
    g.advance(gs, [1, 2], world)
    for _ in range(20):
        g.advance(gs, [1, 2], world)
    msg = g.snapshot(gs)
    assert msg["relics"]["count"] == 1
    assert set(msg["relics"]["pieces"][0]) == {"field", "by"}
    assert [p["gears"] for p in msg["players"]] == [1, 1]
    g.modify(gs, 1, 0, 0)
    g.modify(gs, 2, 1, 0)
    assert a["mods"] == [1, 0, 0] and b["mods"] == [0, 1, 0]
    assert msg["players"][0]["mods"] == [0] * 3
    assert g.summary(gs)["relics"] == msg["relics"]
    assert g.snapshot(gs) == g.snapshot(persistence.loads_state(persistence.dumps_state(gs)))


def test_cannot_duplicate_or_forge():
    gs = begin()
    with pytest.raises(ValueError):
        g.modify(gs, 1, 1, 0)
    p = gs["players"][1]
    for i, q in enumerate(gs["relics"]["pieces"]):
        p.update(x=q["x"], z=q["z"])
        r.search(gs["relics"], p)
        assert gs["relics"]["bonus"] == [0, 0, 8, 8, 8, 20][i]
    g.modify(gs, 1, 0, 0)
    for i, n in [(0, 0), (0, True), (0, 1.0), (True, 0), (-1, 0), (3, 0), (1, -1), (1, 2)]:
        with pytest.raises(ValueError):
            g.modify(gs, 1, i, n)
    for k in [1, 2]:
        g.modify(gs, 1, 0, k)
    with pytest.raises(ValueError):
        g.modify(gs, 1, 0, 3)
    for k in [0, 1, 2]:
        g.modify(gs, 1, 1, k)
    assert r.field(100, p, 0, 20) == 141
    g.activate(gs, 1)
    assert r.field(100, p, 0, 20) == 195
    assert r.field(100, p, p["power"], 20) == 141
    with pytest.raises(ValueError):
        g.modify(gs, 1, 2, 0)
    assert r.helper(100, dict(mods=[0, 0, 3])) == 205


def test_legacy_without_salvage():
    gs = begin()
    del gs["relics"]
    for p in gs["players"].values():
        del p["mods"]
    g.advance(gs, [1], region_world("prairie"))
    assert "relics" not in g.snapshot(gs)
    assert "relics" not in g.summary(gs)
    with pytest.raises(ValueError):
        g.modify(gs, 1, 0, 0)
