"""沪上纸翼。游戏只接收分段的操纵量，由固定步重放决定飞行状态。"""
import math

from . import city, trail, waterfront

FPS = 30
RULES = dict(hz=FPS, cruise=34, yaw=1.21, climb=.52, dive=.77, glide=.029,
             restore=7, cost=24, power=14, lift=8.5, minSpeed=19, maxSpeed=67,
             range=[city.WEST, city.EAST, city.END, city.CEILING])
# 位置顺序始终是 x、y、z。每枚印环另附净半径和所在区域。
ROUTES = {
    'letter': dict(name='江上初信', title='外滩启程', sky='sunset', difficulty=1, par=66,
                   desc='从钟楼上空出发，飞越黄浦江，绕过东方明珠。',
                   start=[-696, 128, -24],
                   rings=[
                       [-331, 117, -24, 53, '外滩钟楼'],
                       [-65, 110, -24, 51, '浦江轮渡'],
                       [160, 104, -70, 46, '滨江步道'],
                       [313, 106, -204, 44, '国际会议中心'],
                       [358, 122, -372, 43, '东方明珠'],
                       [253, 141, -534, 45, '陆家嘴码头'],
                       [52, 137, -598, 45, '江心来信'],
                       [-206, 126, -522, 50, '北外滩'],
                   ]),
    'breeze': dict(name='楼间来风', title='借风攀升', sky='day', difficulty=2, par=95,
                   desc='沿楼间风道拉高，绕上海中心飞一圈。',
                   start=[-212, 155, 696],
                   rings=[
                       [68, 146, 604, 46, '十六铺'],
                       [349, 143, 519, 46, '沿江绿带'],
                       [539, 163, 476, 48, '滨江风场'],
                       [699, 194, 387, 43, '双子楼'],
                       [759, 225, 228, 43, '世纪大道'],
                       [791, 263, 43, 35, '金茂大厦'],
                       [891, 304, -80, 42, '金茂北街'],
                       [1031, 360, -105, 47, '金融广场'],
                       [1170, 385, 9, 36, '环球东路'],
                       [1252, 365, 214, 40, '世纪天桥'],
                       [1141, 340, 390, 36, '上海中心'],
                       [973, 311, 514, 40, '云端公园'],
                       [732, 278, 537, 46, '浦东天际线'],
                   ]),
    'neon': dict(name='霓虹回邮', title='越过天窗', sky='night', difficulty=3, par=95,
                 desc='穿越环球金融中心顶部开口，顺江风俯冲回外滩。',
                 start=[1575, 460, 192],
                 rings=[
                     [1290, 451, 192, 40, '陆家嘴上空'],
                     [1110, 437, 192, 29, '环球天窗'],
                     [924, 414, 201, 34, '上海中心'],
                     [773, 374, 97, 32, '金茂西侧'],
                     [719, 322, -90, 34, '世纪大道'],
                     [623, 291, -233, 36, '陆家嘴环岛'],
                     [473, 250, -443, 31, '明珠灯影'],
                     [308, 197, -561, 34, '滨江长廊'],
                     [99, 137, -492, 34, '江心流光'],
                     [-94, 90, -331, 36, '浦江夜游'],
                     [-270, 89, -145, 32, '外滩北段'],
                     [-346, 110, 114, 32, '海关钟楼'],
                     [-303, 94, 362, 35, '外滩灯海'],
                     [-164, 69, 560, 40, '十六铺码头'],
                 ]),
}
BASIC_ROUTES = ROUTES
ROUTES = {
    **BASIC_ROUTES,
    'creek': dict(name='苏河晨递', title='桥头掠影', sky='day', difficulty=2, par=78,
                  desc='顺苏州河的水弯向东，掠过外白渡桥后攀向浦江。',
                  start=[-1290, 55, -677],
                  rings=[
                      [-1170, 51, -639, 31, '苏河拂晓'],
                      [-951, 43, -642, 29, '旧仓库'],
                      [-768, 39, -676, 27, '里弄晨风'],
                      [-584, 43, -693, 29, '沿河步道'],
                      [-355, 51, -693, 24, '外白渡桥'],
                      [-148, 54, -693, 34, '两江汇流'],
                      [62, 77, -637, 36, '北外滩'],
                      [191, 106, -487, 37, '滨江平台'],
                      [202, 94, -286, 36, '东方明珠'],
                      [106, 73, -137, 33, '渡船晨班'],
                      [-94, 68, -93, 35, '江上邮路'],
                      [-286, 93, -140, 41, '外滩回执'],
                  ]),
    'halo': dict(name='双岸灯航', title='沿江急转', sky='night', difficulty=3, par=114,
                 desc='从十六铺的水面借风，绕过钟楼与明珠的灯火。',
                 start=[18, 32, 938],
                 rings=[
                     [-31, 26, 694, 23, '十六铺水面'],
                     [-90, 40, 454, 25, '江面借风'],
                     [-206, 91, 261, 29, '金陵东路'],
                     [-323, 121, 77, 28, '穹顶灯火'],
                     [-353, 128, -133, 26, '外滩钟楼'],
                     [-272, 93, -332, 29, '江岸灯廊'],
                     [-121, 62, -418, 25, '浦江转弯'],
                     [71, 88, -372, 27, '江心风场'],
                     [211, 137, -449, 29, '滨江折返'],
                     [328, 168, -562, 25, '码头灯塔'],
                     [478, 178, -517, 25, '明珠北侧'],
                     [524, 173, -338, 23, '塔身过隙'],
                     [492, 145, -151, 23, '国际会议中心'],
                     [376, 110, 6, 29, '浦东江畔'],
                     [195, 79, 123, 27, '江上夜游'],
                     [-11, 45, 170, 27, '双岸之夜'],
                 ]),
}
TAKEOFFS = [
    ['外滩钟楼', -696, 128, -24, math.pi/2],
    ['东方明珠', 263, 278, -531, 2.26],
    ['上海中心', 991, 671, 426, -1.14],
    # 顺路的上升气流会把松杆的纸机抬高约 31 米，让它从开口中线穿入。
    ['环球天窗', 1515, 406, 192, -math.pi/2],
    ['浦江水面', 67, 16, 760, -.10],
]


def chart(legacy=False, expanded=True):
    result = dict(routes=ROUTES if expanded and not legacy else BASIC_ROUTES, rules=RULES, portal=city.PORTAL, pearls=city.PEARLS,
                  thermals=city.THERMALS)
    if legacy:
        return dict(result, spots=TAKEOFFS, buildings=city.LEGACY_BUILDINGS, solids=city.LEGACY_SOLIDS)
    return dict(result, spots=[*TAKEOFFS, waterfront.TAKEOFF], buildings=city.BUILDINGS,
                solids=city.SOLIDS, bridge=city.BRIDGE, sights=waterfront.SIGHTS)


def _heading(a, b):
    return math.atan2(b[0] - a[0], a[2] - b[2])


def _craft(pos, heading):
    return dict(x=pos[0], y=pos[1], z=pos[2], heading=heading, bank=0, pitch=-RULES['glide'],
                speed=RULES['cruise'], wind=100, lifting=False, draft=0)


def new_run(key):
    route = ROUTES[key]
    craft = _craft(route['start'], _heading(route['start'], route['rings'][0]))
    return dict(route=key, ticks=0, hits=0, resets=0, centers=0, leg=0,
                distance=0., plane=craft, result=None, splits=[])


def recover(run, collision=False):
    """用上一枚光环的圆心和下一目标的方向复位，防止恢复到刚撞上的墙面。"""
    if run['result']:
        return
    route = ROUTES[run['route']]
    i = run['leg']
    pos = route['rings'][i-1] if i else route['start']
    run['plane'] = _craft(pos, _heading(pos, route['rings'][i]))
    run['hits' if collision else 'resets'] += 1
    trail.sample(run, True)


def _finish(run, route):
    overtime = max(0, run['ticks'] - FPS*route['par'])
    target = len(route['rings'])
    score = max(100, 800 + run['centers']*200//target - run['hits']*85 - run['resets']*55
                - overtime*4//FPS)
    return dict(score=score, stars=1 + int(score >= 680) + int(score >= 900),
                ticks=run['ticks'], centers=run['centers'])


def _cap(value, low, high):
    return min(max(value, low), high)


def _through(before, p, ring, previous):
    """有厚度的圆形门，允许反向补过。沿上一路段的水平方向测量深度。"""
    dx = ring[0] - previous[0]
    dz = ring[2] - previous[2]
    length = math.sqrt(dx*dx + dz*dz)
    x, y, z = p['x'] - ring[0], p['y'] - ring[1], p['z'] - ring[2]
    if abs(x) > ring[3] + 3 or abs(z) > ring[3] + 3:
        return 0
    along = (dx*x + dz*z) / length
    prior = (dx*(before[0] - ring[0]) + dz*(before[1] - ring[2])) / length
    if abs(along) > 1.35 and along*prior > 0:
        return 0
    lateral = (dz*x - dx*z)/length
    dist2 = lateral*lateral + y*y
    return (2 if dist2 <= (ring[3]*.46)**2 else 1) if dist2 <= ring[3]**2 else 0


def _fly(p, turn, pitch, lift):
    r = RULES
    dt = 1 / FPS
    p['bank'] += (turn - p['bank']) * (dt * 5.8)
    p['pitch'] += (pitch*(r['climb'] if pitch > 0 else r['dive']) - r['glide'] - p['pitch']) * (dt * 5)
    active = bool(lift and p['wind'] >= r['cost']*dt)
    p['lifting'] = active
    p['wind'] = _cap(p['wind'] + (-r['cost'] if active else (0 if lift else r['restore']))*dt, 0, 100)
    p['heading'] += p['bank'] * r['yaw'] * dt * _cap(r['cruise']/p['speed'], .63, 1.14)
    if abs(p['heading']) > math.pi:
        p['heading'] -= math.copysign(math.tau, p['heading'])
    a = p['pitch']
    target = r['cruise'] - (29 if a > 0 else 38)*(a+r['glide']) - 3*p['bank']**2 + r['power']*active
    p['speed'] += (target - p['speed']) * (dt * .90)
    p['speed'] = _cap(p['speed'], r['minSpeed'], r['maxSpeed'])
    v = p['speed']
    draft = 0
    for x, z, radius, top, strength in city.THERMALS:
        t = 1 - ((p['x'] - x)**2 + (p['z'] - z)**2) / radius**2
        if t > 0 and p['y'] < top:
            draft = max(draft, strength*t*min(1, (top - p['y']) / 32))
    p['draft'] = draft
    p['wind'] = min(100, p['wind'] + draft*.7*dt)
    vertical = math.sin(a)*v + r['lift']*active + draft - 1.25*p['bank']**2
    # 浅飞会轻轻贴住江风，持续向下推杆才会触水。
    if p['y'] < 16 and pitch >= -.12:
        vertical += max(0, (16 - p['y'])*.56) + max(0, -vertical)*min(1, (16-p['y'])/5)
    dy = min(city.CEILING - p['y'], vertical * dt)
    p['y'] += dy
    horizontal = math.cos(a)*v*dt
    p['x'] += math.sin(p['heading'])*horizontal
    p['z'] -= math.cos(p['heading'])*horizontal
    return math.hypot(horizontal, dy)


def _step(run, turn, pitch, lift, legacy=False):
    p = run['plane']
    before = p['x'], p['z']
    run['ticks'] += 1
    run['distance'] += _fly(p, turn, pitch, lift)
    x, y, z = p['x'], p['y'], p['z']
    if not city.WEST <= x <= city.EAST or abs(z) > city.END or y < 2 or city.obstacle(x, y, z, legacy):
        recover(run, True)
        return
    i = run['leg']
    route = ROUTES[run['route']]
    rings = route['rings']
    passed = _through(before, p, rings[i], rings[i-1] if i else route['start'])
    if passed:
        if 'splits' in run:
            run['splits'].append(run['ticks'])
        run['leg'] += 1
        if passed == 2:
            run['centers'] += 1
        if run['leg'] == len(rings):
            run['result'] = _finish(run, route)


def advance(run, orders, legacy=False):
    for frames, turn, pitch, lift in orders:
        for _ in range(frames):
            if run['result']:
                return
            _step(run, turn / 100, pitch / 100, lift, legacy)
            trail.sample(run)


def record(records, run):
    best = records.setdefault(run['route'], dict(count=0, score=0))
    best['count'] += 1
    trail.save(best, run)
    outcome = run['result']
    if (outcome['score'], -outcome['ticks']) > (best['score'], -best.get('ticks', 0)):
        best.update(outcome)
