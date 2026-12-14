"""穿环、飞行守恒方向、空间判定与续飞存档。"""
from copy import deepcopy
import math

import pytest

from app.game import paperwing as wing
from app.game.paperwing import city
from test_ws_uttt import client, user  # noqa: F401

URL = '/api/paperwing'


def guidance(run):
    """只读当前飞机与下一环，量化成玩家可用的方向和借风。"""
    p = run['plane']
    mark = wing.ROUTES[run['route']]['rings'][run['leg']]
    dx, dy, dz = mark[0]-p['x'], mark[1]-p['y'], mark[2]-p['z']

    def axis(x):
        return max(-100, min(100, round(100*x)))

    angle = math.remainder(math.atan2(dx, -dz) - p['heading'], math.tau)
    turn = axis((angle - p['bank']*.16)*3)
    slope = dy/max(20, math.hypot(dx, dz)) - p['draft']/p['speed'] + .03
    boost = slope > .52 and p['wind'] > 9 and dy > 22
    pitch = axis((slope - (.24 if boost else 0))/(.52 if slope > 0 else .77))
    return 3, turn, pitch, int(boost)


@pytest.mark.parametrize("key", wing.ROUTES)
def test_city_and_rings_are_clear_and_flyable(key):
    route = wing.ROUTES[key]
    start = route['start']
    for ring in route['rings']:
        for i in range(201):
            assert not city.obstacle(*(a + (b-a)*i/200 for a, b in zip(start[:3], ring[:3])))
        start = ring
    run = wing.new_run(key)
    orders = []
    while not run['result'] and run['ticks'] < 4000:
        orders.append(guidance(run))
        wing.advance(run, orders[-1:])
    assert run['hits'] == run['resets'] == 0
    assert run['leg'] == run['centers'] == len(route['rings'])
    assert run['result']['score'] == 1000
    replay = wing.new_run(key)
    for i in range(0, len(orders), 98):
        wing.advance(replay, orders[i:i+98])
    assert replay == run
    wing.advance(replay, [(50, 100, 0, 1)])
    assert replay == run


def test_opening_and_pearls_are_solid_only_on_material():
    assert not city.obstacle(1110, 437, 192)
    assert city.obstacle(1110, 437, 235)
    assert city.obstacle(1110, 483, 191)
    assert city.obstacle(1110, 394, 191)
    assert city.obstacle(462, 265, -299)
    assert not city.obstacle(462, 245, -299)
    for _, x, y, z, _ in wing.TAKEOFFS:
        assert not city.obstacle(x, y, z)


def test_flight_and_draft():
    old = wing.new_run('letter')
    states = [deepcopy(old) for _ in range(5)]
    for run, move in zip(states, [(0, 0, 0), (0, 74, 0), (0, -58, 0), (0, 0, 1), (96, 0, 0)]):
        wing.advance(run, [(30, *move)])
    level, climb, dive, powered, turn = [r['plane'] for r in states]
    assert climb['y'] > old['plane']['y'] > level['y'] > dive['y']
    assert dive['speed'] > level['speed'] > climb['speed']
    assert powered['speed'] > level['speed'] and powered['wind'] < level['wind']
    assert turn['bank'] > .9 and turn['z'] > level['z']
    wing.advance(states[3], [(10, 0, 0, 0)])
    assert powered['wind'] > 76
    p = old['plane']
    p.update(x=756, z=228, y=151)
    wing.advance(old, [(15, 0, 0, 0)])
    assert p['draft'] > 15 and p['y'] > 154


def test_checkpoint_and_scoring():
    run = wing.new_run('letter')
    wing.advance(run, [(300, 0, 0, 0), (80, 0, 0, 0)])
    assert run['leg'] == 1
    wing.recover(run)
    assert run['resets'] == 1 and run['leg'] == 1 and run['plane']['x'] == -331
    run['plane'].update(y=1, pitch=-.4)
    wing.advance(run, [(1, 0, -99, 0)])
    assert run['hits'] == 1 and run['plane']['x'] == -331
    run['plane']['z'] = 3000
    wing.advance(run, [(1, 0, 0, 0)])
    assert run['hits'] == 2
    assert wing._finish(run, wing.ROUTES['letter'])['score'] == 600
    run['ticks'] = 30*500
    assert wing._finish(run, wing.ROUTES['letter']) == dict(score=100, stars=1, ticks=15000, centers=1)


def test_server_replay_records_isolation_and_retries(client):
    a, b = [user(client, name)[2] for name in ('paperone', 'papertwo')]
    assert client.get(URL).status_code == 401
    new = client.get(URL, headers=a).json()
    assert new['run'] is None and new['chart']['routes'] == wing.BASIC_ROUTES
    action = dict(route='neon', revision=0)
    rsp = client.post(URL, json=action, headers=a).json()
    assert rsp['revision'] == 1 and rsp['run'] == wing.new_run('neon')
    assert client.post(URL, json=action, headers=a).json() == rsp
    assert client.get(URL, headers=b).json() == new
    for bad in (dict(route='free'), dict(route='letter', recover=True), dict(plane={}),
                dict(orders=[[301, 0, 0, 1]]), dict(orders=[[150, 0, 0, 1], [151, 0, 0, 1]]),
                dict(orders=[[30, -101, 0, 0]]), dict(orders=[[25, 0., 0, 0]]), dict(orders=[[25, 0, 0, 2]]),
                dict(orders=[[25, True, 0, 0]]), dict(result={'stars': 3})):
        assert client.post(URL, json=dict(revision=1, **bad), headers=a).status_code == 422
    assert client.post(URL, json=dict(revision=0, route='breeze'), headers=a).status_code == 409
    local = deepcopy(rsp['run'])
    while local['ticks'] < 4000 and not local['result']:
        orders = []
        for _ in range(90):
            orders.append(guidance(local))
            wing.advance(local, orders[-1:])
            if local['result']:
                break
        packet = dict(revision=rsp['revision'], orders=orders)
        rsp = client.post(URL, json=packet, headers=a).json()
        assert rsp['run'] == local
        assert 'ghost' not in rsp and '_path' not in str(rsp)
        assert client.post(URL, json=packet, headers=a).json() == rsp
    saved = client.get(URL, headers=a).json()
    assert saved['run']['result']['stars'] == 3
    assert saved['records']['neon']['count'] == 1
    assert client.post(URL, json=dict(revision=rsp['revision'], recover=True), headers=a).status_code == 409
    assert client.get(URL, headers=b).json() == new
    best = saved['records']['neon']['fast']
    assert best['ticks'] == best['splits'][-1] == local['ticks']
    assert len(best['splits']) == 14 and best['splits'] == sorted(best['splits'])
    restart = dict(revision=rsp['revision'], route='neon')
    active = client.post(URL, json=restart, headers=a).json()
    assert client.post(URL, json=restart, headers=a).json() == active
    assert active['ghost'][0][0] == 0 and active['ghost'][-1][0] == local['ticks']
    assert client.get(URL, headers=a).json()['ghost'] == active['ghost']
    assert client.get(URL, headers=b).json() == new
    switch = dict(revision=active['revision'], route='letter')
    assert client.post(URL, json=switch, headers=a).json()['ghost'] is None


def test_heading_wind_floor_and_ceiling():
    run = wing.new_run('letter')
    p = run['plane']
    p.update(x=28, y=city.CEILING, z=108, wind=.2)
    start = p.copy()
    wing.advance(run, [(1, 0, 100, 1)])
    assert not p['lifting'] and p['y'] == city.CEILING
    assert run['distance'] == pytest.approx(math.hypot(p['x']-start['x'], p['z']-start['z']))
    wing.advance(run, [(30, 0, 100, 0)])
    assert p['wind'] == pytest.approx(7.2)
    p.update(y=12, pitch=-.05)
    wing.advance(run, [(60, 0, 0, 0)])
    assert 10 < p['y'] < 16 and run['hits'] == 0


def test_bridge_and_pass_direction():
    assert city.obstacle(671, 12, -329)
    assert city.obstacle(671, 6, -329)
    assert not city.obstacle(600, 12, -329)
    assert not city.obstacle(671, 16, -329)
    for angle, expected in ((-math.pi/2, 1), (math.pi/2, 1)):
        run = wing.new_run('letter')
        run['plane'].update(x=-331-math.sin(angle)*1.45, y=117, heading=angle)
        wing.advance(run, [(4, 0, 0, 0)])
        assert run['leg'] == run['centers'] == expected


def test_records_are_per_route_and_prefer_fastest_tie():
    records = {}
    for seconds, points in ((94, 980), (87, 980), (85, 860), (112, 980)):
        wing.record(records, dict(route='neon', result=dict(ticks=seconds*30, score=points)))
    wing.record(records, dict(route='letter', result=dict(ticks=1500, score=1000)))
    assert records['neon'] == dict(count=4, ticks=2610, score=980)
    assert records['letter']['count'] == 1

def test_ghost_preserves_breaks_bounds_and_existing_saves():
    flight = wing.new_run('letter')
    wing.trail.begin(flight, wing.FPS)
    wing.advance(flight, [(13, 0, 0, 0)])
    wing.recover(flight)
    wing.recover(flight)
    assert flight['_path']['points'][-1][-1] == 2
    assert [point[0] for point in flight['_path']['points']] == [0, 6, 12, 13]
    for _ in range(30):
        wing.advance(flight, [(300, -85, 20, 0)])
    assert 0 < len(flight['_path']['points']) <= wing.trail.LIMIT
    assert flight['_path']['points'][0][0] == 0
    assert flight['_path']['stride'] > 6

    old = wing.new_run('letter')
    old.pop('splits')
    wing.advance(old, [(300, 0, 0, 0), (60, 0, 0, 0)])
    assert old['leg'] == 1 and '_path' not in old and 'splits' not in old


def test_ghost_compares_elapsed_time_independently_of_high_score():
    records = {}
    for ticks, score in [(2100, 930), (1999, 880), (2055, 1000)]:
        run = wing.new_run('letter')
        wing.trail.begin(run, wing.FPS)
        run.update(ticks=ticks, splits=[ticks], result=dict(ticks=ticks, score=score))
        wing.record(records, run)
        assert '_path' not in run
    assert records['letter']['fast'] == dict(ticks=1999, splits=[1999])
    assert records['letter']['_path'][-1][0] == 1999
    assert (records['letter']['ticks'], records['letter']['score']) == (2055, 1000)
