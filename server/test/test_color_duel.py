"""藏色对决的规则、信息边界、双端消息和存档。"""
from contextlib import ExitStack
from copy import deepcopy
import json
import random

import pytest

from app import database, persistence, room_manager as rm, ws as ws_module
from app.game import color_duel as game, color_duel_ai as ai
from test_ws_uttt import client, recv, user


def act(gs, uid, op, **fields):
    view = game.view(gs, uid)
    return game.apply(gs, uid, dict(match_id=view["match_id"], revision=view["revision"], op=op, **fields),
                      random.Random(123))


@pytest.mark.parametrize("preset", game.PRESETS)
def test_drafts_and_illegal_requests_do_not_change_public_state(preset):
    gs = game.create([11, 22], "v1", preset)
    untouched = game.view(gs, 22)
    for op, args in [("place", dict(color=0)), ("place", dict(color=1)), ("swap", dict(a=0, b=1)),
                     ("undo", {}), ("clear", {}), ("place", dict(color=1)), ("fill", {})]:
        assert act(gs, 11, op, **args)
        assert game.view(gs, 22) == untouched and "lines" not in game.view(gs, 11)
        if op == "swap":
            assert game.view(gs, 11)["line"] == [1, 0]
    saved = deepcopy(gs)
    for op, args in [("place", dict(color=0)), ("swap", dict(a=True, b=0)), ("swap", dict(a=-1, b=1)),
                     ("fill", {}), ("call", dict(color=0))]:
        with pytest.raises(ValueError):
            act(gs, 11, op, **args)
        assert gs == saved
    with pytest.raises(ValueError):
        act(gs, 22, "lock")
    assert not act(gs, 11, "lock")
    with pytest.raises(ValueError):
        act(gs, 11, "undo")
    assert not game.view(gs, 11)["legal"]
    assert act(gs, 22, "fill")
    act(gs, 22, "lock")
    assert game.view(gs, 11)["legal"] == list(range(len(gs["colors"])))
    for actor, c in [(11, True), (11, -1), (11, len(gs["colors"])), (22, 0)]:
        with pytest.raises(ValueError):
            act(gs, actor, "call", color=c)


@pytest.mark.parametrize("preset", game.PRESETS)
def test_ai_only_needs_player_view_and_all_games_finish(preset):
    for seed in range(36):
        gs = game.create([1, 2], "bots", preset, seed)
        rng = random.Random(seed)
        difficulty = ["easy", "normal", "hard"]
        for uid in (1, 2):
            for color in ai.arrange(game.view(gs, uid), difficulty[(seed+uid) % 3], rng):
                act(gs, uid, "place", color=color)
            act(gs, uid, "lock")
        while not gs["winner"]:
            uid = 1 if gs["next"] == "black" else 2
            view = game.view(gs, uid)
            side = view["your_color"]
            color = ai.choose(view, difficulty[(seed//3+uid) % 3], rng)
            rival = game.other(side)
            line = gs["lines"][rival][:]
            lost = line.index(color) + 1 if color in line else 0
            act(gs, uid, "call", color=color)
            assert gs["history"][-1] == dict(side=side, color=color, lost=lost, left=len(line)-lost)
            assert gs["lines"][rival] == line[lost:]
            assert len(gs["history"]) <= 2 * (gs["copies"]+1) * len(gs["colors"])
        assert not gs["lines"][game.other(gs["winner"])] and gs["lines"][gs["winner"]]


def connect(client, code, account):
    return client.websocket_connect(f"/ws/room/{code}?token={account[1]}&game_capability=color_duel")


def pair(client, stack):
    users = [user(client, "duel_1"), user(client, "duel_2")]
    assert client.post("/api/rooms", json={"game": "color_duel"}, headers=users[0][2]).status_code == 409
    for _, _, headers in users:
        headers["X-GameHub-Game-Capability"] = "color_duel"
    room = client.post("/api/rooms", json={"game": "color_duel"}, headers=users[0][2]).json()
    code = room["code"]
    assert room["max_players"] == 2
    assert client.post(f"/api/rooms/{code}/join", json={}, headers=users[1][2]).status_code == 200
    sockets = [stack.enter_context(connect(client, code, u)) for u in users]
    for ws in sockets:
        recv(ws, "sync")
    setting = dict(type="room_setting", key="stack_size", value="short")
    sockets[1].send_json(setting)
    recv(sockets[1], "error")
    sockets[0].send_json(setting)
    for ws in sockets:
        for _ in range(4):
            if recv(ws, "lobby")["room"]["settings"][0]["value"] == "short":
                break
        else:
            pytest.fail("setting did not reach both players")
    views = start(sockets)
    return code, users, sockets, views


def start(sockets):
    sockets[1].send_json(dict(type="ready"))
    while not recv(sockets[0], "lobby")["room"]["players"][1]["ready"]:
        pass
    sockets[0].send_json(dict(type="start"))
    views = [recv(ws, "game_start")["game"] for ws in sockets]
    assert [v["your_color"] for v in views] == ["black", "white"]
    assert all(len(v["colors"]) == 3 and not v["line"] for v in views)
    return views


def send(ws, view, op, **kw):
    ws.send_json(dict(type="color_duel_action", match_id=view["match_id"], revision=view["revision"], op=op, **kw))


def test_raw_frames_never_expose_opponent_line_and_results_allow_replay(client):
    with ExitStack() as stack:
        code, users, sockets, views = pair(client, stack)
        lines = [[0, 1, 2]*3, [0]*3+[1]*3+[2]*3]
        for i, ws in enumerate(sockets):
            for j, color in enumerate(lines[i]):
                send(ws, views[i], "place", color=color)
                msg = ws.receive_json()
                assert msg["type"] == "color_duel_state" and '"lines"' not in json.dumps(msg)
                views[i] = msg["game"]
                assert views[i]["line"] == lines[i][:j+1] and views[i]["revision"] == j+1
                assert views[i]["counts"] == {"black": 9, "white": 9}
        send(sockets[0], views[0], "lock")
        views = [recv(ws, "color_duel_state")["game"] for ws in sockets]
        assert views[1]["line"] == lines[1] and views[1]["locked"]["black"]
        assert not views[1]["legal"]
        send(sockets[1], views[1], "lock")
        views = [recv(ws, "color_duel_state")["game"] for ws in sockets]
        old = views[0]
        for i, color, lost in [(0, 2, 7), (1, 0, 1), (0, 0, 0), (1, 1, 1), (0, 2, 1), (1, 2, 1), (0, 2, 1)]:
            send(sockets[i], views[i], "call", color=color)
            del lines[1-i][:lost]
            for j, ws in enumerate(sockets):
                raw = recv(ws, "color_duel_state")
                assert '"lines"' not in json.dumps(raw)
                views[j] = raw["game"]
                assert views[j]["line"] == lines[j] and views[j]["stock"] == []
                assert views[j]["history"][-1]["lost"] == lost
            if lost == 7:
                assert views[0]["choices"] == [0, 1, 2]  # blue and red gone, caller can't know
                send(sockets[0], old, "call", color=2)
                recv(sockets[0], "error")
                assert recv(sockets[0], "sync")["game"] == views[0]
            if not lost:
                assert 0 not in views[0]["choices"]
                sockets[1] = stack.enter_context(connect(client, code, users[1]))
                assert recv(sockets[1], "sync")["game"] == views[1]
        for j, ws in enumerate(sockets):
            assert recv(ws, "game_over")["winner"] == "black"
            assert recv(ws, "lobby")["room"]["status"] == "waiting"
            history = database.get_user_history(users[j][0])["items"]
            assert len(history) == 1 and [p["result"] for p in history[0]["results"]] == ["win", "lose"]
            assert set(history[0]["snapshot"]) == {"game", "colors", "copies", "counts", "first", "winner",
                                                   "reason", "history"}
        assert not rm.get_room(code)["players"][1]["ready"]
        sockets[0] = stack.enter_context(connect(client, code, users[0]))
        assert recv(sockets[0], "sync")["color_duel_result"] == views[0]
        fresh = start(sockets)
        assert fresh[0]["match_id"] != old["match_id"] and fresh[0]["first"] == "white"
        send(sockets[0], {**fresh[0], "match_id": old["match_id"]}, "fill")
        recv(sockets[0], "error")
        assert recv(sockets[0], "sync")["game"] == fresh[0]
        sockets[0].send_json(dict(type="surrender"))
        assert recv(sockets[1], "game_over")["winner"] == "white"


def test_restore_draft_timeout_and_backup_privacy(client, monkeypatch):
    with ExitStack() as stack:
        code, users, sockets, views = pair(client, stack)
        send(sockets[0], views[0], "place", color=1)
        view = recv(sockets[0], "color_duel_state")["game"]
        encoded = persistence.dumps_state(rm.get_room(code))
    rm._rooms.clear()
    monkeypatch.setattr(persistence, "load_all_rooms", lambda: [persistence.loads_state(encoded)])
    assert rm.restore_rooms() == 1
    monkeypatch.setattr(rm, "_dc_timeout_callback", None)
    ws_module._register_dc_timeout_callback()
    with connect(client, code, users[0]) as ws:
        assert recv(ws, "sync")["game"] == view
        client.portal.call(rm._on_dc_timeout, code, users[1][0])
        assert recv(ws, "color_duel_state")["game"]["reason"] == "disconnect"
        assert recv(ws, "game_over")["winner"] == "black"
        assert len(recv(ws, "lobby")["room"]["players"]) == 1
        assert "line" not in database.get_user_history(users[0][0])["items"][0]["snapshot"]


def test_http_leave_settles_and_transfers_host(client):
    with ExitStack() as stack:
        code, users, sockets, _ = pair(client, stack)
        assert client.post(f"/api/rooms/{code}/leave", headers=users[0][2]).status_code == 200
        assert recv(sockets[1], "game_over")["reason"] == "surrender"
        lobby = recv(sockets[1], "lobby")["room"]
        assert lobby["host_id"] == users[1][0] and len(lobby["players"]) == 1
        assert len(database.get_user_history(users[1][0])["items"]) == 1
