"""最优牌型与计分牌。先定组合，保留手牌顺序用于逐张触发。"""

from collections import Counter
from itertools import combinations

from .catalog import RULES, SUITS, RANKS


def points(c):
    return RULES['cardPoints'][c['rank']]


def title(c):
    return SUITS[c['suit']] + RANKS[c['rank']]


def face(c):
    return 11 <= c['rank'] <= 13


def sealed(c, boss):
    return boss == f"suit{c['suit']}" or (boss == 'quiet' and face(c))


def lit(c, lamp):
    return lamp >= 0 and (c['suit'] == lamp or c['mark'] == 'wild')


def _flush(cards, paint):
    group = 2 if paint else 4
    return len({c['suit'] % group for c in cards if c['mark'] != 'wild'}) <= 1


def _straight(cards, bridge):
    ranks = {c['rank'] for c in cards}
    if len(ranks) != len(cards):
        return False
    width = len(ranks) - 1 + bridge
    if max(ranks) - min(ranks) <= width:
        return True
    return 14 in ranks and max(ranks - {14}) - 1 <= width


def classify(cards, ids):
    counts = Counter(c['rank'] for c in cards)
    shape = sorted(counts.values(), reverse=True)
    size = 4 if 'stitch' in ids else 5
    paint, bridge = 'paint' in ids, 'bridge' in ids
    if shape[0] == 5:
        return ('crown' if _flush(cards, paint) else 'five'), cards
    if shape == [3, 2] and _flush(cards, paint):
        return 'palace', cards

    # 四张变奏时优先选计分牌多、点数高的组合，同分按手牌顺序。
    flush = straight = None
    if len(cards) >= size:
        combos = [cards]
        if size == 4 and len(cards) == 5:
            combos.extend(sorted(combinations(cards, size),
                                 key=lambda hand: sum(c['rank'] for c in hand), reverse=True))
        for hand in combos:
            uniform, chain = _flush(hand, paint), _straight(hand, bridge)
            if uniform and chain:
                return 'run', list(hand)
            if uniform and not flush:
                flush = hand
            if chain and not straight:
                straight = hand
    if shape[0] == 4:
        return 'four', [c for c in cards if counts[c['rank']] == 4]
    if shape == [3, 2]:
        return 'house', cards
    if flush:
        return 'flush', list(flush)
    if straight:
        return 'straight', list(straight)
    if shape[0] == 3:
        return 'trips', [c for c in cards if counts[c['rank']] == 3]
    if shape[0] == 2:
        return ('double' if shape.count(2) == 2 else 'pair'), [c for c in cards if counts[c['rank']] == 2]
    return 'high', [max(cards, key=lambda c: c['rank'])]


FLUSHES = {'flush', 'run', 'palace', 'crown'}
