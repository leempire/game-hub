"""雾岭行记结伴模式。只接收方向、镜头与交互，地面和落脚由服务器裁决。"""

import math
from copy import deepcopy

from . import ridge
from .ridge_world import RULES, LIMIT

MAX_PLAYERS = 6
HZ = RULES['rate']
STEP = 1 / HZ
TIMER = 3 * HZ
MARK = 20 * HZ
INPUT_LIFE = HZ // 2
EMOTES = ('wave', 'cheer', 'heart')
MAX_SEQ = 2**53 - 1


def _int(x, low, high):
    return type(x) is int and low <= x <= high


def _real(x, low, high):
    return type(x) in (int, float) and low <= x <= high


def _clear(p):
    p.update(dx=0, dz=0, flags=0, expires=0, speed=0)


def _spawn(world, origin, offset):
    # 迎着远景站成浅弧，悬崖边缘把队伍稍微往后移。
    x, z, yaw = origin['x'], origin['z'], origin['yaw']
    h = world.ground(x, z)
    for back in (0.24 * abs(offset), 0.85, 1.55, -0.53):
        a = x + offset * math.cos(yaw) - math.sin(yaw) * back
        b = z + offset * math.sin(yaw) + math.cos(yaw) * back
        y = world.ground(a, b)
        if abs(y - h) < 0.85 and not world.blocked(a, y, b, RULES['radius']):
            return a, y, b
    return x, h, z


def create(players, match, world, host):
    if not 1 <= len(players) <= MAX_PLAYERS or any(p.get('is_bot') for p in players):
        raise ValueError('结伴徒步支持一至六位真人')
    hikers = {}
    for seat, row in enumerate(players):
        a = [0, 1, -1, 2, -2, 3][seat] * 1.04
        x, y, z = _spawn(world, world.data['places'][0], a)
        uid = row['id']
        p = dict(
            id=uid,
            seat=seat,
            name=row.get('nickname') or row['username'],
            x=x,
            y=y,
            z=z,
            vy=0,
            yaw=world.data['places'][0]['yaw'],
            meters=0.0,
            tick=0,
            found=[0],
            seq=0,
            pose='',
            pose_until=0,
            moved=0,
            photos=0,
            discovered=0,
            ready_at={},
            online=bool(row.get('connected')),
            departed=False,
        )
        _clear(p)
        hikers[uid] = p
    return dict(
        players=hikers,
        match=match,
        area=world.data['area'],
        name=world.data['name'],
        frame=0,
        host=host,
        finished=False,
        reason=None,
        found=[0],
        book=dict(shots=0, album=[], best={}, group=0),
        cue=None,
        marker=None,
    )


def stop(gs, uid):
    p = gs['players'].get(uid)
    if p:
        _clear(p)
        p.update(online=False, pose='', pose_until=0)
    if gs['cue'] and gs['cue']['uid'] == uid:
        gs['cue'] = None


def depart(gs, uid):
    p = gs['players'].get(uid)
    if not p or p['departed']:
        return
    stop(gs, uid)
    p['departed'] = True
    if gs['marker'] and gs['marker']['uid'] == uid:
        gs['marker'] = None
    present = [k for k, t in gs['players'].items() if not t['departed']]
    if not present:
        gs.update(finished=True, reason='departed')
    elif uid == gs['host']:
        gs['host'] = present[0]


def checkpoint(gs):
    # 重启时信标、未完成的倒计时和摇杆都作废。照片保留快门当时的数据。
    players = {uid: dict(p, online=False, pose='', pose_until=0) for uid, p in gs['players'].items()}
    for p in players.values():
        _clear(p)
    return dict(gs, players=players, cue=None, marker=None)


def _beside(gs, world, p, target):
    if not target or target is p or target['departed'] or not target['online']:
        raise ValueError('这位旅伴暂时不在队里')
    if abs(target['vy']) > 0.01:
        raise ValueError('等旅伴落地后再前往')
    x, z, yaw = target['x'], target['z'], target['yaw']
    others = [q for q in gs['players'].values() if q is not p and not q['departed']]
    for distance in (1.18, 2.22, 3.3, 4.5):
        for turn in (1, -1, 1.5, -1.5, 0.5, -0.5, 2, 0):
            rad = yaw + turn * math.pi / 2
            a, b = x + math.sin(rad) * distance, z - math.cos(rad) * distance
            if max(abs(a), abs(b)) > LIMIT or any(
                math.hypot(a - q['x'], b - q['z']) < 0.86 for q in others
            ):
                continue
            h = world.ground(a, b)
            if abs(h - target['y']) > 0.98 or world.blocked(a, h, b, RULES['radius']):
                continue
            p.update(x=a, y=h, z=b, vy=0, yaw=yaw)
            return
    raise ValueError('附近没有落脚点，请旅伴移到开阔处')


def tripod(world, p, lens, crew=()):
    """把合影相机架在持机人身后，保留取景方向。沿视线回扫，以免越过山体。"""
    yaw, pitch = lens['yaw'], lens['pitch']
    a, b = math.sin(yaw), math.cos(yaw)
    # 就近把并排站立的队伍居中。保持拍摄方向，远处经过的队员不会拖动镜头。
    left = right = back = 0.0
    for q in crew:
        dx, dz = q['x'] - p['x'], q['z'] - p['z']
        if (
            q.get('departed')
            or not q.get('online')
            or abs(q['y'] - p['y']) > 2.0
            or math.hypot(dx, dz) > 5.8
            or abs(dx * a - dz * b) > 2.8
        ):
            continue
        side = dx * b + dz * a
        left, right = min(left, side), max(right, side)
        back = max(back, dz * b - dx * a)
    center = (left + right) / 2
    span = (right - left) / 2 + 0.67
    aspect = lens['aspect']
    length = min(19.0, max(4.48, 4.6 / aspect + 2.81, span * 2.37 / aspect + back))
    # 先按整条视线上最高的坡度抬高脚架，再回扫树干。
    # 保留头顶的风景，最短距离保证落脚点仍然在画框内。
    anchor = p['y'] + 1.06
    slope = math.tan(0.085 - pitch)
    eye = None
    for i in range(1, 41):
        u = length * math.cos(pitch) * i / 40
        x, z = p['x'] + center * b - u * a, p['z'] + center * a + u * b
        floor = max(world.ground(x, z) + 0.29, 0.25)
        slope = max(slope, (floor - anchor) / u)
        if slope > 1.62:
            break
        y = anchor + u * slope
        if world.blocked(x, y, z, 0.24):
            break
        if math.hypot(u, y - anchor) >= 3.64:
            eye = (x, y, z), 0.085 - math.atan(slope)
    return eye


def _in_frame(world, eye, lens, p):
    yaw, pitch = lens['yaw'], lens['pitch']
    x, y, z = eye
    dx, dy, dz = p['x'] - x, p['y'] + 1.17 - y, p['z'] - z
    front = dx * math.sin(yaw) - dz * math.cos(yaw)
    depth = front * math.cos(pitch) + dy * math.sin(pitch)
    half = math.tan(RULES['fov'] * 0.5) * depth / lens['zoom']
    if depth < 0.35 or depth > RULES['reach']:
        return False
    if (
        abs(dx * math.cos(yaw) + dz * math.sin(yaw)) > half * lens['aspect']
        or abs(dy * math.cos(pitch) - front * math.sin(pitch)) > half
    ):
        return False
    steps = math.ceil(math.hypot(dx, dy, dz) / 0.38)
    for i in range(1, steps):
        t = i / steps
        u, h, v = x + t * dx, y + t * dy, z + t * dz
        if world.ground(u, v) > h or world.blocked(u, h, v, 0.07):
            return False
    return True


def _take(gs, world, p, lens, group, eye):
    book = gs['book']
    # 视点由服务器计算。普通快门不拍到持机人，合影时全员面向镜头。
    x, y, z = eye
    camera = dict(book, tick=gs['frame'], x=x, y=y - RULES['eyes'], z=z)
    shot = ridge.expose(world, camera, lens)
    cast, seen = [], []
    for q in gs['players'].values():
        if q['departed'] or not q['online'] or (p is q and not group):
            continue
        if math.hypot(q['x'] - x, q['z'] - z) > RULES['reach'] + 42:
            continue
        if _in_frame(world, eye, lens, q):
            seen.append(q['id'])
        actor = _pose(q)
        if group:
            actor['yaw'] = math.atan2(x - q['x'], q['z'] - z)
            actor['speed'] = 0
        cast.append(actor)
    shot.update(author=p['id'], group=group, actors=cast, seen=seen)
    book.update(shots=shot['no'], album=camera['album'], best=camera['best'])
    if len(seen) >= 2:
        book['group'] += 1
    p['photos'] += 1


def _lens(data):
    lens = data.get('lens')
    group = data.get('group', False)
    if (
        not isinstance(lens, dict)
        or set(lens) != {'yaw', 'pitch', 'zoom', 'aspect'}
        or not _real(lens['yaw'], -3.142, 3.142)
        or not _real(lens['pitch'], -1.49, 1.49)
        or not _real(lens['aspect'], 0.2, 5)
        or type(lens['zoom']) is not int
        or lens['zoom'] not in RULES['lens']
        or type(group) is not bool
        or (group and (lens['zoom'] != 1 or not -0.78 <= lens['pitch'] <= 0.28))
    ):
        raise ValueError('请检查取景角度和倍率')
    return lens.copy(), group


def command(gs, world, uid, data):
    """返回本次需要可靠广播的操作名。移动只进下一次动态快照。"""
    p = gs['players'].get(uid)
    if not p or p['departed'] or gs['finished'] or data.get('match') != gs['match']:
        return None
    seq = data.get('seq')
    if not _int(seq, 1, MAX_SEQ):
        raise ValueError('无效操作序号')
    if seq <= p['seq']:
        return None
    t, cue = gs['frame'], gs['cue']
    locked = cue is not None and cue['uid'] == uid
    if data.get('type') == 'ridge_input':
        dx, dz, flags = data.get('dx'), data.get('dz'), data.get('flags')
        if (
            not _int(dx, -100, 100)
            or not _int(dz, -100, 100)
            or not _int(flags, 0, 3)
            or set(data) - {'match', 'seq', 'type', 'dx', 'dz', 'flags'}
        ):
            raise ValueError('请只发送方向和步态')
        if not locked:
            # 两次摇杆包可能落在同一帧，未消费的跳跃沿不能被下一包吞掉。
            p.update(dx=dx, dz=dz, flags=flags | (p['flags'] & 1), expires=t + INPUT_LIFE)
        p.update(seq=seq, online=True)
        return None
    op = data.get('op')
    extra = dict(
        meet={'target'},
        marker=set(),
        travel={'site'},
        pose={'pose'},
        photo={'lens', 'group', 'timer'},
        cancel=set(),
        finish=set(),
    )
    if (
        not isinstance(op, str)
        or op not in extra
        or set(data) - {'match', 'type', 'seq', 'op'} - extra[op]
    ):
        raise ValueError('不支持的徒步操作')
    if locked and op not in ('cancel', 'pose', 'finish'):
        raise ValueError('合影倒计时中，请稍候')
    if p['ready_at'].get(op, 0) > t:
        raise ValueError('请稍候再试')
    if op == 'finish':
        if gs['host'] != uid:
            raise ValueError('只有房主可以结束本次行程')
        gs.update(finished=True, reason='complete', cue=None, marker=None)
    elif op == 'marker':
        gs['marker'] = dict(uid=uid, x=p['x'], z=p['z'], until=t + MARK)
    elif op in ('meet', 'travel'):
        if op == 'meet':
            target = data.get('target')
            if type(target) is not int:
                raise ValueError('请选择旅伴')
            _beside(gs, world, p, gs['players'].get(target))
        else:
            site = data.get('site')
            if type(site) is not int or site not in gs['found']:
                raise ValueError('全队还没有到过这里')
            place = world.data['places'][site]
            offset = [0, 1, -1, 2, -2, 3][p['seat']] * 1.04
            x, y, z = _spawn(world, place, offset)
            p.update(x=x, y=y, z=z, yaw=place['yaw'], vy=0)
        _clear(p)
        p.update(moved=seq, pose='', pose_until=0)
    elif op == 'pose':
        pose = data.get('pose')
        if pose not in EMOTES:
            raise ValueError('请选择拍照姿势')
        p.update(pose=pose, pose_until=t + HZ * 6)
    elif op == 'cancel':
        if not locked:
            raise ValueError('当前没有你的合影倒计时')
        gs['cue'] = None
        p['ready_at'].pop('photo', None)
    elif op == 'photo':
        lens, group = _lens(data)
        timer = data.get('timer', False)
        if type(timer) is not bool or timer and not group:
            raise ValueError('倒计时用于合影')
        if timer and cue:
            raise ValueError('已有旅伴发起倒计时')
        if group and (p['y'] < -0.35 or abs(p['vy']) > 0.01):
            raise ValueError('请在岸上站稳后合影')
        if group:
            setup = tripod(world, p, lens, gs['players'].values())
            if setup is None:
                raise ValueError('身后空间不足，请换个位置合影')
            eye, lens['pitch'] = setup
        else:
            eye = (p['x'], p['y'] + RULES['eyes'], p['z'])
        _clear(p)
        p['online'] = True
        if timer:
            gs['cue'] = dict(uid=uid, at=t + TIMER, lens=lens, eye=eye)
        else:
            _take(gs, world, p, lens, group, eye)
    p['seq'] = seq
    p['ready_at'][op] = t + {'photo': 9, 'pose': 6, 'marker': HZ * 2, 'cancel': 0}.get(op, 10)
    return op


def advance(gs, online, world):
    if not online or gs['finished']:
        return False
    gs['frame'] += 1
    t = gs['frame']
    changed = False
    for uid, p in gs['players'].items():
        if p['departed']:
            continue
        if uid not in online:
            if p['online']:
                stop(gs, uid)
            continue
        p['online'] = True
        if p['expires'] < t:
            _clear(p)
        if p['pose'] and p['pose_until'] <= t:
            p['pose'] = ''
        previous = p['meters']
        moving = p['dx'] or p['dz'] or p['flags'] & 1
        if moving or p['vy']:
            ridge.advance(world, p, [(1, p['dx'], p['dz'], p['flags'])])
            p['flags'] &= 2
            if moving:
                p['pose'] = ''
            for i in p['found']:
                if i not in gs['found']:
                    gs['found'].append(i)
                    p['discovered'] += 1
                    changed = True
        p.update(tick=t, speed=(p['meters'] - previous) * HZ)
    if gs['marker'] and gs['marker']['until'] <= t:
        gs['marker'] = None
    cue = gs['cue']
    if cue and cue['at'] <= t:
        p = gs['players'][cue['uid']]
        if p['online'] and not p['departed']:
            _take(gs, world, p, cue['lens'], True, cue['eye'])
            changed = True
        gs['cue'] = None
    return changed


def _pose(p):
    return dict(
        id=p['id'],
        seat=p['seat'],
        x=round(p['x'], 4),
        y=round(p['y'], 4),
        z=round(p['z'], 4),
        vy=round(p['vy'], 4),
        yaw=round(p['yaw'], 5),
        speed=round(p['speed'], 3),
        meters=round(p['meters'], 4),
        pose=p['pose'],
    )


def snapshot(gs, uid=None, *, full=True):
    hikers = [
        dict(_pose(p), online=p['online'], moved=p['moved'], seq=p['seq'], photos=p['photos'])
        for p in gs['players'].values()
        if not p['departed']
    ]
    cue = gs['cue']
    view = dict(
        match=gs['match'],
        frame=gs['frame'],
        host=gs['host'],
        players=hikers,
        found=list(gs['found']),
        marker=gs['marker'],
        cue=dict(
            uid=cue['uid'],
            at=cue['at'],
            eye=cue['eye'],
            pitch=cue['lens']['pitch'],
            yaw=cue['lens']['yaw'],
        )
        if cue
        else None,
    )
    if full:
        view.update(summary(gs), timer=TIMER, emotes=EMOTES)
    if uid is not None:
        view.update(you=uid)
    return view


def summary(gs):
    return dict(
        game='ridge',
        match=gs['match'],
        area=gs['area'],
        name=gs['name'],
        frame=gs['frame'],
        found=list(gs['found']),
        finished=gs['finished'],
        reason=gs['reason'],
        book=deepcopy(gs['book']),
        roster=[
            dict(
                id=p['id'],
                name=p['name'],
                seat=p['seat'],
                meters=round(p['meters']),
                photos=p['photos'],
                departed=p['departed'],
                discoveries=p['discovered'],
            )
            for p in gs['players'].values()
        ],
    )
