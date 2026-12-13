"""长嗥是输入事件。家族与猎物归档到灰狼账号自己的足迹。"""

import json
from copy import deepcopy
from math import hypot

from app import database
from app.game import wild
from app.game.wild_pack import FAMILY as F
from app.game.wild_world import PREY
from app.routers.wild import region
from test_ws_uttt import client as client, user
from test_wild import hunt, PATH


def test_first_howl_and_no_passive_harvest():
    w = region()
    s = wild.start(w)
    wild.advance(w, s, [[45, 0, 0, 8]])
    assert not s["pack"]["joined"]
    s["stock"] = F["need"]
    wild.advance(w, s, [[60, 0, 0, 8]])
    p = s["pack"]
    assert p["target"] == 0 and p["caught"] > s["tick"]
    wild.advance(w, s, [[200, 0, 0, 8], [200, 0, 0, 0]])
    assert p["joined"] and p["calls"] == 1 and p["target"] == -1 and p["helped"] == 0
    assert sum(s["kills"]) == s["xp"] == 0 and s["carry"] == 0
    assert hypot(s["x"] - p["x"], s["z"] - p["z"]) < 4


def test_shared_hunt_reward_once_then_recall():
    w = region()
    s = wild.start(w)
    s.update(stock=2, found=[0, 1])
    wild.travel(w, s, 1)
    wild.advance(w, s, [[30, 0, 0, 8]])
    p = s["pack"]
    i = p["target"]
    assert i >= 0 and p["caught"] and w.data["spawns"][i][0] == 1
    assert s["leaps"] == 0
    hunt(s, i, 2)
    assert s["carry"] == PREY[1]["rations"] + F["food"]
    assert p["helped"] == 1 and p["target"] == -1 and not p["caught"]
    wild.travel(w, s, 0)
    assert hypot(s["x"] - p["x"], s["z"] - p["z"]) <= 3
    wild.advance(w, s, [[1, 0, 0, 8]])
    assert p["calls"] == 1


def test_kin_free_order_unique_rewards_and_shorter_wait():
    w = region()
    s = wild.start(w)
    s.update(stock=2, found=[0, *F["dens"]])
    p = s["pack"]
    for i in reversed(F["dens"]):
        wild.travel(w, s, i)
        before = s["xp"]
        wild.advance(w, s, [[1, 0, 0, 8], [3, 0, 0, 8]])
        assert s["xp"] == before + F["reward"] and p["kin"].count(i) == 1
    assert len(p["kin"]) == 3
    wild.travel(w, s, 0)
    wild.advance(w, s, [[F["cooldown"], 0, 0, 0], [1, 0, 0, 8]])
    assert p["ready"] - s["tick"] == F["cooldown"] - 3 * F["bonus"]


def test_jump_and_howl_first_frame_only():
    w = region()
    s = wild.start(w)
    s["stock"] = 2
    other = deepcopy(s)
    wild.advance(w, s, [[127, 25, -81, 14]])
    wild.advance(w, other, [[1, 25, -81, 14], [126, 25, -81, 2]])
    assert s == other and s["leaps"] == 1
    p = s["pack"]
    assert abs(p["x"]) <= w.limit and abs(p["z"]) <= w.limit


def test_legacy_track_migrates_and_other_species_reject_howl(client):
    _, _, auth = user(client, "frostears")
    body = dict(revision=0, orders=[[36, 0, -100, 1], [8, 0, -100, 5]], travel=0)
    r = client.post(PATH, headers=auth, json=body).json()
    assert r["state"]["stock"] == 2
    del r["state"]["pack"]
    conn = database.get_conn()
    try:
        conn.execute("UPDATE wild_tracks SET state_json=?", (json.dumps(r["state"]),))
        conn.commit()
    finally:
        conn.close()
    start = client.get(PATH, headers=auth).json()
    assert start["revision"] == 1 and not start["state"]["pack"]["joined"]
    assert start["state"]["chapter"] == 2
    howl = dict(revision=1, orders=[[15, 0, 0, 8]])
    saved = client.post(PATH, headers=auth, json=howl).json()
    assert saved["state"]["pack"]["joined"]
    assert client.post(PATH, headers=auth, json=howl).json() == saved
    assert client.post(PATH, headers=auth, json=dict(revision=2, pack=dict(joined=True))).status_code == 422
    for animal in ("eagle", "otter"):
        url = PATH + "/" + animal
        assert "pack" not in client.get(url, headers=auth).json()["state"]
        assert client.post(url, headers=auth, json=dict(howl, revision=0)).status_code == 422
