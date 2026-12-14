"""野境追踪。纯引擎，每帧 50 毫秒，输入在世界坐标中。"""
import math

from .landscape import clamp
from . import wild_pack, wild_cycle, wild_trails, wild_young, wild_weather
from .wild_world import HUNT as H, RULES as R, Range


def _animal(i, spawns):
    _, x, z = spawns[i]
    return dict(x=x, z=z, yaw=math.sin(i*13.2)*3, flight=0, alarm=-100, daze=0, down=0, speed=0)


def start(world: Range):
    p = world.data['places'][0]
    spawns = world.data['spawns']
    state = dict(tick=0, meters=0, x=p['x'], z=p['z'], y=world.ground(p['x'], p['z']), yaw=p['yaw'],
                energy=100, food=90, carry=0, stock=0, xp=0, talents=[0 for _ in world.data['hunt']['talents']],
                found=[0], kills=[0 for _ in world.data['species']], hidden=0, chapter=0, leaps=0,
                leap=0, ready=0, hit=False, stealth=False, sprint=False, speed=0,
                beasts=[_animal(i, spawns) for i in range(len(spawns))])
    state['cycle'] = wild_cycle.start()
    state['trail'] = wild_trails.start()
    state['pup'] = wild_young.start()
    state['weather'] = wild_weather.start()
    if 'family' in world.data:
        state['pack'] = wild_pack.start()
    return state


def rank(s):
    return sum(s['xp'] >= n for n in H['ranks'])


def factor(s, i, book=H):
    return 1 + s['talents'][i] * book['talents'][i]['step'] * .01


def learn(s, i, book=H):
    if not 0 <= i < len(book['talents']) or s['talents'][i] >= book['talents'][i]['cap']:
        raise ValueError('这项能力不能再提升')
    if rank(s) <= 1 + sum(s['talents']):
        raise ValueError('需要更多天赋点')
    s['talents'][i] += 1


def progress(s):
    if 'cat' in s:
        return dict(hare=s['kills'][0], deer=s['kills'][1], goat=s['kills'][2], stock=s['stock'],
                    west=int(1 in s['found']), east=int(2 in s['found']), south=int(5 in s['found']),
                    chain=s['cat']['best'], prints=len(s['cat']['prints']))
    if 'pod' in s:
        return dict(calls=s['pod']['calls'], sweeps=s['pod']['sweeps'], stock=s['stock'],
                    trout=s['kills'][1], gold=s['kills'][2], deep=int(s['water']['deep']),
                    west=int(1 in s['found']), ice=int(4 in s['found']), twins=int(5 in s['found']),
                    shells=len(s['water']['shells']))
    if 'water' in s:
        return dict(carp=s['kills'][0], trout=s['kills'][1], gold=s['kills'][2], stock=s['stock'],
                    west=int(1 in s['found']), twins=int(5 in s['found']), deep=int(s['water']['deep']),
                    shells=len(s['water']['shells']))
    if 'sail' in s:
        return dict(hare=s['kills'][0], marmot=s['kills'][1], bird=s['kills'][2],stock=s['stock'],
                    climbs=s['sail']['climbs'], combo=s['sail']['best'],soar=len(s['air']['used']),
                    west=int(1 in s['found']), east=int(2 in s['found']),moon=int(3 in s['found']),
                    ice=int(4 in s['found']),twins=int(5 in s['found']))
    if 'air' in s:
        count = len(s['air']['used'])
        return dict(hare=s['kills'][0], marmot=s['kills'][1], bird=s['kills'][2],
                    soar=count, thermals=count, stock=s['stock'],
                    west=int(1 in s['found']), east=int(2 in s['found']))
    return dict(hare=s['kills'][0], deer=s['kills'][1], goat=s['kills'][2], stock=s['stock'],
                birch=int(1 in s['found']), bay=int(2 in s['found']))


def _story(s, book=H):
    values = progress(s)
    while s['chapter'] < len(book['story']):
        chapter = book['story'][s['chapter']]
        if values[chapter['field']] < chapter['goal']:
            break
        s['chapter'] += 1
        s['xp'] += book['quest']


def _stash(s):
    s['stock'] += s['carry']
    s['carry'] = 0


def travel(w, s, i):
    if i not in s['found']:
        raise ValueError('先亲自发现这座巢穴')
    d = w.data['places'][i]
    if 'trail' in s:
        wild_trails.begin(s, -1)
    _stash(s)
    s.update(x=d['x'], z=d['z'], y=w.ground(d['x'], d['z']), yaw=d['yaw'], leap=0,
             energy=100, speed=0, stealth=False, sprint=False, food=max(55, s['food']))
    wild_pack.regroup(w, s)
    _story(s, w.data['hunt'])


def _sites(w, s):
    for i, d in enumerate(w.data['places']):
        if abs(d['x'] - s['x']) > w.rules['explore']:
            continue
        distance = math.hypot(d['x'] - s['x'], d['z'] - s['z'])
        if 'air' in s:
            distance = math.hypot(distance, s['y']-w.ground(d['x'], d['z']))
        if distance <= w.rules['explore'] and i not in s['found']:
            s['found'].append(i)
            s['xp'] += w.data['hunt']['discovery']
            _story(s, w.data['hunt'])
        if s['carry'] and distance < w.data['hunt']['stash']:
            _stash(s)
            _story(s, w.data['hunt'])


def _capture(w, s, a, k, surprise):
    prey = w.data['species'][k]
    a.update(down=s['tick'] + prey['delay'], speed=0, flight=0, daze=0)
    s['kills'][k] += 1
    s['hidden'] += int(surprise)
    s['carry'] += prey['rations']
    wild_cycle.credit(w, s, a)
    wild_young.observe(w, s, k)
    wild_weather.credit(w, s, k)
    s['xp'] += prey['xp'] + (w.data['hunt']['hiddenBonus'] if surprise else 0)
    s['food'] = min(100, s['food'] + prey['restore'])
    s['energy'] = min(100, s['energy'] + w.data['hunt']['recoverHunt'])
    _story(s, w.data['hunt'])


def wind(tick):
    # 朝向用北为零，顺时针为正。顺风接近猎物会更早被发现。
    base, period, swing, drift = H['breeze']
    return base + math.sin(tick*period)*swing + tick*drift


def _pack(w, s):
    tick = s['tick']
    spawns, book = w.data['spawns'], w.data['hunt']
    air = s.get('air')
    cat = s.get('cat')
    scent = (H['stalk'] if s['stealth'] else H['dash'] if s['sprint'] else 1) * factor(s, 1)
    if air:
        scent = factor(s, 1, book)
    if cat and s['leap']:
        scent *= w.data['cat']['slow']
    wx, wz = math.sin(wind(tick)), -math.cos(wind(tick))
    for i, a in enumerate(s['beasts']):
        if a['down']:
            if tick < a['down']:
                continue
            a = s['beasts'][i] = _animal(i, spawns)
        dx, dz = a['x']-s['x'], a['z']-s['z']
        dist = math.hypot(dx, dz)
        if dist > book['view']:
            # 远处结束逃逸后回到各自的活动点。已捕获者保留原有再生时间。
            if a['flight'] and tick > a['flight']:
                s['beasts'][i] = _animal(i, spawns)
            continue
        k, home_x, home_z = spawns[i]
        prey = w.data['species'][k]
        if air:
            dist = math.hypot(dist, s['y']-w.ground(a['x'],a['z'])-prey['center'])
        if cat and s['leap']:
            dist = math.hypot(dist, max(0, abs(s['y'] - w.ground(a['x'], a['z'])) - prey['center']))
        attack = not cat or (cat['shelf'] < 0 and s['leap'] <= w.data['cat']['reachFrames'] and cat['target'] in (-1, i))
        if attack and s['leap'] and not s['hit'] and dist <= book['touch'] + prey['size']:
            if not w.blocked(a['x']-dx*.5, s['y']+.32, a['z']-dz*.5, .07):
                surprise = a['flight'] <= tick or tick - a['alarm'] <= book['ambush']
                if cat and cat['high']:
                    surprise = True
                s['hit'] = True
                if prey['vigor'] == 1 or surprise or a['daze'] > tick:
                    wild_pack.credit(s, i)
                    _capture(w, s, a, k, surprise)
                    if cat and cat['high']:
                        cat['drops'] += 1
                        s['xp'] += w.data['cat']['bonus']
                        s['carry'] += 1
                    continue
                a['daze'] = tick + H['daze']
                a['flight'] = tick + H['aggro']
                a['alarm'] = tick - book['ambush'] - 1
        exposed = (wx*dx + wz*dz) / max(.001, dist)
        # 扑跃锁定前一刻的姿态，避免潜伏后刚起跳就丢失突袭。
        hidden = cat and s['leap'] and cat['shelf'] < 0 and cat['target'] == i
        if not hidden and dist < prey['alert'] * scent * (1 + book['wind']*exposed):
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
        speed = power * (R['swim'] if swim else w.data['hunt']['walk'] if s['stealth']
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
    if "pack" in s:
        wild_pack.advance(w, s, flags & 8)
    _pack(w, s)
    if speed:
        _sites(w, s)
    if s['leap']:
        s['leap'] -= 1


def _trail(w, s):
    wild_young.advance(w, s)
    if wild_weather.advance(w, s):
        _story(s, w.data['hunt'])
    if wild_trails.advance(w, s):
        _story(s, w.data['hunt'])


def advance(w, s, orders):
    # 扑跃和长嗥位只在一批的首帧生效，长按不会重复触发。
    for n, ax, az, flags in orders:
        for frame in range(n):
            _step(w, s, ax, az, flags if not frame else flags & 3)
            _trail(w, s)
