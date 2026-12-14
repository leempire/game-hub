"""雾岭行记全目的地的地面、相机、资源协议与分区回执。"""
import base64
import gzip
import hashlib
import json
import math
from pathlib import Path

import pytest

from app.game import ridge
from app.game.ridge_scenery import AREAS
from app.game.ridge_world import RULES, World
from app.routers.ridge import landscape, world
from test_ws_uttt import client, user


@pytest.mark.parametrize('area', AREAS)
def test_terrain_package_matches_live_world_and_falls_back_on_version_skew(area):
    w = world(area)
    root = Path(ridge.__file__).parent
    raw = (root / 'ridge_maps' / (area+'.land')).read_bytes()
    ver = hashlib.sha256(raw).hexdigest() + '.land'
    packed = json.loads(gzip.decompress(raw))
    assert set(packed) == {'land', 'objects'} and len(gzip.decompress(raw)) < 2**21
    assert ver == w.data['relief'] and w.data['area'] == area
    assert landscape(area, 'previous.land') == w.data
    lean = landscape(area, ver)
    assert 'land' not in lean and 'objects' not in lean and 'areas' not in lean
    assert {**lean, **packed} == w.data
    if area == 'songhu':
        initial = World((root / 'ridge_land.bin').read_bytes())
        assert all(w.data[k] == v for k,v in initial.data.items())


@pytest.mark.parametrize('area', AREAS)
def test_all_stops_walkable_and_travelable(area):
    w = world(area)
    p = ridge.start(w)
    assert p['found'] == [0]
    assert len(w.data['places']) == 8
    for i, point in enumerate(w.data['places']):
        x, z = point['x'], point['z']
        y = w.ground(x,z)
        assert max(abs(x),abs(z)) < w.limit and y >= 0
        assert not w.blocked(x,y,z,RULES['radius'])
        p.update(x=x,y=y,z=z,vy=0)
        ridge.advance(w,p,[[3,100,0,2]])
        assert i in p['found'] and p['x']>x
        ridge.travel(w,p,i)
        assert (p['x'],p['y'],p['z'],p['yaw']) == (x,y,z,point['yaw'])
    assert len(p['found']) == 8
    if w.data['raft']:
        x,z,_ = w.data['raft']
        assert all(w.terrain(x+i,z+j)<0 for i in (-2,2) for j in (-4,4))


@pytest.mark.parametrize('area', list(AREAS)[1:])
def test_habitat_all_axes_and_clearance(area):
    w = world(area)
    p = ridge.start(w)
    for kind,info in enumerate(w.data['species']):
        p['found'] = [info['site']]
        ridge.travel(w,p,info['site'])
        herd = next(h for h in w.data['herds'] if h[0] == kind)
        for tick in range(0,1200,60):
            p['tick'] = tick
            x,y,z = w.animal(herd,tick)
            assert y > max(0,w.terrain(x,z))
            assert not w.blocked(x,y,z,.1)
            yaw = math.atan2(x-p['x'], p['z']-z)
            pitch = math.atan2(y-p['y']-RULES['eyes'], math.hypot(x-p['x'], z-p['z']))
            assert abs(pitch) < 1.49
            shots = [ridge.target(w,p,yaw,pitch,zoom,1.8) for zoom in RULES['lens']]
            assert any(k == kind and score >= 70 for k,score in shots), (info['name'],tick)
        assert info['model'] in range(5)


@pytest.mark.parametrize('area,x,z', [
    ('kanas',17,12), ('kanas',71,52), ('yamdrok',-90,86), ('guilin',-36,316),
    ('dunhuang',0,22), ('wuling',-44,64),
])
def test_lens_at_first_stop_has_clear_line_to_landmark(area,x,z):
    w = world(area)
    p = ridge.start(w)
    h = p['y'] + RULES['eyes']
    top = max(0,w.terrain(x,z)) + (19 if area=='dunhuang' else 2)
    yaw = math.atan2(x-p['x'], p['z']-z)
    pitch = math.atan2(top-h, math.hypot(x-p['x'],z-p['z']))
    assert abs(pitch-w.data['pitch']) < RULES['fov']/2
    assert abs(yaw-p['yaw']) < .69
    for i in range(1,400):
        t = i/400
        a,b = p['x']*(1-t)+t*x,p['z']*(1-t)+t*z
        assert h*(1-t)+t*top > w.terrain(a,b)


def test_separate_progress_by_destination_and_user(client):
    url = '/api/ridge'
    uid,_,auth = user(client,'backpacker')
    other = user(client,'partner')
    assert uid != other[0]
    assert client.get(url+'?area=kanas').status_code in (401,403)
    assert client.get(url,params={'area':'../songhu'},headers=auth).status_code == 422
    saved = {}
    for i,key in enumerate(AREAS):
        relief = world(key).data['relief']
        params = dict(area=key,relief=relief)
        initial = client.get(url,params=params,headers=auth).json()
        assert initial['revision'] == 0 and not initial['trip']['shots']
        assert initial['world']['relief']==relief and 'land' not in initial['world']
        assert [a['key'] for a in initial['world']['areas'] if a['shots']] == list(saved)
        data = dict(revision=0,orders=[[11,-i,25,0]],lens=dict(yaw=i/2,pitch=0,zoom=1,aspect=2))
        r = client.post(url,params=params,headers=auth,json=data)
        assert r.status_code == 200 and r.json()['trip']['shots'] == 1
        saved[key] = r.json()
        assert client.post(url,params=params,headers=auth,json=data).json() == saved[key]
        assert client.post(url,params=params,headers=auth,json=dict(revision=0,travel=0)).status_code == 409
        assert client.post(url,params=params,headers=auth,json=dict(revision=1,travel=7)).status_code == 409
    assert client.post(url,params=dict(area='bogus'),headers=auth,json=data).status_code == 422
    for key in reversed(AREAS):
        params = dict(area=key,relief=world(key).data['relief'])
        back = client.get(url,params=params,headers=auth).json()
        assert back.pop('world')['area']==key and back == saved[key]
        clean = client.get(url,params=params,headers=other[2]).json()
        assert not clean['trip']['shots'] and not any(a['found'] for a in clean['world']['areas'])
    assert client.get(url,headers=auth).json()['trip'] == saved['songhu']['trip']


def test_vistas_are_authenticated_cacheable_and_independent_of_saves(client):
    url = '/api/ridge/vistas/'
    assert client.get(url+'songhu').status_code in (401, 403)
    _, _, auth = user(client, 'viewpoint')
    assert client.get(url+'unknown', headers=auth).status_code == 422
    tags = set()
    for area in AREAS:
        raw = (Path(ridge.__file__).parent / 'ridge_vistas' / (area+'.land')).read_bytes()
        tag = '"' + hashlib.sha256(raw).hexdigest() + '"'
        response = client.get(url+area, headers={**auth, 'If-None-Match': '"old"'})
        assert response.status_code == 200
        assert response.headers['etag'] == tag and tag not in tags
        tags.add(tag)
        assert response.headers['content-encoding'] == 'gzip'
        assert 'private' in response.headers['cache-control']
        assert response.content == gzip.decompress(raw)
        assert len(response.content) <= 2**21
        atlas = response.json()
        assert set(atlas) == {'version', 'extra', 'growth', 'sun', 'light', 'elevations'}
        assert atlas['version'] == 1 and atlas['extra'] == 144 and 0 < atlas['growth'] < .2
        assert math.isclose(math.hypot(*atlas['sun']), 1) and atlas['sun'][1] > 0
        side = 385 + 2*atlas['extra']
        light = base64.b64decode(atlas['light'], validate=True)
        assert len(light) == 2*side**2 and 0 <= min(light) < max(light) <= 31
        assert len(base64.b64decode(atlas['elevations'], validate=True)) == 2*(side**2-385**2)
        hit = client.get(url+area, headers={**auth, 'If-None-Match': tag})
        assert hit.status_code == 304 and hit.content == b'' and hit.headers['etag'] == tag
        w = world(area).data
        assert len(w['framing']) == len(w['places']) and w['framing'][0] == w['pitch']
        assert all(-1.28 <= p <= 1.28 for p in w['framing'])
        assert 'vista' not in w and w['relief'] != tag[1:-1]+'.land'
