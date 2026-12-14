"""结伴摄影。实房间、联机机位、恢复、队伍相册与个人行程分离。"""

from contextlib import ExitStack
from copy import deepcopy
import json
import math

import pytest

from app import database, persistence, room_manager as rm
from app.game import ridge_party as party
from app.game.ridge_scenery import AREAS
from app.ridge_map import world
from test_ws_uttt import client, recv, user


def group(area='kanas', count=6):
    w = world(area)
    players = [dict(id=i, username='旅伴' + str(i), connected=True) for i in range(1, count + 1)]
    return w, party.create(players, 'day', w, 1)


def send(gs, w, uid, op, /, **extra):
    msg = dict(type='ridge_action', match=gs['match'], seq=gs['players'][uid]['seq'] + 1, op=op)
    return party.command(gs, w, uid, {**msg, **extra})


def tick(gs, w, n):
    return [party.advance(gs, set(gs['players']), w) for _ in range(n)]


def lens(w):
    return dict(yaw=w.data['places'][0]['yaw'], pitch=min(-0.08, w.data['pitch']), zoom=1, aspect=2)


@pytest.mark.parametrize('area', AREAS)
def test_everyone_fits_in_group_photo_and_saved_poses_do_not_move(area):
    w, gs = group(area)
    assert len({round(p['x'], 1) for p in gs['players'].values()}) == 6
    assert all(not w.blocked(p['x'], p['y'], p['z'], 0.32) for p in gs['players'].values())
    send(gs, w, 2, 'pose', pose='wave')
    send(gs, w, 1, 'photo', lens=lens(w), group=True, timer=True)
    assert gs['cue']['at'] == party.TIMER
    assert not any(tick(gs, w, party.TIMER - 1))
    assert not gs['book']['shots']
    assert tick(gs, w, 1)[0] and not gs['cue']
    shot = gs['book']['album'][0]
    assert shot['seen'] == list(gs['players']) and shot['tick'] == party.TIMER
    assert shot['actors'][1]['pose'] == 'wave' and shot['group']
    assert gs['book']['group'] == 1
    original = deepcopy(shot)
    party.depart(gs, 2)
    gs['players'][1]['x'] += 5
    tick(gs, w, 100)
    send(gs, w, 1, 'photo', lens=lens(w))
    assert gs['book']['album'][1] == original
    assert not any(a['id'] in (1, 2) for a in gs['book']['album'][0]['actors'])
    assert len(json.dumps(party.snapshot(gs, full=False))) < 1800
    assert 'book' not in party.snapshot(gs, full=False)
    assert party.summary(gs)['roster'][1]['departed']


@pytest.mark.parametrize('area', AREAS)
def test_travel_and_marker_for_the_whole_party(area):
    w, gs = group(area)
    p = gs['players'][2]
    with pytest.raises(ValueError):
        send(gs, w, 1, 'travel', site=3)
    s = w.data['places'][3]
    p.update(x=s['x'], z=s['z'], y=w.ground(s['x'], s['z']))
    party.command(gs, w, 2, dict(match='day', type='ridge_input', seq=1, dx=20, dz=0, flags=0))
    assert tick(gs, w, 1)[0] and gs['found'] == [0, 3]
    send(gs, w, 2, 'marker')
    assert gs['marker']['uid'] == 2
    send(gs, w, 1, 'meet', target=2)
    q = gs['players'][1]
    assert 0.7 < math.hypot(p['x'] - q['x'], p['z'] - q['z']) < 5
    send(gs, w, 3, 'travel', site=3)
    assert abs(gs['players'][3]['x'] - s['x']) < 3
    party.stop(gs, 2)
    with pytest.raises(ValueError):
        send(gs, w, 6, 'meet', target=2)
    party.depart(gs, 1)
    assert gs['host'] == 2 and not gs['finished']
    party.depart(gs, 2)
    assert gs['marker'] is None and gs['host'] == 3
    send(gs, w, 3, 'finish')
    assert gs['reason'] == 'complete'


def test_no_forged_positions_progress_or_other_people():
    w, gs = group()
    msg = dict(type='ridge_input', seq=10, match='day', dx=100, dz=0, flags=2)
    bad = [
        dict(dx=200),
        dict(dz=-101),
        dict(seq=True),
        dict(flags=4),
        dict(flags=1.5),
        dict(x=91),
        dict(dz=False),
        dict(id=5),
        dict(seq=10**80),
    ]
    for change in bad:
        with pytest.raises(ValueError):
            party.command(gs, w, 1, {**msg, **change})
    for op, data in [
        ('photo', dict(lens={**lens(w), 'x': 98})),
        ('photo', dict(lens={**lens(w), 'zoom': 3})),
        ('photo', dict(lens={**lens(w), 'pitch': float('nan')})),
        ('pose', dict(pose='jump')),
        ('meet', dict(target=True)),
        ('travel', dict(site=False)),
        ('finish', {}),
        ('marker', dict(uid=3, x=2)),
        ('cancel', {}),
    ]:
        with pytest.raises(ValueError):
            send(gs, w, 2, op, **data)
    original = deepcopy(gs)
    party.command(gs, w, 1, dict(msg, match='yesterday'))
    assert gs == original
    party.command(gs, w, 1, msg)
    party.command(gs, w, 1, dict(msg, dx=-100))
    party.advance(gs, set(), w)
    assert gs['frame'] == 0
    tick(gs, w, 90)
    p = gs['players'][1]
    assert p['seq'] == 10 and p['x'] > 0 and 0 < p['meters'] <= w.rules['run'] * 0.5 + 0.001
    assert p['dx'] == p['speed'] == 0
    assert all(not x['meters'] for x in list(gs['players'].values())[1:])


def test_countdown_cancel_disconnect_and_replay():
    w, gs = group()
    send(gs, w, 2, 'photo', group=True, timer=True, lens=lens(w))
    with pytest.raises(ValueError):
        send(gs, w, 1, 'cancel')
    send(gs, w, 2, 'cancel')
    tick(gs, w, 100)
    assert gs['book']['shots'] == 0
    send(gs, w, 1, 'photo', group=True, timer=True, lens=lens(w))
    party.stop(gs, 1)
    assert not gs['cue']
    tick(gs, w, 100)
    assert not gs['book']['shots']
    for i in range(14):
        send(gs, w, 1, 'photo', group=True, lens=lens(w))
        tick(gs, w, 10)
    assert gs['book']['shots'] == 14 and len(gs['book']['album']) == 12
    assert gs['book']['album'][-1]['no'] == 3


def connect(stack, client, code, account):
    return stack.enter_context(
        client.websocket_connect(f"/ws/room/{code}?token={account[1]}&game_capability=ridge")
    )


def launch(client, stack, area='kanas', count=2):
    accounts = [user(client, f"hike_{i}") for i in range(count)]
    for acc in accounts:
        acc[2]["X-GameHub-Game-Capability"] = "ridge"
    room = client.post('/api/rooms', json=dict(game='ridge'), headers=accounts[0][2]).json()
    code = room['code']
    assert room['max_players'] == 6 and len(room['settings'][0]['choices']) == len(AREAS)
    for acc in accounts[1:]:
        assert client.post(f'/api/rooms/{code}/join', json={}, headers=acc[2]).status_code == 200
    sockets = [connect(stack, client, code, a) for a in accounts]
    for s in sockets:
        recv(s, 'sync')
    host = sockets[0]
    host.send_json(dict(type='room_setting', key='area', value=area))
    for s in sockets:
        for _ in range(12):
            info = recv(s, 'lobby')['room']
            if info['settings'][0]['value'] == area:
                break
        assert info['settings'][0]['value'] == area
    for s in sockets[1:]:
        s.send_json(dict(type='ready'))
    if count > 1:
        for _ in range(12):
            if all(p['ready'] for p in recv(host, 'lobby')['room']['players'][1:]):
                break
    host.send_json(dict(type='start'))
    views = [recv(s, 'game_start')['game'] for s in sockets]
    assert [v['you'] for v in views] == [a[0] for a in accounts]
    assert all(v['area'] == area and len(v['players']) == count and 'land' not in v for v in views)
    return code, accounts, sockets, views[0]


def until(sock, when):
    for _ in range(50):
        game = recv(sock, 'ridge_state')['game']
        if when(game):
            return game
    raise AssertionError('没有收到目的状态')


def test_ws_trip_and_history_preserve_own_saves(client):
    with ExitStack() as stack:
        persistence.init()
        code, (a, b), (host, guest), start = launch(client, stack)
        ridge = '/api/ridge?area=kanas'
        data = client.get(ridge, headers=a[2]).json()
        assert client.get('/api/ridge/landscape?area=kanas').status_code in (401, 403)
        terrain = client.get(
            '/api/ridge/landscape?area=kanas&relief=' + data['world']['relief'], headers=a[2]
        ).json()
        assert terrain['area'] == 'kanas' and not set(terrain) & {
            'areas',
            'land',
            'objects',
            'trip',
            'album',
        }
        move = dict(type='ridge_input', match=start['match'], seq=1, dx=100, dz=0, flags=2)
        host.send_json(move)
        update = until(guest, lambda v: v['players'][0]['meters'] > 0.23)
        assert update['you'] == b[0] and 'book' not in update
        action = dict(type='ridge_action', match=start['match'])
        guest.send_json(dict(action, seq=1, op='finish'))
        assert '房主' in recv(guest, 'error')['message']
        host.send_json(dict(action, seq=2, op='photo', lens=lens(world('kanas')), group=True))
        full = until(guest, lambda v: v.get('book', {}).get('shots') == 1)
        shot = full['book']['album'][0]
        assert shot['author'] == a[0] and set(shot['seen']) == {a[0], b[0]}
        assert persistence.load_all_rooms()[0]['game_state']['book'] == full['book']
        guest.close()
        again = connect(stack, client, code, b)
        fresh = recv(again, 'sync')
        assert fresh['game']['book'] == full['book'] and fresh['in_game']
        again.send_json(dict(action, seq=3, op='marker'))
        until(host, lambda v: v['marker'] and v['marker']['uid'] == b[0])
        host.send_json(dict(action, seq=4, op='finish'))
        for acc, s in ((a, host), (b, again)):
            end = recv(s, 'game_over')['game']
            assert end['you'] == acc[0] and end['book'] == full['book']
            assert recv(s, 'lobby')['room']['status'] == 'waiting'
            record = database.get_user_history(acc[0])['items'][0]
            assert record['snapshot']['book'] == full['book'] and record['game'] == 'ridge'
        assert client.get(ridge, headers=a[2]).json() == data
        assert not rm.get_room(code)['players'][1]['ready']
        host.send_json(dict(type='room_setting', key='area', value='guilin'))
        assert recv(again, 'lobby')['room']['settings'][0]['value'] == 'guilin'
        again.send_json(dict(type='ready'))
        for _ in range(4):
            if recv(host, 'lobby')['room']['players'][1]['ready']:
                break
        host.send_json(dict(type='start'))
        fresh = recv(again, 'game_start')['game']
        assert (
            fresh['area'] == 'guilin'
            and not fresh['book']['shots']
            and fresh['match'] != start['match']
        )
        host.send_json(dict(action, seq=6, op='finish'))
        assert until(again, lambda v: v['frame'] > 0)['match'] == fresh['match']


def test_room_rejects_legacy_clients_and_seventh_hiker(client):
    acc = user(client, 'hiker7')
    assert client.post('/api/rooms', json={'game': 'ridge'}, headers=acc[2]).status_code == 409
    with ExitStack() as stack:
        code, users, sockets, game = launch(client, stack, count=6)
        assert not client.get('/api/rooms?game=ridge', headers=acc[2]).json()['items']
        with client.websocket_connect(f"/ws/room/{code}?token={users[0][1]}") as old:
            assert '更新' in recv(old, 'error')['message']
        sockets[0].send_json(dict(type='ridge_action', match=game['match'], seq=1, op='finish'))
        recv(sockets[0], 'game_over')
        acc[2]['X-GameHub-Game-Capability'] = 'ridge'
        assert client.post(f'/api/rooms/{code}/join', json={}, headers=acc[2]).status_code == 409
        assert len(rm.get_room(code)['players']) == 6


def test_slope_and_instant_retake_after_cancel():
    w, gs = group(count=2)
    for p in gs['players'].values():
        p['z'] = 382.98
        p['y'] = w.ground(p['x'], p['z'])
    p = gs['players'][1]
    options = dict(group=True, timer=True, lens=dict(lens(w), pitch=0))
    send(gs, w, 1, 'photo', **options)
    send(gs, w, 1, 'cancel')
    send(gs, w, 1, 'photo', **options)
    tick(gs, w, party.TIMER)
    shot = gs['book']['album'][0]
    assert shot['seen'] == [1, 2] and shot['pitch'] < -0.3
    eye = shot['x'], shot['y'], shot['z']
    assert math.dist(eye, (p['x'], p['y'] + 1.06, p['z'])) > 3.64
    for q in shot['actors']:
        depth = math.hypot(q['x'] - shot['x'], q['z'] - shot['z'])
        for h in (0, 2):
            assert abs(math.atan2(q['y'] + h - shot['y'], depth) - shot['pitch']) < w.rules['fov'] / 2


def test_solo_real_room_camera_privacy_and_cold_restore(client):
    from app import sharing

    persistence.init()
    with ExitStack() as stack:
        code, [account], [sock], start = launch(client, stack, count=1, area="yamdrok")
        uid = account[0]
        action = dict(type='ridge_action', match=start['match'])
        sock.send_json(dict(action, seq=1, op='photo', lens=lens(world('yamdrok')), group=True))
        captured = until(sock, lambda v: v.get('book', {}).get('shots') == 1)
        sock.send_json(dict(action, seq=2, op='marker'))
        sock.send_json(dict(type='ridge_input', match=start['match'], seq=3, dx=100, dz=0, flags=0))
        until(sock, lambda v: v['players'][0]['meters'] > 0)
        original = deepcopy(rm.get_room(code))
        assert original['game_state']['marker']
        persistence.save_room(original)
        restored = persistence.load_all_rooms()[0]['game_state']
        actor = restored['players'][uid]
        assert restored['marker'] is None and not actor['online'] and actor['dx'] == actor['speed'] == 0
        assert actor['seq'] == 3 and actor['meters'] > 0
        assert restored['book'] == captured['book']
        sock.send_json(dict(action, seq=4, op='finish'))
        recv(sock, 'game_over')
    record = database.get_user_history(uid)['items'][0]
    assert record['results'][0]['result'] == 'end'
    assert record['snapshot']['book'] == captured['book']
    assert database.get_user_stats(uid)['win_rate'] is None
    outsider = user(client, 'other_hiker')[0]
    assert database.get_user_history(outsider)['items'] == []
    with pytest.raises(PermissionError):
        sharing.create_share(record['id'], outsider)
    public = sharing.public_share(sharing.create_share(record['id'], uid)['token'])
    assert public['snapshot'] == dict(game='ridge', finished=True, reason='complete')
    rm._rooms.pop(code)
    assert rm.restore_rooms() == 1
    assert database.get_user_history(uid)['total'] == 1
    with ExitStack() as stack:
        again = connect(stack, client, code, account)
        latest = recv(again, 'sync')
        assert latest['ridge_result']['book'] == captured['book']


def test_remaining_hiker_inherits_host_and_finishes(client):
    with ExitStack() as stack:
        code, (a, b), (host, guest), start = launch(client, stack)
        action = dict(type='ridge_action', match=start['match'])
        host.send_json(
            dict(action, seq=1, op='photo', lens=lens(world('kanas')), group=True, timer=True)
        )
        until(guest, lambda v: v['cue'] is not None)
        result = client.post(f'/api/rooms/{code}/leave', json={}, headers=a[2])
        assert result.status_code == 200
        state = until(guest, lambda v: len(v['players']) == 1)
        assert not state['cue'] and state['host'] == b[0]
        assert client.post(f'/api/rooms/{code}/join', json={}, headers=a[2]).status_code == 409
        guest.send_json(dict(action, seq=1, op='finish'))
        assert recv(guest, 'game_over')['game']['finished']
        assert len(recv(guest, 'lobby')['room']['players']) == 1
        assert len(database.get_user_history(b[0])['items']) == 1


@pytest.mark.parametrize("area", AREAS)
def test_centered_tripod_includes_every_seat_from_both_ends(area):
    for aspect in (0.46, 0.6, 1, 1.35, 1.78, 2, 2.22, 2.55):
        w, gs = group(area)
        for uid in gs['players']:
            send(
                gs,
                w,
                uid,
                'photo',
                group=True,
                lens=dict(lens(w), pitch=w.data['pitch'], aspect=aspect),
            )
            shot = gs['book']['album'][0]
            assert len(shot['seen']) == 6, (area, aspect, uid)
            assert shot['author'] == uid
