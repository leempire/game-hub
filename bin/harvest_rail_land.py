"""赤岩高原。两段峡谷和上跨铁路，桥下留有贯穿南北的农机道路。"""

from pathlib import Path
import sys
import numpy as np
from scipy.ndimage import map_coordinates

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "server"))
from app.game.harvest_world import SIDE, DELTA
from app.game.harvest_rail import BOUNDS, HUTS


def make():
    z, x = (np.mgrid[:SIDE, :SIDE] - SIDE // 2) * DELTA
    rng = np.random.default_rng(49690)

    def noise(k):
        norm = np.ceil(SIDE * DELTA / k).astype(int) + 6
        return map_coordinates(rng.normal(size=(norm, norm)), [(z + 288) / k + 2, (x + 288) / k + 2], order=3)

    def ease(a):
        t = np.clip(a, 0, 1)
        return t * t * (3 - 2 * t)

    def dist(x0, z0, x1, z1):
        return np.hypot(np.maximum(0, np.maximum(x0 - x, x - x1)), np.maximum(0, np.maximum(z0 - z, z - z1)))

    a, b = noise(41), noise(13)
    edge = np.minimum.reduce([dist(*box) for box in BOUNDS])
    h = 2.6 + 0.36 * np.sin(x * 0.03 + z * 0.013) + 0.32 * a + 0.082 * b
    north = ease((-z - 34) / 158)
    h += north * (10.5 + 1.23 * np.sin(x * 0.032))
    h += ease((z - 144) / 90) * (4.9 + 1.07 * np.cos(x * 0.021))
    h += ease((abs(x) - 102) / 148) * (4 + 1.47 * np.cos(z * 0.032))
    # 仅在远处和田外隆起陡壁。列车经过东西两面岩体，坡地下有一条浅溪。
    side = np.maximum(abs(x), abs(z))
    h += ease((side - 232 + 3 * b) / 28) * ease(edge / 14) * (32 + np.abs(a) * 25 + 5 * b)
    h += np.maximum(0, noise(28) + 0.41) * ease((side - 189) / 68) * ease(edge / 28) * 20
    tunnel = ease((9 - abs(z)) / 4) * ease((232 - abs(x)) / 10)
    h = h * (1 - tunnel) + np.minimum(h, 5.5) * tunnel
    h -= ease((3.8 - abs(z)) / 3.2) * ease((abs(x) - 56) / 65) * ease((242 - abs(x)) / 12) * 5.3
    h += 0.14 * ease((2.9 - abs(edge - 1.28)) / 1.57)
    for u, v, r, t, _ in HUTS:
        base = h[round(v / DELTA) + SIDE // 2, round(u / DELTA) + SIDE // 2]
        h = base + (h - base) * ease(dist(u - r, v - t, u + r, v + t) / 4.3)
    wear = np.maximum(ease((5 - abs(edge - 2.3)) / 3.1), ease((7 - abs(z - 132)) / 5))
    wear = np.maximum(wear, ease((6 - np.minimum(abs(x), abs(x - 62))) / 4))
    wear = np.clip(wear * 0.9 * ease((edge + 0.12) / 1.2) + noise(6) * 0.039, 0, 1)
    return np.rint(h * 16).astype("<i2").tobytes() + np.rint(wear * 255).astype("u1").tobytes()


if __name__ == "__main__":
    (ROOT / "server/app/game/harvest_rail_land.bin").write_bytes(make())
