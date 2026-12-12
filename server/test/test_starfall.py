from contextlib import ExitStack

import pytest

from app import database, persistence, room_manager as rm
from app.game import starfall as game
from test_ws_uttt import client, recv, user


def battle():
    return game.create([dict(id=i, team=i//5, hero=i%5, nickname=str(i), connected=True) for i in range(10)])


def test_movement_buy_recall_camps_and_pause():
    gs = battle()
    p = gs["players"][1]
    game.action(gs, 1, dict(op="buy", index=0))
    assert p["gold"] == 20 and p["speed"] == 65
    for data in (dict(op="buy", index=0), dict(op="buy", index=-1), dict(op="move", dx=True, dy=0),
                 dict(op="move", dx=float("nan"), dy=1), dict(op="skill", index=9)):
        with pytest.raises(ValueError):
            game.action(gs, 1, data)
    x = p["x"]
    game.action(gs, 1, dict(op="move", dx=1, dy=1))
    game.advance(gs, set())
    assert p["x"] == x
    for _ in range(10):
        game.advance(gs, {1})
    assert p["x"]-x == pytest.approx(39 / 2**.5)
    camp = gs["units"][8]
    p.update(x=camp["x"], y=camp["y"])
    game.action(gs, 1, dict(op="skill", index=0))
    assert camp["hp"] == 820-333
    with pytest.raises(ValueError):
        game.action(gs, 1, dict(op="skill", index=0))
    for _ in range(45):
        game.advance(gs, {1})
    assert not camp["hp"] and p["gold"] >= 155
    game.action(gs, 1, dict(op="recall"))
    for _ in range(30):
        game.advance(gs, {1})
    assert (p["x"], p["y"]) == game.BASE[0]


@pytest.mark.parametrize("hero", range(5))
def test_skills_respawn_and_restore(hero):
    gs = battle()
    a, b = gs["players"][hero], gs["players"][5]
    b.update(x=a["x"]+10, y=a["y"], hp=1500)
    for index in range(3):
        game.action(gs, hero, dict(op="skill", index=index))
    assert a["cd"] == list(game.COOLDOWNS)
    assert b["hp"] < 1500
    if hero in (0, 4):
        assert a["shield"] == 410
    if hero in (1, 3):
        assert a["boost"] == 32
    if hero in (0, 2):
        assert b["stunned"] == 13
    game._damage(gs, a, b, 5000)
    assert gs["kills"] == [1, 0] and b["respawn"] == 80
    restored = persistence.loads_state(persistence.dumps_state(gs))
    for _ in range(80):
        game.advance(restored, {hero})
    assert restored["players"][5]["hp"] > 0


def test_pick_swap_bots_and_depart(client):
    a, b = user(client, "sky_host"), user(client, "sky_guest")
    room = rm.create_room({"id": a[0], "username": "sky_host", "nickname": None}, None, None, "starfall")
    code = room["code"]
    rm.join_room(code, {"id": b[0], "username": "sky_guest", "nickname": None}, None)
    with pytest.raises(ValueError):
        rm.starfall_lobby(room, b[0], dict(op="fill"))
    rm.starfall_lobby(room, b[0], dict(op="team", index=0))
    rm.starfall_lobby(room, a[0], dict(op="hero", index=3))
    rm.add_bot(code, a[0], team=1)
    rm.starfall_lobby(room, a[0], dict(op="fill"))
    assert [p["team"] for p in room["players"]].count(1) == 5
    with pytest.raises(ValueError):
        rm.starfall_lobby(room, a[0], dict(op="team", index=1))
    assert rm.request_swap(code, b[0], room["players"][2]["id"])["auto"]
    assert not rm.request_swap(code, a[0], b[0])["auto"]
    assert room["players"][0]["team"] == 0
    rm.respond_swap(code, b[0], a[0], True)
    for p in room["players"]:
        p.update(connected=True, ready=True)
    gs = rm.start_game(code, a[0])
    assert gs["players"][a[0]]["team"] == 1 and gs["players"][a[0]]["hero"] == 3
    with pytest.raises(ValueError):
        rm.starfall_lobby(room, a[0], dict(op="hero", index=1))
    rm.leave_room(code, a[0])
    assert room["host_id"] == b[0] and room["status"] == "playing"
    prior = gs["players"][a[0]]["x"], gs["players"][a[0]]["y"]
    for _ in range(40):
        game.advance(gs, {b[0]})
    assert prior != (gs["players"][a[0]]["x"], gs["players"][a[0]]["y"])
    rm.leave_room(code, b[0])
    assert rm.get_room(code) is None
    assert database.get_user_history(a[0])["items"][0]["snapshot"]["reason"] == "aborted"


def test_ten_connections_core_finish_history_and_reconnect(client):
    accounts = [user(client, f"arena_{i}") for i in range(10)]
    for _, _, headers in accounts:
        headers["X-GameHub-Game-Capability"] = "starfall"
    room = client.post("/api/rooms", json={"game": "starfall"}, headers=accounts[0][2]).json()
    code = room["code"]
    for _, _, headers in accounts[1:]:
        assert client.post(f"/api/rooms/{code}/join", json={}, headers=headers).status_code == 200
    with ExitStack() as stack:
        def connect(token):
            return stack.enter_context(client.websocket_connect(f"/ws/room/{code}?token={token}&game_capability=starfall"))
        sockets = [connect(token) for _, token, _ in accounts]
        for ws in sockets:
            recv(ws, "sync")
        for ws in sockets[1:]:
            ws.send_json(dict(type="ready"))
        sockets[0].send_json(dict(type="start"))
        for ws, (uid, _, _) in zip(sockets, accounts):
            state = recv(ws, "game_start")["game"]
            assert state["you"] == uid and len(state["players"]) == 10
            assert len(recv(ws, "starfall_state")["game"]["units"]) >= 28
        sockets[0] = connect(accounts[0][1])
        assert recv(sockets[0], "sync")["game"]["frame"] > 0

        def push():
            gs = rm.get_room(code)["game_state"]
            core, tower = gs["units"][4:6]
            p = gs["players"][accounts[0][0]]
            assert core["locked"] and game._target(p, [core], 2000) is None
            game._damage(gs, p, tower, 9999)
            assert not core["locked"]
            core["hp"] = 1
            p.update(x=core["x"], y=core["y"], attack=0)
            for enemy in gs["players"].values():
                if enemy["team"]:
                    enemy.update(x=500, y=500)
        client.portal.call(push)
        for ws in sockets:
            result = recv(ws, "game_over")["game"]
            assert result["winner"] == 0 and result["reason"] == "core"
        assert rm.get_room(code)["status"] == "waiting"
        for uid, _, _ in accounts:
            record = database.get_user_history(uid)["items"][0]
            assert len(record["snapshot"]["roster"]) == 10
            assert [row["result"] for row in record["results"]].count("win") == 5
        replacement = connect(accounts[0][1])
        assert recv(replacement, "sync")["starfall_result"]["winner"] == 0


def test_bots_can_finish_and_timeout_tiebreak():
    gs = battle()
    for p in gs["players"].values():
        p["bot"] = p["id"] != 0
    while not gs["finished"]:
        game.advance(gs, {0})
    assert gs["reason"] == "core" and gs["winner"] == 1
    assert all(p["items"] for p in gs["players"].values() if p["bot"])
    gs = battle()
    gs.update(frame=game.LIMIT-1, kills=[3, 1])
    game.advance(gs, {0})
    assert gs["finished"] and gs["reason"] == "time" and gs["winner"] == 0


def test_checkpoint_discards_direction_keeps_shop_and_cooldowns(client, monkeypatch):
    monkeypatch.setattr(persistence, "_enabled", False)
    persistence.init()
    gs = battle()
    game.action(gs, 1, dict(op="buy", index=0))
    game.action(gs, 1, dict(op="skill", index=1))
    game.action(gs, 1, dict(op="move", dx=1, dy=0))
    persistence.save_room(dict(code="STARS1", game="starfall", game_state=gs))
    saved = persistence.load_all_rooms()[0]["game_state"]["players"][1]
    assert saved["dx"] == 0 and gs["players"][1]["dx"] == 1
    assert saved["items"] == [0] and saved["cd"][1] == 90
