"""碧流湖。换气、鱼群运动、捕食与采贝全部只使用固定步长和玩家输入。"""

import math
from . import wild, wild_pod
from .landscape import clamp
from .wild_lake_world import FISHING as H, LAKE as R, WATER as W

DT = 1 / R["rate"]


def _fish(w, i):
    a = wild._animal(i, w.data["spawns"])
    a["y"] = w.data["levels"][i]
    return a


def start(w):
    s = wild.start(w)
    s["water"] = dict(vy=0, oxygen=100, gasping=False, shells=[], deep=False, target=-1)
    s["beasts"] = [_fish(w, i) for i in range(len(s["beasts"]))]
    return s


def travel(w, s, i):
    wild.travel(w, s, i)
    s["water"].update(vy=0, oxygen=100, gasping=False, target=-1)


def learn(s, i):
    wild.learn(s, i, H)


def _distance(s, a):
    return math.sqrt((s["x"] - a["x"]) ** 2 + (s["y"] - a["y"]) ** 2 + (s["z"] - a["z"]) ** 2)


def _target(s, heading, water=W):
    nearest, score = -1, math.inf
    for i, a in enumerate(s["beasts"]):
        if a["down"] or abs(s["y"] - a["y"]) > water["drop"]:
            continue
        d = _distance(s, a)
        if d > water["cast"]:
            continue
        yaw = math.atan2(a["x"] - s["x"], s["z"] - a["z"])
        delta = abs((yaw - heading + math.pi) % math.tau - math.pi)
        if delta > water["focus"]:
            continue
        cost = delta * 17 + d * 0.37
        if cost < score:
            nearest, score = i, cost
    return nearest


def _school(w, s):
    H = w.data["hunt"]
    tick = s["tick"]
    alert = wild.factor(s, 1, H)
    for i, a in enumerate(s["beasts"]):
        if a["down"]:
            if a["down"] > tick:
                continue
            a = s["beasts"][i] = _fish(w, i)
        dx, dz = a["x"] - s["x"], a["z"] - s["z"]
        if dx * dx + dz * dz > H["view"] ** 2:
            if a["flight"] and tick > a["flight"]:
                s["beasts"][i] = _fish(w, i)
            continue
        k, hx, hz = w.data["spawns"][i]
        fish = w.data["species"][k]
        d = _distance(s, a)
        if (
            s["leap"]
            and not s["hit"]
            and d <= H["touch"] + fish["size"]
            and ("pod" not in s or s["water"]["target"] in (-1, i))
        ):
            x, z = a["x"] - 0.5 * dx, a["z"] - 0.5 * dz
            y = (s["y"] + a["y"]) * 0.5
            if y > w.terrain(x, z) and not w.blocked(x, y, z, 0.065):
                surprise = a["flight"] <= tick or tick - a["alarm"] <= H["ambush"]
                s["hit"] = True
                wild._capture(w, s, a, k, surprise)
                if "pod" in s:
                    wild_pod.sweep(w, s, i)
                continue
        if "pod" in s and wild_pod.corral(w, s, i, a):
            continue
        if d < fish["alert"] * alert:
            if tick >= a["flight"]:
                a["alarm"] = tick
            a["flight"] = tick + H["aggro"]
        phase = tick * 0.031 + hx * 0.088 + hz * 0.063
        if a["flight"] > tick:
            yaw = math.atan2(dx, -dz) + math.sin(i * 4.86 + tick * 0.22) * fish["zig"]
            speed = fish["speed"] * (0.47 if tick - a["alarm"] < 6 else 1.0)
            y = a["y"] + clamp((a["y"] - s["y"]) * 0.43 - 0.73, -2.4, 1.75) * DT
        else:
            # 相邻个体共享水流的相位，在各自的活动点附近巡游。
            u, v = hx + 2.4 * math.sin(phase) - a["x"], hz + 2.05 * math.cos(phase * 0.87) - a["z"]
            yaw = math.atan2(u, -v)
            speed = min(1.2 if abs(u) + abs(v) < 6 else 2.8, math.hypot(u, v) * 1.34)
            y = a["y"] + clamp((w.data["levels"][i] + 0.42 * math.cos(phase) - a["y"]) * 0.14, -0.08, 0.08)
        a["speed"] = 0
        for turn in (0, 1.34, -1.34, math.pi):
            heading = yaw + turn
            x = a["x"] + math.sin(heading) * speed * DT
            z = a["z"] - math.cos(heading) * speed * DT
            base = w.terrain(x, z) + 0.42
            if base > -0.6:
                continue
            level = clamp(y, base, -0.55)
            if not w.blocked(x, level, z, fish["size"] * 0.52):
                a.update(x=x, y=level, z=z, yaw=heading, speed=speed)
                break


def _riverbed(w, s, p):
    H, W = w.data["hunt"], w.data["water"]
    if not p["deep"] and s["y"] <= -W["deep"]:
        p["deep"] = True
        wild._story(s, H)
    r = W["shellRadius"]
    for i, (x, z) in enumerate(W["shells"]):
        if i in p["shells"] or abs(s["x"] - x) > r or abs(s["z"] - z) > r:
            continue
        if (s["x"] - x) ** 2 + (s["z"] - z) ** 2 + (s["y"] - w.terrain(x, z) - 0.36) ** 2 < r * r:
            p["shells"].append(i)
            s["xp"] += W["shellXp"]
            wild._story(s, H)


def _step(w, s, ax, az, flags):
    H, R, W = w.data["hunt"], w.rules, w.data["water"]
    s["tick"] += 1
    p = s["water"]
    yaw = math.atan2(ax, -az) if ax or az else s["yaw"]
    if (
        flags & 4
        and not s["leap"]
        and not p["gasping"]
        and s["ready"] <= s["tick"]
        and s["energy"] >= H["cost"]
    ):
        s["leap"] = H["leap"]
        s["leaps"] += 1
        s["energy"] -= H["cost"]
        s["hit"] = False
        s["ready"] = s["tick"] + H["cooldown"]
        p["target"] = _target(s, yaw, W)
        s["yaw"] = yaw
    dash = bool(s["leap"])
    down = bool(flags & 1) and not (dash or p["gasping"])
    up = p["gasping"] or (bool(flags & 2) and not (down or dash))
    s["stealth"], s["sprint"] = down, up
    if dash:
        speed = H["jumpSpeed"] * wild.factor(s, 2, H)
        yaw = s["yaw"]
        p["vy"] = 0
        if p["target"] >= 0:
            a = s["beasts"][p["target"]]
            dx, dz, dy = a["x"] - s["x"], a["z"] - s["z"], a["y"] - s["y"]
            length = max(0.01, math.hypot(dx, dz))
            lead = min(0.105, length / speed) * a["speed"]
            yaw = math.atan2(dx + math.sin(a["yaw"]) * lead, -dz + math.cos(a["yaw"]) * lead)
            speed = min(speed, length * R["rate"])
            p["vy"] = clamp(dy * speed / length, -W["vertical"], W["vertical"])
    else:
        speed = R["speed"] * min(1, math.hypot(ax, az) / 100) * wild.factor(s, 0, H)
        vy = -W["sink"] if down else W["rise"] if up else 0
        p["vy"] += (vy - p["vy"]) * 0.38
        gain = H["recovery"] * (0.54 + 0.0046 * s["food"])
        s["energy"] = min(100, s["energy"] + gain * (0.83 if speed else 1.45))
    x, y, z = s["x"], s["y"], s["z"]
    u, v = x + math.sin(yaw) * speed * DT, z - math.cos(yaw) * speed * DT
    # 先分轴检测水岸，再依据新位置限制高度。顺着岸游可以滑出狭窄水湾。
    nx = w.terrain(u, z) + W["floor"]
    if nx > W["surface"] or w.blocked(u, max(y, nx), z, R["radius"]):
        u = x
    nz = w.terrain(u, v) + W["floor"]
    if nz > W["surface"] or w.blocked(u, max(y, nz), v, R["radius"]):
        v = z
    level = clamp(y + p["vy"] * DT, w.terrain(u, v) + W["floor"], W["surface"])
    if level < y and w.blocked(u, level, v, R["radius"]):
        level = y
    p["vy"] = (level - y) * R["rate"]
    delta = math.sqrt((x - u) ** 2 + (z - v) ** 2 + (y - level) ** 2)
    s["meters"] += delta
    s.update(x=u, y=level, z=v, yaw=yaw, speed=math.hypot(x - u, z - v) * R["rate"])
    s["food"] = max(0, s["food"] - H["digestion"] * (2 if dash else 1)) if delta > 0.0001 else s["food"]
    if level >= W["breath"]:
        p["oxygen"] = min(100, p["oxygen"] + W["airGain"])
        if p["oxygen"] >= W["low"]:
            p["gasping"] = False
    else:
        p["oxygen"] = max(0, p["oxygen"] - W["airUse"] * (1.72 if dash else 1) / wild.factor(s, 3, H))
        if not p["oxygen"]:
            p["gasping"] = True
            s["leap"] = 0
    if "pod" in s:
        wild_pod.step(w, s, flags, yaw)
    _school(w, s)
    _riverbed(w, s, p)
    wild._sites(w, s)
    if dash:
        s["leap"] = 0 if s["hit"] else max(0, s["leap"] - 1)
        if not s["leap"]:
            p["target"] = -1


def advance(w, s, orders):
    for n, x, z, flags in orders:
        for frame in range(n):
            _step(w, s, x, z, flags if not frame else flags & 3)
            wild._trail(w, s)
