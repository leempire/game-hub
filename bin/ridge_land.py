"""离线烘焙雾岭行记的地形。仅再生成时需要 numpy、scipy，服务端只读原始网格。

以三米为一格。小端有符号 16 位高程（1/16 米），随后是同尺寸的 8 位步道覆盖率。
种子、道路和营地一并固定，保证旧行程在重新载入时落在同一位置。
"""
from pathlib import Path
import numpy as np
from scipy.ndimage import map_coordinates

N = 385
z, x = np.mgrid[-576:577:3, -576:577:3]
rng = np.random.default_rng(173)


def noise(m):
    n = int(np.ceil(1152 / m)) + 5
    return map_coordinates(rng.standard_normal((n, n)), [(z + 576) / m + 2, (x + 576) / m + 2], order=3)


def ramp(t):
    a = np.clip(t, 0, 1)
    return a * a * (3 - 2 * a)


def curve(cx, cz, rx, rz):
    return np.hypot((x - cx) / rx, (z - cz) / rz)


def flatten(h, cx, cz, r, target):
    return target + (h - target) * ramp((np.hypot(x - cx, z - cz) - r) / (r + 6))


def road(waypoints, width=3.8):
    r = np.full(x.shape, 1e6)
    for (x0, z0), (x1, z1) in zip(waypoints, waypoints[1:]):
        dx, dz = x1 - x0, z1 - z0
        t = np.clip(((x - x0) * dx + (z - z0) * dz) / (dx ** 2 + dz ** 2), 0, 1)
        r = np.minimum(r, np.hypot(x - x0 - t * dx, z - z0 - t * dz))
    return ramp((width + 1.5 - r) / 4.2)


def build():
    # 湖岸高程连续，风化山脊用多尺度脊状噪声。北峰背光侧有更陡的侵蚀沟。
    broad, low, medium, fine, grit = (noise(k) for k in [105, 47, 23, 9, 4])
    shore = np.hypot(x * .93, z) - 146 + 10 * broad + 4 * low + 1.5 * medium
    shore += 13 * ramp((60 - abs(z)) / 60) * (x > 0)
    shore -= 25 * ramp((85 - abs(z + 39)) / 85) * (x < 0)
    shore += (z - 147 - shore) * ramp((72 - np.hypot(x, z - 168)) / 42)
    h = np.clip(shore * .235, -19, 13) + .6 * ramp((shore - 10) / 35) * low
    h += ramp((shore - 32) / 155) * (17 + 7 * broad + 5 * low + 2 * medium)
    rugged = ramp((shore - 225) / 188)
    h += rugged * (63 + 24 * broad)
    peaks = [
        (-104, -373, 176, 164, 216), (-212, -398, 129, 161, 124),
        (102, -474, 224, 206, 148), (325, -286, 195, 178, 156),
        (415, -73, 153, 163, 95), (357, 262, 204, 177, 74),
        (-349, -72, 163, 205, 124), (-447, 116, 183, 133, 102),
        (-149, 452, 201, 209, 112), (192, 510, 162, 162, 106),
        (-346, 393, 166, 209, 85),
    ]
    ridge = np.zeros_like(h)
    for cx, cz, rx, rz, height in peaks:
        d = curve(cx, cz, rx, rz)
        ridge = np.maximum(ridge, height * np.maximum(0, 1 - d) ** 1.3)
    rough = np.maximum(rugged, ramp((ridge + 4) / 54))
    accent = 16 * (0.7 - abs(low)) + 8 * (0.7 - abs(medium)) + 4 * (0.7 - abs(fine)) + 2 * grit
    h += ridge + rough * accent
    h += (1 - rough) * (1.15 * medium + .38 * fine + .18 * grit)
    # 湖中小岛、桥头和瀑布。瀑布后方高台延伸到山坡，谷底流向大湖。
    island = np.hypot((x - 53) * .76, z - 14) + 2 * medium + fine
    h = np.maximum(h, 8.6 - island * .42 + .5 * low)
    d = abs(z + 39)
    west = ramp((-x - 172) / 34) * ramp((x + 306) / 32) * ramp((81 - d) / 52)
    ledge = ramp((-x - 225 + .11 * d) / 9)
    h = h * (1 - west) + west * (1.6 + 30 * ledge + (2 * medium + fine + 7) * ramp((d - 8) / 24))
    h = flatten(h, -219, -39, 8, 1.55)
    h = flatten(h, 161, 42, 11, 1.4)
    h = flatten(h, 91, -212, 17, 14)
    h = flatten(h, -260, 246, 12, 37)
    h = flatten(h, 338, 246, 12, 102)
    h = flatten(h, -104, -373, 7, 227)
    h = flatten(h, 53, 14, 6, 7.5)
    # 出生坡的望湖视线开阔。留出平坦的营房地基和一条向水边延伸的步道。
    landing = ramp((73 - np.hypot(x, z - 194)) / 44)
    h = h * (1 - landing) + (10.4 + .171 * (z - 194) + .12 * fine + .04 * grit) * landing
    h = flatten(h, 12, 197, 6, 10.9)
    trail = road([(0, 156), (2, 171), (-1, 185), (0, 194), (4, 201), (14, 205),
                  (26, 198), (37, 186), (53, 178), (61, 166), (82, 159), (95, 145),
                  (118, 137), (133, 111), (149, 97), (159, 73), (161, 42), (176, 18),
                  (180, -1), (188, -35), (173, -74), (154, -101), (160, -126),
                  (146, -148), (106, -171), (91, -194), (91, -212),
                  (62, -222), (48, -211), (19, -203), (-4, -177), (-29, -172),
                  (-58, -178), (-112, -148), (-133, -126), (-171, -114), (-201, -79),
                  (-207, -47), (-219, -39), (-212, -15), (-217, 33), (-193, 77),
                  (-175, 113), (-142, 143), (-116, 152), (-94, 178), (-60, 176),
                  (-39, 185), (-29, 195), (-11, 201), (0, 194)])
    for line in [
        [(-175, 113), (-216, 161), (-221, 187), (-251, 215), (-260, 246),
         (-233, 252), (-206, 233), (-149, 219), (-124, 186), (-94, 178)],
        [(61, 166), (105, 183), (153, 178), (183, 202), (196, 238), (251, 227),
         (265, 241), (299, 236), (321, 255), (338, 246)],
        [(-58, -178), (-36, -217), (-73, -243), (-63, -262), (-112, -281),
         (-134, -302), (-82, -325), (-117, -349), (-104, -373)],
    ]:
        trail = np.maximum(trail, road(line, 2.9))
    return (np.rint(h * 16).astype('<i2').tobytes()
            + np.rint(trail * 255).astype('u1').tobytes())


if __name__ == '__main__':
    path = Path(__file__).resolve().parents[1] / 'server' / 'app' / 'game' / 'ridge_land.bin'
    path.write_bytes(build())
    print(path.name, path.stat().st_size, 'bytes')
