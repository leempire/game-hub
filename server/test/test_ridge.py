"""雾岭行记的行走、观察、手记、私有存档与回执。"""
from copy import deepcopy
import math

import pytest

from app.game import ridge
from app.game.ridge_world import HERDS, PLACES, RULES, SPECIES
from app.routers.ridge import world
from test_ws_uttt import client, user

PATH = '/api/ridge'
LENS = dict(yaw=0, pitch=-.205, zoom=2, aspect=1.8)


def test_hike_swim_and_landing():
    w = world()
    p = ridge.start(w)
    ridge.advance(w, p, [[1, 0, 0, 1]])
    assert p['vy'] > 0 and p['y'] > w.ground(p['x'], p['z'])
    ridge.advance(w, p, [[60, 0, 0, 1]])
    assert p['vy'] == 0 and p['y'] == w.ground(p['x'], p['z'])
    ridge.advance(w, p, [[300, 0, -100, 2]])
    assert p['y'] == -RULES['depth']
    z = p['z']
    ridge.advance(w, p, [[30, 0, -100, 3]])
    assert p['vy'] == 0 and abs(z-p['z'] - RULES['swim']) < 1e-7
    ridge.advance(w, p, [[300, 0, 100, 2], [90, 0, 100, 2]])
    assert p['y'] > 0 and p['meters'] > 100
    assert w.ground(125, 42) > 0 > w.terrain(125, 42)


def test_all_sites_have_clear_arrival_and_new_visits_allow_travel():
    w = world()
    p = ridge.start(w)
    with pytest.raises(ValueError):
        ridge.travel(w, p, 2)
    for i, site in enumerate(PLACES):
        x, z = site['x'], site['z']
        p.update(x=x, y=w.ground(x, z), z=z)
        assert not w.blocked(x, p['y'], z, RULES['radius'])
        ridge.advance(w, p, [[10, 100, 0, 2]])
        assert i in p['found'] and p['x'] > x
        ridge.travel(w, p, i)
        assert p['x'] == x and p['z'] == z
    assert len(set(p['found'])) == len(PLACES)


@pytest.mark.parametrize('kind', range(len(SPECIES)))
def test_sightline_from_habitat(kind):
    w = world()
    p = ridge.start(w)
    p['found'] = list(range(len(PLACES)))
    ridge.travel(w, p, SPECIES[kind]['site'])
    for tick in range(0, 1200, 60):
        p['tick'] = tick
        for herd in HERDS:
            if herd[0] != kind:
                continue
            x, y, z = w.animal(herd, tick)
            yaw = math.atan2(x-p['x'], p['z']-z)
            pitch = math.atan2(y-p['y']-RULES['eyes'], math.hypot(x-p['x'], z-p['z']))
            for zoom in RULES['lens']:
                if abs(pitch) > 1.49:
                    continue
                shot = ridge.expose(w, p, dict(yaw=yaw, pitch=pitch, zoom=zoom, aspect=1.8))
                if shot['kind'] == kind and shot['score'] > 70:
                    assert p['best'][str(kind)]['score'] >= shot['score']
                    return
    pytest.fail('在推荐机位看不到 ' + SPECIES[kind]['name'])


def test_camera_requires_unobstructed_shot_and_preserves_bests():
    w = world()
    p = ridge.start(w)
    best = ridge.expose(w, p, LENS)
    assert best['kind'] == 0
    lens = dict(LENS, pitch=1.3)
    for _ in range(23):
        ridge.expose(w, p, lens)
    assert p['shots'] == 24 and len(p['album']) == RULES['album']
    assert p['best'] == {'0': best} and all(a['kind'] is None for a in p['album'])
    # 木屋隔在相机与林前马鹿之间。即便正对动物也不能观测。
    p.update(x=17, z=203, y=w.ground(17, 203))
    x, y, z = w.animal(HERDS[0], 0)
    yaw = math.atan2(x-17, 203-z)
    pitch = math.atan2(y-p['y']-RULES['eyes'], math.hypot(x-17, z-203))
    assert ridge.target(w, p, yaw, pitch, 4, 1.8) == (None, 0)


def test_server_rejects_invalid_state_and_shared_progress(client):
    assert client.get(PATH).status_code in (401, 403)
    auth = user(client, 'hilltop')[2]
    other = user(client, 'lakeside')[2]
    initial = client.get(PATH, headers=auth).json()
    assert initial['revision'] == 0
    for bad in [{}, dict(orders=[[301, 1, 1, 0]]), dict(orders=[[151, 0, 0, 1]]*2),
                dict(orders=[[3, 120, 3, 1]]), dict(orders=[[1, 0, True, 1]]),
                dict(orders=[[0, 0, 0, 0]]), dict(orders=[[1, 0, 0, 4]]),
                dict(travel=True), dict(travel=-1), dict(travel=0, lens=LENS),
                dict(lens=dict(LENS, x=42)), dict(lens=dict(LENS, zoom=100)),
                dict(lens=dict(LENS, pitch=3)), dict(lens=LENS, best={'1': 95})]:
        assert client.post(PATH, headers=auth, json=dict(revision=0, **bad)).status_code == 422
    assert client.post(PATH, headers=auth, json=dict(revision=0, travel=7)).status_code == 409
    request = dict(revision=0, lens=LENS, orders=[[10, 0, -10, 0]])
    saved = client.post(PATH, headers=auth, json=request).json()
    assert saved['trip']['album'][0]['kind'] == 0 and saved['revision'] == 1
    assert client.post(PATH, headers=auth, json=request).json() == saved
    assert client.post(PATH, headers=auth, json=dict(revision=0, travel=0)).status_code == 409
    assert client.get(PATH, headers=auth).json()['trip'] == saved['trip']
    assert client.get(PATH, headers=other).json() == initial


@pytest.mark.parametrize('same', [True, False])
@pytest.mark.parametrize('destination', ['songhu', 'yamdrok'])
def test_parallel_writes(client, monkeypatch, same, destination):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    from fastapi import HTTPException
    from app.routers import ridge as api
    uid, _, auth = user(client, 'traveler')
    both = Barrier(2, timeout=10)
    load = api._load

    def read(conn, key, area):
        result = load(conn, key, area)
        if not result[0]['revision']:
            both.wait()
        return result

    def submit(ax):
        try:
            return api.command(api.Command(revision=0, orders=[[10, ax, 0, 0]], lens=deepcopy(LENS)), uid, destination)
        except HTTPException as e:
            assert e.status_code == 409
            return None

    with monkeypatch.context() as patch, ThreadPoolExecutor(2) as pool:
        patch.setattr(api, '_load', read)
        a, b = pool.map(submit, [100, 100 if same else -100])
    data = client.get(PATH, headers=auth, params=dict(area=destination)).json()
    data.pop('world')
    assert data['trip']['shots'] == 1 and data['revision'] == 1
    assert (a == b == data) if same else ((a is None) != (b is None) and data == (a or b))


def test_land_on_boulder_without_getting_trapped():
    w = world()
    p = ridge.start(w)
    p.update(x=3.7, z=191, y=w.ground(3.7, 191))
    ridge.advance(w, p, [[11, 100, 0, 1], [50, 0, 0, 0]])
    assert p['y'] > w.ground(p['x'], p['z']) + .5
    ridge.advance(w, p, [[40, 100, 0, 0]])
    assert p['x'] > 8 and p['vy'] == 0
