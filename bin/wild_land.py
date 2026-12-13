"""离线生成河谷。高度、裸土按 landscape 与 Valley 使用的格网存放。"""
from pathlib import Path
import numpy as np
from scipy.ndimage import map_coordinates


def make(seed=6253):
    z, x = np.mgrid[-576:577:3, -576:577:3]
    rng = np.random.default_rng(seed)

    def noise(m):
        n = int(np.ceil(1152 / m)) + 6
        return map_coordinates(rng.normal(size=(n, n)), [(z + 576) / m + 2, (x + 576) / m + 2], order=3)

    def soft(t):
        u = np.clip(t, 0, 1)
        return u * u * (3 - 2 * u)

    def ridge(a, b, u, v, h):
        r = np.hypot((x-a)/u, (z-b)/v)
        return h * np.maximum(1 - r, 0) ** 1.48

    # 两个水面由弯曲的河道相连，浅滩留给陆地动物，深槽能够游动。
    s = z + 16
    axis = 49*np.sin(s/74) + 26*np.sin(s/39) + 24
    shore = np.minimum.reduce([
        abs(x-axis) - (13.7 + 5*np.cos(s/49) + 3*np.sin(s/11)),
        np.hypot((x-83)*.79, (z+48)*.69)-84,
        np.hypot((x-38)*.74, (z-117)*1.2)-60,
        np.hypot((x+35)*.81, (z+278)*.66)-29,
    ]) + noise(22)*2.7 + noise(6)*.36
    near = soft(shore/72)
    g = noise(110)*5.5 + noise(59)*4.1 + noise(26)*1.4 + noise(12)*.29 + noise(6)*.12
    h = 5.2 + np.maximum(.08*shore, 2.) + g
    h += ridge(-284, -311, 319, 316, 156) + ridge(320, -375, 245, 280, 111)
    h += ridge(-121, -415, 163, 270, 151) + ridge(429, 43, 217, 310, 109)
    h += ridge(-411, 201, 203, 216, 72) + ridge(272, 335, 222, 131, 38)
    h += soft((np.maximum(abs(x), abs(z))-375)/201) * (92 + 28*noise(91))
    h += (abs(noise(44))*11.5 + np.abs(noise(17))*5.3 + np.abs(noise(8))*2)*soft((h-29)/61)
    flat = (.56+np.maximum(shore,-46)*.195) + noise(6)*.184
    h = flat*(1-near) + np.maximum(3, h)*near
    # 出生林缘缓坡，保留河道和远山的视差。
    t = soft((np.hypot((x+72)*1.23, z-177)-20)/44)
    h = h*t + (8.4+(z-185)*.117 + .023*(x+72)+noise(14)*.197)*(1-t)
    # 裸土集中在河床、山脊和巢边，不绘制人工步道。
    wear = soft((noise(32)*.56+noise(9)*.28-.55)/1.05)*.67
    for a, b in [(-72, 185), (-226, 44), (232, 68), (-242, -238), (185, -244), (227, 303)]:
        wear = np.maximum(wear, soft((6+noise(5)*.42 - np.hypot(x-a, z-b))/4.3))
    wear = np.maximum(wear, 1-soft((shore-2.5)/6))
    return np.rint(h*16).astype('<i2').tobytes() + np.rint(wear*255).astype('u1').tobytes()


if __name__ == '__main__':
    (Path(__file__).resolve().parents[1]/'server/app/game/wild_land.bin').write_bytes(make())
