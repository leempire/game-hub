"""野境追踪。纯引擎，每帧 50 毫秒，输入在世界坐标中。"""
import math

from .landscape import clamp
from .wild_world import DENS, HUNT as H, PREY, RULES as R, SPAWNS, Range


def _animal(i):
    _, x, z = SPAWNS[i]
    return dict(x=x, z=z, yaw=math.sin(i*13.2)*3, flight=0, alarm=-100, daze=0, down=0, speed=0)


def start(world: Range):
    p = DENS[0]
    return dict(tick=0, meters=0, x=p['x'], z=p['z'], y=world.ground(p['x'], p['z']), yaw=p['yaw'],
                energy=100, food=90, carry=0, stock=0, xp=0, talents=[0 for _ in H['talents']],
                found=[0], kills=[0 for _ in PREY], hidden=0, chapter=0, leaps=0,
                leap=0, ready=0, hit=False, stealth=False, sprint=False, speed=0,
                beasts=[_animal(i) for i in range(len(SPAWNS))])


def rank(s):
    return sum(s['xp'] >= n for n in H['ranks'])


def factor(s, i):
    return 1 + s['talents'][i] * H['talents'][i]['step'] * .01


def learn(s, i):
    if not 0 <= i < len(H['talents']) or s['talents'][i] >= H['talents'][i]['cap']:
        raise ValueError('这项能力不能再提升')
    if rank(s) <= 1 + sum(s['talents']):
        raise ValueError('需要更多天赋点')
    s['talents'][i] += 1


def progress(s):
    return dict(hare=s['kills'][0], deer=s['kills'][1], goat=s['kills'][2], stock=s['stock'],
                birch=int(1 in s['found']), bay=int(2 in s['found']))


def _story(s):
    values = progress(s)
    while s['chapter'] < len(H['story']):
        chapter = H['story'][s['chapter']]
        if values[chapter['field']] < chapter['goal']:
            break
        s['chapter'] += 1
        s['xp'] += H['quest']


def _stash(s):
    s['stock'] += s['carry']
    s['carry'] = 0


def travel(w, s, i):
    if i not in s['found']:
        raise ValueError('先亲自发现这座巢穴')
    d = DENS[i]
    _stash(s)
    s.update(x=d['x'], z=d['z'], y=w.ground(d['x'], d['z']), yaw=d['yaw'], leap=0,
             energy=100, speed=0, stealth=False, sprint=False, food=max(55, s['food']))
    _story(s)


def _sites(s):
    for i, d in enumerate(DENS):
        if abs(d['x'] - s['x']) > R['explore']:
            continue
        distance = math.hypot(d['x'] - s['x'], d['z'] - s['z'])
        if distance <= R['explore'] and i not in s['found']:
            s['found'].append(i)
            s['xp'] += H['discovery']
            _story(s)
        if s['carry'] and distance < H['stash']:
            _stash(s)
            _story(s)


def _capture(s, a, k, surprise):
    prey = PREY[k]
    a.update(down=s['tick'] + prey['delay'], speed=0, flight=0, daze=0)
    s['kills'][k] += 1
    s['hidden'] += int(surprise)
    s['carry'] += prey['rations']
    s['xp'] += prey['xp'] + (H['hiddenBonus'] if surprise else 0)
    s['food'] = min(100, s['food'] + prey['restore'])
    s['energy'] = min(100, s['energy'] + H['recoverHunt'])
    _story(s)


def wind(tick):
    # 朝向用北为零，顺时针为正。顺风接近猎物会更早被发现。
    base, period, swing, drift = H['breeze']
    return base + math.sin(tick*period)*swing + tick*drift


def _pack(w, s):
    tick = s['tick']
    scent = (H['stalk'] if s['stealth'] else H['dash'] if s['sprint'] else 1) * factor(s, 1)
    wx, wz = math.sin(wind(tick)), -math.cos(wind(tick))
    for i, a in enumerate(s['beasts']):
        if a['down']:
            if tick < a['down']:
                continue
            a = s['beasts'][i] = _animal(i)
        dx, dz = a['x']-s['x'], a['z']-s['z']
        dist = math.hypot(dx, dz)
        if dist > H['view']:
            # 远处结束逃逸后回到各自的活动点。已捕获者保留原有再生时间。
            if a['flight'] and tick > a['flight']:
                s['beasts'][i] = _animal(i)
            continue
        k, home_x, home_z = SPAWNS[i]
        prey = PREY[k]
        if s['leap'] and not s['hit'] and dist <= H['touch'] + prey['size']:
            if not w.blocked(a['x']-dx*.5, s['y']+.32, a['z']-dz*.5, .07):
                surprise = a['flight'] <= tick or tick - a['alarm'] <= H['ambush']
                s['hit'] = True
                if prey['vigor'] == 1 or surprise or a['daze'] > tick:
                    _capture(s, a, k, surprise)
                    continue
                a['daze'] = tick + H['daze']
                a['flight'] = tick + H['aggro']
                a['alarm'] = tick - H['ambush'] - 1
        exposed = (wx*dx + wz*dz) / max(.001, dist)
        # 扑跃锁定前一刻的姿态，避免潜伏后刚起跳就丢失突袭。
        if dist < prey['alert'] * scent * (1 + H['wind']*exposed):
            if not a['flight'] or a['flight'] < tick:
                a['alarm'] = tick
            a['flight'] = tick + H['aggro']
        fleeing = a['flight'] > tick
        if fleeing:
            yaw = math.atan2(dx, -dz) + prey['zig'] * math.sin(tick*.179+i*13.4)
            speed = prey['speed'] * (.58 if tick-a['alarm'] < 7 else 1)
            if a['daze'] > tick:
                speed *= H['slowed']
        else:
            # 间歇取食。受惊后先回栖息地再小范围游走。
            phase = tick*.011+i*1.7
            u, v = home_x+2.3*math.sin(phase)-a['x'], home_z+1.8*math.cos(phase*.77)-a['z']
            away = math.hypot(u, v)
            if away < .45 or (away < 5 and math.cos(phase*.81) > .07):
                a['speed'] = 0
                continue
            yaw = math.atan2(u, -v)
            speed = 2.45 if away > 6 else .95
        stride = speed / R['rate']
        # 岸边和树丛优先侧移，避免穿过树干或沉入河床。
        turn = 1 if i % 2 else -1
        a['speed'] = 0
        for off in (0, 1.16*turn, -1.16*turn, 2.12*turn, -2.12*turn, math.pi):
            heading = yaw + off
            x, z = a['x'] + math.sin(heading)*stride, a['z'] - math.cos(heading)*stride
            if abs(x) > w.limit-1 or abs(z) > w.limit-1:
                continue
            y = w.terrain(x, z)
            if y > -.18 and not w.blocked(x, y+.13, z, prey['size']*.46):
                a.update(x=x, z=z, yaw=heading, speed=speed)
                break


def _step(w, s, ax, az, flags):
    s['tick'] += 1
    moving = ax != 0 or az != 0
    swim = s['y'] <= -R['depth']+.001
    if not s['leap']:
        if moving:
            s['yaw'] = math.atan2(ax, -az)
        s['stealth'] = bool(flags & 1) and not swim
        s['sprint'] = bool(flags & 2 and moving and not swim and not s['stealth']
                           and s['energy'] >= (H['drain'] if s['sprint'] else 4))
        if flags & 4 and not swim and s['ready'] <= s['tick'] and s['energy'] >= H['cost']:
            s['energy'] -= H['cost']
            s['leap'] = H['leap']
            s['leaps'] += 1
            s['ready'] = s['tick'] + H['cooldown']
            s['hit'] = False
    if s['leap']:
        speed = H['jumpSpeed'] * factor(s, 2)
    else:
        power = min(1, math.hypot(ax, az)/100)
        speed = power * (R['swim'] if swim else H['walk'] if s['stealth']
                         else R['run']*factor(s, 0) if s['sprint'] else R['speed'])
        if s['sprint']:
            s['energy'] = max(0, s['energy'] - H['drain'])
        else:
            gain = H['recovery'] * factor(s, 3) * (.68 if moving else 1.45) * (.39 + .0061*s['food'])
            s['energy'] = min(100, s['energy'] + gain)
    s['food'] = max(0, s['food'] - H['digestion'] * (2 if s['sprint'] else 1) if moving else s['food'])
    s['speed'] = speed
    if speed:
        x, z = s['x'], s['z']
        dx, dz = math.sin(s['yaw']) * speed/R['rate'], -math.cos(s['yaw']) * speed/R['rate']
        slope = clamp((w.ground(x+dx, z+dz) - s['y']) * R['rate'] / speed, 0, 1.2)
        drag = 1 / math.sqrt(1 + slope*slope)
        u, v = clamp(x+dx*drag, -w.limit, w.limit), clamp(z+dz*drag, -w.limit, w.limit)
        if w.blocked(u, min(s['y'], w.ground(u, z))+.11, z, R['radius']):
            u = x
        if w.blocked(u, min(s['y'], w.ground(u, v))+.11, v, R['radius']):
            v = z
        s['meters'] += math.hypot(u-x, v-z)
        s.update(x=u, z=v, y=w.ground(u, v))
    _pack(w, s)
    if speed:
        _sites(s)
    if s['leap']:
        s['leap'] -= 1


def advance(w, s, orders):
    # 跳跃位只在一批的首帧生效，长按不会重复触发。
    for n, ax, az, flags in orders:
        for frame in range(n):
            _step(w, s, ax, az, flags if not frame else flags & 3)
