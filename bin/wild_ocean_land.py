"""北岬鲸湾。每三米一格，海床、外海岬角及冰蚀水道共享高度场。"""

from pathlib import Path
import numpy as np
from scipy.ndimage import map_coordinates


def make(seed=1802):
    z, x = np.mgrid[-720:721:3, -720:721:3]
    rng = np.random.default_rng(seed)

    def noise(step):
        dim = int(np.ceil(1344 / step)) + 7
        cells = rng.normal(size=(dim, dim))
        return map_coordinates(cells, [(z + 672) / step + 2, (x + 672) / step + 2], order=3)

    def ease(v):
        a = np.clip(v, 0, 1)
        return a * a * (3 - 2 * a)

    big, mid, small = noise(114), noise(37), noise(11)
    ripple = big * 10 + mid * 6 + small * 1.6
    # 北端冰壁、西侧双峰、东部群岛。离岸浅滩逐渐下沉，中央冰蚀谷延伸到出口。
    rim = np.maximum(abs(x) - 484, -z - 479) + ripple + 13 * np.sin(0.014 * z)
    h = -17 + 3.4 * big + 2.8 * mid + small * 0.84
    ch = x - 91 * np.sin(0.009 * z) - 54 * np.sin(0.004 * z + 1.9)
    h -= 45 * np.exp(-((ch / 92) ** 2) - ((z + 110) / 243) ** 2) + 18 * np.exp(
        -((ch / 176) ** 2) - ((z - 10) / 354) ** 2
    )
    h -= 25 * ease((z - 464) / 140)
    h += ease((rim + 38) / 150) * (115 + 42 * np.abs(big) + np.abs(mid) * 17 + small * 5)
    for cx, cz, rx, rz, high in [
        (-268, 181, 74, 121, 79),
        (-299, 43, 87, 102, 93),
        (273, 139, 97, 127, 109),
        (353, 52, 83, 58, 51),
        (-207, -274, 93, 70, 125),
        (189, -251, 79, 133, 85),
        (334, -318, 46, 62, 33),
        (-108, 453, 56, 96, 52),
        (190, 338, 53, 54, 46),
        (-382, -209, 47, 36, 32),
    ]:
        d = np.hypot((x - cx) / rx, (z - cz) / rz) + ripple * 0.009
        h += ease((1.15 - d) / 1.09) * (high + np.abs(mid) * 12 + small * 3.7)
    h += np.maximum(0, np.sin(x * 0.24 + 0.14 * z + big * 1.81)) ** 4 * 0.62
    h += ease((h - 3) / 33) * (np.abs(np.sin(x * 0.106 + z * 0.098 + mid)) * 7 + small * 3)
    grit = np.clip(0.35 + mid * 0.17 + big * 0.14 + small * 0.14, 0, 1)
    return np.rint(h * 16).astype("<i2").tobytes() + np.rint(grit * 255).astype("u1").tobytes()


if __name__ == "__main__":
    (Path(__file__).resolve().parents[1] / "server/app/game/wild_ocean_land.bin").write_bytes(make())
