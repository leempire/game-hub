"""藏色对决。两席使用公共房间的 black/white 身份，与棋子颜色互相独立。"""

SIDES = ("black", "white")
COLORS = ("红", "蓝", "绿", "金")
PRESETS = {
    "short": (3, 3, "三色 · 各 3 枚"),
    "standard": (4, 3, "四色 · 各 3 枚"),
    "long": (4, 4, "四色 · 各 4 枚"),
}


def create(players, match_id, preset="standard", round_no=0):
    if len(players) != 2 or len(set(players)) != 2 or preset not in PRESETS:
        raise ValueError("需要两名不同的玩家和有效的棋子配置")
    colors, copies, _ = PRESETS[preset]
    return dict(match_id=match_id, colors=list(COLORS[:colors]), copies=copies,
                player_colors=dict(zip(players, SIDES)), first=SIDES[round_no % 2], next=None,
                lines={s: [] for s in SIDES}, locked={s: False for s in SIDES},
                revision={s: 0 for s in SIDES}, history=[], winner=None, reason=None)


def other(side):
    return "black" if side == "white" else "white"


def _stock(gs, side):
    return [gs["copies"] - gs["lines"][side].count(i) for i in range(len(gs["colors"]))]


def _choices(gs, side):
    # Only use information the caller already learned. Never test the opponent's line here.
    known = [0] * len(gs["colors"])
    for event in gs["history"]:
        if event["side"] == side:
            known[event["color"]] += 1 if event["lost"] else gs["copies"]
    return [i for i, n in enumerate(known) if n < gs["copies"]]


def snapshot(gs):
    """Whitelisted public information. An incomplete draft never changes the public counts."""
    total = len(gs["colors"]) * gs["copies"]
    return dict(game="color_duel", colors=gs["colors"][:], copies=gs["copies"],
                first=gs["first"], winner=gs["winner"], reason=gs["reason"],
                counts={s: len(gs["lines"][s]) if gs["next"] else total for s in SIDES},
                history=[dict(e) for e in gs["history"]])


def view(gs, uid):
    side = gs["player_colors"][uid]
    draft = not gs["next"] and not gs["winner"]
    editable = draft and not gs["locked"][side]
    stock = _stock(gs, side) if draft else []
    choices = _choices(gs, side) if gs["next"] else []
    return dict(snapshot(gs), match_id=gs["match_id"], revision=gs["revision"][side],
                your_color=side, line=gs["lines"][side][:], stock=stock, locked=dict(gs["locked"]),
                phase="over" if gs["winner"] else "setup" if draft else "call",
                editable=editable, can_lock=editable and not any(stock),
                can_remove=editable and bool(gs["lines"][side]), can_fill=editable and any(stock),
                next=gs["next"] if not gs["winner"] else None, choices=choices,
                legal=choices[:] if not gs["winner"] and gs["next"] == side else [])


def _edit(gs, side, data, rng):
    if gs["locked"][side]:
        raise ValueError("棋列已锁定")
    line = gs["lines"][side]
    stock = _stock(gs, side)
    op = data.get("op")
    if op == "place":
        color = data.get("color")
        if type(color) is not int or not 0 <= color < len(stock) or not stock[color]:
            raise ValueError("请选择还有余量的颜色")
        line.append(color)
    elif op == "swap":
        a, b = data.get("a"), data.get("b")
        if not all(type(i) is int and 0 <= i < len(line) for i in (a, b)) or a == b:
            raise ValueError("请选择两个不同位置的棋子")
        line[a], line[b] = line[b], line[a]
    elif op == "undo" and line:
        line.pop()
    elif op == "clear" and line:
        line.clear()
    elif op == "fill" and any(stock):
        tail = [i for i, n in enumerate(stock) for _ in range(n)]
        rng.shuffle(tail)
        line.extend(tail)
    elif op == "lock":
        if any(stock):
            raise ValueError("排满所有棋子后才能锁定")
        gs["locked"][side] = True
        if all(gs["locked"].values()):
            gs["next"] = gs["first"]
            gs["revision"][other(side)] += 1  # Both players now have a new action set.
    else:
        raise ValueError("请先完成排阵")


def _call(gs, side, data):
    if side != gs["next"] or data.get("op") != "call":
        raise ValueError("请在自己的回合报色")
    color = data.get("color")
    if type(color) is not int or color not in _choices(gs, side):
        raise ValueError("请选择仍可报出的颜色")
    rival = other(side)
    line = gs["lines"][rival]
    lost = line.index(color) + 1 if color in line else 0
    del line[:lost]
    gs["history"].append(dict(side=side, color=color, lost=lost, left=len(line)))
    if not line:
        gs.update(winner=side, reason="empty")
    gs["next"] = rival


def apply(gs, uid, data, rng):
    side = gs["player_colors"].get(uid)
    if not side or gs["winner"] or data.get("match_id") != gs["match_id"]:
        raise ValueError("对局已变化，请重新同步")
    revision = data.get("revision")
    if type(revision) is not int or revision != gs["revision"][side]:
        raise ValueError("棋列已更新，请重新选择")
    private = not gs["next"] and data.get("op") != "lock"
    if not gs["next"]:
        _edit(gs, side, data, rng)
    else:
        _call(gs, side, data)
        gs["revision"][other(side)] += 1
    gs["revision"][side] += 1
    return private
