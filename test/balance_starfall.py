"""Run from root with PYTHONPATH=server python test/balance_starfall.py."""
import argparse
from concurrent.futures import ProcessPoolExecutor
from random import Random
from statistics import median

from app.game import starfall


def simulate(seed):
    rng = Random(seed // 2)
    teams = [rng.sample(range(5), 5) for _ in range(2)]
    if seed < 2:
        teams = [list(range(5)), list(range(5))]
    if seed % 2:
        teams.reverse()
    idle = (seed % 2) * 5 if seed < 2 else -1
    state = starfall.create([dict(id=i, team=i//5, hero=teams[i//5][i%5], nickname=str(i),
                                  connected=True, is_bot=i != idle) for i in range(10)])
    tower = boss = None
    while not state["finished"]:
        starfall.advance(state, {0})
        if not tower and any(u["kind"] == "tower" and not u["hp"] for u in state["units"]):
            tower = state["frame"]//10
        if not boss and max(state["bonus"]):
            boss = state["frame"]//10
        assert state["frame"] <= starfall.LIMIT
    return dict(seed=seed, result=state["reason"], winner=state["winner"], kills=state["kills"],
                seconds=state["frame"]//10, first_tower=tower, first_boss=boss)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pairs", type=int, default=6)
    args = parser.parse_args()
    with ProcessPoolExecutor(max_workers=4) as pool:
        rows = list(pool.map(simulate, range(2*args.pairs)))
    for row in rows:
        print(row)
    print("median seconds", median(row["seconds"] for row in rows),
          "blue wins", sum(row["winner"] == 0 for row in rows),
          "core finishes", sum(row["result"] == "core" for row in rows))
