"""徒步、地点与快门。以整数帧推进，不读取时钟或存储。"""
import math
from .ridge_world import LIMIT, RULES as R, World, clamp


def travel(world: World, state, site):
    if site not in state['found']:
        raise ValueError('要先到达这里才能返回')
    p = world.data['places'][site]
    x, z = p['x'], p['z']
    state.update(x=x, z=z, y=world.ground(x, z), vy=0, yaw=p['yaw'])


def start(world: World):
    state = dict(tick=0, meters=0, found=[0], best={}, album=[], shots=0)
    travel(world, state, 0)
    return state


def advance(world: World, state, orders):
    # 输入是世界坐标方向的摇杆，末位分别为跳跃、跑步。合并的帧只在首帧起跳。
    x, y, z, vy = (state[k] for k in ('x', 'y', 'z', 'vy'))
    for count, ax, az, flags in orders:
        d = max(100, math.hypot(ax, az))
        if ax or az:
            state['yaw'] = math.atan2(ax, -az)
        for i in range(count):
            floor = world.footing(x, z)
            swim = floor <= -R['depth'] and y <= floor + .001
            if flags & 1 and not i and not swim and y <= floor + .001:
                vy = R['jump']
            if ax or az:
                pace = R['swim'] if swim else (R['run'] if flags & 2 else R['speed'])
                step = pace / (d * R['rate'])
                # 上坡随坡度减速。轴向分解允许沿树干、岩块和木屋滑行。
                rise = world.ground(x + ax * step, z + az * step) - floor
                step /= math.sqrt(1 + clamp(rise * R['rate'] / pace, 0, 2.5) ** 2)
                u = clamp(x + ax * step, -LIMIT, LIMIT)
                v = clamp(z + az * step, -LIMIT, LIMIT)
                if world.blocked(u, y + .18, z, R['radius']):
                    u = x
                if world.blocked(u, y + .18, v, R['radius']):
                    v = z
                state['meters'] += math.hypot(x-u, z-v)
                x, z = u, v
                for j, p in enumerate(world.data['places']):
                    if j not in state['found'] and (p['x']-x)**2 + (p['z']-z)**2 < R['explore']**2:
                        state['found'].append(j)
            next_y = world.footing(x, z)
            if vy or y > floor + .001 or floor - next_y > .54:
                vy -= R['gravity'] / R['rate']
                y += vy / R['rate']
                if y <= next_y:
                    y, vy = next_y, 0
            else:
                y = next_y
        state['tick'] += count
    state.update(x=x, y=y, z=z, vy=vy)


def target(world: World, state, yaw, pitch, zoom, aspect):
    """从眼睛到动物中心逐段检查遮挡，再按视角和取景占比选焦点。"""
    x, y, z = state['x'], state['y'] + R['eyes'], state['z']
    half = math.tan(R['fov'] * .5) / zoom
    s, c, a, b = math.sin(yaw), math.cos(yaw), math.sin(pitch), math.cos(pitch)
    best = (None, 0)
    for herd in world.data['herds']:
        u, h, v = world.animal(herd, state['tick'])
        dx, dy, dz = u-x, h-y, v-z
        front = dx*s - dz*c
        depth = front*b + dy*a
        distance = math.sqrt(dx*dx + dy*dy + dz*dz)
        if depth < .6 or distance > R['reach']:
            continue
        right = (dx*c + dz*s) / (depth * half * aspect)
        up = (dy*b - front*a) / (depth * half)
        off = math.hypot(right, up)
        fill = world.data['species'][herd[0]]['span'] * herd[7] / (2 * depth * half)
        if off > .84 or not .045 <= fill <= 1.4:
            continue
        steps = math.ceil(distance / .34)
        for i in range(1, steps):
            k = i / steps
            px, py, pz = x+dx*k, y+dy*k, z+dz*k
            if py < world.ground(px, pz) or world.blocked(px, py, pz, .055):
                break
        else:
            score = math.floor(100.5 - off * 41 - min(46, abs(fill-.51)*95))
            if score > best[1]:
                best = herd[0], score
    return best


def expose(world: World, state, lens):
    kind, score = target(world, state, **lens)
    state['shots'] += 1
    places = world.data['places']
    site = min(range(len(places)), key=lambda i: (places[i]['x']-state['x'])**2
               + (places[i]['z']-state['z'])**2)
    shot = dict(lens, no=state['shots'], kind=kind, score=score, site=site, tick=state['tick'],
                x=state['x'], y=state['y'] + R['eyes'], z=state['z'])
    state['album'] = [shot, *state['album'][:R['album'] - 1]]
    if kind is not None and state['best'].get(str(kind), {}).get('score', 0) < score:
        state['best'][str(kind)] = shot
    return shot
