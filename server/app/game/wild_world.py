"""野境追踪的地理、物种和成长。参数由服务端下发，所有坐标以米计。"""
import math
import random

from .landscape import Landscape
from .wild_cycle import calendar
from .wild_pack import FAMILY

DENS = [
    dict(name='落叶坡', x=-72, z=185, yaw=0, note='第一场霜还没落下。坡下的雪兔已经披上了白毛。'),
    dict(name='双桦林', x=-226, z=44, yaw=-.31, note='桦树皮上有一道旧痕，鹿群沿林子西侧迁徙。'),
    dict(name='雁回湾', x=232, z=68, yaw=-1.14, note='河湾水草下的石脊，连接着两岸的足迹。'),
    dict(name='断雪崖', x=-242, z=-238, yaw=.97, note='积雪止于岩壁，顺着弯角的影子寻找北山羊。'),
    dict(name='松风口', x=185, z=-244, yaw=2.35, note='北风里传来远处的回应。沿水道向南能回到族群。'),
    dict(name='长草原', x=227, z=303, yaw=-2.64, note='秋风吹低草茎，落单的鹿会在这里停留。'),
]

PREY = [
    dict(name='雪兔', site=0, center=.31, span=.86, note='频繁变向，先跟住再扑。', speed=7.9,
         alert=10.2, zig=.86, vigor=1, size=.47, rations=2, xp=10, restore=24, delay=700),
    dict(name='赤鹿', site=1, center=1.05, span=2.5, note='开阔地反应快。潜行接近可一次拿下。', speed=11.2,
         alert=17, zig=.34, vigor=2, size=.88, rations=5, xp=24, restore=44, delay=1130),
    dict(name='北山羊', site=3, center=.72, span=1.6, note='岩坡上灵活。趁减速时追上再扑。', speed=9.8,
         alert=15.5, zig=.6, vigor=2, size=.69, rations=4, xp=27, restore=39, delay=970),
]

RULES = dict(rate=20, speed=6.2, run=13.7, swim=4.1, jump=4.6, gravity=23,
             depth=.61, eyes=.89, radius=.29, explore=12, reach=70, lens=[1], fov=1.12, album=0)
HUNT = dict(
    walk=3.45, stalk=.34, dash=1.48, jumpSpeed=23, leap=8, cost=18, cooldown=22,
    touch=1.14, slowed=.41, daze=98, ambush=12, aggro=64, view=115, wind=.36, breeze=[2.52,.0037,1.35,.00072],
    drain=.53, recovery=.59, digestion=.008, hiddenBonus=4, recoverHunt=14, stash=6.8, discovery=9, quest=8,
    ranks=[0, 10, 30, 54, 84, 125, 170, 225, 290, 365, 445, 540, 645],
    talents=[
        dict(name='踏风', desc='疾跑速度', unit='%', step=8, cap=3),
        dict(name='敛息', desc='惊动距离', unit='%', step=-13, cap=3),
        dict(name='跃崖', desc='扑跃速度', unit='%', step=11, cap=3),
        dict(name='长途', desc='体力恢复', unit='%', step=22, cap=3),
    ],
    story=[
        dict(title='霜白的耳尖', text='雾气散了，林缘的脚印还很新。第一顿食物就在坡下。', task='捕获雪兔', field='hare', goal=1, site=0),
        dict(title='石缝里的气味', text='旧巢里还有同伴的气味。把口粮留在巢边，等它们回来。', task='回巢交粮', field='stock', goal=2, site=0),
        dict(title='第二串脚印', text='有另一头狼从西北经过。顺着河岸找到它停留的地方。', task='发现双桦林', field='birch', goal=1, site=1),
        dict(title='鹿群过境', text='鹿角擦过树皮，落下的碎屑还带着树汁。从下风处慢慢靠近。', task='捕获赤鹿', field='deer', goal=1, site=1),
        dict(title='雪线上的回应', text='一声长嗥从雪崖传来。北山羊沿岩壁跳跃，跟上它的脚步。', task='捕获北山羊', field='goat', goal=1, site=3),
        dict(title='候鸟指向东方', text='旧路被河水改写。跨过流动的水，在对岸留下自己的足迹。', task='发现雁回湾', field='bay', goal=1, site=2),
        dict(title='团聚的山谷', text='同伴循着熟悉的气味归来。备足食物，这一次一起越冬。', task='储备口粮', field='stock', goal=20, site=0),
    ],
)
# 原点与栖息地。开场雪兔、桦林鹿群及岩羊位置固定，远处活动点沿河分布。
SPAWNS = [
    [0,-72,171], [0,-90,153], [0,-51,211], [1,-53,136], [1,-109,128],
    [1,-236,24], [1,-250,18], [0,-202,57], [0,-251,61], [1,-172,16],
    [0,216,54], [1,256,82], [1,243,114], [0,181,97],
    [2,-227,-248], [2,-259,-255], [2,-208,-223], [0,-235,-192], [2,-303,-289],
    [2,199,-256], [2,222,-269], [1,171,-226], [0,134,-243],
    [1,204,325], [1,194,311], [0,246,289], [0,259,337], [1,175,263],
    [1,-124,-82], [0,-98,-67], [0,-146,61], [0,-163,121], [1,-210,-114],
    [0,-251,-149], [0,-75,284], [1,-137,309], [2,-320,234], [1,-385,81],
    [0,-326,-27], [2,-128,-327], [1,-48,-197], [0,66,-202], [0,102,-349],
    [2,289,-333], [1,296,-92], [2,360,17], [0,321,172], [1,338,286],
    [0,103,211], [1,74,279], [1,80,393], [0,-87,384], [1,-299,374],
]


class Range(Landscape):
    def __init__(self, land):
        super().__init__(land, 385, 3, 504, RULES, places=DENS, species=PREY)
        self.data.update(hunt=HUNT, spawns=SPAWNS, family=FAMILY, cycle=calendar("wolf", self.rules["rate"]))
        self._forest()

    def _forest(self):
        rng = random.Random(301)
        # 巢穴和活动点留出接近的通道。稠密树林和草地交替分布。
        clear = [(d['x'], d['z'], 8) for d in DENS] + [(x, z, 4.3) for _, x, z in SPAWNS]
        for x, z, h in [(-79, 181, 15), (-83, 177, 13), (-64, 174, 14), (-62, 178, 17),
                        (-82, 164, 11), (-81, 194, 17), (-69, 194, 13), (-63, 186, 12)]:
            self.place(0, x, z, h)
        for x, z, h in [(-76.2,181,1.3), (-78,180,.7), (-67,176,.91), (-65,180,1.55)]:
            self.place(1, x, z, h)
        for _ in range(14900):
            x = round(rng.uniform(-568, 568), 1)
            z = round(rng.uniform(-568, 568), 1)
            y = self.terrain(x, z)
            if y < -1.6 or (-84 < x < -60 and 142 < z < 196):
                continue
            dense = .47 + .31*math.sin(.034*x + .043*z) - .26*math.cos(.047*x-.04*z)
            stone = rng.random() < (.135 if y > 67 or y < 1.5 else .039)
            if not stone and (y < .45 or y > 108 or rng.random() > dense * min(1, (114-y)/59)):
                continue
            if any(abs(x-a) < r and abs(z-b) < r for a, b, r in clear):
                continue
            if stone:
                self.place(1, x, z, round(.47+rng.random()**1.6*(3.6 if y > 60 else 1.6), 1))
            else:
                self.place(0, x, z, round((6.5 + 14*rng.random()) * min(1, (140-y)/48), 1))
