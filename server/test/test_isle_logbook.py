"""航海日志的奖励、隐私、幂等以及人机起航偏好。"""
from contextlib import ExitStack
from copy import deepcopy
import random

import pytest

from app import database, isle_logbook, room_manager as rm
from app.game import isle_pack
from test_ws_isle_pack import client, pair, send, update, user, recv


PATH = "/api/isle-pack/logbook"


def select(client, person, kind, key, status=200):
    response = client.post(PATH, json=dict(kind=kind, key=key), headers=person[2])
    assert response.status_code == status
    return response.json()


def book(client, person):
    response = client.get(PATH, headers=person[2])
    assert response.status_code == 200
    return response.json()


def finished(person, code="ISLE01", *, practice=False):
    rng = random.Random(5)
    ids = [person[0], -1]
    gs = isle_pack.create(ids, "voyage", rng, "short", starter=("frog", "pup"))
    while not gs["winner"]:
        for uid in ids:
            if gs["number"] == 1:
                for i in range(2 if uid > 0 else 1):
                    isle_pack.apply(gs, uid, dict(op="recruit", source=i, target=i, revision=i,
                                                  match_id=gs["match_id"]), rng)
            v = isle_pack.view(gs, uid)
            isle_pack.apply(gs, uid, dict(op="ready", revision=v["revision"], match_id=v["match_id"]), rng)
    return dict(code=code, game="isle_pack", game_state=gs, game_started_at="2026-01-01T01:02:03",
                practice=practice, players=[dict(id=ids[0], username="captain"),
                                           dict(id=-1, username="bot", is_bot=True)])


def test_logbook_claims_come_only_from_server_and_pve_pair_is_symmetric(client):
    assert client.get(PATH).status_code in (401, 403)
    captain = user(client, "captain")
    other = user(client, "other_captain")
    initial = book(client, captain)
    assert len(initial["names"]) == 33 and initial["games"] == 0 and initial["level"] == 1
    select(client, captain, "starter", "sprout", 409)
    select(client, captain, "badge", "ace", 409)
    assert client.post(PATH, json=dict(kind="badge", key="deck", xp=500), headers=captain[2]).status_code == 422
    room = finished(captain)
    gs = room["game_state"]
    restored = deepcopy(room)
    database.save_game_record(room)
    result = book(client, captain)
    assert gs["winner"] == "black"
    assert result["games"] == result["wins"] == 1
    assert result["xp"] == 20 + 4*2 + 15 + 6*2 == gs["earnings"]["black"]["xp"]
    assert result["pets"]["pup"] == dict(stars=1, games=1, wins=1)
    assert result["summons"] == 2 and result["level"] == 2
    assert result["floor"] <= result["xp"] < result["next"]
    assert "初航者" in gs["earnings"]["black"]["unlocked"]
    assert set(gs["earnings"]) == {"black"}
    database.save_game_record(room)
    database.save_game_record(restored)
    assert book(client, captain) == result and book(client, other) == initial
    assert select(client, captain, "badge", "sprout")["badge"] == "sprout"
    assert select(client, captain, "starter", "sprout")["starter"] == "sprout"
    assert book(client, other)["starter"] == "random"
    conn = database.get_conn()
    try:
        assert not conn.execute("SELECT 1 FROM isle_logbooks WHERE user_id < 0").fetchone()
        badges, starter = isle_logbook.preferences(conn, room["players"])
        assert starter == ("frog", "pup") and badges[captain[0]]["title"] == "初航者"
        assert set(badges[captain[0]]) == {"theme", "title"}
        assert isle_logbook.preferences(conn, [dict(id=p[0]) for p in (captain, other)])[1] is None
    finally:
        conn.close()
    for p in room["players"]:
        p.update(connected=True)
    next_gs = rm._start_isle_pack(room)
    first = isle_pack.view(next_gs, captain[0])
    assert first["market"] == isle_pack.view(next_gs, -1)["market"]
    assert [o["key"] for o in first["market"][:2]] == ["frog", "pup"]
    assert select(client, captain, "starter", "random")["starter"] == "random"


@pytest.mark.parametrize("reason", ["surrender", "disconnect", "practice"])
def test_shortcuts_and_practice_do_not_award_progress(client, reason):
    captain = user(client, "captain")
    room = finished(captain, practice=reason == "practice")
    if reason != "practice":
        room["game_state"]["reason"] = reason
    database.save_game_record(room)
    assert book(client, captain)["xp"] == 0
    assert "earnings" not in room["game_state"]


def test_failed_reward_rolls_back_and_retry_is_safe(client, monkeypatch):
    captain = user(client, "captain")
    room = finished(captain)
    original = isle_logbook.settle

    def fail_after_writing(conn, gs):
        original(conn, gs)
        raise RuntimeError("fail once")

    with monkeypatch.context() as patch:
        patch.setattr(isle_logbook, "settle", fail_after_writing)
        with pytest.raises(RuntimeError):
            database.save_game_record(room)
    assert book(client, captain)["games"] == database.get_user_history(captain[0])["total"] == 0
    database.save_game_record(room)
    assert book(client, captain)["games"] == database.get_user_history(captain[0])["total"] == 1


def test_each_captain_gets_only_personal_rewards(client):
    with ExitStack() as stack:
        _, users, sockets, views = pair(client, stack)
        initial = views[0]["market"]
        for i, ws in enumerate(sockets):
            send(ws, views[i], "recruit", source=i, target=0)
            views[i] = update(ws)
        while not views[0]["winner"]:
            for i, ws in enumerate(sockets):
                send(ws, views[i], "ready")
                views = [update(s) for s in sockets]
        for i, ws in enumerate(sockets):
            recv(ws, "game_over")
            assert views[i]["earned"]["new"] == [initial[i]["key"]]
            assert views[i]["earned"]["xp"] == book(client, users[i])["xp"]
            assert "earnings" not in views[i] and "voyage" not in views[i]
            saved = database.get_user_history(users[i][0])["items"][0]["snapshot"]
            assert not {"earned", "earnings", "voyage", "badges"}.intersection(saved)
