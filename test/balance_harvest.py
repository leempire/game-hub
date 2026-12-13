"""复现风穗原野的成长与吞吐。所有行驶、购买和收获均通过纯引擎，不修改玩家余额。"""

import argparse
import json
import math
from pathlib import Path
from statistics import median
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "server"))
from app.game import harvest as g
from app.game.harvest_world import Prairie, FIELD_BOUNDS


def plan(index):
    a, b, c, d = FIELD_BOUNDS[index]
    points = []
    for z in range(int(b) + 5, int(d) - 2, 14):
        ends = [a + 5, c - 5]
        if len(points) % 4 == 2:
            ends.reverse()
        points.extend((x, z) for x in ends)
    return points + points[::-1]


def simulate(world, n, mode="standard", style="balanced", seed=123):
    gs = g.create([dict(id=k + 1, nickname=f"车手{k + 1}") for k in range(n)], seed, mode)
    online = set(gs["players"])
    paths = {
        uid: [(p["x"], 40.0)] + plan([0, 1, 5, 13, 4, 12][i]) + plan([13, 11, 6, 8, 5, 9][i])
        for i, (uid, p) in enumerate(gs["players"].items())
    }
    current = dict.fromkeys(online, 0)
    stalls = dict.fromkeys(online, 0)
    peaks, first, durations = [], [], []
    last = 0
    first_paper = -1
    first_order = -1
    priorities = {
        "wind": [0, 0, 0, 0, 1, 2, 2, 1],
        "seed": [1, 1, 1, 1, 0, 0, 0, 0],
        "mill": [2, 2, 2, 2, 0, 1, 0, 0],
        "balanced": [0, 1, 2, 0, 1, 0, 0, 1],
        "active": [0, 1, 0, 0, 0, 1, 1, 1],
        "calm": [1, 2, 1, 1, 1, 2, 2, 2],
    }
    for frame in range(g.HZ * 60 * 24):
        if frame % 4 == 0:
            for uid, p in gs["players"].items():
                path = paths[uid]
                i = current[uid]
                x, z = path[i % len(path)]
                if math.hypot(p["x"] - x, p["z"] - z) < 5:
                    i += 1
                    current[uid] = i
                    x, z = path[i % len(path)]
                dx, dz = x - p["x"], z - p["z"]
                length = max(0.01, math.hypot(dx, dz))
                if p["speed"] < 0.6:
                    stalls[uid] += 1
                elif stalls[uid] <= 2 or stalls[uid] >= 7:
                    stalls[uid] = 0
                else:
                    stalls[uid] += 1
                if stalls[uid] > 2:
                    dx, dz = dz, -dx
                if stalls[uid] > 11:
                    current[uid] += 1
                    stalls[uid] = 0
                g.drive(gs, uid, int(100 * dx / length), int(100 * dz / length), frame)
                if style != "calm" and p["ready"] <= frame:
                    g.activate(gs, uid)
                if frame % g.HZ == 0:
                    if gs["order"]["batch"] and first_order < 0:
                        first_order = round(frame / g.HZ, 1)
                    if style in priorities:
                        used = sum(p["tech"])
                        if used < g._papers(gs):
                            if first_paper < 0:
                                first_paper = round(frame / g.HZ, 1)
                            tree = priorities[style][used]
                            if p["coins"] >= g.RESEARCH["costs"][p["tech"][tree]]:
                                g.research(gs, uid, tree, p["tech"][tree])
                    price, which = min(
                        (g.price(p, k) or math.inf, k)
                        for k in range(len(g.TRAITS))
                        if style != "active" or k != 3
                    )
                    if p["coins"] >= price:
                        if not any(p["levels"]):
                            first.append(frame / g.HZ)
                        g.buy(gs, uid, which, p["levels"][which])
        start = time.perf_counter_ns()
        g.advance(gs, online, world)
        durations.append((time.perf_counter_ns() - start) * 1e-6)
        if last != gs["mills"]:
            peaks.append(round(gs["frame"] / g.HZ, 1))
            last = gs["mills"]
        if gs["finished"]:
            break
    durations.sort()
    assert gs["stock"] == sum(p["stock"] for p in gs["players"].values())
    return dict(
        players=n,
        tech=gs["players"][1]["tech"],
        orders=gs["order"]["batch"],
        first_paper=first_paper,
        first_order=first_order,
        mode=mode,
        style=style,
        seed=seed,
        first_buy=median(first) if first else None,
        mills=peaks,
        finish=peaks[-1] if gs["finished"] else None,
        auto_pct=round(sum(p["assisted"] for p in gs["players"].values()) * 100 / max(1, gs["stock"]), 1),
        p95_ms=round(durations[int(0.95 * len(durations))], 3),
        tiles=len(gs["cuts"]),
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seeds", nargs="+", type=int, default=[123])
    args = parser.parse_args()
    w = Prairie((ROOT / "server/app/game/harvest_land.bin").read_bytes())
    for seed in args.seeds:
        for n in (1, 2, 4, 6):
            for mode in g.MODES:
                result = simulate(w, n, mode, seed=seed)
                print(json.dumps(result), flush=True)
        for style in ("active", "calm", "wind", "seed", "mill", "vanilla"):
            print(json.dumps(simulate(w, 1, style=style, seed=seed)), flush=True)


if __name__ == "__main__":
    main()
