"""巡演存档、商店经济、动作边界与换场。"""
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
import json
import threading

import pytest

from app.game import masque
from app.game.masque import catalog, shop, tour
from test_ws_uttt import client, user  # noqa: F401

URL = '/api/masque'
START = dict(op='start', mode='seed', seed='abc', troupe='light', difficulty='tour', revision=0)


def fresh(seed='GOLD', troupe='light'):
    data = dict(revision=0, run=None, book=masque.empty_book())
    masque.apply(data, 'start', dict(mode='seed', seed=seed, troupe=troupe, difficulty='tour'))
    return data


def test_save_preview_replay_and_isolation(client):
    a, b = [user(client, name)[2] for name in ('pilotone', 'pilottwo')]
    assert client.get(URL).status_code == 401
    new = client.get(URL, headers=a).json()
    assert new['run'] is None and new['catalog']['masks'] == catalog()['masks']
    start = client.post(URL, json=START, headers=a).json()
    assert start['run']['seed'] == 'ABC' and start['revision'] == 1
    assert start['book']['games'] == 1 and start['book']['found'] == ['lantern']
    assert 'catalog' not in start and start['run']['remaining'] == sorted(start['run']['remaining'])
    assert 'draw' not in start['run'] and len(start['run']['remaining']) == 44
    assert client.post(URL, json=START, headers=a).json() == start
    assert client.get(URL, headers=b).json() == new
    assert client.post(URL + '/preview', json=dict(revision=0, cards=[1]), headers=b).status_code == 409
    flush = [c['id'] for c in start['run']['hand'] if c['suit'] == 3][:5]
    choice = dict(revision=1, cards=flush)
    pre = client.post(URL + '/preview', json=choice, headers=a).json()['result']
    assert pre['points'] == 460 and pre['passes']
    assert pre['gap'] == 0 and pre['progress'] == 1000
    assert pre['events'][-1]['subtotal'] == pre['points']
    single = client.post(URL + '/preview', json=dict(revision=1, cards=flush[:1]), headers=a).json()['result']
    assert single['gap'] == start['run']['target'] - single['points'] > 0
    assert single['progress'] == single['points'] * 1000 // start['run']['target']
    assert client.get(URL, headers=a).json()['run'] == start['run']
    command = dict(choice, op='play')
    saved = client.post(URL, json=command, headers=a).json()
    run = saved['run']
    assert all(run['last'][k] == v for k, v in pre.items())
    assert run['money'] == 14 and run['phase'] == 'store' and saved['revision'] == 2
    assert client.post(URL, json=command, headers=a).json() == saved
    assert client.post(URL + '/preview', json=choice, headers=a).status_code == 409
    assert client.post(URL, json=START, headers=a).status_code == 409
    assert client.post(URL, json=dict(op='play', revision=2, cards=flush), headers=a).status_code == 422
    assert client.get(URL, headers=a).json()['run'] == run
    assert client.post(URL, json=dict(START, revision=2, mode='fresh'), headers=a).status_code == 422
    action = {k: v for k, v in START.items() if k != 'seed'}
    daily = client.post(URL, headers=a, json=dict(action, revision=2, mode='daily')).json()
    other = client.post(URL, headers=b, json=dict(action, mode='daily')).json()
    assert daily['run'] == other['run'] and daily['book']['plays'] == 1 and other['book']['plays'] == 0


def test_malformed_moves_cannot_change_saved_progress(client):
    auth = user(client, 'masklimits')[2]
    response = client.post(URL, headers=auth, json=START).json()
    card = response['run']['hand'][0]['id']
    assert card != 99
    for args in [
        dict(op='start', troupe='light', difficulty='tour', mode='seed'),
        dict(op='start', troupe='unknown', mode='fresh', difficulty='tour'),
        dict(op='start', troupe='light', mode='seed', seed='../bad', difficulty='tour'),
        dict(op='reorder', kind='card', order=['a']), dict(op='reorder', kind='mask', order=['coal']),
        dict(op='play', cards=[99]), dict(op='play', cards=[card, card]), dict(op='play', cards=[True]),
        dict(op='discard', cards=[str(card)]), dict(op='play', cards=[card], lead='bud'),
        dict(op='play', cards=[card], score=8), dict(op='next'), dict(op='buy', index=-1),
        dict(op='refresh'), dict(op='arrange', kind='turn'), dict(op='encore'), dict(op='pass')]:
        failed = client.post(URL, headers=auth, json=dict(revision=1, **args))
        assert failed.status_code == 422, args
    assert client.get(URL, headers=auth).json()['run'] == response['run']


def test_concurrent_moves_commit_once(client):
    auth = user(client, 'maskrace')[2]
    state = client.post(URL, headers=auth, json=START).json()
    ids = [card['id'] for card in state['run']['hand']]
    lock = threading.Barrier(4)

    def take(index):
        lock.wait(timeout=8)
        return client.post(URL, headers=auth, json=dict(op='discard', revision=1, cards=[ids[index]]))

    with ThreadPoolExecutor(4) as pool:
        results = list(pool.map(take, range(4)))
    assert sorted(r.status_code for r in results) == [200, 409, 409, 409]
    latest = client.get(URL, headers=auth).json()
    assert latest['revision'] == 2 and latest['run']['discards'] == 2
    assert next(r.json()['run'] for r in results if r.is_success) == latest['run']


def test_cash_and_skills():
    g = fresh()['run']
    g.update(masks=['opener', 'oar', 'kite', 'joker', 'mushroom', 'china'], props=['fan', 'ticket', 'key'])
    tour.open_show(g, 'normal')
    assert (g['plays'], g['discards'], len(g['hand'])) == (6, 5, 11)
    money, lamp = g['money'], g['lamp']
    hand = g['hand'][:4]
    tour.discard(g, [c['id'] for c in hand])
    assert g['money'] == money + 4 and g['lamp'] == (lamp + 2) % 4
    assert g['growth']['china'] == 1 and g['growth'].get('mushroom', 0) == sum(11 <= c['rank'] <= 13 for c in hand)
    tour.discard(g, [g['hand'][0]['id']])
    assert g['money'] == money + 4
    g.update(masks=['bell', 'bank', 'courier', 'mint', 'hat'], stage=1, high=True, money=40, target=1)
    discards, plays = g['discards'], g['plays']
    tour.play(g, [g['hand'][0]['id']])
    assert g['payout'] == dict(演出费=4, 剩余出牌=plays - 1, 利息=5, 铜铃=4, 金库=6, 铸币师=discards * 2, 夜邮=10)
    assert g['levels']['high'] == 2
    g.update(masks=['artist', 'sailor'], stage=2, phase='poster')
    tour.open_show(g, 'normal')
    g['target'] = 1
    tour.play(g, [g['hand'][0]['id']])
    assert g['finish'] == {'artist': 'gold'}
    tour.next_poster(g)
    assert g['road'] == 15
    before = g['money']
    tour.open_show(g, 'road')
    assert g['money'] == before + 15 and g['charge'] == 3 and g['stage'] == 4
    before = g['prize']
    tour.open_show(g, 'high')
    assert g['target'] == g['invite'] and g['prize'] == before + 6 and g['phase'] == 'show'


def test_store_targeting_and_growth():
    g = fresh()['run']
    g.update(masks=['cashier', 'gecko', 'morph', 'loan', 'jeweler'], money=100, props=['pass', 'pen'])
    shop.stock(g)
    assert shop.price_to_sell(g, 'loan') == 16
    shop.sell(g, 'loan')
    assert g['money'] == 116 and g['growth']['morph'] == 1
    for cost in (0, 0, 3, 4):
        assert shop.refresh_cost(g) == cost
        shop.refresh(g)
    assert g['growth']['gecko'] == 4
    g['masks'] += ['book', 'letter']
    g['seats'] = 6
    assert shop.offer(g, g['offers'][3])['price'] == 1
    key = g['offers'][3]['key']
    shop.purchase(g, 3)
    assert g['levels'][key] == 3 and g['growth']['letter'] == 1
    with pytest.raises(ValueError):
        shop.purchase(g, 3)
    g['offers'] = [dict(kind='tool', key=k, price=1) for k in ['rise', 'ink', 'ink', 'copy', 'dye0', 'cut']]
    shop.purchase(g, 0, 13)
    assert g['deck'][12]['rank'] == 2
    shop.purchase(g, 1, 13)
    assert 13 not in shop.offer(g, g['offers'][2])['targets']
    assert 13 not in shop.offer(g, g['offers'][4])['targets']
    with pytest.raises(ValueError):
        shop.purchase(g, 2, 13)
    shop.purchase(g, 3, 13)
    assert len(g['deck']) == 53 and g['deck'][-1] == dict(g['deck'][12], id=53)
    shop.purchase(g, 5, 13)
    assert len(g['deck']) == 52 and g['deck'][-1]['mark'] == 'ink'
    assert shop.offer(g, dict(kind='mask', key='book', price=0, foil=''))['blocked']



@pytest.mark.parametrize('pack,count', [('gallery', 3), ('suite', 4), ('atelier', 4), ('gilt', 1)])
def test_open_one_of_each_pack(pack, count):
    data = fresh()
    g = data['run']
    g.update(money=25, previous='pair')
    shop.stock(g)
    g['offers'][5] = dict(kind='pack', key=pack, price=4)
    masque.apply(data, 'buy', dict(index=5))
    assert len(g['pack']['items']) == count and 'pass' in masque.allowed(g)
    before = deepcopy(g)
    with pytest.raises(ValueError):
        masque.apply(data, 'next', {})
    shade = deepcopy(data)
    masque.apply(shade, 'pass', {})
    assert shade['run']['pack'] is None and shade['run']['money'] == 21
    assert g == before
    item = masque.public(data)['run']['pack']['items'][0]
    if pack == 'gallery':
        assert masque.MASKS[item['key']]['rarity'] >= 1
    if pack == 'suite':
        assert 'pair' in [i['key'] for i in g['pack']['items']] and item['levels'] == 2
    masque.apply(data, 'buy', dict(index=0, target=item['targets'][0] if item['target'] else None))
    assert 'next' in masque.allowed(g) and g['money'] == 21 and g['pack'] is None


def test_boss_progress_endless_save_restore_and_loss():
    data = fresh()
    for stage in range(18):
        g = data['run']
        if stage:
            assert (g['phase'], g['stage']) == ('poster', stage)
            assert bool(g['boss']) == (stage % 3 == 2)
            masque.apply(data, 'enter', dict(choice='normal'))
        order = [card['id'] for card in reversed(g['hand'])]
        masque.apply(data, 'reorder', dict(kind='card', order=order))
        assert g['hand'][0]['id'] == order[0]
        masque.apply(data, 'arrange', dict(kind='suit'))
        # 只隔离状态机的目标，真实难度由 test/balance_masque.py 验证。
        g.update(target=1)
        masque.apply(data, 'play', dict(cards=[order[0]]))
        if stage < 17:
            assert 'next' in masque.allowed(g)
            masque.apply(data, 'next', {})
            data = json.loads(json.dumps(data))
    assert g['phase'] == 'clear' and g['won']
    assert data['book']['wins'] == 1 and data['book']['tours'][0]['won']
    masque.apply(data, 'encore', {})
    masque.apply(data, 'next', {})
    assert g['station'] == 7 and g['target'] == 290000
    masque.apply(data, 'enter', dict(choice='normal'))
    while g['phase'] == 'show':
        masque.apply(data, 'play', dict(cards=[g['hand'][0]['id']]))
    assert g['phase'] == 'end' and data['book']['wins'] == 1
    assert data['book']['tours'][0]['endless'] and masque.allowed(g) == ['start']
    for _ in range(12):
        masque.apply(data, 'start', dict(seed='B', mode='seed', troupe='coin', difficulty='gala'))
        data['run']['plays'] = 1
        masque.apply(data, 'play', dict(cards=[data['run']['hand'][0]['id']]))
    assert len(data['book']['tours']) == 10 and data['book']['wins'] == 1
