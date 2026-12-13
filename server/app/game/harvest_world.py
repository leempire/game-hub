"""风穗原野。共享农庄的坐标、作物与风车，不读取本地文件。"""

import math
import random

from .landscape import Landscape
from .harvest_paths import Roads

SIDE, DELTA, LIMIT = 193, 3, 252
CELL = 2.5
CROPS = [
    dict(name="春小麦", value=1, seconds=28, color="gold"),
    dict(name="琥珀麦", value=2, seconds=40, color="amber"),
    dict(name="紫穗麦", value=4, seconds=50, color="purple"),
    dict(name="银穗麦", value=6, seconds=60, color="silver"),
]
# 地块西北角、列数、行数和作物编号。行向南递增，列向东递增。
_LAYOUT = [
    ("谷仓南田", -45, 30, 36, 38, 0),
    ("溪畔地", -148, 49, 36, 31, 1),
    ("西岸牧场", -207, 135, 52, 29, 1),
    ("长坡田", -45, 151, 36, 29, 0),
    ("朝阳坡", 72, 134, 48, 34, 2),
    ("石桥东", 70, 27, 43, 34, 1),
    ("渡口", 112, -72, 39, 31, 1),
    ("花丘", 145, -201, 29, 42, 2),
    ("白风岭", 27, -217, 40, 41, 3),
    ("银叶台", -94, -211, 40, 32, 3),
    ("暮色坡", -221, -218, 42, 44, 2),
    ("北岸", -184, -92, 39, 46, 1),
    ("石垄", -69, -106, 27, 44, 0),
    ("高地", 22, -89, 29, 36, 2),
]
FIELDS = []
SIZE = 0
for name, x, z, cols, rows, crop in _LAYOUT:
    FIELDS.append(dict(name=name, x=x, z=z, cols=cols, rows=rows, crop=crop, start=SIZE))
    SIZE += cols * rows

MILLS = [
    dict(name="晨风磨坊", x=-32, z=16, yaw=0, note="谷仓边的第一座风车"),
    dict(name="河岸磨坊", x=-174, z=62, yaw=0.62, note="溪流经过麦田的西边"),
    dict(name="日出磨坊", x=201, z=109, yaw=-0.83, note="能看见朝阳坡的红顶风车"),
    dict(name="北山磨坊", x=-135, z=-101, yaw=1.62, note="看守从北岸到高地的小路"),
    dict(name="云端磨坊", x=15, z=-181, yaw=0.42, note="让山岭上最后的风车转起来"),
]
# 谷仓与附属建筑。和风车基座一起参与移动碰撞与镜头避让。
BARNS = [
    [-30, 140, 6.5, 4.2, 7],
    [-42, 137, 2.4, 2.4, 9],
    [53, -102, 5.6, 3.7, 6],
    [-201, -49, 6.5, 4, 7],
    [98, 120, 5.5, 3.9, 6.4],
    [-100, -120, 2.4, 2.4, 8],
]
HUTS = BARNS + [[m["x"], m["z"], 3.3, 3.3, 15] for m in MILLS]
RULES = dict(
    rate=20,
    speed=8.8,
    run=1.42,
    swim=4,
    jump=0,
    gravity=22,
    depth=0.24,
    eyes=2.15,
    radius=0.98,
    explore=16,
    reach=100,
    lens=[1],
    fov=1.14,
    album=0,
)
SPAWN_Z = 131


def bounds(field):
    return field["x"], field["z"], field["x"] + field["cols"] * CELL, field["z"] + field["rows"] * CELL


def near_crop(x, z, pad, areas=None):
    return any(a - pad < x < c + pad and b - pad < z < d + pad for a, b, c, d in (areas or FIELD_BOUNDS))


FIELD_BOUNDS = [bounds(f) for f in FIELDS]


class Prairie(Landscape):
    def __init__(self, land, *, terrace=False, rail=False):
        if terrace or rail:
            if rail:
                from . import harvest_rail as t
            else:
                from . import harvest_terrace as t

            fields, crops, mills, barns, huts, size, areas = (
                t.FIELDS,
                t.CROPS,
                t.MILLS,
                t.BARNS,
                t.HUTS,
                t.SIZE,
                t.BOUNDS,
            )
        else:
            fields, crops, mills, barns, huts, size, areas = (
                FIELDS,
                CROPS,
                MILLS,
                BARNS,
                HUTS,
                SIZE,
                FIELD_BOUNDS,
            )
        super().__init__(land, SIDE, DELTA, LIMIT, RULES, places=mills, huts=huts)
        self.areas = areas
        self.data.update(fields=fields, cell=CELL, size=size, crops=crops, barns=barns)
        if terrace:
            self.data.update(region=t.KEY, flow=t.FLOW)
        if rail:
            self.data.update(region=t.KEY, rail=t.TIMETABLE)
        rng = random.Random(0xCAFE)
        for _ in range(6200):
            x = round(rng.uniform(-285, 285), 1)
            z = round(rng.uniform(-285, 285), 1)
            if rail and abs(z) < 9:
                continue
            y = self.terrain(x, z)
            if y < 0.74 or near_crop(x, z, 4, areas) or abs(x) < 54 and 121 < z < 156:
                continue
            if any(abs(x - u) < a + 6 and abs(z - v) < b + 6 for u, v, a, b, _ in huts):
                continue
            if max(abs(x), abs(z)) < 225 and rng.random() > 0.087 + 0.11 * math.sin(x * 0.05 - z * 0.058):
                continue
            if rng.random() < 0.086:
                self.place(1, x, z, round(0.74 + 1.34 * rng.random(), 1))
            else:
                self.place(0, x, z, round(6.5 + 13.6 * rng.random(), 1))
        self.roads = Roads(self, areas)
