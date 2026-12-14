"""一手试演。题面固定，只用巡演引擎判分，不读写正式牌局。"""

from . import tour
from .catalog import RANKS
from .poker import sealed

# 花色 H/S/D/C，点数 2–9/T/J/Q/K/A，可附工坊印记。题号一经发布不能调换。
ACTS = ('看牌', '排戏', '合奏')
PLAYS = {}


def _part(key, name, hand, masks, lamp, stars, hint, *, charge=0, boss='', money=6, plays=4):
    cards = []
    for index, token in enumerate(hand.split(), 1):
        face, _, mark = token.partition('.')
        suit = 'HSDC'.index(face[0])
        rank = RANKS.index('10' if face[1] == 'T' else face[1])
        cards.append(dict(id=index, suit=suit, rank=rank, mark=mark))
    PLAYS[key] = dict(key=key, name=name, hand=cards, masks=masks.split(),
                      lamp='HSDC'.index(lamp), stars=stars, hint=hint,
                      charge=charge, boss=boss, money=money, plays=plays,
                      act=ACTS[len(PLAYS)//6])


_part('footlight', '初上灯台', 'S9 H5 D9 C2 D5 D2', 'lantern', 'D', (200, 550, 702),
      '有三对可选。两对能让四张牌计分，选点数大的两对试试。')
_part('cherry', '红樱', 'HA H2 H7 SQ HQ H8 HJ', 'rose', 'H', (2250, 2550, 2725),
      '不要只看 Q 的对子。从六张红桃里挑点数大的五张。')
_part('highwire', '空中走索', 'C4 H5 CA S7 D8 S8 H9', 'bridge rain', 'S', (60, 900, 1027),
      '拱桥能跨过一个空位。两张 8 里，哪一张有灯光？')
_part('winter', '留一盏灯', 'SA SQ.moon HQ.moon DA HA D2', 'queen bear', 'S', (1700, 2350, 3498),
      '让两张 Q 留在手里。冬眠只看最低的一张，试试把 2 当作杂牌一起出掉。')
_part('full', '楼上楼下', 'S4 C4 H7 D4 C7 D7 HJ', 'castle trident', 'D', (3600, 6400, 7296),
      '找三张同点和另一对。戏面从左到右结算，先加再乘会怎样？')
_part('ace', '只此一人', 'DJ SA C2 SK HJ H2', 'monolog twilight lantern', 'S', (300, 1400, 1590),
      '试试让一张亮灯的大牌独自上场。黄昏会让它再演两次。')

_part('rainbow', '丝线织虹', 'H5 D6 H7 C8 ST D9', 'stitch bridge paint', 'H', (365, 415, 1470),
      '同色能相通，四张能成顺。找出四张同色、只差一个点数的牌。')
_part('drumbeat', '锣鼓开场', 'H5 S7 H7 D5 H4 C5', 'gong rose', 'H', (850, 1650, 1764),
      '点选顺序就是计分顺序。先让一张红桃敲响开场锣。')
_part('prism', '琉璃花房', 'C2 H6.glass SJ H6.silk S6.echo D3', 'dahlia stamp', 'H', (20000, 42000, 52502),
      '把加法排在乘法之前。印记与戏面在每次重奏时都会再触发。')
_part('chord', '黑白键', 'S9 D8 C5 H6 S7 C9', 'wings compass', 'C', (1600, 3600, 4050),
      '按点数依次点亮五张牌，让红黑交替。注意两张 9 的花色。')
_part('eaves', '檐下听雨', 'H4 DA S4.wild HA C4.wild D4', 'glass paint castle', 'D', (1750, 16000, 22382),
      '同花也能有葫芦。两张万彩让你自由搭配花色。')
_part('finale', '压轴出场', 'HK S8 D8 CK HA C8', 'anchor mirror flute', 'C', (2900, 4500, 8482),
      '先让笛手开场，压轴留到最后。镜双子喜欢同稀有度的邻座。')

_part('bright', '一束追光', 'H3 D5 S5 C3 H5 C4', 'lantern phoenix', 'H', (3500, 5000, 5310),
      '先点哪张亮灯牌决定了焰冠的对象。试着把回声给逐张加分的戏面。', charge=1)
_part('second', '金色七重奏', 'S7 H7 D7.glass HA C7 SQ', 'frog fox gong', 'D', (23000, 48000, 59123),
      '让琉璃多次上场。比较把它排在最前和最后，试着更换领演。', charge=1)
_part('echoes', '隔山回响', 'D9 C9 SQ.moon DQ HA S9', 'echo anchor queen', 'D', (3100, 5100, 6735),
      '山谷只再演最左边的计分能力，别让它自己坐在第一席。', charge=1)
_part('silver', '银幕无声', 'SK HJ H8 SQ D8 C8.ink', 'chorus mute stamp', 'S', (1500, 2300, 3248),
      '沉默的人头牌可以组牌却不能计分。利用合唱给普通牌更多机会。', charge=1, boss='quiet')
_part('vault', '金库之夜', 'HQ DK DQ S2 SK D2.coin', 'dragon baron chime', 'D', (3100, 5200, 6930),
      '开场只有二十金币。先让几位绅士得分赚钱，再请鎏金龙乘倍率。', charge=1, money=20)
_part('last', '最后的回声', 'S6 DQ H6.glass D6.echo CQ H2', 'alarm shadow dahlia', 'H', (100000000, 1500000000, 2181579143),
      '换座让替身重复右邻的计分能力。把琉璃放在加法之后，比较两位领演。', charge=1, plays=1)


def stage(entry):
    g = tour.start('EXERCISE', 'light', 'tour', 'seed')
    for key in ('hand', 'masks', 'lamp', 'charge', 'money', 'plays', 'boss'):
        g[key] = entry[key]
    g.update(target=entry['stars'][0], deck=g['hand'], draw=[], hsize=len(g['hand']))
    return g


def grade(key, points):
    return sum(points >= mark for mark in PLAYS[key]['stars'])


def questions():
    items = []
    for entry in PLAYS.values():
        g = stage(entry)
        items.append(dict(entry, limits=tour.max_play(g), leads=[k for k in g['masks'] if tour.can_lead(g, k)],
                          sealed=[c['id'] for c in g['hand'] if sealed(c, g['boss'])]))
    return items


def perform(key, cards, masks, lead='', details=True):
    if key not in PLAYS:
        raise ValueError('这道试演不存在')
    g = stage(PLAYS[key])
    if sorted(masks) != sorted(g['masks']):
        raise ValueError('请使用题目给出的戏面')
    # 玩家点选的第一张坐在手牌的第一位，未选中的牌保留原有相对顺序。
    g['hand'] = sorted(g['hand'], key=lambda c: cards.index(c['id']) if c['id'] in cards else len(cards))
    g['masks'] = masks
    score = tour.preview(g, cards, lead, details)
    score.pop('growth')
    return score
