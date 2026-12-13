"""丰穗三年。每年沿用队伍的设备和研究，磨坊需要新一轮扩建。"""

from .harvest_world import RULES

MODE = "years"
HZ = RULES["rate"]
# 首年沿用标准目标，后续五个里程碑以当年增量计。轮换丰产区鼓励探索远处的农田。
STAGES = [
    dict(name="初垦", verb="修复", orders=0, crop=0, bonus=[1, 2, 3, 4, 6, 8]),
    dict(name="拓野", verb="扩建", orders=2, crop=2, bonus=[8, 10, 12, 15, 18, 22]),
    dict(name="通商", verb="联营", orders=3, crop=3, bonus=[22, 27, 33, 40, 49, 60]),
]
TARGETS = [
    None,
    [3_000_000, 11_000_000, 24_000_000, 46_000_000, 80_000_000],
    [30_000_000, 92_000_000, 200_000_000, 365_000_000, 600_000_000],
]
TRACKS = [
    dict(
        name="田野",
        icon="leaf",
        nodes=[
            ["密植", "全田收成提高 35%"],
            ["风磨", "顺风中的田间收益再提高 50%"],
            ["抢收", "每次顺风多持续 3 秒，丰产麦收成再提高 50%"],
        ],
    ),
    dict(
        name="加工",
        icon="cog",
        nodes=[
            ["石碾", "助手产量翻倍"],
            ["连轴", "每交一单助手增产 10%，最多增产 150%"],
            ["精粉", "助手产量再翻倍"],
        ],
    ),
    dict(
        name="集市",
        icon="cart",
        nodes=[
            ["驿站", "每格麦多记 1 点订单进度"],
            ["开市", "丰收期间，田间和助手的收益再提高 60%"],
            ["商路", "订单指定作物的收成翻倍"],
        ],
    ),
]
CATALOG = dict(
    stages=STAGES, tracks=TRACKS, costs=[3_000_000, 30_000_000], premium=50, duration=25, rotation=10
)
EMPTY = (0, 0, 0)


def init(gs):
    if gs["mode"] != MODE:
        return
    gs["years"] = dict(index=0, base=0, opened=0, marks=[], varieties=[0] * 4)
    for p in gs["players"].values():
        p.update(seals=[0, 0, 0], extra_seals=0)


def goals(n, year, base):
    # 后期个人机组的自动产量比初期高，多人加成相应调高。
    return [base + round(raw * (1 + 0.74 * (n - 1))) for raw in TARGETS[year]]


def progress(gs):
    """五座磨坊都达标才越年。入仓总量持续累计，以交年时的实收为下一年起点。"""
    y = gs.get("years")
    if not y or y["index"] == len(STAGES) - 1:
        return False
    count = sum(not p["departed"] for p in gs["players"].values())
    y["index"] += 1
    y["base"] = gs["stock"]
    y["opened"] = gs["order"]["batch"]
    y["marks"].append(gs["frame"])
    gs.update(mills=0, targets=goals(count, y["index"], y["base"]))
    return True


def remaining(gs):
    y = gs["years"]
    return max(0, STAGES[y["index"]]["orders"] - (gs["order"]["batch"] - y["opened"]))


def team(gs):
    return STAGES[gs["years"]["index"]]["bonus"][gs["mills"]]


def tier(p, i):
    return p.get("seals", EMPTY)[i]


def earned(gs):
    return 2 * gs["years"]["index"] + int(gs["mills"] >= 2)


def available(gs, p):
    return earned(gs) + p["extra_seals"] - sum(p["seals"])


def invest(gs, p, index, level):
    if "years" not in gs:
        raise ValueError("仅三年丰收可以使用丰收印")
    if type(level) is not int or level < 0:
        raise ValueError("印记进度已变化")
    if index is None:
        if level != p["extra_seals"] or level >= len(CATALOG["costs"]):
            raise ValueError("已经取得这枚丰收印")
        cost = CATALOG["costs"][level]
        if p["coins"] < cost:
            raise ValueError("谷币不足")
        p["coins"] -= cost
        p["extra_seals"] += 1
        return
    if type(index) is not int or not 0 <= index < len(TRACKS):
        raise ValueError("未找到这条路线")
    if level != p["seals"][index] or level >= len(TRACKS[index]["nodes"]):
        raise ValueError("印记进度已变化")
    if available(gs, p) <= 0:
        raise ValueError("修建每年第二座磨坊、跨年或购买获得丰收印")
    p["seals"][index] += 1


def cut(gs, p, crop, cells, priority, amount):
    y = gs["years"]
    y["varieties"][crop] = gs["frame"] + HZ * CATALOG["duration"]
    bonus = crop == STAGES[y["index"]]["crop"]
    field, _, trade = p["seals"]
    if bonus:
        amount = amount * (100 + CATALOG["premium"]) // 100
    if field:
        amount = amount * 135 // 100
    if field >= 2 and p["power"] > gs["frame"]:
        amount = amount * 3 // 2
    if field >= 3 and bonus:
        amount = amount * 3 // 2
    if trade:
        p["fulfilled"] += cells
        gs["order"]["current"] += cells
    if trade >= 3 and priority:
        amount *= 2
    return amount


def rotation(gs):
    return CATALOG["rotation"] * sum(t > gs["frame"] for t in gs["years"]["varieties"])


def income(p, premium, diverse):
    if tier(p, 2) >= 2 and premium > 100:
        premium = premium * 8 // 5
    return premium * (100 + diverse) // 100


def process(p, units, orders):
    level = tier(p, 1)
    if level:
        units *= 2
    if level >= 2:
        units = units * (10 + min(orders, 15)) // 10
    if level >= 3:
        units *= 2
    return units


def report(gs):
    y = gs["years"]
    return dict(
        index=y["index"],
        base=y["base"],
        remaining=remaining(gs),
        marks=y["marks"][:],
        rotation=rotation(gs),
        earned=earned(gs),
        crop=STAGES[y["index"]]["crop"],
        varieties=y["varieties"][:],
    )
