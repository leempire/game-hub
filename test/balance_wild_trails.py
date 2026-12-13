"""仅用角色方向与公开动作跑完各条路线，计时单位秒。"""

import math
from balance_wild_cycle import ENGINES, approach
from app.game import wild_trails


def route(key, idx, delay=0):
    game, region = ENGINES[key]
    w = region()
    s = game.start(w)
    plan = w.data["cycle"]["trails"]["races"][idx]
    places = w.data["places"]
    rate = w.rules["rate"]
    if delay:
        game.advance(w, s, [[delay, 0, 0, 0]])
    game.travel(w, s, 0)
    wild_trails.begin(s, idx)
    run = s["trail"]["run"]
    target = None
    last = None
    jam = 0

    def distance(a):
        return math.hypot(a["x"] - s["x"], a["z"] - s["z"], a.get("y", 0) - s["y"])

    for _ in range(240 * rate):
        if not s["trail"]["run"]:
            return s["trail"]["last"]["ticks"] / rate
        leg = plan["legs"][run["leg"]]
        d = places[leg["site"]]
        if sum(s["kills"]) - run["base"] < leg["need"]:
            if target is None or target["down"]:
                target = min((a for a in s["beasts"] if not a["down"]), key=distance)
            approach(key, game, w, s, target)
            continue
        dx, dz = d["x"] - s["x"], d["z"] - s["z"]
        n = math.hypot(dx, dz)
        power = 100
        flags = 2
        if key in ("eagle", "falcon"):
            dy = w.ground(d["x"], d["z"]) + 8 - s["y"]
            flags = 2 if dy > 2 else 1 if dy < -max(4, n * 0.33) else 0
            power = min(100, max(56, n * 2))
        if s["tick"] % 18 == 0:
            jam = 14 if last and math.hypot(last[0] - s["x"], last[1] - s["z"]) < 1.2 else 0
            last = (s["x"], s["z"])
        if jam:
            dx, dz = dz, -dx
            jam -= 1
        strength = power / max(0.01, n)
        game.advance(w, s, [(1, round(dx * strength), round(dz * strength), flags)])
    raise AssertionError(
        (key, idx, delay, run, round(s["x"]), round(s["z"]), round(s["y"]), sum(s["kills"]), d["name"])
    )


if __name__ == "__main__":
    import sys

    for animal in ENGINES:
        if len(sys.argv) > 1 and (animal or "wolf") not in sys.argv[1:]:
            continue
        for idx in range(3):
            times = [route(animal, idx, n) for n in (0, 75, 180)]
            print(animal or "wolf", idx, times, flush=True)
