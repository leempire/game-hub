"""振翅声、下掠气鸣、山风与金雕联络声。与原有林地音色使用同一采样率。"""

from pathlib import Path
import numpy as np
import ridge_audio as base
from ridge_audio import RATE, TAU, time, band, env, write


def cry():
    t = time(2.08)
    voice = np.zeros_like(t)
    grit = band(t, 1100, 4200)
    for start, length, pitch, level in [
        (0, 0.72, 1870, 1),
        (0.84, 0.23, 1780, 0.77),
        (1.25, 0.29, 1680, 0.64),
    ]:
        q = (t - start) / length
        f = np.interp(q, [0, 0.16, 0.56, 0.72, 1], [0.56, 1, 0.91, 0.95, 0.58]) * pitch
        phase = (
            TAU * np.cumsum(f * (1 + 0.012 * np.sin(59 * t) + 0.019 * np.sin(105 * t) + grit * 0.027)) / RATE
        )
        tone = (
            np.sin(phase + 0.26 * np.sin(186 * t))
            + 0.301 * np.sin(phase * 2.02)
            + 0.097 * np.sin(phase * 3.07)
        )
        voice += (tone + 0.154 * grit) * np.interp(q, [0, 0.08, 0.5, 0.84, 1], [0, 1, 0.72, 0.59, 0]) * level
    for sec, weight in [(0.145, 0.13), (0.314, 0.046)]:
        i = round(sec * RATE)
        voice[i:] += weight * voice[:-i]
    write("eagle", voice)


def wind():
    t = time(6)
    swell = 1 + 0.27 * np.cos(TAU * t / 6) + 0.18 * np.sin(TAU * t * 3 / 6)
    write("draft", swell * (band(t, 45, 186) + 0.28 * band(t, 176, 950)) + 0.051 * band(t, 750, 3740))
    t = time(0.543)
    whoosh = band(t, 57, 437) * env(t, 0.002, 0.051, 0.088) + 0.27 * band(t, 354, 1660) * env(
        t, 0.26, 0.017, 0.063
    )
    whoosh += 0.08 * band(t, 1724, 5091) * env(t, 0.125, 0.029, 0.078)
    write("sweep", whoosh * np.minimum(1, t[::-1] * 50))
    t = time(1.32)
    whistle = np.sin(TAU * np.cumsum(213 + 266 * t + 7 * np.sin(18 * t)) / RATE)
    air = 0.42 * band(t, 58, 416) + 0.35 * band(t, 500, 2702) + 0.14 * whistle
    write("swoop", air * np.interp(t, [0, 0.31, 0.84, 1.24, 1.32], [0, 0.4, 1, 0.08, 0]))


if __name__ == "__main__":
    base.DEST = Path(__file__).resolve().parents[1] / "app" / "assets" / "wild"
    base.DEST.mkdir(parents=True, exist_ok=True)
    cry()
    wind()
