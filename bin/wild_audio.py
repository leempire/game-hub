"""灰狼呼唤、追踪、扑跃和成长提示。运行 python bin/wild_audio.py 可离线重制。"""
from pathlib import Path
import numpy as np
import ridge_audio as base
from ridge_audio import RATE, TAU, time, band, env, write


def call():
    t = time(3.42)
    note = np.interp(t, [0,.12,.29,.6,1.36,1.76,2.08,2.3,2.46], [166,219,342,377,365,329,267,238,199])
    phase = TAU * np.cumsum(note * (1 + .008*np.sin(t*29) + .005*np.cos(t*39))) / RATE
    voice = np.sin(phase) + .32*np.sin(phase*2+.03) + .13*np.sin(phase*3) + .042*np.sin(phase*4)
    voice = voice * np.interp(t,[0,.056,.37,.68,1.45,1.81,2.11,2.43],[0,.05,.77,1,.82,.55,.41,0])
    voice += .082*band(t,90,750)*env(t,0,.14,.47)
    echo = sum(np.roll(voice, int(RATE*d))*g for d,g in [(.136,.13),(.37,.086),(.65,.077),(.81,.045)])
    write('howl', (voice+echo)*np.minimum(1,t*32)*np.minimum(1,t[::-1]*8))


def events():
    t = time(.86)
    n = band(t,740,3680)
    write('sniff', (.89*n+.17*band(t,110,960))*(env(t,.03,.038,.071)+.95*env(t,.29,.029,.09)))
    write('jump', band(t,80,720)*env(t,.004,.095,.088)+.21*band(t,420,3500)*env(t,.18,.001,.097))
    write('hit', band(t,51,163)*env(t,0,.005,.101)+.24*band(t,421,2617)*env(t,.042,.019,.063))
    write('alert', (.7*n+.6*band(t,202,1100))*env(t,0,.009,.071)+.48*n*env(t,.134,.002,.06))
    t = time(1.42)
    for name, notes in [('talent',[392,493.88,739.99,987.77]),('catch',[220,329.63,554.37])]:
        out = np.zeros_like(t)
        for i,f in enumerate(notes):
            u=t-i*.092
            out += (np.sin(TAU*f*u)+.27*np.sin(TAU*2.002*f*u)+.14*np.sin(TAU*3.01*f*u))*env(u,0,.006,.238)
        write(name, out*np.minimum(1,t[::-1]*11))


def chorus():
    """两声不同音高的应答，短回声留出听见扑击提示的空间。"""
    t = time(3.21)
    out = np.zeros_like(t)
    for delay, pitch, gain in [(0, 242, 1), (.56, 291, .75), (1.03, 204, .38)]:
        u = t-delay
        note = pitch*np.interp(u, [0,.12,.29,.62,1.1,1.61], [.84,1.1,1.51,1.59,1.39,.89])
        phase = TAU*np.cumsum(note*(1+.013*np.sin(u*28+delay*19)))/RATE
        voice = np.sin(phase)+.21*np.sin(phase*2.002)+.1*np.sin(phase*3+.23)
        out += gain*voice*np.interp(u,[0,.075,.31,.67,1.27,1.69],[0,.19,.87,1,.6,0])
    out += .18*np.roll(out,int(.248*RATE))+.08*np.roll(out,int(.467*RATE))
    write('reunion', out*np.minimum(1,t*20)*np.minimum(1,t[::-1]*9))


if __name__ == '__main__':
    base.DEST = Path(__file__).resolve().parents[1]/'app'/'assets'/'wild'
    base.DEST.mkdir(exist_ok=True, parents=True)
    call()
    events()
    chorus()
