"""雪岭上的风声、踩雪、腾跃和幼豹回声。"""

from pathlib import Path
import numpy as np
import ridge_audio as base
from ridge_audio import time, env, band, RATE, TAU, write


def sound():
    t = time(7.7)
    wind = 0.63 + 0.21 * np.cos(TAU * t / 7.7) + 0.09 * np.sin(3 * TAU * t / 7.7)
    air = band(t, 64, 275) * wind + band(t, 420, 1420) * 0.44 * wind**2
    whistle = np.sin(TAU * t * 390 + 9.8 * np.cos(7 * TAU * t / 7.7))
    write("spindrift", air + 0.031 * whistle * wind**3)
    t = time(0.349)
    flakes = band(t, 2310, 5830) * env(t, 0.004, 0.006, 0.024) + band(t, 940, 3604) * env(
        t, 0.06, 0.014, 0.048
    )
    write("crunch", band(t, 42, 195) * env(t, 0.008, 0.021, 0.063) + flakes * 0.48)
    t = time(0.82)
    rush = band(t, 43, 660) * env(t, 0.03, 0.065, 0.15)
    write(
        "vault",
        0.54 * band(t, 775, 2871) * env(t, 0.001, 0.021, 0.11)
        + rush
        + band(t, 118, 287) * env(t, 0.682, 0.004, 0.031),
    )
    t = time(1.69)
    freq = np.interp(t, [0, 0.12, 0.22, 0.48, 0.81, 1.02, 1.44], [281, 503, 584, 294, 205, 651, 362])
    phase = TAU * np.cumsum(freq * (1 + 0.043 * np.sin(t * 45))) / RATE
    growl = (
        0.65 * np.sin(phase) + 0.3 * np.sin(2 * phase) + 0.14 * np.sin(3 * phase) + band(t, 550, 2100) * 0.074
    )
    voice = growl * (env(t, 0.004, 0.038, 0.223) + env(t, 0.879, 0.093, 0.153))
    write("cub", voice + np.roll(voice, int(0.185 * RATE)) * 0.18)


if __name__ == "__main__":
    base.DEST = Path(__file__).resolve().parents[1] / "app" / "assets" / "wild"
    base.DEST.mkdir(exist_ok=True, parents=True)
    sound()
