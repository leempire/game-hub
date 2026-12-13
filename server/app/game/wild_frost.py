"""雪豹的跃台、弹道与高处伏击。按输入首帧确定目标，空中不可瞬移。"""

import math

from . import wild
from .landscape import clamp
from .wild_frost_world import CAT as C, CHASE as H


def start(w):
    s = wild.start(w)
    s["cat"] = dict(
        prints=[],
        last=-1,
        streak=0,
        best=0,
        until=0,
        drops=0,
        shelf=-1,
        target=-1,
        high=False,
        origin=[],
        end=[],
        arch=0,
    )
    return s


def travel(w, s, i):
    wild.travel(w, s, i)
    s["cat"].update(last=-1, streak=0, until=0, shelf=-1, target=-1, high=False, origin=[], end=[], arch=0)


def learn(s, i):
    wild.learn(s, i, H)


def ledge(w, s):
    # 优先未探索的岩台，全部踩过后仍能重走练习连跳。
    cat = s["cat"]
    choices = []
    for i, (x, z) in enumerate(C["shelves"]):
        d = math.hypot(x - s["x"], z - s["z"])
        if not C["minHop"] < d <= C["climb"] or w.ground(x, z) > s["y"] + C["maxClimb"]:
            continue
        choices.append((i in cat["prints"], d, i))
    return min(choices)[2] if choices else -1


def seek(w, s, yaw):
    index = -1
    best = 1000
    for i, a in enumerate(s["beasts"]):
        if a["down"]:
            continue
        x, z = a["x"] - s["x"], a["z"] - s["z"]
        d = math.hypot(x, z)
        if d > C["distance"] * wild.factor(s, 2, H) + C["gain"]:
            continue
        drop = s["y"] - w.ground(a["x"], a["z"])
        if (
            drop < -C["up"]
            or drop > C["down"]
            or d > C["distance"] * wild.factor(s, 2, H) + (C["gain"] if drop >= C["drop"] else 0)
        ):
            continue
        turn = abs(math.remainder(math.atan2(x, -z) - yaw, math.tau))
        score = d + turn * C["turn"]
        if (turn <= C["aim"] or d < C["near"]) and score < best:
            best, index = score, i
    return index


def begin(w, s, ax, az, shelf):
    yaw = math.atan2(ax, -az) if ax or az else s["yaw"]
    cat = s["cat"]
    target = -1
    if shelf >= 0:
        x, z = C["shelves"][shelf]
    else:
        target = seek(w, s, yaw)
        if target >= 0:
            a = s["beasts"][target]
            x, z = a["x"], a["z"]
            # 已经惊动的目标只能短距预判，仍可能从落点逃开。
            lead = min(C["lead"], a["speed"] * C["leadTime"])
            x += math.sin(a["yaw"]) * lead
            z -= math.cos(a["yaw"]) * lead
        else:
            distance = C["distance"] * wild.factor(s, 2, H)
            x = s["x"] + math.sin(yaw) * distance
            z = s["z"] - math.cos(yaw) * distance
    x, z = clamp(x, -w.limit, w.limit), clamp(z, -w.limit, w.limit)
    y = w.ground(x, z)
    if w.blocked(x, y + 0.04, z, w.rules["radius"]):
        return False
    # 起跳前检查整条轨迹的净空。若陡崖或树石遮挡，取消起跳且不扣体力。
    arch = C["arch"]
    u, v, h = s["x"], s["z"], s["y"]
    for k in range(1, H["leap"]):
        t = k / H["leap"]
        tx, tz = u + (x - u) * t, v + (z - v) * t
        linear = h + (y - h) * t
        needed = (w.ground(tx, tz) - linear + 0.08) / (4 * t * (1 - t))
        if needed > C["rise"]:
            return False
        arch = max(arch, needed)
    for k in range(1, H["leap"]):
        t = k / H["leap"]
        if w.blocked(
            u + (x - u) * t,
            h + (y - h) * t + arch * 4 * t * (1 - t) + 0.05,
            v + (z - v) * t,
            w.rules["radius"],
        ):
            return False
    cat.update(
        origin=[u, h, v],
        end=[x, y, z],
        arch=arch,
        shelf=shelf,
        target=target,
        high=shelf < 0 and h - y >= C["drop"],
    )
    s.update(
        yaw=math.atan2(x - u, v - z),
        hit=False,
        sprint=False,
        leap=H["leap"],
        ready=s["tick"] + (C["recovery"] if shelf >= 0 else H["cooldown"]),
    )
    s["energy"] -= C["cost"] if shelf >= 0 else H["cost"]
    s["leaps"] += 1
    return True


def land(s):
    cat = s["cat"]
    i = cat["shelf"]
    if i >= 0:
        if i not in cat["prints"]:
            cat["prints"].append(i)
            s["xp"] += C["prints"]
        linked = cat["last"] != i and cat["until"] >= s["tick"]
        run = cat["streak"] + 1 if linked else 1
        cat.update(streak=run, best=max(cat["best"], run), last=i, until=s["tick"] + C["link"])
        if linked:
            s["energy"] = min(100, s["energy"] + C["refund"])
        wild._story(s, H)
    cat.update(shelf=-1, target=-1, high=False, origin=[], end=[], arch=0)
    s["speed"] = 0


def _step(w, s, ax, az, flags):
    shelf = bool(flags & 8)
    if (
        flags & 12
        and not s["leap"]
        and s["tick"] + 1 >= s["ready"]
        and s["energy"] >= (C["cost"] if shelf else H["cost"])
    ):
        i = ledge(w, s) if shelf else -1
        if not shelf or i >= 0:
            begin(w, s, ax, az, i)
    if not s["leap"]:
        wild._step(w, s, ax, az, flags & 3)
        return
    s["tick"] += 1
    cat = s["cat"]
    t = (1 + H["leap"] - s["leap"]) / H["leap"]
    u, h, v = cat["origin"]
    a, b, c = cat["end"]
    x, y, z = u + (a - u) * t, h + (b - h) * t + 4 * t * (1 - t) * cat["arch"], v + (c - v) * t
    step = math.hypot(s["x"] - x, s["z"] - z)
    s.update(x=x, y=y, z=z, speed=step * w.rules["rate"])
    s["meters"] += step
    wild._pack(w, s)
    s["leap"] -= 1
    if not s["leap"]:
        land(s)
        wild._sites(w, s)


def advance(w, s, orders):
    for n, ax, az, flags in orders:
        for i in range(n):
            _step(w, s, ax, az, flags if not i else flags & 3)
            wild._trail(w, s)
