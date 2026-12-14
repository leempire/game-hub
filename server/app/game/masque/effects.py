"""每个加成以 (底分，整数加倍率，百分比乘倍率) 表示，外层负责有序结算。"""
from .masks import DUALS, MASKS
from .poker import FLUSHES, face, lit, points

NONE = (0, 0, 100)
# (每层底分，每层倍率，起始乘数，每层增加的乘数)
GROWTH = {
    'bud': (3, 0, 100, 0), 'bloom': (0, 1, 100, 0), 'frost': (10, 0, 100, 0),
    'mushroom': (0, 2, 100, 0), 'clock': (0, 0, 115, 15), 'china': (5, 0, 100, 0),
    'coral': (0, 3, 100, 0), 'letter': (0, 6, 100, 0), 'pearl': (0, 0, 120, 16),
    'newt': (0, 2, 100, 0), 'gecko': (12, 0, 100, 0), 'goat': (0, 2, 100, 0),
    'thorn': (0, 0, 110, 24), 'whale': (13, 1, 100, 0), 'grain': (0, 2, 100, 0),
    'morph': (0, 0, 125, 35),
}


def grown(key, layers):
    c, m, f, x = GROWTH[key]
    return c * layers, m * layers, f + x * layers


def grow(g, key, n=1):
    if key in g['masks'] and n:
        g['growth'][key] = g['growth'].get(key, 0) + n


def actors(ids, lead):
    """按舞台位置只展开一次。替身和山谷没有领演资格，不会相互递归。"""
    for index, key in enumerate(ids):
        effect = key
        if key == 'shadow' and index + 1 < len(ids):
            effect = ids[index + 1]
        if key == 'echo':
            effect = ids[0]
        if MASKS[effect]['lead']:
            yield index, key, effect, False
            if lead == key:
                yield index, key, effect, True


_CARD = {
    'rose': (0, (0, 4, 100)), 'raven': (1, (22, 0, 100)),
    'sun': (2, (9, 2, 100)), 'clover': (3, (0, 0, 128)),
    'fox': (0, (0, 2, 100)), 'panther': (1, (12, 0, 100)),
}
_RANK = {
    'falcon': ((11,), (32, 3, 100)), 'swan': ((12,), (0, 8, 100)),
    'lion': ((13,), (0, 0, 145)), 'unicorn': ((14,), (22, 4, 100)),
    'fish': ((2,), (28, 5, 100)), 'stone': ((4, 8), (36, 0, 100)),
    'puff': ((5, 10), (0, 5, 100)), 'dahlia': ((6,), (0, 3, 140)),
    'knight': ((2, 4, 6, 8, 10), (0, 3, 100)), 'gazelle': ((3, 5, 7, 9, 14), (9, 2, 100)),
}


def on_card(key, card, prev, light, g):
    r, s = card['rank'], card['suit']
    if key in DUALS:
        night = key in g['night']
        if key == 'plume':
            if night and r >= 12:
                return 0, 5, 100
            if not night and 9 <= r <= 11:
                return 15, 3, 100
        if key == 'brocade' and prev and (prev['rank'] == r) == night:
            return (0, 0, 145) if night else (12, 2, 100)
        if key == 'honey':
            if night and card['mark']:
                return 9, 0, 128
            if not night and r % 3 == 0:
                return 0, 5, 100
        if key == 'martin' and prev and (r < prev['rank'] if night else r > prev['rank']):
            return 0, 0, 129
        return NONE
    if key in _CARD:
        suit, effect = _CARD[key]
        card_suit = s % 2 if key in ('fox', 'panther') else s
        if card_suit == suit or card['mark'] == 'wild':
            return effect
    if key in _RANK and r in _RANK[key][0]:
        return _RANK[key][1]
    if key == 'lantern' and light:
        return 10, 3, 100
    if key == 'wings' and prev and prev['suit'] % 2 != s % 2:
        return 0, 5, 100
    if key == 'tiger' and prev and prev['suit'] == s:
        return 0, 0, 122
    if key == 'glass' and card['mark'] == 'wild':
        return 0, 0, 155
    if key == 'cat' and r == 3:
        return 0, g['hsize'], 100
    if key == 'hare' and r == 9:
        return 0, g['plays'] * 2, 100
    return NONE


def hold(key, card, low, lamp, night=False):
    r = card['rank']
    if key == 'canopy' and (card['suit'] % 2 == int(night) or card['mark'] == 'wild'):
        return (0, 0, 118) if night else (16, 0, 100)
    if key == 'medusa':
        if night and r >= 11:
            return 24, 0, 100
        if not night and 7 <= r <= 9:
            return 0, 6, 100
    if key == 'queen' and r == 12:
        return 0, 7, 100
    if key == 'bear' and card is low:
        return 9 * points(card), 0, 100
    if key == 'wine' and r <= 5:
        return 0, 3, 100
    if key == 'heart' and (card['suit'] == 0 or card['mark'] == 'wild'):
        return 18, 0, 100
    if key == 'spark' and lit(card, lamp):
        return 0, 0, 120
    if key == 'lock' and card['mark']:
        return 0, 6, 100
    return NONE


def extra(key, card, i, count, first_lit, light, final, night=False):
    if key == 'pulse':
        return (2 if night else 1) if i % 2 == int(night) else 0
    if key == 'phoenix' and first_lit:
        return 2
    if key == 'frog' and card['rank'] == 7:
        return 2
    if key == 'violet' and card['rank'] <= 5:
        return 1
    if key == 'prince' and face(card):
        return 1
    if key == 'gong' and i == 0:
        return 1
    if key == 'tail' and i == count - 1:
        return 1
    if key == 'drum' and i % 2 == 1:
        return 1
    if key == 'alarm' and final:
        return 2
    if key == 'stamp' and card['mark']:
        return 1
    if key == 'twilight' and count == 1:
        return 2
    if key == 'comet' and light:
        return 2
    return 0


def finale(key, seat, g, hand, cards, held, size, lead, growth):
    ids = g['masks']
    n = len(cards)
    ranks = [c['rank'] for c in cards]
    suits = [c['suit'] for c in cards]
    reds = sum(s % 2 == 0 for s in suits)
    same = max(map(ranks.count, ranks), default=0)
    if key in DUALS:
        night = key in g['night']
        if key == 'daybreak':
            if night:
                return (14, 8, 100) if 1 <= n <= 2 else NONE
            return 9 * n, n, 100
        if key == 'pride':
            if night:
                return (0, 0, 260) if same >= 3 else NONE
            return (0, 0, 240) if sum(ranks.count(r) >= 2 for r in set(ranks)) >= 2 else NONE
        if key == 'latch':
            if night:
                return 15 * g['swapped'], 3 * g['swapped'], 100
            return 0, 3 * g['discards'], 100
        if key == 'orchard':
            lights = any(lit(c, g['lamp']) for c in cards)
            if night:
                return NONE if lights else (0, 9, 100)
            return (16 * n, 0, 100) if lights else NONE
        if key == 'leopard':
            if night:
                return (0, 0, 210) if len(set(ranks)) == 1 else NONE
            return (0, 0, 200) if len(set(ranks)) == n >= 3 else NONE
        if key == 'strings':
            if night and seat == len(ids) - 1:
                return 0, 0, 100 + 32 * seat
            if not night and seat == 0:
                return 0, 5 * (len(ids) - 1), 100
        if key == 'inventor':
            if night:
                return 0, 0, 100 + 45 * len(g['night'])
            return 0, 9 * sum(k in DUALS and k not in g['night'] for k in ids), 100
        if key == 'hourglass':
            if night:
                return 0, 0, 100 + 75 * len(g['played'])
            return (0, 6, 100) if g['played'] else (0, 0, 260)
        if key == 'lyric':
            if night:
                return 0, 0, 400 if lead and lead != key else 180
            return 0, 0, 190 if lead else 340
        return NONE
    if key in GROWTH:
        return grown(key, growth.get(key, 0))
    if key == 'macaw' and len(set(suits)) >= 3:
        return 0, 0, 190
    if key == 'serpent' and n >= 3 and len(set(suits[:3])) == 1:
        return 0, 0, 210
    if key == 'eclipse' and n and n == reds * 2:
        return 55, 9, 100
    if key == 'river':
        return (0, 9, 100) if hand in FLUSHES else (16, 0, 100)
    if key == 'ram':
        return 0, (4 - len(set(suits))) * 4, 100
    if key == 'chime':
        return 0, min(18, g['money'] // 3), 100
    if key == 'octo' and 8 in ranks:
        return 0, 2 * len(held), 100
    if key == 'stag' and len({r for r in ranks if r >= 10}) >= 3:
        return 0, 0, 250
    if key == 'monolog' and hand == 'high':
        return 24, 5, 100
    if key == 'duet' and same >= 2:
        return 0, 5, 100
    if key == 'double' and hand in ('double', 'house', 'palace'):
        return 0, 0, 230
    if key == 'trident' and same >= 3:
        return 65, 9, 100
    if key == 'tide' and hand in FLUSHES:
        return 0, 0, 200
    if key == 'castle' and hand in ('house', 'palace'):
        return 0, 0, 320
    if key == 'bull' and same >= 4:
        return 0, 0, 500
    if key == 'rain' and hand in ('straight', 'run'):
        return 0, 0, 260
    if key == 'star' and n == 5:
        return 50, 0, 100
    if key == 'puffin' and size == 2:
        return 0, 8, 100
    if key == 'beetle':
        return 0, (size - n) * 4, 100
    if key == 'maze' and hand == g['previous']:
        return 0, 0, 210
    if key == 'chameleon' and hand not in g['played']:
        return 0, 10, 100
    if key == 'crane' and n == 3 and not any(map(face, cards)):
        return 0, 0, 270
    if key == 'owl':
        return 0, g['levels'][hand] * 3, 100
    if key == 'tall':
        return 11 * len(held), 0, 100
    if key == 'mute' and not any(map(face, held)):
        return 0, 12, 100
    if key == 'lotus':
        return 0, 4 * (g['seats'] - len(ids)), 100
    if key == 'mirror' and 0 < seat < len(ids) - 1:
        if MASKS[ids[seat - 1]]['rarity'] == MASKS[ids[seat + 1]]['rarity']:
            return 0, 0, 220
    if key == 'flute':
        return (0, 15, 100) if seat == 0 else (20, 0, 100)
    if key == 'anchor':
        return (0, 0, 180) if seat == len(ids) - 1 else (0, 5, 100)
    if key == 'fan':
        common = sum(MASKS[k]['rarity'] == 0 for k in ids)
        return 18 * common, 2 * common, 100
    if key == 'cage':
        return 0, 0, 100 + 50 * len({MASKS[k]['rarity'] for k in ids})
    if key == 'hem':
        return 0, 8 * len(g['finish']), 100
    if key == 'wheel' and seat == len(g['played']):
        return 0, 0, 350
    if key == 'coal':
        return 0, 6, 100
    if key == 'mask':
        return 48, 0, 100
    if key == 'map':
        return 0, g['discards'] * 4, 100
    if key == 'rope' and not g['discards']:
        return 0, 0, 230
    if key == 'captain' and not g['played']:
        return 0, 0, 225
    if key == 'curtain' and g['plays'] == 1:
        return 0, 0, 360
    if key == 'return' and lead:
        return 0, 14, 100
    if key == 'shell':
        return 0, 0, 100 + 45 * g['charge']
    if key == 'ring':
        return 0, 5 * sum(bool(c['mark']) for c in cards), 100
    if key == 'guide':
        return 18 * (g['stage'] // 3 + 1), 0, 100
    if key == 'torch' and suits.count(g['lamp']) >= 2:
        return 0, 0, 230
    if key == 'compass' and n >= 3 and len(set(ranks)) == n:
        if ranks == sorted(ranks) or ranks == sorted(ranks, reverse=True):
            return 0, 0, 200
    if key == 'eagle':
        return 0, 0, 250 if g['stage'] % 3 == 2 else 175
    if key == 'dragon':
        return 0, 0, 300 if g['money'] >= 24 else 200
    if key == 'sphinx':
        return 0, 0, 400 if g['levels'][hand] >= 6 else 200
    return NONE
