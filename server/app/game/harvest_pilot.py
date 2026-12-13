"""风穗原野的个人导航仪与按成熟度逐行作业。"""

import math

from .harvest_world import CELL

PILOT = dict(
    unlock="修好首座磨坊或交付首单",
    stages=[
        dict(name="平行作业", speed=65, price=0, note="沿选定麦田逐行往返"),
        dict(name="精密转向", speed=84, price=520, note="作业速度提高至 84%"),
        dict(name="订单调度", speed=90, price=13500, note="可根据新订单自动换田"),
        dict(name="风向仪", speed=95, price=195000, note="田中自动发动顺风"),
    ],
    follow=2,
    gust=3,
)


def unlocked(gs):
    return "order" in gs and bool(gs["mills"] or gs["order"]["batch"] or gs.get("years", {}).get("index"))


def check(gs, p):
    if "navigator" not in p or not unlocked(gs):
        raise ValueError(PILOT["unlock"] + "后解锁导航仪")


def upgrade(gs, p, level):
    check(gs, p)
    if type(level) is not int or p["navigator"] != level:
        raise ValueError("导航仪档位已更新")
    if level + 1 >= len(PILOT["stages"]):
        raise ValueError("导航仪已升到最高档")
    cost = PILOT["stages"][level + 1]["price"]
    if p["coins"] < cost:
        raise ValueError("谷币不足")
    p["coins"] -= cost
    p["navigator"] += 1


def _dispatch(gs, p, world):
    """只在接单或完成一行时评估地块，跳过被同伴覆盖的成熟区。"""
    order = gs["order"]
    lowest = math.inf
    best = None
    for index, f in enumerate(world.data["fields"]):
        left, top, right, bottom = world.areas[index]
        vacancy = 0
        for q in gs["players"].values():
            if q is p or not q["online"] or q["departed"]:
                continue
            if q.get("pilot"):
                vacancy += int(q["pilot"]["field"] == index)
            elif left <= q["x"] <= right and top <= q["z"] <= bottom:
                vacancy += 1
        # 分布式采样只用于选田，实际收成仍逐格检查。
        step = max(1, f["cols"] * f["rows"] // 49)
        growing = sum(gs["cuts"].get(f["start"] + k * step, 0) > gs["frame"] for k in range(49))
        distance = math.hypot(max(0, left - p["x"], p["x"] - right), max(0, top - p["z"], p["z"] - bottom))
        # 急单田地已有队友时，派空闲车辆先收附近的成熟田。离得越远、地里剩得越少，改道的开销越大。
        priority = f["crop"] == order["crop"]
        if not priority and vacancy:
            continue
        base = gs["yields"][f["crop"]]
        cost = distance + vacancy * 239 + growing * 6 + (0 if priority else 495 - 34 * base)
        # 大割幅可能在下一单之前已扫完当前田。优先切到还有成熟行的同种作物。
        cost += max(0, growing - 24) * 12
        if cost < lowest:
            best = index
            lowest = cost
    return best


def _route(gs, world, p, index, follow):
    path = world.roads.route(world, p["x"], p["z"], index)
    if path is None:
        return None
    return dict(field=index, follow=follow, path=path, lane=None, batch=gs["order"]["batch"], stalled=0)


def set_course(gs, p, world, index, follow):
    check(gs, p)
    if follow:
        if p["navigator"] < PILOT["follow"]:
            raise ValueError("请先解锁订单调度")
        index = _dispatch(gs, p, world)
    if type(index) is not int or not 0 <= index < len(world.areas):
        raise ValueError("未找到这块田地")
    route = _route(gs, world, p, index, follow)
    if route is None:
        raise ValueError("附近障碍太密，驶回空地再开始")
    p.update(pilot=route, dx=0, dz=0, speed=0, expires=0)


def _rows(gs, p, route, width, world):
    index = route["field"]
    f = world.data["fields"][index]
    a, b, c, d = world.areas[index]
    vertical = d - b >= c - a
    if not vertical:
        a, b, c, d = b, a, d, c
    x, z = (p["x"], p["z"]) if vertical else (p["z"], p["x"])
    # 选取靠近当前车的一端，从该地头起步。按整行格心布置割幅，减少遗漏。
    first, last = (b + 0.5 * CELL, d - 0.5 * CELL) if z < (b + d) * 0.5 else (d - 0.5 * CELL, b + 0.5 * CELL)
    count = f["cols"] if vertical else f["rows"]
    length = f["rows"] if vertical else f["cols"]
    stride = max(1, math.floor(width / CELL))
    occupied = [
        q["pilot"]["lane"]
        for q in gs["players"].values()
        if q is not p and q.get("pilot") and q["pilot"]["field"] == index and q["pilot"]["lane"] is not None
    ]
    best = -math.inf
    lane = x
    for lo in range(0, count, stride):
        hi = min(lo + stride, count)
        across = a + (lo + hi) * CELL * 0.5
        col = (lo + hi - 1) // 2
        cuts = gs["cuts"]
        start = f["start"] + (col if vertical else col * f["cols"])
        step = f["cols"] if vertical else 1
        ready = sum(cuts.get(start + k * step, 0) <= gs["frame"] for k in range(1, length, 3))
        score = ready * 4 - abs(across - x) * 0.4
        if route["lane"] is not None and abs(across - route["lane"]) < width * 0.46:
            score -= 80
        if any(abs(t - across) < width * 0.81 for t in occupied):
            score -= 71
        if score > best:
            best = score
            lane = across
    route["lane"] = lane
    route["path"] = [(lane, first), (lane, last)] if vertical else [(first, lane), (last, lane)]


def steer(gs, world, p, width):
    """返回本步的方向和最大速度。顺序经过每个转折点，不跳过地形碰撞。"""
    route = p["pilot"]
    path = route["path"]
    while path and math.hypot(p["x"] - path[0][0], p["z"] - path[0][1]) < 0.13:
        path.pop(0)
    if not path and route["follow"]:
        # 仅到地头才改道。当田里剩下的作物不多时，允许在同一张订单内接力。
        field = route["field"]
        f = world.data["fields"][field]
        changed = route["batch"] != gs["order"]["batch"]
        if changed or (
            route["lane"] is not None
            and sum(
                gs["cuts"].get(f["start"] + (i * f["cols"] * f["rows"]) // 13, 0) > gs["frame"]
                for i in range(13)
            )
            >= 8
        ):
            dest = _dispatch(gs, p, world)
            if dest == field:
                route["batch"] = gs["order"]["batch"]
            else:
                next_route = _route(gs, world, p, dest, True)
                if next_route:
                    p["pilot"] = route = next_route
                    path = route["path"]
    # 换单时可能恰好停在新路径的首个格心，需再次消去重合的路点。
    while path and math.hypot(p["x"] - path[0][0], p["z"] - path[0][1]) < 0.13:
        path.pop(0)
    if not path:
        _rows(gs, p, route, width, world)
        path = route["path"]
        if math.hypot(p["x"] - path[0][0], p["z"] - path[0][1]) < 0.13:
            path.pop(0)
    target = path[0]
    return target[0] - p["x"], target[1] - p["z"], PILOT["stages"][p["navigator"]]["speed"] / 100
