"""Public rules for the rotating river objective and per-match talent choices."""
from math import hypot

from .starfall_map import WORLD, distance, walk

MODES = (
    dict(value="classic", label="经典推塔", blurb="三路推进，攻破敌方核心获胜。"),
    dict(value="conduit", label="灵脉争夺", blurb="跟随河道据点转移。独占得分，先集满灵能或攻破核心获胜。"),
)
ZONES = (("中庭", 1180, 1180), ("上游", 777, 777), ("下游", 1583, 1583))
SIEGE, DOUBLE = 3150, 1850
START, ROUND, RADIUS, GOAL, END = 150, 360, 160, 100, 4200
TALENTS = [
    dict(level=3, name="初醒", options=[
        dict(name="锋芒", text="攻击提高 18 点"),
        dict(name="坚甲", text="生命上限和当前生命提高 300 点"),
        dict(name="逐流", text="移速提高 14 点，生命上限提高 90 点"),
    ]),
    dict(level=7, name="共鸣", options=[
        dict(name="回响", text="三个技能的冷却缩短 18%"),
        dict(name="护心", text="受击后生命低于 35% 获 420 护盾，持续 4 秒，冷却 24 秒"),
        dict(name="和风", text="施放大招时为周围 210 范围的己方英雄回复 235 生命"),
    ]),
]
# The AI's choices are based only on its own hero and level.
PATHS = [(1, 1), (0, 0), (0, 0), (2, 1), (2, 2), (1, 2), (0, 2)]


def ready_tier(p):
    tier = len(p["talents"])
    return tier if tier < len(TALENTS) and p["level"] >= TALENTS[tier]["level"] else None


def learn(p, tier, index):
    if type(tier) is not int or ready_tier(p) != tier:
        raise ValueError("该层天赋未解锁或已选择")
    if type(index) is not int or not 0 <= index < len(TALENTS[tier]["options"]):
        raise ValueError("请选择有效天赋")
    p["talents"].append(index)
    if tier == 0:
        hp = (0, 300, 90)[index]
        p["power"] += 18 if index == 0 else 0
        p["speed"] += 14 if index == 2 else 0
        p["maximum"] += hp
        if p["hp"]:
            p["hp"] += hp


def resonance(p):
    return p["talents"][1] if len(p["talents"]) > 1 else None


def target(gs):
    return ZONES[max(0, gs["frame"]-START)//ROUND % len(ZONES)]


def zone_view(gs):
    if gs["mode"] != "conduit":
        return None
    label, x, y = target(gs)
    t = gs["frame"] - START
    return dict(name=label, x=x, y=y, radius=RADIUS, goal=GOAL, scores=gs["scores"],
                open=t >= 0, remaining=-t if t < 0 else ROUND-t % ROUND, owner=gs["owner"],
                contested=gs["contested"], rate=2 if gs["frame"] >= DOUBLE else 1)


def occupy(gs):
    t = gs["frame"] - START
    if t < 0:
        return
    name, x, y = target(gs)
    if t % ROUND == 0:
        gs.update(progress=0, notice="灵脉开启 · "+name, notice_until=gs["frame"]+26)
    inside = [p for p in gs["players"].values() if p["hp"] and hypot(p["x"]-x, p["y"]-y) <= RADIUS]
    teams = {p["team"] for p in inside}
    owner = next(iter(teams)) if len(teams) == 1 else None
    if owner is None or owner != gs["owner"]:
        gs["progress"] = 0
    gs.update(owner=owner, contested=len(teams) == 2)
    if owner is None:
        return
    gs["progress"] += 1
    if gs["progress"] < 10:
        return
    gs["progress"] = 0
    for p in inside:
        p["control"] += 1
    gs["scores"][owner] = min(GOAL, gs["scores"][owner] + (2 if gs["frame"] >= DOUBLE else 1))
    if gs["scores"][owner] == GOAL:
        gs.update(winner=owner, finished=True, reason="conduit")


def behind(gs, team):
    return gs["scores"][1-team] - gs["scores"][team] >= 15


def respawn(gs, p):
    # Respawn in small groups so isolated heroes can regroup for a contest.
    t = gs["frame"]
    if gs["mode"] == "conduit":
        return ((t + (50 if behind(gs, p["team"]) else 82) + 49) // 50) * 50
    return t + (195 if t >= SIEGE else 110)


def rotate(gs, p, speed, enemy):
    """Mid plus a player from each side lane contest. Use public zone coordinates."""
    _, x, y = target(gs)
    # Follow mid out of base first to avoid obstructions by jungle camps.
    if abs(p["x"]-p["y"]) > 500:
        x = y = 1180
    dx, dy = x-p["x"], y-p["y"]
    d = hypot(dx, dy)
    if d < RADIUS*.85:
        if enemy and enemy["kind"] == "hero":
            return
        # A melee hero standing at the centre cannot reach an archer at the rim.
        # Close within the circle. Ignore foes outside personal sight or beyond striking distance of its edge.
        if p["reach"] < RADIUS*.6:
            rivals = (u for u in gs["players"].values()
                      if u["team"] != p["team"] and u["hp"] and distance(p, u) <= WORLD["sight"]["hero"]
                      and hypot(u["x"]-x, u["y"]-y) <= RADIUS + p["reach"]*.55)
            rival = min(rivals, key=lambda u: distance(p, u), default=None)
            if rival:
                gap = distance(p, rival)
                if gap > p["reach"]:
                    walk(p, (rival["x"]-p["x"])*speed/gap, (rival["y"]-p["y"])*speed/gap)
                return
        if d < RADIUS*.48:
            return
    walk(p, dx*speed/d, dy*speed/d)
