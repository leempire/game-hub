"""使用实际车速、碰撞和地块验证路线。"""

from copy import deepcopy
from itertools import product
import pytest

from app.game import harvest as game
from app.game.harvest_world import FIELD_BOUNDS, FIELDS
from app.harvest_map import prairie


def season(n=1):
    return game.create([{"nickname": str(i), "id": i} for i in range(1, n + 1)], 21788)


def ready(n=1):
    gs = season(n)
    gs["order"]["batch"] = 1
    return gs


def inside(p, i):
    a, b, c, d = FIELD_BOUNDS[i]
    return a <= p["x"] <= c and b <= p["z"] <= d


@pytest.mark.parametrize("wind", [False, True])
def test_all_fields_by_road(wind):
    world = prairie()
    starts = [(0, 131)] + [((a + c) / 2, (b + d) / 2) for a, b, c, d in FIELD_BOUNDS]
    gs = ready()
    p = gs["players"][1]
    p.update(navigator=3, levels=[7, 6, 0, 0, 4], tech=[4, 0, 0])
    for (x, z), i in product(starts, range(len(FIELDS))):
        p.update(x=x, z=z, power=5000 if wind else 0)
        game.navigate(gs, 1, world, i)
        for frame in range(1, 1501):
            gs["frame"] = frame
            game._move(gs, world, p, frame)
            assert p.get("pilot"), (x, z, i, p)
            if p["pilot"]["lane"] is not None:
                assert inside(p, i)
                break
        else:
            raise AssertionError((x, z, i, p))


def test_validated_settings_and_atomic_upgrade():
    w = prairie()
    gs = season()
    p = gs["players"][1]
    assert not game.snapshot(gs)["pilot_ready"]
    with pytest.raises(ValueError):
        game.navigate(gs, 1, w, 1)
    with pytest.raises(ValueError):
        game.tune(gs, 1, 0)
    gs["mills"] = 1
    assert game.snapshot(gs)["pilot_ready"]
    for index in (None, False, True, 1.0, {}, -1, len(FIELDS)):
        with pytest.raises(ValueError):
            game.navigate(gs, 1, w, index)
    with pytest.raises(ValueError):
        game.navigate(gs, 1, w, follow=True)
    for i, entry in enumerate(game.catalog()["pilot"]["stages"][1:]):
        p["coins"] = entry["price"] - 1
        with pytest.raises(ValueError):
            game.tune(gs, 1, i)
        p["coins"] += 1
        game.tune(gs, 1, i)
        assert p["navigator"] == i + 1 and p["coins"] == 0
        with pytest.raises(ValueError):
            game.tune(gs, 1, i)
    with pytest.raises(ValueError):
        game.tune(gs, 1, p["navigator"])
    del p["navigator"]
    assert "pilot_ready" not in game.snapshot(gs)
    with pytest.raises(ValueError):
        game.navigate(gs, 1, w, 0)


def test_real_rows_and_immediate_control():
    w = prairie()
    gs = ready(2)
    p, q = gs["players"].values()
    for i in (1, 2):
        game.navigate(gs, i, w, 0)
    for _ in range(250):
        game.advance(gs, {1, 2}, w)
    assert p["guided"] == p["area"] > 15 and q["guided"] == q["area"] > 15
    assert p["pilot"]["lane"] != q["pilot"]["lane"]
    assert p["area"] + q["area"] == len(gs["cuts"])
    before = p["x"]
    game.drive(gs, 1, 100, 0, 21)
    game.advance(gs, {1, 2}, w)
    assert p["pilot"] is None and p["x"] > before
    assert q["pilot"] is not None
    game.advance(gs, {1}, w)
    assert q["pilot"] is None and q["speed"] == 0
    game.navigate(gs, 1, w, 7)
    game.home(gs, 1)
    assert p["pilot"] is None
    game.navigate(gs, 1, w, 7)
    game.depart(gs, 1)
    assert p["pilot"] is None
    assert game.summary(gs)["players"][0]["guided"] > 0


def test_order_routing_chooses_different_jobs_and_switches_crop():
    w = prairie()
    gs = ready(2)
    p, q = gs["players"].values()
    for i in (1, 2):
        gs["players"][i]["navigator"] = 3
        game.navigate(gs, i, w, follow=True)
    assert p["pilot"]["field"] != q["pilot"]["field"]
    state = deepcopy(gs)
    view = game.snapshot(gs)
    view["players"][0]["pilot"]["field"] = -1
    assert gs == state
    for _ in range(1300):
        game.advance(gs, {1, 2}, w)
        if gs["order"]["batch"] >= 2 and p["pilot"]["batch"] >= 2 and q["pilot"]["batch"] >= 2:
            break
    assert gs["order"]["batch"] >= 2
    assert p["ready"] > 0 and q["ready"] > 0
    for d in (p, q):
        assert FIELDS[d["pilot"]["field"]]["crop"] == gs["order"]["crop"]
        assert d["area"] > 0


def test_delivered_crop_receives_seed_and_old_rooms_keep_baseline():
    gs = season()
    w = prairie()
    gs["rare"].clear()
    p = gs["players"][1]
    x, z = FIELD_BOUNDS[0][:2]
    p.update(x=x + 1.25, z=z + 1.25)
    gs["order"]["goal"] = 1
    gs["frame"] = game.HZ - 1
    game.advance(gs, {1}, w)
    assert p["stock"] == 1 and gs["yields"] == [2, 2, 4, 6]
    snapshot = game.snapshot(gs)
    snapshot["yields"][0] = 500
    assert gs["yields"][0] == 2
    gs["order"]["until"] = 0
    p["x"] += 2.5
    gs["frame"] = game.HZ * 2 - 1
    game.advance(gs, {1}, w)
    assert p["stock"] == 3
    for _ in range(32):
        gs["order"]["current"] = gs["order"]["goal"]
        game._delivery(gs, 1)
    assert gs["yields"] == [4, 4, 5, 7]
    del gs["yields"]
    del p["navigator"]
    gs["order"]["current"] = gs["order"]["goal"]
    game._delivery(gs, 2)
    assert "pilot_ready" not in game.snapshot(gs) and "yields" not in game.snapshot(gs)
