"""雾岭地形、障碍物和动物居群。只依赖传入的高程网格。"""
import math
import random
from .landscape import Landscape, clamp

SIDE, STEP, LIMIT = 385, 3, 504
PLACES = [
    dict(name='松湖营地', x=0, z=194, yaw=0, note='沿木屋外的小径往北走，马鹿常在松林边的草地停留。'),
    dict(name='芦湾栈桥', x=155, z=42, yaw=-1.57, note='木栈桥伸入东岸浅滩。白鹭会在桥头下游觅食。'),
    dict(name='冷杉林场', x=91, z=-212, yaw=-2.5, note='林场旧屋背后有一处开阔地。红尾巴会从树影间穿过。'),
    dict(name='白冠峰', x=-104, z=-373, yaw=2.17, note='登上终年有雪的峰顶，留心雪线附近的北山羊。'),
    dict(name='回声瀑布', x=-219, z=-39, yaw=-1.57, note='雪水跌入山谷，溅起的水雾绕过杉树，顺着滩地散去。'),
    dict(name='风铃草坡', x=-260, z=246, yaw=.8, note='风从西山吹来，蓝紫色花穗沿着坡地一层层起伏。'),
    dict(name='星岩台', x=338, z=246, yaw=-.96, note='旧瞭望塔立在石台边，金雕借着岩壁前的气流盘旋。'),
    dict(name='月牙洲', x=53, z=14, yaw=-.45, note='湖心的白石小洲，远看像一弯月亮，白鹭在沙洲边歇脚。'),
]
SPECIES = [
    dict(name='马鹿', site=0, center=1.03, span=2.4, note='林缘的高草里，先露出的是一对分叉的角。'),
    dict(name='赤狐', site=2, center=.41, span=1.25, note='从旧木屋向外看，尾尖的一抹白色最显眼。'),
    dict(name='北山羊', site=3, center=.73, span=1.58, note='它们偏爱裸露的岩脊，后弯的长角映着雪光。'),
    dict(name='白鹭', site=1, center=.52, span=1.02, note='沿浅滩找水中的倒影。它有时会一动不动地盯着水面。'),
    dict(name='金雕', site=6, center=0, span=2.32, note='尝试站在开阔处抬头看，翼尖在天空划出一圈弧线。'),
]
# 种类、活动中心、水平半径、角速度、相位、相对体型、高于中心的飞行高度
HERDS = [
    [0, 2.3, 179, 2.7, 1.3, .135, 2.7, 1, 0],
    [0, -10, 166, 3.4, 2, .16, .4, .83, 0],
    [0, -15, 167, 3.2, 1.7, .13, .8, .65, 0],
    [0, -248, 231, 5, 3, .15, .35, .96, 0],
    [0, -240, 235, 5, 3, .18, 1.1, .76, 0],
    [1, 84, -225, 4, 3, .29, .2, 1, 0],
    [1, -213, -30, 3, 3, .25, 2.6, .95, 0],
    [1, 28, 181, 4, 2, .22, 1.2, .93, 0],
    [2, -102, -371, 2, 1.6, .18, .7, 1, 0],
    [2, -107, -374, 1.4, 1.2, .15, 4.2, .84, 0],
    [2, 329, 241, 3.1, 2.5, .2, 3.4, .93, 0],
    [3, 139, 48, 1.5, 1.1, .25, 3.4, 1, 0],
    [3, 137.6, 37, 1.4, 1.3, .18, 2.3, .94, 0],
    [3, 44, 0, 2.2, 1.2, .31, 3.3, .94, 0],
    [4, 337, 239, 23, 19, .36, .2, 1, 24],
    [4, -100, -366, 38, 32, .24, 1.6, 1, 17],
    [4, 5, 122, 40, 30, .26, .5, 1, 29],
]
# 建筑中心及半尺寸，栈桥另外提供行走面。
HUTS = [[12, 197, 3.8, 3.1, 5.7], [102, -215, 4.2, 3.2, 6], [332, 250, 2.2, 2.2, 12]]
PIER = [122, 151, 40.45, 43.55, 1.56]
RULES = dict(rate=30, speed=3.7, run=7.8, swim=2.85, jump=6.4, gravity=17,
             depth=1.26, eyes=1.61, radius=.32, explore=15, reach=124,
             lens=[1, 2, 4, 8], fov=.91, album=12)


class World(Landscape):
    def __init__(self, land: bytes, *, area=None, objects=None):
        region = area or {}
        super().__init__(land, SIDE, STEP, LIMIT, RULES, places=region.get('places', PLACES),
                         species=region.get('species', SPECIES), herds=region.get('herds', HERDS),
                         huts=region.get('huts', HUTS), pier=() if region else PIER)
        if objects is None:
            self._scatter()
        else:
            for item in objects:
                self.place(*item)

    def _scatter(self):
        rng = random.Random(4183)
        place = self.place
        reserved = [(p['x'], p['z'], 5.5) for p in PLACES] + [
            (x, z, max(a, b) + 2) for _, x, z, a, b, _, _, _, fly in HERDS if not fly]
        reserved.extend((h[0], h[1], h[2] + 3) for h in HUTS)
        reserved.extend([(x, 42, 5) for x in range(122, 152, 6)])
        reserved.append((-229, -39, 10))

        for x, z, h in [(-7, 190, 14), (-9.5, 187, 18), (-13, 192, 12), (9.4, 185, 15.5),
                        (13, 181, 19), (17, 187, 11), (-18, 163, 16), (20, 169, 12),
                        (-8, 204, 16.5), (4, 209, 11), (6, 164, 8.3)]:
            place(0, x, z, h)
        for x, z, r in [(-4.8, 188, 1.34), (5, 191, .88), (-3.7, 189.4, .65), (6, 176, 1.5)]:
            place(1, x, z, r)
        for _ in range(17500):
            x, z = round(rng.uniform(-566, 566), 1), round(rng.uniform(-566, 566), 1)
            y = self.terrain(x, z)
            if y < -1.9 or (abs(x) < 21 and 137 < z < 211):
                continue
            if self.trails[round(x / STEP) + SIDE // 2 + (round(z / STEP) + SIDE // 2) * SIDE] > 30:
                continue
            if any((x-a)**2 + (z-b)**2 < r*r for a, b, r in reserved):
                continue
            if rng.random() < (.23 if y < 2 or y > 85 else .091):
                place(1, x, z, round(.48 + rng.random() ** 2 * (3.5 if y > 75 else 1.65), 1))
            elif 2 < y < 117:
                cover = .49 + .23 * math.sin(x * .055 + z * .047) + .28 * math.sin(z * .079 - x * .02)
                if (x+260)**2 + (z-246)**2 < 54**2 or abs(z-194) < 60 and abs(x) < 45:
                    cover *= .21
                if rng.random() < cover * min(1, (117-y) / 43):
                    place(0, x, z, round((6 + rng.random() * 14) * min(1, (136-y) / 48), 1))

    def animal(self, herd, tick):
        kind, a, b, rx, rz, speed, phase, scale, fly = herd
        t = phase + speed * (tick / RULES['rate'])
        x, z = a + rx * math.sin(t), b + rz * math.cos(t)
        y = (self.terrain(a, b) + fly + 2.2 * math.sin(t*2) if fly
             else max(-.18, self.terrain(x, z)))
        return x, y + scale * self.data['species'][kind]['center'], z
