"""归途只按动作帧结算，记录和奖励保存在相应物种的足迹中。"""

import json

import pytest
from app import database
from app.game import wild_trails as trails
from app.routers.wild import ENGINES
from test_ws_uttt import client as client, user
from test_wild import PATH


@pytest.mark.parametrize("key", ENGINES)
def test_route_book_and_finish(key):
    engine, region = ENGINES[key]
    w = region()
    s = engine.start(w)
    config = w.data["cycle"]["trails"]
    for i, trial in enumerate(config["races"]):
        assert trial["silver"] > trial["gold"] > 0
        assert len(trial["legs"]) == i + 1 and trial["legs"][-1]["site"] == 0
        engine.travel(w, s, 0)
        trails.begin(s, i)
        for j, leg in enumerate(trial["legs"]):
            site = w.data["places"][leg["site"]]
            s.update(x=site["x"], z=site["z"], y=w.ground(site["x"], site["z"]))
            if leg["need"]:
                engine.advance(w, s, [(1, 0, 0, 0)])
                assert s["trail"]["run"]["leg"] == j
            s["kills"][0] += 1
            if "air" in s or "water" in s:
                old = s["y"]
                s["y"] += 100 if "air" in s else -45
                assert not trails.advance(w, s)
                s["y"] = old
            engine.advance(w, s, [(1, 0, 0, 0)])
        assert s["trail"]["last"]["id"] == i and s["trail"]["last"]["earned"] == 3
        assert not s["trail"]["run"]
        trails.begin(s, i)
        engine.travel(w, s, 0)
        assert not s["trail"]["run"] and s["trail"]["best"][i] > 0


def test_improvements_pay_only_new_tiers():
    g, world = ENGINES[None]
    w = world()
    s = g.start(w)
    config = w.data["cycle"]["trails"]
    race = config["races"][0]
    silver = race["silver"] * w.rules["rate"]
    gold = race["gold"] * w.rules["rate"]
    for elapsed, medal, earned in (
        (silver + 1, 1, 1),
        (silver, 2, 1),
        (gold + 1, 2, 0),
        (gold, 3, 1),
        (gold, 3, 0),
        (silver + 2, 1, 0),
    ):
        before = s["xp"], s["stock"]
        trails.begin(s, 0)
        s["kills"][1] += 1
        s["tick"] += elapsed
        assert trails.advance(w, s)
        assert not trails.advance(w, s)
        last = s["trail"]["last"]
        assert last["medal"] == medal and last["earned"] == earned
        assert (
            s["xp"] == before[0] + earned * config["xp"]
            and s["stock"] == before[1] + earned * config["supply"]
        )
    assert s["trail"]["best"] == [gold, 0, 0]


def test_challenge_save_cancel_retry_and_legacy(client):
    uid, _, auth = user(client, "trails")

    def send(rev, **ops):
        return client.post(PATH, headers=auth, json=dict(revision=rev, **ops))

    for bad in [
        dict(trial=-2),
        dict(trial=True),
        dict(trial=3),
        dict(trial=1, travel=0),
        dict(trial=0, rest=1),
        dict(trial=0, learn=1),
        dict(best=[1, 1, 1]),
    ]:
        assert send(0, **bad).status_code == 422
    legacy = send(0, orders=[[1, 0, 0, 0]]).json()
    del legacy["state"]["trail"]
    conn = database.get_conn()
    try:
        conn.execute(
            "UPDATE wild_tracks SET state_json=? WHERE user_id=?", (json.dumps(legacy["state"]), uid)
        )
        conn.commit()
    finally:
        conn.close()
    data = send(1, trial=0).json()
    assert send(1, trial=0).json() == data and data["state"]["trail"]["run"]["since"] == 1
    assert send(1, trial=1).status_code == 409
    chase = send(2, orders=[[36, 0, -100, 1], [8, 0, -100, 5]]).json()
    assert chase["state"]["kills"][0] == 1
    assert client.get(PATH, headers=auth).json()["state"] == chase["state"]
    walk = [[60, 0, 100, 2]]
    back = send(3, orders=walk).json()
    result = back["state"]["trail"]
    assert result["best"][0] and result["last"]["earned"] == 3
    assert send(3, orders=walk).json() == back
    assert client.get(PATH + "/otter", headers=auth).json()["state"]["trail"] == trails.start()
    assert send(4, trial=1).json()["state"]["trail"]["run"]["id"] == 1
    assert not send(5, trial=-1).json()["state"]["trail"]["run"]
    send(6, trial=2)
    tr = send(7, travel=0, rest=2).json()["state"]["trail"]
    assert tr["run"] is None and tr["best"] == result["best"]
