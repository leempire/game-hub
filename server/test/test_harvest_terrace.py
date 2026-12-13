"""各地区全体田格、四区水车、多人奖励与静态版本核验。"""

from contextlib import ExitStack
from itertools import product

import pytest

from app.game import harvest as game
from app.game.harvest_world import CELL, LIMIT
from app.game import harvest_terrace as t, harvest_rail as rail
from app.harvest_map import region_world, prairie
from app import persistence, room_manager as rm
from test_ws_harvest import recv, user, client, isolated_rooms  # noqa: F401


def create(n=1, mode="standard", region=t.KEY):
    return game.create([dict(id=i + 1, nickname=str(i)) for i in range(n)], 193, mode, region=region)


@pytest.mark.parametrize("farm,size", [(t, 17926), (rail, 20483)])
def test_whole_crop_area(farm, size):
    w = region_world(farm.KEY)
    assert region_world(farm.KEY) is w and w is not prairie()
    assert len(w.data["places"]) == len(game.MILESTONES)
    if farm is t:
        assert set(f["zone"] for f in t.FIELDS) == set(range(len(t.WHEELS)))
    assert w.data["size"] == size
    total = 0
    for i, (f, (a, b, c, d)) in enumerate(zip(w.data["fields"], w.areas)):
        assert f["start"] == total
        assert -LIMIT <= a < c <= LIMIT and -LIMIT <= b < d <= LIMIT
        assert all(x >= c or z >= d or u <= a or v <= b for x, z, u, v in w.areas[:i])
        for row in range(f["rows"]):
            for col in range(f["cols"]):
                x = a + (col + 0.5) * CELL
                z = b + (row + 0.5) * CELL
                assert w.terrain(x, z) > 0.2
                assert not w.blocked(x, w.ground(x, z) + 0.55, z, w.rules["radius"])
                total += 1
    assert total == farm.SIZE
    for p in create(6, region=farm.KEY)["players"].values():
        assert not w.blocked(p["x"], w.ground(p["x"], p["z"]), p["z"], 1)
    for wheel in t.WHEELS if farm is t else []:
        assert w.blocked(wheel["x"], w.ground(wheel["x"], wheel["z"]) + 0.5, wheel["z"])
    assert max(create(region=farm.KEY)["rare"]) < total
    with pytest.raises(ValueError):
        game.create([dict(id=1, nickname="甲")], 123, region="unknown")


@pytest.mark.parametrize("farm", [t, rail])
def test_real_routes_all_fields(farm):
    w = region_world(farm.KEY)
    gs = create(region=farm.KEY)
    gs["order"]["batch"] = 1
    p = gs["players"][1]
    p.update(navigator=3, levels=[7, 6, 0, 0, 4], tech=[4, 0, 0])
    starts = [(0, 131)] + [((a + c) / 2, (b + d) / 2) for a, b, c, d in w.areas]
    for (x, z), i in product(starts, range(len(farm.FIELDS))):
        p.update(x=x, z=z, power=2500)
        game.navigate(gs, 1, w, i)
        for frame in range(1, 1501):
            gs["frame"] = frame
            game._move(gs, w, p, frame)
            assert p["pilot"], (x, z, i, p)
            if p["pilot"]["lane"] is not None:
                a, b, c, d = w.areas[i]
                assert a <= p["x"] <= c and b <= p["z"] <= d
                break
        else:
            raise AssertionError((x, z, i))


@pytest.mark.parametrize("mode", ["standard", "years"])
def test_four_wheels_rewards_shared_and_rejoin(mode):
    w = region_world(t.KEY)
    gs = create(4, mode)
    flow = gs["flow"]
    before = game.snapshot(gs)
    gs["rare"].clear()
    flow["progress"] = [flow["goal"] - 1] * 4
    for p, k in zip(gs["players"].values(), [0, 6, 12, 15]):
        f = t.FIELDS[k]
        p.update(x=f["x"] + CELL / 2, z=f["z"] + CELL / 2)
    gs["frame"] = 19
    game.advance(gs, set(range(1, 5)), w)
    assert flow["opened"] == 4 and flow["bonus"] == t.FLOW["step"] * 4 + t.FLOW["connected"]
    assert set(flow["progress"]) == {flow["goal"]}
    assert before["flow"]["progress"] == [0] * 4
    msg = game.snapshot(gs, 19)
    assert not msg["full"] and msg["flow"] == flow and msg["region"] == t.KEY
    assert len(msg["cuts"]) == 4
    assert gs["players"][1]["stock"] == gs["players"][2]["stock"] == gs["players"][3]["stock"]
    copy = persistence.loads_state(persistence.dumps_state(gs))
    for state in (copy, gs):
        state["players"][1]["x"] += CELL
        for _ in range(20):
            game.advance(state, {1}, w)
    assert game.snapshot(gs) == game.snapshot(copy)
    assert game.summary(gs)["flow"] == flow
    assert gs["players"][1]["credit"] > 0 or mode == "years"


def test_overlapping_tiles_give_one_progress_and_correct_growth():
    w = region_world(t.KEY)
    gs = create(2)
    gs["frame"] = 19
    for p in gs["players"].values():
        p.update(x=t.FIELDS[0]["x"] + CELL * 0.5, z=t.FIELDS[0]["z"] + CELL * 0.5)
    game.advance(gs, {1, 2}, w)
    assert gs["flow"]["progress"] == [1, 0, 0, 0]
    assert gs["cuts"][0] == 20 + t.CROPS[0]["seconds"] * game.HZ
    game.advance(gs, {1, 2}, w)
    assert gs["flow"]["progress"] == [1, 0, 0, 0]


@pytest.mark.parametrize("farm,title,key", [(t, "云溪梯田", "flow"), (rail, "赤岩高原", "train")])
def test_map_change_supported_clients_and_reconnect(client, farm, title, key):  # noqa: F811
    a, b = [user(client, "drycrop" + str(i)) for i in range(2)]
    flag = "X-GameHub-Game-Capability"
    new = "harvest,harvest_" + farm.KEY
    a[2][flag] = new
    b[2][flag] = "harvest,harvest_terrace" if farm is rail else "harvest"
    api = "/api/harvest?region=" + farm.KEY
    assert client.get(api).status_code in (401, 403)
    data = client.get(api, headers=a[2]).json()
    assert data["size"] == farm.SIZE
    if farm is rail:
        assert data["rail"] == rail.TIMETABLE
    else:
        assert data["flow"] == t.FLOW
    assert client.get("/api/harvest?region=missing", headers=a[2]).status_code == 422
    code = client.post("/api/rooms", headers=a[2], json=dict(game="harvest")).json()["code"]
    url = f"/api/rooms/{code}"
    assert client.post(url + "/join", headers=b[2], json={}).status_code == 200

    def connect(stack, acc):
        ws = stack.enter_context(
            client.websocket_connect(f"/ws/room/{code}?token={acc[1]}&game_capability={acc[2][flag]}")
        )
        return ws, recv(ws, "sync")

    with ExitStack() as stack:
        host, _ = connect(stack, a)
        with ExitStack() as old:
            guest, _ = connect(old, b)
            host.send_json(dict(type="room_setting", key="region", value=farm.KEY))
            assert title in str(recv(guest, "lobby"))
            assert client.get(url, headers=b[2]).status_code == 409
            assert not client.get("/api/rooms?game=harvest", headers=b[2]).json()["items"]
            host.send_json(dict(type="start"))
            assert title[-2:] in recv(host, "error")["message"]
        b[2][flag] = new
        with ExitStack() as current:
            guest, _ = connect(current, b)
            guest.send_json(dict(type="ready"))
            for _ in range(10):
                lobby = recv(host, "lobby")["room"]
                if lobby["players"][1]["ready"]:
                    break
            host.send_json(dict(type="start"))
            one = recv(host, "game_start")["game"]
            two = recv(guest, "game_start")["game"]
            assert one == two and one["region"] == farm.KEY and one[key] == create(2, region=farm.KEY)[key]
        _, sync = connect(stack, b)
        assert sync["game"]["region"] == farm.KEY and sync["game"]["full"]
        assert rm.get_room(code)["game_state"][key] == one[key]


@pytest.mark.parametrize("follow", [True, False])
def test_first_field_exhausted_before_contract_ends(follow):
    w = region_world(t.KEY)
    gs = create()
    gs["order"].update(batch=1, crop=0)
    p = gs["players"][1]
    f = t.FIELDS[0]
    p.update(navigator=3, x=f["x"] + 2, z=f["z"] + 2)
    game.navigate(gs, 1, w, 0, follow=follow)
    assert p["pilot"]["field"] == 0
    # 这一行尚未收尾时，跟单也不能突然转向。
    p["pilot"].update(lane=p["x"], path=[(p["x"], p["z"] + 6)])
    gs["cuts"].update({i: 252 for i in range(f["cols"] * f["rows"])})
    game._move(gs, w, p, 1)
    assert p["pilot"]["field"] == 0
    p["pilot"]["path"] = []
    game._move(gs, w, p, 2)
    dest = p["pilot"]["field"]
    assert (dest != 0) == follow and t.FIELDS[dest]["crop"] == 0
    assert p["pilot"]["batch"] == 1
