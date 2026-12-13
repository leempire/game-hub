"""生成原始水下声景、气泡、突进、短鸣和采贝回声。"""

from pathlib import Path
import numpy as np
import ridge_audio as base
from ridge_audio import time, env, band, RATE, TAU, write

rng = np.random.default_rng(65147)


def chirps(t, n, lo, hi):
    signal = np.zeros_like(t)
    for i in range(n):
        start = rng.uniform(0.005, t[-1] - 0.1)
        d = t - start
        pitch = rng.uniform(lo, hi)
        phase = TAU * pitch * d * (1 + 1.9 * d)
        signal += np.sin(phase) * env(t, start, 0.0014, rng.uniform(0.009, 0.037)) * rng.uniform(0.12, 0.87)
    return signal


def sound():
    t = time(7.2)
    bed = band(t, 55, 202) * (0.87 + 0.17 * np.sin(t * 2.6)) + 0.21 * band(t, 160, 634)
    write("lake", bed + chirps(t, 66, 330, 1120) * 0.34)
    t = time(0.94)
    write("bubbles", chirps(t, 16, 390, 1550) + 0.41 * band(t, 80, 617) * env(t, 0.05, 0.04, 0.189))
    t = time(0.65)
    write(
        "surge",
        band(t, 58, 340) * env(t, 0.003, 0.052, 0.16)
        + 0.32 * band(t, 371, 1441) * env(t, 0.062, 0.015, 0.151)
        + 0.22 * chirps(t, 9, 314, 981),
    )
    t = time(1.47)
    pearl = np.zeros_like(t)
    for i, freq in enumerate((665, 999, 1335, 1661)):
        pearl += (np.sin(TAU * t * freq) + 0.37 * np.sin(TAU * t * freq * 2.003)) * env(
            t, i * 0.114, 0.004, 0.25
        )
    write("pearl", pearl + 0.39 * chirps(t, 12, 700, 1700))
    t = time(1.21)
    pitch = np.interp(t, [0, 0.14, 0.32, 0.61, 0.76, 0.88, 1.2], [521, 1315, 961, 845, 743, 1483, 973])
    phase = TAU * np.cumsum(pitch * (1 + 0.072 * np.sin(t * 51))) / RATE
    tone = np.sin(phase) + 0.238 * np.sin(2.017 * phase) + 0.138 * band(t, 410, 1924)
    write("otter", tone * (env(t, 0.01, 0.06, 0.106) + env(t, 0.63, 0.084, 0.12)))


if __name__ == "__main__":
    base.DEST = Path(__file__).resolve().parents[1] / "app" / "assets" / "wild"
    base.DEST.mkdir(exist_ok=True, parents=True)
    sound()
