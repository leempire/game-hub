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
    rm.starfall_lobby(room, a[0], dict(op="team", index=1))
    assert [p["team"] for p in room["players"]].count(1) == 6
    rm.starfall_lobby(room, a[0], dict(op="team", index=0))
    with pytest.raises(ValueError):
        rm.starfall_lobby(room, a[0], dict(op="team", index=2))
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
    accounts[0][2]["X-GameHub-Game-Capability"] = "starfall_world"
    assert client.post("/api/rooms", json={"game": "starfall"}, headers=accounts[0][2]).status_code == 409
    for _, _, headers in accounts:
        headers["X-GameHub-Game-Capability"] = "starfall_conduit"
    room = client.post("/api/rooms", json={"game": "starfall"}, headers=accounts[0][2]).json()
    code = room["code"]
    for _, _, headers in accounts[1:]:
        assert client.post(f"/api/rooms/{code}/join", json={}, headers=headers).status_code == 200
    with ExitStack() as stack:
        def connect(token):
            return stack.enter_context(client.websocket_connect(f"/ws/room/{code}?token={token}&game_capability=starfall_conduit"))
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


def test_moving_cast_fallback_keeps_direction_and_distinguishes_errors():
    gs = battle()
    rogue = gs["players"][3]
    mage = gs["players"][2]
    with pytest.raises(ValueError, match="方向"):
        game.action(gs, 3, dict(op="skill", index=0))
    with pytest.raises(ValueError, match="没有目标"):
        game.action(gs, 2, dict(op="skill", index=1))
    game.action(gs, 3, dict(op="move", dx=1, dy=0))
    x = rogue["x"]
    game.action(gs, 3, dict(op="skill", index=0))
    assert rogue["x"] == x+172 and rogue["dx"] == 1
    with pytest.raises(ValueError, match="冷却"):
        game.action(gs, 3, dict(op="skill", index=0))
    game.advance(gs, {3})
    assert rogue["x"] > x+172
    mage["stunned"] = 35
    with pytest.raises(ValueError, match="眩晕"):
        game.action(gs, 2, dict(op="skill", index=0))


def test_guardian_pull_slow_and_waves_heal_without_reviving():
    gs = battle()
    p, ally, dead, target = (gs["players"][i] for i in (0, 2, 3, 7))
    for hero in gs["players"].values():
        hero.update(auto=False)
    p.update(hero=5, x=1050, y=1180)
    target.update(x=1160, y=1180, hp=3000, maximum=3000)
    ally.update(x=1190, y=1180, hp=400)
    dead.update(x=1200, y=1180, hp=0)
    game.action(gs, 0, dict(op="skill", index=0))
    game.action(gs, 0, dict(op="skill", index=1))
    assert ally["shield"] and not dead["shield"] and target["slowed"] > 0
    game.action(gs, 0, dict(op="skill", index=2, dx=1, dy=0))
    for _ in range(9):
        game.advance(gs, {0})
    assert target["x"] > 1160 and target["stunned"] > 9
    p.update(hero=6, cd=[0]*3)
    game.action(gs, 0, dict(op="skill", index=1, dx=.4, dy=0))
    game.action(gs, 0, dict(op="skill", index=0, dx=.5, dy=0))
    game.action(gs, 0, dict(op="skill", index=2, dx=.45, dy=0))
    assert p["x"] > 1100 and p["shield"]
    pulses = []
    for _ in range(19):
        hp = target["hp"]
        game.advance(gs, {0})
        if hp > target["hp"]:
            pulses.append(gs["frame"])
    assert pulses == [16, 22, 28] and not gs["pending"]
    assert ally["hp"] > 700 and not dead["hp"]


def test_talents_unlock_per_tier_and_survive_checkpoints():
    gs = battle()
    hero = gs["players"][4]
    for i in (True, -1, 3, 4.1, 0):
        with pytest.raises(ValueError):
            game.action(gs, 4, dict(op="talent", tier=0, index=i))
    game._reward(gs, hero, 0, 850)
    assert game.rules.ready_tier(hero) == 0
    power = hero['power']
    game.action(gs, 4, dict(op="talent", tier=0, index=0))
    assert hero["power"] == power+18
    for tier, index in [(0, 0), (True, 0), (1, True), (1, 3)]:
        with pytest.raises(ValueError):
            game.action(gs, 4, dict(op="talent", tier=tier, index=index))
    game.action(gs, 4, dict(op="talent", tier=1, index=1))
    hero.update(hp=300)
    game._damage(gs, gs["players"][5], hero, 100)
    assert hero["hp"] == 215 and hero["shield"] == 420
    game.restore(gs)
    assert hero["talents"] == [0, 1] and game.rules.ready_tier(hero) is None
    assert all("talents" not in p for p in game.snapshot(gs, 7)["players"] if p["id"] < 5)
    assert game.snapshot(gs, 4)["players"][4]["guard"] == 240
    del gs["mode"]
    game.restore(gs)
    assert not hero["talents"] and gs["mode"] == "classic"


def test_assassin_dash_kill_refunds_its_own_cooldown():
    gs = battle()
    gs["frame"] = 100
    assassin, rival = gs["players"][3], gs["players"][5]
    rival.update(x=assassin["x"] + 22, y=assassin["y"], hp=1)
    assassin["hp"] = 800
    game.action(gs, 3, dict(op="skill", index=0))
    assert rival["hp"] == 0 and assassin["kills"] == 1
    assert assassin["hp"] == 800 + assassin["maximum"] * 16 // 100
    assert assassin["cd"][0] == gs["frame"] + 8


def test_cooldown_dials_serve_the_actual_cast_duration():
    gs = battle()
    p = gs["players"][1]
    game.action(gs, 1, dict(op="skill", index=1))
    normal = game.HEROES[1]["casts"][1]["cd"]
    p["talents"] = [0, 0]
    assert game.snapshot(gs, 1)["players"][1]["cd_max"][1] == normal
    gs["frame"] = p["cd"][1]
    game.action(gs, 1, dict(op="skill", index=1))
    row = game.snapshot(gs, 1)["players"][1]
    assert row["cd_max"][1] == row["cd"][1] == round(normal*.82)
    assert "cd_max" not in game.snapshot(gs, 7)["players"][1]


def test_conduit_melee_closes_on_contested_rim_without_chasing_out():
    gs = battle()
    gs.update(mode="conduit", frame=game.rules.START)
    p, enemy = gs["players"][3], gs["players"][6]
    p.update(x=1180, y=1180)
    enemy.update(x=1180+game.rules.RADIUS, y=1180)
    for _ in range(18):
        game.rules.rotate(gs, p, 10, None)
    assert game.distance(p, enemy) <= p["reach"]
    assert 0 < p["x"] - 1180 < game.rules.RADIUS
    p.update(x=1180, y=1180)
    enemy.update(x=1480)
    game.rules.rotate(gs, p, 10, None)
    assert p["x"] == 1180


def test_conduit_only_uncontested_alive_heroes_can_score():
    gs = battle()
    gs.update(mode="conduit", frame=game.rules.START-1)
    p, enemy = gs["players"][2], gs["players"][8]
    for a in gs["players"].values():
        a["auto"] = False
    assert not game.snapshot(gs, 0)["zone"]["open"]
    p.update(x=1180, y=1180)
    enemy.update(x=1180, y=1180)
    for _ in range(12):
        game.advance(gs, {0})
    assert game.snapshot(gs, 8)["zone"]["contested"] and gs["scores"] == [0, 0]
    enemy["hp"] = 0
    for _ in range(10):
        game.advance(gs, {0})
    assert gs["scores"] == [1, 0] and p["control"] == 1
    gs.update(frame=game.rules.START+game.rules.ROUND-1)
    game.advance(gs, {0})
    assert game.snapshot(gs, 0)["zone"]["name"] == "上游" and gs["owner"] is None
    gs.update(frame=game.rules.DOUBLE, scores=[game.rules.GOAL-2, 0])
    _, p["x"], p["y"] = game.rules.target(gs)
    for _ in range(10):
        game.advance(gs, {0})
    assert gs["winner"] == 0 and gs["reason"] == "conduit"
    gs.update(finished=False, frame=game.rules.END-1, scores=[1, 8], kills=[11, 0])
    game.advance(gs, {0})
    assert gs["winner"] == 1 and gs["reason"] == "time"


@pytest.mark.parametrize("mode", ["classic", "conduit"])
@pytest.mark.parametrize("blue,red", [(1, 0), (0, 1), (2, 1), (8, 3), (17, 17), (0, 51)])
def test_roster_size_and_fountain_spawns(mode, blue, red):
    from math import hypot

    roster = []
    for i in range(blue + red):
        player = dict(id=i, connected=True, nickname=str(i), is_bot=i != 0)
        game.assign(roster, player, int(i >= blue))
        roster.append(player)
    gs = game.create(roster, mode)
    for team, count in enumerate((blue, red)):
        side = [p for p in gs["players"].values() if p["team"] == team]
        assert len(side) == count
        assert len({p["hero"] for p in side}) == min(count, len(game.HEROES))
        assert len({(p["x"], p["y"]) for p in side}) == count
        assert not count or any(p["contest"] for p in side)
        x, y = game.BASE[team]
        assert all(hypot(p["x"]-x, p["y"]-y) < game.WORLD["fountain"] and p["lane"] in (0, 1, 2)
                   for p in side)
    for _ in range(43):
        game.advance(gs, {0})
    assert {u["team"] for u in gs["units"] if u["kind"] == "minion"} == {0, 1}
    loaded = persistence.loads_state(persistence.dumps_state(gs))
    game.restore(loaded)
    assert game.snapshot(loaded, 0) == game.snapshot(gs, 0)


def test_fill_over_ten_remove_and_join(client):
    from app import room_invites

    uid, _, headers = user(client, "flex_friends")
    headers["X-GameHub-Game-Capability"] = "starfall_conduit"
    room = rm.create_room(dict(id=uid, username="flex_friends", nickname=None), None, None, "starfall")
    code = room["code"]
    for _ in range(11):
        rm.add_bot(code, uid, team=0)
    assert room_invites._invitable(room, uid) is None
    assert rm.room_to_dict(room)["fill_target"] == 12
    _, _, guest = user(client, "flex_visitor")
    guest["X-GameHub-Game-Capability"] = "starfall_conduit"
    joined = client.post(f"/api/rooms/{code}/join", json={}, headers=guest).json()
    assert joined["players"][-1]["team"] == 1 and joined["max_players"] is None
    rm.starfall_lobby(room, uid, {"op": "fill"})
    assert len(room["players"]) == 24
    assert sum(p["team"] == 1 for p in room["players"]) == 12
    rm.remove_bot(code, uid, room["players"][7]["id"])
    rm.starfall_lobby(room, uid, {"op": "fill"})
    rm.starfall_lobby(room, uid, {"op": "fill"})
    assert len(room["players"]) == 24
    assert len({p["id"] for p in room["players"]}) == 24
    assert len({p["nickname"] for p in room["players"] if p.get("is_bot")}) == 22
    assert rm.start_game(code, uid) is None  # The human guest has not readied.


def test_single_seat_real_socket_move_purchase_resume(client):
    uid, token, headers = user(client, "solo_travel")
    headers["X-GameHub-Game-Capability"] = "starfall_conduit"
    room = client.post("/api/rooms", json={"game": "starfall"}, headers=headers).json()
    code = room["code"]
    url = f"/ws/room/{code}?token={token}&game_capability=starfall_conduit"
    with client.websocket_connect(url) as ws:
        assert recv(ws, "sync")["room"]["max_players"] is None
        ws.send_json({"type": "start"})
        state = recv(ws, "game_start")["game"]
        assert len(state["players"]) == 1 and state["players"][0]["id"] == uid
        ws.send_json(dict(type="starfall_action", op="move", dx=1, dy=0))
        ws.send_json(dict(type="starfall_action", op="buy", index=0))
        for _ in range(5):
            tick = recv(ws, "starfall_state")["game"]
            if tick["players"][0]["items"]:
                break
        assert tick["players"][0]["items"] == [0]
        p = rm.get_room(code)["game_state"]["players"][uid]
        assert p["dx"] == 1 and p["x"] > game.BASE[0][0]
        with client.websocket_connect(url) as again:
            saved = recv(again, "sync")["game"]
            assert len(saved["players"]) == 1 and saved["players"][0]["items"] == [0]
            def finish():
                rm.get_room(code)["game_state"]["frame"] = game.LIMIT - 1
            client.portal.call(finish)
            assert recv(again, "game_over")["game"]["reason"] == "time"
            assert len(database.get_user_history(uid)["items"][0]["snapshot"]["roster"]) == 1


def test_spectators_only_see_common_visible_units_and_public_data():
    from app import spectating

    gs = battle()
    p, q = gs["players"][1], gs["players"][6]
    p.update(x=1200, y=1200, private_token="never")
    q.update(x=1210, y=1210)
    view = spectating.public_game({"game": "starfall", "game_state": gs})
    assert {u[0] for u in view["units"] if u[1] == "hero"} == {"h1", "h6"}
    assert not {"players", "shop", "you", "effects", "warnings", "pending"} & view.keys()
    for player in view["roster"]:
        assert not {"gold", "items", "talents", "cd", "lock", "private_token", "x", "y"} & player.keys()
    for team in (0, 1):
        visible = {tuple(unit[:8]) for unit in game.snapshot(gs, team=team)["units"]}
        assert all(tuple(u) in visible for u in view["units"])
    q.update(x=2000, y=300)
    assert all(u[1] != "hero" for u in game.watch_snapshot(gs)["units"])


def test_single_seat_starts_in_front_of_spectators(client, monkeypatch):
    from app import spectating
    monkeypatch.setattr(spectating, "_grants", {})
    monkeypatch.setattr(spectating, "SAMPLE_SECONDS", .025)
    uid, token, headers = user(client, "sky_watching_host")
    _, visitor, visitor_headers = user(client, "sky_watching_friend")
    room = rm.create_room(dict(id=uid, username="sky_watching_host", nickname=None), None, None, "starfall")
    code = room["code"]
    watch = lambda: client.post(f"/api/rooms/{code}/watch", headers=visitor_headers, json={})
    assert watch().status_code == 403
    rm.set_room_setting(code, uid, "allow_spectators", True)
    grant = watch().json()["grant"]
    url = f"/ws/watch/{code}?token={visitor}&grant={grant}"
    with client.websocket_connect(f"/ws/room/{code}?token={token}&game_capability=starfall_conduit") as player:
        assert recv(player, "sync")["room"]["allow_spectators"]
        with client.websocket_connect(url) as observer:
            assert recv(observer, "watch_sync")["game"] is None
            player.send_json({"type": "start"})
            assert len(recv(player, "game_start")["game"]["players"]) == 1
            for _ in range(25):
                packet = recv(observer, "watch_state")
                if packet["game"]:
                    break
            assert packet["read_only"] and len(packet["room"]["players"]) == 1
            assert len(packet["game"]["roster"]) == 1 and "players" not in packet["game"]
            assert all(u[1] != "hero" for u in packet["game"]["units"])
            observer.send_json(dict(type="starfall_action", op="buy", index=0))
            assert "只读" in recv(observer, "error")["message"]
            assert not rm.get_room(code)["game_state"]["players"][uid]["items"]


def test_watcher_cancel_during_first_send_releases_registration(monkeypatch):
    import asyncio
    from app import spectating

    class Connection:
        query_params = {"token": "viewer", "grant": "watch"}

        async def accept(self):
            pass

    socket = Connection()
    monkeypatch.setattr(spectating, "_watchers", {})
    monkeypatch.setattr(spectating, "valid_grant", lambda *args: True)
    monkeypatch.setattr(spectating, "decode_token_ws", lambda token: 33)
    monkeypatch.setattr(spectating, "state_payload", lambda *args: {"game": None})

    async def check():
        entered = asyncio.Event()

        async def sending(*args, **kwargs):
            entered.set()
            await asyncio.Event().wait()

        monkeypatch.setattr(spectating, "_send", sending)
        task = asyncio.create_task(spectating.watch_socket(socket, "VIEW01"))
        await asyncio.wait_for(entered.wait(), timeout=3)
        assert id(socket) in spectating._watchers["VIEW01"]
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
        assert not spectating._watchers

    loop = asyncio.new_event_loop()
    try:
        loop.run_until_complete(check())
    finally:
        loop.close()
