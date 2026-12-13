"""鲸群协作。真实追逐到位后才允许成群捕获，声波本身没有捕获效果。"""

import math

from . import wild
from .landscape import clamp


def gather(w, s):
    p = s.setdefault("pod", dict(calls=0, sweeps=0, best=0, ready=0))
    p.update(
        x=s["x"] + 7 * math.cos(s["yaw"]),
        y=s["y"] - 0.9,
        z=s["z"] + 7 * math.sin(s["yaw"]),
        yaw=s["yaw"],
        speed=0,
        school=-1,
        begin=0,
        formed=0,
        end=0,
        cx=0,
        cy=0,
        cz=0,
    )


def _choose(s, b, yaw):
    best, index = math.inf, -1
    for i in range(0, len(s["beasts"]), b["count"]):
        pack = s["beasts"][i : i + b["count"]]
        alive = 0
        score = math.inf
        for a in pack:
            if a["down"]:
                continue
            dx, dz, dy = a["x"] - s["x"], a["z"] - s["z"], a["y"] - s["y"]
            d = math.sqrt(dx * dx + dz * dz + dy * dy)
            if d > b["radius"]:
                continue
            alive += 1
            score = min(score, d + 9 * (1 - math.cos(yaw - math.atan2(dx, -dz))))
        if alive >= 2 and score < best:
            best, index = score, i
    return index


def step(w, s, flags, yaw):
    p, b, t = s["pod"], w.data["pod"], s["tick"]
    if s["water"]["gasping"] or t >= p["end"]:
        p["school"] = -1
    elif (
        p["school"] >= 0
        and sum(not a["down"] for a in s["beasts"][p["school"] : p["school"] + b["count"]]) < 2
    ):
        p["school"] = -1
    if flags & 8 and not s["water"]["gasping"] and p["ready"] <= t:
        i = _choose(s, b, yaw)
        if i >= 0:
            fish = [a for a in s["beasts"][i : i + b["count"]] if not a["down"]]
            cx, cy, cz = (sum(a[k] for a in fish) / len(fish) for k in ("x", "y", "z"))
            if w.terrain(cx, cz) + 3.6 < min(0, cy + 2.6) and not w.blocked(cx, cy, cz, 2):
                p.update(
                    school=i,
                    cx=cx,
                    cy=min(-1.65, max(w.terrain(cx, cz) + 2.2, cy)),
                    cz=cz,
                    begin=t,
                    formed=0,
                    end=t + b["roundup"] + b["hold"],
                    ready=t + b["reuse"],
                    calls=p["calls"] + 1,
                )
                wild._story(s, w.data["hunt"])
    if p["school"] >= 0:
        phase = (t - p["begin"]) * 0.104
        x, y, z = (
            p["cx"] + 7 * math.cos(phase),
            p["cy"] - 0.45 + math.sin(phase) * 0.6,
            p["cz"] + 7 * math.sin(phase),
        )
        pace = 24
    else:
        x = s["x"] + 7 * math.cos(s["yaw"]) - 4 * math.sin(s["yaw"])
        y = s["y"] - 0.43 + 0.32 * math.sin(t * 0.06)
        z = s["z"] + 7 * math.sin(s["yaw"]) + 4 * math.cos(s["yaw"])
        pace = 21
    dx, dy, dz = x - p["x"], y - p["y"], z - p["z"]
    distance = math.sqrt(dx * dx + dy * dy + dz * dz)
    rate = w.rules["rate"]
    f = min(pace / rate / max(0.01, distance), 0.45)
    u, v = p["x"] + dx * f, p["z"] + dz * f
    floor = w.terrain(u, v) + 1.2
    if floor > -0.75 or w.blocked(u, max(floor, p["y"] + dy * f), v, 0.84):
        p["speed"] = 0
        if p["school"] < 0 and distance > 22:
            p.update(x=s["x"], y=s["y"], z=s["z"], yaw=s["yaw"])
        return
    p.update(x=u, y=clamp(p["y"] + dy * f, floor, -0.75), z=v, speed=distance * f * rate)
    if distance > 0.14:
        p["yaw"] = math.atan2(dx, -dz)
    if p["school"] >= 0 and not p["formed"] and t - p["begin"] >= b["roundup"] and distance < 5:
        p["formed"] = t


def corral(w, s, i, a):
    p = s["pod"]
    if p["school"] < 0 or not p["school"] <= i < p["school"] + w.data["pod"]["count"]:
        return False
    t = s["tick"] - p["begin"]
    theta = (i - p["school"]) * 1.57 + t * 0.081
    radius = 1.23 + max(0, 1 - t / w.data["pod"]["roundup"]) * 4.23
    x = p["cx"] + radius * math.sin(theta)
    y = p["cy"] + 0.48 * math.sin(theta * 2)
    z = p["cz"] + radius * math.cos(theta)
    dx, dy, dz = x - a["x"], y - a["y"], z - a["z"]
    f = min(0.26, 0.65 / max(0.01, math.sqrt(dx * dx + dy * dy + dz * dz)))
    x, z = a["x"] + dx * f, a["z"] + dz * f
    floor = w.terrain(x, z) + 0.5
    y = clamp(a["y"] + dy * f, floor, -0.55)
    if floor > -0.55 or w.blocked(x, y, z, 0.5):
        return False
    a.update(
        x=x,
        y=y,
        z=z,
        speed=math.hypot(dx, dz) * f * w.rules["rate"],
        yaw=math.atan2(dx, -dz),
        flight=0,
        alarm=-100,
    )
    return True


def sweep(w, s, i):
    p, b = s["pod"], w.data["pod"]
    k = p["school"]
    if k < 0 or not p["formed"] or not k <= i < k + b["count"]:
        return
    taken = 1
    for j in range(k, k + b["count"]):
        a = s["beasts"][j]
        if a["down"] or taken >= b["limit"]:
            continue
        dx, dy, dz = a["x"] - s["x"], a["y"] - s["y"], a["z"] - s["z"]
        if dx**2 + dy**2 + dz**2 > b["strike"] ** 2:
            continue
        x, y, z = s["x"] + dx * 0.5, s["y"] + dy * 0.5, s["z"] + dz * 0.5
        if y > w.terrain(x, z) and not w.blocked(x, y, z, 0.18):
            wild._capture(w, s, a, w.data["spawns"][j][0], False)
            taken += 1
    if taken >= 2:
        p.update(sweeps=p["sweeps"] + 1, best=max(taken, p["best"]), school=-1)
        s["xp"] += b["xp"]
        s["carry"] += b["food"]
        wild._story(s, w.data["hunt"])
