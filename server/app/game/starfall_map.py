"""星陨峡谷的世界坐标、地形与视野。距离与贴图分辨率无关。"""
from math import hypot

SIZE = 2400
BASE = [(260, 2100), (2100, 260)]
LANES = [
    [BASE[0], (221, 1900), (221, 370), (274, 274), (370, 221), (1900, 221), BASE[1]],
    BASE,
    [BASE[0], (450, 2160), (1980, 2160), (2100, 2100), (2160, 1980), (2160, 450), BASE[1]],
]
# 对角镜像，双方到本路外塔的行走距离相同。
OUTER = [[(221, 815), (880, 1480), (1545, 2160)],
         [(815, 221), (1480, 880), (2160, 1545)]]
INNER = [[(221, 1550), (525, 1835), (810, 2160)],
         [(1550, 221), (1835, 525), (2160, 810)]]
CAMPS = [(550, 1410), (1010, 1570), (1410, 550), (1570, 1010),
         (837, 538), (491, 774), (1500, 1900), (1900, 1500)]
RIVER = [(815, 815), (1555, 1555)]
# 半径含行走单位的足迹。边界留出沿中路和河道穿行的通道。
ROCKS = [(568, 947, 126), (521, 1175, 78), (1130, 487, 132), (1270, 762, 64),
         (1770, 1100, 84), (1905, 1210, 76), (1180, 1750, 96), (1370, 1870, 106),
         (730, 670, 53), (845, 980, 57), (1570, 1660, 64), (1900, 1700, 58)]
SIGHT = dict(hero=370, tower=320, core=365, minion=238)
WORLD = dict(size=SIZE, lanes=LANES, rocks=ROCKS, camps=CAMPS, bases=BASE, sight=SIGHT,
             fountain=145, river=RIVER, towerRange=205, coreRange=222)


def distance(a, b):
    return hypot(a["x"] - b["x"], a["y"] - b["y"])


def project(x, y):
    """Project onto the rock boundary so diagonal input slides along it."""
    x, y = min(SIZE-75, max(75, x)), min(SIZE-75, max(75, y))
    for cx, cy, radius in ROCKS:
        dx, dy = x-cx, y-cy
        if abs(dx) < radius and abs(dy) < radius:
            d = hypot(dx, dy)
            if d < radius:
                x, y = (cx+dx*radius/d, cy+dy*radius/d) if d else (cx+radius, cy)
    return x, y


def walk(a, dx, dy):
    a["x"], a["y"] = project(a["x"] + dx, a["y"] + dy)


def march(a, speed):
    route = LANES[a["lane"]]
    i = a["waypoint"]
    x, y = route[-1-i if a["team"] else i]
    dx, dy = x-a["x"], y-a["y"]
    d = max(1, hypot(dx, dy))
    walk(a, dx * min(1, speed/d), dy * min(1, speed/d))
    if d <= speed and i < len(route)-1:
        a["waypoint"] += 1


def sight_sources(units, team):
    return [(a["x"], a["y"], SIGHT[a["kind"]]) for a in units
            if a["team"] == team and a["hp"] and a["kind"] in SIGHT]


def visible(sources, x, y):
    return any(abs(x-cx) <= r and (x-cx)**2 + (y-cy)**2 <= r*r for cx, cy, r in sources)
