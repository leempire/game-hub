"""野境追踪的金雕旅程。飞行区、巢址和资源均在此声明。"""

import random
from .landscape import Landscape
from .wild_cycle import calendar
from .wild_world import HUNT, RULES

NESTS = [
    dict(name="长风岩", x=-92, z=214, yaw=0, note="昨夜雷雨，旧巢里留下一根浅色的飞羽。崖下草兔刚出洞。"),
    dict(name="折翼崖", x=-308, z=-246, yaw=2.33, note="崖上有同伴的爪印。旱獭正趴在背风的石头上晒太阳。"),
    dict(
        name="银冠台", x=327, z=-331, yaw=-2.38, note="跨过峡江，听见熟悉的回声。风暴把另一只幼雕带到了这里。"
    ),
    dict(name="朱砂壁", x=287, z=92, yaw=-0.84, note="夕阳照在红岩上。长尾的雉鸡会从急弯处奔出。"),
    dict(name="远雷峰", x=427, z=382, yaw=-0.69, note="当雷声隐去，依然有风从峡湾向上攀升。"),
    dict(name="白石肩", x=-407, z=365, yaw=0.94, note="晨光从对岸越过高墙，照亮草滩上第一道涟漪。"),
]
PREY = [
    dict(
        name="草兔",
        site=0,
        center=0.28,
        span=0.92,
        note="贴地小跑，适合练习第一轮俯冲。",
        speed=7.9,
        alert=10.2,
        zig=0.82,
        vigor=1,
        size=0.52,
        rations=2,
        xp=10,
        restore=20,
        delay=780,
    ),
    dict(
        name="旱獭",
        site=1,
        center=0.32,
        span=1.13,
        note="警觉距离长，在岩台上急转。",
        speed=6.4,
        alert=21,
        zig=1.28,
        vigor=1,
        size=0.64,
        rations=4,
        xp=21,
        restore=36,
        delay=970,
    ),
    dict(
        name="雉鸡",
        site=3,
        center=0.49,
        span=1.32,
        note="沿低坡冲刺，从侧面切入更方便。",
        speed=11.3,
        alert=18,
        zig=0.36,
        vigor=1,
        size=0.5,
        rations=3,
        xp=24,
        restore=31,
        delay=860,
    ),
]
# 热柱中心、半径和最大升力。第一道上升气流在出生地的正前方。
LIFT = [
    [-92, 85, 41, 10],
    [-228, -126, 51, 13],
    [-119, -332, 56, 14],
    [153, -275, 64, 13],
    [241, -66, 47, 12],
    [244, 231, 49, 14],
    [-200, 327, 47, 12],
    [-346, 26, 46, 14],
    [412, 231, 45, 12],
    [21, 356, 61, 13],
    [-402, -324, 46, 14],
    [82, -43, 41, 9],
]
FLIGHT = dict(
    ceiling=238,
    floor=1.28,
    launch=6.6,
    slow=9.5,
    turn=2.94,
    sink=1.24,
    flap=10.6,
    descend=11.8,
    cast=62,
    focus=0.22,
    circle=0.64,
    liftFrames=12,
    drop=39,
    brake=12,
    pullup=10.7,
    lift=LIFT,
    glide=2.25,
    liftXp=7,
    lock=1.14,
    eyeReach=130,
)
AIR = dict(RULES, speed=19.5, run=44, depth=0.01, eyes=0.36, radius=0.38, explore=22, reach=164, fov=1.19)
CHASE = dict(
    HUNT,
    view=173,
    leap=42,
    jumpSpeed=44,
    cost=16,
    cooldown=49,
    touch=1.97,
    stash=15,
    wind=0.2,
    drain=0.39,
    recovery=0.36,
    digestion=0.004,
    ambush=9,
    discovery=12,
    hiddenBonus=6,
    talents=[
        dict(name="长翼", desc="滑翔速度", unit="%", step=9, cap=3),
        dict(name="无声", desc="惊动距离", unit="%", step=-14, cap=3),
        dict(name="逐影", desc="俯冲速度", unit="%", step=10, cap=3),
        dict(name="御风", desc="体力恢复", unit="%", step=25, cap=3),
    ],
    story=[
        dict(
            title="崖下的白尾",
            text="风暴刮散了家族。先在崖下捕一只兔子，给幼雕留些食物。",
            task="俯冲捕获草兔",
            field="hare",
            goal=1,
            site=0,
        ),
        dict(
            title="飞羽的去向",
            text="一根飞羽升向高空，风从下面托住了它。去草甸上空寻找白色风线。",
            task="借上升气流升高",
            field="soar",
            goal=1,
            site=0,
        ),
        dict(
            title="高处的爪痕",
            text="峡江西侧的断壁上留有新爪痕。沿西北风翻过山脊。",
            task="飞抵折翼崖",
            field="west",
            goal=1,
            site=1,
        ),
        dict(
            title="石上哨兵",
            text="一声尖哨在乱石间响起。稳住身形，趁旱獭还没有发现你。",
            task="捕获旱獭",
            field="marmot",
            goal=1,
            site=1,
        ),
        dict(
            title="穿越峡江",
            text="远处的岩壁白得发亮，失散的幼雕正从江对岸呼唤。",
            task="飞抵银冠台",
            field="east",
            goal=1,
            site=2,
        ),
        dict(
            title="赤色的长尾",
            text="幼雕恢复了精神。让它看看你怎样追上急转的长尾鸟。",
            task="捕获雉鸡",
            field="bird",
            goal=1,
            site=3,
        ),
        dict(
            title="山风的来信",
            text="幼雕跟着你练习滑翔，带它找三处不同的上升气流。",
            task="发现上升气流",
            field="thermals",
            goal=3,
            site=4,
        ),
        dict(
            title="归巢之日",
            text="飞过最高的台地，带足食物回到巢中。幼雕会记得这条迎风的路。",
            task="储备口粮",
            field="stock",
            goal=18,
            site=0,
        ),
    ],
)

# 近巢布置固定的追猎路线。远处追加种群前检查岸线和坡度。
STARTS = [
    [0, -92, 162],
    [0, -125, 134],
    [0, -61, 127],
    [0, -108, 86],
    [1, -163, 114],
    [1, -281, -273],
    [1, -342, -221],
    [1, -300, -195],
    [0, 285, -298],
    [1, 342, -361],
    [0, 322, -302],
    [2, 267, 48],
    [2, 310, 60],
    [2, 328, 111],
    [2, 248, 116],
    [2, 409, 336],
    [1, 381, 376],
    [0, 453, 410],
    [0, -387, 326],
    [2, -371, 375],
    [1, -445, 345],
]


class Plateau(Landscape):
    def __init__(self, land):
        super().__init__(land, 385, 4, 618, AIR, places=NESTS, species=PREY)
        rng = random.Random(1946)
        starts = STARTS[:]
        for _ in range(540):
            x, z = rng.randint(-566, 566), rng.randint(-566, 566)
            h = self.terrain(x, z)
            if (
                h < 1
                or max(abs(self.terrain(x + dx, z + dz) - h) for dx, dz in ((6, 0), (-6, 0), (0, 6), (0, -6)))
                > 3.8
            ):
                continue
            if any((x - a) ** 2 + (z - b) ** 2 < 66**2 for _, a, b in starts):
                continue
            k = 1 if h > 84 else rng.choice([0, 0, 1, 2, 2])
            starts.append([k, x, z])
            if len(starts) >= 85:
                break
        self.data.update(hunt=CHASE, spawns=starts, air=FLIGHT, cycle=calendar("eagle", self.rules["rate"]))
        clear = [(d["x"], d["z"], 11) for d in NESTS] + [(x, z, 7) for _, x, z in starts]
        self._forest(rng, clear)

    def _forest(self, rng, clear):
        import math

        for _ in range(11900):
            x, z = (round(rng.uniform(-695, 695), 1) for _ in range(2))
            y = self.terrain(x, z)
            if y < 0.3 or (abs(x + 92) < 20 and 65 < z < 271):
                continue
            rock = rng.random() < (0.33 if y > 73 else 0.095)
            if not rock:
                density = (
                    0.38 + 0.28 * math.cos(x * 0.021 + z * 0.027) + 0.26 * math.sin(z * 0.047 - x * 0.032)
                )
                if rng.random() > density * min(1, (111 - y) / 50) or abs(self.terrain(x + 4, z) - y) > 1.64:
                    continue
            if any((x - a) ** 2 + (z - b) ** 2 < d * d for a, b, d in clear):
                continue
            self.place(
                int(rock), x, z, round(0.6 + 3.8 * rng.random() ** 2 if rock else rng.uniform(6, 18), 1)
            )
