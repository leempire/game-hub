"""Classic Fruit Bell. The room owns the clock and processes deadlines before actions."""

from copy import deepcopy


FRUITS = ("lemon", "pear", "peach", "pineapple", "cherry")
CARD_COPIES = (4, 3, 2, 2, 1)
OBSERVATION_MS = {"standard": 1100, "relaxed": 1800}
LAST_WINDOW_MS = {"standard": 3000, "relaxed": 4500}
FLIP_TIMEOUT_MS = 8000
OFFLINE_FLIP_MS = 2000
REVIEW_MS = 700


class ActionError(ValueError):
    def __init__(self, status: str, message: str):
        super().__init__(message)
        self.status = status


def create_game(player_ids: list[int], match_id: str, pace: str, rng) -> dict:
    if not 2 <= len(player_ids) <= 6 or len(set(player_ids)) != len(player_ids):
        raise ValueError("果篮抢铃需要 2–6 名不同玩家")
    if pace not in OBSERVATION_MS:
        raise ValueError("果篮抢铃节奏无效")
    deck = [{"fruit": fruit, "count": count}
            for fruit in FRUITS for count, copies in enumerate(CARD_COPIES, 1)
            for _ in range(copies)]
    rng.shuffle(deck)
    hand_size = len(deck) // len(player_ids)
    piles = {
        uid: {"dark": deck[index * hand_size:(index + 1) * hand_size], "open": []}
        for index, uid in enumerate(player_ids)
    }
    return {
        "game": "fruit_bell", "mode": "classic", "match_id": match_id, "pace": pace,
        "player_ids": list(player_ids), "active": list(player_ids), "forfeited": {},
        "piles": piles, "pot": [], "eliminated": {}, "forfeited_cards": {},
        "correct": dict.fromkeys(player_ids, 0), "wrong": dict.fromkeys(player_ids, 0),
        "phase": "waiting_flip", "paused": False, "finished": False, "winner": None, "reason": None,
        "now_ms": 0, "deadline_ms": FLIP_TIMEOUT_MS, "revision": 0,
        "turn_id": 1, "reveal_id": 0, "next_flipper": rng.choice(player_ids),
        "flip_unlock_ms": 0, "flip_timeout_ms": FLIP_TIMEOUT_MS, "offline_since_ms": None,
        "last_revealed": None, "last_flip_reason": None, "last_result": None, "finale_rings_left": None,
    }


def _clockwise(gs: dict, uid: int) -> list[int]:
    seats = gs["player_ids"]
    start = seats.index(uid)
    return seats[start:] + seats[:start]


def _next_dark_seat(gs: dict, after: int) -> int | None:
    order = _clockwise(gs, after)
    return next((uid for uid in order[1:] + order[:1]
                 if uid in gs["active"] and gs["piles"][uid]["dark"]), None)


def _set_next_flipper(gs: dict, uid: int | None) -> None:
    if uid != gs["next_flipper"]:
        gs["offline_since_ms"] = None
        gs["next_flipper"] = uid


def _auto_flip_at(gs: dict) -> int:
    normal = gs["flip_timeout_ms"]
    offline_since = gs["offline_since_ms"]
    if offline_since is None:
        return normal
    return min(normal, max(gs["flip_unlock_ms"], offline_since) + OFFLINE_FLIP_MS)


def _schedule_flip(gs: dict) -> None:
    unlock = gs["flip_unlock_ms"]
    gs["deadline_ms"] = unlock if gs["now_ms"] < unlock else _auto_flip_at(gs)


def _set_flip_times(gs: dict, unlock: int, duration: int = FLIP_TIMEOUT_MS) -> None:
    gs.update(flip_unlock_ms=unlock, flip_timeout_ms=unlock + duration)
    _schedule_flip(gs)


def _start_last_window(gs: dict) -> None:
    gs.update(flip_unlock_ms=None, flip_timeout_ms=None,
              deadline_ms=gs["now_ms"] + LAST_WINDOW_MS[gs["pace"]])


def _start_finale(gs: dict) -> None:
    if len(gs["active"]) != 2 or gs["finale_rings_left"] is not None:
        return
    if len(gs["player_ids"]) > 2 or any(not gs["piles"][uid]["dark"] for uid in gs["active"]):
        gs["finale_rings_left"] = 2


def _apply_flip(gs: dict, uid: int, reason: str | None = None) -> None:
    pile = gs["piles"][uid]
    pile["open"].append(pile["dark"].pop(0))
    gs.update(phase="open", last_revealed=uid, last_flip_reason=reason, last_result=None)
    gs["turn_id"] += 1
    gs["reveal_id"] += 1
    gs["revision"] += 1
    _set_next_flipper(gs, _next_dark_seat(gs, uid))
    _start_finale(gs)
    if gs["next_flipper"] is None:
        _start_last_window(gs)
    else:
        _set_flip_times(gs, gs["now_ms"] + OBSERVATION_MS[gs["pace"]])


def _can_flip(gs: dict, uid: int | None) -> bool:
    return (uid is not None and uid == gs["next_flipper"] and not gs["paused"]
            and gs["phase"] in ("waiting_flip", "open") and gs["offline_since_ms"] is None
            and gs["flip_unlock_ms"] <= gs["now_ms"] < _auto_flip_at(gs))


def flip(gs: dict, uid: int, turn_id: int) -> None:
    if type(turn_id) is not int or turn_id != gs["turn_id"]:
        raise ActionError("stale", "翻牌回合已更新")
    if not _can_flip(gs, uid):
        raise ActionError("unavailable", "现在不能翻牌")
    _apply_flip(gs, uid)


def _ring_deadline(gs: dict) -> int:
    return gs["deadline_ms"] if gs["next_flipper"] is None else _auto_flip_at(gs)


def _can_ring(gs: dict, uid: int | None) -> bool:
    return (uid in gs["active"] and not gs["paused"] and gs["phase"] == "open"
            and gs["now_ms"] < _ring_deadline(gs))


def _fruit_totals(gs: dict) -> dict[str, int]:
    totals = dict.fromkeys(FRUITS, 0)
    for uid in gs["active"]:
        opened = gs["piles"][uid]["open"]
        if opened:
            top = opened[-1]
            totals[top["fruit"]] += top["count"]
    return {fruit: total for fruit, total in totals.items() if total}


def _collect(gs: dict, uid: int) -> int:
    dark = gs["piles"][uid]["dark"]
    before = len(dark)
    for seat in _clockwise(gs, uid):
        opened = gs["piles"][seat]["open"]
        dark.extend(opened)
        opened.clear()
    dark.extend(gs["pot"])
    gs["pot"].clear()
    return len(dark) - before


def _move_to_pot(gs: dict, uid: int) -> None:
    pile = gs["piles"][uid]
    gs["pot"].extend(pile["open"])
    gs["pot"].extend(pile["dark"])
    pile["open"].clear()
    pile["dark"].clear()


def _penalize(gs: dict, uid: int) -> list[int]:
    recipients = [seat for seat in _clockwise(gs, uid)[1:] if seat in gs["active"]]
    dark = gs["piles"][uid]["dark"]
    if len(dark) < len(recipients):
        _move_to_pot(gs, uid)
        return []
    for recipient in recipients:
        gs["piles"][recipient]["dark"].append(dark.pop(0))
    return recipients


def _held_cards(gs: dict, uid: int) -> int:
    pile = gs["piles"][uid]
    return len(pile["dark"]) + len(pile["open"])


def ring(gs: dict, uid: int, reveal_id: int) -> str:
    if type(reveal_id) is not int or reveal_id != gs["reveal_id"]:
        raise ActionError("stale", "牌面已更新")
    if gs["last_result"] is not None:
        raise ActionError("taken", "这一面牌已抢铃")
    if not _can_ring(gs, uid):
        raise ActionError("unavailable", "现在不能抢铃")

    last_window = gs["next_flipper"] is None
    totals = _fruit_totals(gs)
    fruits = [fruit for fruit, count in totals.items() if count == 5]
    cards_won, penalized_to = 0, []
    if fruits:
        gs["correct"][uid] += 1
        cards_won = _collect(gs, uid)
        next_flipper = uid
    else:
        gs["wrong"][uid] += 1
        penalized_to = _penalize(gs, uid)
        next_flipper = _next_dark_seat(gs, gs["last_revealed"])

    # A single ruling may clear the final visible stack of several seats.
    for seat in gs["active"][:]:
        if not _held_cards(gs, seat):
            gs["active"].remove(seat)
            gs["eliminated"][seat] = gs["revision"]
    gs["last_result"] = {
        "reveal_id": reveal_id, "kind": "correct" if fruits else "wrong", "actor_id": uid,
        "cards_won": cards_won, "matching_fruits": fruits, "fruit_counts": totals, "penalized_to": penalized_to,
        "eliminated": uid in gs["eliminated"],
    }
    gs["turn_id"] += 1
    if gs["finale_rings_left"] is not None:
        gs["finale_rings_left"] -= 1
    _start_finale(gs)
    if len(gs["active"]) <= 1:
        finish(gs, "last_player")
    elif last_window or next_flipper is None:
        finish(gs, "exhausted")
    elif gs["finale_rings_left"] == 0:
        finish(gs, "finale")
    else:
        _set_next_flipper(gs, next_flipper)
        gs.update(phase="review", flip_unlock_ms=None, flip_timeout_ms=None,
                  deadline_ms=gs["now_ms"] + REVIEW_MS, revision=gs["revision"] + 1)
    return "applied"


def set_flipper_offline(gs: dict, offline: bool) -> bool:
    if gs["next_flipper"] is None or offline == (gs["offline_since_ms"] is not None):
        return False
    gs["offline_since_ms"] = gs["now_ms"] if offline else None
    if gs["phase"] in ("waiting_flip", "open"):
        _schedule_flip(gs)
        gs["revision"] += 1
    return True


def expire(gs: dict) -> bool:
    deadline = gs["deadline_ms"]
    if gs["paused"] or deadline is None or gs["now_ms"] < deadline:
        return False
    if gs["phase"] == "review":
        gs["phase"] = "waiting_flip"
        _set_flip_times(gs, gs["now_ms"])
        gs["revision"] += 1
    elif gs["next_flipper"] is None:
        return finish(gs, "exhausted")
    elif deadline < _auto_flip_at(gs):
        gs["deadline_ms"] = _auto_flip_at(gs)
        gs["revision"] += 1
    else:
        reason = "offline" if deadline < gs["flip_timeout_ms"] else "timeout"
        _apply_flip(gs, gs["next_flipper"], reason)
    return True


def pause(gs: dict) -> bool:
    if gs["paused"] or gs["finished"]:
        return False
    gs["paused"] = True
    gs["revision"] += 1
    return True


def resume(gs: dict) -> bool:
    if not gs["paused"] or gs["finished"]:
        return False
    gs["paused"] = False
    gs["turn_id"] += 1
    gs["revision"] += 1
    if gs["phase"] == "open":
        gs["reveal_id"] += 1
        if gs["next_flipper"] is not None:
            used_until = max(gs["now_ms"], gs["flip_unlock_ms"])
            remaining = max(0, gs["flip_timeout_ms"] - used_until)
            _set_flip_times(gs, gs["now_ms"] + OBSERVATION_MS[gs["pace"]], remaining)
    return True


def forfeit(gs: dict, uid: int, reason: str) -> bool:
    if gs["finished"] or uid not in gs["active"]:
        return False
    face_changed = gs["phase"] == "open" and bool(gs["piles"][uid]["open"])
    gs["forfeited"][uid] = reason
    gs["forfeited_cards"][uid] = _held_cards(gs, uid)
    gs["active"].remove(uid)
    _move_to_pot(gs, uid)
    gs["turn_id"] += 1
    if face_changed:
        gs["reveal_id"] += 1
    if len(gs["active"]) <= 1:
        return finish(gs, reason)
    _start_finale(gs)

    was_flipper = uid == gs["next_flipper"]
    if was_flipper:
        _set_next_flipper(gs, _next_dark_seat(gs, uid))
    if gs["next_flipper"] is None:
        if gs["phase"] != "open":
            return finish(gs, "exhausted")
        if was_flipper:
            _start_last_window(gs)
    elif face_changed:
        _set_flip_times(gs, gs["now_ms"] + OBSERVATION_MS[gs["pace"]])
    elif was_flipper and gs["phase"] in ("open", "waiting_flip"):
        _set_flip_times(gs, max(gs["now_ms"], gs["flip_unlock_ms"]))
    gs["revision"] += 1
    return True


def finish(gs: dict, reason: str) -> bool:
    if gs["finished"]:
        return False
    gs.update(phase="finished", finished=True, paused=False, reason=reason,
              deadline_ms=None, flip_unlock_ms=None, flip_timeout_ms=None,
              revision=gs["revision"] + 1)
    _set_next_flipper(gs, None)
    winners = [row["id"] for row in _scores(gs) if row["rank"] == 1 and row["id"] in gs["active"]]
    if winners:
        gs["winner"] = winners[0] if len(winners) == 1 else "draw"
    return True


def _scores(gs: dict) -> list[dict]:
    held = {uid: _held_cards(gs, uid) for uid in gs["player_ids"]}
    active, eliminated = gs["active"], gs["eliminated"]
    rows = []
    for uid in gs["player_ids"]:
        forfeited = uid in gs["forfeited"]
        rank = None
        if gs["finished"] and uid in active:
            rank = 1 + sum(held[seat] > held[uid] for seat in active)
        elif gs["finished"] and uid in eliminated:
            rank = len(active) + 1 + sum(group > eliminated[uid] for group in eliminated.values())
        rows.append({
            "id": uid, "rank": rank, "correct": gs["correct"][uid], "wrong": gs["wrong"][uid],
            "card_count": gs["forfeited_cards"].get(uid, held[uid]),
            "forfeited": forfeited, "eliminated": uid in eliminated,
        })
    return rows


def view(gs: dict, uid: int | None) -> dict:
    seats = []
    for seat in gs["player_ids"]:
        pile = gs["piles"][seat]
        opened = pile["open"]
        seats.append({
            "id": seat, "dark_count": len(pile["dark"]), "open_count": len(opened),
            "top": opened[-1].copy() if opened else None,
            "eliminated": seat in gs["eliminated"], "forfeited": seat in gs["forfeited"],
        })
    deadline = gs["deadline_ms"]
    flip_in_ms = None
    if gs["flip_unlock_ms"] is not None:
        deadline = _auto_flip_at(gs)
        flip_in_ms = max(0, gs["flip_unlock_ms"] - gs["now_ms"])
    last_revealed = gs["last_revealed"]
    if last_revealed is not None and not gs["piles"][last_revealed]["open"]:
        last_revealed = None
    return {
        "game": gs["game"], "mode": gs["mode"], "pace": gs["pace"], "match_id": gs["match_id"],
        "revision": gs["revision"], "phase": gs["phase"], "paused": gs["paused"],
        "turn_id": gs["turn_id"], "reveal_id": gs["reveal_id"], "next_flipper": gs["next_flipper"],
        "can_flip": _can_flip(gs, uid), "can_ring": _can_ring(gs, uid), "flip_in_ms": flip_in_ms,
        "remaining_ms": max(0, deadline - gs["now_ms"]) if deadline is not None else None,
        "seats": seats, "last_revealed": last_revealed, "pot_count": len(gs["pot"]),
        "last_flip_reason": gs["last_flip_reason"] if last_revealed is not None else None,
        "finale_rings_left": gs["finale_rings_left"], "last_result": deepcopy(gs["last_result"]),
        "scores": _scores(gs), "finished": gs["finished"], "winner": gs["winner"], "reason": gs["reason"],
    }


def snapshot(gs: dict) -> dict:
    return {
        "game": gs["game"], "mode": gs["mode"], "pace": gs["pace"], "scores": _scores(gs),
        "pot_count": len(gs["pot"]), "reason": gs["reason"], "winner": gs["winner"],
    }
