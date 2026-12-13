"""Run from root with PYTHONPATH=server python test/balance_starfall.py."""
import argparse
from concurrent.futures import ProcessPoolExecutor
from collections import Counter
from functools import partial
from random import Random
from statistics import median

from app.game import starfall


def simulate(seed, mode="classic"):
    rng = Random(seed // 2)
    teams = [rng.sample(range(len(starfall.HEROES)), 5) for _ in range(2)]
    if seed < 2:
        teams = [list(range(5)), list(range(5))]
    if seed % 2:
        teams.reverse()
    idle = (seed % 2) * 5 if seed < 2 else -1
    state = starfall.create([dict(id=i, team=i//5, hero=teams[i//5][i%5], nickname=str(i),
                                  connected=True, is_bot=i != idle) for i in range(10)], mode, initiative=seed % 2)
    tower = boss = None
    while not state["finished"]:
        starfall.advance(state, {0})
        if not tower and any(u["kind"] == "tower" and not u["hp"] for u in state["units"]):
            tower = state["frame"]//10
        if not boss and max(state["bonus"]):
            boss = state["frame"]//10
        assert state["frame"] <= starfall.LIMIT
    heroes = [(p["hero"], p["team"] == state["winner"], p["kills"], p["deaths"], p["assists"])
              for p in state["players"].values()]
    return dict(heroes=heroes, scores=state["scores"], seed=seed, result=state["reason"], winner=state["winner"], kills=state["kills"],
                seconds=state["frame"]//10, first_tower=tower, first_boss=boss)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pairs", type=int, default=6)
    parser.add_argument("--mode", choices=["classic", "conduit"], default="classic")
    parser.add_argument("--workers", type=int, default=4)
    args = parser.parse_args()
    with ProcessPoolExecutor(max_workers=args.workers) as pool:
        rows = list(pool.map(partial(simulate, mode=args.mode), range(2*args.pairs)))
    for row in rows:
        print({k: v for k, v in row.items() if k != "heroes"})
    print("mode", args.mode, Counter(row["result"] for row in rows), "boss", sum(bool(row["first_boss"]) for row in rows))
    for hero, info in enumerate(starfall.HEROES):
        picks = [p for row in rows for p in row["heroes"] if p[0] == hero]
        if picks:
            print(info["name"], len(picks), "win fraction, K, D, A",
                  [round(sum(p[i] for p in picks)/len(picks), 2) for i in range(1, 5)])
    print("median seconds", median(row["seconds"] for row in rows),
          "blue wins", sum(row["winner"] == 0 for row in rows),
          "core finishes", sum(row["result"] == "core" for row in rows))
