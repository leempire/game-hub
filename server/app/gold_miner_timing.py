"""Own the logical clock and earliest wake-up for a live mining room."""

import asyncio
from dataclasses import dataclass, field
import random
import time

from app import persistence


CHECKPOINT_MS = 5000


@dataclass
class BotPlan:
    view_key: tuple
    action: str | None
    at_ms: int | None


@dataclass
class RoundClock:
    state: dict
    anchor: float | None = None
    start_ms: int = 0
    saved_ms: int = 0
    wake_ms: int | None = None
    task: asyncio.Task | None = None
    bots: dict[int, BotPlan] = field(default_factory=dict)


_clocks: dict[str, RoundClock] = {}


def _now() -> float:
    return time.monotonic()


def _clock(room: dict) -> RoundClock:
    code, state = room["code"], room["game_state"]
    clock = _clocks.get(code)
    if clock is None or clock.state is not state:
        forget(code)
        clock = RoundClock(state, saved_ms=state["elapsed_ms"])
        _clocks[code] = clock
    return clock


def _stop_wake(clock: RoundClock) -> None:
    task = clock.task
    clock.task = None
    clock.wake_ms = None
    if task is not None and not task.done():
        task.cancel()


def forget(code: str) -> None:
    clock = _clocks.pop(code, None)
    if clock is not None:
        _stop_wake(clock)


def _elapsed(clock: RoundClock, now: float) -> int:
    if clock.anchor is None:
        return clock.state["elapsed_ms"]
    return max(clock.state["elapsed_ms"], clock.start_ms + int((now - clock.anchor) * 1000))


def _bot_view_key(view: dict) -> tuple:
    return (view["stage"], view["phase"], view["hook"]["phase"], view["hook"]["started_ms"],
            tuple(ore["id"] for ore in view["objects"]))


def _schedule_bots(room: dict, clock: RoundClock) -> int | None:
    from app.game import gold_miner

    deadlines = []
    for bot in room["players"]:
        uid = bot["id"]
        if not bot.get("is_bot") or clock.state["players"][uid].get("finish_reason"):
            continue
        view = gold_miner.view_for(clock.state, uid)
        key = _bot_view_key(view)
        plan = clock.bots.get(uid)
        if plan is None or plan.view_key != key:
            from app.game import gold_miner_ai

            rng = random.Random(f"{view['match_id']}:{uid}:{key}")
            action = gold_miner_ai.plan_action(view, bot["ai_difficulty"], rng)
            if action is None:
                plan = BotPlan(key, None, None)
            else:
                kind, at_ms = action
                plan = BotPlan(key, kind, max(view["elapsed_ms"] + 1, at_ms))
            clock.bots[uid] = plan
        if plan.at_ms is not None and plan.at_ms < view["phase_end_ms"]:
            deadlines.append(plan.at_ms)
    return min(deadlines, default=None)


def _advance(room: dict, clock: RoundClock, target: int) -> bool:
    from app.game import gold_miner

    state = clock.state
    revision = state["revision"]
    while not state["finished"] and state["elapsed_ms"] < target:
        bot_due = _schedule_bots(room, clock)
        engine_due = gold_miner.next_deadline(state)
        deadline = min(t for t in (target, engine_due, bot_due) if t is not None)
        gold_miner.advance(state, deadline - state["elapsed_ms"])
        if bot_due != deadline or state["finished"]:
            continue
        for uid, plan in clock.bots.items():
            if plan.at_ms != bot_due:
                continue
            plan.at_ms = None
            view = gold_miner.view_for(state, uid)
            if plan.view_key != _bot_view_key(view):
                continue
            try:
                gold_miner.apply_action(state, uid, plan.action, view["stage"], f"bot-{deadline}")
            except ValueError:
                # Another event at this logical instant can close the action window.
                continue
    return state["revision"] != revision


def _schedule(room: dict, clock: RoundClock) -> None:
    from app.game import gold_miner

    if clock.anchor is None or room["status"] != "playing":
        _stop_wake(clock)
        return
    due = min(t for t in (gold_miner.next_deadline(clock.state), _schedule_bots(room, clock),
                          clock.saved_ms + CHECKPOINT_MS) if t is not None)
    if clock.wake_ms == due and clock.task is not None and not clock.task.done():
        return
    _stop_wake(clock)
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return
    clock.wake_ms = due
    clock.task = loop.create_task(_wake(room, clock, due))


async def _wake(room: dict, clock: RoundClock, due: int) -> None:
    from app import room_manager as rm
    from app.ws import send_gold_miner_update

    await asyncio.sleep(max(0, (due - _elapsed(clock, _now())) / 1000))
    if (_clocks.get(room["code"]) is not clock or rm.get_room(room["code"]) is not room
            or room.get("game_state") is not clock.state or room["status"] != "playing"):
        return
    clock.task = None
    clock.wake_ms = None
    if settle(room):
        send_gold_miner_update(room)


def refresh(room: dict) -> None:
    """Re-anchor after a presence change and arrange the next gameplay event."""
    if room["status"] != "playing":
        return
    clock = _clock(room)
    state = clock.state
    online = any(not player.get("is_bot") and player["connected"]
                 and not state["players"][player["id"]].get("finish_reason") for player in room["players"])
    if online and clock.anchor is None:
        clock.anchor = _now()
        clock.start_ms = state["elapsed_ms"]
    elif not online:
        clock.anchor = None
    if state.get("paused", False) == online:
        state["paused"] = not online
        state["revision"] += 1
    _schedule(room, clock)


def record_change(room: dict) -> None:
    """Publish the checkpoint to room persistence after an accepted mutation."""
    from app import room_manager as rm

    clock = _clock(room)
    if clock.state["finished"]:
        rm.finish_gold_miner(room)
    else:
        clock.saved_ms = clock.state["elapsed_ms"]
        refresh(room)
        rm._touch_activity(room)


def settle(room: dict) -> bool:
    """Resolve server events up to now before running a client action."""
    if room["status"] != "playing":
        return False
    clock = _clock(room)
    if clock.anchor is None:
        return False
    changed = _advance(room, clock, _elapsed(clock, _now()))
    if changed or clock.state["elapsed_ms"] >= clock.saved_ms + CHECKPOINT_MS:
        record_change(room)
    else:
        _schedule(room, clock)
    return changed


def view(room: dict, user_id: int) -> dict:
    from app.game import gold_miner

    result = gold_miner.view_for(room["game_state"], user_id)
    connected = {player["id"]: player["connected"] for player in room["players"]}
    for row in result["standings"]:
        row["connected"] = connected.get(row["user_id"], False)
    return result


def shutdown(rooms: list[dict]) -> None:
    for room in rooms:
        if room["game"] == "gold_miner" and room["status"] == "playing":
            settle(room)
            persistence.save_room(room)
            forget(room["code"])
