"""全新存档从初始位置出发，三种开始时刻选择三种天气任务。"""

import math
from balance_wild_cycle import ENGINES, approach
from app.game import wild_weather as weather


def play(key, i, delay):
    engine, region = ENGINES[key]
    w = region()
    s = engine.start(w)
    if delay:
        engine.advance(w, s, [[delay, 0, 0, 0]])
    weather.begin(s, i)
    q = s["weather"]
    k = -1
    stationary = 0
    while q["run"]:
        run = q["run"]
        if not i:
            # 迎面碰到障碍物时左右轮流绕行。
            t = s["tick"] - run["since"]
            yaw = run["course"] + math.sin(t * 0.027) * 0.82
            engine.advance(w, s, [[1, round(100 * math.sin(yaw)), round(-100 * math.cos(yaw)), 2]])
            continue

        def viable(index):
            return not s["beasts"][index]["down"] and (
                i == 1 or not run["kinds"] & (1 << w.data["spawns"][index][0])
            )

        if k == -1 or not viable(k) or (s["tick"] - run["since"]) % 140 == 0:

            def dist(index):
                a = s["beasts"][index]
                return math.hypot(a["x"] - s["x"], a["z"] - s["z"], a.get("y", s["y"]) - s["y"])

            k = min(filter(viable, range(len(s["beasts"]))), key=dist)
        x, z = s["x"], s["z"]
        approach(key, engine, w, s, s["beasts"][k])
        if i == 2 and key in (None, "leopard") and q["run"]:
            stationary = stationary + 1 if math.hypot(s["x"] - x, s["z"] - z) < 0.045 else 0
            if stationary >= 7:
                a = s["beasts"][k]
                theta = math.atan2(a["x"] - s["x"], s["z"] - a["z"]) + 1.4
                engine.advance(w, s, [[10, round(100 * math.sin(theta)), round(-100 * math.cos(theta)), 2]])
                stationary = 0
    return (
        q["last"]["win"],
        round(q["last"]["ticks"] / w.rules["rate"], 2),
        round(run["progress"], 1),
        q["last"]["fast"],
    )


if __name__ == "__main__":
    failed = []
    for key in ENGINES:
        for i in range(3):
            rows = [play(key, i, t) for t in (0, 75, 180)]
            print(key or "wolf", i, rows, flush=True)
            if not all(v[0] for v in rows) or not any(v[3] for v in rows):
                failed.append((key, i))
    assert not failed, failed
