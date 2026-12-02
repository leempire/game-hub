"""Automatic fruit orders, with scoring on a caller-controlled virtual clock."""

from copy import deepcopy


FRUITS = ("lemon", "pear", "peach", "pineapple")
TARGETS = (3, 4, 5)
BEATS_PER_ORDER = 10
TOTAL_BEATS = len(TARGETS) * BEATS_PER_ORDER
TIE_MS = 100
TIMINGS = {
    "standard": {"preview": 1500, "open": 2000, "review": 800},
    "relaxed": {"preview": 2500, "open": 3200, "review": 1100},
}


class ActionError(ValueError):
    def __init__(self, status: str, message: str):
        super().__init__(message)
        self.status = status


def _fruit_count(board: list[dict], fruit: str) -> int:
    return sum(card["count"] for card in board if card["fruit"] == fruit)


def _sample_order(previous: list, fruit: str, rng) -> list:
    cards = [{"fruit": key, "count": count} for key in FRUITS for count in range(1, 4)]
    boards = []
    board = previous
    for _ in range(BEATS_PER_ORDER):
        if not board:
            board = rng.choices(cards, [2 if card["fruit"] == fruit else 1 for card in cards], k=4)
        else:
            slot = rng.randrange(4)
            choices = [card for card in cards if card != board[slot]]
            board = board.copy()
            board[slot] = rng.choices(choices, [2 if card["fruit"] == fruit else 1 for card in choices])[0]
        boards.append(board)
    return boards


def _valid_order(boards: list, fruit: str, target: int) -> bool:
    counts = [_fruit_count(board, fruit) for board in boards]
    hits = [index for index, count in enumerate(counts) if count == target]
    if not 2 <= len(hits) <= 4 or sum(abs(count - target) == 1 for count in counts) < 2:
        return False
    gaps = [right - left for left, right in zip(hits, hits[1:])]
    return hits[0] <= 5 and hits[-1] >= 4 and all(2 <= gap <= 6 for gap in gaps)


def _fallback_sequence(orders: list[dict]) -> list:
    ordered_fruits = {order["fruit"] for order in orders}
    neutral = next(fruit for fruit in FRUITS if fruit not in ordered_fruits)
    # Slot 0 changes with each new order. Slot 1 supplies the rest of its target.
    return [
        [
            {"fruit": order["fruit"], "count": order["target"] - 2},
            {"fruit": order["fruit"], "count": count} if count else {"fruit": neutral, "count": 1},
            {"fruit": neutral, "count": 2},
            {"fruit": neutral, "count": 3},
        ]
        for order in orders
        for count in (0, 1, 2, 3, 0, 2, 1, 2, 3, 0)
    ]


def _create_sequence(orders: list[dict], rng) -> list:
    sequence = []
    for order in orders:
        previous = sequence[-1] if sequence else []
        for _ in range(96):
            boards = _sample_order(previous, order["fruit"], rng)
            if _valid_order(boards, order["fruit"], order["target"]):
                sequence.extend(boards)
                break
        else:
            return _fallback_sequence(orders)
    return sequence


def create_game(player_ids: list[int], match_id: str, pace: str, rng) -> dict:
    if not 2 <= len(player_ids) <= 6 or len(set(player_ids)) != len(player_ids):
        raise ValueError("果篮抢铃需要 2–6 个不同的玩家")
    if pace not in TIMINGS:
        raise ValueError("请选择标准或舒缓节奏")
    fruits = rng.sample(FRUITS, len(TARGETS))
    orders = [
        {"index": index, "fruit": fruit, "target": target}
        for index, (fruit, target) in enumerate(zip(fruits, TARGETS), start=1)
    ]
    return {
        "game": "fruit_bell", "mode": "simple", "pace": pace, "match_id": match_id,
        "player_ids": list(player_ids), "active": list(player_ids), "forfeited": {},
        "scores": {uid: {"score": 0, "correct": 0, "wrong": 0} for uid in player_ids},
        "now_ms": 0, "deadline_ms": TIMINGS[pace]["preview"], "nominal_deadline_ms": None,
        "phase": "preview", "paused": False, "reveal_id": 0, "revision": 0,
        "finished": False, "winner": None, "reason": None,
        "orders": orders, "order_index": 0, "sequence": _create_sequence(orders, rng),
        "beat_index": 0, "slots": [None] * 4, "changed_slot": None,
        "submissions": [], "last_result": None,
    }


def _enter(state: dict, phase: str) -> None:
    state.update(
        phase=phase, deadline_ms=state["now_ms"] + TIMINGS[state["pace"]][phase],
        revision=state["revision"] + 1,
    )


def _reveal(state: dict) -> None:
    beat = state["beat_index"]
    board = state["sequence"][beat]
    changed = None
    if beat:
        changed = next(index for index, (old, new) in enumerate(zip(state["slots"], board)) if old != new)
    state.update(beat_index=beat + 1, slots=board, changed_slot=changed, reveal_id=state["reveal_id"] + 1)
    _enter(state, "open")
    state["nominal_deadline_ms"] = state["deadline_ms"]


def _visible_count(state: dict) -> int:
    return _fruit_count(state["slots"], state["orders"][state["order_index"]]["fruit"])


def _target(state: dict) -> int:
    return state["orders"][state["order_index"]]["target"]


def ring(state: dict, uid: int, reveal_id: int) -> str:
    if type(reveal_id) is not int or reveal_id != state["reveal_id"]:
        raise ActionError("stale", "这次亮牌已过期")
    if (state["phase"] != "open" or state["paused"] or uid not in state["active"]
            or state["now_ms"] >= state["deadline_ms"]):
        raise ActionError("unavailable", "现在不能抢铃")
    submissions = state["submissions"]
    if uid in submissions:
        raise ActionError("taken", "这一拍已经抢过铃")
    if not submissions and _visible_count(state) == _target(state):
        state["deadline_ms"] = min(state["deadline_ms"], state["now_ms"] + TIE_MS)
    submissions.append(uid)
    return "recorded"


def _settle(state: dict) -> None:
    actual = _visible_count(state)
    correct = actual == _target(state)
    submissions = state["submissions"]
    for uid in submissions:
        row = state["scores"][uid]
        row["score"] += 1 if correct else -1
        row["correct" if correct else "wrong"] += 1
    state["last_result"] = {
        "reveal_id": state["reveal_id"], "kind": "scored", "actual_count": actual,
        "winners": submissions if correct else [], "wrong": [] if correct else submissions,
    }
    state["submissions"] = []
    _enter(state, "review")


def _void(state: dict) -> None:
    state["submissions"].clear()
    state["last_result"] = {
        "reveal_id": state["reveal_id"], "kind": "void", "actual_count": None,
        "winners": [], "wrong": [],
    }


def _advance_after_beat(state: dict) -> None:
    if state["beat_index"] == TOTAL_BEATS:
        finish(state, "completed")
    elif state["beat_index"] % BEATS_PER_ORDER == 0:
        state["order_index"] += 1
        state["changed_slot"] = None
        _enter(state, "preview")
    else:
        _reveal(state)


def expire(state: dict) -> bool:
    deadline = state["deadline_ms"]
    if state["paused"] or deadline is None or state["now_ms"] < deadline:
        return False
    if state["phase"] == "preview":
        _reveal(state)
    elif state["phase"] == "open":
        _settle(state)
    else:
        _advance_after_beat(state)
    return True


def pause(state: dict) -> None:
    if not state["paused"] and not state["finished"]:
        state["paused"] = True
        state["revision"] += 1


def resume(state: dict) -> None:
    if not state["paused"]:
        return
    state["paused"] = False
    if state["phase"] == "open":
        _void(state)
        _advance_after_beat(state)
    else:
        state["revision"] += 1


def forfeit(state: dict, uid: int, reason: str) -> bool:
    if state["finished"] or uid not in state["active"]:
        return False
    state["active"].remove(uid)
    state["forfeited"][uid] = reason
    if len(state["active"]) <= 1:
        finish(state, reason)
    else:
        state["revision"] += 1
    return True


def finish(state: dict, reason: str) -> None:
    if state["finished"]:
        return
    if state["phase"] == "open":
        _void(state)
    scores = state["scores"]
    active = state["active"]
    highest = max((scores[uid]["score"] for uid in active), default=None)
    leaders = [uid for uid in active if scores[uid]["score"] == highest]
    state.update(
        phase="finished", paused=False, deadline_ms=None, nominal_deadline_ms=None,
        finished=True, reason=reason, winner=leaders[0] if len(leaders) == 1 else "draw",
        revision=state["revision"] + 1,
    )


def _score_rows(state: dict) -> list[dict]:
    scores = state["scores"]
    active_scores = [scores[uid]["score"] for uid in state["active"]]
    rows = []
    for uid in state["player_ids"]:
        row = scores[uid]
        forfeited = uid in state["forfeited"]
        rank = None
        if state["finished"] and not forfeited:
            rank = 1 + sum(score > row["score"] for score in active_scores)
        rows.append({"id": uid, **row, "rank": rank, "forfeited": forfeited})
    return rows


def view(state: dict, uid: int) -> dict:
    is_open = state["phase"] == "open"
    # The shortened tie deadline would disclose a correct submission before settlement.
    deadline = state["nominal_deadline_ms"] if is_open else state["deadline_ms"]
    remaining = max(0, deadline - state["now_ms"]) if deadline is not None else None
    submitted = is_open and uid in state["submissions"]
    can_ring = is_open and bool(remaining) and not state["paused"] and uid in state["active"] and not submitted
    return {
        "game": state["game"], "match_id": state["match_id"], "mode": state["mode"], "pace": state["pace"],
        "revision": state["revision"], "phase": state["phase"], "paused": state["paused"],
        "order": state["orders"][state["order_index"]].copy(), "beat_index": state["beat_index"],
        "reveal_id": state["reveal_id"], "slots": [card.copy() if card else None for card in state["slots"]],
        "changed_slot": state["changed_slot"], "remaining_ms": remaining, "scores": _score_rows(state),
        "can_ring": can_ring, "submitted": submitted, "last_result": deepcopy(state["last_result"]),
        "finished": state["finished"], "winner": state["winner"], "reason": state["reason"],
    }


def snapshot(state: dict) -> dict:
    return {
        "game": state["game"], "mode": state["mode"], "pace": state["pace"],
        "scores": _score_rows(state), "reason": state["reason"], "winner": state["winner"],
    }
