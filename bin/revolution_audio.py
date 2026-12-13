"""Render 数衍 · 轨道晨光 and its short interaction sounds. Requires NumPy, SciPy and LAME."""
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

DEST = Path(__file__).resolve().parents[1] / "app/assets/revolution"
SR = 32000
TAU = 2 * np.pi
RNG = np.random.default_rng(1410)


def hz(midi):
    return 440 * 2 ** ((midi - 69) / 12)


def note(f, length, attack=.003, decay=5, harmonics=(1, .24, .07), bend=0, release=.05):
    """Additive voice with a damped pitch transient and a soft release."""
    t = np.arange(round(length * SR)) / SR
    phase = TAU * (t * f + bend * .023 * (1 - np.exp(-t / .023)))
    voice = sum(a * np.sin(phase * (1 + i + i*i*.00074)) for i, a in enumerate(harmonics))
    gain = (1 - np.exp(-t / attack)) * np.exp(-t * decay / length)
    return voice * gain * np.minimum(1, (length-t)/release)


def air(length, low, high):
    noise = RNG.standard_normal(round(length * SR))
    filtered = sosfilt(butter(3, [low, high], fs=SR, output="sos", btype="band"), noise)
    t = np.arange(len(noise)) / SR
    return filtered * (1-np.exp(-t/.003)) * np.exp(-7*t/length) * np.minimum(1, (length-t)/.02)


def chime(midi, length):
    f = hz(midi)
    return (note(f, length, harmonics=(1, .16, .03), bend=6)
            + .24 * note(f * 2.014, length, decay=11, harmonics=(1, .12))
            + .09 * note(f * 3.98, length, decay=19, harmonics=(1,)))


def pcm(wave, peak):
    return np.rint(wave * (32767 * peak / np.abs(wave).max())).astype("<i2")


def effect(name, peak, *parts):
    wave = np.zeros(max(round(at*SR) + len(voice) for at, voice in parts))
    for at, voice in parts:
        start = round(at * SR)
        wave[start:start+len(voice)] += voice
    wavfile.write(DEST / f"{name}.wav", SR, pcm(wave, peak))


def sounds():
    snap = .42*air(.057, 1600, 7400) + note(390, .057, bend=340, release=.01)
    effect("click", .35, (0, snap), (.008, .46*note(870, .079, release=.014)))
    for i, key in enumerate((74, 78, 81), 1):
        effect(f"compile{i}", .48, (0, .54*snap), (.005, chime(key, .18)),
               (.043, .42*chime(key+12, .18)))
    for i, key in enumerate((50, 57), 1):
        effect(f"build{i}", .53, (0, note(104, .17, bend=200)),
               (.017, .86*air(.152, 550, 4800)), (.038, chime(key, .28)),
               (.060, .45*note(hz(key)*2.73, .16)))
    effect("upgrade", .57, (0, .4*snap), (0, chime(66, .30)), (.067, .78*chime(73, .42)),
           (.13, .42*chime(78, .39)))
    effect("confirm", .49, (0, chime(64, .24)), (.087, .83*chime(69, .32)))
    effect("error", .43, (0, note(320, .132, bend=45)), (.09, .93*note(220, .245, bend=40)))
    effect("tech", .55, (0, air(.38, 960, 5100)[::-1]*.21),
           *((i*.047, .92**i * chime(key, .47)) for i, key in enumerate((57, 64, 71, 78, 83))))
    effect("unlock", .62, (0, note(147, 1.08, attack=.048, decay=4)),
           (.025, .15*air(.52, 1250, 4900)[::-1]),
           *((i*.096, .91**i*chime(key, 1.05)) for i, key in enumerate((62, 69, 74, 78, 85))))
    effect("restart", .67, (0, note(73.42, 1.92, attack=.009, bend=185, decay=3)),
           (.03, air(.8, 630, 3200)[::-1]*.44), (.83, .35*air(1.25, 500, 6300)),
           *((.13*i, .8*chime(key, .48)) for i, key in enumerate((81, 73, 69, 64, 57))),
           *((.8+.066*i, note(hz(key), 1.67, attack=.044, decay=4.5, harmonics=(1, .13)))
             for i, key in enumerate((50, 57, 61, 66, 76, 81))))

# 32 bars, 80 bpm. Two passes through the opening phrase, a brighter bridge, then a sparse return.
CHORDS = [
    (38, 50, 57, 61, 66, 76), (33, 52, 57, 61, 64, 71), (35, 50, 54, 61, 66, 69), (31, 50, 54, 59, 62, 69),
    (38, 52, 57, 62, 66, 73), (37, 52, 57, 61, 66, 71), (35, 54, 57, 62, 66, 73), (33, 52, 59, 62, 64, 69),
    (31, 50, 54, 59, 62, 69), (33, 49, 52, 59, 64, 69), (30, 49, 52, 57, 61, 68), (35, 50, 54, 57, 61, 69),
    (31, 47, 54, 57, 62, 69), (38, 50, 54, 61, 64, 69), (40, 52, 55, 59, 62, 66), (33, 52, 57, 61, 64, 71),
]

MELODY = [
    [(0, 76), (1.5, 73), (2, 69), (3.5, 71)], [(0, 73), (2.5, 69)],
    [(0, 66), (1.5, 62), (2.5, 64), (3, 66)], [(0, 71), (3, 69)],
    [(0, 73), (1, 74), (1.5, 78), (3, 76)], [(1, 73), (2.5, 69), (3, 64)],
    [(0, 66), (1.5, 69), (2, 73), (3.5, 71)], [(1, 69)],
    [(0, 71), (1, 74), (2.5, 78), (3, 81)], [(.5, 76), (2, 73), (3.5, 71)],
    [(0, 69), (2, 73), (2.5, 76)], [(0, 78), (2.5, 73)],
    [(0, 74), (1.5, 71), (2, 69)], [(0, 66), (1.5, 64), (3, 62)],
    [(0, 64), (.5, 66), (1.5, 67), (2, 71)], [(1, 69), (2.5, 73)],
]


def music():
    beat = .75
    track = np.zeros((round(32 * 4 * beat * SR), 2))

    def place(at, wave, gain, pan=0):
        # Wrap instrument releases and delay tails onto the start for continuous playback.
        signal = wave[:, None] * gain * np.sqrt([1-pan, 1+pan])
        start = round(at*SR*beat) % len(track)
        count = min(len(signal), len(track)-start)
        track[start:start+count] += signal[:count]
        track[:len(signal)-count] += signal[count:]

    for bar, chord in enumerate([*range(8), *range(16), *range(8)]):
        root, *upper = CHORDS[chord]
        start = 4 * bar
        for i, key in enumerate(upper):
            for side in (-1, 1):
                pad = note(hz(key)*(1+side*.0015), 4.87, attack=.72, decay=.67, release=2.2,
                           harmonics=(1, .21, .08, .06))
                place(start-.56+i*.025, pad, .085-.008*i, .57*side)
        place(start, note(hz(root), 3.34, attack=.075, decay=1.75, release=.73), .37)
        if bar < 4 or 8 <= bar < 28:
            for step, key in MELODY[chord]:
                solo = chime(key, 2.66)
                place(start+step, solo, .165 if bar < 24 else .115, -.085)
                for echo in (1, 2, 3):
                    place(start+step+.75*echo, solo, .14*(.34**echo), (-1)**echo*.67)
        if 4 <= bar < 30:
            for i, voice in enumerate((0, 2, 3, 1, 2, 4, 3, 2)):
                if i % 3 == 1 and (bar < 8 or bar >= 24):
                    continue
                pluck = note(hz(upper[voice]), 1.03, attack=.014, decay=6, harmonics=(1, .45, .26))
                place(start+i*.5, pluck, RNG.uniform(.072, .119), (.24 if i%2 else -.38))
        if 8 <= bar < 24:
            for count in ([0, 2.5] if bar < 16 else [0, 1.75, 2.5]):
                place(start+count, note(55, .58, bend=138, attack=.003, harmonics=(1, .08)), .33)
            place(start+3, .36*air(.27, 830, 5700) + note(185, .27, bend=92), .056, -.17)
            for step in [1.5, 3.5, 3.75]:
                place(start+step, air(.14, 3800, 10700), .048, .36)
        if bar in (7, 15, 23):
            place(start+1, air(beat*3, 390, 3410)[::-1], .066, .35)
            place(start+4, air(beat*4, 310, 4500), .072, -.35)

    # Soft saturation and short stereo reflections. The loop is exactly 96 seconds.
    for length, gain in ((.107, .112), (.163, .086), (.287, .065)):
        track += gain*np.roll(track[:, ::-1], round(length*SR), axis=0)
    track = np.tanh(1.32*track)
    with TemporaryDirectory() as folder:
        src = Path(folder) / "dawn.wav"
        wavfile.write(src, SR, pcm(track, .72))
        subprocess.run(["lame", "--quiet", "-q", "0", "-b", "128", str(src),
                        str(DEST / "bgm_game.mp3")], check=True)


if __name__ == "__main__":
    DEST.mkdir(exist_ok=True, parents=True)
    sounds()
    music()
