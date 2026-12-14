"""丰收冲刺。所有队员共用模拟帧、得分与改装次数，各自选择方案。"""

import random

from .harvest_world import RULES

MODE = "rush"
SECONDS = 180
LIMIT = SECONDS * RULES["rate"]
MAX_LEVEL = 3
COMBO = 3
ORDERS = (1, 3, 6, 10)
TRACKS = [
    dict(name="田间", perk="手动收割 +55%"),
    dict(name="调度", perk="交货节庆期间全产量 +24%"),
    dict(name="机械", perk="自动收割 +24%"),
]
CARDS = [
    dict(name="精耕", note="田间收成 +13%"),
    dict(name="领航", note="手动收成 +34%"),
    dict(name="寻金", note="金穗倍率 +8"),
    dict(name="顺风", note="顺风时收成 +45%"),
    dict(name="专线", note="订单作物收成 +34%"),
    dict(name="直达", note="订单作物每格多交 1 份"),
    dict(name="欢庆", note="节庆期间全产量 +18%"),
    dict(name="巡田", note="非订单作物收成 +22%"),
    dict(name="车队", note="自动收成 +17%"),
    dict(name="联轴", note="助手收入 +110%"),
    dict(name="夜班", note="每座磨坊让助手多产 32%"),
    dict(name="冲线", note="最后 45 秒全产量 +33%"),
]
GRADES = ["未达标", "铜穗", "银穗", "金穗", "丰收王"]
SCALE = (4, 13, 32)
MAP_WEIGHT = {"prairie": 100, "terrace": 148, "rail": 205}
TEAM_WEIGHT = (100, 144, 154, 161, 165, 170)
CATALOG = dict(
    seconds=SECONDS, tracks=TRACKS, combo=COMBO, cards=CARDS, orders=ORDERS, grades=GRADES, maxLevel=MAX_LEVEL
)


def _deal(gs, p):
    d = p["draft"]
    rng = random.Random(f"{gs['seed']}:{p['seat']}:{d['revision']}")
    available = [i for i, count in enumerate(d["levels"]) if count < MAX_LEVEL]
    offered = []
    for start in range(0, len(CARDS), 4):
        pool = [i for i in available if start <= i < start + 4]
        # 十次选择不会用完一个分支的十二级。
        offered.append(rng.choice([i for i in pool if i not in d["offer"]] or pool))
    d["offer"] = offered


def begin(gs):
    if gs["mode"] != MODE:
        return
    gs["rush"] = dict(limit=LIMIT)
    for p in gs["players"].values():
        p["draft"] = dict(levels=[0] * len(CARDS), branches=[0] * 3, offer=[], revision=0, rerolls=2)
        _deal(gs, p)


def available(gs, d):
    deliveries = gs["order"]["batch"]
    return 1 + gs["mills"] + sum(deliveries >= t for t in ORDERS) - sum(d["branches"])


def select(gs, p, slot, revision):
    d = p.get("draft")
    if not d or available(gs, d) <= 0:
        raise ValueError("还没有改装机会")
    if type(revision) is not int or revision != d["revision"]:
        raise ValueError("本轮改装已变化")
    if type(slot) is not int or not -1 <= slot < len(d["offer"]):
        raise ValueError("请选择一项改装")
    if slot == -1:
        if not d["rerolls"]:
            raise ValueError("换牌次数已用完")
        d["rerolls"] -= 1
    else:
        i = d["offer"][slot]
        d["levels"][i] += 1
        d["branches"][i // 4] += 1
    d["revision"] += 1
    _deal(gs, p)


def field(d, p, amount, priority, frame):
    cards = d["levels"]
    extra = cards[0] * 13 + (cards[3] * 45 if p["power"] > frame else 0)
    extra += cards[4] * 34 if priority else cards[7] * 22
    if p.get("pilot"):
        extra += cards[8] * 17 + (24 if d["branches"][2] >= COMBO else 0)
    else:
        extra += cards[1] * 34 + (55 if d["branches"][0] >= COMBO else 0)
    return amount * (100 + extra) // 100


def income(p, frame, rate):
    d = p.get("draft")
    if not d:
        return rate
    extra = d["levels"][11] * 33 if frame > LIMIT * 3 // 4 else 0
    if rate > 100:
        extra += d["levels"][6] * 18 + (24 if d["branches"][1] >= COMBO else 0)
    return rate * (100 + extra) // 100


def helper(p, units, mills):
    levels = p["draft"]["levels"]
    return units * (100 + levels[9] * 110 + levels[10] * 32 * mills) // 100


def settle(gs):
    if gs["frame"] >= gs["rush"]["limit"]:
        gs.update(finished=True, reason="restored" if gs["stock"] >= gs["targets"][-1] else "timeout")


def report(gs):
    if "rush" not in gs:
        return {}
    count = sum(not p["departed"] for p in gs["players"].values()) or 1
    target = gs["targets"][-1]
    weight = MAP_WEIGHT[gs.get("region", "prairie")] * TEAM_WEIGHT[count - 1]
    thresholds = [target] + [target * scale * weight // 10000 for scale in SCALE]
    grade = sum(gs["stock"] >= t for t in thresholds)
    return dict(rush=dict(**gs["rush"], thresholds=thresholds, grade=grade, name=GRADES[grade]))


def personal(gs, p, final=False):
    d = p["draft"]
    if final:
        return dict(branches=d["branches"][:], levels=d["levels"][:])
    return dict(**{k: v[:] if isinstance(v, list) else v for k, v in d.items()}, available=available(gs, d))
