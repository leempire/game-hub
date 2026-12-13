"""合作磨粉，各自加工。同一格谷物只能投入一次，产出的原料每位成员各一份。"""

from .harvest_world import RULES

RATE = RULES["rate"]
# 原料为四种谷物对应的粉，单个元组中选择一种，优先从余量最多的品种中扣。
RECIPES = [
    dict(
        name="行囊饼",
        icon="ellipse",
        needs=[[0, 1, 2, 3]],
        duration=16,
        field=[12, 17, 23],
        helper=[12, 17, 23],
    ),
    dict(name="双穗卷", icon="leaf", needs=[[0], [1]], duration=24, field=[32, 44, 58], helper=[0, 0, 0]),
    dict(name="山野汤", icon="flame", needs=[[2, 3]], duration=24, field=[0, 0, 0], helper=[108, 183, 258]),
    dict(
        name="四季宴",
        icon="sunny",
        needs=[[0], [1], [2], [3]],
        duration=36,
        field=[64, 82, 108],
        helper=[64, 82, 108],
    ),
]
MASTERY = [1, 3, 6]
CATALOG = dict(recipes=RECIPES, mastery=MASTERY, seconds=4)


def dose(players):
    return 80 + 32 * (players - 1)


def begin(gs):
    gs["millhouse"] = dict(dose=dose(len(gs["players"])), raw=[0] * 4, until=[0] * 4, bags=[0] * 4)
    for player in gs["players"].values():
        player["kitchen"] = dict(
            stock=[0] * 4, made=[0] * 4, next=-1, active=-1, until=0, field=0, helper=0, revision=0
        )


def choose(gs, p, index, revision):
    if "millhouse" not in gs:
        raise ValueError("下个收获季开放工坊")
    if type(index) is not int or not -1 <= index < len(RECIPES):
        raise ValueError("请选择工坊配方")
    k = p["kitchen"]
    if type(revision) is not int or revision != k["revision"]:
        raise ValueError("工坊配方已更新")
    if k["next"] == index:
        raise ValueError("已经选中这道配方")
    k.update(next=index, revision=revision + 1)


def _take(k, frame):
    i = k["next"]
    if i < 0:
        return
    recipe = RECIPES[i]
    stock = k["stock"]
    needed = [max(group, key=stock.__getitem__) for group in recipe["needs"]]
    if not all(stock[n] for n in needed):
        return
    for n in needed:
        stock[n] -= 1
    k["made"][i] += 1
    tier = sum(k["made"][i] >= n for n in MASTERY) - 1
    k.update(
        active=i,
        until=frame + recipe["duration"] * RATE,
        field=recipe["field"][tier],
        helper=recipe["helper"][tier],
    )


def run(gs, frame, players, online):
    # 四路独立计时，只在有料、换批或产出时改变状态。所有驾驶员同帧生效。
    h = gs["millhouse"]
    for i, until in enumerate(h["until"]):
        if until and frame < until:
            continue
        if until:
            h["until"][i] = 0
            h["bags"][i] += 1
            for p in players:
                if not p["departed"]:
                    p["kitchen"]["stock"][i] += 1
        if h["raw"][i] >= h["dose"]:
            h["raw"][i] -= h["dose"]
            h["until"][i] = frame + CATALOG["seconds"] * RATE
    for p in players:
        k = p["kitchen"]
        if k["until"] > frame:
            continue
        if k["active"] >= 0:
            k.update(active=-1, until=0, field=0, helper=0)
        if p["id"] in online and not p["departed"] and k["next"] >= 0:
            _take(k, frame)


def report(h):
    return dict(dose=h["dose"], raw=h["raw"][:], until=h["until"][:], bags=h["bags"][:])


def personal(k):
    return dict(k, stock=k["stock"][:], made=k["made"][:])
