"""碧流湖、三类鱼群、下潜与换气参数。"""

import math
import random

from .landscape import Landscape
from .wild_cycle import calendar
from .wild_world import HUNT, RULES

HOLTS = [
    dict(name="苇灯湾", x=0, z=204, yaw=0, note="水位降了半尺。第一窝小鱼就躲在北面的金色水草里。"),
    dict(name="月牙汀", x=-162, z=166, yaw=-0.85, note="河蚌半埋在细沙里。顺着银色气泡下潜。"),
    dict(name="松影洲", x=-207, z=-144, yaw=1.53, note="松枝下有一串脚印，刚刚从水里爬上去。"),
    dict(name="蓝井", x=-10, z=-34, yaw=-2.47, note="最深的冷水从石缝里冒出来。大鱼就藏在水草之后。"),
    dict(name="白鹭浦", x=118, z=-205, yaw=2.95, note="暴雨冲开了北边的水道。白鹭每天沿着鱼群飞回湖湾。"),
    dict(name="双石滩", x=209, z=128, yaw=-1.26, note="两座石岛围出了一片安静的水域，适合全家一起休息。"),
]
FISH = [
    dict(
        name="银鲫",
        site=0,
        center=0,
        span=0.68,
        note="喜欢浅滩，受惊后会急转。",
        speed=4.1,
        alert=6.5,
        zig=0.88,
        vigor=1,
        size=0.32,
        rations=2,
        xp=10,
        restore=20,
        delay=660,
    ),
    dict(
        name="虹鳟",
        site=2,
        center=0,
        span=0.93,
        note="在中层成群巡游，贴近鱼群再冲。",
        speed=7.4,
        alert=10.4,
        zig=0.45,
        vigor=1,
        size=0.39,
        rations=4,
        xp=19,
        restore=34,
        delay=960,
    ),
    dict(
        name="金鳞鲤",
        site=3,
        center=0,
        span=1.13,
        note="常在湖底，靠近后会突然加速。",
        speed=9.1,
        alert=11.8,
        zig=0.28,
        vigor=1,
        size=0.52,
        rations=6,
        xp=27,
        restore=42,
        delay=1140,
    ),
]
# x、z。碰撞与绘制均使用该位置的实际湖床高度。
SHELLS = [
    [0, 180],
    [-158, 159],
    [-210, -129],
    [-11, -20],
    [115, -187],
    [198, 117],
    [-91, -115],
    [108, 88],
    [0, -246],
    [-120, 24],
    [-229, 173],
    [224, -99],
]
WATER = dict(
    surface=-0.16,
    breath=-0.43,
    floor=0.53,
    sink=4.55,
    rise=5.75,
    cast=16.5,
    focus=0.76,
    drop=4.6,
    vertical=12.3,
    deep=14,
    airUse=0.175,
    airGain=1.95,
    low=24,
    shells=SHELLS,
    shellRadius=2.55,
    shellXp=13,
)
LAKE = dict(
    RULES,
    speed=7.3,
    run=11,
    swim=7.3,
    depth=-WATER["surface"],
    eyes=0.19,
    radius=0.29,
    explore=13,
    reach=61,
    fov=1.17,
)
FISHING = dict(
    HUNT,
    jumpSpeed=22,
    leap=17,
    cooldown=33,
    touch=0.92,
    cost=17,
    recovery=0.43,
    view=63,
    ambush=10,
    aggro=43,
    wind=0.0,
    stash=8.4,
    talents=[
        dict(name="逐浪", desc="游动速度", unit="%", step=10, cap=3),
        dict(name="静流", desc="惊动距离", unit="%", step=-14, cap=3),
        dict(name="穿梭", desc="突进速度", unit="%", step=13, cap=3),
        dict(name="深息", desc="闭气时长", unit="%", step=28, cap=3),
    ],
    story=[
        dict(
            title="第一尾银光",
            text="雨停了，幼獭还在苇丛里等早饭。看准正前方那一尾银鲫。",
            task="捕获银鲫",
            field="carp",
            goal=1,
            site=0,
        ),
        dict(
            title="沙下的星星",
            text="银鲫惊起的细沙下面有一颗亮点。跟着气泡下潜，贴近蚌壳。",
            task="找到河蚌",
            field="shells",
            goal=1,
            site=0,
        ),
        dict(
            title="月牙的缺口",
            text="蚌壳上刻着一圈弯纹。那是家族游过的第一道浅滩。",
            task="发现月牙汀",
            field="west",
            goal=1,
            site=1,
        ),
        dict(
            title="红线穿过水草",
            text="一道红线游进水草。向下游几米，跟上会变向的鱼群。",
            task="捕获虹鳟",
            field="trout",
            goal=1,
            site=2,
        ),
        dict(
            title="冷水的声音",
            text="湖心的冷泉不再冒泥。潜到水深十四米的地方，听听泉水。",
            task="潜到 14 米",
            field="deep",
            goal=1,
            site=3,
        ),
        dict(
            title="大鱼的尾巴",
            text="水下的树根晃了一下。跟着触须的指引，留意目标的深度。",
            task="捕获金鳞鲤",
            field="gold",
            goal=1,
            site=3,
        ),
        dict(
            title="水底的路标",
            text="每颗蚌壳上都有相同的圆弧。三颗拼在一起就能找回旧路。",
            task="找到不同河蚌",
            field="shells",
            goal=3,
            site=4,
        ),
        dict(
            title="两座石岛",
            text="熟悉的叫声从东南角传来。那里有两座靠在一起的石岛。",
            task="发现双石滩",
            field="twins",
            goal=1,
            site=5,
        ),
        dict(
            title="围成一个圆",
            text="同伴衔着最后一根苇秆回来。把新鲜的鱼带回巢里，给长途游来的家人。",
            task="储备口粮",
            field="stock",
            goal=20,
            site=5,
        ),
    ],
)
SCHOOLS = [
    (0, 0, 192),
    (0, 16, 166),
    (1, -143, 157),
    (0, -186, 171),
    (1, -190, -147),
    (2, -188, -130),
    (2, -20, -42),
    (1, 13, -34),
    (0, 113, -189),
    (1, 162, -198),
    (0, 191, 123),
    (2, 195, 108),
    (1, -174, 56),
    (1, 8, 148),
    (2, 59, 48),
    (2, -34, -140),
    (1, -235, -152),
]


class Lake(Landscape):
    def __init__(self, land):
        super().__init__(land, 385, 2, 336, LAKE, places=HOLTS, species=FISH)
        rng = random.Random(1502)
        shoals = SCHOOLS.copy()
        for _ in range(620):
            x, z = rng.randint(-276, 266), rng.randint(-277, 244)
            h = self.terrain(x, z)
            if h > -5 or any((x - a) ** 2 + (z - b) ** 2 < 45**2 for _, a, b in shoals):
                continue
            shoals.append((0 if h > -8 else rng.choice([0, 1, 1, 2]), x, z))
            if len(shoals) == 40:
                break
        starts = []
        levels = []
        for k, x, z in shoals:
            for dx, dz in [(0, 0), (-2.6, -2), (2.1, -3.6), (-0.9, -4.6)][: 4 - k]:
                u, v = round(x + dx, 1), round(z + dz, 1)
                h = self.terrain(u, v)
                if h > -2.3:
                    continue
                starts.append([k, u, v])
                levels.append(
                    round(
                        max(
                            h + 0.97,
                            (-1.32 if not k else h * 0.53 if k == 1 else h + 1.65) + rng.uniform(-0.38, 0.14),
                        ),
                        2,
                    )
                )
        self.data.update(hunt=FISHING, spawns=starts, water=WATER, levels=levels, cycle=calendar("otter", self.rules["rate"]))
        # 远岸与水下石脊。鱼群附近留出鱼尾摆动与追逐所需的空间。
        clear = [(d["x"], d["z"]) for d in HOLTS] + SHELLS + [(x, z) for _, x, z in starts]
        for _ in range(10100):
            x, z = round(rng.uniform(-360, 360), 1), round(rng.uniform(-360, 360), 1)
            y = self.terrain(x, z)
            stone = y < 0.6 or rng.random() < 0.088
            if stone:
                if y < 0 and (rng.random() > 0.21 or (abs(x) < 7 and z > 168)):
                    continue
                if any(abs(x - a) < 5.5 and abs(z - b) < 5.5 for a, b in clear):
                    continue
                self.place(1, x, z, round(0.36 + rng.random() ** 1.75 * (2.2 if y < 0 else 3.6), 1))
            elif rng.random() < 0.49 + 0.34 * math.sin(0.032 * x + 0.024 * z) + 0.14 * math.cos(0.083 * z):
                self.place(0, x, z, round(rng.uniform(5, 17), 1))
