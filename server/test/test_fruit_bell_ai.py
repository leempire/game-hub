import random

import pytest

from app.game.fruit_bell_ai import plan_ring


class FixedRoll(random.Random):
    def __init__(self, roll):
        super().__init__(1)
        self.roll = roll

    def random(self):
        return self.roll


def _card(fruit, count):
    return {"fruit": fruit, "count": count}


def _simple_view(count, pace="standard"):
    second_pear = _card("pear", count - 3) if count > 3 else _card("peach", 1)
    return {
        "mode": "simple", "pace": pace, "can_ring": True,
        "order": {"index": 1, "fruit": "pear", "target": 3},
        "slots": [_card("pear", min(count, 3)), second_pear, _card("lemon", 1), _card("lemon", 2)],
    }


def _classic_view(count, pace="standard"):
    return {
        "mode": "classic", "pace": pace, "can_ring": True,
        "seats": [
            {"top": _card("lemon", count - 2), "dark_count": 5, "open_count": 7},
            {"top": _card("lemon", 2), "dark_count": 0, "open_count": 1},
            {"top": None, "dark_count": 4, "open_count": 0},
            {"top": _card("pear", 3), "dark_count": 6, "open_count": 1},
        ],
    }


@pytest.mark.parametrize("difficulty,hit,near,other", [
    ("easy", 0.65, 0.14, 0.02),
    ("normal", 0.83, 0.08, 0.01),
    ("hard", 0.94, 0.04, 0.005),
])
@pytest.mark.parametrize("make_view,target", [(_simple_view, 3), (_classic_view, 5)])
def test_bot_uses_only_visible_counts_and_tier_probability(difficulty, hit, near, other, make_view, target):
    cases = ((target, hit), (target - 1, near), (target + 1, near), (target - 2, other), (target + 2, other))
    for count, probability in cases:
        view = make_view(count)
        assert plan_ring(view, difficulty, FixedRoll(probability - 0.0001)) is not None
        assert plan_ring(view, difficulty, FixedRoll(probability)) is None


@pytest.mark.parametrize("difficulty,classic_ms,simple_ms", [
    ("easy", 850, 900), ("normal", 600, 650), ("hard", 400, 450),
])
def test_bot_delays_use_mode_tier_and_pace(difficulty, classic_ms, simple_ms):
    for pace, factor in (("standard", 1), ("relaxed", 1.5)):
        assert plan_ring(_classic_view(5, pace), difficulty, FixedRoll(0)) == classic_ms * factor
        assert plan_ring(_simple_view(3, pace), difficulty, FixedRoll(0)) == simple_ms * factor


def test_bot_never_plans_a_bell_for_a_seat_that_cannot_ring():
    view = _classic_view(5)
    view["can_ring"] = False
    assert plan_ring(view, "hard", FixedRoll(0)) is None


def test_classic_exact_five_takes_precedence_over_another_fruit_near_miss():
    view = _classic_view(5)
    view["seats"][-1]["top"]["count"] = 4
    assert plan_ring(view, "normal", FixedRoll(0.5)) is not None
