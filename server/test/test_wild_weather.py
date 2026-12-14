"""天气的里程按实际投影计数，任务奖励只有服务器能发。"""

from copy import deepcopy
import json

import pytest

from app import database
from app.routers.wild import ENGINES
from app.game import wild_weather as weather
from test_ws_uttt import client as client, user
from test_wild import PATH


@pytest.mark.parametrize("animal", ENGINES)
def test_weather_direction_variety_deadline_and_bonus(animal):
    engine, region = ENGINES[animal]
    w = region()
    s = engine.start(w)
    q = s["weather"]
    b = w.data["cycle"]["weather"]
    s["energy"] = 11
    s["yaw"] = 0
    weather.begin(s, 0)
    with pytest.raises(ValueError):
        weather.begin(s, 1)
    for dx, dz in [(8, 0), (0, 9), (-5, 1)]:
        s["tick"] += 1
        s["x"] += dx
        s["z"] += dz
        weather.advance(w, s)
    assert not q["run"]["progress"] and s["energy"] == 11
    for _ in range(6):
        s["tick"] += 1
        s["z"] -= b["step"]
        weather.advance(w, s)
    assert q["best"] == [9, 0, 0] and q["last"]["first"]
    assert s["energy"] == 11 + 6 * b["energy"]
    assert q["last"]["fast"]
    weather.begin(s, 2)
    s["tick"] += b["fronts"][2]["limit"]
    for k in [2, 0, 0, 2]:
        weather.credit(w, s, k)
    assert q["run"]["progress"] == 2
    assert not weather.advance(w, s)
    assert not q["last"]["win"] and q["run"] is None
    assert not q["last"]["fast"]
    for i in [1, 2, 2, 1, 1, 2]:
        first = not q["best"][i]
        sprint = b["fronts"][i]["sprint"]
        fast = q["best"][i] > sprint
        weather.begin(s, i)
        s["tick"] += b["fronts"][i]["limit"] if first else sprint if fast else 100
        xp, food, carry = s["xp"], s["stock"], s["carry"]
        catches = [1] * 4 if i == 1 else [1, 0, 1, 2]
        for k in catches:
            weather.credit(w, s, k)
        assert weather.advance(w, s) == (first or fast)
        assert q["last"]["fast"] == fast
        assert q["last"]["record"] and q["last"]["win"]
        assert s["stock"] == food + b["stock"] * first
        assert s["xp"] == xp + (b["xp"] if first else len(catches) * b["bonus"] + fast * b["speed_xp"])
        assert s["carry"] == carry + len(catches) * b["supply"]
    assert q["best"] == [9, 100, 100]
    before = deepcopy(s)
    weather.credit(w, s, 0)
    assert s["xp"] == before["xp"] + b["bonus"] and s["carry"] == before["carry"]
    weather.begin(s, 0)
    weather.begin(s, -1)
    assert q == before["weather"]


def test_forecast_single_command_replay_save_and_travel(client):
    uid, _, auth = user(client, "snowstorm")

    def send(revision, **kw):
        return client.post(PATH, headers=auth, json=dict(revision=revision, **kw))

    for bad in (
        {"forecast": True},
        {"forecast": 3},
        {"forecast": -2},
        {"forecast": 1, "travel": 0},
        {"forecast": 2, "trial": 1},
        {"forecast": 0, "learn": 0},
        {"forecast": 1, "nurture": 0},
        {"weather": {"best": [1, 1, 1]}},
    ):
        assert send(0, **bad).status_code == 422
    old = send(0, orders=[[3, 0, 0, 0]]).json()
    prev = deepcopy(old["state"])
    prev.pop("weather")
    conn = database.get_conn()
    try:
        conn.execute("UPDATE wild_tracks SET state_json=? WHERE user_id=?", (json.dumps(prev), uid))
        conn.commit()
    finally:
        conn.close()
    assert send(0, orders=[[3, 0, 0, 0]]).json() == old
    first = send(1, forecast=1).json()
    assert first["state"]["weather"]["run"]["since"] == 3
    assert send(1, forecast=1).json() == first
    assert send(1, forecast=0).status_code == 409
    assert send(2, forecast=1).status_code == 422
    saved = send(2, orders=[[36, 0, -100, 1], [15, 0, -100, 5]]).json()
    assert saved["state"]["weather"]["run"]["progress"] == 1
    assert client.get(PATH, headers=auth).json()["state"] == saved["state"]
    assert client.get(PATH + "/orca", headers=auth).json()["state"]["weather"] == weather.start()
    assert send(3, travel=0).json()["state"]["weather"] == weather.start()
    assert send(4, forecast=0).json()["state"]["weather"]["run"]
    assert send(5, forecast=-1).json()["state"]["weather"] == weather.start()
    assert send(6, trial=0).json()["state"]["trail"]["run"]
    assert send(7, forecast=2).status_code == 422
