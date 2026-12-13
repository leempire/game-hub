"""五种动物的归途挑战，时间与座标只来自模拟帧。"""

# 名称、金章与银章秒数、途经会合点。末段始终回到最初的家。
_PLANS = {
    "wolf": [
        ("留给幼狼", 11, 27, []),
        ("双桦传讯", 46, 75, [1]),
        ("渡河巡界", 123, 185, [2, 5]),
    ],
    "falcon": [("掠影回巢", 13, 32, []), ("逆风归帆", 32, 57, [5]), ("双岛传书", 72, 117, [1, 2])],
    "eagle": [
        ("崖上的早餐", 16, 35, []),
        ("长风折返", 39, 64, [5]),
        ("飞越丹霞", 74, 123, [3, 4]),
    ],
    "otter": [
        ("回湾分鱼", 10, 25, []),
        ("月牙汀来信", 45, 78, [1]),
        ("沉水之路", 105, 165, [1, 3]),
    ],
    "leopard": [
        ("雪松下的约定", 9, 25, []),
        ("双生谷寻亲", 54, 82, [5]),
        ("晴川越雪", 100, 164, [2, 5]),
    ],
    "orca": [
        ("第一声回响", 9, 25, []),
        ("鸥羽传歌", 54, 84, [1]),
        ("冰海远行", 98, 153, [1, 3]),
    ],
}
COUNT = 3


def catalog(animal):
    return dict(
        energy=44,
        xp=9,
        supply=2,
        radius=19 if animal in ("eagle", "falcon") else 12 if animal == "orca" else 9,
        home=14 if animal in ("eagle", "falcon") else 5 if animal == "orca" else 4,
        races=[
            dict(
                name=name,
                gold=gold,
                silver=silver,
                legs=[
                    dict(site=site, need=int((i == 0 and not via) or (i == 1 and len(via) == 2)))
                    for i, site in enumerate([*via, 0])
                ],
            )
            for name, gold, silver, via in _PLANS[animal]
        ],
    )


def start():
    return dict(best=[0] * COUNT, run=None, last=None)


def begin(s, index):
    trail = s["trail"]
    if type(index) is int and index == -1:
        trail["run"] = None
        return
    if type(index) is not int or index < 0 or index >= COUNT:
        raise ValueError("没有这段归途")
    trail.update(run=dict(id=index, leg=0, since=s["tick"], base=sum(s["kills"])), last=None)


def grade(race, ticks, rate):
    return (
        0 if not ticks else 3 if ticks <= race["gold"] * rate else 2 if ticks <= race["silver"] * rate else 1
    )


def advance(w, s):
    trail = s.get("trail")
    if not trail or not (run := trail["run"]):
        return
    config = w.data["cycle"]["trails"]
    index = run["id"]
    race = config["races"][index]
    stop = race["legs"][run["leg"]]
    count = sum(s["kills"])
    if count - run["base"] < stop["need"]:
        return
    d = w.data["places"][stop["site"]]
    dx, dz = d["x"] - s["x"], d["z"] - s["z"]
    radius = config["home"] if not index else config["radius"]
    if abs(dx) > radius or abs(dz) > radius:
        return
    # 飞行需接近巢穴高度，海中会合点需游回近水面。
    dy = s["y"] - w.ground(d["x"], d["z"]) if "air" in s else s["y"] if "water" in s else 0
    if dx * dx + dz * dz + dy * dy > radius**2:
        return
    s["energy"] = min(100, s["energy"] + config["energy"])
    run["leg"] += 1
    run["base"] = count
    if run["leg"] < len(race["legs"]):
        return
    best = trail["best"][index]
    elapsed = s["tick"] - run["since"]
    medal = grade(race, elapsed, w.rules["rate"])
    earned = max(0, medal - grade(race, best, w.rules["rate"]))
    s["xp"] += earned * config["xp"]
    s["stock"] += earned * config["supply"]
    trail["best"][index] = min(best, elapsed) if best else elapsed
    trail.update(
        run=None,
        last=dict(id=index, ticks=elapsed, medal=medal, earned=earned, record=not best or elapsed < best),
    )
    return True
