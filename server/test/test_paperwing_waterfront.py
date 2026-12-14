"""旧版街区兼容、观景区、苏州河口桥梁与松杆起飞。"""
import math

import pytest

from app.game import paperwing as wing
from app.game.paperwing import city, waterfront
from test_ws_uttt import client, user  # noqa: F401

URL = '/api/paperwing'


def test_bridge_road_ceiling_and_navigable_spans():
    sections = city.BRIDGE['sections']
    assert sections[0][2] == sections[-1][2] == 2.49
    assert len(sections) == 33
    for x, z, y, top in sections[8:25]:
        assert y == pytest.approx(waterfront.DECK)
        assert city.obstacle(x, y, z)
        assert city.obstacle(x, top, z)
        assert city.obstacle(x+waterfront.RAIL, y+4, z)
        assert not city.obstacle(x, y+6, z)
    for x, z, y, _ in (sections[12], sections[20]):
        assert not city.obstacle(x, 4, z)
        assert not city.obstacle(x, y, z, legacy=True)
    x, z, _, _ = sections[16]
    assert city.obstacle(x, 4, z)
    assert not city.obstacle(x, 40, z)
    assert not any(waterfront.on_water(site) for site in city.BUILDINGS)
    assert any(waterfront.on_water(site) for site in city.LEGACY_BUILDINGS)


def test_client_selects_matching_city_and_replay(client):
    auth = user(client, 'paperquay')[2]
    v2 = URL+'?waterfront=2'
    old = client.get(URL, headers=auth).json()['chart']
    new = client.get(v2, headers=auth).json()['chart']
    assert 'bridge' not in old and old['buildings'] == city.LEGACY_BUILDINGS
    assert old['solids'] == city.LEGACY_SOLIDS and new == wing.chart(expanded=False)
    assert new['routes'] == old['routes'] and new['rules'] == old['rules']
    assert client.get(URL+'?waterfront=4', headers=auth).status_code == 422
    command = dict(route='letter', revision=0)
    saved = client.post(v2, headers=auth, json=command).json()
    assert client.post(v2, headers=auth, json=command).json() == saved
    assert client.post(URL, headers=auth, json=command).status_code == 409
    orders = dict(orders=[[30, 0, 0, 0]], revision=1)
    move = client.post(v2, headers=auth, json=orders).json()
    assert move['run']['ticks'] == 30 and move['revision'] == 2
    assert client.post(v2, headers=auth, json=orders).json() == move
    assert client.post(URL, headers=auth, json=dict(orders, revision=2)).json()['run']['ticks'] == 60


def test_sight_centres_are_distinct_and_clear():
    chart = wing.chart()
    sights = chart['sights']
    assert len(set(item['key'] for item in sights)) == len(sights) == 12
    for i, sight in enumerate(sights):
        point = sight['point']
        assert not city.obstacle(*point)
        assert 0 <= sight['spot'] < len(chart['spots'])
        for other in sights[:i]:
            assert math.dist(other['point'], point) > other['radius'] + sight['radius']


@pytest.mark.parametrize(('index', 'goal'), enumerate(['clock','pearl','spiral','window','ferry','bridge']))
def test_glide_from_each_spot_reaches_its_sight_before_any_obstacle(index, goal):
    chart = wing.chart()
    spot = chart['spots'][index]
    target = next(s for s in chart['sights'] if s['key'] == goal)
    p = wing._craft(spot[1:4], spot[4])
    for _ in range(18 * wing.FPS):
        wing._fly(p, 0, 0, 0)
        point = [p[k] for k in 'xyz']
        assert not city.obstacle(*point)
        if math.dist(point, target['point']) <= target['radius']:
            if goal == 'window':
                assert 434 < p['y'] < 440
            return
    pytest.fail(goal + ' is not reachable in the first glide')


V3 = URL + '?waterfront=3'
V2 = URL + '?waterfront=2'


def test_five_stops_private_replay_and_replace(client):
    auth = user(client, 'winghop')[2]
    other = user(client, 'wingspit')[2]
    first = client.get(V3, headers=auth).json()
    assert first['chart'] == wing.chart()
    assert first['parked'] == {}
    saved = {}
    revision = 0

    def post(**args):
        nonlocal revision
        body = dict(revision=revision, **args)
        res = client.post(V3, headers=auth, json=body)
        assert res.status_code == 200
        assert '_path' not in res.text and '_parked' not in res.text
        data = res.json()
        assert client.post(V3, headers=auth, json=body).json() == data
        revision += 1
        assert data['revision'] == revision
        return data

    for i, key in enumerate(wing.ROUTES):
        assert len(post(route=key)['parked']) == i
        saved[key] = post(orders=[[47+i, 0, 0, 0]])['run']
    assert client.get(V3, headers=other).json() == dict(first)
    for v in (URL, V2):
        old = client.get(v, headers=auth).json()
        assert old['run'] is None and 'parked' not in old and 'ghost' not in old
        assert list(old['chart']['routes']) == list(wing.BASIC_ROUTES)
        for cmd in (dict(orders=[[30, 0, 0, 0]]), dict(recover=True)):
            assert client.post(v, headers=auth, json=dict(revision=revision, **cmd)).status_code == 409
        for cmd in (dict(route='halo'), dict(route='neon', resume=True)):
            assert client.post(v, headers=auth, json=dict(revision=revision, **cmd)).status_code == 422
    for key in ('creek', 'creek', 'letter', 'neon', 'halo', 'breeze'):
        data = post(route=key, resume=True)
        assert data['run'] == saved[key]
        assert data['parked'] == {k: dict(leg=f['leg'], ticks=f['ticks'])
                                  for k, f in saved.items() if k != key}
    fresh = post(route='creek')
    assert fresh['run'] == wing.new_run('creek')
    assert post(route='breeze', resume=True)['run'] == saved['breeze']
    assert post(route='creek', resume=True)['run'] == fresh['run']


def test_missing_stop_is_atomic_and_old_app_cannot_erase_new_route(client):
    auth = user(client, 'wingresume')[2]

    def write(revision, base=V3, code=200, **fields):
        r = client.post(base, headers=auth, json=dict(revision=revision, **fields))
        assert r.status_code == code
        return r.json()

    write(0, route='letter')
    base = write(1, orders=[[54, 0, 0, 0]])
    write(2, route='halo', resume=True, code=409)
    write(2, resume=True, recover=True, code=422)
    write(2, route='neon', resume=1, code=422)
    write(2, route='halo', leg=7, code=422)
    check = client.get(V3, headers=auth).json()
    assert all(check[key] == val for key, val in base.items())
    write(2, route='halo')
    night = write(3, orders=[[78, 0, 0, 0]])
    old = write(4, V2, route='letter')
    assert old['run'] == base['run'] and 'parked' not in old
    write(4, code=409, route='breeze')
    restored = write(5, route='halo', resume=True)
    assert restored['run'] == night['run'] and restored['parked'] == night['parked']


@pytest.mark.parametrize('key', ['creek', 'halo'])
def test_new_track_ghost_split_and_v2_does_not_see_score(client, key):
    from test_paperwing import guidance
    auth = user(client, 'jet' + key)[2]
    old = client.post(V3, headers=auth, json=dict(revision=0, route='letter')).json()['run']
    snap = client.post(V3, headers=auth, json=dict(revision=1, route=key)).json()
    local = wing.new_run(key)
    while not local['result'] and local['ticks'] < 4000:
        orders = []
        for _ in range(96):
            orders.append(guidance(local))
            wing.advance(local, orders[-1:])
            if local['result']:
                break
        snap = client.post(V3, headers=auth, json=dict(revision=snap['revision'], orders=orders)).json()
        assert snap['run'] == local and snap['parked'] == {'letter': dict(leg=0, ticks=0)}
    assert local['result']['stars'] == 3
    assert snap['records'][key]['fast']['splits'] == local['splits']
    assert client.get(V2, headers=auth).json()['records'] == {}
    quick = client.post(V3, headers=auth, json=dict(revision=snap['revision'], route='letter',
                                                  resume=True)).json()
    assert quick['run'] == old and not quick['parked']
    replay = client.post(V3, headers=auth, json=dict(revision=quick['revision'], route=key)).json()
    assert len(replay['ghost']) > 30 and replay['run']['ticks'] == 0
