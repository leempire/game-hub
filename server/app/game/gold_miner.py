"""Deterministic mining referee, driven by logical milliseconds."""

import math
from random import Random

from app.game.ai_difficulty import normalize_difficulty


WIDTH, HEIGHT = 480, 640
PIVOT = (240, 44)
MAX_PLAYERS, PIVOT_SPACING = 3, 96
SWEEP_DEGREES, SWEEP_PERIOD_MS = 58, 5200
MAX_LENGTH, HOOK_RADIUS = 560, 8
EXTEND_SPEED, EMPTY_SPEED = 720, 520
PATROL_TURN_MS, BLAST_RADIUS = 600, 100
MINING_MS, BREAK_MS = 45_000, 3000
TARGETS = (500, 650, 800)

MINERALS = {
    "small_gold": (22, 80, 430),
    "medium_gold": (27, 150, 300),
    "large_gold": (34, 250, 145),
    "crystal": (24, 300, 500),
    "rock": (36, 15, 115),
    "mouse": (19, 10, 360),
    "barrel": (23, 0, EMPTY_SPEED),
}

LAYOUTS = (
    (
        ("small_gold", ((240, 164), (121, 175), (365, 190), (296, 356))),
        ("medium_gold", ((164, 242), (422, 255), (109, 365))),
        ("large_gold", ((208, 365), (361, 472))),
        ("crystal", ((436, 459),)),
        ("rock", ((68, 236), (265, 483))),
        ("barrel", ((196, 464),)),
        ("mouse", ((300, 586),)),
    ),
    (
        ("small_gold", ((317, 146), (106, 199), (214, 315))),
        ("medium_gold", ((389, 196), (123, 276), (260, 414))),
        ("large_gold", ((199, 218), (158, 424))),
        ("crystal", ((429, 448), (350, 546))),
        ("rock", ((369, 326), (73, 335), (424, 274), (260, 522))),
        ("barrel", ((244, 264),)),
        ("mouse", ((92, 552),)),
    ),
    (
        ("small_gold", ((252, 155), (112, 218), (402, 233))),
        ("medium_gold", ((80, 275), (307, 278), (217, 404))),
        ("large_gold", ((334, 194), (61, 371), (318, 482))),
        ("crystal", ((79, 546), (407, 539))),
        ("rock", ((70, 158), (428, 313), (252, 326), (394, 408), (167, 516))),
        ("barrel", ((220, 244),)),
        ("mouse", ((236, 580),)),
    ),
)


def _layout(gs: dict, started_ms: int) -> list[dict]:
    stage_index = gs["stage"] - 1
    mirrored = gs["layout_mask"] & (1 << stage_index)
    objects = []
    for kind, coordinates in LAYOUTS[stage_index]:
        radius, value, speed = MINERALS[kind]
        for x, y in coordinates:
            objects.append({
                "id": len(objects) + 1, "kind": kind, "x": WIDTH - x if mirrored else x,
                "y": y, "radius": radius, "value": value, "return_speed": speed,
            })
            if kind == "mouse":
                objects[-1].update(patrol_span=-48 if mirrored else 48, patrol_turn_ms=PATROL_TURN_MS,
                                   motion_started_ms=started_ms)
    return objects


def _swing(started_ms: int, angle: float = 0, direction: int = 1) -> dict:
    return {
        "phase": "swing", "angle": angle, "direction": direction,
        "started_ms": started_ms, "ends_ms": None, "from_length": 0, "to_length": 0, "cargo": None,
    }


def swing_at(hook: dict, at_ms: int, amplitude: float = SWEEP_DEGREES,
             period_ms: int = SWEEP_PERIOD_MS) -> tuple[float, int]:
    angle = hook["angle"]
    distance = angle + amplitude if hook["direction"] > 0 else 3 * amplitude - angle
    travelled = 4 * amplitude * max(0, at_ms - hook["started_ms"]) / period_ms
    phase = (distance + travelled) % (4 * amplitude)
    if phase < 2 * amplitude:
        return phase - amplitude, 1
    return 3 * amplitude - phase, -1


def hook_length_at(hook: dict, elapsed_ms: int) -> float:
    progress = (elapsed_ms - hook["started_ms"]) / (hook["ends_ms"] - hook["started_ms"])
    return hook["from_length"] + min(1, max(0, progress)) * (hook["to_length"] - hook["from_length"])


def travel_ms(length: float, speed: int) -> int:
    return max(1, math.ceil(length * 1000 / speed))


def _patrol_phase(ore: dict, at_ms: float) -> float:
    return (1 + max(0, at_ms - ore["motion_started_ms"]) / ore["patrol_turn_ms"]) % 4


def object_x(ore: dict, at_ms: float) -> float:
    if span := ore.get("patrol_span"):
        return ore["x"] + span * (1 - abs(2 - _patrol_phase(ore, at_ms)))
    return ore["x"]


def _circle_contact(dx: float, dy: float, vx: float, vy: float, radius: float) -> float | None:
    speed_sq = vx * vx + vy * vy
    side = dx * vy - dy * vx
    discriminant = radius * radius * speed_sq - side * side
    if discriminant < 0:
        return None
    projection = dx * vx + dy * vy
    half_chord = math.sqrt(discriminant)
    if projection + half_chord >= 0:
        return max(0, (projection - half_chord) / speed_sq)
    return None


def _patrol_contact(ore: dict, px: float, py: float, vx: float, vy: float, cast_ms: int,
                    start: float, limit: float) -> float | None:
    # Sweep each straight section using the hook's velocity relative to the mouse.
    ms_per_unit = 1000 / EXTEND_SPEED
    turn_ms = ore["patrol_turn_ms"]
    while start <= limit:
        at_ms = cast_ms + start * ms_per_unit
        phase = _patrol_phase(ore, at_ms)
        direction = 1 if phase < 2 else -1
        until_turn = ((2 if direction == 1 else 4) - phase) * turn_ms / ms_per_unit
        speed = direction * ore["patrol_span"] * ms_per_unit / turn_ms
        if at_ms < ore["motion_started_ms"]:
            until_turn = (ore["motion_started_ms"] - at_ms) / ms_per_unit
            speed = 0
        end = min(limit, start + until_turn)
        contact = _circle_contact(object_x(ore, at_ms) - px - vx * start, ore["y"] - py - vy * start,
                                  vx - speed, vy, ore["radius"] + HOOK_RADIUS)
        if contact is not None and start + contact <= end:
            return start + contact
        if end == limit:
            break
        start = end + 1e-9
    return None


def first_contact(objects: list[dict], angle: float, cast_ms: int = 0, pivot=PIVOT,
                  start: float = 0) -> tuple[float, dict | None]:
    radians = math.radians(angle)
    vx, vy = math.sin(radians), math.cos(radians)
    px, py = pivot
    limit = min(MAX_LENGTH, (HEIGHT - py) / vy)
    if vx > 0:
        limit = min(limit, (WIDTH - px) / vx)
    elif vx < 0:
        limit = min(limit, -px / vx)
    hit = None
    for ore in objects:
        if ore.get("patrol_span"):
            distance = _patrol_contact(ore, px, py, vx, vy, cast_ms, start, limit)
        else:
            contact = _circle_contact(ore["x"] - px - vx * start, ore["y"] - py - vy * start,
                                      vx, vy, ore["radius"] + HOOK_RADIUS)
            distance = start + contact if contact is not None else None
        if distance is not None and distance <= limit and (hit is None or distance < limit or ore["id"] < hit["id"]):
            limit, hit = distance, ore
    return limit, hit


def _reset_mines(gs: dict, swing_start_ms: int) -> None:
    objects = _layout(gs, swing_start_ms)
    shared = "objects" in gs
    if shared:
        gs.update(objects=objects, last_blast=None)
    for player in gs["players"].values():
        active = player["finish_reason"] is None
        player.update(
            hook=_swing(swing_start_ms), hit_id=None, actions={},
            releases_left=int(active), last_gain=None, last_blast=None,
        )
        if not shared:
            player["objects"] = [ore.copy() for ore in objects] if active else []
        if active:
            player["stage_scores"].append(0)


def create_game(players: list[dict], seed: int, match_id: str) -> dict:
    if not 1 <= len(players) <= MAX_PLAYERS or not any(not p.get("is_bot") for p in players):
        raise ValueError("需要 1–3 个席位，至少一名真人")
    seats = {}
    for seat, player in enumerate(players):
        uid = player["id"]
        if type(uid) is not int or uid in seats:
            raise ValueError("参赛席位无效")
        is_bot = bool(player.get("is_bot"))
        seats[uid] = {
            "user_id": uid, "seat": seat, "username": player.get("username", ""), "nickname": player.get("nickname"),
            "is_bot": is_bot, "ai_difficulty": normalize_difficulty(player.get("ai_difficulty")) if is_bot else None,
            "connected": bool(player.get("connected", True)), "finish_reason": None,
            "stage_scores": [], "score": 0, "mineral_counts": {},
        }
    gs = {
        "match_id": match_id, "players": seats, "solo": len(seats) == 1,
        "layout_mask": Random(seed).getrandbits(len(TARGETS)), "revision": 0,
        "stage": 1, "phase": "countdown", "elapsed_ms": 0, "phase_end_ms": BREAK_MS,
        "finished": False, "reason": None,
    }
    if not gs["solo"]:
        gs["objects"] = []
    _reset_mines(gs, BREAK_MS)
    return gs


def _moving_hook(hook: dict, phase: str, now: int, length_from: float,
                 length_to: float, speed: int, cargo: dict | None = None) -> dict:
    return {
        **hook, "phase": phase, "started_ms": now, "ends_ms": now + travel_ms(abs(length_to - length_from), speed),
        "from_length": length_from, "to_length": length_to, "cargo": cargo,
    }


def _return_hook(hook: dict, now: int, length: float, cargo: dict | None = None) -> dict:
    if cargo is not None:
        return _moving_hook(hook, "loaded", now, length, 0, cargo["return_speed"], cargo)
    return _moving_hook(hook, "empty", now, length, 0, EMPTY_SPEED)


def _objects(gs: dict, player: dict) -> list[dict]:
    # Saved independent races retain their original boards until they finish.
    return gs["objects"] if "objects" in gs else player["objects"]


def _pivot(gs: dict, player: dict) -> tuple[int, int]:
    if "objects" not in gs:
        return PIVOT
    return PIVOT[0] + PIVOT_SPACING * (2 * player["seat"] - len(gs["players"]) + 1) // 2, PIVOT[1]


def _aim_extension(gs: dict, player: dict, hook: dict, start: float = 0) -> None:
    cast_ms = hook["started_ms"]
    length, ore = first_contact(_objects(gs, player), hook["angle"], cast_ms, _pivot(gs, player), start)
    player["hit_id"] = ore["id"] if ore else None
    player["hook"] = _moving_hook(hook, "extend", cast_ms, 0, length, EXTEND_SPEED)
    player["hook"]["ends_ms"] = max(gs["elapsed_ms"], player["hook"]["ends_ms"])


def _retarget_extensions(gs: dict, objects: list[dict]) -> None:
    available_ids = {ore["id"] for ore in objects}
    for player in gs["players"].values():
        hook = player["hook"]
        if hook["phase"] != "extend" or player["hit_id"] is None or player["hit_id"] in available_ids:
            continue
        # The target vanished while this hook was in flight. Look only along its remaining path.
        reached = hook_length_at(hook, gs["elapsed_ms"])
        _aim_extension(gs, player, hook, reached)


def apply_action(gs: dict, uid: int, action: str, stage: int, action_id: str) -> bool:
    player = gs["players"].get(uid)
    if player is None or player["finish_reason"] is not None:
        raise ValueError("你已退出采矿")
    if type(stage) is not int or stage != gs["stage"] or gs["phase"] in ("intermission", "finished"):
        raise ValueError("本层已结束")
    if gs["phase"] == "countdown":
        raise ValueError("倒计时尚未结束")
    if gs["elapsed_ms"] >= gs["phase_end_ms"]:
        raise ValueError("本层已结束")
    if action not in ("cast", "release"):
        raise ValueError("未知的采矿动作")
    if not isinstance(action_id, str) or not 1 <= len(action_id) <= 64 or not action_id.isprintable():
        raise ValueError("动作编号无效")
    # Prefix caller-supplied IDs to keep them distinct from persistence codec keys.
    action_key = f"action:{action_id}"
    previous = player["actions"].get(action_key)
    if previous is not None:
        if previous != action:
            raise ValueError("动作编号已使用")
        return False
    if gs.get("paused"):
        raise ValueError("采矿已暂停")

    now, hook = gs["elapsed_ms"], player["hook"]
    if action == "cast":
        if hook["phase"] != "swing":
            raise ValueError("钩爪尚未归位")
        if not _objects(gs, player):
            raise ValueError("本层已挖完")
        angle, direction = swing_at(hook, now)
        _aim_extension(gs, player, _swing(now, angle, direction))
    else:
        if hook["phase"] != "loaded":
            raise ValueError("载货收绳时才能弃矿")
        if not player["releases_left"]:
            raise ValueError("本层弃矿次数已用完")
        player["releases_left"] -= 1
        player["hook"] = _return_hook(hook, now, hook_length_at(hook, now))
    player["actions"][action_key] = action
    gs["revision"] += 1
    return True


def _stop_hook(player: dict, now: int) -> None:
    hook = player["hook"]
    angle, direction = swing_at(hook, now) if hook["phase"] == "swing" else (hook["angle"], hook["direction"])
    player.update(hook=_swing(now, angle, direction), hit_id=None)


def _finish(gs: dict, reason: str) -> None:
    for player in gs["players"].values():
        _stop_hook(player, gs["elapsed_ms"])
    gs.update(finished=True, phase="finished", reason=reason, phase_end_ms=None)


def _all_mines_clear(gs: dict) -> bool:
    return all(not _objects(gs, player) and player["hook"]["phase"] == "swing"
               for player in gs["players"].values() if player["finish_reason"] is None)


def _end_stage(gs: dict) -> None:
    if gs["solo"]:
        player = next(iter(gs["players"].values()))
        if player["stage_scores"][-1] < TARGETS[gs["stage"] - 1]:
            _finish(gs, "target_missed")
            return
    if gs["stage"] == len(TARGETS):
        _finish(gs, "cleared" if gs["solo"] else "ranking")
        return
    now = gs["elapsed_ms"]
    for player in gs["players"].values():
        _stop_hook(player, now)
    gs.update(phase="intermission", phase_end_ms=now + BREAK_MS)


def forfeit(gs: dict, uid: int, reason: str) -> bool:
    player = gs["players"].get(uid)
    if gs["finished"] or player is None or player["finish_reason"] is not None:
        return False
    player["finish_reason"] = reason
    player["actions"].clear()
    _stop_hook(player, gs["elapsed_ms"])
    if not any(not p["is_bot"] and p["finish_reason"] is None for p in gs["players"].values()):
        _finish(gs, "aborted")
    elif gs["phase"] == "mining" and _all_mines_clear(gs):
        _end_stage(gs)
    gs["revision"] += 1
    return True


def next_deadline(gs: dict) -> int | None:
    if gs["finished"] or gs.get("paused"):
        return None
    due = gs["phase_end_ms"]
    if gs["phase"] == "mining":
        for player in gs["players"].values():
            ends = player["hook"]["ends_ms"]
            if player["finish_reason"] is None and ends is not None:
                due = min(due, ends)
    return due


def _advance_hook(gs: dict, player: dict) -> dict:
    hook, now = player["hook"], gs["elapsed_ms"]
    cargo = hook["cargo"]
    gs["revision"] += 1
    if hook["phase"] == "extend":
        objects = _objects(gs, player)
        cargo = next((ore for ore in objects if ore["id"] == player["hit_id"]), None)
        removed = cargo is not None
        if cargo is not None:
            objects.remove(cargo)
            if cargo["kind"] == "barrel":
                x, y = cargo["x"], cargo["y"]
                objects[:] = [ore for ore in objects if math.hypot(object_x(ore, now) - x, ore["y"] - y) > BLAST_RADIUS]
                owner = gs if "objects" in gs else player
                owner["last_blast"] = {"x": x, "y": y, "radius": BLAST_RADIUS, "at_ms": now, "seat": player["seat"]}
                cargo = None
        player["hit_id"] = None
        player["hook"] = _return_hook(hook, now, hook["to_length"], cargo)
        if removed and "objects" in gs:
            _retarget_extensions(gs, objects)
    else:
        if cargo is not None:
            player["score"] += cargo["value"]
            player["stage_scores"][-1] += cargo["value"]
            kinds = player["mineral_counts"]
            kinds[cargo["kind"]] = kinds.get(cargo["kind"], 0) + 1
            player["last_gain"] = {"revision": gs["revision"], "value": cargo["value"], "kind": cargo["kind"]}
        player["hook"] = _swing(now, hook["angle"], hook["direction"])
    return {"type": "hook", "user_id": player["user_id"], "phase": player["hook"]["phase"],
            "kind": cargo["kind"] if cargo is not None else None}


def advance(gs: dict, dt_ms: int) -> list[dict]:
    if type(dt_ms) is not int or dt_ms < 0:
        raise ValueError("推进时间必须是非负整数毫秒")
    if gs["finished"] or gs.get("paused"):
        return []
    target = gs["elapsed_ms"] + dt_ms
    events = []
    while (due := next_deadline(gs)) is not None and due <= target:
        gs["elapsed_ms"] = due
        if gs["phase"] == "mining":
            # Creation order is seat order, which breaks same-millisecond claims.
            # Every hook due at the cutoff gets its return before the stage closes.
            for player in gs["players"].values():
                if player["finish_reason"] is None and player["hook"]["ends_ms"] == due:
                    events.append(_advance_hook(gs, player))
            if due != gs["phase_end_ms"] and not _all_mines_clear(gs):
                continue
            _end_stage(gs)
        else:
            if gs["phase"] == "intermission":
                gs["stage"] += 1
                _reset_mines(gs, due)
            gs.update(phase="mining", phase_end_ms=due + MINING_MS)
        gs["revision"] += 1
        events.append({"type": "phase", "phase": gs["phase"], "stage": gs["stage"]})
    if not gs["finished"]:
        gs["elapsed_ms"] = target
    return events


def _stage_score(player: dict, stage: int) -> int:
    scores = player["stage_scores"]
    return scores[stage - 1] if len(scores) >= stage else 0


def _standings(gs: dict) -> list[dict]:
    def order(player):
        unranked = gs["reason"] == "aborted" or player["finish_reason"] is not None
        return unranked, 0 if unranked else -player["score"], player["seat"]

    standings = []
    last_score, last_rank = None, None
    for place, player in enumerate(sorted(gs["players"].values(), key=order), 1):
        rank = None
        if gs["reason"] != "aborted" and player["finish_reason"] is None:
            rank = last_rank if player["score"] == last_score else place
            last_score, last_rank = player["score"], rank
        row = {key: player[key] for key in (
            "user_id", "seat", "username", "nickname", "is_bot", "ai_difficulty", "score", "finish_reason", "connected",
        )}
        row.update(rank=rank, stage_score=_stage_score(player, gs["stage"]), stage_scores=player["stage_scores"][:])
        standings.append(row)
    return standings


def view_for(gs: dict, uid: int) -> dict:
    player = gs["players"][uid]
    stage = gs["stage"]
    paused = bool(gs.get("paused")) and not gs["finished"]
    active = gs["phase"] == "mining" and not paused and player["finish_reason"] is None
    def hook_view(entry: dict) -> dict:
        hook = entry["hook"]
        return {**hook, "cargo": hook["cargo"].copy() if hook["cargo"] is not None else None}

    hook = hook_view(player)
    players = gs["players"].values() if "objects" in gs else (player,)
    hooks = [{"seat": entry["seat"], "pivot": list(_pivot(gs, entry)), "hook": hook_view(entry)}
             for entry in players if entry["finish_reason"] is None]
    objects = _objects(gs, player)
    blast = (gs if "objects" in gs else player).get("last_blast")
    return {
        "match_id": gs["match_id"], "revision": gs["revision"], "stage": stage, "stage_count": len(TARGETS),
        "phase": gs["phase"], "elapsed_ms": gs["elapsed_ms"], "phase_end_ms": gs["phase_end_ms"],
        "width": WIDTH, "height": HEIGHT, "pivot": list(_pivot(gs, player)), "sweep_degrees": SWEEP_DEGREES,
        "sweep_period_ms": SWEEP_PERIOD_MS, "your_seat": player["seat"], "solo": gs["solo"],
        "target": TARGETS[stage - 1] if gs["solo"] else None, "stage_targets": list(TARGETS) if gs["solo"] else [],
        "objects": [ore.copy() for ore in objects], "hook": hook, "hooks": hooks, "stage_score": _stage_score(player, stage),
        "score": player["score"], "stage_scores": player["stage_scores"][:], "releases_left": player["releases_left"],
        "can_cast": active and hook["phase"] == "swing" and bool(objects),
        "can_release": active and hook["phase"] == "loaded" and player["releases_left"] > 0,
        "standings": _standings(gs), "last_gain": player["last_gain"].copy() if player["last_gain"] else None,
        "last_blast": blast.copy() if blast else None,
        "reason": gs["reason"], "finished": gs["finished"], "paused": paused,
    }


def snapshot(gs: dict) -> dict:
    return {
        "game": "gold_miner", "match_id": gs["match_id"], "solo": gs["solo"], "stage": gs["stage"],
        "stage_targets": list(TARGETS) if gs["solo"] else [], "standings": _standings(gs), "reason": gs["reason"],
        "mineral_counts": {str(uid): p["mineral_counts"].copy() for uid, p in gs["players"].items()},
    }
