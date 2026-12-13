"""原野的机械、作物和收益提示，使用固定种子，可离线重制。"""

from pathlib import Path
import numpy as np

import ridge_audio as base
from ridge_audio import TAU, time, env, band, write


def engine():
    t = time(4)
    phase = TAU * 28 * t + 0.134 * np.sin(TAU * 1.5 * t) + 0.052 * np.sin(TAU * 9 * t)
    pressure = (1 + np.cos(phase)) ** 3 / 8
    motor = (
        np.sin(2 * phase) + 0.52 * np.sin(phase * 3) + 0.236 * np.sin(phase * 5) + 0.061 * np.sin(phase * 8)
    )
    motor += band(t, 50, 340) * (0.107 + 0.34 * pressure) + 0.08 * band(t, 275, 990)
    write("motor", motor)
    rustle = band(t, 740, 5200) * (0.52 + 0.1 * np.sin(phase * 0.25) + 0.192 * np.cos(TAU * 3.75 * t))
    rustle += 0.42 * band(t, 71, 330) * (0.65 + 0.53 * np.cos(phase * 0.5))
    rustle += 0.24 * band(t, 2720, 6430) * (1 + 0.69 * np.sin(phase * 1.25))
    write("chaff", rustle)


def tones():
    for name, notes, step in [
        ("upgrade", [440, 659, 880], 0.075),
        ("rare", [987.77, 1318.51], 0.066),
        ("mill", [293.66, 440, 587.33, 739.99, 880], 0.185),
        ("festival", [392, 493.88, 587.33, 783.99, 659.25, 880, 1174.66, 1567.98], 0.154),
    ]:
        t = time(step * len(notes) + 1.3)
        out = np.zeros_like(t)
        for i, pitch in enumerate(notes):
            u = t - step * i
            wave = TAU * pitch * u
            out += (np.sin(wave) + 0.268 * np.sin(wave * 2.004) + 0.155 * np.sin(wave * 0.5)) * env(
                u, 0, 0.006, 0.271
            )
            out += 0.122 * np.sin(3.001 * wave) * env(u, 0, 0.003, 0.149)
        write(name, out * np.minimum(1, 9 * t[::-1]))
    t = time(1.71)
    write(
        "gust",
        (band(t, 74, 912) + 0.371 * band(t, 1060, 5225)) * env(t, 0.002, 0.113, 0.227)
        + 0.392 * np.sin(TAU * t * (131 + 98 * t)) * env(t, 0.14, 0.06, 0.171),
    )


def whistle():
    # 蒸汽短笛两声和衰减的山谷回声。
    t = time(2.5)
    out = np.zeros_like(t)
    steam = band(t, 470, 3150)
    for at, length in [(0, 0.34), (0.57, 0.83)]:
        for offset, volume in [(0, 0.82), (0.285, 0.15), (0.545, 0.056)]:
            u = t - at - offset
            gate = np.clip(u / 0.066, 0, 1) * np.exp(-np.maximum(0, u - length) * 8.3)
            tone = sum(
                np.sin(TAU * freq * (u - 0.009 * np.maximum(0, u - length)) + 0.177 * np.sin(23 * u)) * amp
                for freq, amp in [(246.94, 0.82), (369.99, 0.53), (417.22, 0.31), (741.27, 0.14)]
            )
            out += gate * volume * (tone + steam * 0.174)
    write("whistle", out * np.minimum(1, 8 * t[::-1]))


if __name__ == "__main__":
    base.DEST = Path(__file__).resolve().parents[1] / "app" / "assets" / "harvest"
    base.DEST.mkdir(parents=True, exist_ok=True)
    engine()
    tones()
    whistle()
