"""失落的风仪。每件由全队找一次，每位驾驶员单独使用铜齿。"""

import random

from . import harvest_terrace, harvest_rail
from .harvest_world import CELL, FIELDS

# 每区至少选一块。最后一组与银穗区分开，避免最佳收益全部来自同一片田。
_GROUPS = ((1, 2), (4, 5), (11, 12, 10), (6, 7, 13), (8, 9))
_STEPS = ((1, 2), (4, 5), (6, 7, 8), (9, 12, 13), (10, 14, 15, 16))
_FIELD = (0, 6, 12, 21)
_WIND = (0, 15, 32, 54)
_HELPER = (0, 28, 60, 105)
_BONUS = (0, 0, 0, 8, 8, 8, 20)
CATALOG = dict(
    names=["指针", "尾羽", "风杯", "转轴", "刻度盘", "罗盘座"],
    tracks=[
        dict(name="精磨", icon="leaf", hint="田间收成", rates=_FIELD),
        dict(name="乘风轮", icon="flash", hint="顺风时田间收成", rates=_WIND),
        dict(name="输送带", icon="people", hint="助手产量", rates=_HELPER),
    ],
    milestones=[[3, _BONUS[3]], [6, _BONUS[6]]],
    radius=4,
    reveal=34,
)


def begin(gs):
    terrace = "flow" in gs
    fields = harvest_terrace.FIELDS if terrace else FIELDS
    groups = _STEPS if terrace else _GROUPS
    if "train" in gs:
        fields = harvest_rail.FIELDS
        groups = ((1, 2), (3, 4, 5), (6, 7, 8), (9, 10, 11, 12, 13), (14, 15, 16, 17))
    rng = random.Random(gs["seed"] ^ 0xACE893)
    pieces = []
    for i, index in enumerate([0] + [rng.choice(zone) for zone in groups]):
        f = fields[index]
        # 第一件让首次直行的农机能捡到。其余零件位于田中，车辆在田心就能辨认。
        cx = f["x"] + f["cols"] * CELL / 2
        cz = f["z"] + f["rows"] * CELL / 2
        x = round(cx + rng.randint(-8, 8) * CELL, 2) if i else 0
        z = round(cz + rng.randint(-7, 7) * CELL, 2) if i else rng.randint(93, 107)
        pieces.append(dict(field=index, x=x, z=z, seen=False, by=None))
    gs["relics"] = dict(pieces=pieces, count=0, bonus=0)
    for p in gs["players"].values():
        p["mods"] = [0, 0, 0]


def search(relics, p):
    if relics["count"] == len(CATALOG["names"]):
        return
    x, z = p["x"], p["z"]
    for item in relics["pieces"]:
        if item["by"] is not None or abs(x - item["x"]) > CATALOG["reveal"]:
            continue
        d2 = (x - item["x"]) ** 2 + (z - item["z"]) ** 2
        if d2 <= CATALOG["reveal"] ** 2:
            item["seen"] = True
        if d2 <= CATALOG["radius"] ** 2:
            item["by"] = p["id"]
            relics["count"] += 1
            relics["bonus"] = _BONUS[relics["count"]]


def tune(gs, p, i, level):
    if "relics" not in gs or type(i) is not int or not 0 <= i < len(CATALOG["tracks"]):
        raise ValueError("请选择一种风仪改造")
    mods = p["mods"]
    if type(level) is not int or mods[i] != level:
        raise ValueError("风仪改造进度已变化")
    if level >= len(CATALOG["tracks"][i]["rates"]) - 1:
        raise ValueError("该项风仪改造已满级")
    if sum(mods) >= gs["relics"]["count"]:
        raise ValueError("铜齿不足，前往地图标记的田里寻宝")
    mods[i] += 1


def field(amount, p, frame, shared):
    steady, wind, _ = p["mods"]
    return amount * (100 + shared + _FIELD[steady] + (_WIND[wind] if p["power"] > frame else 0)) // 100


def helper(units, p):
    return units * (100 + _HELPER[p["mods"][2]]) // 100


def report(gs):
    if "relics" not in gs:
        return {}
    r = gs["relics"]
    pieces = []
    for item in r["pieces"]:
        info = dict(field=item["field"])
        if item["by"] is not None:
            info.update(by=item["by"])
        elif item["seen"]:
            info.update(x=item["x"], z=item["z"])
        pieces.append(info)
    return dict(relics=dict(pieces=pieces, count=r["count"], bonus=r["bonus"]))
