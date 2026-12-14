"""奇面剧场。公开方法只接收明确动作和种子，不接收分数或未发牌的序列。"""
from . import shop, tour
from .catalog import RULES, catalog, hand_base
from .effects import grown, GROWTH
from .masks import MASKS
from .poker import sealed


def empty_book():
    return dict(games=0, wins=0, plays=0, best=0, farthest=0, found=[], tours=[])


def _update_book(book, g, op):
    book['games'] += op == 'start'
    book['plays'] += op == 'play'
    book['best'] = max(book['best'], g['best'])
    book['farthest'] = max(book['farthest'], g['stage'] + 1)
    for k in g['masks']:
        if k not in book['found']:
            book['found'].append(k)
    if op == 'play' and g['phase'] in ('clear', 'end'):
        won = g['phase'] == 'clear'
        book['wins'] += won
        row = {k: g[k] for k in ('seed', 'troupe', 'difficulty', 'stage', 'best', 'total', 'won')}
        row['masks'] = g['masks'].copy()
        if g.get('night'):
            row['night'] = g['night'].copy()
        row['endless'] = g['won'] and not won
        book['tours'] = [row, *book['tours'][:9]]


def allowed(g):
    if not g:
        return ['start']
    actions = ['start']
    if g['phase'] == 'show':
        actions.extend(['preview', 'play', 'arrange', 'reorder'])
        if any(tour.can_flip(g, k) for k in g['masks']):
            actions.append('flip')
        if g['discards']:
            actions.append('discard')
    elif g['phase'] == 'store':
        actions.extend(['buy', 'sell', 'reorder'])
        if g['pack']:
            actions.append('pass')
        else:
            actions.append('next')
            if g['money'] >= shop.refresh_cost(g):
                actions.append('refresh')
    elif g['phase'] == 'poster':
        actions.extend(['enter', 'reorder'])
    elif g['phase'] == 'clear':
        actions.append('encore')
    return actions


def apply(data, op, args):
    g = data['run']
    if op not in allowed(g):
        raise ValueError('这个阶段不能执行此操作')
    if op == 'start':
        g = tour.start(args['seed'], args['troupe'], args['difficulty'], args['mode'])
        data['run'] = g
    elif op == 'play':
        tour.play(g, args['cards'], args.get('lead', ''))
    elif op == 'discard':
        tour.discard(g, args['cards'])
    elif op == 'flip':
        tour.flip(g, args['key'])
    elif op == 'arrange':
        tour.arrange(g, args['kind'])
    elif op == 'reorder':
        tour.reorder(g, args['kind'], args['order'])
    elif op == 'enter':
        tour.open_show(g, args['choice'])
    elif op == 'buy':
        shop.purchase(g, args['index'], args.get('target'))
    elif op == 'sell':
        shop.sell(g, args['key'])
    elif op == 'refresh':
        shop.refresh(g)
    elif op == 'pass':
        g['pack'] = None
    elif op == 'next':
        tour.next_poster(g)
    elif op == 'encore':
        shop.stock(g)
    else:
        raise ValueError('无效操作')
    _update_book(data['book'], g, op)


def _public_run(g):
    out = {k: v for k, v in g.items() if k not in ('draw', 'serial', 'swapped', 'soloed', 'growth', 'night', 'turned')}
    # 剩余牌只给集合，按原始牌号排列，绝不下发牌堆次序。
    out['remaining'] = sorted(g['draw'])
    out['sealed'] = [c['id'] for c in g['hand'] if sealed(c, g['boss'])]
    out['maxPlay'] = tour.max_play(g)
    out['maxDiscard'] = min(RULES['select'], len(g['hand']) - (not g['draw'])) if g['discards'] else 0
    out['discardStep'] = 2 if 'oar' in g['masks'] else -1
    out['cost'] = shop.refresh_cost(g)
    out['offers'] = [shop.offer(g, item) for item in g['offers']]
    if g['pack']:
        out['pack'] = dict(key=g['pack']['key'], items=[shop.offer(g, i) for i in g['pack']['items']])
    out['masks'] = [dict(key=k, price=shop.price_to_sell(g, k), foil=g['finish'].get(k, ''),
                         grow=grown(k, g['growth'].get(k, 0)) if k in GROWTH else None,
                         lead=g['phase'] == 'show' and tour.can_lead(g, k),
                         night=k in g.get('night', []), flip=tour.can_flip(g, k))
                    for k in g['masks']]
    out['bases'] = {k: hand_base(k, level) for k, level in g['levels'].items()}
    return out


def public(data):
    g = data['run']
    return dict(revision=data['revision'], run=_public_run(g) if g else None,
                book=data['book'], allowed=allowed(g))


__all__ = ['apply', 'allowed', 'catalog', 'empty_book', 'public', 'tour', 'MASKS']
