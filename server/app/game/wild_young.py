"""幼伴的成长只看领养后一起行动时的足迹。累计储粮保留给原有故事。"""

NAMES = {
    "wolf": ("苔点", "第一次离开温暖的树洞，它一直想踩准你留在草上的脚印。", 1),
    "eagle": ("白梢", "它试着展开羽翼，在你的尾流里找到了第一缕上升的风。", 3),
    "otter": ("圆栗", "小家伙把石子当成河蚌。带它潜到湖底，看看鱼群在哪里转弯。", 1),
    "leopard": ("松雪", "它有两只不一样深的耳尖，正在模仿你从岩台上一跃而下。", 1),
    "orca": ("浮冰", "鲸群远行时，它喜欢沿着你身后的涟漪起伏。", 2),
    "falcon": ("浅羽", "小游隼学会了滑翔，遇到转弯的雨燕还总会迟疑一下。", 3),
}
# 消耗储粮、共同捕获、不同猎物、同行米数、足迹内地标数、觅食间隔、觅食加成、陪跑间隔、体力。
STEPS = [
    ("相识", 2, 0, 0, 0, 1, 3, 1, 95, 8),
    ("模仿", 4, 1, 1, 45, 1, 3, 2, 85, 10),
    ("结伴", 7, 3, 2, 145, 2, 2, 2, 72, 13),
    ("长成", 10, 5, 3, 320, 3, 2, 3, 64, 16),
]
COUNT = len(STEPS)


def catalog(animal):
    name, note, factor = NAMES[animal]
    return dict(
        name=name,
        note=note,
        xp=12,
        stages=[
            dict(
                title=title,
                cost=cost,
                hunts=hunts,
                kinds=kinds,
                distance=length * factor,
                sites=sites,
                every=every,
                food=food,
                stride=stride * factor,
                energy=energy,
            )
            for title, cost, hunts, kinds, length, sites, every, food, stride, energy in STEPS
        ],
    )


def start(meters=0):
    return dict(
        stage=0,
        mode=0,
        fed=0,
        observed=[0, 0, 0],
        distance=0,
        last=meters,
        meals=0,
        steps=0,
        extra=0,
        restores=0,
    )


def available(s):
    return max(0, s["stock"] - s["pup"]["fed"])


def train(w, s, value):
    q = s["pup"]
    if value not in (-1, 0, 1, 2):
        raise ValueError("幼伴指令无效")
    if value >= 0:
        if not q["stage"]:
            raise ValueError("请先与幼伴相识")
        q["mode"] = value
        return
    book = w.data["cycle"]["pup"]
    if q["stage"] >= len(book["stages"]):
        raise ValueError("幼伴已经长大")
    stage = book["stages"][q["stage"]]
    if available(s) < stage["cost"]:
        raise ValueError("先把口粮带回家")
    if (
        sum(q["observed"]) < stage["hunts"]
        or sum(n > 0 for n in q["observed"]) < stage["kinds"]
        or q["distance"] < stage["distance"]
        or len(s["found"]) < stage["sites"]
    ):
        raise ValueError("先完成本阶段的同行目标")
    q["fed"] += stage["cost"]
    if not q["stage"]:
        q["mode"] = 1
    q["stage"] += 1
    s["xp"] += book["xp"]


def observe(w, s, kind):
    q = s.get("pup")
    if not q or not q["mode"]:
        return
    q["observed"][kind] += 1
    if q["mode"] == 1:
        stage = w.data["cycle"]["pup"]["stages"][q["stage"] - 1]
        q["meals"] += 1
        if q["meals"] >= stage["every"]:
            q["meals"] -= stage["every"]
            q["extra"] += stage["food"]
            s["carry"] += stage["food"]


def advance(w, s):
    q = s.get("pup")
    if not q:
        return
    delta = max(0, s["meters"] - q["last"])
    q["last"] = s["meters"]
    if not q["mode"] or not delta:
        return
    q["distance"] += delta
    if q["mode"] == 2:
        q["steps"] += delta
        stage = w.data["cycle"]["pup"]["stages"][q["stage"] - 1]
        if q["steps"] + 1e-7 >= stage["stride"]:
            q["steps"] = max(0, q["steps"] - stage["stride"])
            q["restores"] += 1
            s["energy"] = min(100, s["energy"] + stage["energy"])
