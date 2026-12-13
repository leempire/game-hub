"""浮岛兽团的私有集市、五席队列与胜负。所有对外动作均重新检查当前合法集合。"""

from .isle_pack_battle import public_pet, resolve
from .isle_pack_catalog import (PETS, GOODS, FLAGS, SIDES, PRESETS, PET_COST, GOODS_COST,
                                CARRY_LIMIT, MAX_STAR, ROLL_COST, SIZE, STARTERS, LINKS, guide)


def _fresh():
    return dict(team=[None]*SIZE, anchor=0, gold=0, market=[None]*5, ready=False, revision=0,
                uses={}, notice="", voyage=dict(pets={}, summons=0, heals=0, breaks=0, chain=0))


def _links(key):
    return {b if a == key else a for a, b, _, _ in LINKS if key in (a, b)}


def _restock(player, number, rng, *, opening=False, starter=None):
    """锁住的格子不动。新阶、合拍伙伴、可升星伙伴各有机会出现，其余随机。"""
    pool = [k for k, p in PETS.items() if p["unlock"] <= number]
    market = player["market"]
    slots = [i for i in range(4) if not market[i] or not market[i]["frozen"]]
    fixed = {o["key"] for o in market[:4] if o and o["frozen"]}
    choices = [k for k in pool if k not in fixed]
    offers = list(starter if starter in STARTERS else rng.choice(STARTERS)) if opening else []
    if not opening:
        team = [p for p in player["team"] if p]
        owned = {p["key"] for p in team if p["stars"] < MAX_STAR}
        links = set().union(*(_links(p["key"]) for p in team))
        for chance, candidates in (
            (1, {k for k in choices if PETS[k]["unlock"] == number and number > 1}),
            (.58, owned), (.65, links),
        ):
            possible = [k for k in choices if k in candidates and k not in offers]
            if len(offers) < len(slots) and possible and rng.random() < chance:
                offers.append(rng.choice(possible))
    offers.extend(rng.sample([k for k in choices if k not in offers], len(slots) - len(offers)))
    for i, key in zip(slots, offers):
        market[i] = dict(key=key, cost=PET_COST, frozen=False)
    if not market[-1] or not market[-1]["frozen"]:
        market[-1] = dict(key=rng.choice(tuple(GOODS)), cost=GOODS_COST, frozen=False)


def _income(number):
    return 10 if number < 3 else 11


def create(players, match_id, rng, preset="standard", *, badges=None, starter=None):
    if len(players) != 2 or len(set(players)) != 2 or preset not in PRESETS:
        raise ValueError("需要两名不同的船长和有效的航程")
    target, limit, _ = PRESETS[preset]
    flags = list(FLAGS)
    rng.shuffle(flags)
    gs = dict(match_id=match_id, player_colors=dict(zip(players, SIDES)), next=None,
              target=target, limit=limit, number=1, flags=flags, winner=None, reason=None,
              scores={s: 0 for s in SIDES}, captains={s: _fresh() for s in SIDES},
              rounds=[], last=None, badges={s: (badges or {}).get(uid) for uid, s in zip(players, SIDES)})
    _restock(gs["captains"]["black"], 1, rng, opening=True, starter=starter)
    for p in gs["captains"].values():
        p["gold"] = _income(1)
    gs["captains"]["white"]["market"] = [dict(o) for o in gs["captains"]["black"]["market"]]
    return gs


def _flag(gs):
    return gs["flags"][(gs["number"]-1) % len(gs["flags"])]


def _same(a, b):
    return a and b and a["key"] == b["key"]


def legal(player):
    if player["ready"]:
        return [dict(op="cancel")]
    team, gold, market = player["team"], player["gold"], player["market"]
    choices = [dict(op="flag", target=i) for i, p in enumerate(team) if p and i != player["anchor"]]
    if any(team):
        choices.append(dict(op="ready"))
    # 空队始终留出一次招募的钱，禁止通过刷新或卖掉最后一名队员陷入死局。
    if gold >= ROLL_COST + (0 if any(team) else PET_COST) and any(not o or not o["frozen"] for o in market):
        choices.append(dict(op="roll"))
    for i, offer in enumerate(market):
        if not offer:
            continue
        choices.append(dict(op="freeze", source=i))
        if all(team) and offer["key"] in PETS:
            for j, pet in enumerate(team):
                if not _same(offer, pet) and gold >= offer["cost"] - pet["stars"]:
                    choices.append(dict(op="replace", source=i, target=j))
        if gold < offer["cost"]:
            continue
        for j, pet in enumerate(team):
            if offer["key"] in PETS:
                if not pet:
                    choices.append(dict(op="recruit", source=i, target=j))
                elif _same(offer, pet) and pet["stars"] < MAX_STAR:
                    choices.append(dict(op="upgrade", source=i, target=j))
            elif pet and pet["charm"] != offer["key"]:
                op = "wear" if GOODS[offer["key"]]["kind"] == "挂饰" else "feed"
                choices.append(dict(op=op, source=i, target=j))
    for i, src in enumerate(team):
        if not src:
            continue
        reserve = PET_COST + (0 if any(market[:4]) else ROLL_COST)
        if sum(bool(p) for p in team) > 1 or gold + src["stars"] >= reserve:
            choices.append(dict(op="sell", source=i))
        for j, dst in enumerate(team):
            if i == j:
                continue
            choices.append(dict(op="swap", source=i, target=j))
            if _same(src, dst) and src["stars"] + dst["stars"] <= MAX_STAR and not (
                    src["charm"] and dst["charm"]):
                choices.append(dict(op="merge", source=i, target=j))
    return choices


def _training(p, op, target, sold):
    """同类养成技能每轮共享次数，取最高星。升星或换将不能刷新技能。"""
    team = p["team"]
    present = [unit for unit in team if unit]
    if op == "sell" and sold["key"] == "squirrel" and present:
        n = PETS["squirrel"]["amounts"][sold["stars"]-1]
        present[0]["hp"] += n
        return f"栗鼠藏栗 · {PETS[present[0]['key']]['name']}生命 +{n}"
    passive = {"feed": ("panda", 2), "merge": ("dragon", 1), "upgrade": ("dragon", 1),
               "recruit": ("seal", 1), "replace": ("seal", 1), "roll": ("alpaca", 2)}.get(op)
    if not passive:
        return ""
    key, limit = passive
    owners = [u for i, u in enumerate(team) if u and i != target and u["key"] == key]
    used = p["uses"].get(key, 0)
    if not owners or used >= limit:
        return ""
    owner = max(owners, key=lambda u: u["stars"])
    n = PETS[key]["amounts"][owner["stars"]-1]
    p["uses"][key] = used + 1
    if key == "alpaca":
        owner["hp"] += n
        return f"织驼织锦 · 生命 +{n}"
    if key == "dragon":
        for unit in present:
            unit["hp"] += n
        return f"曦龙朝晖 · 全队生命 +{n}"
    partner = team[target]
    name = PETS[partner["key"]]["name"]
    partner["atk"] += n
    if key == "seal":
        partner["hp"] += n
        return f"帆豹顺风 · {name}攻防 +{n}"
    return f"茶熊猫分茶 · {name}攻击 +{n}"


def _first(team):
    return next((i for i, p in enumerate(team) if p), 0)


def _spend(p, action, number, rng):
    op = action["op"]
    i = action.get("source")
    j = action.get("target")
    team, market = p["team"], p["market"]
    sold = team[i] if op == "sell" else None
    if op == "roll":
        p["gold"] -= ROLL_COST
        _restock(p, number, rng)
    elif op == "freeze":
        market[i]["frozen"] = not market[i]["frozen"]
    elif op == "flag":
        p["anchor"] = j
    elif op == "sell":
        p["gold"] += team[i]["stars"]
        team[i] = None
    elif op == "swap":
        team[i], team[j] = team[j], team[i]
    elif op == "merge":
        for key in ("stars", "atk", "hp"):
            team[j][key] += team[i][key]
        team[j]["charm"] = team[j]["charm"] or team[i]["charm"]
        team[i] = None
    elif op in ("ready", "cancel"):
        p["ready"] = op == "ready"
    else:
        key = market[i]["key"]
        p["gold"] -= market[i]["cost"]
        market[i] = None
        if op == "replace":
            p["gold"] += team[j]["stars"]
        _equip(team, j, op, key)


    if not team[p["anchor"]]:
        p["anchor"] = _first(team)
    p["notice"] = _training(p, op, j, sold)


def preview(team, uses, action, market):
    """人机只复制自己当前能看到的伙伴、技能次数和报价，绝不推进真实随机序列。"""
    p = dict(team=[u.copy() if u else None for u in team], uses=uses.copy(), market=market.copy(),
             gold=0, anchor=0)
    _spend(p, action, None, None)
    return p["team"]


def _equip(team, j, op, key):
    """应用合法购买效果。人机试排也走这里，不改动集市或使用额外随机数。"""
    if op == "recruit":
        team[j] = dict(key=key, stars=1, atk=0, hp=0, charm=None)
    elif op == "replace":
        # 新伙伴为一星，保留位置上的点心和挂饰。
        team[j].update(key=key, stars=1)
    elif op == "upgrade":
        team[j]["stars"] += 1
    elif op == "wear":
        team[j]["charm"] = key
    elif op == "feed":
        team[j]["atk"] += GOODS[key]["atk"]
        team[j]["hp"] += GOODS[key]["hp"]


def migrate(gs):
    """热重启跨过 v1.44 时依序保留四个位置、金币和锁定格。新规则须重新备战。"""
    if not gs:
        return
    for p in gs["captains"].values():
        if "lane" not in p:
            continue
        lane = p.pop("lane")
        team = p["team"]
        team.extend([None] * (SIZE-len(team)))
        selected = next((i for i in (2*lane, 2*lane+1) if team[i]), _first(team))
        p.update(anchor=selected, ready=False, revision=p["revision"]+1, uses={},
                 notice="已依次保留四名伙伴，新增第 5 位。请重新出战。", voyage=_fresh()["voyage"])


def _log_round(player, feats):
    voyage = player["voyage"]
    for u in player["team"]:
        if u:
            key = u["key"]
            entry = voyage["pets"].setdefault(key, dict(stars=0, rounds=0))
            entry["stars"] = max(entry["stars"], u["stars"])
            entry["rounds"] += 1
    for key in ("summons", "heals", "breaks"):
        voyage[key] += feats[key]
    voyage["chain"] = max(voyage["chain"], feats["chain"])


def _suggestions(player):
    owned = {p["key"] for p in player["team"] if p}
    shop = {o["key"] for o in player["market"] if o}
    links = [dict(keys=[a, b], name=name, detail=detail, ready=a in owned and b in owned)
             for a, b, name, detail in LINKS if {a, b} <= owned | shop]
    return sorted(links, key=lambda c: -len(set(c["keys"]) & owned))


def _fight(gs, rng):
    players = [gs["captains"][s] for s in SIDES]
    result = resolve([p["team"] for p in players], _flag(gs), [p["anchor"] for p in players], gs["number"])
    gs["last"] = result
    gs["rounds"].append({k: result[k] for k in ("number", "flag", "flag_name", "winner", "remaining")})
    winner = result["winner"]
    scores = gs["scores"]
    if winner in SIDES:
        scores[winner] += 1
    for p, feats in zip(players, result["feats"]):
        _log_round(p, feats)
        p["revision"] += 1
    if max(scores.values()) >= gs["target"]:
        gs.update(winner=winner, reason="victories")
    elif gs["number"] == gs["limit"]:
        winner = "draw" if len(set(scores.values())) == 1 else max(scores, key=scores.get)
        gs.update(winner=winner, reason="round_limit")
    else:
        gs["number"] += 1
        for p in players:
            p.update(ready=False, uses={}, notice="")
            p["gold"] = _income(gs["number"]) + min(CARRY_LIMIT, p["gold"])
            _restock(p, gs["number"], rng)


def apply(gs, uid, data, rng):
    side = gs["player_colors"].get(uid)
    if not side or gs["winner"] or data.get("match_id") != gs["match_id"]:
        raise ValueError("对局已变化，请刷新")
    p = gs["captains"][side]
    if type(data.get("revision")) is not int or data["revision"] != p["revision"]:
        raise ValueError("集市已更新，请重新选择")
    choice = {k: data[k] for k in ("op", "source", "target") if k in data}
    if (not isinstance(data.get("op"), str)
            or any(type(v) is not int for k, v in choice.items() if k != "op")
            or choice not in legal(p)):
        raise ValueError("现在不能这样操作")
    _spend(p, choice, gs["number"], rng)
    p["revision"] += 1
    if all(other["ready"] for other in gs["captains"].values()):
        _fight(gs, rng)
        return "battle"
    return "ready" if choice["op"] in ("ready", "cancel") else "private"


def snapshot(gs):
    """仅公开已开战的阵容。未确认的备战内容永不写进战绩。"""
    return dict(game="isle_pack", winner=gs["winner"], reason=gs["reason"],
                target=gs["target"], limit=gs["limit"], scores=gs["scores"].copy(),
                rounds=list(gs["rounds"]), last=gs["last"])


def view(gs, uid, *, book=True, report=True):
    """准备阶段只追加本人的集市、阵容与动作。不要广播其他玩家的私有版本号。"""
    side = gs["player_colors"][uid]
    player = gs["captains"][side]
    state = snapshot(gs)
    if not report:
        state.pop("last")
    state.update(match_id=gs["match_id"], number=gs["number"], side=side, revision=player["revision"],
                 flag=_flag(gs), anchor=player["anchor"], uses=player["uses"].copy(),
                 notice=player["notice"], links=_suggestions(player),
                 next_income=_income(gs["number"]+1) if gs["number"] < gs["limit"] else None,
                 ready={s: p["ready"] for s, p in gs["captains"].items()},
                 members={s: pid for pid, s in gs["player_colors"].items()},
                 gold=player["gold"], team=[dict(public_pet(p), refund=p["stars"],
                                                replace_cost=PET_COST-p["stars"]) if p else None
                                           for p in player["team"]],
                 market=[o.copy() if o else None for o in player["market"]],
                 legal=[] if gs["winner"] else legal(player))
    state["badges"] = gs.get("badges", {})
    if gs.get("earnings", {}).get(side):
        state["earned"] = gs["earnings"][side]
    if book:
        state["guide"] = guide()
    return state
