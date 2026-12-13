"""同一份输入驱动追猎、进度、账号隔离和并发保护。"""
from copy import deepcopy
import math

import pytest

from app.game import wild
from app.game.wild_world import DENS, PREY, HUNT, RULES, SPAWNS
from app.routers.wild import region
from test_ws_uttt import client, user

PATH = '/api/wild'


def hunt(s, index, mode=1):
    w = region()
    for i in range(240):
        animal = s['beasts'][index]
        dx, dz = animal['x']-s['x'], animal['z']-s['z']
        dist = max(.001, math.hypot(dx, dz))
        leap = dist < (7.55 if mode == 1 else 5.75) and not s['leap'] and s['ready'] <= s['tick']+1
        wild.advance(w, s, [[1, round(dx/dist*100), round(dz/dist*100), mode | (4 if leap else 0)]])
        if animal['down']:
            return i
    pytest.fail('未能按预期捕获猎物')


def test_fixed_first_meal_and_rest():
    w = region()
    s = wild.start(w)
    with pytest.raises(ValueError):
        wild.learn(s, 0)
    before = deepcopy(s)
    assert hunt(s, 0) < 65
    assert s['kills'] == [1, 0, 0] and s['chapter'] == 1
    assert s['carry'] == 2 and s['hidden'] == 1 and s['leaps'] == 1
    assert s['food'] == 100 and s['stock'] == 0 and wild.rank(s) == 2
    wild.learn(s, 1)
    assert s['talents'] == [0, 1, 0, 0] and wild.factor(s, 1) < 1
    with pytest.raises(ValueError):
        wild.learn(s, 0)
    wild.travel(w, s, 0)
    assert s['stock'] == 2 and s['carry'] == 0 and s['chapter'] == 2 and s['energy'] == 100
    wild.travel(w, s, 0)
    assert s['stock'] == 2
    wild.advance(w, s, [[PREY[0]['delay']-1, 0, 0, 0]])
    assert s['beasts'][0]['down']
    wild.advance(w, s, [[1, 0, 0, 0]])
    assert not s['beasts'][0]['down']
    assert before == wild.start(w)


@pytest.mark.parametrize('site,index,mode,hits', [(1, 5, 2, 2), (1, 5, 1, 1), (3, 14, 1, 1), (5, 23, 1, 1)])
def test_ambush_or_chase(site, index, mode, hits):
    w = region()
    s = wild.start(w)
    s['found'].append(site)
    wild.travel(w, s, site)
    hunt(s, index, mode)
    assert s['leaps'] == hits and s['hidden'] == int(hits == 1)
    kind = SPAWNS[index][0]
    assert s['kills'][kind] == 1 and s['carry'] == PREY[kind]['rations']


def test_world_is_walkable_spawns_and_story_can_finish():
    w = region()
    s = wild.start(w)
    assert len(s['beasts']) == len(SPAWNS)
    for kind, x, z in SPAWNS:
        assert w.ground(x, z) > 0
        assert not w.blocked(x, w.ground(x, z), z, PREY[kind]['size'])
    with pytest.raises(ValueError):
        wild.travel(w, s, 1)
    for i, d in enumerate(DENS):
        x, z = d['x'], d['z']
        assert w.ground(x, z) > 0 and not w.blocked(x, w.ground(x, z), z, .75)
        s.update(x=x, y=w.ground(x, z), z=z)
        wild.advance(w, s, [[1, 0, 100, 0]])
        assert i in s['found']
        wild.travel(w, s, i)
    assert s['found'] == list(range(len(DENS)))
    s.update(kills=[1, 1, 1], carry=20)
    wild.travel(w, s, 2)
    assert s['chapter'] == len(HUNT['story'])
    xp = s['xp']
    wild.travel(w, s, 1)
    assert s['xp'] == xp


def test_stealth_wind_tiredness_and_input_edges():
    w = region()
    s = wild.start(w)
    wild.advance(w, s, [[22, 0, -100, 1]])
    assert s['stealth'] and s['energy'] == 100 and s['beasts'][0]['flight'] == 0
    wild.advance(w, s, [[120, 0, 0, 4]])
    assert s['leaps'] == 1 and not s['leap']
    s['energy'] = 1
    wild.advance(w, s, [[1, 0, -100, 6]])
    assert s['leaps'] == 1 and not s['sprint']
    s.update(energy=100, food=100, x=83, y=w.ground(83, -48), z=-48)
    wild.advance(w, s, [[2, 100, 0, 6]])
    assert s['speed'] == RULES['swim'] and s['leaps'] == 1
    a, b = wild.start(w), wild.start(w)
    # 同样的距离，顺风和逆风两侧的警觉不同。
    for j, p in enumerate([a, b]):
        angle = wild.wind(1) + j*math.pi
        p['beasts'][0].update(x=p['x'] + math.sin(angle)*10, z=p['z'] - math.cos(angle)*10)
        wild.advance(w, p, [[1, 0, 0, 0]])
    assert a['beasts'][0]['flight'] > 0 == b['beasts'][0]['flight']


def test_equivalent_batches_and_world_boundaries():
    w = region()
    p = wild.start(w)
    q = deepcopy(p)
    for ax, az in [(0,-75), (56,41), (-69,-58), (0,0), (0,100)]:
        wild.advance(w, p, [[37, ax, az, 6]])
        wild.advance(w, q, [[1, ax, az, 6], [36, ax, az, 2]])
    assert p == q
    for x, z in [(504,504), (-504,-504)]:
        p.update(x=x, z=z, y=w.ground(x, z))
        wild.advance(w, p, [[30, int(x/6), int(z/6), 6]])
        assert p['x'] == x and p['z'] == z


def test_route_private_retry_conflict_and_invalid_actions(client):
    _, _, auth = user(client, 'paws')
    _, _, other = user(client, 'otherpaws')
    assert client.get(PATH).status_code in (401, 403)
    initial = client.get(PATH, headers=auth).json()
    assert initial['world']['hunt']['quest'] == HUNT['quest'] and initial['revision'] == 0
    for bad in [{}, dict(travel=1), dict(learn=0), dict(xp=999, travel=0), dict(orders=[[201, 0, 0, 0]]),
                dict(orders=[[100, 0, 0, 0], [101, 0, 0, 0]]), dict(orders=[[1, 0, 101, 1]]),
                dict(orders=[[1, 1, 1, 16]]), dict(orders=[[True, 0, 0, 0]]), dict(learn=0, travel=0),
                dict(learn=-1), dict(travel=True), dict(orders=[[15, 0, 100, 0]], learn=0)]:
        assert client.post(PATH, headers=auth, json=dict(revision=0, **bad)).status_code == 422
    body = dict(revision=0, orders=[[36, 0, -100, 1], [8, 0, -100, 5]])
    result = client.post(PATH, headers=auth, json=body).json()
    assert result['state']['kills'] == [1,0,0] and result['revision'] == 1
    assert 'world' not in result
    assert client.post(PATH, headers=auth, json=body).json() == result
    assert client.post(PATH, headers=auth, json=dict(revision=0, travel=0)).status_code == 409
    assert client.post(PATH, headers=auth, json=dict(revision=1, learn=3)).json()['state']['talents'][3] == 1
    assert client.get(PATH, headers=other).json() == initial
    assert client.get(PATH, headers=auth).json()['state']['kills'] == [1,0,0]
