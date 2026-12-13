"""合成浮岛兽团的七个短音。直接用 Python 标准库运行，无需音频样本。"""

import math
from pathlib import Path
import random
import struct
import wave

DEST = Path(__file__).resolve().parents[1] / "app/assets/isle_pack"
SR = 24000

# 每个声部依次为起音秒数、MIDI 音高、相对响度和音色。末尾为衰减时间常数。
CUES = {
    "pick": ([(0, 74, .8, "pluck"), (.033, 81, .5, "wind")], .037),
    "join": ([(0, 67, .83, "pluck"), (.043, 71, .84, "pluck"), (.09, 74, 1, "bell"),
              (.119, 79, .42, "wind")], .101),
    "roll": ([(0, 57, 1, "wood"), (.045, 64, .87, "wood"), (.085, 71, .8, "wood"),
              (.123, 78, .6, "pluck")], .051),
    "clash": ([(0, 41, 1, "wood"), (.008, 60, .75, "wood"), (.021, 76, .47, "wood")], .052),
    "magic": ([(0, 74, .64, "wind"), (.04, 83, .71, "bell"), (.087, 86, .56, "wind")], .074),
    "win": ([(0, 67, .72, "pluck"), (.071, 71, .65, "bell"), (.142, 74, .84, "bell"),
             (.238, 79, 1, "bell"), (.242, 55, .83, "pluck"), (.25, 71, .82, "wind"),
             (.26, 86, .41, "wind")], .17),
    "rest": ([(0, 74, 1, "wind"), (.11, 71, 1, "wind"), (.215, 64, .7, "pluck"),
              (.218, 55, .8, "wind")], .125),
}


def render(notes, fall, rng):
    size = int(SR * (max(t for t, *_ in notes) + fall*6 + .02))
    mix = [0.] * size
    for start, note, gain, kind in notes:
        offset = int(start * SR)
        frequency = 440 * 2 ** ((note - 69) / 12)
        rng.random()  # 保留首版逐音符的随机数顺序，确保木击声纹理可复现。
        for i in range(min(int(SR * fall * 6), size - offset)):
            t = i / SR
            x = t * 2 * math.pi * frequency
            envelope = min(1, t/.004) * math.exp(-t/fall)
            if kind == "pluck":
                value = (math.sin(x + .27*math.exp(-t/.02)*math.sin(1.5*x))
                         + .42*math.sin(x*2.008)*math.exp(-t/.08) + .07*math.sin(x*3))
            elif kind == "bell":
                value = (math.sin(x) + .3*math.sin(x*3.01)*math.exp(-t/.08)
                         + .09*math.sin(x*4.93)*math.exp(-t/.05))
            elif kind == "wind":
                value = math.sin(x + .04*math.sin(35*t)) + .19*math.sin(x*2.01)
                envelope *= min(1, t/.038)
            elif kind == "wood":
                a = x + 2.8*(1 - math.exp(-65*t))
                value = math.sin(a) + .31*math.sin(a*1.89) + .5*rng.uniform(-1, 1)*math.exp(-t/.014)
            else:
                raise ValueError(kind)
            mix[offset+i] += value * envelope * gain
    peak = max(map(abs, mix))
    return b"".join(struct.pack("<h", round(x*15500/peak)) for x in mix)


def main():
    DEST.mkdir(parents=True, exist_ok=True)
    rng = random.Random(9173)
    for name, (notes, fall) in CUES.items():
        with wave.open(str(DEST / f"{name}.wav"), "wb") as stream:
            stream.setparams((1, 2, SR, 0, "NONE", "not compressed"))
            stream.writeframes(render(notes, fall, rng))


if __name__ == "__main__":
    main()
