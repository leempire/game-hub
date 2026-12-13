"""鲸湾。模拟齿鲸点击、滑音与水下应答，非动物录音。"""

from pathlib import Path
import numpy as np
import ridge_audio as base
from ridge_audio import RATE, TAU, time, env, band, write


def answer(t, start, hz, span):
    dt = t - start
    q = np.clip(dt / span, 0, 1)
    mod = hz * (0.81 + 0.38 * np.sin(q * 4.4) - 0.16 * q + 0.068 * np.sin(q * 25.3))
    phase = TAU * np.cumsum(mod) / RATE
    return (np.sin(phase) + 0.44 * np.sin(phase * 2.02) + 0.123 * np.sin(phase * 3.06)) * np.sin(
        q * np.pi
    ) ** 1.5


def wave(t):
    z = np.zeros_like(t)
    for j in range(9):
        start = 0.014 + j * 0.071 - 0.0027 * j * j
        z += np.sin(2320 * TAU * (t - start)) * env(t, start, 0.00045, 0.0084)
        z += 0.31 * np.sin(1740 * TAU * (t - start)) * env(t, start + 0.071, 0.0014, 0.023)
    return z


def sounds():
    t = time(0.73)
    write("echo", wave(t) + 0.11 * band(t, 152, 628) * env(t, 0, 0.02, 0.13))
    t = time(1.91)
    write(
        "orca",
        0.5 * wave(t)
        + answer(t, 0.19, 616, 0.72)
        + 0.52 * answer(t, 1.03, 780, 0.61)
        + 0.12 * band(t, 101, 580) * env(t, 0, 0.1, 0.79),
    )
    t = time(1.22)
    write(
        "reply",
        answer(t, 0.044, 970, 0.61) + 0.42 * answer(t, 0.57, 1274, 0.48) + 0.16 * answer(t, 0.72, 449, 0.42),
    )
    t = time(9.5)
    bed = band(t, 54, 188) * (0.55 + 0.19 * np.cos(TAU * t / 9.5)) + 0.14 * band(t, 108, 471)
    write("fjord", bed + 0.12 * answer(t, 3.19, 253, 2.32) + 0.062 * answer(t, 6.82, 467, 1.7))


if __name__ == "__main__":
    base.DEST = Path(__file__).resolve().parents[1] / "app" / "assets" / "wild"
    base.DEST.mkdir(exist_ok=True, parents=True)
    sounds()
