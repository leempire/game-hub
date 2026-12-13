"""追风列岛。四米采样，下切海崖、海蚀石柱和岸边草坡。"""

from pathlib import Path
import numpy as np
from scipy.ndimage import map_coordinates

# 巢址与海拔；山体半径与海崖位置另设，方便在边缘起飞。
PADS = [(-96, 204, 54), (-316, -72, 74), (244, -240, 96), (320, 140, 79), (-100, -420, 116), (-386, 364, 57)]


def make(seed=79416):
    z, x = np.mgrid[-768:769:4, -768:769:4]
    rng = np.random.default_rng(seed)

    def noise(size):
        n = int(np.ceil(1536 / size)) + 6
        grid = rng.normal(size=(n, n))
        return map_coordinates(grid, [(z + 768) / size + 2, (x + 768) / size + 2], order=3)

    def soft(t):
        u = np.clip(t, 0, 1)
        return u * u * (3 - 2 * u)

    s = noise(58) * 0.067 + noise(18) * 0.053 + noise(8) * 0.022
    rock = noise(32) * 2.6 + noise(13) * 1.38 + noise(7) * 0.39
    h = -16 + noise(166) * 3
    for cx, cz, a, b, alt, skew in [
        (-105, 278, 138, 110, 58, 0.21),
        (-316, -155, 139, 124, 82, -0.31),
        (298, -272, 157, 142, 98, 0.18),
        (382, 158, 131, 95, 76, -0.35),
        (-78, -470, 166, 104, 114, 0.23),
        (-390, 421, 126, 102, 60, -0.13),
        (84, 402, 198, 120, 34, 0.46),
        (450, -478, 125, 210, 133, 0.53),
        (-506, 90, 88, 188, 105, -0.16),
        (-663, 477, 74, 278, 154, 0.12),
        (-514, -552, 228, 98, 126, 0.5),
        (594, 552, 212, 134, 105, 0.43),
        (-117, -24, 65, 47, 33, 0.27),
        (94, 42, 57, 81, 46, 0.32),
        (44, -177, 44, 71, 39, -0.61),
        (-256, 233, 48, 41, 21, 0.05),
    ]:
        t = np.hypot((x - cx + (z - cz) * skew) / a, (z - cz) / b) + s
        cap = soft((1.04 - t) * 5.6)
        shoulder = soft((1.48 - t) * 1.5)
        top = alt * (0.69 * cap + 0.31 * shoulder) + rock - 7 + 4 * np.sin((x + z * 0.2) / 28)
        h = np.maximum(h, top)
    for _ in range(72):
        cx, cz = rng.uniform(-664, 664, size=2)
        if any(np.hypot(cx - u, cz - v) < 113 for u, v, _ in PADS):
            continue
        a = rng.uniform(11, 33)
        t = np.hypot((x - cx) / a, (z - cz) / (a * 0.81)) + s
        h = np.maximum(h, rng.uniform(18, 74) * soft((1.18 - t) * 1.8) - 7 + rock * 0.68)
    for cx, cz, alt in PADS:
        t = np.hypot(x - cx, z - cz)
        f = soft((39 - t) / 29)
        h = h * (1 - f) + (alt + 0.044 * (z - cz)) * f
    # 留出首个俯冲航道，海面后是低矮的礁石。
    lane = soft((51 - abs(x + 96)) / 28) * soft((198 - z) / 29) * soft((z - 73) / 26)
    h = h * (1 - lane) + np.minimum(h, -5) * lane
    gravel = np.maximum(
        1 - soft((h - 0.2) / 6), soft((noise(69) * 0.45 + noise(17) * 0.28 - 0.44) / 0.96) * 0.77
    )
    return np.rint(h * 16).astype("<i2").tobytes() + np.rint(gravel * 255).astype("u1").tobytes()


if __name__ == "__main__":
    (Path(__file__).resolve().parents[1] / "server/app/game/wild_falcon_land.bin").write_bytes(make())
