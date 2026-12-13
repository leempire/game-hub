"""幼伴的每一份粮食和每一次恢复都有确定来源。"""

import json
from copy import deepcopy

import pytest
from app import database
from app.game import wild_young as young
from app.routers.wild import ENGINES
from test_ws_uttt import client as client, user
from test_wild import PATH


@pytest.mark.parametrize("animal", ENGINES)
def test_growth_requires_active_guidance(animal):
    engine, region = ENGINES[animal]
    w = region()
    s = engine.start(w)
    q = s["pup"]
    book = w.data["cycle"]["pup"]
    assert book["name"] and len(book["stages"]) == 4
    with pytest.raises(ValueError):
        young.train(w, s, 1)
    with pytest.raises(ValueError):
        young.train(w, s, -1)
    s["stock"] = 30
    young.train(w, s, -1)
    assert young.available(s) == 28 and s["stock"] == 30 and q["mode"] == q["stage"] == 1
    xp = s["xp"]
    with pytest.raises(ValueError):
        young.train(w, s, -1)
    assert s["xp"] == xp and q["fed"] == 2
    young.train(w, s, 0)
    s["meters"] += 35
    young.observe(w, s, 2)
    young.advance(w, s)
    assert q["observed"] == [0, 0, 0] and not q["distance"]
    young.train(w, s, 1)
    for k in (0, 1, 2):
        young.observe(w, s, k)
    assert q["extra"] == 1 and s["carry"] == 1
    young.train(w, s, 2)
    s["energy"] = 78
    s["meters"] += book["stages"][0]["stride"] - 1
    young.advance(w, s)
    assert s["energy"] == 78
    s["meters"] += 1
    young.advance(w, s)
    assert s["energy"] == 86 and q["restores"] == 1
    young.train(w, s, -1)
    assert q["stage"] == 2
    engine.travel(w, s, 0)
    assert q["distance"] == book["stages"][0]["stride"]
    with pytest.raises(ValueError):
        young.train(w, s, -1)
    s["found"] = [0, 1, 2]
    q["distance"] = book["stages"][-1]["distance"]
    young.train(w, s, -1)
    with pytest.raises(ValueError):
        young.train(w, s, -1)
    young.observe(w, s, 0)
    young.observe(w, s, 1)
    young.train(w, s, -1)
    assert q["stage"] == 4 and q["fed"] == 23 and s["xp"] >= 4 * book["xp"]
    before = deepcopy(s)
    with pytest.raises(ValueError):
        young.train(w, s, -1)
    assert s == before


def test_authoritative_meals_and_legacy_receipts(client):
    uid, _, auth = user(client, "mentor")

    def request(rev, **body):
        return client.post(PATH, headers=auth, json=dict(revision=rev, **body))

    for op in (
        dict(nurture=True),
        dict(nurture=3),
        dict(nurture=-2),
        dict(nurture=1),
        dict(nurture=-1, trial=1),
        dict(nurture=-1, travel=0),
        dict(nurture=-1),
        dict(pup={"stage": 3}),
    ):
        assert request(0, **op).status_code == 422
    batch = dict(orders=[[36, 0, -100, 1], [8, 0, -100, 5]], travel=0)
    old = request(0, **batch).json()
    assert old["state"]["stock"] >= 2
    saved = deepcopy(old["state"])
    del saved["pup"]
    conn = database.get_conn()
    try:
        conn.execute("UPDATE wild_tracks SET state_json=? WHERE user_id=?", (json.dumps(saved), uid))
        conn.commit()
    finally:
        conn.close()
    assert request(0, **batch).json() == old
    result = request(1, nurture=-1).json()
    assert result["state"]["pup"]["fed"] == 2 and result["revision"] == 2
    assert request(1, nurture=-1).json() == result
    assert request(1, nurture=0).status_code == 409
    assert request(2, nurture=-1).status_code == 422
    changed = request(2, nurture=2).json()
    assert changed["state"]["pup"]["mode"] == 2
    assert client.get(PATH, headers=auth).json()["state"] == changed["state"]
    assert client.get(PATH + "/falcon", headers=auth).json()["state"]["pup"] == young.start()
