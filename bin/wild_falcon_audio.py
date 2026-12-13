"""追风列岛的浪风、短促鸣声、回旋振翅和俯冲气流。"""

from pathlib import Path
import numpy as np
import ridge_audio as base
from ridge_audio import RATE, TAU, time, band, write


def curve(t, amps):
    return np.interp(t, np.linspace(0, t[-1], len(amps)), amps)


def make():
    t = time(9.5)
    write(
        "cliffwind",
        band(t, 60, 518) * (0.68 + 0.21 * np.sin(TAU * 2 * t / 9.5))
        + band(t, 970, 3500) * (0.13 + 0.1 * np.sin(TAU * 4 * t / 9.5))
        + band(t, 26, 158) * 0.21,
    )
    t = time(1.33)
    sound = t * 0
    for i in range(5):
        p = (t - i * 0.223) / 0.194
        hz = (1664 - i * 42) * np.interp(p, [0, 0.18, 0.4, 1], [0.7, 1, 0.98, 0.59])
        x = np.cumsum(hz * (1 + np.sin(t * 135) * 0.018)) * TAU / RATE
        sound += np.interp(p, [0, 0.21, 0.63, 1], [0, 1, 0.65, 0]) * (
            np.sin(x) + 0.32 * np.sin(x * 2) + 0.12 * np.sin(x * 3)
        )
    write("falcon", sound * curve(t, [0, 1, 1, 0.86, 0.63, 0]))
    t = time(1.43)
    phase = TAU * np.cumsum(179 + 143 * np.sin(t * 1.91)) / RATE
    write(
        "rush",
        curve(t, [0, 0.35, 0.98, 1, 0.47, 0.18, 0])
        * (band(t, 83, 678) + 0.17 * band(t, 681, 4741) + 0.21 * np.sin(phase)),
    )
    t = time(1.36)
    sweep = band(t, 123, 1600)
    pulses = np.sin(TAU * t * 1.55) ** 6
    write(
        "pullup",
        curve(t, [0, 1, 0.81, 0])
        * (pulses * sweep + 0.4 * band(t, 50, 304) + 0.14 * np.sin(TAU * t * (270 + 330 * t))),
    )


if __name__ == "__main__":
    base.DEST = Path(__file__).resolve().parents[1] / "app" / "assets" / "wild"
    make()
