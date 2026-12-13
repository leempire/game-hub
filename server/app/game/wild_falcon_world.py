"""追风列岛。鸟群的飞行航线在生成时检查离地高度。"""

import math
import random
from .landscape import Landscape
from .wild_cycle import calendar
from .wild_sky_world import AIR, CHASE, FLIGHT, PREY

ROOSTS = [
    dict(name="白沙岬", x=-96, z=204, yaw=0, note="细白沙线环抱着峭壁，崖下的小鸽群正在练习迎风转弯。"),
    dict(name="海雾塔", x=-316, z=-72, yaw=2.43, note="远望如一座白塔。低空的燕群在浪尖和雾气之间穿梭。"),
    dict(name="晴潮门", x=244, z=-240, yaw=-2.19, note="亮蓝海水从尖峰之间涌过，银鸥绕着绝壁上升。"),
    dict(name="月牙陉", x=320, z=140, yaw=-0.94, note="岩岛投下弯月般的阴影，海风一直吹向白沙岬。"),
    dict(name="霁风顶", x=-100, z=-420, yaw=2.42, note="最北边的高地。云层下露出另一道黑色羽痕。"),
    dict(name="归帆礁", x=-386, z=364, yaw=0.64, note="西侧礁群聚满歇脚的候鸟，在这里等候同伴归航。"),
]
BIRDS = [
    dict(
        PREY[0],
        name="岩鸽",
        site=0,
        center=0,
        span=1.13,
        note="低空盘旋，留意转向后露出的背部。",
        speed=6.6,
        size=0.48,
        alert=13,
        xp=13,
        rations=2,
    ),
    dict(
        PREY[1],
        name="雨燕",
        site=1,
        center=0,
        span=0.94,
        note="体形小、飞行快，先从上方接近。",
        speed=12.3,
        size=0.39,
        alert=27,
        xp=23,
        rations=3,
    ),
    dict(
        PREY[2],
        name="银鸥",
        site=2,
        center=0,
        span=1.78,
        note="在较高的海风里滑翔，先振翅抢高再俯冲。",
        speed=9.25,
        size=0.71,
        alert=24,
        xp=26,
        rations=4,
    ),
]
RIDE = dict(charges=2, frames=29, gain=22, recover=18, combo=240, bonus=9, drop=19, escape=20)
SKY = dict(
    FLIGHT,
    flap=14.6,
    slow=10.8,
    turn=3.57,
    cast=78,
    focus=0.275,
    lock=1.22,
    brake=8,
    drop=51,
    pullup=13.7,
    descend=16,
    ceiling=242,
    eyeReach=176,
    lift=[
        [-96, 85, 48, 14],
        [-238, 28, 56, 17],
        [-222, -255, 68, 18],
        [14, -348, 51, 19],
        [114, -156, 58, 14],
        [264, -29, 53, 14],
        [157, 215, 48, 21],
        [-237, 318, 55, 16],
        [-360, 167, 48, 16],
        [10, 70, 58, 15],
        [406, -144, 72, 22],
        [-466, -218, 64, 17],
        [-205, -462, 58, 20],
        [99, 422, 52, 14],
    ],
)
RULES = dict(AIR, speed=24.6, run=56, explore=23, reach=208, fov=1.21)
HUNT = dict(
    CHASE,
    leap=44,
    jumpSpeed=56,
    cost=15,
    cooldown=42,
    touch=2.65,
    drain=0.38,
    hiddenBonus=8,
    view=224,
    talents=[
        dict(name="风切", desc="平飞速度", unit="%", step=11, cap=3),
        dict(name="匿影", desc="惊动距离", unit="%", step=-18, cap=3),
        dict(name="折翼", desc="俯冲速度", unit="%", step=12, cap=3),
        dict(name="乘流", desc="体力恢复", unit="%", step=24, cap=3),
    ],
    story=[
        dict(
            title="一线银光",
            text="昨夜海风卷走了同伴。迎着海面练习收翼，追上第一群岩鸽。",
            task="俯冲捕获岩鸽",
            field="hare",
            goal=1,
            site=0,
        ),
        dict(
            title="回旋的羽毛",
            text="浪尖上飘着一根飞羽。俯冲命中获得回旋次数，用回旋重新登高。",
            task="使用一次回旋",
            field="climbs",
            goal=1,
            site=0,
        ),
        dict(
            title="白塔的召唤",
            text="海雾里一群黑影正掠过白塔。找一处能看到它们的巢址。",
            task="抵达海雾塔",
            field="west",
            goal=1,
            site=1,
        ),
        dict(
            title="穿雨而过",
            text="雨燕总在最后一刻拐弯。从上方接近，等俯冲亮起再收翼。",
            task="追上雨燕",
            field="marmot",
            goal=1,
            site=1,
        ),
        dict(
            title="等风来",
            text="气流在海面画出白环，跟着一缕上升的风去东边。",
            task="借风升高",
            field="soar",
            goal=1,
            site=2,
        ),
        dict(
            title="海的另一端",
            text="两道海岬像是为你打开的门。寻找东岸的高巢。",
            task="飞到晴潮门",
            field="east",
            goal=1,
            site=2,
        ),
        dict(
            title="银白双翼",
            text="银鸥的翅膀在浪花之上，先振翅高过它，再收紧双翼。",
            task="捕获银鸥",
            field="bird",
            goal=1,
            site=2,
        ),
        dict(
            title="接力",
            text="捕获后点回旋，点追踪锁定附近的另一只鸟。两次命中间隔不超过十二秒。",
            task="连续捕猎",
            field="combo",
            goal=2,
            site=3,
        ),
        dict(
            title="海上月弯",
            text="同伴留下的痕迹在东南边，从海上接近月牙陉。",
            task="到达月牙陉",
            field="moon",
            goal=1,
            site=3,
        ),
        dict(
            title="从云上俯瞰",
            text="在北方最高的崖壁上，能看见同伴练习回旋。",
            task="抵达霁风顶",
            field="ice",
            goal=1,
            site=4,
        ),
        dict(
            title="归帆",
            text="候鸟在西南的礁群落脚。同伴也在这里等你。",
            task="前往归帆礁",
            field="twins",
            goal=1,
            site=5,
        ),
        dict(
            title="海风留下的家",
            text="把食物带回任意巢址，留给疲惫的旅伴。",
            task="储备口粮",
            field="stock",
            goal=20,
            site=0,
        ),
    ],
)


class Isles(Landscape):
    def __init__(self, land):
        super().__init__(land, 385, 4, 630, RULES, places=ROOSTS, species=BIRDS)
        rng = random.Random(54676)
        starts = []
        lanes = []
        # 首组掠过白沙岬，其他岛岸安排不同的活动层。每群三只，飞行相位错开。
        groups = [
            (0, -96, 149, 22),
            (1, -250, -7, 28),
            (2, 175, -177, 51),
            (0, 252, 103, 30),
            (2, -15, -377, 66),
            (1, -321, 287, 28),
            (0, -137, 100, 31),
            (1, -47, 122, 32),
            (2, 10, 256, 45),
            (0, -261, 50, 32),
            (2, 123, -236, 63),
            (1, 146, 102, 50),
        ]
        for _ in range(420):
            x, z = rng.randint(-526, 526), rng.randint(-526, 526)
            if any((x - u) ** 2 + (z - v) ** 2 < 125**2 for _, u, v, _ in groups):
                continue
            groups.append((rng.randrange(3), x, z, rng.randint(24, 67)))
            if len(groups) == 39:
                break
        for j, (kind, x, z, alt) in enumerate(groups):
            radius = 17 if j == 0 else 27 + kind * 5
            top = max(
                self.ground(x + i, z + k)
                for i in range(-radius - 12, radius + 13, 6)
                for k in range(-radius - 12, radius + 13, 6)
            )
            for i in range(3):
                a = i * 2.094 + j * 0.27
                b = radius + i * 3.2
                level = max(alt, top + 23) + i * 3.6
                lanes.append(
                    [
                        x,
                        z,
                        level,
                        b,
                        a,
                        (1 if j % 2 == 0 else -1) * BIRDS[kind]["speed"] / (b * RULES["rate"]),
                    ]
                )
                starts.append([kind, x + math.sin(a) * b, z - math.cos(a) * b * 0.69])
        self.data.update(
            spawns=starts,
            air=SKY,
            hunt=HUNT,
            ride=dict(RIDE, lanes=lanes),
            cycle=calendar("falcon", RULES["rate"]),
        )
        for _ in range(12300):
            x, z = (round(rng.uniform(-697, 697), 1) for _ in range(2))
            y = self.terrain(x, z)
            if y < 0.2 or any((x - d["x"]) ** 2 + (z - d["z"]) ** 2 < 16**2 for d in ROOSTS):
                continue
            rock = rng.random() < 0.27
            if not rock and (abs(y - self.terrain(x + 5, z)) > 1.8 or rng.random() > 0.61):
                continue
            self.place(int(rock), x, z, round(rng.uniform(0.8, 4.3) if rock else rng.uniform(4, 13.5), 1))
