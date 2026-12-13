"""每份足迹独立的时钟与追迹奖励。"""

from copy import deepcopy
from math import hypot
import hashlib
import json

import pytest
from app import database
from app.game import wild_cycle as cycle
from app.routers.wild import ENGINES
from test_ws_uttt import client as client, user
from test_wild import PATH


@pytest.mark.parametrize("animal", list(ENGINES))
def test_four_targets_and_no_passive_reward(animal):
    engine, region = ENGINES[animal]
    w = region()
    s = engine.start(w)
    conf = w.data["cycle"]
    assert len(set(entry["target"] for entry in conf["phases"])) == 4
    untouched = deepcopy(s)
    for i in (3, 2, 0, 1):
        entry = conf["phases"][i]
        target = s["beasts"][entry["target"]]
        place = w.data["places"][entry["place"]]

        def distance(d):
            return hypot(d["x"] - target["x"], d["z"] - target["z"])

        assert min(w.data["places"], key=distance) == place
        assert 12 < distance(place) < 115
        cycle.rest(w, s, i)
        assert cycle.phase(w, s) == i
        cycle.credit(w, s, dict(target))
        assert i not in s["cycle"]["marks"]
        xp = s["xp"]
        cycle.credit(w, s, target)
        assert s["xp"] == xp + conf["xp"]
        if len(s["cycle"]["marks"]) < 4:
            cycle.credit(w, s, target)
            assert s["xp"] == xp + conf["xp"]
    assert s["cycle"]["marks"] == [3, 2, 0, 1] and s["carry"] == 4 * conf["supply"]
    cycle.credit(w, s, target)
    assert s["carry"] == 4 * conf["supply"] + conf["extra"]
    assert s["beasts"] == untouched["beasts"] and s["tick"] == 0


@pytest.mark.parametrize("animal", list(ENGINES))
def test_clock_wraps_and_rest_cannot_skip_cooldown(animal):
    engine, region = ENGINES[animal]
    w = region()
    s = engine.start(w)
    conf = w.data["cycle"]
    s["tick"] = 4 * conf["duration"] - 1
    assert cycle.phase(w, s) == 3
    engine.advance(w, s, [[1, 0, 0, 0]])
    assert cycle.phase(w, s) == 0
    s["ready"] = s["tick"] + 20
    s["beasts"][0]["down"] = s["tick"] + 60
    prior = deepcopy(s)
    engine.travel(w, s, 0)
    cycle.rest(w, s, 2)
    assert cycle.phase(w, s) == 2
    assert s["tick"] == prior["tick"] and s["ready"] == prior["ready"] and s["beasts"] == prior["beasts"]
    assert not s["cycle"]["marks"]
    for invalid in (True, -1, 4, 2.5):
        with pytest.raises(ValueError):
            cycle.rest(w, s, invalid)


def test_http_selection_hunt_retries_and_separate_clock(client):
    _, _, auth = user(client, "midnight")
    for data in (
        dict(rest=2),
        dict(rest=2, travel=1),
        dict(rest=True, travel=0),
        dict(rest=0, travel=0, learn=0),
        dict(rest=4, travel=0),
        dict(cycle=dict(marks=[1])),
    ):
        assert client.post(PATH, headers=auth, json=dict(revision=0, **data)).status_code == 422
    change = dict(travel=0, rest=2, revision=0)
    night = client.post(PATH, headers=auth, json=change).json()
    assert night["state"]["cycle"]["offset"] == 2 * 3600
    assert client.post(PATH, headers=auth, json=change).json() == night
    assert client.post(PATH, headers=auth, json=dict(change, rest=1)).status_code == 409
    chase = dict(revision=1, orders=[[36, 0, -100, 1], [8, 0, -100, 5]])
    first = client.post(PATH, headers=auth, json=chase).json()
    assert first["state"]["cycle"]["marks"] == [2]
    assert first["state"]["carry"] == 4 and first["state"]["kills"] == [1, 0, 0]
    assert client.post(PATH, headers=auth, json=chase).json() == first
    for animal in ("eagle", "otter"):
        endpoint = PATH + "/" + animal
        initial = client.get(endpoint, headers=auth).json()
        assert initial["state"]["cycle"] == cycle.start()
        selected = client.post(endpoint, headers=auth, json=change).json()
        assert selected["state"]["cycle"]["offset"] == night["state"]["cycle"]["offset"]
    assert client.get(PATH, headers=auth).json()["state"] == first["state"]


def test_old_save_and_pre_update_receipt(client):
    uid, _, auth = user(client, "sundial")
    body = dict(revision=0, orders=[[12, 0, -80, 1]], travel=None, learn=None)
    result = client.post(PATH, headers=auth, json=body).json()
    old = json.dumps(body, separators=(",", ":"))
    digest = hashlib.sha256(old.encode()).hexdigest()
    del result["state"]["cycle"]
    conn = database.get_conn()
    try:
        conn.execute(
            "UPDATE wild_tracks SET state_json=?,receipt=? WHERE user_id=?",
            (json.dumps(result["state"]), digest, uid),
        )
        conn.commit()
    finally:
        conn.close()
    retry = client.post(PATH, headers=auth, json=body).json()
    assert retry["revision"] == 1 and retry["state"].pop("cycle") == cycle.start(12)
    assert (
        retry == result
        and cycle.phase(ENGINES[None][1](), client.get(PATH, headers=auth).json()["state"]) == 0
    )
