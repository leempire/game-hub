"""雾岭行记的原创声景。频域的环境噪声可无缝重复，单次效果带尾音。"""
import wave
from pathlib import Path
import numpy as np

RATE = 24000
TAU = np.pi * 2
RNG = np.random.default_rng(2549)
DEST = Path(__file__).resolve().parents[1] / 'app' / 'assets' / 'ridge'


def time(seconds):
    return np.arange(round(RATE * seconds)) / RATE


def band(t, low, high):
    f = np.fft.rfftfreq(len(t), 1/RATE)
    spec = np.fft.rfft(RNG.normal(size=len(t)))
    g = (1 - np.exp(-(f/low)**3)) * np.exp(-(f/high)**2)
    signal = np.fft.irfft(spec*g, n=len(t))
    return signal / signal.std()


def env(t, start, attack, decay):
    u = np.maximum(0, t - start)
    return -np.expm1(-u/attack) * np.exp(-u/decay)


def write(name, data):
    signal = data * (.77 / np.max(np.abs(data)))
    with wave.open(str(DEST / (name + '.wav')), 'wb') as stream:
        stream.setparams((1, 2, RATE, len(data), 'NONE', 'not compressed'))
        stream.writeframes(np.rint(signal * 32767).astype('<i2').tobytes())


def forest():
    t = time(9.6)
    gust = .67 + .19*np.cos(TAU*t/9.6) - .14*np.sin(TAU*t/3.2)
    rush = band(t, 110, 640)*gust + .41*band(t, 1460, 5290)*gust**2
    write('pines', rush)
    t = time(12)
    sound = np.zeros_like(t)
    for delay, hz in [(.4, 2560), (3.59, 3800), (7.05, 2110), (9.1, 3300)]:
        for i in range(4 if hz < 3000 else 2):
            u = t-delay-i*.164
            pitch = hz*(1+.041*i+.106*np.sin(23*u+1.77*i)+.013*np.sin(u*160))
            phase = TAU*np.cumsum(pitch)/RATE
            sound += (np.sin(phase)+.17*np.sin(phase*2)) * env(u, 0, .013, .042+.033*(i % 2))
    echo = sum(sound + np.roll(sound, int(d*RATE))*.146 for d in (.082, .129, .304))
    write('canopy', echo)
    t = time(5.6)
    water = band(t, 231, 3441)*(.43+.21*np.cos(TAU*t*3/5.6)+.083*np.cos(TAU*t*7/5.6))
    for _ in range(158):
        u = np.mod(t-RNG.uniform(0, 5.6), 5.6)
        tone = RNG.uniform(480, 1950)*u
        water += np.sin(TAU*tone*(1+2*u))*env(u, 0, .0004, .013)*RNG.uniform(.028, .31)
    write('shore', water)


def actions():
    t = time(.39)
    sole = band(t, 65, 244)*env(t, .012, .004, .067)
    scuff = band(t, 620, 5200)*env(t, .015, .012, .055)
    grains = band(t, 1270, 4900)*sum(env(t, d, .0007, .007) for d in RNG.uniform(.028, .133, 13))
    write('step', .88*sole+.38*scuff+.29*grains)
    write('leaf', .69*sole+.47*scuff+.41*band(t, 810, 3410)*env(t, .013, .033, .073))
    write('jump', band(t, 237, 1240)*env(t, 0, .061, .063)+.34*scuff)
    write('land', 1.3*sole+.49*grains+.42*band(t, 38, 171)*env(t, .019, .004, .055))
    t = time(.69)
    splash = band(t, 280, 3600)*env(t, 0, .008, .119)
    for j in range(37):
        u = np.maximum(0, t-RNG.uniform(.04, .33))
        splash += np.sin(TAU*u*RNG.uniform(390, 1390)*(1+2*u))*env(u, 0, .001, .047)*.097
    write('water', splash)
    t = time(.25)
    click = sum((.89*band(t, 620, 5270)+.56*np.sin(TAU*860*t))*env(t, d, .0005, .006)
                for d in [.005, .023, .094, .106])
    write('shutter', click+.083*band(t, 250, 970)*env(t, .02, .011, .049))
    t = time(2.64)
    bell = np.zeros_like(t)
    for k, hz in enumerate([392, 587.33, 783.99, 880, 1174.66]):
        u = t-k*.171
        bell += sum(np.sin(TAU*u*hz*n)*env(u, 0, .008, .366/n)/n for n in [1., 2.006, 4.09])
        bell += .18*np.sin(TAU*u*hz*.5)*env(u, 0, .063, .401)
    write('discovery', bell*env(t[::-1], 0, .19, 7.2))


if __name__ == '__main__':
    forest()
    actions()
