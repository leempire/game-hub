"""离线构建雾岭行记的缩景。仅重烘焙时需要 NumPy 和 SciPy。

一个文件装一片地形与静态碰撞物。服务器按同一顺序建空间索引，安卓只需首次下载。
不烘焙行程、动物轨迹、地名或玩法参数。
"""
import gzip
import json
import math
from pathlib import Path
import random
import sys

import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'server'))
from app.game.ridge_scenery import AREAS  # noqa: E402
from app.game.ridge_world import World, SIDE, STEP  # noqa: E402

Z, X = np.mgrid[-576:577:3, -576:577:3]
folder = ROOT / 'server/app/game/ridge_maps'


def ramp(t):
    a = np.clip(t, 0, 1)
    return a*a*(3-2*a)


def noise(m, seed):
    rng = np.random.default_rng(seed)
    n = int(np.ceil(1152/m)) + 5
    return map_coordinates(rng.standard_normal((n, n)), [(Z+576)/m+2, (X+576)/m+2], order=3)


def oval(x, z, rx, rz):
    return np.hypot((X-x)/rx, (Z-z)/rz)


def segments(vertices):
    d = np.full(X.shape, 2000.)
    for (x, z), (u, v) in zip(vertices, vertices[1:]):
        a, b = u-x, v-z
        t = np.clip(((X-x)*a + (Z-z)*b) / (a*a+b*b), 0, 1)
        d = np.minimum(d, np.hypot(X - (x+t*a), Z - (z+t*b)))
    return d


small, medium, giant = noise(9, 302), noise(32, 704), noise(81, 119)
rough = .21*small + .71*medium + giant*1.43 + .081*noise(4, 902)


def kanas():
    line = 145*np.sin(Z/96)+286*ramp((Z-210)/191)
    distance = np.abs(X-line) - 66 - 10*np.sin(Z/51) + rough*1.95
    slope = np.maximum(0., distance)
    h = np.maximum(-10.8, distance*.145) + (slope/248)**1.3*48 + ramp(slope/153)*rough*3
    # 河道在南弯向东离开，近处的山坡留出俯瞰月亮湾的视线。
    hill = 172*ramp((Z-159)/260)*np.exp(-((X+42)/220)**2)
    h = np.maximum(hill + rough*ramp(hill/130)*1.8, h) * (distance > 0) + np.minimum(h, 0.)
    for x, z, w, d in [(17, 12, 23, 11), (71, 52, 21, 10)]:
        loc = np.hypot((X-x)/w, (Z-z-.33*(X-x))/d)
        h = np.maximum(h, 2.1*(1-loc**2)+.36*small)
    return h, [[(0,390), (-32,354), (-86,335), (-125,285), (-91,248), (-43,220), (-14,136),
                (-40,104), (-99,61), (-216,11), (-291,-57), (-333,-135)],
               [(46,-223), (158,-174), (206,-40), (309,62), (344,170)],
               [(46,-223), (148,-254), (178,-315), (228,-358)]]


def yamdrok():
    channel = 17 + 89*np.cos((X+58)/134) + 19*np.sin(X/46)
    d = np.abs(Z-channel)-76-32*np.cos(X/73) + rough*2
    # 主湖汊绕过半岛，在山脊间分成三条水臂。
    for path, span in [
        ([(-552,-42),(-372,-112),(-254,-96),(-165,4)], 36),
        ([(61,32),(160,-57),(167,-146),(239,-212),(371,-210),(556,-354)], 54),
        ([(-24,83),(147,54),(263,93),(430,49),(564,66)], 32),
    ]:
        d = np.minimum(d, segments(path)-span+rough*3.5)
    high = np.maximum(0, d)
    h = np.maximum(-19., d*.38) + ramp(high/145)*(17*giant + 8*medium + 2*small)
    h += ramp(high/142)*(17 + .079*high) + ramp((-Z-203)/292)*(102+9*rough)*ramp(high/165)
    h = np.maximum(h, 154*ramp((Z-183)/241)*np.exp(-((X-46)/308)**2)+rough*2.1-4)
    h = np.where(d < 0, np.maximum(-18, d*.38), np.maximum(.04, h))
    h = np.maximum(h, 49*(1-oval(-32,-80,76,111)) + 2*rough)
    h = gaussian_filter(h, 1.25)
    return h, [[(51,414),(-27,370),(-91,357),(-109,325),(-206,281),(-163,230),(-220,151)],
               [(51,414),(135,375),(216,306),(255,219),(282,152),(354,209),(418,247)],
               [(-220,151),(-271,189),(-374,182),(-396,211)]]


def peak(x, z, h, w, narrow):
    # 侧壁剥蚀和垂直节理决定峰轮廓。张家界取硬边和窄颈，桂林取圆肩和缓麓。
    r = np.hypot((X-x+.84*small+2.2*medium)/w,
                 (Z-z-1.1*small+1.5*medium)/(w*(1+.25*math.sin(x))))
    if narrow:
        # 山肩随岩层剥蚀，形态在分叉的尖塔、宽顶岩台和石墙之间变化。
        phase = x*13.613
        angle = np.arctan2(Z-z, X-x)
        radius = r*(1 + .12*np.sin(angle*3+phase)+.073*np.cos(angle*5-phase))
        ledge = .49 + .17*math.sin(phase)
        side = ramp((1.085-radius)/ledge)
        step = np.round(side*8)/8
        body = .69*side + .09*step + .22*ramp((1.5-r)/1.38)
        body *= 1 - .11*r*np.sin(angle*2+phase)
        if x%3:
            # 同一组石柱的侧峰靠近主干，保留未连在一起的冠部。
            dx = math.cos(phase)*w
            dz = math.sin(phase)*w
            rr = np.hypot((X-x+dx*.91+1.64*medium+small)/(w*.43),
                          (Z-z+dz*.91+1.8*medium-small)/(w*.62))
            body = np.maximum(body,(.72+.19*math.sin(z))*ramp((1.41-rr)/.84))
    else:
        body = np.maximum(0., 1-r**2.45)**1.46
    return (h+2.3*rough+1.1*small)*body


def guilin():
    d = np.abs(X-66*np.sin(Z/124)) - 91 + 9*np.cos(Z/60) + rough
    shore = (Z-320)*.33-X-61 + .32*rough
    h = np.maximum(np.maximum(d*.135, np.minimum(shore*.32, 10.)), -10.)
    h = np.minimum(h, 7.) + .22*rough
    h = np.maximum(h, 1.65*(1-oval(3,-72,19,57)**2)+.13*small)
    peaks = [
        (-289,302,145,90), (-217,130,103,62), (-246,9,157,84), (-392,-149,191,147),
        (-199,-266,114,63), (-167,-349,142,74), (-86,-408,169,79),
        (-16,-389,124,58), (36,-456,133,61), (105,-402,105,62),
        (204,-289,166,92), (275,-228,192,91), (205,-107,125,94),
        (254,26,147,94), (366,85,218,118), (312,241,159,111), (418,395,146,151),
        (-490,327,217,111), (-450,138,175,104), (386,-393,251,143), (-358,-468,191,141),
        (-510,-325,249,156),(514,-178,261,126),(-372,507,172,135),(124,549,136,147)]
    for args in peaks:
        h = np.maximum(h, peak(*args, False) - 8)
    return h, [[(-58,344),(-95,316),(-99,245),(-122,206),(-142,101),(-160,43),(-201,-56),(-241,-166)],
               [(337,393),(258,325),(201,259),(213,137),(178,47),(116,-48),(74,-166),(125,-330)]]


def wuling():
    d = np.abs(X - (6 + 27*np.sin(Z/68))) - 8.7 + .43*small
    h = np.maximum(-3., np.minimum(d*.25, 9.) + .46*rough + ramp(d/74)*5*giant)
    h = np.where(d>0, np.maximum(.4, h), np.minimum(h,.1))
    mesa = np.maximum(ramp((Z-204+.81*rough)/111) * (139+11*giant+3*medium),
                      ramp((-Z-308)/163)*(94+19*giant))
    h = np.maximum(mesa - 6, h)
    peaks = [(-236,141,221,33), (-166,67,146,34), (-122,142,172,26),
             (-44,64,163,28), (-87,-42,207,31), (-39,-129,234,34),
             (85,104,128,33),(161,129,185,41),(117,18,167,29),
             (130,-53,218,23),(201,-92,245,37),(48,-211,199,32)]
    rng = random.Random(271)
    spots = AREAS['wuling']['places']
    for _ in range(760):
        x, z = rng.randrange(-563,564), rng.randrange(-508,270)
        w = rng.randrange(17,51)
        if abs(x) < 53+w or (abs(x)<235 and z > -238):
            continue
        if any(math.hypot(x-q['x'],z-q['z']) < w+30 for q in spots):
            continue
        if any(math.hypot(x-a,z-b) < .93*(w+r) for a,b,_,r in peaks):
            continue
        peaks.append((x,z,rng.randrange(95,278),w))
        if len(peaks) >= 88:
            break
    for args in peaks:
        h = np.maximum(h, peak(*args, True) - 4)
    return h, [[(-77,333),(-125,316),(-202,297),(-194,250),(-201,181),(-195,128)],
               [(-77,333),(-22,379),(129,396),(213,352),(268,246),(281,140)],
               [(40,57),(24,-32),(-4,-103),(12,-171),(52,-139),(147,-172)]]


def dunhuang():
    # 沙丘两坡由同一条脊线定义。背风坡较陡，向谷地逐渐收平。
    h = np.zeros_like(X, dtype=float)
    for a, b, c, phase, height in [
        (0,323,64,0,117), (.82,392,52,.41,142), (-.94,420,56,-.1,133),
        (2.84,267,89,1.72,119), (3.6,408,72,2.1,144), (1.8,372,97,2.38,161),
        (4.74,389,82,-.15,167), (2.56,551,60,1.52,196),(5.57,542,61,1.3,184)]:
        along = X*math.cos(a)-Z*math.sin(a)
        across = X*math.sin(a)+Z*math.cos(a)
        delta = across - b - c*np.sin(along/138+phase)
        hill = height + 13*np.sin(along/94+phase) - np.abs(delta)*np.where(delta<0,.59,.29)
        h = np.maximum(h, hill)
    h = gaussian_filter(h, .81)*ramp((oval(0,0,205,141)-.84)/.95)
    h = np.maximum(h, (136+12*np.sin((X+25)/67)-np.abs(Z-261-28*np.sin((X+26)/84))*.87)
                   *np.exp(-((X+26)/276)**2))
    h += 2.7+.42*giant+.13*medium+.041*small
    u = X/151
    # 两端渐细的弧形浅泉，避开中间的阁楼。
    ribbon = ((Z + 61 - 115*u*u)/27)**2 + u*u
    h = np.minimum(h, 4.2*(ribbon-1)+.075*small)
    grove = ramp((Z+29)/29)*ramp((81-np.abs(X))/24)
    h = h + (np.maximum(2.8,h)-h)*grove
    return h, [[(-26,264),(-106,243),(-184,221),(-158,164),(-63,134),(-31,28)],
                [(-164,50),(-103,87),(-52,61),(-31,28),(-26,43),(35,54),(87,62),(167,92)],
                [(-164,50),(-172,-55),(-100,-144),(6,-178)]]


def bake(key):
    if key == 'songhu':
        return World((folder.parent/'ridge_land.bin').read_bytes())
    area = AREAS[key]
    h, paths = dict(kanas=kanas, guilin=guilin, yamdrok=yamdrok,
                    wuling=wuling, dunhuang=dunhuang)[key]()
    # 水面用同一平面。最外层缓慢抬起，避免湖面到达网格边缘时断开。
    h += 27*ramp((np.maximum(np.abs(X),np.abs(Z))-511)/59)
    if key == 'wuling':
        h = np.maximum(h, 203 - 124*oval(-77,333,158,121)**1.32 + rough*1.6)
    for i, site in enumerate(area['places']):
        x,z = site['x'], site['z']
        height = max(1.2, h[round(z/3)+192,round(x/3)+192])
        if key == 'dunhuang' and i == 4:
            continue
        radius = 7 if i==0 else 3
        h += (height-h)*(1-ramp((np.hypot(X-x,Z-z)-radius)/13))
    if key != 'guilin':
        # 起点前方留出斜坡。平整的脚下仍有侧路可以下山，目光能越过近岸。
        origin = area['places'][0]
        x, z = origin['x'], origin['z']
        angle = origin['yaw']
        rise = h[round(z/3)+192,round(x/3)+192]
        ahead = (z-Z)*math.cos(angle) + (X-x)*math.sin(angle)
        across = (X-x)*math.cos(angle) - (z-Z)*math.sin(angle)
        incline = dict(wuling=1.67, kanas=1.02, yamdrok=.94, dunhuang=.83)[key]
        # 武陵源保留前方山体，崖顶只切到峡谷入口。
        length = 116 if key == 'wuling' else 147
        width = 21 + .62*np.maximum(0, ahead)
        weight = (1-ramp((np.abs(across)-width)/79))*(1-ramp((ahead-length)/49))
        cap = rise - incline*(ahead - .72)
        h -= weight*np.maximum(0, h-np.maximum(12,cap))
    for x,z,w,d,_ in area['huts']:
        level = 2.84 if key == 'dunhuang' else h[round(z/3)+192,round(x/3)+192]
        h += (level-h)*(1-ramp((np.hypot(X-x,Z-z)-w-3)/8))
    # 在取景点到近处动物之间，小块凸起会挡住低矮的赤狐。
    # 将栖息地和取景点连成柔和的草台，保留周边的地势起伏。
    for kind,x,z,*_,flight in area['herds']:
        if flight:
            continue
        site = area['places'][area['species'][kind]['site']]
        a,b = site['x'],site['z']
        level = h[round(b/3)+192,round(a/3)+192]
        d = segments([(a,b),(x,z)])
        if key == 'dunhuang':
            # 保留背坡的斜面，陡坡中间不挖平台。
            level = level - .46*(Z-b)
        h += (level-h)*(1-ramp((d-4.5)/21))
    trails = 1-ramp((np.minimum.reduce([segments(p) for p in paths])-.93)/3.1)
    trails *= ramp((h-.26)/1.7)
    if key == 'dunhuang':
        trails *= .58
    raw = np.rint(h*16).astype('<i2').tobytes()+np.rint(trails*255).astype('u1').tobytes()
    world = World(raw, area=area, objects=[])
    scatter(world, key)
    return world


def scatter(w, key):
    area = AREAS[key]
    rng = random.Random(key)
    origin = area['places'][0]
    reserved = [(p['x'],p['z'],7) for p in area['places']]
    reserved += [(a,b,7) for _,a,b,*_ in area['herds']]
    reserved += [(x,z,w+2) for x,z,w,*_ in area['huts']]
    if area['raft']:
        reserved += [(*area['raft'][:2], 8)]
    if key == 'wuling':
        # 顶部的迎客松成簇生长，避免树根悬在侧壁上。
        for _ in range(20500):
            x,z = (round(rng.uniform(-538,538),1) for _ in range(2))
            height = w.terrain(x,z)
            if height<91 or z>233 or z< -334 or any((a-x)**2+(b-z)**2 < r*r for a,b,r in reserved):
                continue
            if min(w.terrain(x+i,z+j) for i,j in ((-2,0),(2,0),(0,-2),(0,2))) > height-3:
                w.place(0,x,z,round(rng.uniform(5.1,13.1),1))
    count = dict(kanas=28400, wuling=25800, guilin=21500, yamdrok=6100, dunhuang=10500)[key]
    for _ in range(count):
        x,z = (round(rng.uniform(-564,564),1) for _ in range(2))
        h = w.terrain(x,z)
        if h < .22:
            continue
        dx, dz = x-origin['x'], origin['z']-z
        if -14<dz<70 and abs(dx-dz*origin['yaw'])<.45*abs(dz)+6:
            continue
        if w.trails[round(x/STEP)+192+(round(z/STEP)+192)*SIDE] > 40:
            continue
        if any((a-x)**2+(b-z)**2 < r*r for a,b,r in reserved):
            continue
        slope = math.hypot(w.terrain(x+2,z)-w.terrain(x-2,z), w.terrain(x,z+2)-w.terrain(x,z-2))/4
        if slope>1.25:
            continue
        if key=='dunhuang':
            if h>3.81 or abs(x)>173 or not -96<z<96:
                continue
            w.place(0,x,z,round(rng.uniform(4.1,10.5),1))
            continue
        if rng.random() < (.052 if key!='yamdrok' else .26):
            w.place(1,x,z,round(.39+rng.random()**2*1.75,1))
            continue
        if key=='yamdrok' or slope>.9:
            continue
        cover = .56+.21*math.sin(x*.057+z*.038)+.27*math.sin(z*.063-x*.02)
        if key=='kanas':
            cover *= min(1, (190-h)/52)
        if key=='guilin' and abs(x)<108 and z>0:
            cover *= .28
        if rng.random() < cover:
            tall = 17 if key=='kanas' else 11 if key=='wuling' else 13
            w.place(0,x,z,round(tall*rng.uniform(.51,1.29),1))


def main(keys):
    folder.mkdir(exist_ok=True)
    for key in keys:
        w = bake(key)
        packed = {k:w.data[k] for k in ('land', 'objects')}
        payload = json.dumps(packed, separators=(',', ':')).encode()
        dest = folder/(key + '.land')
        dest.write_bytes(gzip.compress(payload, compresslevel=8, mtime=0))
        print(key, dest.stat().st_size, len(w.objects), min(w.heights)/16, max(w.heights)/16,
              [round(w.terrain(q['x'], q['z']),1) for q in w.data['places']], flush=True)


if __name__ == '__main__':
    main(sys.argv[1:] or AREAS)
