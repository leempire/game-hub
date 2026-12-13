"""从已解锁的最近巢穴追踪四个时段的指定个体，测量耗时和误捕数。"""

import math
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "server"))
from app.routers.wild import ENGINES
from app.game import wild_cycle as cycle


def approach(animal, engine, w, s, a):
    dx, dz = a["x"] - s["x"], a["z"] - s["z"]
    length = math.hypot(dx, dz)
    if animal in ("eagle", "falcon"):
        y = s["y"] - (a["y"] if animal == "falcon" else w.ground(a["x"], a["z"]))
        delta = abs(math.remainder(math.atan2(dx, -dz) - s["yaw"], math.tau))
        flags = 4 if length < 56 and delta < 0.61 and 0 < y < 49 else 2 if y < 9 else 1 if y > 32 else 0
    elif animal == "leopard":
        flags = 4 if length < 14.2 else (1 if length < 21 else 2)
    elif animal in ("otter", "orca"):
        dy = a["y"] - s["y"]
        flags = 2 if dy > 1.36 else 1 if dy < -1.36 else 0
        if math.hypot(length, dy) < 13.7 and abs(dy) < 3.6:
            flags |= 4
    else:
        flags = 2 if length > 23 or a["flight"] > s["tick"] else 1
        if length < (7.3 if a["daze"] > s["tick"] else 5.85):
            flags |= 4
    k = 100 / max(0.1, length)
    engine.advance(w, s, [[1, round(k * dx), round(k * dz), flags]])


def run(animal, idx, delay):
    engine, region = ENGINES[animal]
    w = region()
    places = w.data["places"]
    mark = w.data["cycle"]["phases"][idx]
    s = engine.start(w)
    s["found"] = list(range(len(places)))
    a = s["beasts"][mark["target"]]
    if delay:
        engine.advance(w, s, [[delay, 0, 0, 0]])

    def dist(i):
        d = places[i]
        return math.hypot(d["x"] - a["x"], d["z"] - a["z"])

    home = min(s["found"], key=dist)
    meters = dist(home)
    engine.travel(w, s, home)
    cycle.rest(w, s, idx)
    for n in range(w.rules["rate"] * 60):
        approach(animal, engine, w, s, a)
        if idx in s["cycle"]["marks"]:
            return (n + 1) / w.rules["rate"], sum(s["kills"]) - 1
    print(
        "超时",
        animal,
        idx,
        mark["title"],
        delay,
        places[home]["name"],
        round(meters),
        round(math.hypot(s["x"] - a["x"], s["z"] - a["z"])),
    )
    return None


if __name__ == "__main__":
    for animal in ENGINES:
        for i in range(4):
            stats = [run(animal, i, n) for n in (0, 75, 180)]
            hits = [s for s in stats if s]
            print(
                animal or "wolf",
                i,
                len(hits),
                round(sum(h[0] for h in hits) / max(1, len(hits)), 2),
                "s",
                "误捕",
                sum(h[1] for h in hits),
                flush=True,
            )
            assert len(hits) == len(stats) and all(s[1] == 0 for s in hits)
