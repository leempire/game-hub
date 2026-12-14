"""剧场散场后的夜市。每间商店、每次刷新和拆包使用独立的随机流。"""
import random

from .catalog import FINISHES, HANDS, MARKS, PACKS, PROPS, RULES, TOOLS
from .effects import grow
from .masks import DUALS, MASKS

# 各稀有度的总权重与该类戏面的数量无关。
WEIGHTS = (55, 32, 11, 2)


def rng_for(g, channel):
    return random.Random(f"{g['seed']}/{g['stage']}/{channel}")


def price_to_sell(g, key):
    return ((12 if key == 'loan' else MASKS[key]['price'] // 2)
            + 4 * ('jeweler' in g['masks']) + 2 * (key in g['finish']))


def refresh_cost(g):
    free = int('pass' in g['props']) + ('cashier' in g['masks'])
    return 0 if g['roll'] < free else 3 + g['roll'] - free


def _cast(g, rng, count, *, premium=False):
    options = [[] for _ in WEIGHTS]
    double = [[] for _ in WEIGHTS]
    for k, v in MASKS.items():
        if k not in g['masks']:
            pool = double if k in DUALS else options
            pool[v['rarity']].append(k)
    result = []
    for i in range(count):
        weights = list(WEIGHTS)
        if premium and not i:
            weights[0] = 0
        pool = double if not i and g['troupe'] == 'dual' else options
        tier = rng.choices(range(4), [w if pool[j] else 0 for j, w in enumerate(weights)])[0]
        k = rng.choice(pool[tier])
        pool[tier].remove(k)
        foil = rng.choices(['', *FINISHES], [84, 7, 6, 3])[0]
        result.append(dict(kind='mask', key=k, foil=foil,
                           price=MASKS[k]['price'] + 2 * bool(foil)))
    return result


def _scores(g):
    return [k for k in HANDS if k not in ('five', 'palace', 'crown') or g['counts'][k]]


def stock(g):
    rng = rng_for(g, f"shop{g['roll']}")
    goods = _cast(g, rng, 3)
    tune = rng.choice(_scores(g))
    # 每站首演后的初始商店有一份演出过的曲谱，使专精流派有可靠来源。
    if g['roll'] == 0 and (g['stage'] % 3 == 2 or rng.random() < 0.45):
        tune = g['previous']
    goods.append(dict(kind='level', key=tune, price=3, levels=1))
    tool = rng.choice(list(TOOLS))
    goods.append(dict(kind='tool', key=tool, price=TOOLS[tool][2]))
    pack = rng.choice(list(PACKS) if g['masks'] else list(PACKS)[:-1])
    goods.append(dict(kind='pack', key=pack, price=PACKS[pack][2]))
    props = [k for k in PROPS if k not in g['props']]
    if props:
        key = rng.choice(props)
        goods.append(dict(kind='prop', key=key, price=PROPS[key][2]))
    else:
        goods.append(dict(kind='level', key=g['previous'], price=3, levels=1))
    g.update(offers=goods, pack=None, phase='store')


def _open(g, key):
    rng = rng_for(g, f"pack{g['roll']}")
    if key == 'gallery':
        items = _cast(g, rng, 3, premium=True)
    elif key == 'suite':
        keys = rng.sample(_scores(g), 4)
        if g['previous'] not in keys:
            keys[0] = g['previous']
        items = [dict(kind='level', key=k, levels=2) for k in keys]
    elif key == 'gilt':
        foil = rng.choices(list(FINISHES), [4, 4, 2])[0]
        items = [dict(kind='finish', key=foil)]
    else:
        items = [dict(kind='tool', key=k) for k in rng.sample(list(TOOLS), 4)]
    g['pack'] = dict(key=key, items=[dict(item, price=0) for item in items])


def offer(g, item):
    if not item:
        return None
    key, kind, cost = item['key'], item['kind'], item['price']
    blocked = ''
    target = ''
    out = item.copy()
    targets = []
    if kind == 'mask':
        if key in g['masks']:
            blocked = '已有这张戏面'
        elif len(g['masks']) >= g['seats']:
            blocked = '席位已满，可先卖出戏面'
        if cost and 'case' in g['props']:
            cost = max(1, cost - 2)
    elif kind == 'level':
        if cost and 'book' in g['masks']:
            cost = 1
        if 'pen' in g['props']:
            out['levels'] *= 2
    elif kind == 'tool':
        target = 'card'
        targets = [c['id'] for c in g['deck'] if _eligible(key, c)]
        if not targets:
            blocked = '已经没有可改的牌'
        if key == 'cut' and len(g['deck']) <= RULES['deckMin']:
            blocked = '牌库已达下限'
        if key == 'copy' and len(g['deck']) >= RULES['deckMax']:
            blocked = '牌库已达上限'
    elif kind == 'finish':
        target = 'mask'
        targets = [k for k in g['masks'] if g['finish'].get(k) != key]
        if not targets:
            blocked = '没有可加饰的戏面'
    if (kind == 'finish' or key == 'gilt') and not g['masks']:
        blocked = '需有一张戏面'
    if not blocked and g['money'] < cost:
        blocked = f'还差 {cost - g["money"]} 金币'
    return dict(out, price=cost, target=target, targets=targets, blocked=blocked)


def _eligible(key, card):
    if key in MARKS:
        return card['mark'] != key
    return not key.startswith('dye') or card['suit'] != int(key[-1])


def _alter(g, key, target):
    card = next((c for c in g['deck'] if c['id'] == target), None)
    if card is None:
        raise ValueError('请先选择一张普通牌')
    if key == 'copy':
        g['serial'] += 1
        g['deck'].append(dict(card, id=g['serial']))
    elif key == 'cut':
        g['deck'].remove(card)
    elif key == 'rise':
        card['rank'] = 2 if card['rank'] == 14 else card['rank'] + 1
    elif key in MARKS:
        card['mark'] = key
    else:
        suit = int(key[-1])
        card['suit'] = suit


def purchase(g, index, target=None):
    pack = g['pack']
    items = pack['items'] if pack else g['offers']
    if not 0 <= index < len(items) or not items[index]:
        raise ValueError('商品已售出或不存在')
    item = offer(g, items[index])
    if item['blocked']:
        raise ValueError(item['blocked'])
    key, kind = item['key'], item['kind']
    if not item['target'] and target is not None:
        raise ValueError('此商品无需选择目标')
    if item['target'] and target not in item['targets']:
        raise ValueError('请选择有效目标')
    if kind == 'tool':
        _alter(g, key, target)
    elif kind == 'mask':
        g['masks'].append(key)
        if item['foil']:
            g['finish'][key] = item['foil']
    elif kind == 'level':
        g['levels'][key] += item['levels']
        grow(g, 'letter')
    elif kind == 'prop':
        g['props'].append(key)
        if key == 'box':
            g['seats'] += 1
    elif kind == 'finish':
        if target not in g['masks']:
            raise ValueError('请选择要加饰的戏面')
        if g['finish'].get(target) == key:
            raise ValueError('已有相同加饰')
        g['finish'][target] = key
    elif kind == 'pack':
        _open(g, key)
    g['money'] -= item['price']
    if pack:
        g['pack'] = None
    else:
        items[index] = None


def sell(g, key):
    if key not in g['masks']:
        raise ValueError('没有这张戏面')
    g['money'] += price_to_sell(g, key)
    g['masks'].remove(key)
    for state in ('night', 'turned'):
        if key in g.get(state, []):
            g[state].remove(key)
    g['growth'].pop(key, None)
    g['finish'].pop(key, None)
    grow(g, 'morph')


def refresh(g):
    cost = refresh_cost(g)
    if g['money'] < cost:
        raise ValueError('金币不足')
    g['money'] -= cost
    g['roll'] += 1
    grow(g, 'gecko')
    stock(g)
