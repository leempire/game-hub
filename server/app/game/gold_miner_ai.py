"""Choose a timed mining action from one seat's public view."""

from dataclasses import dataclass
from itertools import groupby
from math import hypot
from random import Random

from app.game import gold_miner as miner
from app.game.ai_difficulty import normalize_difficulty


REACTION_MS = {"easy": (450, 800), "normal": (250, 450), "hard": (180, 300)}
TIMING_ERROR_MS = {"easy": 160, "normal": 90, "hard": 45}
RELEASE_REACTION_MS = {"normal": (160, 260), "hard": (90, 160)}
SAMPLE_MS = 32


@dataclass(frozen=True)
class Shot:
    ore: dict
    cast_ms: int
    angle: float
    direction: int
    length: float
    home_ms: int
    window_ms: int


def _shooting_windows(view: dict, hook: dict, objects: list[dict], start: int, stop: int,
                      guard: int, step: int = SAMPLE_MS) -> list[Shot]:
    deadline = view["phase_end_ms"]
    if stop < start:
        return []

    def sample(at: int):
        angle, direction = miner.swing_at(hook, at, view["sweep_degrees"], view["sweep_period_ms"])
        length, ore = miner.first_contact(objects, angle, at, view["pivot"])
        if ore is not None and (ore["value"] > 0 or len(objects) == 1):
            home = at + miner.travel_ms(length, miner.EXTEND_SPEED) + miner.travel_ms(length, ore["return_speed"])
            if home <= deadline:
                return ore, at, angle, direction, length, home
        return None

    windows = []
    samples = (sample(at) for at in range(start, stop + 1, step))
    for ore_id, window in groupby(samples, key=lambda item: item[0]["id"] if item else None):
        if ore_id is not None:
            points = list(window)
            # Aim inside the leading edge to leave room for the planned timing error.
            index = min((guard + step - 1) // step, (len(points) - 1) // 2)
            windows.append(Shot(*points[index], window_ms=points[-1][1] - points[0][1] + step))
    return windows


def _closest_length(view: dict, ore: dict) -> float:
    px, py = view["pivot"]
    horizontal = max(0, abs(ore["x"] - px) - abs(ore.get("patrol_span", 0)))
    return max(0, hypot(horizontal, ore["y"] - py) - ore["radius"] - miner.HOOK_RADIUS)


def _release_home(view: dict, objects: list[dict], hook: dict, action_at: int, difficulty: str) -> int | None:
    if action_at >= hook["ends_ms"] or not any(ore["value"] > 15 for ore in objects):
        return None
    end_if_empty = action_at + miner.travel_ms(miner.hook_length_at(hook, action_at), miner.EMPTY_SPEED)
    savings = hook["ends_ms"] - end_if_empty
    if end_if_empty + 1100 >= view["phase_end_ms"]:
        return None
    threshold = 850
    if difficulty == "hard":
        other_rock_savings = max((
            1000 * _closest_length(view, ore) * (1 / ore["return_speed"] - 1 / miner.EMPTY_SPEED)
            for ore in objects if ore["kind"] == "rock"
        ), default=0)
        threshold = max(1050, 0.68 * other_rock_savings)
    return end_if_empty if savings >= threshold else None


def _efficiency(shot: Shot, start: int) -> float:
    return shot.ore["value"] / (shot.home_ms - start)


def _hard_score(view: dict, shot: Shot) -> float:
    now = view["elapsed_ms"]
    objects = [ore for ore in view["objects"] if ore["id"] != shot.ore["id"]]
    points, home = shot.ore["value"], shot.home_ms
    if shot.ore["kind"] == "rock" and view["releases_left"]:
        contact = shot.cast_ms + miner.travel_ms(shot.length, miner.EXTEND_SPEED)
        loaded = {"started_ms": contact, "ends_ms": home, "from_length": shot.length, "to_length": 0}
        empty_home = _release_home(view, objects, loaded, contact + 125, "hard")
        if empty_home is not None:
            points, home = 0, empty_home

    hook = {"started_ms": home, "angle": shot.angle, "direction": shot.direction}
    start = home + 240
    stop = min(view["phase_end_ms"] - 1, start + view["sweep_period_ms"] - 1)
    followups = _shooting_windows(view, hook, objects, start, stop, TIMING_ERROR_MS["hard"]) if objects else []
    followups.sort(key=lambda other: _efficiency(other, home), reverse=True)
    return max(((points + other.ore["value"]) / (other.home_ms - now) for other in followups[:4]),
               default=points / (home - now))


def _hard_shot(view: dict, shots: list[Shot]) -> Shot:
    now = view["elapsed_ms"]
    efficient = sorted(shots, key=lambda shot: _efficiency(shot, now), reverse=True)

    def blocking_value(shot: Shot) -> tuple[int, int]:
        remaining = [ore for ore in view["objects"] if ore["id"] != shot.ore["id"]]
        _, behind = miner.first_contact(remaining, shot.angle, shot.cast_ms, view["pivot"])
        return behind["value"] if behind is not None else 0, -shot.home_ms

    # Include stone-clearing options even when their first shot has a low yield.
    rocks = sorted((shot for shot in efficient if shot.ore["kind"] == "rock"), key=blocking_value, reverse=True)[:2]
    candidates = rocks + [shot for shot in efficient if shot not in rocks][:8 - len(rocks)]
    return max(candidates, key=lambda shot: (_hard_score(view, shot), -shot.cast_ms))


def plan_action(view: dict, difficulty: str, rng: Random) -> tuple[str, int] | None:
    difficulty = normalize_difficulty(difficulty)
    now, hook = view["elapsed_ms"], view["hook"]
    if view["can_release"] and difficulty != "easy" and hook["cargo"]["kind"] == "rock":
        read_at = max(now, hook["started_ms"] + rng.randint(*RELEASE_REACTION_MS[difficulty]))
        if _release_home(view, view["objects"], hook, read_at, difficulty) is not None:
            return "release", read_at
    if not view["can_cast"]:
        return None

    read_at = max(now, hook["started_ms"] + rng.randint(*REACTION_MS[difficulty]))
    stop = min(view["phase_end_ms"] - 1, read_at + view["sweep_period_ms"] - 1)
    if stop < read_at:
        return None
    guard = TIMING_ERROR_MS[difficulty]
    objects = view["objects"]
    horizon = min(stop, read_at + view["sweep_period_ms"] // 2 - 1) if difficulty == "easy" else stop
    shots = _shooting_windows(view, hook, objects, read_at, horizon, guard)
    if not shots and horizon < stop:
        shots = _shooting_windows(view, hook, objects, horizon + 1, stop, guard)
    if not shots:
        # A narrow opening may lie between samples, especially near the deadline.
        for ore in objects:
            if ore["value"] == 0 and len(objects) > 1:
                continue
            closest = _closest_length(view, ore)
            if read_at + miner.travel_ms(closest, miner.EXTEND_SPEED) + miner.travel_ms(closest, ore["return_speed"]) <= view["phase_end_ms"]:
                shots = _shooting_windows(view, hook, objects, read_at, stop, guard, step=1)
                break
    if not shots:
        return None

    if difficulty == "easy":
        chosen = max(shots, key=lambda shot: (
            shot.ore["kind"].endswith("_gold"),
            shot.ore["kind"] != "rock",
            min(shot.window_ms, 500) / (200 + shot.length + (shot.cast_ms - read_at) / 4),
        ))
    elif difficulty == "normal":
        chosen = max(shots, key=lambda shot: _efficiency(shot, now))
    else:
        chosen = _hard_shot(view, shots)

    when = chosen.cast_ms + rng.randint(-guard, guard)
    return "cast", min(stop, max(read_at, when))
