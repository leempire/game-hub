"""风穗原野。20 Hz 同一块地只采一次。墙钟、收发和文件加载都在引擎外。"""

import math
import random

from .landscape import clamp
from .harvest_world import CELL, CROPS, FIELDS, FIELD_BOUNDS, LIMIT, MILLS, RULES, SIZE, SPAWN_Z

HZ = RULES["rate"]
STEP = 1 / HZ
MAX_PLAYERS = 6
MODES = {"short": 0.17, "standard": 1, "long": 3.5}
MILESTONES = [460, 15000, 190000, 1430000, 6200000]
MULTIPLIERS = [1, 2, 3, 4, 6, 8]
TRAITS = [
    dict(
        name="加宽收割台",
        unit="米",
        note="单次经过覆盖的总宽度",
        icon="resize",
        levels=[3.8, 5.4, 7, 8.8, 11, 13.6, 16.2, 19.8],
        prices=[64, 282, 1330, 6808, 31860, 108500, 273000],
    ),
    dict(
        name="改良传动",
        unit="米/秒",
        note="平地最高车速",
        icon="speedometer",
        levels=[8.8, 10.4, 12.6, 15, 18, 21, 25],
        prices=[77, 468, 2470, 14490, 60480, 213900],
    ),
    dict(
        name="精细脱粒",
        unit="倍",
        note="每格的基础产量",
        icon="leaf",
        levels=[1, 2, 3, 5, 8, 12, 17, 25, 36],
        prices=[106, 570, 3078, 15180, 52380, 151900, 343000, 764400],
    ),
    dict(
        name="粮仓助手",
        unit="份/秒",
        note="自动产量，随磨坊加成",
        icon="people",
        levels=[0, 4, 13, 38, 102, 280, 610, 1230, 2380],
        prices=[139, 660, 2926, 11546, 40770, 133300, 378000, 959400],
    ),
    dict(
        name="蓄风装置",
        unit="秒",
        note="每次顺风的持续时间",
        icon="flash",
        levels=[5, 7, 9, 11, 13, 15],
        prices=[253, 1530, 10830, 52900, 259200],
    ),
]
POWER = dict(cooldown=22, value=2, speed=RULES["run"], width=1.24)
RARE = 6
COLORS = ["#D9502A", "#1D78C5", "#32A262", "#AD70D2", "#DD9C20", "#29B6B2"]
MAX_AGE = 22
HISTORY = 4 * HZ


def catalog():
    return dict(upgrades=TRAITS, power=POWER, multipliers=MULTIPLIERS, rare=RARE, colors=COLORS)


def create(players, seed, mode="standard"):
    n = len(players)
    if not 1 <= n <= MAX_PLAYERS or mode not in MODES:
        raise ValueError("农场人数或产量设置不正确")
    roster = {}
    for seat, user in enumerate(players):
        x = (seat - (n - 1) * 0.5) * 6
        roster[user["id"]] = dict(
            id=user["id"],
            seat=seat,
            name=user["nickname"],
            x=x,
            z=SPAWN_Z,
            yaw=0.0,
            dx=0,
            dz=0,
            expires=0,
            seq=0,
            speed=0,
            area=0,
            rare=0,
            stock=0,
            coins=0,
            levels=[0] * len(TRAITS),
            power=0,
            ready=0,
            departed=False,
            online=True,
            assisted=0,
        )
    # 多人目标随实际开局人数温和递增。掉线不改变达标线，正式离场按剩余人数折算。
    targets = goals(n, mode)
    picks = set(random.Random(seed).sample(range(SIZE), SIZE // 39))
    return dict(
        players=roster,
        frame=0,
        mode=mode,
        mills=0,
        stock=0,
        targets=targets,
        finished=False,
        reason="",
        seed=seed,
        rare=picks,
        cuts={},
        recent={},
    )


def goals(n, mode):
    return [round(k * MODES[mode] * (1 + 0.54 * (n - 1))) for k in MILESTONES]


def value(p, i):
    return TRAITS[i]["levels"][p["levels"][i]]


def price(p, i):
    a = TRAITS[i]["prices"]
    j = p["levels"][i]
    return a[j] if j < len(a) else None


def effects(p, frame):
    wind = p["power"] > frame
    return (
        value(p, 0) * (POWER["width"] if wind else 1),
        value(p, 1) * (POWER["speed"] if wind else 1),
        value(p, 2) * (POWER["value"] if wind else 1),
    )


def stop(gs, uid):
    if not gs or uid not in gs["players"]:
        return
    gs["players"][uid].update(dx=0, dz=0, speed=0, expires=0)


def _active(gs, uid):
    if not gs or gs["finished"] or uid not in gs["players"] or gs["players"][uid]["departed"]:
        raise ValueError("当前不在收获季")
    return gs["players"][uid]


def drive(gs, uid, dx, dz, seq):
    p = _active(gs, uid)
    if (
        any(type(k) is not int or abs(k) > 100 for k in (dx, dz))
        or type(seq) is not int
        or not 0 <= seq < 2**31
    ):
        raise ValueError("行驶方向无效")
    p.update(dx=dx, dz=dz, expires=gs["frame"] + MAX_AGE, seq=seq)
    if not dx and not dz:
        p["speed"] = 0


def home(gs, uid):
    p = _active(gs, uid)
    stop(gs, uid)
    p.update(x=(p["seat"] - (len(gs["players"]) - 1) * 0.5) * 6, z=SPAWN_Z, yaw=0.0)


def activate(gs, uid):
    p = _active(gs, uid)
    if gs["frame"] < p["ready"]:
        raise ValueError("顺风尚未蓄满")
    p.update(power=gs["frame"] + value(p, 4) * HZ, ready=gs["frame"] + POWER["cooldown"] * HZ)


def buy(gs, uid, i, level):
    p = _active(gs, uid)
    if type(i) is not int or not 0 <= i < len(TRAITS):
        raise ValueError("未找到这项改良")
    if type(level) is not int or p["levels"][i] != level:
        raise ValueError("改良等级已更新")
    need = price(p, i)
    if need is None:
        raise ValueError("已升到最高等级")
    if p["coins"] < need:
        raise ValueError("谷币不足")
    p["coins"] -= need
    p["levels"][i] += 1


def _progress(gs):
    while gs["mills"] < len(MILLS) and gs["stock"] >= gs["targets"][gs["mills"]]:
        gs["mills"] += 1
    if gs["mills"] == len(MILLS):
        gs.update(finished=True, reason="restored")


def depart(gs, uid):
    if gs["finished"] or gs["players"][uid]["departed"]:
        return
    p = gs["players"][uid]
    p.update(departed=True, online=False)
    stop(gs, uid)
    left = sum(not v["departed"] for v in gs["players"].values())
    if not left:
        gs.update(finished=True, reason="abandoned")
        return
    gs["targets"] = goals(left, gs["mode"])
    _progress(gs)


def _move(world, p, frame):
    if frame > p["expires"] and (p["dx"] or p["dz"]):
        p.update(dx=0, dz=0, speed=0)
    dx, dz = p["dx"], p["dz"]
    if not (dx or dz):
        return
    _, speed, _ = effects(p, frame)
    length = math.hypot(dx, dz)
    speed *= min(1, length / 100)
    x, z = p["x"], p["z"]
    if world.terrain(x, z) < 0.2:
        speed = min(RULES["swim"], speed)
    u = clamp(x + dx / length * speed * STEP, -LIMIT, LIMIT)
    v = clamp(z + dz / length * speed * STEP, -LIMIT, LIMIT)
    if world.blocked(u, world.ground(u, z) + 0.55, z, RULES["radius"]):
        u = x
    if world.blocked(u, world.ground(u, v) + 0.55, v, RULES["radius"]):
        v = z
    p.update(x=u, z=v, yaw=math.atan2(dx, -dz), speed=HZ * math.hypot(u - x, v - z))


def _gather(gs, p, f, rect, r, frame):
    a, b, c, d = rect
    x, z = p["x"], p["z"]
    if x + r < a or x - r > c or z + r < b or z - r > d:
        return 0
    crop = CROPS[f["crop"]]
    cols = f["cols"]
    first = max(0, math.floor((x - r - a) / CELL))
    end = min(cols, math.ceil((x + r - a) / CELL))
    out = 0
    cuts = gs["cuts"]
    until = frame + crop["seconds"] * HZ
    for row in range(max(0, math.floor((z - r - b) / CELL)), min(f["rows"], math.ceil((z + r - b) / CELL))):
        d2 = r * r - (z - b - (row + 0.5) * CELL) ** 2
        base = f["start"] + row * cols
        for col in range(first, end):
            if (x - a - (col + 0.5) * CELL) ** 2 > d2:
                continue
            tile = base + col
            if cuts.get(tile, 0) > frame:
                continue
            cuts[tile] = until
            gs["recent"].setdefault(frame, []).append(tile)
            p["area"] += 1
            if tile in gs["rare"]:
                p["rare"] += 1
                out += crop["value"] * RARE
            else:
                out += crop["value"]
    return out


def advance(gs, online, world):
    if gs["finished"]:
        return
    players = list(gs["players"].values())
    if not any(p["id"] in online and not p["departed"] for p in players):
        return
    frame = gs["frame"] = gs["frame"] + 1
    gs["recent"].pop(frame - HISTORY, None)
    if frame % HZ == 0:
        gs["cuts"] = {tile: t for tile, t in gs["cuts"].items() if t > frame}
    bonus = MULTIPLIERS[gs["mills"]]
    # 各玩家本帧使用相同的加成，轮换重叠地块的先后手。
    for i in range(len(players)):
        p = players[(i + frame) % len(players)]
        p["online"] = p["id"] in online and not p["departed"]
        if not p["online"]:
            stop(gs, p["id"])
            continue
        _move(world, p, frame)
        width, _, factor = effects(p, frame)
        amount = 0
        if p["speed"] or frame % HZ == 0:
            for f, rect in zip(FIELDS, FIELD_BOUNDS):
                amount += _gather(gs, p, f, rect, width * 0.5, frame)
        extra = value(p, 3) * bonus if frame % HZ == 0 else 0
        gain = amount * factor * bonus + extra
        p["assisted"] += extra
        p["stock"] += gain
        gs["stock"] += gain
        p["coins"] += gain
    _progress(gs)


def _driver(p, frame):
    width, speed, yield_rate = effects(p, frame)
    result = {
        key: p[key]
        for key in (
            "id",
            "name",
            "seat",
            "online",
            "departed",
            "area",
            "coins",
            "stock",
            "assisted",
            "rare",
            "power",
            "ready",
            "seq",
        )
    }
    result.update(
        x=round(p["x"], 3),
        z=round(p["z"], 3),
        yaw=round(p["yaw"], 4),
        speed=round(p["speed"], 3),
        levels=p["levels"][:],
        width=round(width, 3),
        max_speed=round(speed, 3),
        rate=yield_rate,
        helper=value(p, 3),
    )
    return result


def summary(gs):
    return dict(
        game="harvest",
        stock=gs["stock"],
        mills=gs["mills"],
        goal=gs["targets"][-1],
        mode=gs["mode"],
        reason=gs["reason"],
        seconds=gs["frame"] // HZ,
        players=[
            {
                k: p[k]
                for k in ("id", "name", "seat", "area", "stock", "assisted", "rare", "levels", "departed")
            }
            for p in gs["players"].values()
        ],
    )


def snapshot(gs, since=None):
    # 完整快照包含全部尚在生长的地块。只在四秒内的连续连接发送增量。
    frame = gs["frame"]
    full = since is None or since < frame - HISTORY or since > frame or gs["finished"]
    targets = gs["targets"]
    result = dict(
        frame=frame,
        seed=gs["seed"],
        mode=gs["mode"],
        stock=gs["stock"],
        mills=gs["mills"],
        bonus=MULTIPLIERS[gs["mills"]],
        targets=targets[:],
        reason=gs["reason"],
        finished=gs["finished"],
        players=[_driver(p, frame) for p in gs["players"].values()],
        full=full,
    )
    if full:
        result["rare"] = sorted(gs["rare"])
        tiles = gs["cuts"].keys()
    else:
        result["base"] = since
        tiles = (tile for t in range(since + 1, frame + 1) for tile in gs["recent"].get(t, ()))
    result["cuts"] = [[k, gs["cuts"][k]] for k in tiles if gs["cuts"][k] > frame]
    return result
