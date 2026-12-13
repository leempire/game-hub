"""风穗原野。真实房间协议、跨端增量、落盘和结算。"""

from contextlib import ExitStack
import json

import pytest
from test_ws_uttt import client as isolated_rooms, recv, user  # noqa: F401
from app import database, persistence, room_manager as rm, ws as links
from app.game import harvest


@pytest.fixture
def client(isolated_rooms):  # noqa: F811
    return isolated_rooms


def connect(stack, client, code, acc):
    return stack.enter_context(
        client.websocket_connect(f"/ws/room/{code}?token={acc[1]}&game_capability=harvest")
    )


def launch(client, stack, count=2, mode="short"):
    accounts = [user(client, f"harvest_ws_{i}") for i in range(count)]
    for acc in accounts:
        acc[2]["X-GameHub-Game-Capability"] = "harvest"
    room = client.post("/api/rooms", json={"game": "harvest"}, headers=accounts[0][2]).json()
    assert room["max_players"] == 6 and [s["key"] for s in room["settings"]] == ["season","region"]
    code = room["code"]
    for acc in accounts[1:]:
        assert client.post(f"/api/rooms/{code}/join", json={}, headers=acc[2]).status_code == 200
    sockets = [connect(stack, client, code, acc) for acc in accounts]
    for sock in sockets:
        recv(sock, "sync")
    sockets[0].send_json({"type": "room_setting", "key": "season", "value": mode})
    for sock in sockets[1:]:
        sock.send_json({"type": "ready"})
    if count > 1:
        for _ in range(10):
            players = recv(sockets[0], "lobby")["room"]["players"]
            if all(p["ready"] for p in players[1:]):
                break
    sockets[0].send_json({"type": "start"})
    starts = [recv(sock, "game_start")["game"] for sock in sockets]
    assert all(g == starts[0] for g in starts)
    assert starts[0]["mode"] == mode and starts[0]["full"]
    return code, accounts, sockets, starts[0]


def state(ws, action):
    for _ in range(25):
        msg = recv(ws, "harvest_state")
        if msg.get("action") == action:
            return msg["game"]
    raise AssertionError(action)


def test_client_capability_and_shared_static_map(client):
    acc = user(client, "harvest_old")
    assert client.get("/api/harvest").status_code in (401, 403)
    assert client.post("/api/rooms", json={"game": "harvest"}, headers=acc[2]).status_code == 409
    catalog = client.get("/api/harvest", headers=acc[2]).json()
    assert catalog["upgrades"] == harvest.TRAITS and len(catalog["fields"]) == 14
    assert "cuts" not in catalog and "players" not in catalog
    with ExitStack() as stack:
        code, users, _, _ = launch(client, stack, 1)
        assert not client.get("/api/rooms?game=harvest", headers=acc[2]).json()["items"]
        assert client.get("/api/rooms?game=harvest", headers=users[0][2]).json()["items"][0]["code"] == code
        assert client.post(f"/api/rooms/{code}/join", headers=acc[2], json={}).status_code == 409
        with client.websocket_connect(f"/ws/room/{code}?token={users[0][1]}") as old:
            assert "更新" in recv(old, "error")["message"]


def test_two_harvesters_sync_once_buy_once_reconnect_save_and_finish(client):
    with ExitStack() as stack:
        persistence.init()
        code, (a, b), (host, guest), start = launch(client, stack)
        seed = start["seed"]
        action = {"type": "harvest_action", "seed": seed}
        host.send_json(dict(action, op="research", index=1, level=0))
        assert "图纸" in recv(host, "error")["message"]
        host.send_json(dict(action, op="wind", seed=seed + 1))
        assert "变化" in recv(host, "error")["message"]
        host.send_json(dict(action, op="wind"))
        assert state(host, "wind")["players"][0]["power"] > 0
        host.send_json(dict(action, op="wind"))
        assert "尚未" in recv(host, "error")["message"]
        host.send_json(dict(type="harvest_drive", seed=seed, dx=0, dz=-100, seq=19))
        for player in (host, guest):
            prev = 0
            for _ in range(25):
                msg = recv(player, "harvest_state")["game"]
                assert msg["full"] or msg["base"] >= prev
                prev = msg["frame"]
                if msg["cuts"]:
                    break
            assert msg["cuts"] and msg["players"][0]["seq"] == 19
            one, two = msg["players"]
            assert msg["stock"] == one["stock"] > 0 and two["stock"] == 0
        guest.send_json(dict(action, op="sync"))
        full = state(guest, "sync")
        assert full["full"] and full["rare"] == start["rare"] and full["cuts"]

        async def save():
            room = rm.get_room(code)
            gs = room["game_state"]
            gs["players"][a[0]]["coins"] = 5000
            gs["order"]["batch"] = 1
            harvest.drive(gs, a[0], 0, -100, 20)
            persistence.save_room(room)
            saved = persistence.load_all_rooms()[0]["game_state"]
            assert gs["players"][a[0]]["dz"] == -100
            assert saved["players"][a[0]]["dz"] == saved["players"][a[0]]["speed"] == 0
            assert not saved["recent"] and saved["cuts"] == gs["cuts"] and saved["rare"] == gs["rare"]
            harvest.stop(gs, a[0])

        client.portal.call(save)
        for _ in range(2):
            host.send_json(dict(action, op="buy", index=0, level=0))
        purchase = state(host, "buy")["players"][0]
        assert purchase["levels"][0] == 1 and purchase["coins"] == 5000 - harvest.TRAITS[0]["prices"][0]
        assert "更新" in recv(host, "error")["message"]
        host.send_json(dict(action, op="research", index=1, level=0))
        receipt = state(host, "research")
        assert receipt["players"][0]["tech"] == [0, 1, 0]
        assert receipt["players"][1]["tech"] == [0, 0, 0]
        assert receipt["players"][0]["papers"] + 1 == receipt["players"][1]["papers"]
        host.send_json(dict(action, op="research", index=1, level=0))
        assert "变化" in recv(host, "error")["message"]
        assert persistence.load_all_rooms()[0]["game_state"]["players"][a[0]]["tech"] == [0, 1, 0]
        replacement = connect(stack, client, code, a)
        current = recv(replacement, "sync")["game"]
        assert current["full"] and current["cuts"] and current["players"][0]["levels"][0] == 1
        assert current["players"][0]["tech"] == [0, 1, 0] and current["order"]["batch"] == 1
        replacement.send_json(dict(action, op="home"))
        assert state(replacement, "home")["players"][0]["z"] == start["players"][0]["z"]

        async def win():
            gs = rm.get_room(code)["game_state"]
            gs["stock"] = gs["targets"][-1]

        client.portal.call(win)
        for sock in (replacement, guest):
            final = recv(sock, "game_over")["game"]
            assert final["reason"] == "restored" and final["mills"] == 5 and final["full"]
        lobby = rm.get_room(code)
        assert lobby["status"] == "waiting" and not lobby["players"][1]["ready"]
        assert recv(connect(stack, client, code, b), "sync")["harvest_result"] == final
        for acc in (a, b):
            entry = database.get_user_history(acc[0])["items"][0]["snapshot"]
            assert entry["deliveries"] == 1 and entry["players"][0]["tech"] == [0, 1, 0]
            assert entry["mills"] == 5 and entry["players"][0]["levels"][0] == 1


def test_host_can_leave_without_ending_others_session(client):
    with ExitStack() as stack:
        code, (a, b), (host, guest), start = launch(client, stack)
        host.send_json({"type": "leave"})
        for _ in range(15):
            update = recv(guest, "harvest_state")["game"]
            if update["players"][0]["departed"]:
                break
        assert update["players"][0]["departed"]
        assert update["targets"][-1] < start["targets"][-1]
        assert rm.get_room(code)["host_id"] == b[0]
        guest.send_json({"type": "harvest_action", "seed": update["seed"], "op": "wind"})
        assert state(guest, "wind")["players"][1]["power"] > 0


def test_cursor_only_advances_when_enqueued(monkeypatch):
    gs = harvest.create([dict(id=1, nickname="稻谷")], 97)

    class Client:
        blocked = True

    conn = Client()
    sent = []
    monkeypatch.setattr(links, "_pending_send", lambda c: True if c.blocked else None)

    def enqueue(c, text, droppable):
        sent.append((json.loads(text), droppable))
        return True

    monkeypatch.setattr(links, "_stasis_enqueue", enqueue)
    links._harvest_send(gs, conn, {})
    assert not sent and not hasattr(conn, "_harvest_at")
    conn.blocked = False
    links._harvest_send(gs, conn, {})
    assert sent[-1][0]["game"]["full"]
    conn.blocked = True
    gs.update(frame=2, cuts={12: 400}, recent={1: [12]})
    links._harvest_send(gs, conn, {})
    assert conn._harvest_at == (97, 0)
    gs["frame"] = 8
    links._harvest_send(gs, conn, {}, "wind")
    assert sent[-1][0]["game"]["cuts"] == [[12, 400]] and not sent[-1][1]
    conn.blocked = False
    gs["frame"] += harvest.HISTORY + 1
    links._harvest_send(gs, conn, {})
    assert sent[-1][0]["game"]["full"] and sent[-1][1]


def test_dispatch_replicates_and_stops_without_replaying_after_restart(client):
    with ExitStack() as stack:
        persistence.init()
        code, (a, b), (host, guest), start = launch(client, stack)
        req = {"type": "harvest_action", "seed": start["seed"]}
        assert not start["pilot_ready"] and start["yields"] == [1, 2, 4, 6]
        host.send_json(dict(req, op="work", index=0))
        assert "解锁" in recv(host, "error")["message"]

        async def unlock():
            gs = rm.get_room(code)["game_state"]
            gs["order"]["batch"] = 1
            gs["players"][a[0]]["coins"] = 100000

        client.portal.call(unlock)
        host.send_json(dict(req, op="work", index=-1))
        assert "田" in recv(host, "error")["message"]
        for i in range(2):
            host.send_json(dict(req, op="navigator", level=i))
            view = state(host, "navigator")["players"]
            assert [p["navigator"] for p in view] == [i + 1, 0]
        host.send_json(dict(req, op="navigator", level=1))
        assert "更新" in recv(host, "error")["message"]
        guest.send_json(dict(req, op="dispatch"))
        assert "调度" in recv(guest, "error")["message"]
        guest.send_json(dict(req, op="work", index=5))
        assert state(guest, "work")["players"][1]["pilot"]["field"] == 5
        host.send_json(dict(req, op="dispatch"))
        view = state(host, "dispatch")["players"]
        assert view[0]["pilot"]["follow"] and not view[1]["pilot"]["follow"]
        assert all("path" not in p["pilot"] for p in view)
        guest.send_json(dict(req, op="sync"))
        shared = state(guest, "sync")
        assert shared["players"][0]["pilot"]["field"] == view[0]["pilot"]["field"]
        old = persistence.load_all_rooms()[0]["game_state"]
        assert old["players"][a[0]]["navigator"] == 2
        assert all(p["pilot"] is None for p in old["players"].values())
        guest.send_json(dict(req, op="brake"))
        assert state(guest, "brake")["players"][1]["pilot"] is None
        host.send_json(dict(type="harvest_drive", seed=start["seed"], dx=55, dz=0, seq=47))
        host.send_json(dict(req, op="sync"))
        own = state(host, "sync")["players"][0]
        assert own["pilot"] is None and own["seq"] == 47


def test_render_ack_sheds_only_backlogged_connection(monkeypatch):
    class Link:
        def __init__(self):
            self.received = []

    def enqueue(c, text, droppable):
        c.received.append(json.loads(text))
        return True

    gs = harvest.create([dict(id=1, nickname="季风")], 24)
    slow, fast, legacy = Link(), Link(), Link()
    monkeypatch.setattr(links, "_pending_send", lambda c: None)
    monkeypatch.setattr(links, "_stasis_enqueue", enqueue)
    for c in (slow, fast, legacy):
        links._harvest_send(gs, c, {})
        c.received.clear()
    for bad in (True, 12.0, 1, -1, "0"):
        links._harvest_ack(gs, slow, dict(seed=24, frame=bad))
    assert not hasattr(slow, "_harvest_ack")
    links._harvest_ack(gs, slow, dict(seed=24, frame=0))
    for frame in range(2, 201, 2):
        gs["frame"] = frame
        if frame == 20:
            gs.update(cuts={25: 600}, recent={20: [25]})
        cache = {}
        for c in (slow, fast, legacy):
            links._harvest_send(gs, c, cache)
        if frame % 4 == 0:
            links._harvest_ack(gs, fast, dict(seed=24, frame=frame))
    assert len(fast.received) == len(legacy.received) == 100
    assert len(slow.received) == 9
    assert [c for msg in slow.received for c in msg["game"]["cuts"]] == [[25, 600]]
    assert all(not msg["game"]["full"] for msg in slow.received)
    links._harvest_send(gs, slow, {}, "brake")
    assert slow.received[-1]["action"] == "brake"
    links._harvest_ack(gs, slow, dict(seed=24, frame=200))
    links._harvest_ack(gs, slow, dict(seed=24, frame=110))
    links._harvest_ack(gs, slow, dict(seed=13, frame=0))
    assert slow._harvest_ack == (24, 200)
    gs["frame"] = 202
    links._harvest_send(gs, slow, {})
    assert slow.received[-1]["game"]["base"] == 200


def test_year_boundary_personal_seals_and_reconnect(client):
    with ExitStack() as stack:
        persistence.init()
        code, (a, b), (host, guest), start = launch(client, stack, mode="years")
        action = {"type": "harvest_action", "seed": start["seed"], "op": "invest", "index": 2, "level": 0}
        host.send_json(action)
        assert "丰收印" in recv(host, "error")["message"]

        async def end_first_year():
            gs = rm.get_room(code)["game_state"]
            gs["stock"] = gs["targets"][-1]
            gs["players"][b[0]]["coins"] = 3000000
            return gs["stock"]

        first = client.portal.call(end_first_year)
        for player in (host, guest):
            for _ in range(15):
                snapshot = recv(player, "harvest_state")["game"]
                if snapshot["years"]["index"]:
                    break
            assert snapshot["years"]["base"] == first
            assert snapshot["years"]["remaining"] == 2
            assert [p["available"] for p in snapshot["players"]] == [2, 2]
        host.send_json(action)
        investment = state(host, "invest")
        guest.send_json(dict(action, op="sync"))
        for report in (investment, state(guest, "sync")):
            assert [p["available"] for p in report["players"]] == [1, 2]
            assert report["players"][0]["seals"] == [0, 0, 1]
        host.send_json(action)
        assert "变化" in recv(host, "error")["message"]
        guest.send_json(dict(action, op="seal"))
        purchase = state(guest, "seal")
        host.send_json(dict(action, op="sync"))
        for report in (purchase, state(host, "sync")):
            pair = report["players"]
            assert pair[1]["coins"] == 0 and pair[1]["available"] == 3
        replacement = connect(stack, client, code, a)
        restored = recv(replacement, "sync")["game"]
        assert restored["full"] and restored["years"]["index"] == 1
        assert restored["players"][0]["seals"] == [0, 0, 1]
        assert persistence.load_all_rooms()[0]["game_state"]["players"][b[0]]["extra_seals"] == 1
