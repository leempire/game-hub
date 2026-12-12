"""星陨峡谷。所有时间量均为 100ms 模拟帧，全图公开。"""
from math import hypot

STEP = .1
LIMIT = 4800
BASE = [(110, 860), (880, 110)]
LANES = [
    [BASE[0], (110, 120), (150, 76), (820, 76), BASE[1]],
    BASE,
    [BASE[0], (175, 890), (870, 890), (910, 850), (910, 160), BASE[1]],
]
TOWERS = [[(110, 430), (337, 639), (583, 890)], [(438, 76), (652, 331), (910, 540)]]
CAMPS = [(230, 600), (455, 661), (540, 285), (762, 369)]
HEROES = [
    dict(name="凛锋", role="战士", hp=1680, power=98, reach=47, speed=50,
         skills=["横扫", "铁壁", "天裂"], text="近身横扫 · 护盾 · 震击眩晕"),
    dict(name="青翎", role="射手", hp=1060, power=111, reach=135, speed=53,
         skills=["连珠", "疾行", "箭雨"], text="三连射 · 加速 · 范围箭雨"),
    dict(name="夜璇", role="法师", hp=1120, power=90, reach=125, speed=49,
         skills=["星爆", "冰封", "陨星"], text="范围爆发 · 定身眩晕 · 大范围陨星"),
    dict(name="烬影", role="刺客", hp=1220, power=120, reach=45, speed=61,
         skills=["突袭", "影步", "焚心"], text="突进斩击 · 加速 · 低血量斩杀"),
    dict(name="绯莲", role="辅助", hp=1300, power=80, reach=115, speed=51,
         skills=["花落", "回春", "莲华"], text="远程花击 · 群体回复 · 群体护盾"),
]
ITEMS = [
    dict(name="逐风靴", cost=220, speed=12, text="移速 +12"),
    dict(name="破晓刃", cost=320, power=42, text="攻击 +42"),
    dict(name="玄铁甲", cost=300, hp=480, text="生命上限 +480"),
    dict(name="流光环", cost=380, haste=2, text="普攻间隔缩短 0.2 秒"),
    dict(name="赤髓玉", cost=440, drain=22, text="普攻吸血 22%"),
    dict(name="天穹冠", cost=540, power=55, hp=300, text="攻击 +55 · 生命 +300"),
]
COOLDOWNS = (45, 90, 165)
MOBILE = ("hero", "minion", "camp")


def assign(players, player, team=None):
    counts = [sum(p.get("team") == i for p in players if p is not player) for i in range(2)]
    if team is None:
        team = int(counts[0] > counts[1])
    if type(team) is not int or team not in (0, 1) or counts[team] >= 5:
        raise ValueError("阵营无效或已满，请与对方换座")
    player["team"] = team
    if "hero" not in player:
        used = {p["hero"] for p in players if p is not player and p["team"] == team}
        player["hero"] = next(i for i in range(len(HEROES)) if i not in used)


def _unit(key, kind, team, pos, hp, power, reach, **kwargs):
    return dict(key=key, kind=kind, team=team, x=pos[0], y=pos[1], hp=hp, maximum=hp,
                power=power, reach=reach, attack=0, stunned=0, shield=0, **kwargs)


def create(players):
    if len(players) != 10 or sum(p["team"] == 0 for p in players) != 5:
        raise ValueError("两队各需五席，可用人机补齐")
    if not all(p["connected"] for p in players):
        raise ValueError("需所有玩家在线")
    gs = dict(players={}, units=[], frame=0, kills=[0, 0], finished=False, winner=None,
              reason="", effects=[], notice="", notice_until=0)
    for team in range(2):
        gs["units"].append(_unit(f"b{team}", "core", team, BASE[team], 3000, 150, 148, locked=True))
        for lane, xy in enumerate(TOWERS[team]):
            gs["units"].append(_unit(f"t{team}{lane}", "tower", team, xy, 2400, 155, 148))
        for seat, p in enumerate(p for p in players if p["team"] == team):
            h = HEROES[p["hero"]]
            uid = p["id"]
            x, y = BASE[team]
            pos = (x + (seat - 2) * 26, y + (2 * team - 1) * (68 - abs(seat - 2) * 22))
            gs["players"][uid] = _unit(
                f"h{uid}", "hero", team, pos, h["hp"], h["power"], h["reach"],
                id=uid, name=p["nickname"] or p["username"], hero=p["hero"], speed=h["speed"],
                bot=bool(p.get("is_bot")), departed=False, auto=True, lane=seat % 3, waypoint=1,
                gold=240, kills=0, deaths=0, items=[], haste=0, drain=0, cd=[0]*3, respawn=0,
                boost=0, barrier=0, recall=0, dx=0, dy=0, moving_until=0)
    for i, pos in enumerate(CAMPS):
        gs["units"].append(_unit(f"j{i}", "camp", -1, pos, 820, 74, 95, respawn=0))
    return gs


def stop(gs, uid):
    gs["players"][uid].update(dx=0, dy=0, moving_until=0, recall=0)


def depart(gs, uid):
    stop(gs, uid)
    gs["players"][uid]["departed"] = True
    if all(p["bot"] or p["departed"] for p in gs["players"].values()):
        gs.update(finished=True, reason="aborted")


def _buy(p, i):
    if type(i) is not int or not 0 <= i < len(ITEMS):
        raise ValueError("装备不存在")
    item = ITEMS[i]
    if i in p["items"] or p["gold"] < item["cost"]:
        raise ValueError("已拥有或金币不足")
    p["gold"] -= item["cost"]
    p["items"].append(i)
    for stat in ("power", "speed", "haste", "drain"):
        p[stat] += item.get(stat, 0)
    bonus = item.get("hp", 0)
    p["maximum"] += bonus
    if p["hp"]:
        p["hp"] += bonus


def action(gs, uid, data):
    p = gs["players"][uid]
    if gs["finished"] or p["departed"]:
        return
    op = data.get("op")
    if op == "buy":
        _buy(p, data.get("index"))
    elif op == "move":
        dx, dy = data.get("dx"), data.get("dy")
        if not all(type(v) in (int, float) and -1 <= v <= 1 for v in (dx, dy)):
            raise ValueError("方向无效")
        norm = max(1, hypot(dx, dy))
        p.update(dx=dx/norm, dy=dy/norm, moving_until=gs["frame"]+6)
        if dx or dy:
            p["recall"] = 0
    elif op == "auto":
        p["auto"] = not p["auto"]
    elif p["hp"] and p["stunned"] <= gs["frame"]:
        if op == "recall":
            stop(gs, uid)
            p["recall"] = gs["frame"] + 30
        elif op == "skill":
            i = data.get("index")
            if type(i) is not int or i not in range(3):
                raise ValueError("技能不存在")
            if not _cast(gs, p, i, _all(gs)):
                raise ValueError("技能冷却中或范围内没有目标")


def _all(gs):
    return [*gs["players"].values(), *gs["units"]]


def _distance(a, b):
    return hypot(a["x"] - b["x"], a["y"] - b["y"])


def _target(a, units, reach, skill=False):
    best, score = None, 1e6
    hero = a["kind"] == "hero"
    for b in units:
        if not b["hp"] or a["team"] == b["team"] or b.get("locked"):
            continue
        if (skill and b["kind"] not in MOBILE) or (not hero and b["kind"] == "camp"):
            continue
        if a["kind"] == "camp" and b["kind"] != "hero":
            continue
        d = _distance(a, b)
        if d > reach:
            continue
        if b["kind"] == ("hero" if hero else "minion"):
            d -= 200
        if d < score:
            best, score = b, d
    return best


def _fx(gs, a, b, kind, value=0, radius=0):
    gs["effects"].append([gs["frame"], kind, a["team"], round(a["x"]), round(a["y"]),
                          round(b["x"]), round(b["y"]), value, radius])


def _heal(a, amount):
    a["hp"] = min(a["maximum"], a["hp"] + amount)


def _damage(gs, a, b, amount, kind="hit"):
    if b["kind"] == "core" and gs["frame"] >= 2100:
        amount *= 2
    amount = int(amount)
    absorbed = min(amount, b["shield"])
    b["shield"] -= absorbed
    b["hp"] = max(0, b["hp"] - amount + absorbed)
    _fx(gs, a, b, kind, amount-absorbed)
    if b["kind"] == "hero":
        b["recall"] = 0
    if b["hp"]:
        return
    victim = b["kind"]
    if victim == "hero":
        b.update(deaths=b["deaths"]+1, respawn=gs["frame"]+(120 if gs["frame"] >= 2100 else 80), waypoint=1)
        stop(gs, b["id"])
        if a["team"] >= 0:
            gs["kills"][a["team"]] += 1
        if a["kind"] == "hero":
            a["kills"] += 1
        gs.update(notice=f'{a.get("name", "守卫")} 击败 {b["name"]}', notice_until=gs["frame"]+20)
    elif victim == "camp":
        b["respawn"] = gs["frame"] + 240
    elif victim == "tower":
        gs.update(notice=("苍蓝" if b["team"] == 0 else "赤曜")+"防御塔被摧毁", notice_until=gs["frame"]+28)
        for u in gs["units"]:
            if u["team"] == b["team"] and u["kind"] == "core":
                u["locked"] = False
    elif victim == "core":
        gs.update(winner=a["team"], finished=True, reason="core")
    if a["kind"] == "hero":
        a["gold"] += dict(hero=150, tower=180, minion=38, camp=135, core=0)[victim]


def _cast(gs, p, i, units):
    t, h = gs["frame"], p["hero"]
    if p["cd"][i] > t:
        return False
    if (i == 1 and h != 2) or (h == 4 and i == 2):
        if h in (1, 3):
            p["boost"] = t + 32
        for u in gs["players"].values():
            if u["team"] != p["team"] or not u["hp"] or _distance(p, u) > 145:
                continue
            if h == 4 and i == 1:
                _heal(u, 320)
            elif (h == 4 or (h == 0 and u is p)):
                u.update(shield=410, barrier=t+45)
        _fx(gs, p, p, "heal", radius=145 if h == 4 else 45)
    else:
        reach = (85, 175, 175, 125 if i == 0 else 70, 156)[h]
        target = _target(p, units, reach, True)
        if not target:
            return False
        if h == 3 and i == 0:
            _fx(gs, p, target, "dash")
            p.update(x=target["x"], y=target["y"])
        radius = (80 if i == 0 else 110, 0 if i == 0 else 100, (65, 0, 120)[i], 0, 0)[h]
        center = p if h == 0 else target
        if radius:
            _fx(gs, p, center, "burst", radius=radius)
        for u in units:
            if u is not target and (not radius or not u["hp"] or u["team"] == p["team"]
                                    or u["kind"] not in MOBILE or _distance(center, u) > radius):
                continue
            if (h, i) in ((2, 1), (0, 2)):
                u["stunned"] = t+13
            scale = (2, 1.3, 3.6)[i]
            if h == 3 and i == 2 and u["hp"] <= .4*u["maximum"]:
                scale = 7
            for _ in range(3 if h == 1 and i == 0 else 1):
                if u["hp"]:
                    _damage(gs, p, u, p["power"] * (1 if h == 1 and i == 0 else scale), "spell")
    p["cd"][i] = t + COOLDOWNS[i]
    p["recall"] = 0
    return True


def _march(a, speed):
    route = LANES[a["lane"]]
    i = a["waypoint"]
    x, y = route[-1-i if a["team"] else i]
    dx, dy = x-a["x"], y-a["y"]
    d = max(1, hypot(dx, dy))
    a["x"] += dx * min(1, speed/d)
    a["y"] += dy * min(1, speed/d)
    if d <= speed and i < len(route)-1:
        a["waypoint"] += 1


def _wave(gs):
    t = gs["frame"]
    siege = max(0, t - 2100)
    for team in range(2):
        for lane in range(3):
            gs["units"].append(_unit(f"m{team}{lane}-{t}", "minion", team, BASE[team],
                                     360 + t//8 + siege//2, 39 + t//70 + siege//18,
                                     62, lane=lane, waypoint=1, expires=t+670))


def _hero_step(gs, p, units):
    t = gs["frame"]
    x, y = BASE[p["team"]]
    if p["barrier"] <= t:
        p["shield"] = 0
    if p["recall"]:
        if t < p["recall"]:
            return False
        p.update(x=x, y=y, recall=0, waypoint=1)
    if hypot(p["x"]-x, p["y"]-y) < 89:
        _heal(p, 25)
    speed = p["speed"] * (.16 if p["boost"] > t else .1)
    if p["bot"] or p["departed"]:
        if t % 10 == 0:
            i = next((i for i in (1, 0, 2, 3, 5, 4) if i not in p["items"]), None)
            if i is not None and ITEMS[i]["cost"] <= p["gold"]:
                _buy(p, i)
        if not _target(p, units, p["reach"]):
            _march(p, speed)
        elif t % 5 == 0:
            for i in (0, 1, 2):
                if _cast(gs, p, i, units):
                    break
        return True
    if p["moving_until"] >= t:
        for axis in ("x", "y"):
            p[axis] = min(964, max(36, p[axis] + speed*p["d"+axis]))
    return p["auto"]


def _step(gs, a, units):
    t = gs["frame"]
    if not a["hp"]:
        if a.get("respawn") and t >= a["respawn"]:
            if a["kind"] == "hero":
                a["x"], a["y"] = BASE[a["team"]]
            a.update(hp=a["maximum"], respawn=0)
        return
    if a["stunned"] > t:
        return
    if a["kind"] == "hero" and not _hero_step(gs, a, units):
        return
    if a["attack"] > t and a["kind"] != "minion":
        return
    b = _target(a, units, a["reach"])
    if b and a["attack"] <= t:
        a["attack"] = t + 9 - a.get("haste", 0)
        _damage(gs, a, b, a["power"])
        if a.get("drain"):
            _heal(a, a["power"] * a["drain"] // 100)
    elif not b and a["kind"] == "minion":
        _march(a, 4.2)


def advance(gs, online):
    if gs["finished"] or not online:
        return
    gs["frame"] += 1
    t = gs["frame"]
    gs["effects"] = [fx for fx in gs["effects"] if fx[0] > t-4]
    gs["units"] = [u for u in gs["units"] if u["kind"] != "minion" or (u["hp"] and u["expires"] > t)]
    if t % 140 in (1, 9, 17):
        _wave(gs)
    if t % 10 == 0:
        for p in gs["players"].values():
            p["gold"] += 5
    units = _all(gs)
    for u in units if t % 2 else reversed(units):
        _step(gs, u, units)
        if gs["finished"]:
            return
    if t >= LIMIT:
        def score(team):
            return (sum(u["hp"] for u in units if u["team"] == team and u["kind"] in ("tower", "core")),
                    gs["kills"][team])
        gs.update(finished=True, reason="time", winner=None if score(0) == score(1) else max(range(2), key=score))


def standings(gs):
    return [dict(id=p["id"], name=p["name"], team=p["team"], hero=HEROES[p["hero"]]["name"],
                 kills=p["kills"], deaths=p["deaths"], departed=p["departed"])
            for p in gs["players"].values()]


def snapshot(gs, uid=None):
    t = gs["frame"]
    view = dict(game="starfall", frame=t, seconds=(LIMIT-t+9)//10, kills=gs["kills"],
                finished=gs["finished"], winner=gs["winner"], reason=gs["reason"],
                notice=gs["notice"] if gs["notice_until"] > t else "", effects=gs["effects"][-45:],
                units=[[u["key"], u["kind"], u["team"], round(u["x"]), round(u["y"]), u["hp"],
                        u["maximum"], u.get("hero", -1), u["shield"], u["stunned"] > t, bool(u.get("locked"))]
                       for u in _all(gs) if u["hp"] or u["kind"] == "hero"],
                players=[dict(id=p["id"], gold=p["gold"], items=p["items"], auto=p["auto"],
                              kills=p["kills"], deaths=p["deaths"], cd=[max(0, n-t) for n in p["cd"]],
                              respawn=max(0, p["respawn"]-t), recall=max(0, p["recall"]-t),
                              boost=p["boost"] > t, departed=p["departed"])
                         for p in gs["players"].values()])
    if uid is not None:
        view.update(you=uid, heroes=HEROES, shop=ITEMS, roster=standings(gs))
    if gs["finished"]:
        view["roster"] = standings(gs)
    return view
