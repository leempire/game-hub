"""浮岛兽团人机。只使用当前座位的公开视图，困难档可拿上轮公开阵型试排。"""

from .isle_pack import preview
from .isle_pack_battle import resolve
from .isle_pack_catalog import PETS, CARRY_LIMIT, MAX_STAR, SIDES, SIZE, SUMMON_BY, stats


def _from_view(p):
    if not p:
        return None
    pet = dict(key=p["key"], stars=p["stars"], atk=0, hp=0, charm=p["charm"])
    attack, health = stats(pet)
    pet.update(atk=p["attack"]-attack, hp=p["health"]-health)
    return pet


def _score(team, anchor, flag):
    """按实际出战顺序估算。后援要有保护对象，连携要能按顺序触发。"""
    value = 0.0
    units = [p for p in team if p]
    keys = [p["key"] for p in units]
    marked = team[anchor] or next(iter(units), None)
    for i, p in enumerate(units):
        key, role = p["key"], PETS[p["key"]]["role"]
        atk, hp = stats(p)
        before = keys[i-1] if i else None
        value += 4 + atk + hp + 1.5*p["stars"] + (3 if p["charm"] else 0)
        if p is marked:
            value += (2 if flag == "sun" else 3) - i*.24
            if key in ("ram", "leopard", "lion"):
                value += .7
        if role in ("先锋", "召唤"):
            value += 1.4 - i*.48
        if role == "后援":
            value += min(1.5, i*.65)
        if key in ("fox", "otter", "hare", "owl"):
            if before is None:
                value -= 2.5
            elif before in ("ram", "leopard", "turtle", "lion"):
                value += 2
            elif key in ("owl", "hare"):
                value += min(2, stats(units[i-1])[1]*.21)
        if key == "leopard":
            value += min(3, hp*.38) + (.5 if p["charm"] == "seed" else 0)
        if key in ("pup", "penguin", "deer"):
            value += sum(2.2 for k in keys[:i] if k in SUMMON_BY)
        if key == "chameleon" and before in ("ferret", "whale", "finch", *SUMMON_BY):
            value += 2.4
        if key in ("raccoon", "ferret", "bat", "octopus"):
            value += 1.6
        if key == "finch" and i+1 < len(units):
            value += 1.6
        if key == "kirin":
            value += min(3, i)*1.1
        if key == "moth" and len(set(keys)) == SIZE:
            value += 4.5
        if key == "heron" and "hare" in keys:
            value += 1.7
        if key in ("ray", "crab"):
            value += min(3, sum(1.5 for u in units if u["charm"] == "shell"
                                or u["key"] in ("otter", "turtle", "deer")))
    return value


def _prediction(v, team, anchor):
    """只与上一轮已公开阵容试排。旧双路报告留给历史回放。"""
    report = v.get("last")
    if not report or "anchors" not in report:
        return 0
    other = 1-SIDES.index(v["side"])
    foe = [_from_view(p) for p in report["lineup"][SIZE*other:SIZE*(other+1)]]
    trial = resolve([team, foe], v["flag"], [anchor, report["anchors"][other]], v["number"], recording=False)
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
    anchor = v["anchor"]
    team = [_from_view(p) for p in v["team"]]
    market = v["market"]
    base = _score(team, anchor, v["flag"])

    def assess(after, position):
        return _score(after, position, v["flag"]) + (_prediction(v, after, position) if hard else 0)

    buys.extend(m for m in moves if m["op"] == "replace")
    if buys:
        offers = []
        for m in buys:
            after = preview(team, v["uses"], m, market)
            improvement = _score(after, anchor, v["flag"]) - base
            if improvement <= (1.8 if m["op"] == "replace" else .01):
                continue
            value = assess(after, anchor)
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
    best, best_value = by_op["ready"], assess(team, anchor)
    for move in moves:
        if move["op"] == "swap":
            a, b = move["source"], move["target"]
            if a > b and team[b]:
                continue
            after = list(team)
            after[a], after[b] = after[b], after[a]
            pos = anchor if after[anchor] else next(i for i, p in enumerate(after) if p)
            score = assess(after, pos)
        elif move["op"] == "flag":
            score = assess(team, move["target"])
        else:
            continue
        if score > best_value+.05:
            best, best_value = move, score
    return best
