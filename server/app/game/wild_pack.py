"""霜耳跟随、鸣嗥和拦截。只由灰狼的移动与长嗥按键驱动。"""

import math

FAMILY = dict(
    name="霜耳",
    need=2,
    dens=[3, 4, 5],
    voices=["岩牙", "松针", "草露"],
    distance=36,
    cooldown=320,
    bonus=40,
    chase=110,
    hold=84,
    speed=18.4,
    reward=14,
    xp=6,
    food=1,
)


def start():
    return dict(
        joined=False,
        meters=0,
        x=0,
        z=0,
        yaw=0,
        speed=0,
        target=-1,
        until=0,
        ready=0,
        calls=0,
        caught=0,
        helped=0,
        kin=[],
        blocked=0,
    )


def regroup(w, s):
    p = s.get("pack")
    if not p or not p["joined"]:
        return
    p.update(x=s["x"], z=s["z"], yaw=s["yaw"], speed=0, target=-1, until=0, caught=0, blocked=0)
    # 与主角错开身位，靠近障碍时优先留在可行走的位置。
    for off in (1.95, -1.95, math.pi):
        x = s["x"] + math.sin(s["yaw"] + off) * 2.4
        z = s["z"] - math.cos(s["yaw"] + off) * 2.4
        if clear(w, x, z):
            p.update(x=x, z=z)
            break


def clear(w, x, z):
    return (
        abs(x) <= w.limit
        and abs(z) <= w.limit
        and not w.blocked(x, w.ground(x, z) + 0.11, z, w.rules["radius"])
    )


def echo(w, s):
    for i in FAMILY["dens"]:
        d = w.data["places"][i]
        if (
            i in s["found"]
            and i not in s["pack"]["kin"]
            and math.hypot(d["x"] - s["x"], d["z"] - s["z"]) <= w.rules["explore"]
        ):
            return i
    return -1


def candidate(s):
    best = math.inf
    picked = -1
    u, v = math.sin(s["yaw"]), -math.cos(s["yaw"])
    for i, a in enumerate(s["beasts"]):
        if a["down"]:
            continue
        dx, dz = a["x"] - s["x"], a["z"] - s["z"]
        r = math.hypot(dx, dz)
        if r > FAMILY["distance"] or dx * u + dz * v < r * 0.15:
            continue
        score = 1.5 * r - 0.5 * (dx * u + dz * v)
        if score < best:
            best, picked = score, i
    return picked


def call(w, s):
    p = s["pack"]
    if s["stock"] < FAMILY["need"]:
        return
    if not p["joined"]:
        p["joined"] = True
        regroup(w, s)
    den = echo(w, s)
    if den != -1:
        p["kin"].append(den)
        p["ready"] = 0
        s["xp"] += FAMILY["reward"]
        return
    if s["tick"] < p["ready"] or p["target"] != -1:
        return
    i = candidate(s)
    if i == -1:
        return
    p.update(
        calls=p["calls"] + 1,
        target=i,
        until=s["tick"] + FAMILY["chase"],
        ready=s["tick"] + FAMILY["cooldown"] - FAMILY["bonus"] * len(p["kin"]),
    )


def credit(s, index):
    p = s.get("pack")
    if p and p["target"] == index:
        if p["caught"] > s["tick"]:
            p["helped"] += 1
            s["carry"] += FAMILY["food"]
            s["xp"] += FAMILY["xp"]
        p.update(target=-1, caught=0)


def advance(w, s, howl):
    if howl:
        call(w, s)
    p = s["pack"]
    if not p["joined"]:
        return
    tick = s["tick"]
    gap = math.hypot(p["x"] - s["x"], p["z"] - s["z"])
    if gap > 55 or p["blocked"] > 30:
        regroup(w, s)
        return
    i = p["target"]
    if i >= 0 and (tick >= p["until"] or s["beasts"][i]["down"]):
        p.update(target=-1, caught=0)
        i = -1
    if i >= 0:
        a = s["beasts"][i]
        x, z = a["x"], a["z"]
        if (
            not p["caught"]
            and math.hypot(x - p["x"], z - p["z"]) <= 2.15
            and clear(w, (x + p["x"]) * 0.5, (z + p["z"]) * 0.5)
        ):
            until = tick + FAMILY["hold"]
            p.update(caught=until, until=until)
            a.update(
                daze=max(a["daze"], until),
                alarm=tick - w.data["hunt"]["ambush"] - 1,
                flight=max(a["flight"], until),
            )
        if p["caught"]:
            # 并肩侧跑，让出扑击路径。
            x += math.cos(a["yaw"]) * 1.24
            z += math.sin(a["yaw"]) * 1.24
    else:
        x = s["x"] + math.sin(s["yaw"] + 1.85) * 2.15
        z = s["z"] - math.cos(s["yaw"] + 1.85) * 2.15
    dx, dz = x - p["x"], z - p["z"]
    length = math.hypot(dx, dz)
    p["speed"] = 0
    if length < (0.55 if i >= 0 else 0.95):
        p["blocked"] = 0
        return
    speed = FAMILY["speed"] if i >= 0 else min(FAMILY["speed"], max(3, s["speed"] + 2, length * 2.4))
    if w.ground(p["x"], p["z"]) <= -w.rules["depth"] + 0.001:
        speed = min(speed, w.rules["swim"] * 1.45)
    stride = min(length, speed / w.rules["rate"])
    yaw = math.atan2(dx, -dz)
    for off in (0, 0.82, -0.82, 1.48, -1.48):
        u = p["x"] + math.sin(yaw + off) * stride
        v = p["z"] - math.cos(yaw + off) * stride
        if clear(w, u, v):
            p["meters"] += stride
            p.update(x=u, z=v, yaw=yaw + off, speed=speed, blocked=0 if not off else p["blocked"] + 1)
            return
    p["blocked"] += 1
