"""Render original Starfall music and effects. Requires numpy, scipy and lame."""
import subprocess
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

ROOT = Path(__file__).resolve().parents[1] / 'app/assets/starfall/sound'
ROOT.mkdir(exist_ok=True, parents=True)
SR = 32000
rng = np.random.default_rng(872)
tau = np.pi * 2


def tone(length, hz, end=None, decay=4, rise=.006, texture=0, harmonics=(1, .25, .09)):
    t = np.arange(round(length * SR)) / SR
    x = t / length
    f = hz if end is None else hz * (end/hz) ** (1 - (1-x)**3)
    phase = tau * np.cumsum(f * np.ones(len(x))) / SR
    wave = sum(level * np.sin(phase*(n+1)+.003*n*t) for n, level in enumerate(harmonics))
    if texture:
        noise = sosfilt(butter(2, [max(70, hz*.6), min(14000, hz*3.4)], fs=SR, btype='band', output='sos'),
                        rng.normal(size=len(t)))
        wave = (1-texture)*wave + texture*noise*2.4
    return wave * (1-np.exp(-t/rise)) * np.exp(-decay*x) * np.minimum(1, (length-t)/.04)


def mix(*layers):
    output = np.zeros(max(round(at*SR)+len(wave) for at, wave in layers))
    for at, wave in layers:
        offset = round(at*SR)
        output[offset:offset+len(wave)] += wave
    return output


def render(name, clip, level=.8):
    for lag, amount in [(.037, .11), (.071, .08)]:
        n = round(lag*SR)
        clip[n:] += clip[:-n]*amount
    clip = np.tanh(clip / np.max(np.abs(clip)) * 1.45) * level
    wavfile.write(ROOT / (name+'.wav'), SR, np.int16(clip*32767))


def chime(notes, gap=.085, length=.55):
    return mix(*[(i*gap, tone(length, hz, rise=.008, harmonics=(1, .22, .08, .14, .06)))
                 for i, hz in enumerate(notes)])


render('slash', mix((0, tone(.18, 1380, 160, 2, .035, .92)), (.055, tone(.18, 176, 65)),
                    (.058, tone(.26, 1560, 1140)*.25)))
render('arrow', mix((0, tone(.16, 740, 1720, 3, .002, .4)), (.035, tone(.18, 2100, 830, 4, .02, 1))))
render('impact', mix((0, tone(.25, 196, 48, 5, texture=.17)), (0, tone(.11, 680, 270, texture=.81))))
render('magic', mix((0, tone(.4, 435, 1080, 3, .025, .18)), (.07, chime([1174, 1568], .049, .31)*.55)))
render('ward', mix((0, tone(.42, 230, 420, 3, .025)), (.02, chime([587, 880, 1174]))))
render('buy', chime([1174, 1760], .07, .32))
render('level', chime([523, 784, 1046, 1318]))
render('kill', mix((0, tone(.42, 205, 66, texture=.09)), (0, chime([440, 660, 880], .082, .48))))
render('death', mix((0, tone(.78, 293, 73)), (.1, tone(.64, 220, 55, 3, texture=.16))))
render('warning', mix((0, tone(.18, 664, 622)), (.14, tone(.2, 664, 622))))
render('meteor', mix((0, tone(.63, 151, 42, 4, texture=.18)), (0, tone(.48, 740, 60, texture=.93)),
                     (.025, tone(.4, 84, 38)), (.08, tone(.41, 1260, 170, texture=.88)*.45)))
render('victory', mix((0, chime([293, 440, 587, 740, 880, 1174], .124, 1.4)),
                      (.3, chime([146, 220, 293, 370], .084, 1.7))))
render('loss', mix((0, chime([523, 392, 294, 220], .18, 1.25)), (.21, tone(1.9, 110, decay=3))))

# A 16-bar modal theme with bowed chords, plucked arpeggios and frame drum.
beat = .625
track = np.zeros(round(64*beat*SR))


def add(offset, phrase):
    start = round(offset*beat*SR)
    n = min(len(track)-start, len(phrase))
    track[start:start+n] += phrase[:n]
    track[:len(phrase)-n] += phrase[n:]


def pitch(note):
    return 440 * 2**((note-69)/12)


chords = [(38, 45, 53, 60), (34, 41, 50, 57), (41, 48, 55, 57), (36, 43, 52, 55),
          (38, 45, 53, 60), (31, 38, 50, 58), (34, 41, 50, 57), (33, 40, 48, 55)]
melody = [(69, 72, 74), (77, 74, 69), (72, 69, 67), (64, 67), (65, 69, 74), (79, 77, 74), (72, 74, 69), (67, 64)]
for bar in range(16):
    root, *upper = chords[bar % 8]
    base = bar*4
    for note in (root, *upper):
        for detune in (.998, 1.002):
            add(base, .105*tone(3.85, pitch(note)*detune, decay=2.2, rise=.462, harmonics=(1, .31, .2, .07)))
    for i, note in enumerate((root, upper[1], upper[0], upper[2], upper[1], upper[0], upper[2], upper[0])):
        add(base+i*.5, (.12 if i%2 else .18)*tone(.74, pitch(note+12), decay=5.5, rise=.008))
    for i, note in enumerate(melody[bar%8]):
        add(base+(0, 1.5, 2.5)[i], .145*tone(1.76, pitch(note), rise=.048, decay=3.6, harmonics=(1,.06,.11)))
    for i in ([0, 1.5, 2, 3.5] if bar>=8 else [0, 2.5]):
        add(base+i, (.36 if not i else .17)*tone(.59, 118, 49, decay=5, rise=.003, texture=.12))
    if bar >= 8:
        add(base+3, .11*tone(.32, 1750, texture=1))
render('river', track, .63)
subprocess.run(['lame', '--quiet', '-b', '112', str(ROOT/'river.wav'), str(ROOT/'river.mp3')], check=True)
(ROOT/'river.wav').unlink()
