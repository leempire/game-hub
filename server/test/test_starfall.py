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
    assert p["gold"] == 20 and p["speed"] == 108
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
    assert p["x"]-x == pytest.approx(6 * 108 * .158 / 2**.5)
    camp = next(u for u in gs["units"] if u["kind"] == "camp")
    p.update(x=camp["x"], y=camp["y"])
    game.action(gs, 1, dict(op="skill", index=0))
    assert camp["hp"] == 1010-3*105
    with pytest.raises(ValueError):
        game.action(gs, 1, dict(op="skill", index=0))
    for _ in range(65):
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
    assert a["cd"] == [skill["cd"] for skill in game.HEROES[hero]["casts"]]
    assert b["hp"] < 1500
    if hero in (0, 4):
        assert a["shield"] == 418
    if hero in (1, 3):
        assert a["boost"] == 32
    if hero in (0, 1, 2):
        assert len(gs["pending"]) == 1
        delay = gs["pending"][0]["end"]
        for _ in range(delay):
            game.advance(gs, {hero})
        assert not gs["pending"]
    if hero in (0, 2):
        assert b["stunned"] >= 12
    game._damage(gs, a, b, 5000)
    assert gs["kills"] == [1, 0] and b["respawn"] == gs["frame"] + 110
    restored = persistence.loads_state(persistence.dumps_state(gs))
    for _ in range(110):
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
    accounts[0][2]["X-GameHub-Game-Capability"] = "starfall"
    assert client.post("/api/rooms", json={"game": "starfall"}, headers=accounts[0][2]).status_code == 409
    for _, _, headers in accounts:
        headers["X-GameHub-Game-Capability"] = "starfall_world"
    room = client.post("/api/rooms", json={"game": "starfall"}, headers=accounts[0][2]).json()
    code = room["code"]
    for _, _, headers in accounts[1:]:
        assert client.post(f"/api/rooms/{code}/join", json={}, headers=headers).status_code == 200
    with ExitStack() as stack:
        def connect(token):
            return stack.enter_context(client.websocket_connect(f"/ws/room/{code}?token={token}&game_capability=starfall_world"))
        sockets = [connect(token) for _, token, _ in accounts]
        for ws in sockets:
            recv(ws, "sync")
        for ws in sockets[1:]:
            ws.send_json(dict(type="ready"))
        sockets[0].send_json(dict(type="start"))
        for ws, (uid, _, _) in zip(sockets, accounts):
            state = recv(ws, "game_start")["game"]
            assert state["you"] == uid and len(state["players"]) == 10
            tick = recv(ws, "starfall_state")["game"]
            for view in (state, tick):
                heroes = [u for u in view["units"] if u[1] == "hero"]
                assert len(heroes) == 5 and len({u[2] for u in heroes}) == 1
                assert any(u[0] == f"h{uid}" for u in heroes)
                assert len([p for p in view["players"] if "items" in p]) == 5
                assert len([u for u in view["units"] if u[1] == "tower"]) == 12
        sockets[0] = connect(accounts[0][1])
        assert recv(sockets[0], "sync")["game"]["frame"] > 0

        def push():
            gs = rm.get_room(code)["game_state"]
            lookup = {u["key"]: u for u in gs["units"]}
            core, tower, inner = (lookup[key] for key in ("b1", "t100", "t110"))
            p = gs["players"][accounts[0][0]]
            assert core["locked"] and game._target(p, [core], 2000) is None
            game._damage(gs, p, tower, 99999)
            assert not inner["locked"] and core["locked"] and lookup["t111"]["locked"]
            game._damage(gs, p, inner, 99999)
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
    assert gs["reason"] == "core" and gs["frame"] < game.LIMIT
    destroyed = [u["team"] for u in gs["units"] if u["kind"] == "core" and not u["hp"]]
    assert destroyed == [1 - gs["winner"]]
    assert any(p["forged"] for p in gs["players"].values() if p["bot"])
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


def test_vision_masks_enemy_actions_and_disallows_blind_lock():
    gs = battle()
    p, enemy = gs["players"][0], gs["players"][7]
    enemy["auto"] = False
    game.action(gs, 7, dict(op="skill", index=2, dx=.5, dy=0))
    game._fx(gs, enemy, enemy, "heal")
    a = game.snapshot(gs, 0)
    b = game.snapshot(gs, 7)
    assert not a["effects"] and not a["warnings"]
    assert b["effects"] and b["warnings"]
    assert not any(u[0] == "h7" for u in a["units"])
    with pytest.raises(ValueError):
        game.action(gs, 0, dict(op="lock", target="h7"))
    enemy.update(x=p["x"]+30, y=p["y"])
    assert any(u[0] == "h7" for u in game.snapshot(gs, 1)["units"])
    game.action(gs, 0, dict(op="lock", target="h7"))
    assert p["lock"] == "h7"
    enemy.update(x=1200, y=1200)
    game.advance(gs, {0})
    assert p["lock"] is None


def test_delayed_skill_preserves_warning_and_can_be_dodged():
    gs = battle()
    caster, hit, dodge = (gs["players"][i] for i in (2, 5, 6))
    caster.update(auto=False, x=1000, y=1200)
    for p in [hit, dodge]:
        p.update(x=1257, y=1200, auto=False)
    for bad in (float('nan'), True, 2, None):
        with pytest.raises(ValueError):
            game.action(gs, 2, dict(op="skill", index=2, dx=bad, dy=0))
    game.action(gs, 2, dict(op="skill", index=2, dx=1, dy=0))
    q = game.snapshot(gs, 5)["warnings"][0]
    assert q["x"] == 1257 and q["r"] == 104 and q["end"] == 14
    for tick in range(13):
        if tick % 4 == 0:
            game.action(gs, 6, dict(op="move", dx=0, dy=1))
        game.advance(gs, {2})
    assert hit["hp"] == hit["maximum"]
    restored = persistence.loads_state(persistence.dumps_state(gs))
    game.advance(restored, {2})
    assert restored["players"][5]["hp"] < hit["maximum"]
    assert restored["players"][6]["hp"] == dodge["maximum"]
    assert not restored["pending"]
    assert any(e[1] == "meteor" for e in restored["effects"])


def test_world_geometry_and_siege():
    from app.game.starfall_map import ROCKS, march, project, walk
    from math import hypot
    for x,y in [*game.CAMPS, *game.RIVER]:
        assert project(x,y) == (x,y)
    for x,y,r in ROCKS:
        actor = dict(x=x+r+1, y=y)
        walk(actor,-8,5)
        assert hypot(actor["x"]-x, actor["y"]-y) >= r-.001 and actor["y"] > y
    for team in (0,1):
        for lane in range(3):
            x,y = game.BASE[team]
            a = dict(x=x, y=y, lane=lane, team=team, waypoint=1)
            for _ in range(650):
                march(a,7.6)
            assert (a["x"],a["y"]) == game.BASE[1-team]
    gs = battle()
    victim = next(u for u in gs["units"] if u["key"] == "t100")
    full = victim["hp"]
    game._damage(gs,gs["players"][2],victim,100)
    assert full-victim["hp"] == 23
    gs["frame"] = game.SIEGE
    game._damage(gs,gs["players"][2],victim,100)
    assert full-victim["hp"] == 208


def test_rewards_assists_boss_cycle_and_inventory():
    gs = battle()
    a, ally, b = (gs["players"][i] for i in (0, 1, 5))
    a["gold"] = 5000
    for i in range(game.SLOTS):
        game.action(gs, 0, dict(op="buy", index=i))
    with pytest.raises(ValueError):
        game.action(gs, 0, dict(op="buy", index=4))
    power, gold = a["power"], a["gold"]
    game.action(gs, 0, dict(op="forge", index=1))
    assert a["power"] == power+35 and a["gold"] == gold-760
    for key in (1, 5, -1, None, True):
        with pytest.raises(ValueError):
            game.action(gs, 0, dict(op="forge", index=key))
    game._damage(gs, ally, b, 50)
    game._damage(gs, a, b, 9999)
    assert ally["assists"] == 1 and ally["gold"] == 305
    gs["frame"] = gs["next_boss"]-1
    game.advance(gs, {0})
    boss = next(u for u in gs["units"] if u["kind"] == "boss")
    game._damage(gs, a, boss, 9999)
    assert gs["pit"] == 1 and gs["bonus"][0] == gs["frame"]+480 and not gs["bonus"][1]
    assert a["level"] > 1 and ally["level"] > 1
    gs["frame"] = gs["next_boss"]-1
    game.advance(gs, {0})
    assert [(u["x"], u["y"]) for u in gs["units"] if u["kind"] == "boss"] == [game.RIVER[1]]


def test_migrate_old_arena_once():
    gs = battle()
    del gs["world"]
    gs["players"][1].update(x=500, y=500, items=[0, 1], gold=13)
    gs["units"] = [dict(key='t10',kind='tower',team=1,hp=0,maximum=2400),
                   dict(key='b1',kind='core',team=1,hp=1500,maximum=3000,locked=False)]
    game.restore(gs)
    game.restore(gs)
    me = gs["players"][1]
    assert me["x"] == 1200 and me["items"] == [0, 1] and me["gold"] == 13
    assert not any(u["hp"] for u in gs["units"] if u["key"] in ("t100","t110"))
    assert not next(u for u in gs["units"] if u["key"] == "b1")["locked"]
    game.advance(gs, {1})
