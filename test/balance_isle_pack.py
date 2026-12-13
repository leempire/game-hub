"""Reproduce the server-only fleet balance run with seeded random sources.

python test/balance_isle_pack.py --games 250 --mirrors 10000
"""
import argparse
from collections import Counter
from pathlib import Path
import random
from statistics import mean
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "server"))

from app.game import isle_pack, isle_pack_ai
from app.game.isle_pack_battle import resolve
from app.game.isle_pack_catalog import FLAGS, PETS


def mirrored(count):
    rng = random.Random(677)

    def pet():
        return dict(key=rng.choice(list(PETS)), atk=rng.randrange(5), hp=rng.randrange(5),
                    stars=rng.randint(1, 3), charm=rng.choice([None, None, "seed", "shell", "feather"]))

    def team():
        crew = [pet() if rng.random() > .33 else None for _ in range(5)]
        if not any(crew):
            crew[2] = pet()
        return crew

    for i in range(count):
        a, b = team(), team()
        flag = rng.choice(list(FLAGS))
        anchors = [rng.randrange(5), rng.randrange(5)]
        report = resolve([a, b], flag, anchors, i+1)
        swapped = resolve([b, a], flag, anchors[::-1], i+1, recording=False)
        assert report["winner"] == {"black": "white", "white": "black", "draw": "draw"}[swapped["winner"]]
        assert report["remaining"] == swapped["remaining"][::-1] and min(report["remaining"]) == 0
        assert report["damage"] == swapped["damage"][5:]+swapped["damage"][:5]
        assert report["feats"] == swapped["feats"][::-1]
    print(f"{count} mirrored battles passed.", flush=True)


def series(levels, games):
    outcomes, moves, picks = Counter(), Counter(), Counter()
    lengths, events = [], []
    for seed in range(games):
        rng = random.Random(seed)
        state = isle_pack.create([0, 1], "balance", rng)
        while not state["winner"]:
            for uid, level in enumerate(levels):
                for _ in range(48):
                    view = isle_pack.view(state, uid, book=False)
                    decision = isle_pack_ai.choose(view, level, rng)
                    assert decision in view["legal"]
                    moves[decision["op"]] += 1
                    action = dict(decision, match_id=view["match_id"], revision=view["revision"])
                    if isle_pack.apply(state, uid, action, rng) != "private":
                        break
                else:
                    raise AssertionError(f"no lock-in at seed {seed}, seat {uid}")
            report = state["last"]
            events.append(len(report["steps"]))
            picks.update(p["key"] for p in report["lineup"] if p)
        outcomes[state["winner"]] += 1
        lengths.append(state["number"])
    print(" vs ".join(levels), dict(outcomes), "mean rounds", round(mean(lengths), 2),
          "steps per battle", round(mean(events), 2), flush=True)
    if levels == ("hard", "hard"):
        print("Actions", moves.most_common())
        print("Partner appearances", picks.most_common())
        print("Unseen", sorted(set(PETS)-set(picks)))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--games", type=int, default=250)
    parser.add_argument("--mirrors", type=int, default=10000)
    options = parser.parse_args()
    mirrored(options.mirrors)
    for duo in [("normal", "easy"), ("hard", "normal"), ("hard", "easy"), ("hard", "hard")]:
        series(duo, options.games)
