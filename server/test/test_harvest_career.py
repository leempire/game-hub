"""执照等级按真实完赛记录累积，每一局独立选择岗位。"""

from contextlib import ExitStack
from copy import deepcopy
import json

import pytest
from app import database, harvest_records, persistence, room_manager as rm
from app.game import harvest as game, harvest_career as career
from app.game.harvest_world import FIELDS, FIELD_BOUNDS, CELL
from test_ws_uttt import client as client, recv
from test_ws_harvest import launch, state


def season(stars=0):
    return game.create([dict(id=1, nickname="青禾")], 45, medals={1: stars})


@pytest.mark.parametrize("mode,base", [("short", 2), ("standard", 4), ("long", 6), ("years", 10)])
def test_minimum_and_bonus(mode, base):
    p = dict(area=95, guided=0, rare=40)
    assert career.earned(mode, p) == 0
    p.update(area=96, rare=0)
    assert career.earned(mode, p) == base
    p.update(area=1200, rare=30, guided=701)
    assert career.earned(mode, p) == base + 1
    p["guided"] = 700
    assert career.earned(mode, p) == base + 2
    assert not career.earned(mode, dict(p, departed=True))


def test_assign_at_most_one_with_rejection_and_replay():
    gs = season(3)
    p = gs["players"][1]
    bad = [(True, 0), (-1, 0), (4, 0), (3, 0), (1, False), (0, 1), (0, 0.0)]
    for i, r in bad:
        with pytest.raises(ValueError):
            game.assign(gs, 1, i, r)
    game.assign(gs, 1, 2, 0)
    snap = game.snapshot(gs)["players"][0]["career"]
    assert snap["rank"] == 1 and snap["job"] == 2 and snap["revision"] == 1
    gs["frame"] = snap["ready"] - 1
    with pytest.raises(ValueError):
        game.assign(gs, 1, 0, 1)
    gs["frame"] += 1
    game.assign(gs, 1, 0, 1)
    assert snap["job"] == 2 and not career.power(p, 2)
    gs["frame"] += 45 * game.HZ
    with pytest.raises(ValueError):
        game.assign(gs, 1, 2, 0)
    game.assign(gs, 1, 2, 2)
    assert p["career"]["job"] == 2
    gs["finished"] = True
    with pytest.raises(ValueError):
        game.assign(gs, 1, 1, 3)
    gs["finished"] = False
    del p["career"]
    assert "career" not in game.snapshot(gs)["players"][0]
    with pytest.raises(ValueError, match="下一季"):
        game.assign(gs, 1, 0, 0)


def cut(job, rare=False, pilot=False, priority=True):
    gs = season(48)
    f, rect = FIELDS[0], FIELD_BOUNDS[0]
    p = gs["players"][1]
    p.update(x=rect[0] + CELL / 2, z=rect[1] + CELL / 2)
    gs["rare"] = {f["start"]} if rare else set()
    gs["order"]["crop"] = f["crop"] if priority else (f["crop"] + 1) % 4
    if job >= 0:
        game.assign(gs, 1, job, 0)
    if pilot:
        p["pilot"] = dict(field=0)
    out = game._gather(gs, p, f, rect, 0.25, 1)
    assert p["area"] == 1 and p["rare"] == rare
    assert game._gather(gs, p, f, rect, 0.25, 2) == 0
    return out, gs["order"]["current"]


def test_field_rewards_and_assistant_match_roles():
    base, units = cut(-1)
    assert cut(0) == (base * 152 // 100, units)
    assert cut(0, pilot=True) == (base, units)
    assert cut(1, rare=True)[0] == base * (game.RARE + 16)
    assert cut(2) == (base * 166 // 100, units + 1)
    assert cut(2, priority=False) == (base, 1)
    assert cut(3, pilot=True) == (base * 130 // 100, units)
    assert cut(3) == (base, units)
    gs = season(48)
    p = gs["players"][1]
    p["levels"][3] = 2
    initial = game._helper(p, 0)
    game.assign(gs, 1, 3, 0)
    assert game._helper(p, 0) == initial * 280 // 100


def test_ceiling_and_finished_projection():
    gs = season(47)
    p = gs["players"][1]
    p.update(area=940, rare=55)
    a = game.snapshot(gs)["players"][0]["career"]
    assert a["gain"] == 1 and a["after"] == 5
    gs.update(reason="abandoned", finished=True)
    assert game.snapshot(gs)["players"][0]["career"]["gain"] == 0
    assert game.summary(gs)["players"][0]["career"]["gain"] == 0


def test_two_seasons_in_one_room_and_private_choices(client):
    with ExitStack() as stack:
        persistence.init()
        code, (a, b), (host, guest), start = launch(client, stack)
        action = dict(type="harvest_action", seed=start["seed"], op="assign", revision=0, index=0)
        assert start["players"][0]["career"]["stars"] == 0
        host.send_json(dict(action, index=2))
        assert "穗星" in recv(host, "error")["message"]
        host.send_json(action)
        one = state(host, "assign")
        assert one["players"][0]["career"]["job"] == 0
        assert one["players"][1]["career"]["job"] == -1
        host.send_json(action)
        assert "更新" in recv(host, "error")["message"]
        guest.send_json(dict(action, index=1))
        assert state(guest, "assign")["players"][1]["career"]["job"] == 1

        async def win():
            room = rm.get_room(code)
            gs = room["game_state"]
            persistence.save_room(room)
            saved = next(v["game_state"] for v in persistence.load_all_rooms() if v["code"] == code)
            assert saved["players"][a[0]]["career"] == gs["players"][a[0]]["career"]
            gs["players"][a[0]].update(area=800, rare=30)
            gs["players"][b[0]].update(area=8, rare=2)
            gs["stock"] = gs["targets"][-1]

        client.portal.call(win)
        for sock in (host, guest):
            final = recv(sock, "game_over")["game"]
            assert [p["career"]["gain"] for p in final["players"]] == [4, 0]
        room = rm.get_room(code)
        database.save_game_record(room)
        records = database.get_user_history(a[0])["items"]
        assert len(records) == 1 and records[0]["snapshot"]["players"][0]["career"]["name"] == "领机手"
        guest.send_json({"type": "ready"})
        for _ in range(10):
            if recv(host, "lobby")["room"]["players"][1]["ready"]:
                break
        host.send_json({"type": "start"})
        new = recv(host, "game_start")["game"]
        assert [p["career"]["stars"] for p in new["players"]] == [4, 0]
        assert all(p["career"]["job"] == -1 for p in new["players"])
        host.send_json(dict(action, index=2, seed=new["seed"]))
        assert state(host, "assign")["players"][0]["career"]["job"] == 2
        guest.send_json(dict(action, index=2, seed=new["seed"]))
        assert "穗星" in recv(guest, "error")["message"]


def test_old_records_id_only_and_capped(client):
    with ExitStack() as stack:
        code, (a, b), _, _ = launch(client, stack)
        original = rm.get_room(code)
        gs = deepcopy(original["game_state"])
        for p in gs["players"].values():
            p.pop("career")
            p.update(area=700, rare=32)
        gs.update(finished=True, reason="restored", mode="years")
        gs["players"][b[0]]["departed"] = True
        for i in range(7):
            entry = dict(
                original,
                game_started_at=f"2026-10-0{i + 1}T00:00:00",
                game_state=deepcopy(gs),
                practice=i == 0,
            )
            database.save_game_record(entry)
            conn = database.get_conn()
            try:
                assert harvest_records.medals(conn, [a[0], b[0]]) == {a[0]: min(i * 12, 48), b[0]: 0}
            finally:
                conn.close()
        assert "career" not in json.dumps(game.summary(gs))
