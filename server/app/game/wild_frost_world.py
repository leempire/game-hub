"""云脊雪岭。岩台的高度与落点均来自同一张三角地表。"""

import random
from .landscape import Landscape
from .wild_world import HUNT, PREY, RULES
from .wild_cycle import calendar


DENS = [
    dict(name="雪松台", x=-60, z=216, yaw=0, note="雪桥断了。正前方的山兔正从岩台下经过。"),
    dict(name="西风坳", x=-261, z=75, yaw=-0.4, note="蓝灰色的岩羊躲在山背阴影里，山口还留着幼崽的气味。"),
    dict(name="晴川石", x=228, z=120, yaw=0.2, note="隔着一条融雪河，远处的叫声听起来像两只小豹。"),
    dict(name="白刃峰", x=-180, z=-213, yaw=-0.4, note="积雪几乎盖住了爪印，只有最高的石头没被淹没。"),
    dict(name="红霞隘", x=189, z=-225, yaw=0.5, note="岩缝下长着细草，白唇鹿在这里过冬。"),
    dict(name="双生谷", x=99, z=333, yaw=0.5, note="南坡朝阳。两串脚印在这座山谷汇合。"),
]
SHELVES = [
    [-48, 207],
    [-36, 198],
    [-276, 69],
    [-288, 60],
    [240, 111],
    [252, 102],
    [-192, -222],
    [-204, -231],
    [201, -234],
    [213, -243],
    [114, 330],
    [129, 327],
]
CAT = dict(
    shelves=SHELVES,
    distance=14.8,
    climb=18.2,
    gain=3.8,
    drop=2.1,
    aim=0.69,
    bonus=6,
    prints=9,
    link=100,
    refund=14,
    recovery=26,
    cost=12,
    arch=3.1,
    rise=6.5,
    minHop=1.1,
    maxClimb=10,
    up=4.6,
    down=13,
    turn=17,
    near=2.3,
    reachFrames=4,
    lead=2.4,
    leadTime=0.33,
    slow=0.37,
)
CHASE = dict(
    HUNT,
    leap=16,
    cost=21,
    cooldown=29,
    touch=1.21,
    ambush=15,
    walk=3.68,
    talents=[
        dict(name="疾风", desc="疾跑速度", unit="%", step=8, cap=3),
        dict(name="雪影", desc="惊动距离", unit="%", step=-13, cap=3),
        dict(name="飞涧", desc="跃扑距离", unit="%", step=10, cap=3),
        dict(name="暖绒", desc="体力恢复", unit="%", step=22, cap=3),
    ],
    story=[
        dict(
            title="风雪过后",
            text="天亮时，石壁下只剩几枚细小的爪印。从高处看准山兔，朝它跃扑。",
            task="捕获山兔",
            field="hare",
            goal=1,
            site=0,
        ),
        dict(
            title="小小的脚印",
            text="幼崽总喜欢在石头上蹭脸。点跃台寻找金色爪印，跳上相邻两块岩台。",
            task="踏上两块新岩台",
            field="prints",
            goal=2,
            site=0,
        ),
        dict(
            title="西边来风",
            text="西北的风里有新鲜的气味。穿过稀疏的雪松林，去山坳看看。",
            task="发现西风坳",
            field="west",
            goal=1,
            site=1,
        ),
        dict(
            title="蓝灰的背影",
            text="一群岩羊在石坡上休息。潜伏靠近，从高处跃扑可额外得到口粮。",
            task="捕获岩羊",
            field="goat",
            goal=1,
            site=1,
        ),
        dict(
            title="两道弧线",
            text="两枚爪印隔得很远。连续跃上两块新岩台，跟上它们的步伐。",
            task="连续跃台",
            field="chain",
            goal=2,
            site=1,
        ),
        dict(
            title="向阳坡",
            text="融雪河开始解冻，东面的山崖传来回声。",
            task="发现晴川石",
            field="east",
            goal=1,
            site=2,
        ),
        dict(
            title="白唇鹿群",
            text="日照变短了，趁鹿群南下之前找好过冬的食物。",
            task="捕获白唇鹿",
            field="deer",
            goal=1,
            site=2,
        ),
        dict(
            title="回声接力",
            text="山风吹散了气味。跳上不同的岩台，找出它们最后去的方向。",
            task="收集岩台足迹",
            field="prints",
            goal=8,
            site=3,
        ),
        dict(
            title="雪线以南",
            text="两串足迹沿着峰顶拐向南方。双生谷的岩缝很暖。",
            task="发现双生谷",
            field="south",
            goal=1,
            site=5,
        ),
        dict(
            title="挤在一起",
            text="两只小豹钻出了岩缝。将口粮送回巢穴，让它们安稳度过余下的冬天。",
            task="储备口粮",
            field="stock",
            goal=16,
            site=5,
        ),
    ],
)
WILD = [
    dict(PREY[0], name="山兔", alert=8.5, site=0, note="雪地里注意黑色耳尖，跃扑前看准它的位置。"),
    dict(PREY[1], name="白唇鹿", alert=15.8, site=2, note="靠近时潜伏，等它停下再扑。"),
    dict(PREY[2], name="岩羊", alert=14, site=1, note="沿山坡上方接近，受惊后可趁减速再扑。"),
]
FIXED = [
    [0, -60, 204],
    [0, -83, 228],
    [2, -83, 180],
    [1, -57, 171],
    [2, -269, 42],
    [2, -241, 69],
    [0, -304, 86],
    [1, -225, 96],
    [1, 228, 78],
    [1, 207, 116],
    [0, 243, 155],
    [2, 262, 96],
    [2, -200, -246],
    [2, -157, -220],
    [0, -192, -176],
    [0, -223, -204],
    [1, 199, -263],
    [2, 147, -243],
    [1, 215, -208],
    [0, 159, -203],
    [0, 146, 357],
    [2, 87, 302],
    [0, 58, 327],
    [1, 83, 365],
]


class Massif(Landscape):
    def __init__(self, land):
        super().__init__(land, 385, 3, 447, RULES, places=DENS, species=WILD)
        rng = random.Random(2405)
        targets = FIXED[:]
        for _ in range(670):
            x, z = rng.randint(-412, 412), rng.randint(-412, 412)
            h = self.terrain(x, z)
            if (
                h < 3
                or max(abs(self.terrain(x + dx, z + dz) - h) for dx, dz in ((-4, 0), (4, 0), (0, 4), (0, -4)))
                > 3.7
            ):
                continue
            if any((x - a) ** 2 + (z - b) ** 2 < 57**2 for _, a, b in targets):
                continue
            if any((x - a) ** 2 + (z - b) ** 2 < 24**2 for a, b in SHELVES):
                continue
            targets.append([rng.choice([0, 0, 1, 2, 2]), x, z])
            if len(targets) >= 78:
                break
        self.data.update(hunt=CHASE, spawns=targets, cat=CAT, cycle=calendar("leopard", RULES["rate"]))
        for _ in range(3400):
            x, z = rng.randint(-489, 489), rng.randint(-489, 489)
            h = self.terrain(x, z)
            rock = rng.random() < 0.42
            if h < 0.7 or (not rock and (h > 48 or abs(self.terrain(x + 4, z) - h) > 1.42)):
                continue
            if any((x - d["x"]) ** 2 + (z - d["z"]) ** 2 < 38**2 for d in DENS):
                continue
            if any((x - a) ** 2 + (z - b) ** 2 < 7**2 for _, a, b in targets):
                continue
            self.place(
                int(rock), x, z, round(0.6 + rng.random() ** 2 * 3.8 if rock else rng.uniform(4.2, 11.6), 1)
            )
