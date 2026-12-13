"""只使用公开线索、道路和驾驶操作找齐六件，再比较相同驾驶下三类分配。"""

import math
from statistics import median
from balance_harvest import g, region_world


def collect(region, n, seed, branch):
    world = region_world(region)
    gs = g.create([dict(id=k + 1, nickname=str(k)) for k in range(n)], seed, "long", region=region)
    # 多车分头出发，单人走环线。只看公开状态，田内锁定后可改变目标。
    choices = [0, 1, 3, 5, 4, 2]
    queue = [choices[i::n] for i in range(n)]
    routes = [[] for _ in queue]
    marks = []
    for frame in range(g.HZ * 225):
        r = g.relics.report(gs)["relics"]
        if r["count"] > len(marks):
            marks.extend([frame / g.HZ] * (r["count"] - len(marks)))
        if r["count"] == 6 or gs["finished"]:
            break
        if frame % 2 == 0:
            for i, p in enumerate(gs["players"].values()):
                uid = p["id"]
                q = queue[i]
                while q and "by" in r["pieces"][q[0]]:
                    q.pop(0)
                    routes[i] = []
                if r["count"] > sum(p["mods"]) and branch is not None:
                    which = (branch + sum(p["mods"]) // 3) % 3
                    g.modify(gs, uid, which, p["mods"][which])
                if not q:
                    g.drive(gs, uid, 0, 0, frame)
                    continue
                if p["ready"] <= frame:
                    g.activate(gs, uid)
                item = r["pieces"][q[0]]
                x, z = p["x"], p["z"]
                if not routes[i]:
                    j = item["field"]
                    a, b, c, d = world.areas[j]
                    routes[i] = world.roads.route(world, x, z, j) + [((a + c) / 2, (b + d) / 2)]
                path = routes[i]
                while len(path) > 1 and math.dist((x, z), path[0]) < 1.25:
                    path.pop(0)
                tx, tz = path[0]
                if len(path) == 1 and "x" in item:
                    tx, tz = item["x"], item["z"]
                dx, dz = tx - x, tz - z
                length = max(0.01, math.hypot(dx, dz))
                g.drive(gs, uid, round(100 * dx / length), round(100 * dz / length), frame)
                # 固定速度与行驶路线，仅购买同一档助手，比较顺风、常驻与自动化。
                if not p["levels"][3] and p["coins"] >= g.price(p, 3):
                    g.buy(gs, uid, 3, 0)
        g.advance(gs, gs["players"].keys(), world)
    assert len(marks) == 6, (region, n, seed, branch, marks)
    return marks, gs["stock"]


if __name__ == "__main__":
    for region in ("prairie", "terrace"):
        for n in [1, 2, 3, 6]:
            values = []
            for seed in (123, 518, 1662):
                times, base = collect(region, n, seed, None)
                scores = [collect(region, n, seed, i) for i in range(3)]
                assert all(t == times for t, _ in scores)
                values.append([times[0], times[-1], *((cash / base - 1) * 100 for _, cash in scores)])
            print(
                region,
                n,
                "first(s),all(s),field/wind/helper(%)",
                [round(median(v), 2) for v in zip(*values)],
                flush=True,
            )
