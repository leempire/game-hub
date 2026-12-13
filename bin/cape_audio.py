"""合成岬湾的原创循环与短提示。只需要 numpy，无录音采样。"""
from pathlib import Path
import wave

import numpy as np

DEST = Path(__file__).resolve().parents[1] / "app" / "assets" / "cape"
HZ = 24000
TAU = np.pi * 2
RNG = np.random.default_rng(64215)


def time(seconds):
    return np.arange(round(HZ*seconds)) / HZ


def band(t, low, high):
    # 频域滤波保持周期边界，风与水循环时不会在接缝处跳变。
    f = np.fft.rfftfreq(len(t), 1/HZ)
    spec = np.fft.rfft(RNG.normal(size=len(t)))
    gain = (1-np.exp(-(f/low)**3))*np.exp(-(f/high)**2)
    sound = np.fft.irfft(spec*gain, n=len(t))
    return sound / sound.std()


def write(name, data, level=.76):
    assert np.isfinite(data).all()
    sound = data*(level/np.abs(data).max())
    with wave.open(str(DEST / f"{name}.wav"), "wb") as out:
        out.setparams((1, 2, HZ, len(sound), 'NONE', 'not compressed'))
        out.writeframes(np.round(sound*32767).astype('<i2').tobytes())


def engines():
    t = time(4)
    # 双机点火相位略错开。转速由游戏中播放速率控制。
    p = TAU*51*t + .12*np.sin(TAU*3*t) + .09*np.sin(TAU*1.25*t)
    tone = np.zeros_like(t)
    for phase in [p, p + TAU*.75*t + .3]:
        for n, gain in [(1, .35), (2, .79), (3, .37), (4, .6), (6, .24), (8, .1), (10, .07), (17, .024)]:
            tone += gain*np.sin(n*phase + n**1.3)
    hiss = .22*band(t, 80, 430) + .086*band(t, 480, 2100)
    write("motors", np.tanh(tone*.56) + hiss*(.77 + .21*np.sin(3*p)), .67)


def waves():
    t = time(10)
    roll = .73 + .16*np.sin(TAU*t*.3)+.14*np.sin(TAU*t*.7)
    surf = .6*band(t, 92, 360) + .33*band(t, 400, 1200)+.085*band(t, 500, 5100)
    for offset in (1.1, 4.39, 7.92):
        swell = np.exp(-((t-offset)/.71)**2)
        surf += swell*(.25*band(t, 360, 4800) + .28*band(t, 80, 390))
    write("swell", roll*surf)
    t = time(5)
    foam = .5*band(t, 130, 680) + .38*band(t, 425, 3300) + .21*band(t, 2000, 6500)
    write("wake", (.77+.16*np.sin(TAU*1.8*t)+.05*np.sin(TAU*6*t))*foam)


def bell(name, notes):
    t = time(.9+.2*len(notes))
    sound = np.zeros_like(t)
    for i, hz in enumerate(notes):
        dt = np.maximum(0, t-i*.16)
        env = (1-np.exp(-240*dt))*np.exp(-5.4*dt)
        phase = TAU*dt*hz
        sound += env*(np.sin(phase)+.19*np.sin(phase*2.032)+.06*np.sin(phase*4.38))
    write(name, sound*np.minimum(1, (t[-1]-t)*15), .61)


def impact():
    t = time(.74)
    floor = np.sin(TAU*(81*t+1.5*(1-np.exp(-42*t))))
    scrape = .4*band(t, 96, 1030) + .14*band(t, 1100, 2800)
    write("impact", (floor+scrape)*(1-np.exp(-520*t))*np.exp(-10*t))


if __name__ == '__main__':
    DEST.mkdir(exist_ok=True, parents=True)
    waves()
    engines()
    bell('buoy', [659.25, 987.77])
    bell('arrival', [493.88, 659.25, 739.99, 987.77, 1318.51])
    impact()
