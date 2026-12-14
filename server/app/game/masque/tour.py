"""巡演流程，时间与账号留在路由层。"""

from .catalog import BOSSES, CITIES, DIFFICULTY, HANDS, RULES, SCENES, TARGETS, TROUPES
from .effects import grow
from .masks import DUALS, MASKS
from .poker import face
from .scoring import evaluate
from .shop import rng_for, stock


def _poster(g):
    stage, scene = divmod(g['stage'], 3)
    if scene == 0:
        pool = list(BOSSES)
        if stage == 0:
            pool = ['tax', 'repeat', 'dark', 'solo', 'curfew', 'paper', 'suit0', 'suit1', 'suit2', 'suit3']
        prev = g.get('finale')
        g['finale'] = rng_for(g, 'boss').choice([k for k in pool if k != prev])
    boss = g['finale'] if scene == 2 else ''
    target = TARGETS[min(stage, len(TARGETS) - 1)][scene]
    if stage >= len(TARGETS):
        target *= 2 ** (stage - len(TARGETS) + 1)
    target = target * DIFFICULTY[g['difficulty']][2] // 100
    if boss == 'giant':
        target = target * 135 // 100
    prize = 4 + scene
    g.update(phase='poster', city=CITIES[stage % len(CITIES)], station=stage + 1, scene=SCENES[scene],
             boss=boss, target=target, prize=prize, high=False,
             invite=target * 3 // 2 if scene == 1 else 0,
             road=8 + 7 * ('sailor' in g['masks']) if scene == 0 and stage else 0,
             score=0, played=[], soloed=False, swapped=0, roll=0, pack=None, offers=[],
             draw=[], hand=[], plays=0, discards=0, lamp=-1, hsize=0)


def _deal(g):
    missing = g['hsize'] - len(g['hand'])
    lookup = {c['id']: c for c in g['deck']}
    fresh = [lookup[k] for k in g['draw'][:missing]]
    g['draw'] = g['draw'][missing:]
    g['hand'].extend(fresh)
    if g['sort'] == 'rank':
        g['hand'].sort(key=lambda c: (-c['rank'], c['suit']))
    elif g['sort'] == 'suit':
        g['hand'].sort(key=lambda c: (c['suit'], -c['rank']))


def open_show(g, choice):
    if choice == 'road' and g['road']:
        g['money'] += g['road']
        g['charge'] = RULES['charge']
        g['skips'] += 1
        g['stage'] += 1
        _poster(g)
        return
    if choice == 'high' and g['invite']:
        g.update(target=g['invite'], prize=g['prize'] + 6, high=True)
    elif choice != 'normal':
        raise ValueError('本场没有这份邀约')
    props, ids, boss, troupe = g['props'], g['masks'], g['boss'], g['troupe']
    plays = 4 + ('ticket' in props) + ('opener' in ids) + (troupe == 'solo') - (boss == 'bell')
    swaps = 3 + ('key' in props) + (troupe == 'star') + 2 * ('oar' in ids) - ('opener' in ids)
    swaps -= (g['difficulty'] == 'gala') + (troupe == 'solo')
    size = 8 + ('fan' in props) + 2 * ('kite' in ids) - (troupe == 'solo') - 2 * (boss == 'mist')
    draw = [c['id'] for c in g['deck']]
    rng = rng_for(g, 'deal')
    rng.shuffle(draw)
    g.update(phase='show', draw=draw, hand=[], plays=plays, discards=1 if boss == 'cold' else swaps,
             hsize=size, lamp=-1 if boss == 'dark' else rng.randrange(4),
             charge=min(RULES['charge'], g['charge'] + ('echojar' in props)))
    if troupe == 'dual':
        g['turned'] = []
    _deal(g)


def can_flip(g, key):
    return (g['phase'] == 'show' and key in DUALS and key in g['masks']
            and key not in g.get('turned', []))


def flip(g, key):
    if not can_flip(g, key):
        raise ValueError('只能翻转本场还没翻过的双面戏面')
    g['turned'].append(key)
    if key in g['night']:
        g['night'].remove(key)
    else:
        g['night'].append(key)


def start(seed, troupe, difficulty, mode):
    if troupe not in TROUPES or difficulty not in DIFFICULTY:
        raise ValueError('剧团或难度不存在')
    cards = [dict(id=1 + s * 13 + r - 2, suit=s, rank=r,
                  mark='wild' if troupe == 'silk' and r == 2 else '')
             for s in range(4) for r in range(2, 15)]
    enhanced = {'twins': 'pair', 'star': 'straight'}.get(troupe)
    levels = {k: 1 + (k == enhanced) for k in HANDS}
    g = dict(seed=seed, troupe=troupe, difficulty=difficulty, mode=mode,
             deck=cards, serial=len(cards), seats=RULES['seats'], masks=[TROUPES[troupe][1]],
             finish={}, growth={}, props=[], levels=levels, counts=dict.fromkeys(HANDS, 0),
             sort='rank', won=False, stage=0, clears=0, skips=0, money=TROUPES[troupe][3] + 4 * (difficulty == 'rehearse'),
             charge=2 if troupe == 'light' else 1, best=0, total=0, previous='', last=None, payout=None)
    if troupe == 'dual':
        g['night'] = []
    _poster(g)
    open_show(g, 'normal')
    return g


def _pay(g):
    ids = g['masks']
    boosted = 'cash' in g['props']
    interest = min(8 if boosted else 5, g['money'] // (4 if boosted else 5))
    rows = dict(演出费=g['prize'], 剩余出牌=g['plays'], 利息=interest)
    if 'bell' in ids:
        rows['铜铃'] = 4
    if 'bank' in ids:
        rows['金库'] = min(8, g['money'] // 6)
    if 'mint' in ids:
        rows['铸币师'] = 2 * g['discards']
    if 'courier' in ids and g['stage'] % 3 == 1:
        rows['夜邮'] = 10 if g['high'] else 3
    g['payout'] = rows
    g['money'] += sum(rows.values())
    if 'hat' in ids:
        g['levels'][g['previous']] += 1
    if 'artist' in ids and g['stage'] % 3 == 2:
        for key in ids:
            if key not in g['finish']:
                g['finish'][key] = 'gold'
                break
    grow(g, 'clock')
    g['clears'] += 1
    if g['stage'] + 1 == len(TARGETS) * 3:
        g.update(phase='clear', won=True)
    else:
        stock(g)


def max_play(g):
    return 4 if g['boss'] == 'letter' else RULES['select']


def can_lead(g, key):
    return g['charge'] > 0 and g['boss'] != 'solo' and key in g['masks'] and MASKS[key]['lead']


def _check_cards(g, cards):
    if g['phase'] != 'show':
        raise ValueError('演出还没开始')
    if not cards or len(set(cards)) != len(cards) or len(cards) > RULES['select']:
        raise ValueError('请选择 1 到 5 张不同的牌')
    if not set(cards).issubset(c['id'] for c in g['hand']):
        raise ValueError('只能使用当前手牌')


def preview(g, cards, lead='', details=True):
    _check_cards(g, cards)
    if len(cards) > max_play(g):
        raise ValueError('短笺首演一次只能出四张牌')
    if lead and not can_lead(g, lead):
        raise ValueError('无法使用这张戏面领演')
    result = evaluate(g, cards, lead, details)
    projected = g['score'] + result['points']
    result['passes'] = projected >= g['target']
    if details:
        result['gap'] = max(0, g['target'] - projected)
        result['progress'] = min(1000, projected * 1000 // g['target'])
    return result


def compare(g, cards, lead=''):
    """只切换一张尚可翻转的戏面，其他条件不变。所有结果走同一个计分入口。"""
    result = preview(g, cards, lead)
    if g['troupe'] == 'dual':
        result['flips'] = {}
        for key in g['masks']:
            if can_flip(g, key):
                trial = dict(g, night=g['night'].copy(), turned=g['turned'].copy())
                flip(trial, key)
                value = preview(trial, cards, lead, details=False)
                result['flips'][key] = dict(points=value['points'], passes=value['passes'])
    return result


def _remove(g, cards, step):
    g['hand'] = [c for c in g['hand'] if c['id'] not in cards]
    if g['lamp'] >= 0:
        g['lamp'] = (g['lamp'] + step) % 4


def play(g, cards, lead=''):
    result = preview(g, cards, lead)
    hand = result['hand']
    g['score'] += result['points']
    g['total'] += result['points']
    g['best'] = max(g['best'], result['points'])
    g['counts'][hand] += 1
    g['played'].append(hand)
    g['money'] += result['income']
    g['plays'] -= 1
    g.update(previous=hand, growth=result['growth'].copy(), charge=result['charge'],
             soloed=g['soloed'] or len(cards) == 1, last=result)
    result['shown'] = [c.copy() for c in g['hand'] if c['id'] in cards]
    for card in g['deck']:
        if card['id'] in result['cards'] and card['mark'] == 'glass' and g['boss'] != 'paper':
            card['mark'] = ''
    _remove(g, cards, 1)
    if g['score'] >= g['target']:
        g.update(hand=[], draw=[])
        _pay(g)
    elif not g['plays'] or not (g['hand'] or g['draw']):
        g.update(phase='end')
    else:
        _deal(g)


def discard(g, cards):
    _check_cards(g, cards)
    if not g['discards']:
        raise ValueError('本场弃牌次数已用完')
    if len(cards) == len(g['hand']) and not g['draw']:
        raise ValueError('牌库已空，至少留一张手牌')
    grow(g, 'china')
    grow(g, 'mushroom', sum(face(c) and c['id'] in cards for c in g['hand']))
    if 'joker' in g['masks'] and not g['swapped']:
        g['money'] += len(cards)
    g['swapped'] += 1
    g['discards'] -= 1
    _remove(g, cards, 2 if 'oar' in g['masks'] else -1)
    _deal(g)


def next_poster(g):
    g['stage'] += 1
    _poster(g)


def reorder(g, kind, order):
    if kind == 'mask':
        if sorted(order) != sorted(g['masks']):
            raise ValueError('只能调整现有戏面的次序')
        g['masks'] = order.copy()
    elif kind == 'card' and g['phase'] == 'show':
        by_id = {c['id']: c for c in g['hand']}
        if sorted(order) != sorted(by_id):
            raise ValueError('只能调整本手牌的次序')
        g['hand'] = [by_id[i] for i in order]
        g['sort'] = 'manual'
    else:
        raise ValueError('当前不能调整这些牌')


def arrange(g, mode):
    if mode not in ('rank', 'suit'):
        raise ValueError('未知排序方式')
    g['sort'] = mode
    _deal(g)
