"""浦江弯道与地标，米制虚构场景。有效空域内的楼宇和可穿行开口用同一份数据生成。"""
from functools import lru_cache
import math
import random

from . import waterfront as bank


WEST, EAST, END = -1420, 1890, 1710
CEILING = 770
# 形状、中心 x、z、宽、深、檐口高度、外观编号。y 轴向上。
MARKS = [
    ['pearl', 462, -322, 112, 112, 468, 0],
    ['jin', 892, 63, 106, 106, 421, 0],
    ['window', 1110, 192, 80, 121, 492, 0],
    ['spiral', 924, 373, 131, 131, 632, 0],
    ['hotel', 609, 115, 68, 75, 248, 0],
    ['hotel', 624, 216, 72, 75, 263, 1],
    ['crown', 606, -83, 79, 72, 168, 0],
    ['crown', 579, -495, 105, 72, 231, 1],
    ['globe', 392, -184, 81, 134, 57, 0],
    ['gate', 522, -10, 74, 68, 105, 0],
    ['step', 795, -135, 84, 81, 294, 2],
    ['round', 717, 566, 78, 77, 194, 3],
    ['step', 1175, -257, 89, 90, 278, 4],
    ['round', 734, -447, 88, 88, 185, 2],
    ['crown', 1249, 530, 89, 90, 313, 4],
]
# 环球金融中心顶部沿 x 的开口，渲染和判定共同使用。
PORTAL = dict(bottom=402, top=472, half=37)
PEARLS = [[98, 33], [265, 27], [350, 10], [380, 7]]
# [x, z, 作用半径, 风柱顶部, 每秒上升米数]
THERMALS = [[69, -357, 78, 265, 13], [756, 228, 86, 540, 20],
            [990, -186, 100, 650, 19], [540, 477, 101, 395, 16],
            [-80, 370, 120, 520, 24], [1404, 138, 96, 637, 20],
            [287, -977, 114, 434, 16], [526, 1109, 123, 568, 23]]


def river(z):
    # 程序化弧线连续延伸到远景，防止贴图、植被、碰撞在分区接缝分家。
    t = max(-2050, min(2050, z))
    middle = -39 + .000215 * t * t + 46 * math.sin(t * .0033)
    half = 322 + 16 * math.cos(t * .004)
    return middle - half, middle + half


def _streets():
    rng = random.Random(2308)
    buildings = [m.copy() for m in MARKS]
    for j in range(-19, 19):
        z = j * 92 + 44
        edge = river(z)[0]
        x = round(edge - 94)
        if j in (-1, 0, -5, -3):
            kind, height = {-1: ('clock', 94), 0: ('dome', 68), -5: ('spire', 79),
                            -3: ('spire', 64)}[j]
        else:
            kind, height = 'bund', rng.randint(27, 56)
        buildings.append([kind, x, z, 61, 84, height, rng.randint(0, 4)])

    for j in range(-14, 15):
        for i in range(-15, 19):
            x, z = 122 * i + rng.randint(-12, 12), 121 * j + rng.randint(-14, 14)
            w, d = rng.randint(53, 88), rng.randint(54, 91)
            a, b = river(z)
            old = x < a - 206
            if not old and x < b + 108:
                continue
            if not old and -587 < z < 638 and x < 1322:
                continue  # 留出地标群周围的公园、环路与穿楼航线
            if rng.random() < .16 or (old and -120 < z < 120 and x > -983):
                continue
            if any(abs(x - bx) < (w + bw) * .5 + 12 and abs(z - bz) < (d + bd) * .5 + 12
                   for _, bx, bz, bw, bd, *_ in buildings[:len(MARKS) + 38]):
                continue
            if any(abs(x - tx) < r + w * .5 and abs(z - tz) < r + d * .5 for tx, tz, r, *_ in THERMALS):
                continue
            if old:
                h = rng.randint(18, 64) if x > a - 505 else rng.randint(31, 143)
            else:
                h = rng.randint(28, 233) if abs(z) < 1130 else rng.randint(25, 147)
            kind = rng.choices(['slab', 'step', 'round'], [66, 22, 12])[0]
            buildings.append([kind, x, z, w, d, h, rng.randrange(6)])

    # 中心花园和明珠环两侧的低层街坊。让楼群间的近景有参照，又不挡住抬头的第一眼。
    rng = random.Random(7635)
    for j in range(-5, 6):
        for i in range(3, 12):
            x, z = i*122, j*121
            if x < river(z)[1]+98:
                continue
            if ((x-1080)/198)**2 + ((z+42)/170)**2 < 1:
                continue
            if math.hypot(x-600, z+329) < 157:
                continue
            for q in range(3):
                w, d = rng.randint(35, 48), rng.randint(36, 82) if not q else rng.randint(30, 44)
                bx, bz = x + (-26, 26, -26)[q], z + (0, 24, -26)[q]
                if any(abs(bx-a) < (w+u)/2 + 6 and abs(bz-b) < (d+v)/2 + 6
                       for _, a, b, u, v, *_ in buildings):
                    continue
                if any(math.hypot(bx-tx, bz-tz) < r+19 for tx, tz, r, *_ in THERMALS):
                    continue
                height = rng.randint(15, 37) if bx < 780 else rng.randint(19, 56)
                buildings.append(['mall', bx, bz, w, d, height, rng.randrange(6)])
    return buildings


LEGACY_BUILDINGS = _streets()
BUILDINGS = [b for b in LEGACY_BUILDINGS if not bank.on_water(b)]
BUILDINGS += list(bank.arcades(BUILDINGS))
BRIDGE = bank.bridge(river)


# 近似柱体由中心和半径组成，避开开口上方的天桥和下方主体。
# 碰撞数据同样传给客户端，第三人称跟随镜头也使用这套净空判断。
def _solids(sites):
    # 支撑之间可以从天桥下飞过。分段包络不占用环岛中间的空间。
    for i in range(64):
        a = math.tau * i / 64
        x, z = 600 + math.cos(a)*71, -329 + math.sin(a)*71
        yield [x, z, 5, 5, 11, 14, 1]
        if i % 4 == 0:
            yield [x, z, 1.4, 1.4, 2, 11, 1]
    for kind, x, z, w, d, h, style in sites:
        if kind == 'window':
            b, t, a = PORTAL.values()
            yield [x, z, w / 2, d / 2, 0, b, 0]
            yield [x, z, w / 2, d / 2, t, h, 0]
            for sign in (-1, 1):
                yield [x, z + sign * (d / 2 + a) / 2, w / 2, (d / 2 - a) / 2, b, t, 0]
        elif kind == 'pearl':
            for i in range(3):
                u, v = math.sin(i * math.tau / 3), math.cos(i * math.tau / 3)
                yield [x + 12*u, z + 12*v, 6, 6, 0, 274, 1]
                for j in range(8):
                    r = 52 - j * 5
                    yield [x + r*u, z + r*v, 7, 7, j*12, j*12 + 13, 1]
            yield [x, z, 13, 13, 0, 286, 1]
            yield [x, z, 4, 4, 286, h, 1]
            for y, r in PEARLS:
                yield [x, z, r, r, y-r, y+r, 2]
        elif kind in ('spiral', 'jin'):
            for i in range(14):
                r = w / 2 * (1 - (i / 14) * (.35 if kind == 'spiral' else .69))
                yield [x, z, r, r, h*i/14, h*(i+1)/14, 1]
        elif kind in ('clock', 'spire', 'dome', 'crown'):
            base = round(h * (.45 if kind in ('clock', 'spire') else .70))
            yield [x, z, w/2, d/2, 0, base, 0]
            radius = 12 if kind == 'clock' else min(w, d) * .32
            yield [x + (14 if kind == 'clock' else 0), z, radius, radius, base, h, int(kind == 'dome')]
        elif kind == 'step':
            for i, s in enumerate((1, .85, .65)):
                yield [x, z, w*s/2, d*s/2, (0, .73, .91)[i] * h, (.73, .91, 1)[i] * h, 0]
        else:
            yield [x, z, w/2, d/2, 0, h, int(kind == 'round')]


LEGACY_SOLIDS = list(_solids(LEGACY_BUILDINGS))
SOLIDS = [*_solids(BUILDINGS), *bank.structure(BRIDGE)]


@lru_cache(maxsize=1024)
def _bucket(ix, iz, legacy):
    solids = LEGACY_SOLIDS if legacy else SOLIDS
    return [s for s in solids if abs(ix*128 + 64 - s[0]) < 67 + s[2]
            and abs(iz*128 + 64 - s[1]) < 67 + s[3]]


def obstacle(x, y, z, legacy=False):
    for bx, bz, w, d, bottom, top, shape in _bucket(math.floor(x/128), math.floor(z/128), legacy):
        if y < bottom - 1 or y > top + 1 or abs(x-bx) > w+1 or abs(z-bz) > d+1:
            continue
        if shape:
            r2 = ((x-bx)/(w+1))**2 + ((z-bz)/(d+1))**2
            if shape == 2:
                r2 += ((y-(top+bottom)/2)/(w+1))**2
            if r2 > 1:
                continue
        return True
    return False
