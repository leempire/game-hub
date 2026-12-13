"""用舵令走完所有航线，校验停船、重试、记录和隔离。"""
import math
from copy import deepcopy

import pytest

from app.game import cape
from test_ws_uttt import client, user


def pilot(state):
    """只使用公开视图和玩家舵令，每 0.2 秒修正一次朝向。"""
    route = cape.ROUTES[state['route']]
    target = route['marks'][state['leg']]
    h = state['hull']
    dx, dz = target['x'] - h['x'], target['z'] - h['z']
    angle = math.atan2(dx, -dz)
    error = (angle-h['heading']+math.pi) % math.tau - math.pi
    steer = max(-100, min(100, round((error-h['yaw']*.46)*298)))
    distance = math.hypot(dx, dz)
    cruise = 13.0 if abs(error) < .5 else 4.5
    if target['hold']:
        cruise = min(cruise, math.sqrt(max(0, 6*(distance - 8))))
    brake = int(h['speed'] > cruise+1 or cruise == 0)
    throttle = 85 if h['speed'] < cruise else 0
    return [6, throttle, steer, 0, brake]


def orders_for(key):
    state = cape.new_voyage(key)
    orders = []
    for _ in range(1800):
        command = pilot(state)
        orders.append(command)
        cape.advance(state, [command])
        if state['result']:
            break
    return orders, state


@pytest.mark.parametrize('key', list(cape.ROUTES))
def test_route_reachable_with_manual_inputs(key):
    commands, expected = orders_for(key)
    assert expected['result']['success'] and expected['hits'] == 0
    assert expected['result']['stars'] == 3
    actual = cape.new_voyage(key)
    for i in range(0, len(commands), 20):
        cape.advance(actual, commands[i:i+20])
    assert actual == expected
    final = deepcopy(actual)
    cape.advance(actual, commands)
    cape.recover(actual)
    assert actual == final


def test_momentum_docking_and_thruster():
    chart = cape.chart()
    hull = chart['start']
    step = lambda *axes: cape.move(hull, [0, 0], *axes)
    for _ in range(100):
        step(100, 0, 0, 0)
    speed = hull['speed']
    step(0, 100, 0, 0)
    assert hull['speed'] > speed*.95 and hull['heading'] > 0 and hull['power'] > .9
    for _ in range(90):
        step(0, 0, 0, 1)
    assert hull['speed'] == 0
    x = hull['x']
    for _ in range(50):
        step(0, 0, 100, 0)
    assert hull['x'] > x+1 and hull['drift'] > 1
    for _ in range(60):
        step(-100, 100, 0, 0)
    assert hull['speed'] < 0 and hull['yaw'] < 0


def test_collision_recovery_and_no_drive_by_pickup():
    state = cape.new_voyage('light')
    state['hull'].update(x=10, z=142, heading=math.pi)
    cape.advance(state, [[100, 100, 0, 0, 0]])
    assert state['hits'] == 1 and state['hull']['z'] < 157
    cape.recover(state)
    assert state['resets'] == 1 and state['hits'] == 1 and state['tick'] == 100
    assert state['hull'] == cape.chart()['start']
    state['leg'] = 3
    state['hull'].update(z=-106, speed=15)
    cape.advance(state, [[55, 100, 0, 0, 0]])
    assert state['hold'] == 0 and state['leg'] == 3
    cape.recover(state)
    assert state['hull']['z'] == -45 and state['hull']['speed'] == 0
    state['hull'].update(z=-113)
    cape.advance(state, [[44, 0, 0, 0, 1]])
    assert state['hold'] == 44 and not state['result']
    cape.advance(state, [[1, 0, 0, 0, 1]])
    assert state['result']['success'] and state['result']['score'] == 650


def test_missed_deadline_and_world_edge():
    state = cape.new_voyage('rescue')
    state['tick'] = 210*30 - 2
    state['hull'].update(x=348, speed=10, heading=math.pi/2)
    cape.advance(state, [[20, 100, 0, 0, 0]])
    assert state['tick'] == 210*30 and state['hull']['x'] < 346
    assert not state['result']['success'] and not state['result']['score']


# 隔离的测试服务器账户由项目通用房间测试夹具创建。

PATH = '/api/cape'


def test_authenticated_orders_only(client):
    assert client.get(PATH).status_code in (401, 403)
    auth = user(client, 'sailor')[2]
    initial = client.get(PATH, headers=auth).json()
    assert initial['revision'] == 0 and initial['chart'] == cape.chart()
    for invalid in [
        {}, dict(route='missing'), dict(recover=True, route='rescue'), dict(orders=[]),
        dict(orders=[[300, 0, 0, 0, 0], [1, 0, 0, 0, 0]]),
        dict(orders=[[1, 0, 0, 0, 0]] * 301), dict(orders=[[3, 0, -101, 100, 0]]),
        dict(orders=[[0, 0, 0, 0, 0]]), dict(orders=[[5, 20, 0, 0, 2]]),
        dict(orders=[[1, 2, 2, False, 0]]), dict(orders=[[1, 0, 10.1, 0, 0]]),
        dict(orders=[[1, 0, 0, 0, 0]], score=1000), dict(recover=1), dict(route='light', x=3),
    ]:
        assert client.post(PATH, json=dict(revision=0, **invalid), headers=auth).status_code == 422
    assert client.post(PATH, json=dict(revision=0, recover=True), headers=auth).status_code == 409
    assert client.get(PATH, headers=auth).json() == initial


def test_record_resume_stale_device_and_retry(client):
    auth = user(client, 'captain')[2]
    other = user(client, 'tourist')[2]

    def send(revision, **fields):
        return client.post(PATH, json=dict(revision=revision, **fields), headers=auth)

    data = send(0, route='light').json()
    assert send(0, route='light').json() == data
    assert send(0, route='sunset').status_code == 409
    commands, expected = orders_for('light')
    for i in range(0, len(commands), 20):
        chunk = commands[i:i+20]
        rev = data['revision']
        data = send(rev, orders=chunk).json()
        assert data == send(rev, orders=chunk).json()
        assert send(rev, recover=True).status_code == 409
        loaded = client.get(PATH, headers=auth).json()
        assert data['voyage'] == loaded['voyage']
    assert data['voyage'] == expected
    assert data['records']['light'] == dict(count=1, score=1000, ticks=expected['tick'], stars=3)
    rev = data['revision']
    assert send(rev, orders=commands[:1]).status_code == 409
    assert send(rev, recover=True).status_code == 409
    assert send(rev, route='rescue').json()['records'] == data['records']
    assert send(rev+1, recover=True).json()['voyage']['resets'] == 1
    blank = client.get(PATH, headers=other).json()
    assert not blank['voyage'] and not blank['records'] and blank['revision'] == 0


@pytest.mark.parametrize("same", [True, False])
def test_parallel_commands_do_not_duplicate_or_overwrite_progress(client, monkeypatch, same):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    from fastapi import HTTPException
    from app.routers import cape as api

    uid, _, auth = user(client, 'helmsman')
    assert client.post(PATH, json=dict(revision=0, route='light'), headers=auth).json()['revision'] == 1
    both_ready = Barrier(2, timeout=8)
    load = api._load

    def read_then_wait(conn, user_id):
        data = load(conn, user_id)
        if data[0]['revision'] == 1:
            both_ready.wait()
        return data

    def send(power):
        action = api.Command(revision=1, orders=[[30, power, 0, 0, 0]])
        try:
            return api.command(action, uid)
        except HTTPException as exc:
            assert exc.status_code == 409
            return None

    # 两个并发请求都读到相同版本。排在后面的写入必须重新检查版本与回执。
    with monkeypatch.context() as patch, ThreadPoolExecutor(max_workers=2) as pool:
        patch.setattr(api, "_load", read_then_wait)
        a, b = pool.map(send, [100, 100 if same else -100])
    saved = client.get(PATH, headers=auth).json()
    saved.pop('chart')
    assert saved['revision'] == 2 and saved['voyage']['tick'] == 30
    if same:
        assert saved == a == b
    else:
        assert (a is None) != (b is None)
        assert saved == (a or b)
