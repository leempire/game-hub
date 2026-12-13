"""生成风穗原野连续地形与田埂。无需游戏服务器或数据库。"""

from pathlib import Path
import sys

import numpy as np
from scipy.ndimage import map_coordinates

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "server"))
from app.game.harvest_world import SIDE, DELTA, FIELD_BOUNDS, HUTS, SPAWN_Z


def make(seed=11231):
    z, x = (np.mgrid[:SIDE, :SIDE] - SIDE // 2) * DELTA
    rng = np.random.default_rng(seed)

    def noise(k):
        n = int(np.ceil(SIDE * DELTA / k)) + 6
        return map_coordinates(rng.normal(size=(n, n)), [(z + 288) / k + 2, (x + 288) / k + 2], order=3)

    def soft(t):
        t = np.clip(t, 0, 1)
        return t * t * (3 - 2 * t)

    def hill(u, v, a, b, h):
        return h * np.exp(-(((x - u) / a) ** 2) - ((z - v) / b) ** 2)

    rough = noise(67) * 1.6 + noise(37) * 0.73 + noise(11) * 0.134
    h = rough + 8.0 + 1.3 * np.sin(x / 28 + z / 47) + 1.9 * np.cos(z / 51)
    h += hill(-140, -205, 124, 91, 25) + hill(97, -184, 107, 103, 29)
    h += hill(157, 220, 159, 97, 19) + hill(145, -4, 72, 55, 8.6)
    h += soft((np.maximum(abs(x), abs(z)) - 215) / 72) * (16 + abs(noise(38)) * 5)
    shore = (
        np.minimum.reduce(
            [
                np.hypot((x + 229) * 0.91, (z - 59) * 0.67) - 40,
                np.hypot((x - 235) * 1.1, (z - 32) * 0.7) - 34,
                np.hypot((x + 159) * 0.83, (z - 251) * 1.15) - 30,
            ]
        )
        + noise(11) * 1.04
    )
    pad = np.full(x.shape, 1e3)
    for a, b, c, d in FIELD_BOUNDS:
        pad = np.minimum(
            pad, np.hypot(np.maximum(0, np.maximum(a - x, x - c)), np.maximum(0, np.maximum(b - z, z - d)))
        )
    shore = np.maximum(shore, 18 - pad)
    t = soft((shore + 3) / 25)
    h = h * t + np.clip(shore * 0.29, -3, 6) * (1 - t)
    f = soft((np.hypot(x * 0.64, z - SPAWN_Z) - 15) / 63)
    h = (1 - f) * (9.5 + (z - SPAWN_Z) * 0.046 + np.sin(x / 22) * 0.5) + h * f
    for u, v, a, b, _ in HUTS:
        center = h[round(v / DELTA + SIDE // 2), round(u / DELTA + SIDE // 2)]
        t = soft(np.hypot(np.maximum(0, abs(x - u) - a), np.maximum(0, abs(z - v) - b)) / 4)
        h = h * t + center * (1 - t)
    wear = soft((5.3 - abs(pad - 2.65)) / 4.1) * 0.82
    wear = np.maximum(wear, soft((8 - np.abs(z - 135)) / 4) * soft((66 - np.abs(x)) / 12))
    wear = np.maximum(wear, soft((3.7 - np.abs(x + 56)) / 2.8))
    wear = np.maximum(wear, soft((3.4 - np.abs(z - 15)) / 2))
    wear = np.maximum(wear, soft((5 - shore) / 4))
    wear = np.clip(wear * soft((pad + 0.32) / 1.36) + noise(7) * 0.048, 0, 1)
    return np.rint(h * 16).astype("<i2").tobytes() + np.rint(wear * 255).astype("u1").tobytes()


if __name__ == "__main__":
    (ROOT / "server/app/game/harvest_land.bin").write_bytes(make())
