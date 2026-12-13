"""浮岛兽团的真实 WS 帧、房间生命周期和私有备战信息。"""
from contextlib import ExitStack
import json

from app import database, persistence, room_manager as rm, ws as ws_module
from app.game import isle_pack_ai
from test_ws_uttt import client, recv, user


def connect(client, code, account):
    return client.websocket_connect(f"/ws/room/{code}?token={account[1]}&game_capability=isle_pack_line")


def host_room(client):
    account = user(client, "isle_host")
    headers = account[2]
    body = dict(game="isle_pack")
    assert client.post("/api/rooms", json=body, headers=headers).status_code == 409
    headers["X-GameHub-Game-Capability"] = "color_duel,isle_pack"
    assert client.post("/api/rooms", json=body, headers=headers).status_code == 409
    headers["X-GameHub-Game-Capability"] = "color_duel,isle_pack_line"
    room = client.post("/api/rooms", json=body, headers=headers).json()
    assert room["max_players"] == 2 and room["settings"][0]["value"] == "standard"
    return account, room["code"]


def pair(client, stack):
    host, code = host_room(client)
    guest = user(client, "isle_guest")
    url = f"/api/rooms/{code}/join"
    assert client.post(url, json={}, headers=guest[2]).status_code == 409
    guest[2]["X-GameHub-Game-Capability"] = "isle_pack_line"
    assert client.post(url, json={}, headers=guest[2]).status_code == 200
    users = [host, guest]
    sockets = [stack.enter_context(connect(client, code, u)) for u in users]
    for ws in sockets:
        recv(ws, "sync")
    setting = dict(type="room_setting", key="voyage", value="short")
    sockets[1].send_json(setting)
    recv(sockets[1], "error")
    sockets[0].send_json(setting)
    for ws in sockets:
        while recv(ws, "lobby")["room"]["settings"][0]["value"] != "short":
            pass
    return code, users, sockets, start(sockets)


def start(sockets):
    sockets[1].send_json(dict(type="ready"))
    while not recv(sockets[0], "lobby")["room"]["players"][1]["ready"]:
        pass
    sockets[0].send_json(dict(type="start"))
    views = [recv(ws, "game_start")["game"] for ws in sockets]
    assert [v["side"] for v in views] == ["black", "white"]
    assert views[0]["market"] == views[1]["market"]
    assert all(len(v["guide"]["pets"]) == 33 and v["limit"] == 5 for v in views)
    return views


def send(ws, state, op, **fields):
    ws.send_json(dict(type="isle_pack_action", match_id=state["match_id"], revision=state["revision"],
                      op=op, **fields))


def update(ws):
    msg = recv(ws, "isle_pack_state")
    for key in ('"captains"', '"player_colors"', '"game_state"', '"guide"'):
        assert key not in json.dumps(msg)
    return msg["game"]


def test_private_market_and_reconnect(client):
    with ExitStack() as stack:
        code, users, sockets, views = pair(client, stack)
        a, b = sockets
        first = views[0]
        for op, params in [("freeze", dict(source=3)), ("roll", {}), ("recruit", dict(source=2, target=2)),
                           ("recruit", dict(source=1, target=4)), ("flag", dict(target=4))]:
            send(a, views[0], op, **params)
            views[0] = update(a)
            assert "last" not in views[0]
        assert views[0]["gold"] == 3 and views[0]["market"][3]["frozen"]
        send(a, first, "freeze", source=1)
        recv(a, "error")
        assert recv(a, "sync")["game"]["revision"] == 5
        # 对手自开局后收到的第一条消息只因为我锁定了阵容。不能通过数消息推断消费。
        send(a, views[0], "ready")
        views[0] = update(a)
        msg = b.receive_json()
        assert msg["type"] == "isle_pack_state"
        b_view = msg["game"]
        assert b_view["ready"] == dict(black=True, white=False)
        assert b_view["revision"] == 0 and b_view["gold"] == 10 and b_view["anchor"] == 0
        assert b_view["team"] == [None]*5 and b_view["market"] == views[1]["market"]
        for k in ('"captains"', '"last"', '"lineup"', '"game_state"'):
            assert k not in json.dumps(msg)
        assert "game_state" not in client.get(f"/api/rooms/{code}", headers=users[1][2]).json()
        send(a, views[0], "cancel")
        assert not update(b)["ready"]["black"]
        v = update(a)
        b = stack.enter_context(connect(client, code, users[1]))
        assert recv(b, "sync")["game"] == views[1]
        a = stack.enter_context(connect(client, code, users[0]))
        sync = recv(a, "sync")["game"]
        assert sync == dict(v, guide=first["guide"], last=None)
        send(a, sync, "ready")
        update(b)
        send(b, views[1], "recruit", source=0, target=0)
        send(b, update(b), "ready")
        battle = update(b)
        assert battle["number"] == 2 and battle["last"]["lineup"][2]["key"] == v["team"][2]["key"]
        assert battle["last"]["anchors"] == [4, 0]
        b = stack.enter_context(connect(client, code, users[1]))
        assert recv(b, "sync")["game"] == dict(battle, guide=first["guide"])


def test_draw_record_rejoin_new_match_and_early_exit(client):
    with ExitStack() as stack:
        code, users, sockets, views = pair(client, stack)
        old = views[0]
        for i, socket in enumerate(sockets):
            send(socket, views[i], "recruit", source=0, target=0)
            views[i] = update(socket)
        for number in range(1, 6):
            for i, socket in enumerate(sockets):
                send(socket, views[i], "ready")
                views = [update(s) for s in sockets]
            assert views[0]["last"] == views[1]["last"]
            assert views[0]["last"]["number"] == number and views[1]["last"]["winner"] == "draw"
        for i, s in enumerate(sockets):
            result = recv(s, "game_over")
            assert result["winner"] == "draw" and result["reason"] == "round_limit"
            assert recv(s, "lobby")["room"]["status"] == "waiting"
            history = database.get_user_history(users[i][0])["items"]
            assert len(history) == 1 and [r["result"] for r in history[0]["results"]] == ["draw", "draw"]
            saved = history[0]["snapshot"]
            assert saved["last"] == views[i]["last"] and len(saved["rounds"]) == 5
            assert not {"team", "gold", "market", "captains", "guide", "legal"}.intersection(saved)
        sockets[0] = stack.enter_context(connect(client, code, users[0]))
        sync = recv(sockets[0], "sync")
        assert sync["game"] is None and sync["isle_pack_result"]["last"] == saved["last"]
        fresh = start(sockets)
        assert fresh[0]["match_id"] != old["match_id"] and not fresh[0]["last"]
        send(sockets[0], old, "roll")
        recv(sockets[0], "error")
        assert recv(sockets[0], "sync")["game"] == fresh[0]
        assert client.post(f"/api/rooms/{code}/leave", headers=users[0][2]).status_code == 200
        assert update(sockets[1])["winner"] == "white"
        assert recv(sockets[1], "game_over")["reason"] == "surrender"
        assert recv(sockets[1], "lobby")["room"]["host_id"] == users[1][0]
        saved = database.get_user_history(users[1][0])["items"]
        assert len(saved) == 2 and saved[0]["snapshot"]["last"] is None


def test_persist_frozen_market_and_timeout(client, monkeypatch):
    with ExitStack() as stack:
        code, users, sockets, views = pair(client, stack)
        send(sockets[0], views[0], "freeze", source=1)
        frozen = update(sockets[0])
        encoded = persistence.dumps_state(rm.get_room(code))
    rm._rooms.clear()
    monkeypatch.setattr(persistence, "load_all_rooms", lambda: [persistence.loads_state(encoded)])
    assert rm.restore_rooms() == 1
    monkeypatch.setattr(rm, "_dc_timeout_callback", None)
    ws_module._register_dc_timeout_callback()
    with connect(client, code, users[0]) as ws:
        assert recv(ws, "sync")["game"] == dict(frozen, guide=views[0]["guide"], last=None)
        client.portal.call(rm._on_dc_timeout, code, users[1][0])
        assert update(ws)["reason"] == "disconnect"
        assert recv(ws, "game_over")["winner"] == "black"
        assert len(recv(ws, "lobby")["room"]["players"]) == 1
        assert "market" not in database.get_user_history(users[0][0])["items"][0]["snapshot"]


def test_bot_sees_own_view_and_stale_decisions_are_discarded(client, monkeypatch):
    host, code = host_room(client)
    monkeypatch.setattr(rm, "_bot_turn_callback", None)
    with connect(client, code, host) as ws:
        recv(ws, "sync")
        ws.send_json(dict(type="add_bot", difficulty="hard"))
        players = recv(ws, "lobby")["room"]["players"]
        bot = players[1]["id"]
        ws.send_json(dict(type="start"))
        view = recv(ws, "game_start")["game"]
        send(ws, view, "recruit", source=1, target=2)
        a = update(ws)
        seen = []
        original = isle_pack_ai.choose

        def choose(v, level, rng):
            seen.append(v)
            assert not {"captains", "player_colors"}.intersection(v)
            return original(v, level, rng)

        monkeypatch.setattr(isle_pack_ai, "choose", choose)
        client.portal.call(ws_module._bot_do_turn, code, bot)
        assert seen[0]["team"] == [None]*5 and seen[0]["side"] == "white"
        assert update(ws)["ready"]["white"]
        send(ws, a, "ready")
        battle = update(ws)
        assert battle["last"]["steps"]
        room = rm.get_room(code)
        old = room["game_state"]

        async def abandon(call, *args):
            move = call(*args)
            room["game_state"] = persistence.loads_state(persistence.dumps_state(old))
            return move

        with monkeypatch.context() as patch:
            patch.setattr(ws_module.asyncio, "to_thread", abandon)
            client.portal.call(ws_module._bot_do_turn, code, bot)
        assert room["game_state"] == old
        ws.send_json(dict(type="surrender"))
        assert recv(ws, "game_over")["winner"] == "white"
