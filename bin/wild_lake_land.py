"""碧流湖。两米一格，以十六分之一米量化。最末通道为湖底砾石遮罩。"""

from pathlib import Path

import numpy as np
from scipy.ndimage import map_coordinates


def make(seed=41288):
    z, x = np.mgrid[-384:385:2, -384:385:2]
    rng = np.random.default_rng(seed)

    def noise(step):
        n = int(np.ceil(768 / step)) + 6
        q = rng.normal(size=(n, n))
        return map_coordinates(q, [(z + 384) / step + 2, (x + 384) / step + 2], order=3)

    def soft(v):
        t = np.clip(v, 0, 1)
        return t * t * (3 - 2 * t)

    def distance(a, b, w, d):
        return np.hypot((x - a) / w, (z - b) / d)

    # 一条狭长的冷水槽穿过湖心，两条浅湾分列南北。河道与岛岸自然衔接。
    bend = 34 * np.sin(z * 0.017) - 18 * np.cos(z * 0.033)
    rim = np.minimum.reduce(
        [
            distance(-20, 25, 231, 246),
            distance(-167, -127, 122, 135),
            distance(151, -153, 123, 122),
            distance(155, 116, 112, 98),
            distance(-179, 145, 93, 76),
            distance(27, -233, 78, 74),
        ]
    )
    slope = 0.045 * noise(52) + 0.023 * noise(20) + 0.011 * noise(7)
    bank = rim + slope
    valley = -5.5 - 5.8 * soft((1 - bank) * 2.3)
    valley -= 12.5 * soft(1.0 - np.abs(x - bend) / 73) * soft((230.0 - np.abs(z + 44)) / 129)
    valley -= 6.3 * soft(1 - distance(-165, -128, 122, 120))
    valley += noise(38) * 1.4 + noise(15) * 0.59 + noise(6) * 0.23 + noise(3) * 0.10
    h = valley + 9 * soft((bank - 0.83) / 0.23)
    h += soft((bank - 1.0) / 0.38) * (48 + noise(62) * 11 + noise(27) * 5 + noise(8) * 1.5)
    for a, b, w, d, peak in [
        (-79, 91, 56, 37, 29),
        (127, 21, 38, 53, 40),
        (-137, -46, 46, 29, 28),
        (44, -123, 26, 43, 42),
        (102, 147, 29, 20, 14),
        (-190, -186, 35, 24, 13),
        (-42, -217, 24, 16, 19),
        (-186, 134, 26, 14, 11),
    ]:
        edge = distance(a, b, w, d) + slope * 1.43
        h += (peak + 8.0) * soft((1.37 - edge) / 1.14)
    h += np.maximum(0, np.maximum(abs(x), abs(z)) - 302) * 0.93
    h += (noise(11) * 1.6 + noise(5) * 0.9) * soft(h / 9)
    # 出发处由砂洲向鱼群逐渐加深，第一段可以在浅水里换气、追鱼和采贝。
    ramp = -3.7 + 0.081 * (z - 202) + noise(7) * 0.28 + 0.005 * x * x
    a = soft((1.42 - distance(0, 201, 24, 23)) / 0.85)
    h = h * (1 - a) + ramp * a
    gravel = soft(0.43 + noise(21) * 0.41 + noise(7) * 0.22 + noise(3) * 0.1)
    return np.rint(h * 16).astype("<i2").tobytes() + np.rint(255 * gravel).astype("u1").tobytes()


if __name__ == "__main__":
    (Path(__file__).resolve().parents[1] / "server/app/game/wild_lake_land.bin").write_bytes(make())
