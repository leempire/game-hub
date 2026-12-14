"""晨昏追迹。光照时钟与模拟帧分开，选时不推进猎物恢复与技能冷却。"""

from . import wild_trails, wild_young, wild_weather

PHASES = ["白昼", "黄昏", "星夜", "黎明"]
MARKS = {
    "wolf": [(11, 2, "斑枝"), (14, 3, "雪冠"), (0, 0, "月耳"), (7, 1, "金梢")],
    "falcon": [(3, 1, "横风"), (6, 2, "白沙"), (0, 0, "银月"), (14, 4, "朝羽")],
    "eagle": [(7, 1, "岩背"), (11, 3, "赤尾"), (2, 0, "星斑"), (68, 4, "白爪")],
    "leopard": [(4, 1, "苍角"), (16, 4, "暮云"), (1, 0, "霜尾"), (8, 2, "白铃")],
    "orca": [(4, 1, "蓝线"), (16, 4, "晚霞"), (0, 0, "流萤"), (12, 3, "破晓")],
    "otter": [(52, 1, "流霞"), (45, 3, "暮金"), (4, 0, "银月"), (31, 4, "曦鳞")],
}


def calendar(animal, rate):
    return dict(
        trails=wild_trails.catalog(animal),
        pup=wild_young.catalog(animal),
        weather=wild_weather.catalog(animal, rate),
        duration=180 * rate,
        xp=14,
        supply=2,
        extra=1,
        phases=[
            dict(name=phase, target=i, place=place, title=title)
            for phase, (i, place, title) in zip(PHASES, MARKS[animal], strict=True)
        ],
    )


def start(tick=0):
    return dict(offset=-tick, marks=[])


def phase(w, s):
    config = w.data["cycle"]
    return (s["tick"] + s["cycle"]["offset"]) // config["duration"] % len(config["phases"])


def rest(w, s, index):
    config = w.data["cycle"]
    if type(index) is not int or not 0 <= index < len(config["phases"]):
        raise ValueError("没有这个时段")
    s["cycle"]["offset"] = index * config["duration"] - s["tick"]


def credit(w, s, prey):
    config = w.data["cycle"]
    known = s["cycle"]["marks"]
    if len(known) == len(config["phases"]):
        s["carry"] += config["extra"]
        return
    i = phase(w, s)
    mark = config["phases"][i]
    if i not in known and s["beasts"][mark["target"]] is prey:
        known.append(i)
        s["xp"] += config["xp"]
        s["carry"] += config["supply"]
