"""风雪行踪。挑战只看模拟输入产生的位移和捕获，时间按活动帧推进。"""

import math

COUNT = 3
NAMES = {
    "wolf": ("穿林风", "松林雨", "初雪"),
    "leopard": ("山谷风", "冻雨", "雪幕"),
    "eagle": ("热风", "岩壁雨", "高空雪"),
    "falcon": ("信风", "过云雨", "海崖雪"),
    "otter": ("溪流", "湖心雨", "落雪"),
    "orca": ("暖流", "海雨", "极雪"),
}


def catalog(animal, rate):
    name = NAMES[animal]
    # 以各物种三次错峰路线为基准，速通只影响一次性奖励。
    sprint = {
        "wolf": (21, 29, 54),
        "leopard": (15, 18, 82),
        "eagle": (27, 13, 16),
        "falcon": (21, 12, 11),
        "otter": (24, 10, 18),
        "orca": (28, 12, 63),
    }[animal]
    scale = 3 if animal in ("eagle", "falcon") else 2 if animal == "orca" else 1
    return dict(
        xp=16,
        speed_xp=8,
        stock=2,
        energy=12,
        step=20 * scale,
        supply=1,
        bonus=1,
        fronts=[
            dict(
                title=name[0],
                goal=120 * scale,
                limit=45 * rate,
                sprint=sprint[0] * rate,
                task="顺流前进" if animal in ("otter", "orca") else "顺风前进",
            ),
            dict(title=name[1], goal=4, limit=75 * rate, sprint=sprint[1] * rate, task="捕获四次"),
            dict(title=name[2], goal=3, limit=105 * rate, sprint=sprint[2] * rate, task="捕获三种猎物"),
        ],
    )


def start():
    return dict(best=[0] * COUNT, run=None, last=None)


def begin(s, index):
    q = s["weather"]
    if index == -1:
        q["run"] = None
        return
    if type(index) is not int or not 0 <= index < COUNT:
        raise ValueError("请选择天气挑战")
    if s["trail"]["run"]:
        raise ValueError("请先完成或结束归途试炼")
    if q["run"]:
        raise ValueError("请先结束当前天气挑战")
    # 选用起步时迎面方向的一段阵风。单独记录，普通猎物的嗅觉仍沿用随时间变化的地表风。
    q["run"] = dict(
        id=index, since=s["tick"], course=s["yaw"], x=s["x"], z=s["z"], progress=0, kinds=0, restores=0
    )


def credit(w, s, kind):
    q = s.get("weather")
    if not q:
        return
    book = w.data["cycle"]["weather"]
    if all(q["best"]):
        s["xp"] += book["bonus"]
    run = q["run"]
    if not run or not run["id"]:
        return
    s["carry"] += book["supply"]
    bit = 1 << kind
    if run["id"] == 1 or not (run["kinds"] & bit):
        run["progress"] += 1
    run["kinds"] |= bit


def advance(w, s):
    q = s.get("weather")
    if not q or not q["run"]:
        return False
    run = q["run"]
    i = run["id"]
    book = w.data["cycle"]["weather"]
    task = book["fronts"][i]
    ticks = s["tick"] - run["since"]
    if not i:
        along = (s["x"] - run["x"]) * math.sin(run["course"]) - (s["z"] - run["z"]) * math.cos(run["course"])
        run["progress"] += max(0, along)
        run.update(x=s["x"], z=s["z"])
        if run["progress"] + 1e-7 >= (run["restores"] + 1) * book["step"]:
            run["restores"] += 1
            s["energy"] = min(100, s["energy"] + book["energy"])
    win = run["progress"] + 1e-7 >= task["goal"]
    if not win and ticks < task["limit"]:
        return False
    before = q["best"][i]
    record = win and (not before or ticks < before)
    if record:
        q["best"][i] = ticks
    first = win and not before
    if first:
        s["xp"] += book["xp"]
        s["stock"] += book["stock"]
    fast = record and ticks <= task["sprint"] and (not before or before > task["sprint"])
    if fast:
        s["xp"] += book["speed_xp"]
    q.update(run=None, last=dict(id=i, ticks=ticks, win=win, first=first, record=record, fast=fast))
    return first or fast
