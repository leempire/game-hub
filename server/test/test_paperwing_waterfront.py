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
    assert old['solids'] == city.LEGACY_SOLIDS and new == wing.chart()
    assert new['routes'] == old['routes'] and new['rules'] == old['rules']
    assert client.get(URL+'?waterfront=3', headers=auth).status_code == 422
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
