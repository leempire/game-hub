"""Room-level deadlines: monotonic anchors and one sleeping task per timed room.

Only remaining milliseconds are persisted in the game state. A restored game
gets a fresh anchor, so server downtime is never charged. Undercover pauses
while none of its active players are connected.
"""

import asyncio
import time

from app.game import chess_clock, luzhanqi
from app import persistence

_anchors: dict[str, tuple[dict, float]] = {}
_tasks: dict[str, asyncio.Task] = {}
_resolve = None
_on_deadline = None


def _now() -> float:
    return time.monotonic()


def configure(resolve, on_deadline):
    global _resolve, _on_deadline
    _resolve, _on_deadline = resolve, on_deadline


def _anchor(room: dict, now: float) -> float:
    state = room.get("game_state")
    previous = _anchors.get(room["code"])
    if previous is None or previous[0] is not state:
        _anchors[room["code"]] = (state, now)
        return now
    return previous[1]


def initialize(room: dict):
    """Call once after constructing a new game; no time reads in pure engines."""
    gs = room["game_state"]
    if room["game"] in ("gomoku", "reversi", "xiangqi"):
        sides = ("red", "black") if room["game"] == "xiangqi" else ("black", "white")
        gs["clock"] = chess_clock.create(
            room.get("chess_clock_seconds", 0), sides, gs["next"],
            byoyomi_seconds=room.get("xiangqi_byoyomi_seconds", 0) if room["game"] == "xiangqi" else 0,
        )
    _anchors[room["code"]] = (gs, _now())
    schedule(room)


def undercover_online(room: dict) -> bool:
    gs = room.get("game_state") or {}
    alive = gs.get("alive", ())
    if gs.get("ai_owner_id"):
        alive = set(gs.get("player_ids", ())) - set(gs.get("forfeited", ()))
    return any(p["connected"] and not p.get("is_bot") and p["id"] in alive
               for p in room["players"])


def reset_deadline(room: dict):
    _anchors[room["code"]] = (room["game_state"], _now())
    schedule(room)


def settle(room: dict, *, now: float | None = None) -> str | None:
    """Charge elapsed service uptime and report a deadline reached this step."""
    if room.get("status") != "playing" or not room.get("game_state"):
        return None
    if room["game"] == "undercover" and not undercover_online(room):
        return None
    now = _now() if now is None else now
    last = _anchor(room, now)
    elapsed = max(0, int((now - last) * 1000))
    # Preserve sub-millisecond remainders, including under repeated bad input.
    _anchors[room["code"]] = (room["game_state"], last + elapsed / 1000)
    gs = room["game_state"]
    if room["game"] == "undercover":
        gs["remaining_ms"] = max(0, gs["remaining_ms"] - elapsed)
        return "undercover" if not gs["remaining_ms"] else None
    if room["game"] == "concentration" and gs["reveal_ms"] is not None:
        gs["reveal_ms"] = max(0, gs["reveal_ms"] - elapsed)
        return "concentration" if gs["reveal_ms"] == 0 else None
    if room["game"] == "fruit_bell":
        if gs["paused"]:
            return None
        gs["now_ms"] += elapsed
        deadline = gs["deadline_ms"]
        return "fruit_bell" if deadline is not None and gs["now_ms"] >= deadline else None
    if room["game"] == "luzhanqi" and luzhanqi.advance_setup(gs, elapsed):
        return "setup"
    if chess_clock.advance(gs.get("clock"), elapsed):
        return "clock"
    return None


def after_move(room: dict):
    gs = room["game_state"]
    if room.get("status") == "playing":
        chess_clock.complete_turn(gs.get("clock"), gs["next"])
        schedule(room)
    else:
        if gs.get("clock"):
            gs["clock"]["paused"] = True
        cancel(room["code"])


def decorate(room: dict, view: dict) -> dict:
    """Project a fresh clock view without mutating authoritative state."""
    gs = room.get("game_state") or {}
    now = _now()
    last = _anchor(room, now)
    elapsed = max(0, int((now - last) * 1000)) if room.get("status") == "playing" else 0
    if room["game"] == "undercover":
        view["paused"] = not undercover_online(room)
        if not view["paused"]:
            view["remaining_ms"] = max(0, gs["remaining_ms"] - elapsed)
    if gs.get("clock"):
        projected = chess_clock.view(gs["clock"])
        chess_clock.advance(projected, elapsed)
        view["clock"] = projected
    if room["game"] == "luzhanqi" and gs.get("phase") == "setup":
        left = gs.get("setup_remaining_ms")
        view["setup_remaining_ms"] = max(0, left - elapsed) if left is not None else None
    return view


def _delay_ms(room: dict) -> int | None:
    gs = room.get("game_state") or {}
    if room["game"] == "undercover":
        return gs.get("remaining_ms") if undercover_online(room) else None
    if room["game"] == "concentration":
        return gs.get("reveal_ms")
    if room["game"] == "fruit_bell":
        deadline = gs.get("deadline_ms")
        if deadline is not None and not gs.get("paused"):
            return max(0, deadline - gs["now_ms"])
        return None
    if room["game"] == "luzhanqi" and gs.get("phase") == "setup":
        return gs.get("setup_remaining_ms")
    clock = gs.get("clock")
    if not clock or clock.get("paused") or clock.get("expired"):
        return None
    return clock["remaining_ms"][clock["turn"]] + clock.get("period_left_ms", 0)


def schedule(room: dict):
    if _on_deadline is None:
        return
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return  # Direct engine/room tests need no background event loop.
    cancel(room["code"])
    if room.get("status") != "playing" or _delay_ms(room) is None:
        return
    state = room.get("game_state")
    phase_id = state.get("phase_id") if room["game"] == "undercover" else None
    _anchor(room, _now())

    def is_current():
        return (_resolve(room["code"]) is room and room.get("status") == "playing"
                and room.get("game_state") is state
                and (phase_id is None or state["phase_id"] == phase_id))

    async def wait_deadline():
        current = asyncio.current_task()
        try:
            while is_current():
                delay = _delay_ms(room)
                if delay is None:
                    break
                await asyncio.sleep(max(0.001, min(5.0, delay / 1000)))
                if not is_current():
                    break
                event = settle(room)
                if event:
                    await _on_deadline(room["code"], room, event)
                    break
                persistence.save_room(room)
                await _on_deadline(room["code"], room, "checkpoint")
        finally:
            if _tasks.get(room["code"]) is current:
                _tasks.pop(room["code"], None)
    _tasks[room["code"]] = loop.create_task(wait_deadline())


def cancel(code: str):
    task = _tasks.pop(code, None)
    if task is not None:
        try:
            current = asyncio.current_task()
        except RuntimeError:
            current = None
        if task is not current:
            task.cancel()


def forget(code: str):
    cancel(code)
    _anchors.pop(code, None)


async def shutdown(rooms: list[dict]):
    """Checkpoint exact remaining service time during a graceful server stop."""
    for room in rooms:
        if room.get("status") == "playing" and _delay_ms(room) is not None:
            event = settle(room)
            if event and _on_deadline is not None:
                await _on_deadline(room["code"], room, event)
            persistence.save_room(room)
        forget(room["code"])
