"""金雕飞行。只使用玩家的方向、动作和地图上可观察的猎物状态。"""

import math

from . import wild
from .landscape import clamp
from .wild_sky_world import AIR as R, CHASE as H, FLIGHT as F

DT = 1 / R["rate"]


def _spawn(s, used):
    s["air"] = dict(vy=0, bank=0, climbing=0, thermal=-1, used=used, target=-1, flying=False, rise=0)
    s["y"] += F["floor"]


def start(w):
    s = wild.start(w)
    _spawn(s, [])
    return s


def travel(w, s, i):
    wild.travel(w, s, i)
    _spawn(s, s["air"]["used"])


def learn(s, i):
    wild.learn(s, i, H)


def _turn(x):
    return (x + math.pi) % math.tau - math.pi


def _thermal(s):
    for i, (x, z, r, lift) in enumerate(F["lift"]):
        dx, dz = s["x"] - x, s["z"] - z
        r2 = (dx * dx + dz * dz) / (r * r)
        if r2 < 1:
            return i, lift * (1 - r2 * r2)
    return -1, 0.0


def _target(w, s, heading):
    # 指令只含朝向。服务器重算视锥和距离，禁止从背后、隔山或高空直接捕获。
    nearest, score = -1, math.inf
    for i, a in enumerate(s["beasts"]):
        if a["down"]:
            continue
        dx, dz = a["x"] - s["x"], a["z"] - s["z"]
        r = math.hypot(dx, dz)
        if r > F["cast"]:
            continue
        y = s["y"] - w.ground(a["x"], a["z"])
        yaw = math.atan2(dx, -dz)
        error = abs(_turn(yaw - heading))
        if y < -1 or y > F["cast"] or error > F["focus"] or abs(_turn(yaw - s["yaw"])) > F["lock"]:
            continue
        rank = error * 125 + math.hypot(r, y) * 0.15
        if rank < score:
            nearest, score = i, rank
    return nearest


def _step(w, s, ax, az, flags):
    s["tick"] += 1
    a = s["air"]
    moving = bool(ax or az)
    if not a["flying"] and not (moving or flags):
        wild._pack(w, s)
        return
    power = min(1.0, math.hypot(ax, az) / 100)
    heading = math.atan2(ax, -az) if moving else s["yaw"]
    if not a["flying"]:
        a["flying"] = True
        a["vy"] = F["launch"]
    if flags & 4 and not s["leap"] and s["ready"] <= s["tick"] and s["energy"] >= H["cost"]:
        s["leaps"] += 1
        s["energy"] -= H["cost"]
        s["leap"] = H["leap"]
        s["hit"] = False
        s["ready"] = s["tick"] + H["cooldown"]
        a["target"] = _target(w, s, heading)
        a["rise"] = 0
    dive = bool(s["leap"])
    down = not dive and bool(flags & 1)
    flap = bool(flags & 2) and not (dive or down) and s["energy"] >= (H["drain"] if s["sprint"] else 6)
    s["stealth"], s["sprint"] = down, flap
    index, lift = _thermal(s)
    if index != a["thermal"]:
        a["climbing"] = 0
        a["thermal"] = index
    if not dive and not down and lift > F["glide"]:
        a["climbing"] += 1
        if a["climbing"] >= F["liftFrames"] and index not in a["used"]:
            a["used"].append(index)
            s["xp"] += F["liftXp"]
            wild._story(s, H)
    if flap:
        s["energy"] = max(0, s["energy"] - H["drain"])
    elif not dive:
        recover = H["recovery"] * wild.factor(s, 3, H) * (0.51 + 0.0049 * s["food"])
        s["energy"] = min(100, s["energy"] + recover * (2.1 if lift > 2 else 1.0))
    s["food"] = max(0, s["food"] - H["digestion"] * (2 if flap else 1))
    if dive:
        speed = H["jumpSpeed"] * wild.factor(s, 2, H)
        vy = -F["drop"] * 0.76
        if a["target"] >= 0:
            prey = s["beasts"][a["target"]]
            dx, dz = prey["x"] - s["x"], prey["z"] - s["z"]
            length = max(0.01, math.hypot(dx, dz))
            height = s["y"] - w.ground(prey["x"], prey["z"]) - F["floor"]
            lead = min(0.15, length / speed) * prey["speed"]
            heading = math.atan2(dx + math.sin(prey["yaw"]) * lead, -dz + math.cos(prey["yaw"]) * lead)
            speed = min(speed, max(4, length * R["rate"]), max(5, length * F["drop"] / max(1, height)))
            vy = clamp(-height * speed / length, -F["drop"], F["pullup"])
        a["vy"] = vy
    else:
        if not moving:
            # 没有摇杆输入时缓慢盘旋，也可以原地借风爬升。
            heading += F["circle"] * DT
        speed = (F["slow"] + (R["speed"] - F["slow"]) * power) * wild.factor(s, 0, H)
        if down:
            speed *= 1.22
        vy = -F["descend"] if down else lift + (F["flap"] if flap else -F["sink"])
        if a["rise"] > 0:
            vy = max(vy, F["pullup"])
            a["rise"] -= 1
        a["vy"] += (vy - a["vy"]) * 0.23
    turn = F["turn"] * DT * (1.55 if dive else 1)
    steer = clamp(_turn(heading - s["yaw"]), -turn, turn)
    a["bank"] += (clamp(steer / (DT * 1.6), -1, 1) - a["bank"]) * 0.21
    yaw = _turn(s["yaw"] + steer)
    x, z = s["x"], s["z"]
    u, v = x + math.sin(yaw) * speed * DT, z - math.cos(yaw) * speed * DT
    if abs(u) > w.limit or abs(v) > w.limit:
        u, v = clamp(u, -w.limit, w.limit), clamp(v, -w.limit, w.limit)
        yaw = math.atan2(-u, v)
    base = w.ground(u, v)
    minimum = base + F["floor"]
    y = clamp(s["y"] + a["vy"] * DT, minimum, max(minimum, F["ceiling"]))
    # 低飞靠近岩体、树干或陡壁时，先减速抬升，允许横向离开。
    if minimum > s["y"] + 1.55 or w.blocked(u, y, v, R["radius"]):
        u, v = x, z
        y = s["y"] + F["flap"] * DT
        a["rise"] = F["brake"]
        s["leap"] = 0
    a["vy"] = (y - s["y"]) * R["rate"]
    s["meters"] += math.sqrt((x - u) ** 2 + (z - v) ** 2 + (s["y"] - y) ** 2)
    s.update(x=u, z=v, y=y, yaw=yaw, speed=speed)
    wild._pack(w, s)
    wild._sites(w, s)
    if dive:
        s["leap"] = 0 if s["hit"] else max(0, s["leap"] - 1)
        if not s["leap"]:
            a["rise"], a["target"] = F["brake"], -1
            a["vy"] = F["pullup"]


def advance(w, s, orders):
    for n, ax, az, flags in orders:
        for j in range(n):
            _step(w, s, ax, az, flags if not j else flags & 3)
            wild._trail(w, s)
