"""烘焙雾岭六地的外围山系、天空遮蔽和日照。只在更换素材时执行。

用 python bin/ridge_vistas.py --cache <地形缓存目录> [目的地...]。
程序只读取原本的行走数据。输入高程来自 AWS Terrain Tiles 的 Skadi，
SRTM data courtesy of the U.S. Geological Survey. 详见游戏设计/雾岭行记/增强调研.md。
"""

import argparse
import base64
import gzip
import hashlib
import json
import math
from pathlib import Path
from urllib.request import urlopen

import numpy as np
from numba import njit, prange
from scipy.ndimage import gaussian_filter, map_coordinates

ROOT = Path(__file__).resolve().parents[1] / 'server/app/game'
HASHES = {
    'N28E086': '492bbef252dc022aa91d7a80d0f1bd913c69b86cc57157e251f77549f1260f0c',
    'N48E087': '7c80a19307a11e4f591bf6784cbb822556b4716de305cb5cb167750ee91cd466',
    'N28E090': 'f426200d916feff0df77f272808c83d8adc96ef0b71f6437839dab354e738af6',
    'N25E110': '040c541293ce0a51fb245ada4a4eba59054f728a4644d9ebd025c9fa13f39748',
    'N29E110': 'd0cc9594a81a650f054768d75fb78f60df531df1187285b29df7826f5a6c2696',
}
# 游戏缩景的视角。坐标取自一度栅格内的像素，山地会按构图旋转并压缩高度。
SAMPLES = {
    # 栅格名、取样中心、取样比例、方位、谷底、纵向比例
    'songhu': ('N28E086', 2440, 2790, 0.38, 3.29, 5090, 0.126),
    'kanas': ('N48E087', 1488, 1740, 0.375, -0.135, 1170, 0.182),
    'yamdrok': ('N28E090', 2141, 2257, 0.41, 3.21, 4670, 0.184),
    'guilin': ('N25E110', 1668, 2193, 0.84, 0.18, 140, 0.22),
    'wuling': ('N29E110', 2124, 1632, 0.64, 0.24, 310, 0.26),
}
SUN = {
    'songhu': (-0.79, 0.49, 0.37),
    'kanas': (-0.72, 0.46, 0.51),
    'yamdrok': (-0.82, 0.54, 0.34),
    'guilin': (-0.69, 0.47, -0.73),
    'wuling': (-0.81, 0.54, 0.27),
    'dunhuang': (-0.80, 0.41, -0.44),
}
EDGE, EXTRA, STEP = 192, 144, 3
HALF = EDGE + EXTRA
N = 2 * HALF + 1
GROWTH = 0.083
I = np.arange(-HALF, HALF + 1)
AXIS = STEP * I + np.sign(I) * np.maximum(np.abs(I) - EDGE, 0) ** 2 * GROWTH
X, Z = np.meshgrid(AXIS, AXIS)
DIST = np.maximum(np.abs(X), np.abs(Z))
OUTSIDE = DIST > STEP * EDGE


def load_tile(code, directory):
    file = directory / (code + '.hgt.gz')
    if file.is_file():
        blob = file.read_bytes()
    else:
        url = f'https://s3.amazonaws.com/elevation-tiles-prod/skadi/{code[:3]}/{file.name}'
        with urlopen(url, timeout=90) as response:
            blob = response.read()
    if hashlib.sha256(blob).hexdigest() != HASHES[code]:
        raise ValueError(f'{code} 原始数据发生变化，请先核对高程来源和版本')
    if not file.exists():
        directory.mkdir(parents=True, exist_ok=True)
        file.write_bytes(blob)
    return np.frombuffer(gzip.decompress(blob), '>i2').reshape(3601, 3601).astype('f')


def ramp(x):
    s = np.clip(x, 0, 1)
    return s * s * (3 - 2 * s)


def dunes():
    field = 13 + 12 * np.sin(Z / 228)
    for i in range(18):
        t = i * 2.39996
        a = X * math.cos(t) + Z * math.sin(t)
        b = Z * math.cos(t) - X * math.sin(t)
        crest = 786 + (i % 4) * 302 + 134 * np.cos(a / 274 + t) + 29 * np.sin(a / 89 + t)
        d = b - crest
        height = 149 + (i % 6) * 21 + 57 * np.cos(a / 328 + t) + 12 * np.sin(a / 113 + t)
        field = np.maximum(field, height - np.abs(d) * np.where(d < 0, 0.59, 0.236))
    return field


def terrain(area, cache):
    with gzip.open(ROOT / 'ridge_maps' / (area + '.land')) as raw:
        pack = json.load(raw)
    inside = np.frombuffer(base64.b64decode(pack['land']), '<i2', count=385**2).reshape(385, 385) / 16.0
    if area == 'dunhuang':
        outer = dunes()
    else:
        name, cx, cz, density, heading, floor, vertical = SAMPLES[area]
        tile = load_tile(name, cache)
        lat = int(name[1:3]) + 0.5
        s, c = math.sin(heading), math.cos(heading)
        a = cx + density * (X * c - Z * s) / math.cos(math.radians(lat))
        b = cz + density * (Z * c + X * s)
        samples = map_coordinates(tile, [b, a], order=1, mode='reflect')
        # 远方山系依次退出盆地，避免同一圈的山峰全顶在近岸。
        outer = 31 + (samples - floor) * vertical
        if area in ('guilin', 'wuling'):
            outer += 53 * ramp((DIST - 720) / 1430)
        else:
            outer += 121 * ramp((DIST - 1000) / 1330)
        outer = np.maximum(9, outer)
    full = np.pad(inside, EXTRA, mode='edge')
    # 原始可玩区域不动。约六十米宽的接缝压平网格边缘的拉伸。
    outside = DIST - STEP * EDGE
    smooth = gaussian_filter(full, 6)
    blend = full + (smooth - full) * ramp(outside / 91)
    full = blend + (outer - blend) * ramp(outside / 228)
    assert np.array_equal(full[EXTRA:-EXTRA, EXTRA:-EXTRA], inside)
    return np.rint(full * 16) / 16


@njit
def address(p):
    # 与客户端坐标展开相同。通过二次方程还原非均匀网格下标。
    d = abs(p) - EDGE * STEP
    if d <= 0:
        return HALF + p / STEP
    t = (math.sqrt(STEP**2 + 4 * GROWTH * d) - STEP) / (2 * GROWTH)
    return HALF + math.copysign(EDGE + t, p)


@njit
def sample(grid, x, z):
    u = address(x)
    v = address(z)
    i, j = math.floor(u), math.floor(v)
    if i < 0 or j < 0 or i >= N - 1 or j >= N - 1:
        return -32768.0
    a, b = u - i, v - j
    return (1 - b) * ((1 - a) * grid[j, i] + a * grid[j, i + 1]) + b * (
        (1 - a) * grid[j + 1, i] + a * grid[j + 1, i + 1]
    )


@njit(parallel=True)
def lighting(grid, axis, sun):
    result = np.zeros((N, N, 2), dtype=np.float32)
    for j in prange(N):
        z = axis[j]
        for i in range(N):
            x = axis[i]
            h = grid[j, i]
            exposure = 1.0
            for k in range(12):
                theta = (k + 0.31) * math.pi / 6
                a, b = math.cos(theta), math.sin(theta)
                horizon = 0.0
                distance = 5.0
                for _ in range(11):
                    y = sample(grid, x + a * distance, z + b * distance)
                    horizon = max(horizon, (y - h - 0.54) / distance)
                    distance *= 1.63
                exposure -= min(0.97, horizon * horizon / (1 + horizon * horizon)) / 12
            # 只记录山体对天空和太阳的遮蔽。法线明暗交由实时材质计算。
            obstruction = -1.0
            d = 6.0
            for _ in range(78):
                y = sample(grid, x + sun[0] * d, z + sun[2] * d)
                obstruction = max(obstruction, (y - h - 1.4) / d - sun[1])
                if obstruction > 0.19 or d >= 2150:
                    break
                d = d * 1.054 + 2.5
            result[j, i, 0] = exposure
            result[j, i, 1] = min(1.0, max(0.0, 0.5 - obstruction * 13.0))
    return result


def encode(data):
    return base64.b64encode(data.tobytes()).decode('ascii')


def bake(area, cache):
    h = terrain(area, cache)
    sun = np.array(SUN[area])
    sun /= np.linalg.norm(sun)
    light = lighting(h, AXIS, sun)
    # 阴影与天光各保留 32 级，防止高频自阴影引起黑点。
    levels = np.rint(gaussian_filter(light, (0.67, 0.67, 0)) * 31).astype('u1')
    delta = np.diff(np.rint(h[OUTSIDE] * 16).astype('<i2'), prepend=0).astype('<i2')
    result = {
        'version': 1,
        'extra': EXTRA,
        'growth': GROWTH,
        'sun': list(sun),
        'elevations': encode(delta),
        'light': encode(levels),
    }
    payload = json.dumps(result, separators=(',', ':')).encode()
    assert len(payload) < 2**21
    binary = gzip.compress(payload, compresslevel=9, mtime=0)
    directory = ROOT / 'ridge_vistas'
    directory.mkdir(exist_ok=True)
    (directory / (area + '.land')).write_bytes(binary)
    print(area, len(binary), round(float(h.max())), round(float(light[:, :, 1].mean()), 2), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('areas', nargs='*')
    parser.add_argument('--cache', type=Path, required=True, help='Skadi 高程缓存目录')
    args = parser.parse_args()
    for name in args.areas or SUN.keys():
        bake(name, args.cache)
