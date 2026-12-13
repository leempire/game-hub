"""云溪梯田地块、水车与团队灌溉。地块内从北向南逐行排列。"""

from .harvest_world import bounds

KEY = "terrace"
CROPS = [
    dict(name="金早稻", value=1, seconds=26, color="gold"),
    dict(name="赤香稻", value=2, seconds=38, color="amber"),
    dict(name="紫糯稻", value=4, seconds=53, color="purple"),
    dict(name="银丝稻", value=6, seconds=64, color="silver"),
]
# 依次为谷仓台、竹溪、九曲、云顶。每层各自积累，开闸后全队共享。
WHEELS = [
    dict(name="谷仓台", x=54, z=91),
    dict(name="竹溪", x=-113, z=-15),
    dict(name="九曲", x=107, z=-109),
    dict(name="云顶", x=-62, z=-205),
]
_LAYOUT = [
    ("谷口新田", -36, 37, 34, 33, 0, 0),
    ("云上坡", -156, 47, 43, 27, 1, 0),
    ("南屏", -185, 159, 45, 24, 2, 0),
    ("朝霞圃", -54, 154, 42, 27, 0, 0),
    ("高堰", 72, 146, 50, 28, 1, 0),
    ("谷仓东", 64, 49, 47, 29, 2, 0),
    ("白鹭台", -214, -56, 37, 24, 0, 1),
    ("南竹溪", -102, -64, 31, 30, 1, 1),
    ("小叶滩", -14, -54, 45, 25, 2, 1),
    ("金钟", 117, -61, 39, 28, 1, 1),
    ("西涧", -219, -145, 37, 22, 3, 2),
    ("九曲湾", -106, -151, 46, 27, 1, 2),
    ("古渡", 22, -148, 31, 25, 0, 2),
    ("红崖", 119, -139, 38, 19, 2, 2),
    ("云灯", -202, -223, 52, 19, 2, 3),
    ("鹿鸣岭", -52, -232, 44, 24, 3, 3),
    ("银坡", 87, -228, 47, 22, 3, 3),
]
FIELDS = []
SIZE = 0
for name, x, z, n, m, k, zone in _LAYOUT:
    FIELDS.append(dict(name=name, x=x, z=z, cols=n, rows=m, crop=k, start=SIZE, zone=zone))
    SIZE += n * m
BOUNDS = [bounds(f) for f in FIELDS]
MILLS = [
    dict(name="谷口磨坊", x=-44, z=101, yaw=0.2, note="山脚的谷仓"),
    dict(name="竹溪磨坊", x=107, z=-31, yaw=-0.21, note="第二层溪流"),
    dict(name="九曲磨坊", x=-117, z=-131, yaw=0.6, note="远山下的磨坊"),
    dict(name="云顶磨坊", x=73, z=-193, yaw=-0.74, note="俯瞰四区"),
    dict(name="湖畔磨坊", x=59, z=181, yaw=0.48, note="南岸的风车"),
]
BARNS = [
    [-34, 134, 6.5, 3.9, 7],
    [-45, 135, 2.4, 2.4, 9],
    [95, 132, 6, 3.6, 7],
    [-178, 94, 5, 3.8, 6],
    [110, 4, 5.4, 3.3, 6],
    [-116, -103, 6, 3.8, 7],
    [69, -220, 4, 3.7, 6],
]
HUTS = (
    BARNS + [[m["x"], m["z"], 3.4, 3.4, 15] for m in MILLS] + [[w["x"], w["z"], 2.6, 3.7, 7] for w in WHEELS]
)
FLOW = dict(wheels=WHEELS, step=9, connected=16)


def begin(n):
    return dict(goal=136 + (n - 1) * 42, progress=[0] * len(WHEELS), opened=0, bonus=0)


def collect(flow, zone, cells):
    levels = flow["progress"]
    levels[zone] = min(flow["goal"], levels[zone] + cells)


def settle(flow):
    opened = flow["progress"].count(flow["goal"])
    flow.update(
        opened=opened, bonus=opened * FLOW["step"] + (FLOW["connected"] if opened == len(WHEELS) else 0)
    )


def report(gs):
    if "flow" not in gs:
        return {}
    flow = gs["flow"]
    return dict(region=KEY, flow=dict(flow, progress=flow["progress"][:]))
