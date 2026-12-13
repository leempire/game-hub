"""赤岩高原。列车在固定帧出发，保留未装满的货物，禁止重复结算。"""

from .harvest_world import bounds

KEY = "rail"
CROPS = [
    dict(name="金高粱", value=1, seconds=27, color="gold"),
    dict(name="红高粱", value=2, seconds=37, color="amber"),
    dict(name="紫高粱", value=4, seconds=51, color="purple"),
    dict(name="银高粱", value=6, seconds=62, color="silver"),
]
_LAYOUT = [
    ("南站谷仓", -45, 27, 36, 38, 0),
    ("日落坡", -141, 35, 31, 35, 1),
    ("笛声口", 70, 32, 29, 29, 2),
    ("红石滩", -224, 15, 25, 42, 2),
    ("双塔谷", 171, 17, 25, 40, 1),
    ("白杨坪", -226, 159, 40, 26, 3),
    ("溪畔台", -110, 148, 32, 35, 2),
    ("南岭", -7, 166, 42, 26, 1),
    ("风鸣坡", 119, 140, 42, 34, 0),
    ("云影谷", -238, -108, 37, 30, 0),
    ("紫霞台", -125, -99, 28, 30, 2),
    ("北站平野", -44, -102, 39, 33, 1),
    ("飞沙堡", 79, -110, 27, 37, 3),
    ("河床", 164, -88, 31, 29, 2),
    ("长风坪", -232, -217, 28, 33, 1),
    ("牧笛坡", -144, -225, 40, 39, 3),
    ("星轨岭", -27, -220, 38, 30, 2),
    ("双桥", 96, -218, 50, 34, 3),
]
FIELDS = []
SIZE = 0
for name, x, z, n, m, k in _LAYOUT:
    FIELDS.append(dict(name=name, x=x, z=z, cols=n, rows=m, crop=k, start=SIZE))
    SIZE += n * m
BOUNDS = [bounds(f) for f in FIELDS]
MILLS = [
    dict(name="钟楼磨坊", x=-56, z=102, yaw=0.3, note="南站旁的集市"),
    dict(name="石桥磨坊", x=58, z=28, yaw=-0.61, note="沿着高架桥向东"),
    dict(name="长风磨坊", x=-133, z=-81, yaw=0.27, note="西北山脚下的驿站"),
    dict(name="星轨磨坊", x=76, z=-192, yaw=0.39, note="北岸高地的红叶"),
    dict(name="牧歌磨坊", x=113, z=198, yaw=-0.71, note="山溪与石林的交汇"),
]
BARNS = [
    [-32, 139, 6, 4, 7],
    [-45, 142, 3.4, 2.7, 9],
    [-98, 15, 7, 4, 8],
    [132, 121, 7, 4, 8],
    [-9, -129, 7, 5, 8],
    [151, -121, 3, 3, 11],
    [-150, 139, 4, 3, 9],
]
PILLARS = [[x, 0, 1.05, 2, 13] for x in range(-220, 221, 20) if x != 0]
HUTS = BARNS + [[m["x"], m["z"], 3.5, 3.5, 15] for m in MILLS] + PILLARS
# 第一班 25 秒发车。至少一节满载即增加长效收益。短期收益按本班装车种类与高价货物计算。
TIMETABLE = dict(
    interval=25,
    price=[0, 1, 2, 3, 1, 3],
    step=5,
    cap=30,
    express=[0, 9, 20, 36, 56],
    premium=13,
    seconds=19,
    height=13,
    piers=PILLARS,
)


def quantity(n):
    return 72 + 26 * (n - 1)


def begin(n, rate):
    return dict(
        no=0,
        due=rate * TIMETABLE["interval"],
        need=quantity(n),
        wanted=TIMETABLE["price"][0],
        bins=[0] * 4,
        last=[],
        wagons=0,
        trips=0,
        full=0,
        permanent=0,
        extra=0,
        until=0,
    )


def settle(q, frame, rate):
    if frame >= q["until"]:
        q["extra"] = 0
    if frame < q["due"]:
        return
    loaded = []
    for k, units in enumerate(q["bins"]):
        if units >= q["need"]:
            loaded.append(k)
            q["bins"][k] -= q["need"]
    if loaded:
        q["trips"] += 1
        q["wagons"] += len(loaded)
        q["full"] += int(len(loaded) == len(CROPS))
        q["permanent"] = min(TIMETABLE["cap"], q["permanent"] + TIMETABLE["step"])
        q["extra"] = TIMETABLE["express"][len(loaded)]
        if q["wanted"] in loaded:
            q["extra"] += TIMETABLE["premium"]
        q["until"] = frame + TIMETABLE["seconds"] * rate
    q["no"] += 1
    q["due"] += TIMETABLE["interval"] * rate
    q["wanted"] = TIMETABLE["price"][q["no"] % len(TIMETABLE["price"])]
    q["last"] = loaded


def report(gs):
    if "train" not in gs:
        return {}
    q = gs["train"]
    return dict(region=KEY, train=dict(q, bins=q["bins"][:], last=q["last"][:]))
