"""昼夜班。对比、实翻、断点恢复、全部 32 面触发和旧客兼容。"""
from copy import deepcopy

import pytest

from app.game import masque
from app.game.masque import shop, tour
from app.game.masque.masks import DUALS, active
from app.game.masque.scoring import evaluate
from test_masque_score import table
from test_ws_uttt import client, user  # noqa: F401


URL = '/api/masque'


def test_legacy_and_dual_catalog():
    old, current = masque.catalog(), masque.catalog(2)
    assert (len(old['troupes']), len(current['troupes'])) == (6, 7)
    assert len(current['masks']) == 144
    assert set(current['masks']) - set(old['masks']) == DUALS
    faces = [*current['masks'].values(), *(current['masks'][k]['reverse'] for k in DUALS)]
    assert len({f['name'] for f in faces}) == len({(f['art'], f['cell']) for f in faces}) == 160
    for key in DUALS:
        day, night = active(key, []), active(key, [key])
        assert day['art'] == 'dawn' and night['art'] == 'dusk'
        assert day['cell'] == night['cell'] and day['text'] != night['text']
        assert day['price'] == night['price'] and day['lead'] and night['lead']


def test_flip_preview_and_sync(client):
    header = user(client, 'duskvisitor')[2]
    def post(**kw):
        return client.post(URL, headers=header, json=kw)
    def read(version='?faces=2'):
        return client.get(URL + version, headers=header).json()
    assert len(read()['catalog']['masks']) == 144
    assert len(read('')['catalog']['masks']) == 128
    response = post(op='start', revision=0, mode='seed', seed='DUSK', troupe='dual', difficulty='tour').json()
    run = response['run']
    assert run['masks'][0]['flip'] and 'flip' in response['allowed']
    selection = dict(revision=1, cards=[run['hand'][0]['id']], lead='daybreak')
    pre = client.post(URL + '/preview', headers=header, json=selection).json()['result']
    assert pre['points'] == 105 and pre['flips'] == {'daybreak': dict(points=765, passes=True)}
    assert read()['run'] == run
    action = dict(op='flip', revision=1, key='daybreak')
    assert post(**dict(action, key='rose')).status_code == 422
    assert post(**dict(action, key='inventor')).status_code == 422
    assert post(**dict(action, cards=[1])).status_code == 422
    assert post(op='flip', revision=1).status_code == 422
    changed = post(**action).json()
    assert post(**action).json() == changed
    assert changed['revision'] == 2 and 'flip' not in changed['allowed']
    assert post(**dict(action, revision=2)).status_code == 422
    current = read()
    assert current['run'] == changed['run']
    assert current['book'] == response['book']
    run['masks'][0].update(night=True, flip=False)
    assert current['run'] == run
    legacy = read('')['catalog']
    assert legacy['masks']['daybreak']['name'] == '弦月笑匠'
    assert legacy['masks']['daybreak']['art'] == 'velvet'
    assert post(op='play', **selection).status_code == 409
    result = post(op='play', **dict(selection, revision=2)).json()['run']
    assert result['phase'] == 'store' and result['score'] == pre['flips']['daybreak']['points']
    assert result['last']['events'][-1]['label'] == '弦月笑匠 · 领演'
    assert result['offers'][0]['key'] in DUALS
    assert post(**dict(action, revision=3)).status_code == 422
    assert post(op='next', revision=3).json()['run']['phase'] == 'poster'
    assert post(**dict(action, revision=4)).status_code == 422
    next_show = post(op='enter', choice='normal', revision=4).json()['run']
    assert next_show['masks'][0]['night'] and next_show['masks'][0]['flip']
    assert not post(**dict(action, revision=5)).json()['run']['masks'][0]['night']


def test_sale_turn_and_seats_are_independent():
    g = tour.start('DAY', 'dual', 'tour', 'seed')
    g['masks'].extend(['pulse', 'shadow', 'inventor', 'strings'])
    g['finish']['daybreak'] = 'prism'
    tour.flip(g, 'pulse')
    tour.flip(g, 'daybreak')
    tour.reorder(g, 'mask', list(reversed(g['masks'])))
    assert tour.can_flip(g, 'inventor') and not tour.can_flip(g, 'pulse')
    with pytest.raises(ValueError):
        tour.flip(g, 'daybreak')
    before = deepcopy(g)
    hand = [x['id'] for x in g['hand'][:5]]
    compare = tour.compare(g, hand, 'inventor')
    assert g == before and set(compare['flips']) == {'inventor', 'strings'}
    assert g['finish']['daybreak'] == 'prism'
    for key, value in compare['flips'].items():
        other = deepcopy(g)
        tour.flip(other, key)
        score = tour.preview(other, hand, 'inventor')
        assert score['points'] == value['points'] and score['passes'] == value['passes']
    shop.stock(g)
    shop.sell(g, 'daybreak')
    assert g['night'] == ['pulse'] and g['turned'] == ['pulse'] and 'daybreak' not in g['finish']


def test_first_slot_and_pack_do_not_change_classic_shows():
    for troupe in ('light', 'dual'):
        g = tour.start('B006', troupe, 'tour', 'seed')
        for roll in range(120):
            g['roll'] = roll
            shop.stock(g)
            shop._open(g, 'gallery')
            for group in (g['offers'][:3], g['pack']['items']):
                keys = [m['key'] for m in group]
                assert len(set(keys)) == 3 and not set(keys).intersection(g['masks'])
                assert [k in DUALS for k in keys] == [troupe == 'dual', False, False]
            assert masque.MASKS[g['pack']['items'][0]['key']]['rarity'] >= 1


@pytest.mark.parametrize('key', sorted(DUALS))
@pytest.mark.parametrize('night', [False, True])
def test_both_faces_repeat_the_visible_effect_only(key, night):
    # 手工放入顺子、两对、葫芦、对子、高牌。两面都须在某一组上独立计分。
    situations = [
        ('23456A7', '0012301', 5), ('AKQJT78', '1231223', 5), ('888AA2', '012130', 5),
        ('22334', '01230', 4), ('QQ3', '131', 2), ('2A78', '0123', 1), ('JQ', '12', 1),
    ]
    for ranks, suits, n in situations:
        masks = ['chime', key] if key == 'strings' and night else [key, 'chime']
        g = table(ranks, *masks, suits=suits, mark='ink', money=0, night=[key] if night else [],
                  swapped=2, played=['pair'] if night else [])
        chosen = list(range(1, n + 1))
        simple = evaluate(g, chosen)
        result = evaluate(g, chosen, key)
        if result['leadHit'] and result['points'] > simple['points']:
            visible = active(key, g['night'])['name']
            rows = [e for e in result['events'] if e['key'] == key]
            assert rows and all(e['label'].startswith(visible) for e in rows)
            assert any(e['label'] == visible + ' · 领演' for e in rows)
            assert result['points'] == evaluate(g, chosen, key, details=False)['points']
            assert result['events'][-1]['subtotal'] == result['points']
            break
    else:
        pytest.fail('两面都应在适合的局面下触发领演')


def test_retriggers_change_sides_and_keep_position():
    g = table('23456', 'shadow', 'pulse', 'echo', night=[], turned=[])
    chosen = [1, 2, 3, 4, 5]
    events = tour.preview(g, chosen, 'pulse')['events']
    assert [row['card'] for row in events if row['key'] == 'shadow'] == [1, 3, 5]
    assert [row['card'] for row in events if row['key'] == 'pulse'] == [1, 1, 3, 3, 5, 5]
    tour.flip(g, 'pulse')
    events = tour.preview(g, chosen, 'pulse')['events']
    assert [row['card'] for row in events if row['key'] == 'shadow'] == [2, 2, 4, 4]
    assert [row['card'] for row in events if row['key'] == 'pulse'] == [2] * 4 + [4] * 4
    assert all('鸣钹' in e['label'] for e in events if e['key'] == 'shadow')
    assert not any(e['key'] == 'echo' for e in events)


def test_no_first_card_match_and_paper_seals_marks():
    g = table('KK', 'honey', 'brocade', mark='wild', night=['honey', 'brocade'], boss='paper')
    rows = evaluate(g, [1, 2])['events']
    assert not any(e['key'] == 'honey' for e in rows)
    assert [e['card'] for e in rows if e['key'] == 'brocade'] == [2]
    g['boss'] = 'quiet'
    assert not any(e['key'] for e in evaluate(g, [1, 2])['events'])
