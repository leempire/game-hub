from contextlib import ExitStack
from uuid import uuid4

import pytest
from starlette.websockets import WebSocketDisconnect

from app import database, persistence, room_manager as rm, room_timing
from app import ws as ws_module


@pytest.fixture
def client(ws_client, monkeypatch, tmp_path):
    monkeypatch.setattr(database, "_db_path", str(tmp_path / "fruit-bell.db"))
    database.init_db(database._db_path)
    monkeypatch.setattr(persistence, "_enabled", False)
    persistence.init()
    monkeypatch.setattr(rm, "_rooms", {})
    monkeypatch.setattr(rm, "_dc_tasks", {})
    monkeypatch.setattr(room_timing, "_tasks", {})
    monkeypatch.setattr(room_timing, "_anchors", {})
    monkeypatch.setattr(rm, "_game_end_callback", database.save_game_record)
    monkeypatch.setattr(rm, "_dc_timeout_callback", None)
    ws_module._register_dc_timeout_callback()
    yield ws_client

    async def clear_rooms():
        for code in list(rm._rooms):
            rm._destroy_room(code)

    ws_client.portal.call(clear_rooms)


def _register(client):
    response = client.post("/api/auth/register", json={
        "username": "fruit_" + uuid4().hex[:10],
        "password": "fruit-test-local",
    })
    assert response.status_code == 200
    data = response.json()
    return data["user"]["id"], data["token"]


def _headers(token, supported=True):
    result = {"Authorization": f"Bearer {token}"}
    if supported:
        result["X-GameHub-Game-Capability"] = "fruit_bell"
    return result


def _recv(ws, kind, accept=lambda message: True):
    for _ in range(60):
        message = ws.receive_json()
        if message["type"] == kind and accept(message):
            return message
    raise AssertionError(f"Missing {kind}")


def _mode(room):
    return next(setting["value"] for setting in room["settings"]
                if setting["key"] == "fruit_bell_mode")


def _set_mode(ws, mode):
    ws.send_json({"type": "room_setting", "key": "fruit_bell_mode", "value": mode})


def _socket(client, code, token, supported=True):
    suffix = "&game_capability=fruit_bell" if supported else ""
    return client.websocket_connect(f"/ws/room/{code}?token={token}{suffix}")


def _create(client, token):
    response = client.post("/api/rooms", headers=_headers(token), json={"game": "fruit_bell"})
    assert response.status_code == 200, response.text
    return response.json()


def _lobby(client, stack):
    host, host_token = _register(client)
    peer, peer_token = _register(client)
    room = _create(client, host_token)
    code = room["code"]
    response = client.post(f"/api/rooms/{code}/join", headers=_headers(peer_token), json={})
    assert response.status_code == 200
    sockets = {
        host: stack.enter_context(_socket(client, code, host_token)),
        peer: stack.enter_context(_socket(client, code, peer_token)),
    }
    for ws in sockets.values():
        assert _recv(ws, "sync")["game"] is None
    return room, (host, peer), (host_token, peer_token), sockets


def _start(sockets, host, peer, mode):
    sockets[peer].send_json({"type": "ready"})
    _recv(sockets[host], "lobby", lambda m: any(p["id"] == peer and p["ready"] for p in m["room"]["players"]))
    sockets[host].send_json({"type": "start"})
    views = {uid: _recv(ws, "game_start")["game"] for uid, ws in sockets.items()}
    assert all(view["mode"] == mode for view in views.values())
    assert {view["match_id"] for view in views.values()} == {views[host]["match_id"]}
    return views


def test_host_switch_is_broadcast_locked_for_round_and_preserves_previous_result(client):
    with ExitStack() as stack:
        room, (host, peer), (_, peer_token), sockets = _lobby(client, stack)
        code = room["code"]
        assert room["max_players"] == 6
        assert _mode(room) == "classic"

        _set_mode(sockets[peer], "simple")
        assert "房主" in _recv(sockets[peer], "error")["message"]
        _set_mode(sockets[host], "invalid")
        assert _recv(sockets[host], "error")["message"]

        _set_mode(sockets[host], "simple")
        for ws in sockets.values():
            state = _recv(ws, "lobby", lambda m: _mode(m["room"]) == "simple")["room"]
            assert [p["id"] for p in state["players"]] == [host, peer]
        simple = _start(sockets, host, peer, "simple")[host]
        assert simple["slots"] == [None] * 4
        assert simple["order"]["target"] == 3
        assert "sequence" not in simple and "can_flip" not in simple

        _set_mode(sockets[host], "classic")
        assert "已经开始" in _recv(sockets[host], "error")["message"]
        sockets[host].send_json({"type": "fruit_bell_flip", "match_id": simple["match_id"], "turn_id": 1})
        assert _recv(sockets[host], "fruit_bell_ack")["status"] == "unavailable"

        sockets[peer].send_json({"type": "surrender"})
        ended = _recv(sockets[host], "game_over")
        assert ended["mode"] == "simple" and ended["winner"] == host
        for ws in sockets.values():
            _recv(ws, "lobby", lambda m: m["room"]["status"] == "waiting")

        _set_mode(sockets[host], "classic")
        for ws in sockets.values():
            _recv(ws, "lobby", lambda m: _mode(m["room"]) == "classic")
        with _socket(client, code, peer_token) as reconnect:
            sync = _recv(reconnect, "sync")
            assert sync["fruit_bell_result"]["mode"] == "simple"
            assert _mode(sync["room"]) == "classic"
            sockets[peer] = reconnect

            classic = _start(sockets, host, peer, "classic")[host]
            assert classic["match_id"] != simple["match_id"]
            assert sum(seat["dark_count"] for seat in classic["seats"]) == 60
            assert all(seat["top"] is None for seat in classic["seats"])
            assert "deck" not in classic and "slots" not in classic
            actor = sockets[classic["next_flipper"]]
            actor.send_json({"type": "fruit_bell_flip", "match_id": classic["match_id"],
                             "turn_id": classic["turn_id"]})
            for ws in sockets.values():
                state = _recv(ws, "fruit_bell_state", lambda m: m["game"]["phase"] == "open")["game"]
                assert sum(s["open_count"] for s in state["seats"]) == 1
                assert sum(s["dark_count"] for s in state["seats"]) == 59
                assert state["can_ring"] is True


def test_old_client_gets_update_message_and_cannot_join_or_list_room(client):
    host, token = _register(client)
    room = _create(client, token)
    code = room["code"]
    old_headers = _headers(token, supported=False)
    with _socket(client, code, token) as capable:
        _recv(capable, "sync")
        assert any(r["code"] == code for r in client.get("/api/rooms", headers=_headers(token)).json()["items"])
        assert client.get("/api/rooms", headers=old_headers).json()["items"] == []
        assert client.post("/api/rooms", headers=old_headers, json={"game": "fruit_bell"}).status_code == 409
        detail = client.get(f"/api/rooms/{code}", headers=old_headers)
        assert detail.status_code == 409 and "更新" in detail.json()["detail"]
        assert client.post(f"/api/rooms/{code}/join", headers=old_headers, json={}).status_code == 409
        with _socket(client, code, token, supported=False) as ws:
            assert "更新" in _recv(ws, "error")["message"]
            with pytest.raises(WebSocketDisconnect) as closed:
                ws.receive_json()
            assert closed.value.code == 4003
    assert rm.get_room(code)["players"][0]["id"] == host


def test_connect_after_grace_cannot_cancel_pending_timeout(client):
    with ExitStack() as stack:
        room, (host, peer), (_, peer_token), sockets = _lobby(client, stack)
        _start(sockets, host, peer, "classic")
        sockets[peer].close()
        _recv(sockets[host], "player_disconnected", lambda m: m["user_id"] == peer)

        async def make_deadline_past():
            player = next(p for p in rm.get_room(room["code"])["players"] if p["id"] == peer)
            player["disconnected_at"] -= rm.get_disconnect_timeout() + 1

        client.portal.call(make_deadline_past)
        with _socket(client, room["code"], peer_token) as reconnect:
            with pytest.raises(WebSocketDisconnect) as closed:
                reconnect.receive_json()
            assert closed.value.code == 4003
        assert _recv(sockets[host], "game_over")["reason"] == "disconnect"
        assert rm.get_room(room["code"])["status"] == "waiting"


def test_two_timeout_callbacks_publish_one_terminal_result(client):
    with ExitStack() as stack:
        room, (host, peer), (_, _), sockets = _lobby(client, stack)
        third, third_token = _register(client)
        code = room["code"]
        response = client.post(f"/api/rooms/{code}/join", headers=_headers(third_token), json={})
        assert response.status_code == 200
        sockets[third] = stack.enter_context(_socket(client, code, third_token))
        _recv(sockets[third], "sync")
        sockets[third].send_json({"type": "ready"})
        _start(sockets, host, peer, "classic")

        for user_id in (peer, third):
            sockets[user_id].close()
            _recv(sockets[host], "player_disconnected", lambda msg: msg["user_id"] == user_id)

        async def expire_both():
            rm._on_dc_timeout(code, peer)
            rm._on_dc_timeout(code, third)

        client.portal.call(expire_both)
        sockets[host].send_json({"type": "ping"})
        terminal_count = 0
        for _ in range(50):
            message = sockets[host].receive_json()
            if message["type"] == "game_over":
                terminal_count += 1
            if message["type"] == "pong":
                break
        assert terminal_count == 1


@pytest.mark.parametrize("leave_before_timeout", [False, True])
def test_seat_timeout_survives_round_end_without_resolving_it_again(client, leave_before_timeout):
    with ExitStack() as stack:
        room, (host, peer), (_, peer_token), sockets = _lobby(client, stack)
        code = room["code"]
        _start(sockets, host, peer, "classic")
        sockets[peer].close()
        _recv(sockets[host], "player_disconnected", lambda msg: msg["user_id"] == peer)
        sockets[host].send_json({"type": "surrender"})
        result = _recv(sockets[host], "game_over")
        assert result["winner"] == peer
        _recv(sockets[host], "lobby", lambda msg: msg["room"]["status"] == "waiting")

        async def expire_seat():
            assert (code, peer) in rm._dc_tasks
            rm._on_dc_timeout(code, peer)

        if leave_before_timeout:
            response = client.post(f"/api/rooms/{code}/leave", headers=_headers(peer_token))
            assert response.status_code == 200
            assert (code, peer) not in rm._dc_tasks
            response = client.post(f"/api/rooms/{code}/join", headers=_headers(peer_token), json={})
            assert response.status_code == 200
            assert (code, peer) not in rm._dc_tasks
        else:
            client.portal.call(expire_seat)
        lobby = _recv(sockets[host], "lobby", lambda msg: len(msg["room"]["players"]) == 1)
        assert lobby["room"]["players"][0]["id"] == host
        sockets[host].send_json({"type": "ping"})
        for _ in range(20):
            message = sockets[host].receive_json()
            assert message["type"] != "game_over"
            if message["type"] == "pong":
                break


def test_restore_rearms_grace_for_offline_forfeiter(client):
    with ExitStack() as stack:
        room, (host, peer), (_, _), sockets = _lobby(client, stack)
        code = room["code"]
        sockets[host].send_json({"type": "add_bot", "difficulty": "easy"})
        _recv(sockets[host], "lobby", lambda msg: len(msg["room"]["players"]) == 3)
        _start(sockets, host, peer, "classic")
        sockets[peer].send_json({"type": "surrender"})
        _recv(sockets[host], "fruit_bell_state", lambda msg: any(
            row["id"] == peer and row["forfeited"] for row in msg["game"]["scores"]
        ))

        async def restart_and_reconnect():
            room_timing.forget(code)
            rm._cancel_all_dc_tasks(code)
            rm._rooms.pop(code)
            assert rm.restore_rooms() == 1
            assert rm.get_room(code)["game_state"]["paused"]
            assert rm.handle_player_reconnect(code, host)
            assert (code, peer) in rm._dc_tasks

        client.portal.call(restart_and_reconnect)


@pytest.mark.parametrize("mode", ["classic", "simple"])
def test_restore_only_forfeiter_reconnects_expires_absent_players(client, monkeypatch, mode):
    monkeypatch.setattr(rm, "_disconnect_timeout", 0.15)
    with ExitStack() as stack:
        room, (host, peer), (_, peer_token), sockets = _lobby(client, stack)
        code = room["code"]
        sockets[host].send_json({"type": "add_bot", "difficulty": "easy"})
        _recv(sockets[host], "lobby", lambda msg: len(msg["room"]["players"]) == 3)
        _set_mode(sockets[host], mode)
        _recv(sockets[host], "lobby", lambda msg: _mode(msg["room"]) == mode)
        _start(sockets, host, peer, mode)
        sockets[peer].send_json({"type": "surrender"})
        _recv(sockets[host], "fruit_bell_state", lambda msg: any(
            row["id"] == peer and row["forfeited"] for row in msg["game"]["scores"]
        ))

        async def restart():
            room_timing.forget(code)
            rm._cancel_all_dc_tasks(code)
            rm._rooms.pop(code)
            assert rm.restore_rooms() == 1

        client.portal.call(restart)
        with _socket(client, code, peer_token) as observer:
            state = _recv(observer, "sync")
            assert not state["in_game"] and state["game"]["paused"]
            assert (code, host) in rm._dc_tasks
            _recv(observer, "game_over")
            lobby = _recv(observer, "lobby", lambda msg: msg["room"]["status"] == "waiting")
            assert host not in [player["id"] for player in lobby["room"]["players"]]
