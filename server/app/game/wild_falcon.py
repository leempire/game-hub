"""游隼的空中鸟群、追逐和回旋。组内各有独立相位和受惊帧。"""

import math
from . import wild


def hatch(w, s):
    s["sail"] = dict(charges=0, until=0, climbs=0, streak=0, best=0, chain=0, high=False, steep=0)
    flock(w, s)


def soar(w, s, flags):
    q = s["sail"]
    pattern = w.data["ride"]
    if flags & 8 and not s["leap"] and q["charges"] > 0 and q["until"] <= s["tick"]:
        q["charges"] -= 1
        q["until"] = s["tick"] + pattern["frames"]
        q["climbs"] += 1
        s["energy"] = min(100, s["energy"] + pattern["recover"])
        wild._story(s, w.data["hunt"])
    return q["until"] > s["tick"]


def flock(w, s):
    tick = s["tick"]
    q = s["sail"]
    pattern = w.data["ride"]
    book = w.data["hunt"]
    hide = wild.factor(s, 1, book)
    if tick > q["chain"]:
        q["streak"] = 0
    for i, a in enumerate(s["beasts"]):
        if a["down"]:
            if tick < a["down"]:
                continue
            a.update(down=0, alarm=-100)
        cx, cz, h, r, phase, step = pattern["lanes"][i]
        k = w.data["spawns"][i][0]
        prey = w.data["species"][k]
        avoid = tick - a["alarm"]
        # 受惊后略微向外偏转。回到原航线时高度与方向连续。
        sidestep = math.sin(avoid * math.pi / pattern["escape"]) if 0 < avoid < pattern["escape"] else 0
        t = phase + step * tick + sidestep * 0.17
        u, v = math.sin(t), math.cos(t)
        x = cx + u * r
        y = h + math.sin(2 * t + 0.23) * 3.1 + sidestep * 2.65
        z = cz - v * r * 0.69
        speed = math.hypot(x - a["x"], z - a["z"]) * w.rules["rate"] if tick and a.get("y") is not None else 0
        a.update(x=x, y=y, z=z, speed=min(18, speed), yaw=math.atan2(v * step, -u * step * 0.69))
        if abs(x - s["x"]) > book["view"] or abs(z - s["z"]) > book["view"]:
            continue
        d = math.hypot(x - s["x"], y - s["y"], z - s["z"])
        if d <= prey["alert"] * hide and tick - a["alarm"] > 2 * pattern["escape"]:
            a.update(alarm=tick, flight=tick + pattern["escape"])
        if not s["leap"] or s["hit"] or s["air"]["target"] not in (-1, i) or d > book["touch"] + prey["size"]:
            continue
        s["hit"] = True
        q["charges"] = min(pattern["charges"], q["charges"] + 1)
        q["streak"] += 1
        q["chain"] = tick + pattern["combo"]
        q["best"] = max(q["best"], q["streak"])
        if q["streak"] >= 2:
            s["xp"] += pattern["bonus"]
            s["carry"] += 1
        if q["high"]:
            q["steep"] += 1
        wild._capture(w, s, a, k, q["high"])
