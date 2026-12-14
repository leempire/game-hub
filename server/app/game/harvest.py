"""风穗原野。20 Hz 同一块地只采一次。墙钟、收发和文件加载都在引擎外。"""

import math
import random

from . import harvest_kitchen as kitchen, harvest_rail as rail, harvest_rush as rush
from .landscape import clamp
from . import harvest_terrace as terrace, harvest_relics as relics
from . import harvest_pilot as pilot, harvest_years as years, harvest_career as career
from .harvest_world import CELL, CROPS, LIMIT, MILLS, RULES, SIZE, SPAWN_Z

HZ = RULES["rate"]
STEP = 1 / HZ
MAX_PLAYERS = 6
MODES = {"short": 0.17, "standard": 1, "long": 3.5, years.MODE: 1, rush.MODE: 0.68}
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

# 每人每季至多分配八张图纸，允许把两条路线研究到底。图纸来自团队，决策与费用归个人。
TRACKS = [
    dict(
        name="风力",
        icon="flash",
        nodes=[
            ["短桨", "顺风冷却从 22 秒缩短到 18 秒"],
            ["顺流", "陆地车速提高 15%，平时也生效"],
            ["展翼", "顺风期间割幅再扩大 25%"],
            ["乘风", "顺风时麦田收成从 2 倍变为 3 倍"],
        ],
    ),
    dict(
        name="育种",
        icon="leaf",
        nodes=[
            ["金穗", "稀有麦穗的基础收成从 6 倍变为 12 倍"],
            ["选优", "订单指定作物的收成提高 40%"],
            ["丰年", "收割金穗后，麦田收成提高 25%，持续 4 秒"],
            ["双实", "每格基础收成额外加 1，享受后续加成"],
        ],
    ),
    dict(
        name="机务",
        icon="cog",
        nodes=[
            ["转轮", "助手基础产量提高 40%，另加每秒 2 份"],
            ["拾穗", "每两格额外回收 1 份，享受脱粒和磨坊加成"],
            ["联轴", "顺风时助手自动产量翻倍"],
            ["轮班", "每次收割后 6 秒内，助手产量再翻倍"],
        ],
    ),
]
RESEARCH = dict(
    tracks=TRACKS, costs=[0, 0, 2400, 62000], awards=[1, 3, 6, 10], priority=3, duration=16, festival=35
)
BASE_ORDERS = (150, 630, 1470, 2380, 3300, 4550, 5450, 6200)
NONE = (0, 0, 0)


def _crops(gs):
    if "train" in gs:
        return rail.CROPS
    return terrace.CROPS if "flow" in gs else CROPS


def _order_goal(batch, n):
    base = BASE_ORDERS[min(batch, len(BASE_ORDERS) - 1)]
    return round(base * (1 + 0.63 * min(3, n - 1) + 0.4 * max(0, n - 4)))


def _papers(gs):
    done = gs["order"]["batch"]
    mills = 4 if gs.get("years", {}).get("index") else min(4, gs["mills"])
    return mills + sum(done >= n for n in RESEARCH["awards"])


def _delivery(gs, frame):
    order = gs["order"]
    if order["current"] < order["goal"]:
        return
    # 村庄把改良种子送回刚交货的产区，低产田收到更多提升。
    if "yields" in gs:
        crop = order["crop"]
        gs["yields"][crop] = min(gs["yields"][crop] + 1, max(4, _crops(gs)[crop]["value"] + 1))
    order["batch"] += 1
    order["crop"] = (order["crop"] + 1) % len(CROPS)
    count = sum(not p["departed"] for p in gs["players"].values())
    order["goal"] = _order_goal(order["batch"], count)
    order["current"] = 0
    order["until"] = frame + RESEARCH["duration"] * HZ


def research(gs, uid, i, level):
    p = _active(gs, uid)
    if "order" not in gs or type(i) is not int or not 0 <= i < len(TRACKS):
        raise ValueError("本季没有这项研究")
    if type(level) is not int or p["tech"][i] != level:
        raise ValueError("研究进度已变化")
    if level >= len(TRACKS[i]["nodes"]):
        raise ValueError("已经掌握全部技术")
    if sum(p["tech"]) >= _papers(gs):
        raise ValueError("图纸不足，完成订单或修复磨坊可获得图纸")
    cost = RESEARCH["costs"][level]
    if cost > p["coins"]:
        raise ValueError("谷币不足")
    p["coins"] -= cost
    p["tech"][i] += 1


def invest(gs, uid, index, level):
    years.invest(gs, _active(gs, uid), index, level)


def cook(gs, uid, i, revision):
    kitchen.choose(gs, _active(gs, uid), i, revision)


def modify(gs, uid, i, level):
    relics.tune(gs, _active(gs, uid), i, level)


def _cooldown(p):
    return POWER["cooldown"] - (4 if p.get("tech", NONE)[0] else 0)


def _helper(p, frame, orders=0, mills=0):
    units = value(p, 3)
    mechanical = p.get("tech", NONE)[2]
    if mechanical:
        units = units * 7 // 5 + 2
    if mechanical >= 3 and p["power"] > frame:
        units *= 2
    if mechanical >= 4 and p["overtime"] > frame:
        units *= 2
    units = units * (100 + career.power(p, career.FITTER)) // 100
    if "mods" in p:
        units = relics.helper(units, p)
    if k := p.get("kitchen"):
        units = units * (100 + k["helper"]) // 100
    if "draft" in p:
        units = rush.helper(p, units, mills)
    return years.process(p, units, orders) if "seals" in p else units


def catalog():
    return dict(
        rush=rush.CATALOG,
        kitchen=kitchen.CATALOG,
        relics=relics.CATALOG,
        career=career.CATALOG,
        years=years.CATALOG,
        pilot=pilot.PILOT,
        research=RESEARCH,
        upgrades=TRAITS,
        power=POWER,
        multipliers=MULTIPLIERS,
        rare=RARE,
        colors=COLORS,
    )


def create(players, seed, mode="standard", *, medals=None, region="prairie"):
    if region not in ("prairie", terrace.KEY, rail.KEY):
        raise ValueError("未找到农场地区")
    farm = rail if region == rail.KEY else terrace if region == terrace.KEY else None
    size = farm.SIZE if farm else SIZE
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
            tech=[0] * len(TRACKS),
            overtime=0,
            fertile=0,
            credit=0,
            fulfilled=0,
            navigator=0,
            pilot=None,
            guided=0,
        )
    # 多人目标随实际开局人数温和递增。掉线不改变达标线，正式离场按剩余人数折算。
    targets = goals(n, mode)
    picks = set(random.Random(seed).sample(range(size), size // 39))
    gs = dict(
        players=roster,
        frame=0,
        mode=mode,
        mills=0,
        stock=0,
        targets=targets,
        yields=[c["value"] for c in (farm.CROPS if farm else CROPS)],
        order=dict(batch=0, crop=0, goal=_order_goal(0, n), current=0, until=0),
        finished=False,
        reason="",
        seed=seed,
        rare=picks,
        cuts={},
        recent={},
    )
    if region == terrace.KEY:
        gs.update(region=region, flow=terrace.begin(n))
    elif region == rail.KEY:
        gs.update(region=region, train=rail.begin(n, HZ))
    career.attach(gs, medals or {})
    years.init(gs)
    relics.begin(gs)
    kitchen.begin(gs)
    rush.begin(gs)
    return gs


def goals(n, mode):
    return [round(k * MODES[mode] * (1 + 0.54 * min(3, n - 1) + 0.29 * max(0, n - 4))) for k in MILESTONES]


def value(p, i):
    return TRAITS[i]["levels"][p["levels"][i]]


def price(p, i):
    a = TRAITS[i]["prices"]
    j = p["levels"][i]
    return a[j] if j < len(a) else None


def effects(p, frame):
    wind = p["power"] > frame
    draft = p.get("tech", NONE)[0]
    return (
        value(p, 0) * (POWER["width"] if wind else 1) * (1.25 if wind and draft >= 3 else 1),
        value(p, 1) * (POWER["speed"] if wind else 1) * (1.15 if draft >= 2 else 1),
        value(p, 2) * ((3 if draft >= 4 else POWER["value"]) if wind else 1),
    )


def stop(gs, uid):
    if not gs or uid not in gs["players"]:
        return
    p = gs["players"][uid]
    p.update(dx=0, dz=0, speed=0, expires=0)
    if p.get("pilot"):
        p["pilot"] = None


def _active(gs, uid):
    if not gs or gs["finished"] or uid not in gs["players"] or gs["players"][uid]["departed"]:
        raise ValueError("当前不在收获季")
    return gs["players"][uid]


def draft(gs, uid, index, revision):
    rush.select(gs, _active(gs, uid), index, revision)


def assign(gs, uid, index, revision):
    career.switch(gs, _active(gs, uid), index, revision)


def drive(gs, uid, dx, dz, seq):
    p = _active(gs, uid)
    if (
        any(type(k) is not int or abs(k) > 100 for k in (dx, dz))
        or type(seq) is not int
        or not 0 <= seq < 2**31
    ):
        raise ValueError("行驶方向无效")
    if p.get("pilot"):
        p["pilot"] = None
    p.update(dx=dx, dz=dz, expires=gs["frame"] + MAX_AGE, seq=seq)
    if not dx and not dz:
        p["speed"] = 0


def navigate(gs, uid, world, index=None, *, follow=False):
    pilot.set_course(gs, _active(gs, uid), world, index, follow)


def tune(gs, uid, level):
    pilot.upgrade(gs, _active(gs, uid), level)


def home(gs, uid):
    p = _active(gs, uid)
    stop(gs, uid)
    p.update(x=(p["seat"] - (len(gs["players"]) - 1) * 0.5) * 6, z=SPAWN_Z, yaw=0.0)


def activate(gs, uid):
    p = _active(gs, uid)
    if gs["frame"] < p["ready"]:
        raise ValueError("顺风尚未蓄满")
    duration = value(p, 4) + (3 if years.tier(p, 0) >= 3 else 0)
    p.update(power=gs["frame"] + duration * HZ, ready=gs["frame"] + _cooldown(p) * HZ)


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
        if "years" in gs and gs["mills"] == len(MILLS) - 1 and years.remaining(gs):
            break
        gs["mills"] += 1
        if gs["mills"] == len(MILLS) and "rush" not in gs and not years.progress(gs):
            gs.update(finished=True, reason="restored")
            break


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
    if "millhouse" in gs:
        gs["millhouse"]["dose"] = kitchen.dose(left)
    if "train" in gs:
        gs["train"]["need"] = rail.quantity(left)
    y = gs.get("years")
    gs["targets"] = years.goals(left, y["index"], y["base"]) if y and y["index"] else goals(left, gs["mode"])
    if "order" in gs:
        order = gs["order"]
        order["goal"] = _order_goal(order["batch"], left)
        # 离场不产生一次交货，至少再交一格。
        order["current"] = min(order["current"], order["goal"] - 1)
    _progress(gs)


def _move(gs, world, p, frame):
    if p.get("pilot"):
        if p["pilot"]["lane"] is not None and p["navigator"] >= pilot.PILOT["gust"] and p["ready"] <= frame:
            activate(gs, p["id"])
        width, speed, _ = effects(p, frame)
        dx, dz, scale = pilot.steer(gs, world, p, width)
        length = math.hypot(dx, dz)
        if not length:
            p["speed"] = 0
            return
        speed = min(speed * scale, length * HZ)
    else:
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
    if route := p.get("pilot"):
        route["stalled"] = route["stalled"] + 1 if p["speed"] < 0.2 else 0
        if route["stalled"] >= HZ:
            stop(gs, p["id"])


def _gather(gs, p, f, rect, r, frame):
    a, b, c, d = rect
    x, z = p["x"], p["z"]
    if x + r < a or x - r > c or z + r < b or z - r > d:
        return 0
    crop = _crops(gs)[f["crop"]]
    start_area = p["area"]
    _, breed, mechanical = p.get("tech", NONE)
    base_value = gs["yields"][f["crop"]] if "yields" in gs else crop["value"]
    unit = base_value + (1 if breed >= 4 else 0)
    rare = (12 if breed else RARE) + career.power(p, career.BREEDER)
    draft_state = p.get("draft")
    if draft_state:
        rare += draft_state["levels"][2] * 8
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
                out += unit * rare
                if breed >= 3:
                    p["fertile"] = frame + 4 * HZ
            else:
                out += unit
    # 所有车共用本帧开始时的订单。用百分之一份记账，避免拆帧取整改变收益。
    if not out:
        return 0
    cells = p["area"] - start_area
    if "millhouse" in gs:
        gs["millhouse"]["raw"][f["crop"]] += cells
    if "flow" in gs:
        terrace.collect(gs["flow"], f["zone"], cells)
    elif "train" in gs:
        gs["train"]["bins"][f["crop"]] += cells
    if p.get("pilot"):
        p["guided"] += cells
    priority = False
    if order := gs.get("order"):
        priority = order["crop"] == f["crop"]
        fill = cells * (RESEARCH["priority"] if priority else 1)
        if priority and career.power(p, career.TRADER):
            fill += cells
        if priority and draft_state:
            fill += draft_state["levels"][5] * cells
        p["fulfilled"] += fill
        order["current"] += fill
    if mechanical >= 4:
        p["overtime"] = frame + 6 * HZ
    amount = out * (140 if priority and breed >= 2 else 100)
    if breed >= 3 and p["fertile"] > frame:
        amount = amount * 125 // 100
    amount += 50 * cells if mechanical >= 2 else 0
    amount = career.field(p, amount, priority)
    if draft_state:
        amount = rush.field(draft_state, p, amount, priority, frame)
    return years.cut(gs, p, f["crop"], cells, priority, amount) if "years" in gs else amount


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
    multi = "years" in gs
    bonus = years.team(gs) if multi else MULTIPLIERS[gs["mills"]]
    diverse = years.rotation(gs) if multi else 0
    order = gs.get("order")
    premium = 100 + RESEARCH["festival"] if order and order["until"] > frame else 100
    # 各玩家本帧使用相同的加成，轮换重叠地块的先后手。
    hunt = gs.get("relics")
    shared = hunt["bonus"] if hunt else 0
    field_bonus = gs["flow"]["bonus"] if "flow" in gs else 0
    train = gs.get("train")
    if train:
        field_bonus = train["permanent"] + (train["extra"] if frame <= train["until"] else 0)
    if "millhouse" in gs:
        kitchen.run(gs, frame, players, online)
    for i in range(len(players)):
        p = players[(i + frame) % len(players)]
        p["online"] = p["id"] in online and not p["departed"]
        if not p["online"]:
            stop(gs, p["id"])
            continue
        _move(gs, world, p, frame)
        if hunt:
            relics.search(hunt, p)
        width, _, factor = effects(p, frame)
        amount = 0
        if p["speed"] or frame % HZ == 0:
            for f, rect in zip(world.data["fields"], world.areas):
                amount += _gather(gs, p, f, rect, width * 0.5, frame)
        gain_rate = years.income(p, premium, diverse) if multi else rush.income(p, frame, premium)
        extra = (
            _helper(p, frame, order["batch"] if order else 0, gs["mills"]) * bonus * gain_rate // 100
            if frame % HZ == 0
            else 0
        )
        if amount and hunt:
            amount = relics.field(amount, p, frame, shared)
        if amount and (k := p.get("kitchen")):
            amount = amount * (100 + k["field"]) // 100
        if field_bonus:
            amount = amount * (100 + field_bonus) // 100
        if order:
            harvest, p["credit"] = divmod(amount * factor * bonus * gain_rate + p["credit"], 10000)
        else:
            harvest = amount * factor * bonus // 100
        gain = harvest + extra
        p["assisted"] += extra
        p["stock"] += gain
        gs["stock"] += gain
        p["coins"] += gain
    if "flow" in gs:
        terrace.settle(gs["flow"])
    if train:
        rail.settle(train, frame, HZ)
    if order:
        _delivery(gs, frame)
    _progress(gs)
    if "rush" in gs:
        rush.settle(gs)


def _driver(p, frame, papers, multiplier, orders=0, savings=0, mills=0):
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
        helper=_helper(p, frame, orders, mills),
    )
    if "seals" in p:
        result.update(seals=p["seals"][:], extra_seals=p["extra_seals"], available=savings)
    if papers is not None and "navigator" in p:
        result.update(navigator=p["navigator"], guided=p["guided"], pilot=None)
        if route := p["pilot"]:
            result["pilot"] = dict(
                field=route["field"], follow=route["follow"], working=route["lane"] is not None
            )
    if papers is not None:
        result.update(
            tech=p["tech"][:],
            papers=papers - sum(p["tech"]),
            fulfilled=p["fulfilled"],
            cooldown=_cooldown(p),
            output=result["helper"] * multiplier // 100,
            fertile=p["fertile"],
            overtime=p["overtime"],
        )
    return result


def summary(gs):
    return dict(
        game="harvest",
        **terrace.report(gs),
        **rail.report(gs),
        **rush.report(gs),
        **relics.report(gs),
        **({"millhouse": kitchen.report(gs["millhouse"])} if "millhouse" in gs else {}),
        **({"years": years.report(gs)} if "years" in gs else {}),
        deliveries=gs.get("order", {}).get("batch", 0),
        stock=gs["stock"],
        mills=gs["mills"],
        goal=gs["targets"][-1],
        mode=gs["mode"],
        reason=gs["reason"],
        seconds=gs["frame"] // HZ,
        players=[
            {
                k: p[k]
                for k in (
                    "id",
                    "name",
                    "seat",
                    "area",
                    "stock",
                    "assisted",
                    "rare",
                    "levels",
                    "departed",
                    "tech",
                    "fulfilled",
                    "navigator",
                    "guided",
                    "seals",
                    "extra_seals",
                    "mods",
                )
                if k in p
            }
            | ({"draft": rush.personal(gs, p, True)} if "draft" in p else {})
            | ({"career": career.stamp(gs, p)} if "career" in p else {})
            | ({"made": p["kitchen"]["made"][:]} if "kitchen" in p else {})
            for p in gs["players"].values()
        ],
    )


def snapshot(gs, since=None):
    # 完整快照包含全部尚在生长的地块。只在四秒内的连续连接发送增量。
    frame = gs["frame"]
    full = since is None or since < frame - HISTORY or since > frame or gs["finished"]
    targets = gs["targets"]
    papers = _papers(gs) if "order" in gs else None
    active = gs.get("order", {}).get("until", 0) > frame
    multi = "years" in gs
    bonus = years.team(gs) if multi else MULTIPLIERS[gs["mills"]]
    premium = 100 + RESEARCH["festival"] if active else 100
    diverse = years.rotation(gs) if multi else 0
    orders = gs.get("order", {}).get("batch", 0)
    result = dict(
        **terrace.report(gs),
        **rail.report(gs),
        **rush.report(gs),
        **relics.report(gs),
        **({"millhouse": kitchen.report(gs["millhouse"])} if "millhouse" in gs else {}),
        frame=frame,
        seed=gs["seed"],
        mode=gs["mode"],
        stock=gs["stock"],
        mills=gs["mills"],
        bonus=bonus,
        **({"years": years.report(gs)} if multi else {}),
        targets=targets[:],
        reason=gs["reason"],
        finished=gs["finished"],
        players=[
            _driver(
                p,
                frame,
                papers,
                bonus * (years.income(p, premium, diverse) if multi else rush.income(p, frame, premium)),
                orders,
                years.available(gs, p) if multi else 0,
                gs["mills"],
            )
            for p in gs["players"].values()
        ],
        full=full,
    )
    for row in result["players"]:
        p = gs["players"][row["id"]]
        if "draft" in p:
            row["draft"] = rush.personal(gs, p)
        if "kitchen" in p:
            row["kitchen"] = kitchen.personal(p["kitchen"])
        if "mods" in p:
            row.update(mods=p["mods"][:], gears=gs["relics"]["count"] - sum(p["mods"]))
        if "career" in p:
            row["career"] = career.report(gs, p)
    if papers is not None:
        result["order"] = gs["order"].copy()
        if "yields" in gs:
            result["yields"] = gs["yields"][:]
        if all("navigator" in p for p in gs["players"].values()):
            result["pilot_ready"] = pilot.unlocked(gs)
    if full:
        result["rare"] = sorted(gs["rare"])
        tiles = gs["cuts"].keys()
    else:
        result["base"] = since
        tiles = (tile for t in range(since + 1, frame + 1) for tile in gs["recent"].get(t, ()))
    result["cuts"] = [[k, gs["cuts"][k]] for k in tiles if gs["cuts"][k] > frame]
    return result
