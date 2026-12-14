"""计分金样与戏面图鉴回归，每个主动效果至少命中一次领演。"""
from copy import deepcopy

import pytest

from app.game.masque import MASKS, catalog, tour
from app.game.masque.effects import GROWTH, grown
from app.game.masque.poker import classify
from app.game.masque.scoring import evaluate
from app.routers.masque import _safe


def cards(ranks, suits='0123012301', mark=''):
    return [dict(id=i + 1, rank='--23456789TJQKA'.index(r), suit=int(suits[i]), mark=mark)
            for i, r in enumerate(ranks)]


def table(ranks='888KK', *masks, suits='01230123', mark='', **changes):
    g = tour.start('TABLE', 'light', 'tour', 'seed')
    hand = cards(ranks, suits, mark)
    g.update(hand=hand, deck=hand, draw=[], masks=list(masks), lamp=0, target=10**50)
    g.update(changes)
    return g


@pytest.mark.parametrize('ranks,suits,key,ids', [
    ('6AT', '012', 'high', [2]), ('A6692', '01230', 'pair', [2, 3]),
    ('3Q9Q9', '01021', 'double', [2, 3, 4, 5]), ('TKKTK', '01230', 'house', [1, 2, 3, 4, 5]),
    ('TTKTA', '01230', 'trips', [1, 2, 4]), ('KK3KK', '01230', 'four', [1, 2, 4, 5]),
    ('A2345', '01230', 'straight', [1, 2, 3, 4, 5]), ('A23KQ', '01230', 'high', [1]),
    ('TJQKA', '11111', 'run', [1, 2, 3, 4, 5]), ('59KQ6', '22222', 'flush', [1, 2, 3, 4, 5]),
    ('JJJJJ', '01230', 'five', [1, 2, 3, 4, 5]), ('76767', '00000', 'palace', [1, 2, 3, 4, 5]),
    ('AAAAA', '22222', 'crown', [1, 2, 3, 4, 5]),
])
def test_hands(ranks, suits, key, ids):
    got, subset = classify(cards(ranks, suits), [])
    assert got == key and [c['id'] for c in subset] == ids


def test_altered_hands_and_order():
    assert classify(cards('A2356'), ['bridge'])[0] == 'straight'
    assert classify(cards('A2357'), ['bridge'])[0] == 'high'
    assert classify(cards('23557'), ['bridge'])[0] == 'pair'
    assert classify(cards('2468J', '02020'), ['paint'])[0] == 'flush'
    hand = cards('Q2435', '10202')
    assert classify(hand, ['stitch', 'paint']) == ('run', hand[1:])
    assert classify(hand, ['stitch'])[0] == 'straight'
    hand = cards('76423', '00300')
    hand[2]['mark'] = 'wild'
    assert classify(hand, ['bridge'])[0] == 'run'
    g = table('33Q2', 'chorus')
    assert tour.preview(g, [3, 1, 2])['cards'] == [1, 2, 3]


def test_detailed_preview_no_side_effects_and_repeated_lamp():
    g = table('5AA', 'lantern', 'rose', 'coal', 'dragon', 'bud', money=24)
    before = deepcopy(g)
    out = tour.preview(g, [1], 'lantern')
    # 7+5+4+10+10+3，先加两次提灯蛾、蔷薇与煤球，再乘鎏金龙。
    assert (out['chips'], out['mult'], out['points']) == (39, 5100, 1989)
    assert out['charge'] == 1 and out['leadHit'] and out['growth'] == {'bud': 1}
    assert g == before
    tour.play(g, [1], 'lantern')
    assert g['last'] == dict(out, shown=[before['hand'][0]]) and g['score'] == g['best'] == out['points']
    assert g['charge'] == 1 and g['growth'] == {'bud': 1} and g['lamp'] == 1
    with pytest.raises(ValueError):
        tour.play(g, [1])
    # 手里有两个 A，领演仍然可以落空。
    assert not tour.preview(g, [3], 'lantern')['leadHit']


def test_specific_marks_and_multiple_replays():
    g = table('KK2', 'gong', 'ruby', 'baron', 'queen', 'bat', suits='221', lamp=2)
    g['hand'][0]['mark'] = 'coin'
    g['hand'][1]['mark'] = 'silk'
    g['hand'][2]['mark'] = 'moon'
    out = tour.preview(g, [1, 2], 'gong')
    assert out['leadHit'] and out['income'] == 6 and out['charge'] == 2
    assert out['chips'] == 14 + 4 * (10 + 4)
    assert out['mult'] == (2 + 5) * 125
    # 双印与重奏不会重复奖钱、重复增加亮灯数。
    g['hand'][1]['mark'] = 'echo'
    out = tour.preview(g, [2])
    assert out['chips'] == 7 + 3 * 14 and out['income'] == 2
    assert out['charge'] == 3 and out['lights'] == 1
    g['hand'][0]['mark'] = 'glass'
    tour.play(g, [1])
    assert not g['deck'][0]['mark'] and g['last']['shown'][0]['mark'] == 'glass'


def test_position_and_copies_do_not_recurse_or_duplicate_growth():
    g = table('6A', 'shadow', 'bud', 'echo', 'coal', 'dragon', finish={'bud': 'gold'})
    out = tour.preview(g, [1], 'bud')
    assert out['growth'] == {'bud': 1}
    assert out['chips'] == 7 + 6 + 4 + 3 * 3 + 38
    assert out['mult'] == 1400
    tour.reorder(g, 'mask', ['dragon', 'coal', 'echo', 'shadow', 'bud'])
    assert tour.preview(g, [1])['mult'] == 1600
    tour.reorder(g, 'mask', ['echo', 'shadow', 'dragon', 'coal', 'bud'])
    assert tour.preview(g, [1])['mult'] == 1000
    with pytest.raises(ValueError):
        tour.preview(g, [1], 'shadow')
    with pytest.raises(ValueError):
        tour.reorder(g, 'mask', ['echo'] * 5)


def test_boss_effects():
    g = table('JJA', 'falcon', 'prince', boss='quiet', mark='ink')
    out = tour.preview(g, [2, 1])
    assert (out['hand'], out['cards'], out['points']) == ('pair', [], 28)
    g.update(boss='suit0', masks=[])
    assert tour.preview(g, [1, 2])['cards'] == [2]
    g['boss'] = 'paper'
    assert tour.preview(g, [1, 2])['chips'] == 14 + 20 + 4
    g.update(boss='tax', money=1)
    assert tour.preview(g, [1])['income'] == -1
    g.update(boss='curfew')
    assert tour.preview(g, [1])['chips'] == (7 + 10 + 4 + 26) // 2
    g.update(boss='repeat', played=['high'])
    single = tour.preview(g, [1])
    assert single['points'] == (7 + 10 + 4 + 26) // 2
    assert single['events'][-2]['subtotal'] == 47
    assert single['events'][-1]['subtotal'] == single['points']
    assert _safe(single)['gap'] == str(10**50 - single['points'])
    # 后续回声行也必须保留“旧戏”的半分，不能回跳到未扣分时。
    g = table('JJ', boss='repeat', lamp=0, played=['pair'], suits='00')
    receipt = tour.preview(g, [1, 2])
    assert receipt['events'][-1]['label'] == '脚灯共鸣'
    assert receipt['events'][-1]['subtotal'] == receipt['points']
    g = table('23456', 'coal', boss='letter')
    with pytest.raises(ValueError):
        tour.preview(g, [1, 2, 3, 4, 5])
    g['boss'] = 'solo'
    with pytest.raises(ValueError):
        tour.preview(g, [1], 'coal')


def test_art_book_all_lead_abilities_activate():
    book = catalog()['masks']
    assert len(book) == len({a['name'] for a in book.values()}) == 128
    frames = {(a['art'], a['cell']) for a in book.values()}
    assert len(frames) == 128 and set(range(16)) == {f for _, f in frames}
    assert {k for k, a in book.items() if a['kind'] == 'grow'} == GROWTH.keys()
    failed = []
    for key, a in book.items():
        if not a['lead']:
            continue
        # 选择有明确触发条件的桌面。计分链命中领演，且同一手不带领演时数值更低。
        situations = [
            ('23456Q2', '0012300', 5), ('34567Q2', '0000000', 5), ('789TJ3', '230123', 5),
            ('TJQKA2', '321010', 5), ('888AA2', '012130', 5), ('7777A', '20130', 4),
            ('22334', '01230', 4), ('33345', '01230', 3), ('QQ3', '011', 2),
            ('2A', '00', 1), ('AK', '23', 2), ('2Q', '00', 1)]
        for ranks, suits, n in situations:
            masks = [key] if key not in ('mirror', 'fan') else ['coal', key, 'mask']
            g = table(ranks, *masks, suits=suits, mark='ink', money=24, plays=1, discards=int(key != 'rope'))
            g.update(growth=dict.fromkeys(masks, 2), finish={key: 'red'})
            if key == 'glass':
                g['hand'][0]['mark'] = 'wild'
            ids = list(range(1, n + 1))
            g['previous'] = classify(g['hand'][:n], masks)[0]
            basic = evaluate(g, ids)
            out = evaluate(g, ids, key)
            if out['leadHit'] and out['points'] > basic['points']:
                assert any(e['key'] == key and '领演' in e['label'] for e in out['events'])
                assert out['points'] == evaluate(g, ids, key, False)['points']
                assert out['events'][-1]['subtotal'] == out['points']
                break
        else:
            failed.append(key)
    assert not failed


def test_decimal_precision_and_large_json():
    g = table('KKKKK', 'lion', 'alarm', 'prince', 'shadow', 'stamp', 'echo', mark='glass', plays=1)
    result = evaluate(g, [1, 2, 3, 4, 5], 'lion')
    assert result['points'] > 2**53
    assert str(result['points']) == _safe(result)['points']
    assert _safe([2**53, 2**53-1]) == [str(2**53), 2**53-1]
    assert grown('clock', 1) == (0, 0, 130)
