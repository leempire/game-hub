"""浮岛兽团的私有集市、双路阵容与胜负。所有对外动作均重新检查当前合法集合。"""

from .isle_pack_battle import public_pet, resolve
from .isle_pack_catalog import (PETS, GOODS, FLAGS, SIDES, PRESETS, PET_COST, GOODS_COST,
                                CARRY_LIMIT, MAX_STAR, ROLL_COST, guide)


def _fresh():
    return dict(team=[None]*4, lane=0, gold=0, market=[None]*5, ready=False, revision=0)


def _restock(player, number, rng):
    """锁住的格子不受影响。刚解锁新一批伙伴时，优先展示一名新成员。"""
    pool = [k for k, p in PETS.items() if p["unlock"] <= number]
    new = [key for key in pool if PETS[key]["unlock"] == number]
    owned = [p["key"] for p in player["team"] if p and p["stars"] < MAX_STAR]
    market = player["market"]
    offers = rng.sample(pool, 4)
    if new and number > 1 and not any(k in new for k in offers):
        offers[0] = rng.choice(new)
    if owned and not any(k in owned for k in offers) and rng.random() < .4:
        offers[-1] = rng.choice(owned)
    offers.append(rng.choice(tuple(GOODS)))
    for i, key in enumerate(offers):
        if not market[i] or not market[i]["frozen"]:
            market[i] = dict(key=key, cost=PET_COST if i < 4 else GOODS_COST, frozen=False)


def _income(number):
    return min(9, 6+number)


def create(players, match_id, rng, preset="standard"):
    if len(players) != 2 or len(set(players)) != 2 or preset not in PRESETS:
        raise ValueError("需要两名不同的船长和有效的航程")
    target, limit, _ = PRESETS[preset]
    flags = list(FLAGS)
    rng.shuffle(flags)
    gs = dict(match_id=match_id, player_colors=dict(zip(players, SIDES)), next=None,
              target=target, limit=limit, number=1, flags=flags, winner=None, reason=None,
              scores={s: 0 for s in SIDES}, captains={s: _fresh() for s in SIDES},
              rounds=[], last=None)
    _restock(gs["captains"]["black"], 1, rng)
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
    choices = [dict(op="flag", target=1-player["lane"])]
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


def _spend(p, action, number, rng):
    op = action["op"]
    i = action.get("source")
    j = action.get("target")
    team, market = p["team"], p["market"]
    if op == "roll":
        p["gold"] -= ROLL_COST
        _restock(p, number, rng)
    elif op == "freeze":
        market[i]["frozen"] = not market[i]["frozen"]
    elif op == "flag":
        p["lane"] = j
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
        equip(team, j, op, key)


def equip(team, j, op, key):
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


def _fight(gs, rng):
    players = [gs["captains"][s] for s in SIDES]
    result = resolve([p["team"] for p in players], _flag(gs), [p["lane"] for p in players], gs["number"])
    gs["last"] = result
    gs["rounds"].append({k: result[k] for k in ("number", "flag", "flag_name", "winner", "remaining")})
    winner = result["winner"]
    scores = gs["scores"]
    if winner in SIDES:
        scores[winner] += 1
    for p in players:
        p["revision"] += 1
    if max(scores.values()) >= gs["target"]:
        gs.update(winner=winner, reason="victories")
    elif gs["number"] == gs["limit"]:
        winner = "draw" if len(set(scores.values())) == 1 else max(scores, key=scores.get)
        gs.update(winner=winner, reason="round_limit")
    else:
        gs["number"] += 1
        for p in players:
            p["ready"] = False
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
                 flag=_flag(gs), lane=player["lane"], first_lane=(gs["number"]-1) % 2,
                 next_income=_income(gs["number"]+1) if gs["number"] < gs["limit"] else None,
                 ready={s: p["ready"] for s, p in gs["captains"].items()},
                 members={s: pid for pid, s in gs["player_colors"].items()},
                 gold=player["gold"], team=[dict(public_pet(p), refund=p["stars"],
                                                replace_cost=PET_COST-p["stars"]) if p else None
                                           for p in player["team"]],
                 market=[o.copy() if o else None for o in player["market"]],
                 legal=[] if gs["winner"] else legal(player))
    if book:
        state["guide"] = guide()
    return state
