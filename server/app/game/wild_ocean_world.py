"""北岬鲸湾。海底地形、迁徙鱼群、鲸群的赶鱼参数和回声礁。"""

import math
import random
from .landscape import Landscape
from .wild_cycle import calendar
from .wild_lake_world import FISHING, LAKE, WATER

BAYS = [
    dict(name="白浪口", x=0, z=384, yaw=0, note="浮冰散了，带着小鲸穿过第一群鲱鱼。"),
    dict(name="鸥羽峡", x=-161, z=107, yaw=0.28, note="在黑色海岬下，一道背鳍正劈开水面。"),
    dict(name="西风汊", x=-361, z=-104, yaw=0.91, note="西风把旧日的叫声带到浅汊。潜下去听。"),
    dict(name="幽蓝沟", x=-39, z=-127, yaw=-0.2, note="这里见不到阳光。最深处传来另一群鲸的回答。"),
    dict(name="冰瀑湾", x=56, z=-398, yaw=1.76, note="新雪落在冰壁上，水中有一条银色的长河。"),
    dict(name="归潮门", x=356, z=-143, yaw=2.61, note="家族在两岛中间等我们。回家前再围一次鱼。"),
]
SPECIES = [
    dict(
        name="银鲱",
        site=0,
        center=0,
        span=1.12,
        note="结群停留在浅层。听到回声后，等同伴将它们聚拢。",
        speed=7.8,
        alert=9.4,
        zig=0.65,
        vigor=1,
        size=0.44,
        rations=2,
        xp=7,
        restore=12,
        delay=920,
    ),
    dict(
        name="青花鲭",
        site=1,
        center=0,
        span=1.54,
        note="中层活动，受惊后常向下逃。",
        speed=11.2,
        alert=14.3,
        zig=0.48,
        vigor=1,
        size=0.65,
        rations=4,
        xp=12,
        restore=22,
        delay=1320,
    ),
    dict(
        name="大西洋鳕",
        site=3,
        center=0,
        span=2.18,
        note="藏在深沟的暗礁。靠近目标深度，借助同伴合围。",
        speed=13,
        alert=16,
        zig=0.25,
        vigor=1,
        size=0.87,
        rations=6,
        xp=17,
        restore=32,
        delay=1760,
    ),
]
# 每处会合点正前方的一群优先保留顺序，供剧情和晨昏追踪使用。
SHOALS = [
    (0, 0, 365),
    (1, -155, 84),
    (1, -343, -119),
    (2, -43, -150),
    (0, 79, -393),
    (1, 368, -123),
    (2, 44, 0),
    (2, -65, -207),
    (1, 127, 228),
    (0, -348, 344),
    (1, 35, 283),
    (1, 0, 122),
    (0, 152, -80),
    (0, -173, -114),
    (1, 306, -178),
    (2, 78, -71),
    (1, -217, -406),
]
REEFS = [
    [0, 353],
    [-148, 74],
    [-341, -117],
    [-44, -165],
    [86, -392],
    [376, -117],
    [129, 222],
    [49, 6],
    [-356, 343],
    [130, -66],
    [-218, -402],
    [8, 117],
]
TIDE = dict(
    WATER,
    surface=-0.79,
    breath=-1.34,
    floor=1.42,
    sink=8.4,
    rise=10.2,
    cast=28,
    drop=8.5,
    vertical=20,
    deep=42,
    airUse=0.109,
    airGain=2.05,
    low=22,
    shells=REEFS,
    shellRadius=4.35,
    shellXp=10,
)
OCEAN = dict(
    LAKE,
    speed=12.6,
    run=16.5,
    swim=12.6,
    depth=-TIDE["surface"],
    eyes=0.67,
    radius=1.25,
    explore=23,
    reach=100,
    fov=1.2,
)
POD = dict(count=4, radius=48, roundup=50, hold=128, reuse=225, strike=4.35, limit=3, xp=9, food=1)

TALENTS = [
    dict(name="破浪", desc="巡游速度", unit="%", step=12, cap=3),
    dict(name="轻鳍", desc="惊动距离", unit="%", step=-14, cap=3),
    dict(name="追潮", desc="突袭速度", unit="%", step=14, cap=3),
    dict(name="鲸息", desc="闭气时长", unit="%", step=25, cap=3),
]
STORY = [
    ("久别的回声", "向前看。短鸣两声，同伴会游向正前方的银鲱，赶着鱼群打转。", "呼唤同伴围鱼", "calls", 1, 0),
    (
        "浪尖的圆环",
        "等气泡围成圈，朝聚在一起的鱼群突袭。一次捉到两条就算成功。",
        "完成一次围猎",
        "sweeps",
        1,
        0,
    ),
    ("海底的留言", "蓝光在海底闪烁。下潜靠近回声礁，听一段家族留下的鸣声。", "找到回声礁", "shells", 1, 0),
    ("绕过黑色海岬", "幼鲸记得上个夏天的路。沿峡湾向西北游，留心岸边的白浪。", "抵达鸥羽峡", "west", 1, 1),
    (
        "藏在浪下的花纹",
        "鲭鱼从中层穿过岩石。先下潜到它们身边，再用回声召唤同伴。",
        "捕获青花鲭",
        "trout",
        1,
        1,
    ),
    (
        "再一次应答",
        "两处声音的间隔越来越近。潜到发光的岩石边，补全这段鲸歌。",
        "找到不同回声礁",
        "shells",
        3,
        2,
    ),
    ("向深蓝去", "幽蓝沟里的水格外冷。向下游，留一些气息给回程。", "潜入 42 米", "deep", 1, 3),
    ("海沟里的影子", "鳕鱼在海沟深处躲藏。跟随深度提示进入回声范围。", "捕获大西洋鳕", "gold", 1, 3),
    ("冰川的倒影", "冰壁上落下积雪。北面的同伴送来回声，鱼群正在转向。", "抵达冰瀑湾", "ice", 1, 4),
    ("三重浪", "幼鲸已经学会从外侧赶鱼。最后再试一次，等它们围成一团。", "累计成功围猎", "sweeps", 3, 4),
    ("重逢", "进入归潮门，那片涌起白沫的水域，整个鲸群都在等你。", "抵达归潮门", "twins", 1, 5),
    ("合唱", "把路上捕到的鱼分给家人。从海沟到海面，鲸群回应着同一支歌。", "储备口粮", "stock", 32, 5),
]
ORCA = dict(
    FISHING,
    jumpSpeed=35,
    leap=18,
    cooldown=38,
    touch=2.25,
    cost=20,
    recovery=0.4,
    view=110,
    ambush=11,
    aggro=58,
    stash=14,
    talents=TALENTS,
    story=[dict(title=t, text=d, task=a, field=k, goal=n, site=i) for t, d, a, k, n, i in STORY],
)


class Ocean(Landscape):
    def __init__(self, land):
        super().__init__(land, 481, 3, 576, OCEAN, places=BAYS, species=SPECIES)
        rng = random.Random(8621)
        shoals = SHOALS.copy()
        for _ in range(350):
            x, z = rng.randint(-438, 441), rng.randint(-413, 480)
            y = self.terrain(x, z)
            if y > -13 or any((x - u) ** 2 + (z - v) ** 2 < 76**2 for _, u, v in shoals):
                continue
            shoals.append((2 if y < -38 else rng.choice([0, 0, 1]), x, z))
            if len(shoals) == 42:
                break
        spawns = []
        levels = []
        for kind, x, z in shoals:
            for dx, dz in [(0, 0), (-4, -3), (4, -4), (1, -7)]:
                u, v = x + dx, z + dz
                y = self.terrain(u, v)
                spawns.append([kind, u, v])
                levels.append(
                    round(
                        max(
                            y + 2,
                            (-2.75 if not kind else y * 0.48 if kind == 1 else y + 4)
                            + rng.uniform(-0.6, 0.6),
                        ),
                        2,
                    )
                )
        assert max(levels) < -1
        self.data.update(
            hunt=ORCA,
            spawns=spawns,
            levels=levels,
            water=TIDE,
            pod=POD,
            cycle=calendar("orca", self.rules["rate"]),
        )
        clear = [(p["x"], p["z"]) for p in BAYS] + REEFS + [(x, z) for _, x, z in shoals]
        for _ in range(12000):
            x, z = round(rng.uniform(-625, 625), 1), round(rng.uniform(-611, 601), 1)
            h = self.terrain(x, z)
            if h < 1 or h > 42 or rng.random() < 0.32:
                if h < 0 and (
                    rng.random() > 0.12 or any(abs(x - u) < 19 and abs(z - v) < 19 for u, v in clear)
                ):
                    continue
                if h > 76:
                    continue
                self.place(1, x, z, round(0.7 + (5.6 if h < 0 else 9.7) * rng.random() ** 1.4, 1))
            elif rng.random() < 0.52 + 0.25 * math.cos(x * 0.039 + z * 0.032):
                self.place(0, x, z, round(rng.uniform(6, 18), 1))
