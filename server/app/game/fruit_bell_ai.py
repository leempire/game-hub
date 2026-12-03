"""Plan one reaction from the fruit bell view shown to the bot's seat."""

from collections import Counter

from app.game.ai_difficulty import normalize_difficulty


REACTION_CHANCES = {
    "easy": (0.65, 0.14, 0.02),
    "normal": (0.83, 0.08, 0.01),
    "hard": (0.94, 0.04, 0.005),
}
REACTION_DELAYS = {
    "classic": {
        "easy": (850, 1100, 1500),
        "normal": (600, 800, 1050),
        "hard": (400, 580, 780),
    },
    "simple": {
        "easy": (900, 1250, 1600),
        "normal": (650, 950, 1350),
        "hard": (450, 700, 1050),
    },
}


def plan_ring(view: dict, difficulty: str, rng) -> int | None:
    if not view["can_ring"]:
        return None

    mode = view["mode"]
    cards = view["slots"] if mode == "simple" else [seat["top"] for seat in view["seats"]]
    counts = Counter()
    for card in cards:
        if card is not None:
            counts[card["fruit"]] += card["count"]
    if mode == "simple":
        order = view["order"]
        distance = abs(counts[order["fruit"]] - order["target"])
    else:
        distance = min((abs(count - 5) for count in counts.values()), default=2)

    difficulty = normalize_difficulty(difficulty)
    if rng.random() >= REACTION_CHANCES[difficulty][min(distance, 2)]:
        return None
    low, peak, high = REACTION_DELAYS[mode][difficulty]
    delay = rng.triangular(low, high, peak)
    return round(delay * (1.5 if view["pace"] == "relaxed" else 1))
