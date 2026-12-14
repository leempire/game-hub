"""奇面剧场试玩。选择器仅读取玩家手牌、公开能力与结算预演，不看牌堆和未来商品。"""
import argparse
from collections import Counter
from itertools import combinations
from multiprocessing import Pool
from pathlib import Path
from statistics import median
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'server'))

from app.game import masque
from app.game.masque import shop, tour
from app.game.masque.masks import MASKS
from app.game.masque.poker import classify, sealed
from app.game.masque.scoring import evaluate

CAST = ['light', 'twins', 'silk', 'star', 'coin', 'solo', 'dual']


def candidates(g):
    limit = tour.max_play(g)
    hand = g['hand']
    # 先选有机会组合的牌，保留一组带杂牌的打法。不会枚举拖动手牌的排列。
    for n in range(1, min(limit, len(hand)) + 1):
        for group in combinations(hand, n):
            if n in (2, 3) and len({c['rank'] for c in group}) > 1:
                continue
            if n >= 4 and len(classify(group, g['masks'])[1]) < n:
                if group != tuple(hand[:n]):
                    continue
            yield [c['id'] for c in group]


def choose(g):
    options = []
    for cards in candidates(g):
        r = evaluate(g, cards, details=False)
        options.append((r['points'], cards, r['hand']))
    options.sort(reverse=True)
    best, cards, key = options[0]
    if best >= g['target'] - g['score']:
        return best, cards, '', key
    lead = ''
    for k in g['masks']:
        if not tour.can_lead(g, k):
            continue
        for _, hand, kind in options[:3]:
            value = evaluate(g, hand, k, details=False)['points']
            if value > best:
                best, cards, lead, key = value, hand, k, kind
    return best, cards, lead, key


def swap(g):
    hand = g['hand']
    ranks = Counter(c['rank'] for c in hand)
    if g['troupe'] == 'star' and g['levels']['straight'] >= g['levels']['flush']:
        # 保留最接近顺子的不同点数。允许 A 作低位，拱桥在场时多看一个点。
        span = 5 + ('bridge' in g['masks'])
        windows = []
        for first in range(1, 16 - span):
            kept = {}
            for c in hand:
                rank = 1 if first == 1 and c['rank'] == 14 else c['rank']
                if first <= rank < first + span and not sealed(c, g['boss']):
                    kept.setdefault(rank, c['id'])
            windows.append((len(kept), sum(kept), list(kept.values())))
        kept = max(windows)[2]
        dropped = [c['id'] for c in reversed(hand) if c['id'] not in kept]
    elif g['troupe'] == 'silk' or g['levels']['flush'] > 1 or 'tide' in g['masks']:
        suits = Counter(c['suit'] for c in hand if c['mark'] != 'wild')
        suit = suits.most_common(1)[0][0] if suits else 0
        dropped = [c['id'] for c in hand if c['suit'] != suit and c['mark'] != 'wild']
    else:
        dropped = [c['id'] for c in reversed(hand) if ranks[c['rank']] == 1 or sealed(c, g['boss'])]
    return dropped[:min(len(hand) - 1, 5)]


def act(g):
    points, cards, lead, _ = choose(g)
    need = g['target'] - g['score']
    if points < need and g['troupe'] == 'dual':
        # 只比较当前手牌，每次试翻一张，再从新的公开局面开始决策。
        options = []
        for key in g['masks']:
            if tour.can_flip(g, key):
                trial = dict(g, turned=g['turned'].copy(), night=g['night'].copy())
                tour.flip(trial, key)
                options.append((choose(trial)[0], key))
        if options:
            best, key = max(options)
            if best >= need or best * 100 >= points * 115 and best > points:
                return 'flip', dict(key=key)
    if points * 100 < need * 56 and g['discards']:
        dropped = swap(g)
        if dropped:
            return 'discard', dict(cards=dropped)
    return 'play', dict(cards=cards, lead=lead)


def mask_weight(g, k):
    value = 6 + MASKS[k]['rarity'] * 3
    if k in ('lyric', 'hourglass', 'inventor', 'leopard', 'strings'):
        return 22
    if k in ('latch', 'plume', 'daybreak', 'medusa', 'canopy', 'brocade'):
        return 14
    if k in ('anchor', 'dragon', 'sphinx', 'eagle', 'captain', 'cage', 'shadow', 'pearl', 'clock'):
        return 23
    if k in ('tide', 'river', 'paint', 'serpent', 'tiger') and g['troupe'] == 'silk':
        return 19
    if k in ('bridge', 'stitch', 'rain', 'compass', 'star') and g['troupe'] == 'star':
        return 21
    if k in ('maze', 'owl', 'monolog', 'twilight', 'frost') and g['troupe'] == 'solo':
        return 22
    if k in ('bud', 'bloom', 'flute', 'mask', 'chime', 'grain', 'tall', 'kite', 'thorn', 'china', 'map',
             'stitch', 'shell', 'return', 'beetle', 'owl', 'ram', 'coal', 'maze', 'duet', 'hat'):
        return 15
    if k in ('castle', 'bull', 'mirror', 'lotus', 'wheel', 'crane', 'stag'):
        return 5
    return value if MASKS[k]['kind'] not in ('cash', 'skill') else 2


def shop_action(g):
    pack = g['pack']
    listings = pack['items'] if pack else g['offers']
    choices = []
    for i, raw in enumerate(listings):
        item = shop.offer(g, raw)
        if not item:
            continue
        key, kind = item['key'], item['kind']
        target, sell = None, None
        if kind == 'mask' and key in g['masks']:
            continue
        if item['blocked'] and not (kind == 'mask' and len(g['masks']) == g['seats']):
            continue
        if kind == 'mask':
            utility = mask_weight(g, key) + 3 * bool(item['foil'])
            if len(g['masks']) == g['seats']:
                sell = min(g['masks'], key=lambda k: mask_weight(g, k) + 4 * (k in g['finish']))
                if utility <= mask_weight(g, sell) + 4 * (sell in g['finish']):
                    continue
                if g['money'] + shop.price_to_sell(g, sell) < item['price']:
                    continue
        elif kind == 'prop':
            utility = 20 if key in ('box', 'ticket', 'fan', 'echojar') else 8
        elif kind == 'level':
            top = max(g['counts'], key=g['counts'].get)
            utility = 18 if key == top else 9 if g['counts'][key] else 1
        elif kind == 'pack':
            utility = 10 if key in ('suite', 'gilt') else 7
        elif kind == 'tool':
            if key not in ('ink', 'silk', 'wild', 'echo', 'moon', 'copy'):
                continue
            targets = [c for c in g['deck'] if not c['mark']]
            if not targets:
                continue
            target = max(targets, key=lambda c: c['rank'])['id']
            utility = 4
        else:
            target = next((k for k in g['masks'] if k not in g['finish']), None)
            if not target:
                continue
            utility = 15
        if utility >= 6 or pack:
            choices.append((utility, i, target, sell))
    if choices:
        _, i, target, sell = max(choices)
        if sell:
            return 'sell', dict(key=sell)
        return 'buy', dict(index=i, target=target)
    if pack:
        return 'pass', {}
    if g['money'] >= shop.refresh_cost(g) + 8 and g['roll'] < 3:
        return 'refresh', {}
    if 'anchor' in g['masks'] and g['masks'][-1] != 'anchor':
        return 'reorder', dict(kind='mask', order=[k for k in g['masks'] if k != 'anchor'] + ['anchor'])
    return 'next', {}


def casual_shop(g):
    # 初学者对照，优先刚用过的牌型，顺次填满空席，只在富余时买工具。不预测连锁和商店。
    if g['pack']:
        return 'pass', {}
    for i, raw in enumerate(g['offers']):
        item = shop.offer(g, raw)
        if not item or item['blocked'] or item['target']:
            continue
        kind, key = item['kind'], item['key']
        if kind in ('mask', 'prop') or kind == 'level' and g['counts'][key] >= 1:
            return 'buy', dict(index=i)
    return 'next', {}


def simulate(args):
    seed, troupe, difficulty, casual = args
    data = dict(revision=0, run=None, book=masque.empty_book())
    masque.apply(data, 'start', dict(seed=seed, troupe=troupe, difficulty=difficulty, mode='seed'))
    g = data['run']
    for _ in range(540):
        phase = g['phase']
        if phase in ('end', 'clear'):
            return troupe, g['clears'], g['best'], seed
        if phase == 'show':
            op, move = act(g)
        elif phase == 'poster':
            op, move = 'enter', dict(choice='normal')
        else:
            op, move = casual_shop(g) if casual else shop_action(g)
        masque.apply(data, op, move)
    raise RuntimeError((seed, phase, g['stage']))


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('-n', type=int, default=8, help='每个剧团测试多少个种子')
    p.add_argument('-d', default='tour', choices=['tour', 'rehearse', 'gala'])
    p.add_argument('-j', type=int, default=6)
    p.add_argument('--casual', action='store_true')
    p.add_argument('--troupe', choices=CAST)
    args = p.parse_args()
    if args.troupe:
        CAST = [args.troupe]
    cases = [('B%03d' % i, troupe, args.d, args.casual) for i in range(args.n) for troupe in CAST]
    with Pool(args.j) as pool:
        results = pool.map(simulate, cases)
    for key in CAST:
        sample = [(v, best, seed) for t, v, best, seed in results if t == key]
        passed = [seed for v, _, seed in sample if v == 18]
        print(key, f'{len(passed)}/{len(sample)}', '中位场次', median(v for v, _, _ in sample),
              '单手峰值', max(best for _, best, _ in sample), '通关种子', passed[:3])
    print('各场通过', [sum(v >= i for _, v, _, _ in results) for i in range(1, 19)])
    print('总数', len(results))
