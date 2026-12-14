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
from app.game.harvest_world import Prairie
from app.harvest_map import region_world


def plan(world, index):
    a, b, c, d = world.areas[index]
    points = []
    for z in range(int(b) + 5, int(d) - 2, 14):
        ends = [a + 5, c - 5]
        if len(points) % 4 == 2:
            ends.reverse()
        points.extend((x, z) for x in ends)
    return points + points[::-1]


def simulate(
    world,
    n,
    mode="standard",
    style="balanced",
    seed=123,
    navigation=None,
    legacy="mixed",
    job=-1,
    stars=0,
    kitchen=-1,
    draft=None,
):
    players = [dict(id=k + 1, nickname=f"车手{k + 1}") for k in range(n)]
    gs = g.create(
        players,
        seed,
        mode,
        region=world.data.get("region", "prairie"),
        medals={p["id"]: stars for p in players},
    )
    if job >= 0:
        for uid in gs["players"]:
            g.assign(gs, uid, (uid - 1) % 4 if job == 4 else job, 0)
    if kitchen >= 0:
        for uid in gs["players"]:
            g.cook(gs, uid, kitchen if kitchen < 4 else (uid - 1) % 4, 0)
    online = set(gs["players"])
    paths = {
        uid: [(p["x"], 40.0)] + plan(world, [0, 1, 5, 13, 4, 12][i]) + plan(world, [13, 11, 6, 8, 5, 9][i])
        for i, (uid, p) in enumerate(gs["players"].items())
    }
    gates = []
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
                if mode == "rush" and draft is not None and frame % g.HZ == 0:
                    d = p["draft"]
                    if g.rush.available(gs, d):
                        slot = draft if draft >= 0 else (2 if navigation else 0)
                        g.draft(gs, uid, slot, d["revision"])
                if mode == "years" and legacy != "unspent" and frame % g.HZ == 0:
                    track = {
                        "field": [0, 0, 0, 2, 2, 2, 1],
                        "helper": [1, 1, 1, 2, 2, 2, 0],
                        "trade": [2, 2, 2, 0, 1, 0, 1],
                        "mixed": [0, 1, 2, 1, 0, 2, 1],
                    }[legacy]
                    level = p["extra_seals"]
                    costs = g.years.CATALOG["costs"]
                    if level < len(costs) and p["coins"] >= costs[level]:
                        g.invest(gs, uid, None, level)
                    if g.years.available(gs, p) > 0:
                        choice = track[sum(p["seals"])]
                        g.invest(gs, uid, choice, p["seals"][choice])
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
                if navigation and g.pilot.unlocked(gs):
                    level = p["navigator"]
                    if navigation != "basic" and level + 1 < len(g.pilot.PILOT["stages"]):
                        cost = g.pilot.PILOT["stages"][level + 1]["price"]
                        if (
                            p["coins"] >= cost
                            and cost <= min(g.price(p, j) or math.inf for j in range(5)) * 2
                        ):
                            g.tune(gs, uid, level)
                    follow = navigation == "order" and p["navigator"] >= g.pilot.PILOT["follow"]
                    if not p["pilot"] or follow != p["pilot"]["follow"]:
                        field = (
                            [0, 1, 5, 13, 4, 12][p["seat"]]
                            if navigation != "north"
                            else [8, 9, 7, 10, 13, 4][p["seat"]]
                        )
                        g.navigate(gs, uid, world, field, follow=follow)
                else:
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
        if "flow" in gs:
            while len(gates) < gs["flow"]["opened"]:
                gates.append(round(gs["frame"] / g.HZ, 1))
        if last != gs["mills"]:
            peaks.append(round(gs["frame"] / g.HZ, 1))
            last = gs["mills"]
        if gs["finished"]:
            break
    durations.sort()
    assert gs["stock"] == sum(p["stock"] for p in gs["players"].values())
    return dict(
        players=n,
        **(
            dict(**g.rush.report(gs), draft=draft, stock=gs["stock"], status=gs["reason"])
            if mode == "rush"
            else {}
        ),
        kitchen=kitchen,
        bags=gs["millhouse"]["bags"],
        made=[p["kitchen"]["made"] for p in gs["players"].values()],
        **(dict(gates=gates) if "flow" in gs else {}),
        **(dict(train=gs["train"]) if "train" in gs else {}),
        job=job,
        stars=stars,
        gains=[d["career"]["gain"] for d in g.snapshot(gs)["players"]],
        strategy=navigation,
        navigation=gs["players"][1]["navigator"],
        coverage=round(
            sum(p["guided"] for p in gs["players"].values())
            * 100
            / max(1, sum(p["area"] for p in gs["players"].values())),
            1,
        ),
        tech=gs["players"][1]["tech"],
        orders=gs["order"]["batch"],
        first_paper=first_paper,
        first_order=first_order,
        mode=mode,
        **(
            dict(
                legacy=legacy,
                seals=gs["players"][1]["seals"],
                years=[round(t / g.HZ, 1) for t in gs["years"]["marks"]],
            )
            if mode == "years"
            else {}
        ),
        style=style,
        seed=seed,
        first_buy=median(first) if first else None,
        mills=peaks,
        finish=peaks[-1] if gs["finished"] and peaks else None,
        auto_pct=round(sum(p["assisted"] for p in gs["players"].values()) * 100 / max(1, gs["stock"]), 1),
        p95_ms=round(durations[int(0.95 * len(durations))], 3),
        tiles=len(gs["cuts"]),
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seeds", nargs="+", type=int, default=[123])
    parser.add_argument("--pilot", action="store_true", help="比较手动、定田和跟单等路线")
    parser.add_argument("--years", action="store_true", help="比较三年模式下的路线、人数与印记分配")
    parser.add_argument("--jobs", action="store_true", help="比较累计星级、作业岗位、混合车队和路线")
    parser.add_argument("--rail", action="store_true", help="赤岩高原全部季长、车队人数与运输量")
    parser.add_argument("--terrace", action="store_true", help="测试两地图、不同规模车队、开闸时机和完成时间")
    parser.add_argument("--kitchen", action="store_true", help="比较各加工配方、队伍与作物路线")
    parser.add_argument("--rush", action="store_true", help="丰收冲刺三地图的截止产量、分档和改装策略")
    args = parser.parse_args()
    if args.rush:
        for name in ("prairie", "terrace", "rail"):
            world = region_world(name)
            for seed in args.seeds:
                for n in (1, 2, 4, 6):
                    for move in (None, "order"):
                        for route in (None, -1, 1):
                            row = simulate(world, n, "rush", seed=seed, navigation=move, draft=route)
                            print(json.dumps(dict(region=name, **row)), flush=True)
        return
    if args.kitchen:
        for name in ("prairie", "terrace"):
            world = region_world(name)
            for seed in args.seeds:
                for n, move, mode in (
                    (1, None, "standard"),
                    (1, "order", "standard"),
                    (2, "order", "years"),
                    (4, "order", "standard"),
                    (6, "order", "long"),
                ):
                    for pick in range(-1, 4 + (n > 1)):
                        result = simulate(world, n, mode, seed=seed, navigation=move, kitchen=pick)
                        assert result["finish"]
                        print(json.dumps(dict(region=name, **result)), flush=True)
        return
    if args.terrace or args.rail:
        for name in ("rail",) if args.rail else ("prairie", "terrace"):
            world = region_world(name)
            for seed in args.seeds:
                for n in (1, 2, 4, 6):
                    for mode in ("short", "standard", "years", "long"):
                        for move in (None, "order"):
                            print(
                                json.dumps(
                                    dict(region=name, **simulate(world, n, mode, seed=seed, navigation=move))
                                ),
                                flush=True,
                            )
        return
    w = Prairie((ROOT / "server/app/game/harvest_land.bin").read_bytes())
    if args.jobs:
        for seed in args.seeds:
            for n in (1, 4):
                for mode in ("standard", "years"):
                    for route in (None, "order"):
                        for job in range(-1, 4 if n == 1 else 5):
                            print(
                                json.dumps(
                                    simulate(w, n, mode, seed=seed, navigation=route, job=job, stars=48)
                                ),
                                flush=True,
                            )
            for job in (-1, 0, 1):
                print(json.dumps(simulate(w, 1, "short", seed=seed, job=job)), flush=True)
        return
    if args.years:
        for seed in args.seeds:
            for n in (1, 2, 4, 6):
                for route in (None, "basic", "order"):
                    print(json.dumps(simulate(w, n, "years", seed=seed, navigation=route)), flush=True)
            for track in ("field", "helper", "trade", "unspent"):
                for route in (None, "order"):
                    print(
                        json.dumps(simulate(w, 1, "years", seed=seed, navigation=route, legacy=track)),
                        flush=True,
                    )
        return
    if args.pilot:
        for seed in args.seeds:
            for n in (1, 2, 4, 6):
                for route in (None, "basic", "local", "north", "order"):
                    print(json.dumps(simulate(w, n, seed=seed, navigation=route)), flush=True)
        return
    for seed in args.seeds:
        for n in (1, 2, 4, 6):
            for mode in ("short", "standard", "long"):
                result = simulate(w, n, mode, seed=seed)
                print(json.dumps(result), flush=True)
        for style in ("active", "calm", "wind", "seed", "mill", "vanilla"):
            print(json.dumps(simulate(w, 1, style=style, seed=seed)), flush=True)


if __name__ == "__main__":
    main()
