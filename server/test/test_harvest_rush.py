"""三分钟冲刺的分档、超时、掉线、换牌、过期指令及收益对账。"""

from copy import deepcopy
from contextlib import ExitStack

import pytest

from app.game import harvest as g, harvest_rush as r
from app import persistence, room_manager as rm, database
from app.harvest_map import region_world
from test_ws_harvest import recv, user, client, isolated_rooms  # noqa: F401


def start(n=1, region="prairie", mode="rush"):
    return g.create([dict(id=i, nickname=f"司机{i}") for i in range(1, n + 1)], 123, mode, region=region)


def test_unrelated_modes_unchanged():
    for mode in ("short", "standard", "long", "years"):
        gs = start(mode=mode)
        assert "rush" not in g.snapshot(gs) and "draft" not in gs["players"][1]
        with pytest.raises(ValueError):
            g.draft(gs, 1, 0, 0)


@pytest.mark.parametrize("region", ["prairie", "terrace", "rail"])
def test_final_frame_counts_and_is_terminal(region):
    gs = start(2, region)
    w = region_world(region)
    gs["stock"] = gs["targets"][-1] - 1
    gs["frame"] = r.LIMIT - 1
    p = gs["players"][1]
    p["stock"] = gs["stock"]
    p["area"] = 100
    p["levels"][3] = 1
    g.advance(gs, set(), w)
    assert gs["frame"] == 3599 and not gs["finished"]
    g.advance(gs, {1}, w)
    assert gs["finished"] and gs["reason"] == "restored" and gs["mills"] == 5
    snap = g.snapshot(gs, 3598)
    assert snap["full"] and snap["rush"]["grade"] == 1 and snap["players"][0]["career"]["gain"] == 5
    assert snap["players"][1]["career"]["gain"] == 0
    g.advance(gs, {1, 2}, w)
    assert g.snapshot(gs) == snap
    with pytest.raises(ValueError):
        g.draft(gs, 1, 0, 0)
    assert g.summary(gs)["seconds"] == 180 and g.summary(gs)["rush"] == snap["rush"]


def test_failed_run_does_not_grant_career():
    gs = start()
    gs["frame"] = 3599
    gs["players"][1]["area"] = 900
    g.advance(gs, {1}, region_world("prairie"))
    assert gs["reason"] == "timeout" and gs["finished"]
    snap = g.summary(gs)
    assert snap["rush"]["grade"] == 0 and snap["players"][0]["career"]["gain"] == 0


def test_keep_playing_after_five_and_adjust_on_departure():
    gs = start(3)
    gs["stock"] = g.goals(2, "rush")[-1]
    g._progress(gs)
    assert gs["mills"] == 4
    g.depart(gs, 3)
    assert gs["mills"] == 5 and not gs["finished"]
    assert r.report(gs) == r.report({**start(2), "stock": gs["stock"]})
    for grade, t in enumerate(g.snapshot(gs)["rush"]["thresholds"], 1):
        gs["stock"] = t - 1
        assert r.report(gs)["rush"]["grade"] == grade - 1
        gs["stock"] = t
        assert r.report(gs)["rush"]["grade"] == grade
    with pytest.raises(ValueError):
        g.draft(gs, 3, 0, 0)
    g.depart(gs, 1)
    g.depart(gs, 2)
    assert gs["finished"] and gs["reason"] == "abandoned"


@pytest.mark.parametrize("branch", [0, 1, 2])
def test_ten_personal_choices_level_caps_and_deterministic_restore(branch):
    gs = start(2)
    gs["mills"] = 5
    gs["order"]["batch"] = 10
    other = deepcopy(gs["players"][2]["draft"])
    for rev in range(10):
        d = gs["players"][1]["draft"]
        assert len(set(d["offer"])) == 3
        assert all(0 <= d["levels"][i] < 3 and i // 4 == k for k, i in enumerate(d["offer"]))
        again = persistence.loads_state(persistence.dumps_state(gs))
        for s in (gs, again):
            g.draft(s, 1, branch, rev)
        assert gs == again
    assert sum(d["levels"]) == d["branches"][branch] == 10 and max(d["levels"]) == 3
    assert gs["players"][2]["draft"] == other
    with pytest.raises(ValueError):
        g.draft(gs, 1, branch, 10)
    assert g.summary(gs)["players"][0]["draft"] == dict(levels=d["levels"], branches=d["branches"])
    snapshot = g.snapshot(gs)["players"][0]["draft"]
    snapshot["levels"][0] = 100
    assert d["levels"][0] <= 3


def test_rerolls_and_old_revision_are_atomic():
    gs = start()
    d = gs["players"][1]["draft"]
    for i in range(2):
        old = d["offer"][:]
        g.draft(gs, 1, -1, i)
        assert not set(old).intersection(d["offer"])
    assert d["rerolls"] == 0 and r.available(gs, d) == 1
    before = deepcopy(gs)
    for slot, rev in ((-1, 2), (0, 1), (3, 2), (None, 2), (True, 2), (0, 2.0), (-2, 2)):
        with pytest.raises(ValueError):
            g.draft(gs, 1, slot, rev)
        assert before == gs
    g.draft(gs, 1, 0, 2)
    assert r.available(gs, d) == 0
    gs["order"]["batch"] = 1
    assert r.available(gs, d) == 1


def test_effects_and_team_accounting():
    gs = start()
    p = gs["players"][1]
    d = p["draft"]
    d.update(levels=[1] * 12, branches=[4] * 3)
    p["power"] = 5
    assert r.field(d, p, 100, True, 1) == 100 + 13 + 45 + 34 + 34 + 55
    p["pilot"] = {"field": 0}
    assert r.field(d, p, 100, False, 6) == 100 + 13 + 22 + 17 + 24
    assert r.income(p, 2700, 100) == 100
    assert r.income(p, 2701, 135) == 135 * (100 + 18 + 24 + 33) // 100
    assert r.helper(p, 100, 3) == 100 + 110 + 32 * 3


def test_priority_crops_and_rare_not_double_counted():
    gs = start(2)
    world = region_world("prairie")
    f = world.data["fields"][0]
    rect = world.areas[0]
    a, b, _, _ = rect
    gs["rare"] = {f["start"]}
    gs["order"]["crop"] = f["crop"]
    for uid, p in gs["players"].items():
        p.update(x=a + g.CELL * 0.5, z=b + g.CELL * 0.5)
        p["draft"]["levels"][2] = 1
        p["draft"]["levels"][5] = 1
        out = g._gather(gs, p, f, rect, g.CELL * 0.4, 1)
        assert out == (100 * gs["yields"][f["crop"]] * (g.RARE + 8) if uid == 1 else 0)
    assert gs["order"]["current"] == g.RESEARCH["priority"] + 1


@pytest.mark.parametrize("won", [False, True])
def test_rush_room_capability_and_ws(client, won):  # noqa: F811
    a, b = [user(client, "rusher" + str(i)) for i in range(2)]
    flag = "X-GameHub-Game-Capability"
    a[2][flag] = "harvest,harvest_rush"
    b[2][flag] = "harvest"
    code = client.post("/api/rooms", headers=a[2], json=dict(game="harvest")).json()["code"]
    url = f"/api/rooms/{code}"
    assert client.post(url + "/join", headers=b[2], json={}).status_code == 200

    def join(stack, user):
        ws = stack.enter_context(
            client.websocket_connect(f"/ws/room/{code}?token={user[1]}&game_capability={user[2][flag]}")
        )
        return ws, recv(ws, "sync")

    with ExitStack() as stack:
        h, _ = join(stack, a)
        with ExitStack() as old:
            guest, _ = join(old, b)
            h.send_json(dict(type="room_setting", key="season", value="rush"))
            assert "丰收冲刺" in str(recv(guest, "lobby"))
            assert client.get(url, headers=b[2]).status_code == 409
            assert not client.get("/api/rooms?game=harvest", headers=b[2]).json()["items"]
            h.send_json(dict(type="start"))
            assert "丰收冲刺" in recv(h, "error")["message"]
        b[2][flag] = a[2][flag]
        guest, _ = join(stack, b)
        guest.send_json(dict(type="ready"))
        for _ in range(10):
            if recv(h, "lobby")["room"]["players"][1]["ready"]:
                break
        h.send_json(dict(type="start"))
        one = recv(h, "game_start")["game"]
        assert one["rush"]["limit"] == 3600 and one == recv(guest, "game_start")["game"]
        msg = dict(type="harvest_action", seed=one["seed"], op="draft", index=1, revision=0)
        h.send_json(msg)
        h.send_json(msg)
        assert "改装" in recv(h, "error")["message"]
        state = rm.get_room(code)["game_state"]
        assert state["players"][one["players"][0]["id"]]["draft"]["branches"] == [0, 1, 0]

        async def close_run():
            state["frame"] = r.LIMIT - 2
            if won:
                state["stock"] = r.report(state)["rush"]["thresholds"][2]
                p = state["players"][one["players"][0]["id"]]
                p["stock"] = state["stock"]
                p["area"] = 100

        client.portal.call(close_run)
        final = recv(h, "game_over")["game"]
        assert final == recv(guest, "game_over")["game"] and final["frame"] == 3600
        assert final["reason"] == ("restored" if won else "timeout")
        assert final["rush"]["grade"] == (3 if won else 0)
        assert rm.get_room(code)["status"] == "waiting"
        for account in (a, b):
            record = database.get_user_history(account[0])["items"][0]["snapshot"]
            assert record["rush"] == final["rush"] and record["seconds"] == 180
            assert record["players"][0]["draft"]["branches"] == [0, 1, 0]
            assert record["players"][0]["career"]["gain"] == (5 if won else 0)
