"""生成奇面剧场的短样本及循环乐段。运行 python bin/masque_audio.py，依赖 numpy。"""
from pathlib import Path
import wave

import numpy as np

RATE = 24000
OUT = Path(__file__).resolve().parents[1] / 'app' / 'assets' / 'masque'
rng = np.random.default_rng(152)


def save(name, data, peak=.72):
    pcm = np.tanh(data)
    pcm = pcm * (peak / max(.001, np.max(np.abs(pcm))))
    with wave.open(str(OUT / (name + '.wav')), 'wb') as out:
        out.setparams((1, 2, RATE, 0, 'NONE', 'not compressed'))
        out.writeframes(np.asarray(pcm * 32766, dtype='<i2').tobytes())


def silence(duration):
    return np.zeros(int(duration * RATE))


def sound(track, at, note, duration, volume, instrument='key'):
    t = np.arange(int(duration * RATE)) / RATE
    f = 440 * 2 ** ((note - 69) / 12)
    p = 2 * np.pi * f * t
    if instrument == 'brush':
        noise = rng.normal(size=len(p))
        y = np.diff(noise, prepend=0) * .32 + np.sin(p + np.exp(-80 * t) * 6) * .2
    elif instrument == 'bass':
        y = np.sin(p + 0.7 * np.exp(-40 * t)) + .26 * np.sin(2 * p)
    elif instrument == 'chime':
        y = np.sin(p) + .41 * np.sin(2.012 * p) + .17 * np.sin(3.96 * p)
    else:
        y = np.sin(p + .7 * np.exp(-18 * t) * np.sin(2 * p)) + .34 * np.sin(2.002 * p)
    y *= volume * (1 - np.exp(-540 * t)) * np.exp(-5 * t / duration)
    np.add.at(track, (int(at * RATE) + np.arange(len(y))) % len(track), y)


def riff(name, notes, step=.05, duration=.4, instrument='chime'):
    track = silence(step * len(notes) + duration)
    for i, n in enumerate(notes):
        sound(track, i * step, n, duration, .48, instrument)
    save(name, track)


def score():
    # 八小节，带轻微摇摆的刷镲和琶音。音尾循环写入开头，接缝保留混响。
    beat = .5
    song = silence(beat * 32)
    harmony = [(38, 53, 57, 60, 64), (43, 53, 59, 62, 64), (36, 52, 55, 59, 62),
               (45, 55, 58, 61, 64), (38, 53, 57, 60, 64), (34, 53, 57, 60, 62),
               (36, 52, 55, 59, 62), (33, 52, 55, 58, 61)]
    melody = [(76, 74, 69), (71, 72, 74), (67, 71, 76), (None, 73, 72),
              (69, 65, 64), (65, 69, 72), (71, None, 67), (64, 61, 64)]
    for i, chord in enumerate(harmony):
        at = i * 4 * beat
        for j in range(4):
            sound(song, at + j * beat, 43, .24, .053, 'brush')
            sound(song, at + (j + .65) * beat, 75, .09, .027, 'brush')
        for offset, n in [(0, chord[0]), (2, chord[0] + 7), (3.67, chord[0] + 12)]:
            sound(song, at + offset * beat, n, .95, .37, 'bass')
        for j, n in enumerate(chord[1:]):
            sound(song, at + .02 * j, n, 1.8, .12)
            sound(song, at + 1.34 + .01 * j, n, .41, .065)
        for offset, n in zip([.69, 1.64, 3.04], melody[i]):
            if n:
                sound(song, at + beat * offset, n, .92, .14, 'chime')
                sound(song, at + beat * offset + .31, n, .73, .035)
    save('nocturne', song, .52)


if __name__ == '__main__':
    OUT.mkdir(exist_ok=True, parents=True)
    riff('flip', [58, 67], .019, .095, 'brush')
    riff('deal', [50, 52, 60, 68], .044, .14, 'brush')
    riff('chord', [57, 64, 72], .028, .33, 'key')
    riff('glint', [79, 88], .037, .28)
    riff('token', [84, 91, 96], .065, .38)
    riff('pass', [62, 69, 74, 77, 81, 84], .073, .87)
    riff('bow', [65, 62, 57, 50], .16, 1.08, 'key')
    score()
