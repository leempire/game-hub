"""生成云溪梯田高度场。谷仓坐落山脚，四级台地间使用可连续行车的带状坡面。"""

from pathlib import Path
import sys
import numpy as np
from scipy.ndimage import map_coordinates

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "server"))
from app.game.harvest_world import SIDE, DELTA
from app.game.harvest_terrace import BOUNDS, HUTS


def make():
    z, x = (np.mgrid[:SIDE, :SIDE] - SIDE // 2) * DELTA
    rng = np.random.default_rng(1763)

    def noise(k):
        norm = np.ceil(SIDE * DELTA / k).astype(int) + 6
        return map_coordinates(rng.normal(size=(norm, norm)), [(z + 288) / k + 2, (x + 288) / k + 2], order=3)

    def ease(a):
        t = np.clip(a, 0, 1)
        return t * t * (3 - 2 * t)

    def dist(x0, z0, x1, z1):
        return np.hypot(np.maximum(0, np.maximum(x0 - x, x - x1)), np.maximum(0, np.maximum(z0 - z, z - z1)))

    a = noise(37)
    b = noise(13)
    step = z + 1.88 * np.sin(x * 0.047) + 1.3 * np.cos(x * 0.029) + 0.8 * a
    # 每层微向下游倾斜。台地之间有超过 18 米的缓坡以及沿等高线的土路。
    h = 3.34 + 0.014 * (z + 217) + 0.41 * np.sin(x * 0.037 + z * 0.021) + 0.26 * a + 0.09 * b
    road = np.zeros_like(x, dtype=float)
    for m, width, rise in [(-162, 20, 9.1), (-75, 21, 8.8), (24, 25, 11.6), (139, 24, 8.5)]:
        h += rise * ease((step - m) / width + 0.5)
        road = np.maximum(road, ease((3.8 - abs(step - m)) / 3.1))
    h = 53.3 - h + ease((np.maximum(abs(x), -z) - 220) / 67) * (25 + np.abs(a) * 8 + np.abs(b) * 2.5)
    wet = x * 0.012 + z * 0.024
    h -= ease((z - 228 + 4 * np.cos(wet) + b) / 16) * 13.61
    h -= ease((z - 153) / 62) * ease((abs(x) - 193) / 23) * 14.8
    # 湖后山脊留出缺口。
    h += ease((z - 265) / 26) * (38 + 13 * a + 6 * b) * ease((abs(x + 51) - 19) / 76)
    edge = np.full_like(h, 1e5)
    for x0, z0, x1, z1 in BOUNDS:
        edge = np.minimum(edge, dist(x0, z0, x1, z1))
    for u, v, r, t, _ in HUTS:
        base = h[round(v / DELTA) + SIDE // 2, round(u / DELTA) + SIDE // 2]
        h = base + (h - base) * ease(dist(u - r, v - t, u + r, v + t) / 4.5)
    h += 0.31 * ease((2.7 - abs(edge - 1.29)) / 1.67)
    wear = np.maximum(road * 0.86, ease((4 - abs(edge - 2.5)) / 2.75) * 0.85)
    wear = np.maximum(wear, ease((5 - abs(x - 58)) / 3.3))
    wear = np.maximum(wear, ease((4.4 - abs(x + 111)) / 3.2))
    wear = np.maximum(wear, ease((6 - abs(z - 132)) / 4))
    wear = np.clip(wear * ease((edge + 0.04) / 1.24) + noise(6) * 0.042, 0, 1)
    return np.rint(h * 16).astype("<i2").tobytes() + np.rint(wear * 255).astype("u1").tobytes()


if __name__ == "__main__":
    (ROOT / "server/app/game/harvest_terrace_land.bin").write_bytes(make())
