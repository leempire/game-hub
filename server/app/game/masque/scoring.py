"""唯一计分入口。预演没有副作用，正式出牌将结果一次性写回。"""

from .catalog import FINISHES, HANDS, MARKS, RULES, hand_base
from .effects import NONE, actors, extra, finale, hold, on_card
from .masks import MASKS, active
from .poker import FLUSHES, classify, lit, points, sealed, title


class Score:
    """倍率为百分之一单位，逐次向下截至两位小数。"""
    def __init__(self, details, night=()):
        self.night = night
        self.chips = self.mult = self.income = 0
        self.details = details
        self.events = []
        self.lead_hit = False
        self.penalty = 1

    def record(self, label, change, card=0, key='', repeated=False):
        self.lead_hit |= repeated
        if self.details:
            self.events.append(dict(label=label, change=change, card=card, key=key,
                                    chips=self.chips, mult=self.mult, subtotal=self.subtotal()))

    def subtotal(self):
        return self.chips * self.mult // (100 * self.penalty)

    def bonus(self, value, label, card=0, key='', repeated=False):
        if value == NONE:
            return
        chips, plus, factor = value
        self.chips += chips
        self.mult = (self.mult + plus * 100) * factor // 100
        if self.details:
            delta = []
            if chips:
                delta.append(f'底分 +{chips}')
            if plus:
                delta.append(f'倍率 +{plus}')
            if factor != 100:
                delta.append(f'倍率 ×{factor / 100:g}')
            self.record(label, '  '.join(delta), card, key, repeated)
        else:
            self.lead_hit |= repeated

    def mask(self, value, actor, card=0):
        _, key, effect, repeated = actor
        label = active(key, self.night)['name']
        if key != effect:
            label += ' · ' + active(effect, self.night)['name']
        if repeated:
            label += ' · 领演'
        self.bonus(value, label, card, key, repeated)

    def money(self, n, key='', card=0):
        if n:
            self.income += n
            label = MASKS[key]['name'] if key else ('铜章' if n > 0 else '过路费')
            self.record(label, f'金币 {n:+}', card, key)


def _growth(g, hand, size, cards, lights, lead):
    changes = {'bud': 1, 'bloom': lights, 'frost': size <= 2, 'coral': hand in FLUSHES,
               'pearl': bool(lead), 'newt': sum(bool(c['mark']) for c in cards),
               'goat': hand == 'pair', 'thorn': not g['discards'], 'whale': len(cards) in (3, 4),
               'grain': not g['played']}
    growth = g['growth'].copy()
    for key in g['masks']:
        if changes.get(key):
            growth[key] = growth.get(key, 0) + changes[key]
    return growth


def _score_cards(g, score, cards, card_actors, retriggers):
    lamp = g['lamp']
    lights = 0
    previous = None
    for i, c in enumerate(cards):
        cid, mark = c['id'], c['mark']
        light = lit(c, lamp)
        lights += int(light)
        if c['rank'] in (12, 13) and 'baron' in g['masks']:
            score.money(1, 'baron', cid)
        if (c['suit'] == 2 or mark == 'wild') and 'ruby' in g['masks']:
            score.money(1, 'ruby', cid)
        if mark == 'coin':
            score.money(2, card=cid)
        sources = [None]
        if mark == 'echo':
            sources.append('echo')
        for actor in retriggers:
            count = extra(actor[2], c, i, len(cards), light and lights == 1, light, g['plays'] == 1,
                          actor[2] in score.night)
            sources.extend([actor] * count)
        for source in sources:
            if source == 'echo':
                score.record('双印', '再次计分', cid)
            elif source:
                _, key, effect, repeated = source
                label = active(key, score.night)['name']
                if key != effect:
                    label += ' · ' + active(effect, score.night)['name']
                label += ' · 领演' if repeated else ''
                score.record(label, '再次计分', cid, key, repeated)
            score.bonus((points(c), 0, 100), title(c), cid)
            if light:
                score.bonus((RULES['lamp'] + 6 * ('lens' in g['props']), 0, 100), '脚灯', cid)
            if mark in ('ink', 'silk', 'glass'):
                value = {'ink': (26, 0, 100), 'silk': (0, 5, 100), 'glass': (0, 0, 160)}[mark]
                score.bonus(value, MARKS[mark][0], cid)
            for actor in card_actors:
                score.mask(on_card(actor[2], c, previous, light, g), actor, cid)
        previous = c
    return lights


def _score_final(g, score, lineup, hand, cards, held, size, lead, growth):
    for pos, key in enumerate(g['masks']):
        for actor in lineup:
            seat, _, effect, _ = actor
            if seat == pos and MASKS[effect]['kind'] in ('all', 'grow'):
                value = finale(effect, seat, g, hand, cards, held, size, lead, growth)
                score.mask(value, actor)
        finish = g['finish'].get(key)
        if finish:
            value = {'gold': (38, 0, 100), 'red': (0, 7, 100), 'prism': (0, 0, 135)}[finish]
            score.bonus(value, FINISHES[finish][0], key=key)


def evaluate(g, selected, lead='', details=True):
    """selected 是一组牌号。规则读取当前手牌次序，不读取客户端的点击顺序。"""
    masks, boss = g['masks'], g['boss']
    hand_cards = g['hand']
    if boss == 'paper':
        hand_cards = [dict(c, mark='') for c in hand_cards]
    chosen = [c for c in hand_cards if c['id'] in selected]
    held = [c for c in hand_cards if c['id'] not in selected and not sealed(c, boss)]
    hand, scoring = classify(chosen, masks)
    if 'chorus' in masks:
        scoring = chosen
    cards = [c for c in scoring if not sealed(c, boss)]
    level = g['levels'][hand]
    base, mult = hand_base(hand, level)
    score = Score(details, g.get('night', ()))
    score.chips, score.mult = base, mult * 100
    score.record(f'{HANDS[hand][0]} Lv.{level}', f'{base} × {mult}')
    if boss == 'tax':
        score.money(-min(2, g['money']))
    if len(chosen) == 5 and 'magpie' in masks:
        score.money(2, 'magpie')
    lineup = list(actors(masks, lead))
    card_actors = [a for a in lineup if MASKS[a[2]]['kind'] == 'card']
    retriggers = [a for a in lineup if MASKS[a[2]]['kind'] == 'extra']
    lights = _score_cards(g, score, cards, card_actors, retriggers)
    low = min(held, key=lambda c: c['rank'], default=None)
    holders = [a for a in lineup if MASKS[a[2]]['kind'] == 'hold']
    for c in held:
        if c['mark'] == 'moon':
            score.bonus((0, 0, 125), '月银', c['id'])
        for actor in holders:
            score.mask(hold(actor[2], c, low, g['lamp'], actor[2] in score.night), actor, c['id'])
    growth = _growth(g, hand, len(chosen), cards, lights, lead)
    _score_final(dict(g, money=g['money'] + score.income), score, lineup, hand, cards, held,
                 len(chosen), lead, growth)
    if boss == 'curfew' and not g['played']:
        score.chips //= 2
        score.record('宵禁', '底分减半')
    if boss == 'repeat' and g['played'] and g['played'][-1] == hand:
        score.penalty = 2
        score.record('旧戏', '得分减半')
    charge = min(RULES['charge'], g['charge'] - bool(lead) + (lights >= 2))
    if len(chosen) == 1 and not g['soloed'] and 'bat' in masks:
        charge = RULES['charge']
        score.record('蝙蝠', '回声补满', key='bat')
    if lights >= 2:
        score.record('脚灯共鸣', f'回声 {charge}/{RULES["charge"]}')
    return dict(hand=hand, level=level, base=base, rate=mult, cards=[c['id'] for c in cards],
                chips=score.chips, mult=score.mult, points=score.subtotal(), income=score.income, growth=growth,
                lead=lead, leadHit=score.lead_hit, charge=charge, lights=lights, events=score.events)
