"""账号个人最快航迹。离散样本仅供回放，物理碰撞仍按原始精度计算。"""

LIMIT = 640


def sample(run, force=False):
    path = run.get('_path')
    if path is None:
        return
    tick = run['ticks']
    if not force and tick % path['stride']:
        return
    # 分米与毫弧度。碰撞与复位的次数用于标出不能跨越插值的断点。
    p = run['plane']
    point = [tick, round(p['x']*10), round(p['y']*10), round(p['z']*10),
             round(p['heading']*1000), round(p['pitch']*1000), round(p['bank']*1000),
             run['resets'] + run['hits']]
    points = path['points']
    if points and points[-1][0] == tick:
        points[-1] = point
        return
    if len(points) >= LIMIT:
        del points[1::2]
        path['stride'] = min(path['stride'] * 2, 1800)
    points.append(point)


def begin(run, hz):
    """仅新开局录制，中途升级的旧存档不会伪造前半程轨迹。"""
    run['_path'] = dict(stride=max(1, hz // 5), points=[])
    sample(run, True)


def save(best, run):
    trace = run.get('_path')
    if not trace or not run.get('splits'):
        return
    sample(run, True)
    if not best.get('fast') or run['ticks'] < best['fast']['ticks']:
        best['fast'] = dict(ticks=run['ticks'], splits=list(run['splits']))
        best['_path'] = trace['points']
    del run['_path']
