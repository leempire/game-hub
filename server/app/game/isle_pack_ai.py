"""浮岛兽团人机。只使用当前座位的公开视图，困难档可拿上轮公开阵型试排。"""

from .isle_pack import equip
from .isle_pack_battle import resolve
from .isle_pack_catalog import PETS, CARRY_LIMIT, MAX_STAR, SIDES, stats


def _from_view(p):
    if not p:
        return None
    pet = dict(key=p["key"], stars=p["stars"], atk=0, hp=0, charm=p["charm"])
    attack, health = stats(pet)
    pet.update(atk=p["attack"]-attack, hp=p["health"]-health)
    return pet


def _score(team, lane, flag):
    value = 0
    for i, p in enumerate(team):
        if not p:
            continue
        info = PETS[p["key"]]
        attack, health = stats(p)
        partner = team[i ^ 1]
        value += 5 + attack + health + 1.3*p["stars"] + (3 if p["charm"] else 0)
        if info["role"] == "先锋" and i % 2 == 0:
            value += 1.3
        if info["role"] == "后援" and i % 2:
            value += 1.5
        if i // 2 == lane:
            value += 1 if flag == "sun" else 1.6 if flag == "cloud" else 2 if not i % 2 else .2
        if p["key"] in ("fox", "finch", "otter", "hare", "owl", "lion"):
            if not partner:
                value -= 2
            else:
                if p["key"] in ("hare", "owl") and i % 2:
                    value += min(2, stats(partner)[1]*.23)
                if p["key"] in ("fox", "otter") and partner["key"] in ("ram", "turtle", "leopard"):
                    value += 2
        if p["key"] == "leopard":
            value += min(3, health*.42) + (.4 if p["charm"] == "seed" else 0)
        if p["key"] == "raccoon" and i % 2 == 0:
            value += 1.8
        if p["key"] == "finch" and partner:
            value += 1.5
        if p["key"] in ("kirin", "bear") and any(team[k] for k in range(4) if k//2 != i//2):
            value += 2
        if p["key"] == "moth" and len({q["key"] for q in team if q}) == 4:
            value += 3
        if p["key"] == "ray":
            value += sum(1.5 for q in team if q and (
                q["charm"] == "shell" or q["key"] in ("otter", "turtle")))
    return value


def _project(team, move, market):
    team = [p.copy() if p else None for p in team]
    i, j = move["source"], move["target"]
    equip(team, j, move["op"], market[i]["key"])
    return team


def _prediction(v, team, lane):
    """打过才看阵容。对手新一轮的任何私有数据都不在视图里。"""
    report = v.get("last")
    if not report:
        return 0
    other = 1-SIDES.index(v["side"])
    foe = [_from_view(p) for p in report["lineup"][4*other:4*other+4]]
    trial = resolve([team, foe], v["flag"], [lane, report["lanes"][other]], v["number"], recording=False)
    lead = trial["remaining"][0] - trial["remaining"][1]
    return {"black": 4, "white": -4, "draw": 0}[trial["winner"]] + lead


def choose(v, difficulty, rng):
    """返回视图中的一项操作。每次刷新后，依据下一份视图继续选择。"""
    moves = v["legal"]
    by_op = {m["op"]: m for m in moves}
    if not moves or "cancel" in by_op:
        return None
    buys = [m for m in moves if m["op"] in {"recruit", "upgrade", "feed", "wear"}]
    if difficulty == "easy" and rng.random() < .55:
        priority = [m for m in buys if m["op"] in {"recruit", "upgrade"}]
        if buys:
            return rng.choice(priority or buys)
        return by_op.get("ready") or by_op["roll"]

    hard = difficulty == "hard"
    lane = v["lane"]
    team = [_from_view(p) for p in v["team"]]
    market = v["market"]
    base = _score(team, lane, v["flag"])

    def assess(after, flag_lane):
        return _score(after, flag_lane, v["flag"]) + (_prediction(v, after, flag_lane) if hard else 0)

    buys.extend(m for m in moves if m["op"] == "replace")
    if buys:
        offers = []
        for m in buys:
            after = _project(team, m, market)
            improvement = _score(after, lane, v["flag"]) - base
            if improvement <= (1.8 if m["op"] == "replace" else .01):
                continue
            value = assess(after, lane)
            if hard and m["op"] == "upgrade":
                value += 2
            offers.append((value+rng.random()*(.1 if hard else 2), m))
        if offers:
            return max(offers, key=lambda row: row[0])[1]

    if v["gold"] > CARRY_LIMIT and "roll" in by_op:
        return by_op["roll"]
    if hard:
        if not any(o and o["frozen"] for o in market):
            for move in moves:
                if move["op"] == "freeze" and any(
                        p and p["key"] == market[move["source"]]["key"] and p["stars"] < MAX_STAR for p in team):
                    return move

    # 分数须严格提升，避免互换或切换旗帜时来回循环。
    best, best_value = by_op["ready"], assess(team, lane)
    for move in moves:
        if move["op"] == "swap":
            a, b = move["source"], move["target"]
            after = list(team)
            after[a], after[b] = after[b], after[a]
            score = assess(after, lane)
        elif move["op"] == "flag":
            score = assess(team, move["target"])
        else:
            continue
        if score > best_value+.05:
            best, best_value = move, score
    return best
