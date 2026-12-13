"""星陨峡谷。时间以 100ms 模拟帧表示，输入与伤害均由服务器判定。"""
from collections import Counter
from math import cos, hypot, sin, sqrt

from . import starfall_rules as rules
from .starfall_map import (BASE, CAMPS, INNER, LANES, OUTER, RIVER, SIZE, WORLD, distance,
                           march, project, sight_sources, visible, walk)

STEP = .1
LIMIT = 6000
SIEGE = rules.SIEGE
HEROES = [
    dict(name="凛锋", role="战士", hp=2010, power=110, reach=75, speed=88,
         skills=["横扫", "铁壁", "天裂"], text="近身横扫 · 护盾 · 蓄力震晕",
         build=[2, 0, 1, 5]),
    dict(name="青翎", role="射手", hp=1350, power=115, reach=173, speed=91,
         skills=["连珠", "疾行", "箭雨"], text="三连射 · 加速 · 范围箭雨",
         build=[0, 1, 3, 4]),
    dict(name="夜璇", role="法师", hp=1350, power=102, reach=159, speed=86,
         skills=["星爆", "冰封", "陨星"], text="范围爆发 · 单体眩晕 · 蓄力陨星",
         build=[1, 0, 5, 2]),
    dict(name="烬影", role="刺客", hp=1590, power=128, reach=68, speed=101,
         skills=["突袭", "影步", "焚心"], text="突进 · 加速 · 残血斩杀，击败回血并加快突进",
         build=[1, 0, 4, 5]),
    dict(name="绯莲", role="辅助", hp=1650, power=88, reach=149, speed=89,
         skills=["花落", "回春", "莲华"], text="远程花击 · 群体回复 · 莲华群盾",
         build=[0, 2, 5, 3]),
    dict(name="岳铠", role="坦克", hp=2240, power=91, reach=79, speed=85,
         skills=["震地", "护阵", "引岳"], text="近身减速 · 友军护盾 · 聚拢震晕",
         build=[0, 2, 5, 4]),
    dict(name="澜音", role="乐师", hp=1380, power=97, reach=166, speed=90,
         skills=["清音", "回弦", "潮歌"], text="音波减速 · 位移护身 · 三段伤敌治疗",
         build=[1, 0, 2, 5]),
]
ITEMS = [
    dict(name="逐风靴", cost=220, speed=17, text="移速 +17"),
    dict(name="破晓刃", cost=430, power=39, text="攻击 +39"),
    dict(name="玄铁甲", cost=390, hp=530, text="生命上限 +530"),
    dict(name="流光环", cost=490, haste=2, text="普攻间隔缩短 0.2 秒"),
    dict(name="赤髓玉", cost=570, drain=18, text="普攻吸血 18%"),
    dict(name="天穹冠", cost=760, power=47, hp=290, text="攻击 +47 · 生命 +290"),
]
FORGE = [
    dict(cost=480, speed=9, hp=145, text="移速 +9 · 生命 +145"),
    dict(cost=760, power=35, text="攻击 +35"),
    dict(cost=640, hp=480, text="生命上限 +480"),
    dict(cost=720, haste=1, power=12, text="攻速间隔再减 0.1 秒 · 攻击 +12"),
    dict(cost=700, drain=8, hp=195, text="吸血 +8% · 生命 +195"),
    dict(cost=890, power=26, hp=210, text="攻击 +26 · 生命 +210"),
]
for item, upgrade in zip(ITEMS, FORGE):
    item["forge"] = upgrade
SLOTS = 4
MOBILE = ("hero", "minion", "camp", "boss")
STRUCTURES = ("tower", "core")
# 施法方式、距离、作用半径、预警帧数、冷却帧数、攻击倍率。
SKILLS = [
    [("self", 0, 112, 0, 42, 2.2), ("shield", 0, 55, 0, 100, 0), ("self", 0, 136, 7, 170, 3.8)],
    [("unit", 205, 0, 0, 51, .92), ("speed", 0, 50, 0, 90, 0), ("point", 235, 98, 11, 165, 3.9)],
    [("point", 210, 85, 0, 46, 2.36), ("unit", 182, 0, 0, 110, 1.4), ("point", 257, 104, 14, 180, 4.7)],
    [("dash", 172, 80, 0, 56, 2.4), ("speed", 0, 50, 0, 85, 0), ("unit", 95, 0, 0, 155, 3.5)],
    [("unit", 189, 0, 0, 37, 2.55), ("heal", 0, 199, 0, 95, 0), ("shield", 0, 225, 0, 192, 0)],
    [("self", 0, 125, 0, 47, 2.15), ("shield", 0, 152, 0, 125, 0), ("point", 185, 128, 9, 183, 2.7)],
    [("point", 229, 73, 0, 49, 2.15), ("dash", 133, 60, 0, 114, 1.3), ("point", 234, 111, 7, 182, 1.48)],
]
BASIC_FX = ("slash", "arrow", "frost", "slash", "flower", "slash", "frost")
for hero, skills in zip(HEROES, SKILLS):
    hero["casts"] = [dict(mode=m, reach=d, radius=r, delay=w, cd=c) for m, d, r, w, c, _ in skills]


def fill_target(players):
    """The fill shortcut balances the existing sides. It is not a seat limit."""
    teams = Counter(p["team"] for p in players)
    return max(5, teams[0], teams[1])


def assign(players, player, team=None, *, rotation=0):
    counts = [sum(p.get("team") == i for p in players if p is not player) for i in range(2)]
    if team is None:
        team = int(counts[0] > counts[1])
    if type(team) is not int or team not in (0, 1):
        raise ValueError("阵营无效")
    player["team"] = team
    if "hero" not in player:
        used = Counter(p["hero"] for p in players if p is not player and p["team"] == team)
        order = range(len(HEROES))
        if player.get("is_bot"):
            lineups = ((5, 1, 6, 3, 4, 2, 0), (0, 6, 2, 5, 1, 3, 4), (0, 1, 2, 3, 4, 5, 6))
            order = lineups[rotation % len(lineups)]
        player["hero"] = min(order, key=used.__getitem__)


def _spawn(seat, count):
    # Preserve the original five positions. Larger teams fan out within the fountain.
    x, y = BASE[0]
    if count <= 5:
        offset = seat - (count - 1) / 2
        return x + offset * 54, y - 130 + abs(offset) * 36
    angle = seat * 2.399963229728653  # golden angle
    r = (WORLD["fountain"] - 6) * sqrt((seat + .5) / count)
    return x + cos(angle) * r, y + sin(angle) * r


def _unit(key, kind, team, pos, hp, power, reach, **kwargs):
    return dict(key=key, kind=kind, team=team, x=pos[0], y=pos[1], hp=hp, maximum=hp,
                power=power, reach=reach, attack=0, stunned=0, shield=0, **kwargs)


def create(players, mode="classic", *, initiative=0):
    if mode not in {row["value"] for row in rules.MODES}:
        raise ValueError("战场模式无效")
    if not players or len({p["id"] for p in players}) != len(players):
        raise ValueError("参战名单无效")
    if any(type(p.get("team")) is not int or p["team"] not in (0, 1) for p in players):
        raise ValueError("阵营无效")
    if not all(p["connected"] for p in players):
        raise ValueError("需所有玩家在线")
    gs = dict(players={}, units=[], frame=0, kills=[0, 0], finished=False, winner=None,
              reason="", effects=[], event=0, pending=[], notice="", notice_until=0,
              mode=mode, initiative=initiative, scores=[0, 0], progress=0, owner=None, contested=False,
              bonus=[0, 0], next_boss=750, pit=0, world=SIZE)
    for team in range(2):
        gs["units"].append(_unit(f"b{team}", "core", team, BASE[team], 4350, 200, WORLD["coreRange"], locked=True))
        for tier, positions in enumerate((OUTER, INNER)):
            for lane, xy in enumerate(positions[team]):
                gs["units"].append(_unit(f"t{team}{tier}{lane}", "tower", team, xy, 3200 + tier*340,
                                         181 + tier*18, WORLD["towerRange"], locked=bool(tier), tier=tier, lane=lane))
        side = [p for p in players if p["team"] == team]
        for seat, p in enumerate(side):
            h = HEROES[p["hero"]]
            uid = p["id"]
            pos = _spawn(seat, len(side))
            lane = 1 if len(side) == 1 else (0, 2, 1, 0, 2)[seat % 5]
            if team:
                pos = pos[::-1]
            gs["players"][uid] = _unit(
                f"h{uid}", "hero", team, pos, h["hp"], h["power"], h["reach"],
                id=uid, name=p["nickname"] or p["username"], hero=p["hero"], speed=h["speed"],
                bot=bool(p.get("is_bot")), departed=False, auto=True, lane=lane, waypoint=1,
                gold=240, kills=0, deaths=0, assists=0, xp=0, level=1, items=[], forged=[], haste=0, drain=0, cd=[0]*3,
                respawn=0, boost=0, barrier=0, recall=0, dx=0, dy=0, moving_until=0, lock=None,
                talents=[], guard=0, slowed=0, control=0, contest=seat % 5 >= 2 or (len(side) <= 2 and seat == len(side)-1),
                rush=45, last_hit=-100, contributors={}, wild=0)
    for i, pos in enumerate(CAMPS):
        gs["units"].append(_unit(f"j{i}", "camp", -1, pos, 1010, 77, 185, respawn=0))
    return gs


def restore(gs):
    """Migrate old checkpoints once. A cleared outer lane remains breached."""
    if not gs:
        return
    if gs.get("world") == SIZE:
        if "mode" not in gs:
            gs.update(mode="classic", scores=[0, 0], progress=0, owner=None, contested=False)
            for p in gs["players"].values():
                p.update(talents=[], guard=0, slowed=0, control=0, contest=False)
        return
    fresh = create([dict(p, connected=True, nickname=p["name"], is_bot=p["bot"]) for p in gs["players"].values()])
    for key in ("kills", "frame", "finished", "winner", "reason"):
        fresh[key] = gs[key]
    for uid, old in gs["players"].items():
        p = fresh["players"][uid]
        for i in old["items"]:
            _equip(p, i)
        for key in ("auto", "gold", "deaths", "kills", "departed", "respawn", "cd", "boost", "recall"):
            p[key] = old[key]
        p.update(x=old["x"]*SIZE/1000, y=old["y"]*SIZE/1000, rush=0,
                 hp=round(p["maximum"]*old["hp"]/old["maximum"]))
        walk(p, 0, 0)
    for u in gs["units"]:
        if u["kind"] == "minion":
            fresh["units"].append(dict(u, x=u["x"]*SIZE/1000, y=u["y"]*SIZE/1000))
            continue
        for b in fresh["units"]:
            if b["kind"] != u["kind"] or b["team"] != u["team"]:
                continue
            if u["kind"] == "tower":
                if b["lane"] != int(u["key"][-1]) or (b["tier"] and u["hp"]):
                    continue
            elif u["key"] != b["key"]:
                continue
            b["hp"] = round(b["maximum"] * u["hp"]/u["maximum"])
            if "locked" in u:
                b["locked"] = u["locked"]
            if "respawn" in u:
                b["respawn"] = u["respawn"]
    gs.update(fresh)


def stop(gs, uid):
    gs["players"][uid].update(dx=0, dy=0, moving_until=0, recall=0)


def depart(gs, uid):
    stop(gs, uid)
    p = gs["players"][uid]
    p.update(departed=True, lock=None, auto=True)
    if all(p["bot"] or p["departed"] for p in gs["players"].values()):
        gs.update(finished=True, reason="aborted")


def _equip(p, i):
    item = ITEMS[i]
    p["items"].append(i)
    _apply_stats(p, item)


def _apply_stats(p, item):
    for stat in ("power", "speed", "haste", "drain"):
        p[stat] += item.get(stat, 0)
    bonus = item.get("hp", 0)
    p["maximum"] += bonus
    if p["hp"]:
        p["hp"] += bonus


def _buy(p, i):
    if type(i) is not int or not 0 <= i < len(ITEMS):
        raise ValueError("装备不存在")
    if len(p["items"]) >= SLOTS or i in p["items"] or p["gold"] < ITEMS[i]["cost"]:
        raise ValueError("装备栏已满、已拥有或金币不足")
    p["gold"] -= ITEMS[i]["cost"]
    _equip(p, i)


def _forge(p, i):
    if type(i) is not int or i not in p["items"] or i in p["forged"]:
        raise ValueError("只能锻造已装备且未强化的装备")
    upgrade = ITEMS[i]["forge"]
    if p["gold"] < upgrade["cost"]:
        raise ValueError("金币不足")
    p["gold"] -= upgrade["cost"]
    p["forged"].append(i)
    _apply_stats(p, upgrade)


def _vector(data):
    dx, dy = data.get("dx"), data.get("dy")
    if not all(type(v) in (int, float) and -1 <= v <= 1 for v in (dx, dy)):
        raise ValueError("方向无效")
    norm = max(1, hypot(dx, dy))
    return dx/norm, dy/norm


def action(gs, uid, data):
    p = gs["players"][uid]
    if gs["finished"] or p["departed"]:
        return
    op = data.get("op")
    if op == "talent":
        rules.learn(p, data.get("tier"), data.get("index"))
    elif op == "buy":
        _buy(p, data.get("index"))
    elif op == "forge":
        _forge(p, data.get("index"))
    elif op == "move":
        dx, dy = _vector(data)
        p.update(dx=dx, dy=dy, moving_until=gs["frame"]+6)
        if dx or dy:
            p["recall"] = 0
    elif op == "auto":
        p["auto"] = not p["auto"]
    elif op == "lock" and p["hp"]:
        target = data.get("target")
        if target is not None and not any(u["key"] == target and u["hp"] and u["team"] != p["team"]
                                          and not u.get("locked") and distance(p, u) <= WORLD["sight"]["hero"]
                                          for u in _all(gs)):
            raise ValueError("目标已离开锁定范围")
        p["lock"] = target
    elif op == "skill" and (not p["hp"] or p["stunned"] > gs["frame"]):
        raise ValueError("眩晕中" if p["hp"] else "等待复活")
    elif p["hp"] and p["stunned"] <= gs["frame"]:
        if op == "recall":
            stop(gs, uid)
            p["recall"] = gs["frame"] + 30
        elif op == "skill":
            i = data.get("index")
            if type(i) is not int or i not in range(3):
                raise ValueError("技能不存在")
            aim = _vector(data) if "dx" in data or "dy" in data else None
            if p["cd"][i] > gs["frame"]:
                raise ValueError("技能冷却中")
            if not _cast(gs, p, i, _all(gs), aim):
                raise ValueError("范围内没有目标" if SKILLS[p["hero"]][i][0] == "unit" else "拖动技能选择方向")


def _all(gs):
    return [*gs["players"].values(), *gs["units"]]


def _target(a, units, reach, skill=False, aim=None):
    best, score = None, float('inf')
    hero = a["kind"] == "hero"
    for b in units:
        if not b["hp"] or a["team"] == b["team"] or b.get("locked"):
            continue
        if skill and b["kind"] not in MOBILE or not hero and b["team"] < 0:
            continue
        if a["team"] < 0 and b["kind"] != "hero":
            continue
        d = distance(a, b)
        if d > reach:
            continue
        if aim:
            d = hypot(b["x"]-aim[0], b["y"]-aim[1])
            if d > 85:
                continue
        elif hero and a["lock"] == b["key"]:
            return b
        elif a.get("style") == 2 and b["kind"] in STRUCTURES:
            d -= 600
        elif b["kind"] == ("hero" if hero else "minion"):
            d -= 300
        elif hero and b["team"] < 0:
            d += 110
        if d < score:
            best, score = b, d
    return best


def _fx(gs, a, b, kind, value=0, radius=0):
    gs["event"] += 1
    gs["effects"].append([gs["frame"], kind, a["team"], round(a["x"]), round(a["y"]),
                          round(b["x"]), round(b["y"]), value, radius, gs["event"], a["key"], b.get("key")])


def _heal(a, amount):
    a["hp"] = min(a["maximum"], a["hp"] + amount)


def _reward(gs, p, gold, xp):
    p["gold"] += gold
    p["xp"] += xp
    while p["level"] < 12 and p["xp"] >= p["level"] * 135:
        p["level"] += 1
        p["power"] += 6
        p["maximum"] += 91
        if p["hp"]:
            _heal(p, 91)
            _fx(gs, p, p, "level", p["level"])


def _death(gs, a, b):
    victim, t = b["kind"], gs["frame"]
    if victim == "hero":
        b.update(deaths=b["deaths"]+1, respawn=rules.respawn(gs, b), waypoint=1, lock=None,
                 boost=0, shield=0, wild=0, slowed=0)
        stop(gs, b["id"])
        if a["team"] >= 0:
            gs["kills"][a["team"]] += 1
        if a["kind"] == "hero":
            a["kills"] += 1
            if a["hero"] == 3 and a["hp"]:
                _heal(a, a["maximum"]*16//100)
                a["cd"][0] = min(a["cd"][0], t+8)
                _fx(gs, a, a, "heal", radius=55)
        for uid, last in b["contributors"].items():
            helper = gs["players"][uid]
            if helper is not a and helper["team"] == a["team"] and last >= t-65:
                helper["assists"] += 1
                _reward(gs, helper, 65, 60)
        b["contributors"].clear()
        gs.update(notice=f'{a.get("name", "守卫")} 击败 {b["name"]}', notice_until=t+20)
        _fx(gs, a, b, "defeat")
    elif victim == "camp":
        b["respawn"] = t + 320
        if a["kind"] == "hero":
            a["wild"] = t+260
    elif victim == "boss":
        gs["next_boss"] = t+1000
        gs["pit"] = 1-gs["pit"]
        gs["bonus"][a["team"]] = t+480
        gs.update(notice=("苍蓝" if a["team"] == 0 else "赤曜")+"夺得星兽 · 兵线强化", notice_until=t+35)
        _fx(gs, a, b, "break")
    elif victim == "tower":
        gs.update(notice=("苍蓝" if b["team"] == 0 else "赤曜")+"防御塔被摧毁", notice_until=t+28)
        _fx(gs, a, b, "break")
        for u in gs["units"]:
            if u["team"] == b["team"] and ((b["tier"] and u["kind"] == "core") or
                    (not b["tier"] and u["kind"] == "tower" and u["lane"] == b["lane"])):
                u["locked"] = False
    elif victim == "core":
        gs.update(winner=a["team"], finished=True, reason="core")
    for ally in gs["players"].values():
        if victim in ("tower", "boss") and a["team"] == ally["team"]:
            _reward(gs, ally, 75 if victim == "tower" else 115, 85)
        if victim == "minion" and ally["hp"] and ally["team"] != b["team"] and distance(ally, b) <= 305:
            _reward(gs, ally, 13, 29)
    if a["kind"] == "hero":
        gold, xp = dict(hero=(155, 125), tower=(75, 0), minion=(18, 9), camp=(122, 95),
                        boss=(80, 35), core=(0, 0))[victim]
        if victim == "hero":
            if gs["mode"] == "conduit":
                gold, xp = 95, 78
            gap = max(0, b["level"] - a["level"])
            gold += min(100, gap*25)
            xp += min(125, gap*30)
        _reward(gs, a, gold, xp)


def _damage(gs, a, b, amount, kind="hit"):
    if not b["hp"] or b.get("locked"):
        return
    if b["kind"] == "hero":
        amount *= .85
    if b["kind"] in STRUCTURES:
        if gs["mode"] == "conduit" and gs["frame"] < SIEGE:
            amount *= .72
        if gs["frame"] < SIEGE and a["kind"] == "hero" and not any(u["kind"] == "minion" and u["team"] == a["team"]
                                           and u["hp"] and distance(u, b) <= 250 for u in gs["units"]):
            amount *= .23
        if gs["frame"] >= SIEGE:
            amount *= 1.85 if gs["frame"] < 4650 else 2.5
    amount = int(amount)
    absorbed = min(amount, b["shield"])
    b["shield"] -= absorbed
    b["hp"] = max(0, b["hp"] - amount + absorbed)
    _fx(gs, a, b, kind, amount-absorbed)
    if b["kind"] == "hero":
        b["recall"] = 0
        b["last_hit"] = gs["frame"]
        if (0 < b["hp"] < b["maximum"]*.35 and rules.resonance(b) == 1
                and b["guard"] <= gs["frame"] and amount > absorbed):
            b.update(shield=max(420, b["shield"]), barrier=gs["frame"]+40, guard=gs["frame"]+240)
            _fx(gs, b, b, "shield", radius=61)
        if a["kind"] == "hero":
            b["contributors"][a["id"]] = gs["frame"]
    if not b["hp"]:
        _death(gs, a, b)


def _impact(gs, p, i, units, center, power, target=None):
    h = p["hero"]
    _, _, radius, _, _, multiplier = SKILLS[h][i]
    if radius:
        _fx(gs, p, center, ("sweep", "rain", "meteor", "dash", "bloom", "gravity", "tide")[h] if i == 2 or h in (0,5,6) else "burst",
            radius=radius)
    effect = "spell" if radius else BASIC_FX[h]
    if h == 6 and i == 2:
        for ally in gs["players"].values():
            if ally["team"] == p["team"] and ally["hp"] and distance(center, ally) <= radius:
                _heal(ally, 74 + power//4)
    for u in units:
        if not u["hp"] or u["team"] == p["team"] or u["kind"] not in MOBILE:
            continue
        if (distance(center, u) > radius if radius else u is not target):
            continue
        if (h, i) in ((2, 1), (0, 2)):
            u["stunned"] = max(u["stunned"], gs["frame"] + 12)
        if h in (5, 6) and i == 0 and u["kind"] in ("hero", "minion"):
            u["slowed"] = gs["frame"] + 19
        if h == 5 and i == 2 and u["kind"] in ("hero", "minion"):
            u["stunned"] = max(u["stunned"], gs["frame"] + 8)
            walk(u, (center["x"]-u["x"])*.8, (center["y"]-u["y"])*.8)
        if h == 3 and i == 2 and u["hp"] <= .4*u["maximum"]:
            multiplier = 7
        for _ in range(3 if h == 1 and i == 0 else 1):
            if u["hp"]:
                _damage(gs, p, u, power * multiplier, effect)


def _cast(gs, p, i, units, aim=None):
    t, h = gs["frame"], p["hero"]
    if p["cd"][i] > t:
        return False
    mode, reach, radius, delay, cooldown, _ = SKILLS[h][i]
    center = target = None
    if mode in ("speed", "heal", "shield"):
        if mode == "speed":
            p["boost"] = t+32
        else:
            for u in gs["players"].values():
                if u["team"] != p["team"] or not u["hp"] or distance(p, u) > radius:
                    continue
                if mode == "heal":
                    _heal(u, 278+p["level"]*24)
                elif h in (4, 5) or u is p:
                    shield = 265+18*p["level"] if h == 5 else 395+23*p["level"]
                    u.update(shield=max(u["shield"], shield), barrier=t+45)
        _fx(gs, p, p, mode, radius=radius)
    else:
        point = None if not aim else (p["x"]+aim[0]*reach, p["y"]+aim[1]*reach)
        if mode == "self":
            center = dict(x=p["x"], y=p["y"])
        elif point and mode != "unit":
            center = dict(x=max(0, min(SIZE, point[0])), y=max(0, min(SIZE, point[1])))
        else:
            target = _target(p, units, reach, True, point)
            if target:
                center = dict(x=target["x"], y=target["y"])
            elif mode in ("point", "dash") and p["moving_until"] >= t and (p["dx"] or p["dy"]):
                center = dict(x=max(0, min(SIZE, p["x"]+p["dx"]*reach)),
                              y=max(0, min(SIZE, p["y"]+p["dy"]*reach)))
            else:
                return False
        if mode == "dash":
            center["x"], center["y"] = project(center["x"], center["y"])
            _fx(gs, p, center, "dash")
            p.update(center)
            if h == 6:
                p.update(shield=max(175+p["level"]*9, p["shield"]), barrier=t+28)
                _fx(gs, p, p, "shield", radius=50)
        if delay:
            gs["event"] += 1
            gs["pending"].append(dict(id=gs["event"], start=t, end=t+delay, x=center["x"], y=center["y"],
                                      r=radius, uid=p["id"], team=p["team"], hero=h, power=p["power"]))
    # Trigger kill rewards after charging the cast, including kills by the dash itself.
    duration = round(.82*cooldown) if rules.resonance(p) == 0 else cooldown
    p["cd"][i] = t + duration
    p.setdefault("cd_max", [0]*3)[i] = duration
    if center is not None and not delay:
        _impact(gs, p, i, units, center, p["power"], target)
    if i == 2 and rules.resonance(p) == 2:
        for ally in gs["players"].values():
            if ally["hp"] and ally["team"] == p["team"] and distance(p, ally) <= 210:
                _heal(ally, 235)
        _fx(gs, p, p, "heal", radius=210)
    p["recall"] = 0
    return True


def _wave(gs):
    t = gs["frame"]
    index = (t-1) % 155
    siege = max(0, t-SIEGE)
    # 每第三波带攻城兵。近战在前，远程在后，避免三只完全重叠。
    ranged, siege_unit = index == 16, index >= 24
    if siege_unit and ((t//155) % 3 != 2 and not siege):
        return
    for team in range(2):
        for lane in range(3):
            gs["units"].append(_unit(f"m{team}{lane}-{t}", "minion", team, BASE[team],
                                     (735 if siege_unit else 320 if ranged else 440) + t//11 + siege//3,
                                     (73 if siege_unit else 49 if ranged else 39) + t//85 + siege//30,
                                     206 if siege_unit else 131 if ranged else 56,
                                     lane=lane, waypoint=1, expires=t+810,
                                     style=2 if siege_unit else 1 if ranged else 0))


def _bot(gs, p, units, speed):
    t = gs["frame"]
    if t % 10 == 0:
        tier = rules.ready_tier(p)
        if tier is not None:
            rules.learn(p, tier, rules.PATHS[p["hero"]][tier])
        i = next((i for i in HEROES[p["hero"]]["build"] if i not in p["items"]), None)
        if i is not None and len(p["items"]) < SLOTS and ITEMS[i]["cost"] <= p["gold"]:
            _buy(p, i)
        elif len(p["items"]) >= SLOTS:
            upgrade = next((key for key in p["items"] if key not in p["forged"]), None)
            if upgrade is not None and p["gold"] >= ITEMS[upgrade]["forge"]["cost"]:
                _forge(p, upgrade)
    # 只用自身视野内的目标。危险区先横向躲避，脱战低血回城。
    for cue in gs["pending"]:
        if cue["team"] == p["team"] or distance(p, cue) > cue["r"] or t-cue["start"] < 2:
            continue
        dx, dy = p["x"]-cue["x"], p["y"]-cue["y"]
        if not dx and not dy:
            dx = 1
        d = hypot(dx, dy)
        walk(p, speed*dx/d, speed*dy/d)
        return
    # Leave the fountain at fighting strength. Let the wave draw tower fire.
    bx, by = BASE[p["team"]]
    if hypot(p["x"]-bx, p["y"]-by) < 95 and p["hp"] < p["maximum"]*.86:
        return
    enemy = _target(p, units, p["reach"])
    if (p["hp"] < p["maximum"]*.29 and not enemy
            and hypot(p["x"]-BASE[p["team"]][0], p["y"]-BASE[p["team"]][1]) > 400):
        p["recall"] = t+30
        return
    if t % 4 == 0:
        close = _target(p, units, 215, True)
        if close and (close["team"] >= 0 or close["kind"] == "boss"):
            for i in (1, 0, 2):
                mode, reach, radius, *_ = SKILLS[p["hero"]][i]
                if mode == "self" and distance(p, close) > radius or mode == "dash" and not enemy:
                    continue
                if mode in ("heal", "shield") and p["hp"] > p["maximum"]*.93 and p["hero"] not in (4, 5):
                    continue
                if _cast(gs, p, i, units):
                    break
    if gs["mode"] == "conduit" and (p["contest"] or (p["lane"] == 0 and rules.behind(gs, p["team"]))):
        rules.rotate(gs, p, speed, enemy)
        return
    if enemy:
        return
    # A human may have left off-lane. Rejoin the closest segment before marching.
    if p["departed"] and not p.get("rejoined"):
        route = LANES[p["lane"]][::1 if not p["team"] else -1]
        x, y = p["x"], p["y"]
        p["waypoint"] = min(range(1, len(route)), key=lambda i: hypot(route[i][0]-x, route[i][1]-y)
                            + hypot(route[i-1][0]-x, route[i-1][1]-y) - hypot(route[i][0]-route[i-1][0], route[i][1]-route[i-1][1]))
        p["rejoined"] = True
    if t < SIEGE:
        for tower in units:
            if (tower["kind"] not in STRUCTURES or tower["team"] == p["team"] or not tower["hp"]
                    or distance(p, tower) > tower["reach"]+18):
                continue
            if not any(u["kind"] == "minion" and u["team"] == p["team"] and u["hp"]
                       and distance(u, tower) <= tower["reach"] for u in units):
                return
    if p["lane"] == 1 and gs["next_boss"] == 0:
        # The river pit and spawn timer are public. Approach from the central plaza.
        x, y = RIVER[gs["pit"]]
        d = hypot(x-p["x"], y-p["y"])
        if 1 < d < 550 and abs(p["x"]-p["y"]) < 200:
            walk(p, (x-p["x"])*speed/d, (y-p["y"])*speed/d)
            return
    march(p, speed)


def _hero_step(gs, p, units):
    t = gs["frame"]
    x, y = BASE[p["team"]]
    if p["barrier"] <= t:
        p["shield"] = 0
    if p["lock"] and not any(u["key"] == p["lock"] and u["hp"] and distance(u, p) <= WORLD["sight"]["hero"] for u in units):
        p["lock"] = None
    if p["recall"]:
        if t < p["recall"]:
            return False
        p.update(x=x, y=y, recall=0, waypoint=1, rush=t+48, lock=None)
        _fx(gs, p, p, "return")
    if hypot(p["x"]-x, p["y"]-y) < WORLD["fountain"]:
        _heal(p, 8 if t-p["last_hit"] < 30 else 40)
    speed = (p["speed"] + (13 if p["wild"] > t else 0)) * (.158 if max(p["boost"], p["rush"]) > t else STEP)
    if p["slowed"] > t:
        speed *= .62
    if p["bot"] or p["departed"]:
        _bot(gs, p, units, speed)
        return not p["recall"]
    if p["moving_until"] >= t:
        walk(p, speed*p["dx"], speed*p["dy"])
    return p["auto"]


def _step(gs, a, units):
    t = gs["frame"]
    if not a["hp"]:
        if a.get("respawn") and t >= a["respawn"]:
            if a["kind"] == "hero":
                a["x"], a["y"] = BASE[a["team"]]
                a["rush"] = t+48
                if (a["bot"] or a["departed"]) and t >= SIEGE and a["lane"] != 1:
                    # Join the breached lane when the core is exposed.
                    weak = [u["lane"] for u in units if u["kind"] == "tower" and u["tier"] == 1
                            and u["team"] != a["team"] and not u["hp"]]
                    if weak:
                        a["lane"] = weak[0]
                _fx(gs, a, a, "return")
            a.update(hp=a["maximum"], respawn=0)
        return
    if a["stunned"] > t:
        return
    hero, minion = a["kind"] == "hero", a["kind"] == "minion"
    if hero and not _hero_step(gs, a, units):
        return
    if a["attack"] > t and not minion:
        return
    b = _target(a, units, a["reach"])
    if b and a["attack"] <= t:
        a["attack"] = t + (11 if minion else 9) - a.get("haste", 0)
        damage = a["power"]
        if minion and b["kind"] == "hero":
            damage *= .56
        if minion and b["kind"] in STRUCTURES and a.get("style") == 2:
            damage *= 2.1
        if (minion or hero) and gs["bonus"][a["team"]] > t:
            damage *= 1.65 if minion else 1.15
        if hero and a["wild"] > t:
            damage *= 1.18
        fx = "bolt" if a["kind"] in STRUCTURES else "hit"
        if hero:
            fx = BASIC_FX[a["hero"]]
        _damage(gs, a, b, damage, fx)
        if a.get("drain") and b["kind"] in MOBILE:
            _heal(a, a["power"] * a["drain"] // 100)
    elif not b and minion:
        march(a, (9.4 if t >= SIEGE else 7.6) * (.62 if a.get("slowed", 0) > t else 1))


def advance(gs, online):
    if gs["finished"] or not online:
        return
    gs["frame"] += 1
    t = gs["frame"]
    gs["effects"] = [fx for fx in gs["effects"] if fx[0] > t-6]
    gs["units"] = [u for u in gs["units"] if (u["kind"] != "minion" or (u["hp"] and u["expires"] > t))
                   and (u["kind"] != "boss" or u["hp"])]
    if t % 155 in (1, 9, 17, 25) or t >= 4350 and t % 155 == 33:
        _wave(gs)
    if gs["next_boss"] and t >= gs["next_boss"]:
        gs["units"].append(_unit("river", "boss", -1, RIVER[gs["pit"]], 3300+t//3, 120, 190))
        gs.update(next_boss=0, notice="河道星兽现身 · 击败可强化全队兵线", notice_until=t+36)
    if t == SIEGE:
        gs.update(notice="决战 · 攻城兵每波出动，建筑承伤增加", notice_until=t+32)
    if t % 10 == 0:
        for p in gs["players"].values():
            if gs["mode"] == "conduit":
                _reward(gs, p, 12, 9 if rules.behind(gs, p["team"]) else 6)
            else:
                _reward(gs, p, 4, 2)
    units = _all(gs)
    for cue in gs["pending"][:]:
        if cue["end"] <= t:
            gs["pending"].remove(cue)
            _impact(gs, gs["players"][cue["uid"]], 2, units, cue, cue["power"])
            if cue["hero"] == 6 and cue.get("pulse", 0) < 2:
                gs["event"] += 1
                gs["pending"].append(dict(cue, start=t, end=t+6, id=gs["event"], pulse=cue.get("pulse", 0)+1))
    # A plain odd/even reversal always lets the same team cast first on 4-tick AI cycles.
    forward = (t + t//4) % 2 != gs.get("initiative", 0)
    for u in units if forward else reversed(units):
        _step(gs, u, units)
        if gs["finished"]:
            return
    if gs["mode"] == "conduit":
        rules.occupy(gs)
        if gs["finished"]:
            return
    if t >= (rules.END if gs["mode"] == "conduit" else LIMIT):
        def score(team):
            return (gs["scores"][team], sum(u["hp"] for u in units if u["team"] == team and u["kind"] in STRUCTURES),
                    gs["kills"][team])
        gs.update(finished=True, reason="time", winner=None if score(0) == score(1) else max(range(2), key=score))


def standings(gs):
    return [dict(id=p["id"], name=p["name"], team=p["team"], hero=HEROES[p["hero"]]["name"],
                 kills=p["kills"], deaths=p["deaths"], assists=p["assists"], level=p["level"],
                 control=p["control"], departed=p["departed"]) for p in gs["players"].values()]


def _seconds(gs):
    limit = rules.END if gs["mode"] == "conduit" else LIMIT
    return max(0, (limit-gs["frame"]+9)//10)


def watch_snapshot(gs):
    """Strictly public data. Never use the unfiltered player snapshot for watchers."""
    entities = _all(gs)
    eyes = [sight_sources(entities, team) for team in (0, 1)]
    units = []
    for u in entities:
        if not u["hp"]:
            continue
        if u["kind"] not in STRUCTURES and not all(visible(s, u["x"], u["y"]) for s in eyes):
            continue
        units.append([u["key"], u["kind"], u["team"], round(u["x"]), round(u["y"]),
                      u["hp"], u["maximum"], u.get("hero", -1)])
    return dict(game="starfall", size=SIZE, mode=gs["mode"], seconds=_seconds(gs),
                kills=gs["kills"][:], zone=rules.zone_view(gs), roster=standings(gs),
                units=units, finished=gs["finished"], winner=gs["winner"], reason=gs["reason"])


def snapshot(gs, uid=None, *, team=None):
    t = gs["frame"]
    if uid is not None:
        team = gs["players"][uid]["team"]
    all_units = _all(gs)
    public = gs["finished"] or team is None
    sources = [] if public else sight_sources(all_units, team)
    def seen(x, y):
        return public or visible(sources, x, y)
    units = []
    for u in all_units:
        if not u["hp"] and u["kind"] != "hero":
            continue
        if u["team"] != team and u["kind"] not in STRUCTURES and not seen(u["x"], u["y"]):
            continue
        units.append([u["key"], u["kind"], u["team"], round(u["x"]), round(u["y"]), u["hp"],
                      u["maximum"], u.get("hero", -1), u["shield"], u["stunned"] > t, bool(u.get("locked")),
                      u.get("level", u.get("style", u.get("tier", 0))), u.get("slowed", 0) > t])
    players = []
    for p in gs["players"].values():
        row = dict(id=p["id"], kills=p["kills"], deaths=p["deaths"], assists=p["assists"], level=p["level"],
                   respawn=max(0, p["respawn"]-t), control=p["control"], departed=p["departed"])
        if public or p["team"] == team:
            row.update(gold=p["gold"], items=p["items"], forged=p["forged"], auto=p["auto"], cd=[max(0, n-t) for n in p["cd"]],
                       cd_max=p.get("cd_max"), talents=p["talents"], available=rules.ready_tier(p),
                       guard=max(0, p["guard"]-t),
                       recall=max(0, p["recall"]-t), boost=p["boost"] > t, rush=p["rush"] > t,
                       wild=max(0, p["wild"]-t), xp=p["xp"], lock=p["lock"], power=p["power"])
        players.append(row)
    view = dict(game="starfall", frame=t, seconds=_seconds(gs), kills=gs["kills"],
                zone=rules.zone_view(gs), mode=gs["mode"],
                finished=gs["finished"], winner=gs["winner"], reason=gs["reason"],
                notice=gs["notice"] if gs["notice_until"] > t else "",
                effects=[e for e in gs["effects"] if seen(e[3], e[4]) and seen(e[5], e[6])][-52:],
                warnings=[dict(id=q["id"], start=q["start"], end=q["end"], x=round(q["x"]), y=round(q["y"]),
                               r=q["r"], team=q["team"], hero=q["hero"]) for q in gs["pending"]
                          if q["team"] == team or seen(q["x"], q["y"])],
                units=units, players=players, siege=t >= SIEGE, pit=gs["pit"], boss=max(0, gs["next_boss"]-t),
                bonus=[max(0, n-t) for n in gs["bonus"]])
    if uid is not None:
        view.update(you=uid, heroes=HEROES, shop=ITEMS, slots=SLOTS, talents=rules.TALENTS, roster=standings(gs), world=WORLD)
    if gs["finished"]:
        view["roster"] = standings(gs)
    return view
