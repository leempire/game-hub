"""Schedule fruit bell bots from the same public view sent to players."""

import asyncio
import random
from collections.abc import Callable

from app import room_manager as rm


_BotKey = tuple[str, int, str, int]
_plans: dict[str, dict[_BotKey, asyncio.Task | None]] = {}


def cancel(code: str) -> None:
    plans = _plans.pop(code, {})
    if not plans:
        return
    try:
        current = asyncio.current_task()
    except RuntimeError:
        current = None
    for task in plans.values():
        if task and task is not current and not task.done():
            task.cancel()


def schedule(room: dict, on_action: Callable[[dict, int, dict], None]) -> None:
    code = room["code"]
    state = room.get("game_state")
    if room["status"] != "playing" or not state or state["paused"]:
        cancel(code)
        return
    possible = {}
    for player in room["players"]:
        if not player.get("is_bot") or player["id"] not in state["active"]:
            continue
        user_id = player["id"]
        view = rm.fruit_bell_view(room, user_id)
        match_id = state["match_id"]
        if view["can_ring"] and not view.get("submitted"):
            possible[(match_id, user_id, "ring", view["reveal_id"])] = (player, view)
        if view.get("can_flip"):
            possible[(match_id, user_id, "flip", view["turn_id"])] = (player, view)

    plans = _plans.setdefault(code, {})
    current = asyncio.current_task()
    for key in plans.keys() - possible.keys():
        task = plans.pop(key)
        if task and task is not current and not task.done():
            task.cancel()
    if not possible:
        _plans.pop(code, None)
        return

    from app.game import fruit_bell_ai

    async def run(key: _BotKey, delay: int, pending_ring: asyncio.Task | None = None):
        match_id, user_id, action, cursor = key
        await asyncio.sleep(delay / 1000)
        if pending_ring and not pending_ring.done():
            await asyncio.shield(pending_ring)
        if rm.get_room(code) is room and room.get("game_state") is state:
            on_action(room, user_id, {
                "type": f"fruit_bell_{action}", "match_id": match_id,
                "reveal_id" if action == "ring" else "turn_id": cursor,
            })

    for key, (player, view) in possible.items():
        if key in plans:
            continue
        match_id, user_id, action, _ = key
        if action == "ring":
            delay = fruit_bell_ai.plan_ring(view, player.get("ai_difficulty", "normal"), random)
            plans[key] = asyncio.create_task(run(key, delay)) if delay is not None else None
        else:
            pending_ring = plans.get((match_id, user_id, "ring", view["reveal_id"]))
            plans[key] = asyncio.create_task(run(key, random.randint(250, 450), pending_ring))
