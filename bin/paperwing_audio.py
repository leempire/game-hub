"""沪上纸翼。生成循环风声、纸页、城市和弦和短提示音。需要 NumPy。"""
from pathlib import Path
import wave

import numpy as np


RATE = 22050
MEDIA = Path(__file__).resolve().parents[1] / 'app' / 'assets' / 'paperwing'
rng = np.random.default_rng(530)
TAU = 2*np.pi


def timebase(seconds):
    return np.arange(round(RATE*seconds)) / RATE


def export(key, signal, level=.78):
    peak = np.max(np.abs(signal))
    samples = (level*32764*signal/max(peak, .0001)).astype('<i2')
    assert len(samples)*2 < 980_000
    with wave.open(str(MEDIA / (key + '.wav')), 'wb') as out:
        out.setparams((1, 2, RATE, 0, 'NONE', 'PCM'))
        out.writeframes(samples.tobytes())


def breeze(t, hz, sigma):
    freq = np.fft.rfftfreq(len(t), 1/RATE)
    filt = np.exp(-.5*((freq - hz)/sigma)**2) * np.minimum(1, freq/65)
    noise = np.fft.irfft(np.fft.rfft(rng.standard_normal(len(t))) * filt, n=len(t))
    return noise/noise.std()


def air():
    t = timebase(7)
    swell = .6 + .23*np.sin(TAU*t*2/7) + .13*np.sin(TAU*t*5/7 + 1)
    rush = breeze(t, 183, 96) + .29*breeze(t, 560, 269) + .12*breeze(t, 2570, 1320)
    export('air', rush*swell + .18*breeze(t, 345, 10))
    t = timebase(2.6)
    flap = (.2 + .77*np.cos(TAU*(t*26/2.6 + .34*np.sin(TAU*t/2.6)))**8)
    export('wing', (breeze(t, 1720, 1030) + .23*breeze(t, 4370, 1020))*flap + breeze(t, 412, 152)*.55)
    t = timebase(.6)
    pops = sum(np.exp(-((t-x)/.012)**2) for x in (.045, .082, .133, .212))
    crumple = breeze(t, 1690, 1360) * (.13 + .42*pops)
    export('fold', (crumple + np.sin(TAU*(132*t - 93*t*t)))*np.exp(-9*t)*(1-np.exp(-225*t)))
    t = timebase(.85)
    export('cast', ((breeze(t, 900, 597)*.87 + breeze(t, 202, 71))*np.exp(-((t-.23)/.13)**2)
                     + .29*np.sin(TAU*(288*t + 355*t*t))*np.exp(-((t-.24)/.14)**2)))


def pluck(track, start, pitch, length, amp, soft=False):
    t = timebase(length)
    f = 440*2**((pitch-69)/12)
    phase = t * f * TAU
    if soft:
        voice = np.sin(phase) + .54*np.sin(phase*1.0013) + .18*np.sin(phase*1.999)
        shape = np.sin(np.pi*t/length)**2
    else:
        voice = np.sin(phase+.4*np.exp(-10*t)*np.sin(phase*2.002))
        voice += .27*np.sin(phase*2.001) + .06*np.sin(phase*4.031)
        shape = (1-np.exp(-380*t))*np.exp(-5.7*t/length) * np.minimum(1, (length-t)*30)
    np.add.at(track, (int(start*RATE)+np.arange(len(t))) % len(track), amp*voice*shape)


def bells(key, notes, delay, sustain):
    clip = np.zeros_like(timebase(delay*len(notes)+sustain+.08))
    for i, note in enumerate(notes):
        pluck(clip, delay*i, note, sustain, .5)
        pluck(clip, delay*i+.032, note-12, sustain, .17, True)
    export(key, clip)


def song():
    # 8 小节。交叠的低音延续到下一轮，循环点不切断尾音。
    beat = .61
    mix = np.zeros_like(timebase(beat*32))
    chords = [(45, 52, 59, 64), (40, 52, 57, 64), (42, 52, 56, 61), (38, 50, 57, 64),
              (37, 49, 56, 64), (42, 49, 57, 64), (38, 50, 57, 66), (40, 52, 59, 64)]
    melody = [(76, 73, 71), (69, 71), (73, 76, 78), (76,), (69, 71, 73),
              (78, 76, 69), (71, 69), (64, 66, 71)]
    for i, notes in enumerate(chords):
        at = i * 4 * beat
        for j, n in enumerate(notes):
            pluck(mix, at - beat + j*.065, n, 4.38, (.29, .12, .11, .09)[j], True)
            pluck(mix, at + (.13 + j*.49)*beat, n+12, 1.38, .071)
        for off, n in zip((.08, 1.69, 2.95), melody[i]):
            pluck(mix, at + off*beat, n, 1.84, .187)
            pluck(mix, at + (off+.74)*beat, n, 1.2, .049)
    export('river', mix + .13*np.roll(mix, int(.28*RATE)), .68)


if __name__ == '__main__':
    MEDIA.mkdir(parents=True, exist_ok=True)
    air()
    bells('pass', [76, 81], .074, .66)
    bells('center', [76, 81, 88], .069, .87)
    bells('finish', [61, 69, 71, 76, 78, 81], .15, 1.66)
    song()
