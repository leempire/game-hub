"""已解锁巢址的六种动物，口粮从零开始，通过追踪、回巢、切换训练与喂养养大幼伴。"""

import math
from balance_wild_cycle import ENGINES, approach
from app.game import wild_young as pup


def raise_young(animal, delay):
    engine, region = ENGINES[animal]
    w = region()
    s = engine.start(w)
    places = w.data["places"]
    s["found"] = list(range(len(places)))
    if delay:
        engine.advance(w, s, [[delay, 0, 0, 0]])
    q = s["pup"]
    skipped = set()
    moments = []
    for _ in range(50):
        if q["stage"] == pup.COUNT:
            return dict(
                times=moments,
                hunts=sum(s["kills"]),
                meters=round(q["distance"]),
                rations=s["stock"],
                extra=q["extra"],
                energy=q["restores"],
            )
        try:
            pup.train(w, s, -1)
            moments.append(round((s["tick"] - delay) / w.rules["rate"], 1))
            if q["stage"] % 2 == 0:
                pup.train(w, s, 2)
            else:
                pup.train(w, s, 1)
            continue
        except ValueError:
            pass
        options = []
        for i, a in enumerate(s["beasts"]):
            if i in skipped or a["down"]:
                continue
            kind = w.data["spawns"][i][0]
            penalty = 275 if q["stage"] and q["observed"][kind] else 0
            for j, d in enumerate(places):
                options.append((penalty + math.hypot(d["x"] - a["x"], d["z"] - a["z"]), j, i))
        if not options:
            break
        _, home, index = min(options)
        engine.travel(w, s, home)
        before = sum(s["kills"])
        for _ in range(480):
            approach(animal, engine, w, s, s["beasts"][index])
            if sum(s["kills"]) != before:
                break
        else:
            skipped.add(index)
        engine.travel(w, s, home)
    raise AssertionError((animal, delay, s["stock"], q, skipped))


if __name__ == "__main__":
    for name in ENGINES:
        for wait in (0, 75, 180):
            print(name or "wolf", wait, raise_young(name, wait), flush=True)
