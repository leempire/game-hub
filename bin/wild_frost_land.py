"""云脊雪岭。三米连续地表，在可行走山脊上加刻跃台和平缓落区。"""

from pathlib import Path
import numpy as np
from scipy.ndimage import map_coordinates


def make(seed=2159):
    rng = np.random.default_rng(seed)
    z, x = np.mgrid[-576:577:3, -576:577:3]

    def noise(scale):
        size = int(np.ceil(1152 / scale)) + 7
        return map_coordinates(
            rng.normal(size=(size, size)), [(z + 576) / scale + 3, (x + 576) / scale + 3], order=3
        )

    def smooth(a):
        t = np.clip(a, 0, 1)
        return t * t * (3 - 2 * t)

    def mix(a, b, q):
        return a + (b - a) * q

    def sample(a, u, v):
        return a[(v + 576) // 3, (u + 576) // 3]

    # 冰川按南北向切开两座山脊。近岸留出便于绕行的缓坡，远景沿山脊分枝。
    river = 50 + np.sin((z + 130) / 101) * 46 + np.sin(z / 42) * 16 + noise(54) * 4.7
    bank = (
        np.minimum.reduce(
            [
                abs(x - river) - 8,
                np.hypot((x - 40) * 0.94, (z + 13) * 0.74) - 67,
                np.hypot((x + 12) * 1.13, (z - 288) * 0.86) - 40,
            ]
        )
        + noise(16) * 1.25
    )
    deformed = noise(33) * 0.07 + noise(15) * 0.025 + noise(74) * 0.083
    h = (
        13
        + np.maximum(bank, 0) * 0.20
        + noise(92) * 6.5
        + noise(41) * 3.2
        + noise(21) * 1.44
        + noise(8) * 0.45
    )
    for u, v, w, d, y in [
        (-339, -287, 145, 230, 141),
        (-185, -361, 137, 210, 82),
        (-119, -130, 81, 138, 57),
        (-430, 75, 200, 190, 139),
        (-204, 242, 115, 110, 61),
        (-196, 448, 115, 170, 170),
        (331, -361, 183, 240, 168),
        (148, -322, 89, 179, 89),
        (221, -99, 98, 131, 73),
        (366, 80, 206, 152, 93),
        (251, 346, 111, 178, 105),
        (-48, 219, 150, 139, 35),
        (25, -465, 228, 110, 228),
        (-54, -232, 39, 92, 61),
        (-323, 249, 71, 95, 116),
    ]:
        q = np.hypot((x - u) / w, (z - v) / d) + deformed
        h += y * (np.maximum(0, 1 - q * 0.83) ** 1.25 + 0.24 * smooth((1.07 - q) / 0.3))
    edge = smooth((np.maximum(abs(x), abs(z)) - 441) / 122)
    h += edge * (238 + noise(52) * 65)
    h += (abs(noise(29)) * 5.9 + abs(noise(15)) * 3.4 + abs(noise(7)) * 1.65) * smooth((h - 44) / 129)
    h = mix(0.5 + np.maximum(-42, bank) * 0.31 + noise(7) * 0.16, np.maximum(6, h), smooth(bank / 41))
    # 起步地面上方是清晰的下坡视野。每个巢穴外有两块高度递增的观察岩台。
    pads = [(-60, 216), (-261, 75), (228, 120), (-180, -213), (189, -225), (99, 333)]
    pairs = [
        ((-48, 207), (-36, 198)),
        ((-276, 69), (-288, 60)),
        ((240, 111), (252, 102)),
        ((-192, -222), (-204, -231)),
        ((201, -234), (213, -243)),
        ((114, 330), (129, 327)),
    ]
    track = np.maximum(0.12, 1 - smooth(bank / 22))
    for i, ((a, b), pair) in enumerate(zip(pads, pairs)):
        dist = np.hypot(x - a, z - b)
        level = max(24, sample(h, a, b))
        dy = (z - b) * 0.059 + noise(14) * 0.28
        if i == 0:
            dy -= 4.4 * smooth((b - z - 2) / 10)
        h = mix(h, level + dy, smooth((55 - dist) / 30))
        track = np.maximum(track, smooth((10 - dist + noise(5)) / 7))
        for k, (u, v) in enumerate(pair):
            r = np.hypot(x - u, z - v)
            h = mix(h, level + 4.8 + k * 4.4, smooth((11.0 - r + noise(6) * 0.32) / 7.9))
            track = np.maximum(track, smooth((7 - r) / 4))
    return np.rint(h * 16).astype("<i2").tobytes() + np.rint(track * 255).astype("u1").tobytes()


if __name__ == "__main__":
    (Path(__file__).resolve().parents[1] / "server/app/game/wild_frost_land.bin").write_bytes(make())
