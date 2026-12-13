"""风蚀台地的离线地形。四米网格，地表按十六分之一米存放。"""

from pathlib import Path

import numpy as np
from scipy.ndimage import map_coordinates


def make(seed=96532):
    z, x = np.mgrid[-768:769:4, -768:769:4]
    rng = np.random.default_rng(seed)

    def noise(size):
        n = int(np.ceil(1536 / size)) + 6
        q = rng.normal(size=(n, n))
        return map_coordinates(q, [(z + 768) / size + 2, (x + 768) / size + 2], order=3)

    def soft(value):
        q = np.clip(value, 0, 1)
        return q * q * (3 - 2 * q)

    def table(cx, cz, a, b, top):
        d = np.hypot((x - cx) / a, (z - cz) / b) + wind
        return top * (0.43 * soft((1.38 - d) * 1.37) + 0.57 * soft((0.91 - d) * 5.3))

    # 石台边缘留出切口，河床在两条山脉之间蜿蜒。远处山壁的高度覆盖正常镜头。
    wind = noise(63) * 0.073 + noise(18) * 0.041 + noise(9) * 0.017
    bend = 86 + 78 * np.sin((z + 156) / 98) + 47 * np.sin(z / 59) + 16 * np.cos(z / 24)
    shore = (
        np.minimum.reduce(
            [
                abs(x - bend) - (16 + 6 * np.sin(z / 29)),
                np.hypot((x - 48) * 1.2, (z - 29) * 0.75) - 67,
                np.hypot((x + 16) * 0.71, (z + 341) * 1.14) - 77,
                np.hypot((x - 67) * 1.17, (z - 453) * 0.8) - 103,
            ]
        )
        + noise(17) * 2.6
        + noise(9) * 0.84
    )
    grass = noise(124) * 5.8 + noise(53) * 3 + noise(21) * 1.31 + noise(9) * 0.37
    h = 10 + 0.036 * np.maximum(shore, 0) + grass
    for mesa in [
        (-301, -281, 164, 216, 111),
        (-398, 22, 177, 96, 56),
        (-215, -378, 160, 111, 81),
        (-96, 300, 120, 118, 37),
        (-424, 374, 142, 111, 114),
        (-16, -158, 92, 85, 47),
        (330, -368, 166, 180, 117),
        (278, 91, 105, 115, 72),
        (486, 86, 100, 236, 89),
        (452, 381, 178, 124, 105),
        (-350, 212, 68, 48, 49),
        (284, 284, 84, 74, 45),
        (452, -157, 76, 57, 85),
        (-457, -455, 134, 81, 47),
    ]:
        h += table(*mesa)
    h += soft((np.maximum(abs(x), abs(z)) - 545) / 216) * (238 + noise(70) * 41)
    crags = soft((h - 30) / 84)
    h += crags * (np.abs(noise(29)) * 7 + np.abs(noise(12)) * 5 + np.abs(noise(6)) * 1.6)
    dry = soft(shore / 65)
    h = dry * np.maximum(h, 4) + (1 - dry) * (0.17 + 0.178 * np.maximum(shore, -54) + noise(9) * 0.27)
    # 开场上方留出清晰视线。第一处岩巢正前方是一条下坡草甸，玩家可直接小角度俯冲。
    t = soft((np.hypot((x + 92) * 1.32, z - 190) - 43) / 49)
    ledge = 8.4 + 29 * np.clip((z - 178) / 36, 0, 1) + 0.026 * (z - 190) + noise(17) * 0.36
    h = h * t + ledge * (1 - t)
    dust = np.maximum(soft((noise(66) * 0.49 + noise(26) * 0.25 - 0.46) / 0.88) * 0.64, 1 - soft(shore / 8))
    for a, b in [(-92, 214), (-308, -246), (327, -331), (287, 92), (427, 382), (-407, 365)]:
        d = np.hypot(x - a, z - b)
        level = h[round((b + 768) / 4), round((a + 768) / 4)]
        pad = soft((4.3 - d) / 2.7) if a == -92 else soft((17 - d) / 10)
        h = h * (1 - pad) + (level + 0.018 * (z - b)) * pad
        dust = np.maximum(dust, soft((9 - d + noise(7)) / 6))
    return np.rint(h * 16).astype("<i2").tobytes() + np.rint(dust * 255).astype("u1").tobytes()


if __name__ == "__main__":
    (Path(__file__).resolve().parents[1] / "server/app/game/wild_sky_land.bin").write_bytes(make())
