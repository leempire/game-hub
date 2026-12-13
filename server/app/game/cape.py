"""岬湾航线。按固定步长重放舵令，坐标单位为米，航向从北顺时针转动。"""
from math import cos, hypot, pi, sin

HZ = 30
# 操控与碰撞参数随海图返回，客户端据此预测运动，服务端负责实际航次。
BOAT = dict(hz=HZ, thrust=4.2, reverse=1.85, braking=4.5, drag=.013, resistance=.042,
            yaw=.54, drift=1.65, radius=1.66, length=2.9, coast=350,
            engineResponse=2.3, helmResponse=5.4, reverseLimit=4.6, jetLimit=5,
            turningSpeed=4, reverseTurn=.8, jetTurn=.085, yawResponse=2.7, slip=.22,
            driftResponse=2.8, impactSpeed=1.2, impactDelay=HZ*2, rebound=[-.13, -.16, .24, .2])
SCORING = dict(impact=90, recover=130, late=3, ceiling=1000, floor=100, stars=[650, 900])
FREE = dict(title='自由巡航', description='随意探索群岛，不计时、不计分。',
            weather='day', current=[.06, .04], marks=[], par=0, limit=0)
# [东向位置, 南向位置, 半径, 高度]。最后一列控制岸线轮廓处的建模。
ISLANDS = [
    [60, -130, 31, 16], [-185, -20, 53, 30], [-260, -191, 60, 38], [-158, 189, 71, 45],
    [235, 168, 97, 57], [258, -116, 34, 14], [10, -306, 58, 44], [-347, 64, 43, 32],
    [-90, -109, 9, 6], [-128, -139, 5, 3], [-130, -126, 3, 2], [133, 64, 9, 5],
    [183, -121, 10, 6], [160, -151, 4, 2], [167, -157, 6, 4], [-38, -227, 7, 3],
    [14, -165, 5, 3], [110, -72, 4, 2], [116, -66, 2, 2], [-88, 9, 5, 3],
]
# [中心 x, 中心 z, 半宽, 半深, 类型]，可通航区只取水线截面。
QUAYS = [
    [0, 217, 85, 29, 'village'], [-56, 127, 29, 61, 'village'], [55, 136, 28, 52, 'village'],
    [-11, 170, 1.3, 18, 'pier'], [10, 174, 1.3, 14, 'pier'],
    [-21, 138, 6, 1.5, 'pier'], [21, 123, 6, 1.5, 'pier'],
    [-20, 85, 7, 1.6, 'wall'], [19, 86, 8, 1.6, 'wall'],
    [21, -116, 13, 2.2, 'pier'], [9, -116, 1.1, 10, 'pier'],
    [-145, -65, 21, 1.6, 'pier'], [-125, -65, 1.2, 9, 'pier'],
    [-16, 163, 2.1, 5.4, 'yacht'], [15, 170, 2.1, 5.4, 'yacht'],
    [21, 115, 2.1, 5.4, 'trawler'], [-21, 130, 2.1, 5.4, 'yacht'],
    [214, -86, 2.1, 5.4, 'trawler'], [84, -21, 2.1, 5.4, 'yacht'],
    [-71, -50, 2.1, 5.4, 'trawler'], [-109, 97, 2.1, 5.4, 'yacht'],
]
START = [0, 158, 0]


def _mark(label, x, z, radius, *, speed=0, hold=0, kind='gate'):
    return dict(label=label, x=x, z=z, radius=radius, speed=speed, hold=round(hold*HZ), kind=kind)


def _stop(label, x, z):
    return _mark(label, x, z, 14, speed=1.5, hold=1.5, kind='berth')


ROUTES = {
    'light': dict(title='灯塔初航', weather='day', current=[.018, -.04], par=55, limit=0,
                  description='穿过红绿浮标，停在灯塔栈桥左侧。',
                  marks=[_mark('离港', 0, 103, 12), _mark('过白帆湾', 0, 31, 15),
                         _mark('接近灯塔', 0, -45, 15), _stop('栈桥靠泊', 0, -116)]),
    'sunset': dict(title='日落接驳', weather='sunset', current=[-.21, .09], par=100, limit=0,
                   description='左转去松林岛接客，经双礁北侧绕回灯塔。',
                   marks=[_mark('离港', 0, 90, 12), _mark('向西转舵', -51, 19, 17),
                          _mark('接上旅客', -115, -65, 15, speed=1.9, hold=2, kind='pickup'),
                          _mark('东避双礁', -60, -92, 15), _mark('绕过双礁', -53, -166, 16), _stop('灯塔送达', 0, -116)]),
    'rescue': dict(title='雾海搜救', weather='haze', current=[.36, .21], par=130, limit=210,
                   description='循标出港，救起遇险者，限时返航。',
                   marks=[_mark('出防波堤', 0, 71, 14), _mark('穿东水道', 80, 22, 19),
                          _mark('驶入外海', 164, -3, 19),
                          _mark('救起遇险者', 205, -80, 17, speed=2.2, hold=2.5, kind='rescue'),
                          _mark('返航', 134, -32, 18), _mark('对准港口', 0, 44, 20),
                          _stop('返回红瓦港', 0, 145)]),
}


def _clamp(x, lo, hi):
    return min(hi, max(lo, x))


def _hull(x, z, heading):
    return dict(x=x, z=z, heading=heading, speed=0, drift=0, yaw=0, power=0, rudder=0, impact=0)


def chart():
    return dict(boat=BOAT, islands=ISLANDS, quays=QUAYS, routes=ROUTES, free=FREE,
                scoring=SCORING, start=_hull(*START))


def new_voyage(route):
    return dict(route=route, hull=_hull(*START), tick=0, leg=0, hold=0, hits=0, resets=0, distance=0.0,
                result=None)


def _contact(x, z, r):
    """圆与岸线/码头的最短分离向量。水线与可见地形共用一份坐标。"""
    limit = BOAT['coast'] - r
    if abs(x) > limit or abs(z) > limit:
        return _clamp(x, -limit, limit) - x, _clamp(z, -limit, limit) - z
    for cx, cz, radius, _ in ISLANDS:
        dx, dz = x - cx, z - cz
        if abs(dx) >= radius+r or abs(dz) >= radius+r:
            continue
        d = hypot(dx, dz)
        if d < radius+r:
            k = (radius + r)/d - 1 if d else 0
            return (dx*k, dz*k) if d else (radius+r, 0)
    for cx, cz, w, h, _ in QUAYS:
        dx, dz = x - cx, z - cz
        if abs(dx) >= w+r or abs(dz) >= h+r:
            continue
        ox, oz = dx-_clamp(dx, -w, w), dz-_clamp(dz, -h, h)
        d = hypot(ox, oz)
        if d >= r:
            continue
        if d:
            return ox*(r/d-1), oz*(r/d-1)
        if w-abs(dx) < h-abs(dz):
            return (w+r if dx >= 0 else -w-r)-dx, 0
        return 0, (h+r if dz >= 0 else -h-r)-dz
    return None


def move(h, current, throttle, steer, side, brake):
    """一帧，纵向推力、横移与舵角都有惯性。停船键使用反推，仍会随水流漂移。"""
    b, dt = BOAT, 1/HZ
    power = h['power'] + ((0 if brake else throttle*.01)-h['power'])*dt*b['engineResponse']
    rudder = h['rudder'] + (steer*.01-h['rudder'])*dt*b['helmResponse']
    v = h['speed']
    force = power*(b['thrust'] if power >= 0 else b['reverse']) if not brake else 0
    v += (force - v*(b['resistance']+b['drag']*abs(v)))*dt
    if brake:
        v -= _clamp(v, -b['braking']*dt, b['braking']*dt)
    v = max(-b['reverseLimit'], v)
    jet = side*.01*_clamp(1-abs(v)/b['jetLimit'], 0, 1)
    turn = b['yaw']*rudder*_clamp(v/b['turningSpeed'], -b['reverseTurn'], 1) + b['jetTurn']*jet
    yaw = h['yaw'] + (turn-h['yaw'])*dt*b['yawResponse']
    drift = h['drift'] + (jet*b['drift'] - v*yaw*b['slip'] - h['drift'])*dt*b['driftResponse']
    heading = (h['heading'] + yaw*dt) % (2*pi)
    s, c = sin(heading), cos(heading)
    vx, vz = s*v+c*drift+current[0], -c*v+s*drift+current[1]
    x, z = h['x']+vx*dt, h['z']+vz*dt
    impact, hit = max(0, h['impact']-1), False
    # 逐点检查艉、中、艏。反弹只在向岸内运动时生效，倒车和侧推能脱离。
    for offset in (b['length'], 0, -b['length']):
        contact = _contact(x+s*offset, z-c*offset, b['radius'])
        if not contact:
            continue
        dx, dz = contact
        x += dx
        z += dz
        if vx*dx+vz*dz < 0:
            if not impact and hypot(vx, vz) > b['impactSpeed']:
                impact, hit = b['impactDelay'], True
            longitudinal, transverse, turn, engine = b['rebound']
            v, drift, yaw = longitudinal*v, transverse*drift, turn*yaw
            power *= engine
            break
    h.update(x=x, z=z, speed=v, drift=drift, yaw=yaw, power=power, rudder=rudder,
             heading=heading, impact=impact)
    return hit


def _settle(state, route, success):
    ticks = state['tick']
    penalty = state['hits']*SCORING['impact'] + state['resets']*SCORING['recover']
    overtime = max(0, ticks - route['par']*HZ)
    score = max(SCORING['floor'], SCORING['ceiling'] - penalty - (overtime*SCORING['late'])//HZ) if success else 0
    state['result'] = dict(success=success, ticks=ticks, score=score, distance=round(state['distance']),
                           stars=0 if not success else 1 + sum(score >= n for n in SCORING['stars']))


def advance(state, orders):
    """输入格式为连续帧数、油门、舵角、侧推、停船。跨终点后的输入无效。"""
    route = ROUTES[state['route']]
    hull = state['hull']
    for frames, *controls in orders:
        for _ in range(frames):
            if state['result']:
                return
            x, z = hull['x'], hull['z']
            state['hits'] += int(move(hull, route['current'], *controls))
            state['tick'] += 1
            state['distance'] += hypot(hull['x']-x, hull['z']-z)
            current = route['marks'][state['leg']]
            close = hypot(hull['x']-current['x'], hull['z']-current['z']) <= current['radius']
            slow = not current['speed'] or hypot(hull['speed'], hull['drift']) <= current['speed']
            if close and slow:
                state['hold'] += 1
                if state['hold'] >= current['hold']:
                    state['hold'] = 0
                    state['leg'] += 1
                    if state['leg'] == len(route['marks']):
                        _settle(state, route, True)
                        return
            else:
                state['hold'] = 0
            if route['limit'] and state['tick'] >= HZ*route['limit']:
                _settle(state, route, False)
                return


def recover(state):
    """回到已通过的上一处航标，不倒退进度或计时。"""
    if state['result']:
        return
    from math import atan2
    marks = ROUTES[state['route']]['marks']
    index = state['leg']
    if index:
        prev, target = marks[index-1], marks[index]
        state['hull'] = _hull(prev['x'], prev['z'], atan2(target['x']-prev['x'], prev['z']-target['z']) % (2*pi))
    else:
        state['hull'] = _hull(*START)
    state['hold'] = 0
    state['resets'] += 1
