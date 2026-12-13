"""从每个猎物的外围接近。测量霜耳与独自疾跑的耗时、体力和扑击次数。"""

from copy import deepcopy
from pathlib import Path
import math
import statistics
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "server"))
from app.game import wild
from app.routers.wild import region


def course(w, i, dist):
    _, x, z = w.data["spawns"][i]
    for n in range(16):
        angle = n * math.pi / 8
        u, v = x + math.sin(angle) * dist, z + math.cos(angle) * dist
        if abs(u) > w.limit or abs(v) > w.limit:
            continue
        if w.terrain(u, v) < 0.1 or w.blocked(u, w.ground(u, v) + 0.11, v, w.rules["radius"]):
            continue
        state = wild.start(w)
        state.update(x=u, y=w.ground(u, v), z=v, yaw=math.atan2(x - u, v - z), stock=2)
        return state
    raise AssertionError((i, dist))


def pursue(w, state, i, with_pack):
    s = deepcopy(state)
    t = s["beasts"][i]
    burn = 0
    for step in range(300):
        dx, dz = t["x"] - s["x"], t["z"] - s["z"]
        d = max(0.1, math.hypot(dx, dz))
        leap = bool(d < (7.3 if t["daze"] > s["tick"] else 5.6))
        ax, az = round(100 * dx / d), round(100 * dz / d)
        energy = s["energy"]
        wild.advance(w, s, [[1, ax, az, 2 | (8 if with_pack and not step else 0) | (4 if leap else 0)]])
        burn += max(energy - s["energy"], 0)
        if t["down"]:
            break
    return dict(
        success=int(t["down"] > 0),
        assist=s["pack"]["helped"],
        cost=burn,
        time=s["tick"] / w.rules["rate"],
        leaps=s["leaps"],
    )


if __name__ == "__main__":
    w = region()
    for dist in (15, 27, 35):
        courses = [course(w, i, dist) for i in range(len(w.data["spawns"]))]
        for duo in (False, True):
            rows = [pursue(w, s, i, duo) for i, s in enumerate(courses)]
            good = [r for r in rows if r["success"]]
            print(
                "distance",
                dist,
                "duo",
                duo,
                len(rows),
                "captured",
                len(good),
                "assisted",
                sum(r["assist"] for r in good),
                {key: round(statistics.median(r[key] for r in good), 2) for key in ("time", "cost", "leaps")},
            )
