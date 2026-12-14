"""跨季农机执照。以可核验的完赛记录计星，单局只启用一个岗位。"""

from .harvest_world import RULES

STEPS = [0, 3, 8, 17, 30, 48]
TITLES = ["学徒", "熟手", "技师", "领班", "专家", "大师"]
AWARDS = {"short": 2, "standard": 4, "long": 6, "years": 10, "rush": 5}
REQUIRED, MANUAL, RARE = 96, 500, 30
SWITCH = 45
DRIVER, BREEDER, TRADER, FITTER = range(4)
JOBS = [
    dict(
        name="领机手",
        icon="speedometer",
        need=0,
        values=[22, 28, 34, 40, 46, 52],
        effect="亲自驾驶收成 +{}%",
        hint="自己开车或巡航时生效，委派导航作业时暂停。",
    ),
    dict(
        name="育种师",
        icon="leaf",
        need=0,
        values=[6, 8, 10, 12, 14, 16],
        effect="珍稀麦每格多收 {} 倍基础产量",
        hint="对金色麦穗生效，与育种图纸的珍稀倍率相加。",
    ),
    dict(
        name="经纪人",
        icon="cart",
        need=3,
        values=[26, 34, 42, 50, 58, 66],
        effect="指定麦收成 +{}%",
        hint="订单指定作物每格还多计 1 点进度，适合跟单。",
    ),
    dict(
        name="机修师",
        icon="cog",
        need=8,
        values=[80, 100, 120, 140, 160, 180],
        effect="助手 +{}%，自动作业 +{}%",
        hint="强化粮仓助手和导航作业中的收成。两项分别计入。",
    ),
]
CATALOG = dict(
    ranks=[dict(title=t, need=n) for t, n in zip(TITLES, STEPS, strict=True)],
    jobs=[
        dict(
            name=j["name"],
            icon=j["icon"],
            need=j["need"],
            hint=j["hint"],
            effects=[j["effect"].format(v, v // 6) for v in j["values"]],
        )
        for j in JOBS
    ],
    season=AWARDS,
    switch=SWITCH,
    required=REQUIRED,
    manual=MANUAL,
    rare=RARE,
)


def earned(mode, p):
    if p.get("departed") or p.get("area", 0) < REQUIRED or mode not in AWARDS:
        return 0
    manual = p["area"] - p.get("guided", 0)
    return AWARDS[mode] + int(manual >= MANUAL) + int(p.get("rare", 0) >= RARE)


def rank(stars):
    return sum(stars >= n for n in STEPS[1:])


def attach(gs, medals):
    for uid, p in gs["players"].items():
        stars = min(STEPS[-1], medals.get(uid, 0))
        p["career"] = dict(stars=stars, rank=rank(stars), job=-1, ready=0, revision=0)


def switch(gs, p, index, revision):
    badge = p.get("career")
    if badge is None:
        raise ValueError("下一季开放农机执照")
    if type(index) is not int or not 0 <= index < len(JOBS):
        raise ValueError("请选择作业岗位")
    if type(revision) is not int or revision != badge["revision"]:
        raise ValueError("岗位已更新")
    if badge["stars"] < JOBS[index]["need"]:
        raise ValueError("穗星不足，完成收获季后解锁")
    if badge["job"] == index:
        raise ValueError("已经在这个岗位")
    if gs["frame"] < badge["ready"]:
        raise ValueError("换岗尚未就绪")
    badge.update(job=index, ready=gs["frame"] + SWITCH * RULES["rate"], revision=revision + 1)


def power(p, job):
    badge = p.get("career")
    if not badge or badge["job"] != job:
        return 0
    return JOBS[job]["values"][badge["rank"]]


def field(p, amount, priority):
    if not p.get("pilot"):
        bonus = power(p, DRIVER)
    else:
        bonus = power(p, FITTER) // 6
    if priority:
        bonus += power(p, TRADER)
    return amount * (100 + bonus) // 100


def stamp(gs, p):
    progress = report(gs, p)
    name = JOBS[progress["job"]]["name"] if progress["job"] >= 0 else "未选岗"
    return dict(name=name, title=TITLES[progress["rank"]], gain=progress["gain"])


def report(gs, p):
    b = p["career"]
    reward = min(STEPS[-1] - b["stars"], earned(gs["mode"], p))
    if gs["finished"] and gs["reason"] != "restored":
        reward = 0
    return dict(**b, gain=reward, after=rank(b["stars"] + reward))
