"""第二版江岸。桥面、桁架、河道和观景点只在一处定义，长度单位为场景米。"""
import math

# 从河口往西的每个截面为 x、中线 z、半宽。河口宽度与岸线的三个切片对齐。
CREEK = [[-478, -693, 63], [-682, -693, 55], [-912, -646, 49], [-1170, -639, 49],
         [-1490, -738, 55], [-1765, -788, 51], [-2210, -709, 46], [-2800, -693, 43],
         [-5840, -693, 43]]
NORTH, SOUTH = CREEK[0][1]-CREEK[0][2], CREEK[0][1]+CREEK[0][2]
RISE, RAMP = 6.2, 84
DECK = 2.49 + RISE
RAIL = 15
SPAN = (SOUTH - NORTH) / 2


def section(x):
    for (x1, z1, w1), (x2, z2, w2) in zip(CREEK, CREEK[1:]):
        if x >= x2:
            t = max(0, (x - x1)/(x2 - x1))
            return z1+t*(z2-z1), w1+t*(w2-w1)
    return tuple(CREEK[-1][1:])


def on_water(site):
    _, x, z, w, d, *_ = site
    if x > 0:
        return False
    mid, wide = section(x)
    # 同时留出步道和转弯处的楼角。
    return abs(z-mid) < wide + d*.5 + 12 + .16*w


def arcades(sites):
    # 沿街区网格生成排屋与旧仓库。河弯内侧缩短进深，保留亲水步道。
    for col in range(-14, -3):
        for j in range(-8, -3):
            for i in range(3):
                x, z = col*122+(i-1)*31, j*121
                mid, wide = section(x)
                delta = abs(z-mid)
                if delta > wide+90:
                    continue
                outer = delta+42
                depth = int(min(54, outer-(wide+18)))
                if depth < 17:
                    continue
                w = 25 if i == 1 else 28
                z = mid + (-1 if z < mid else 1)*(outer-depth/2)
                if any(abs(x-bx) < (w+bw)/2+3 and abs(z-bz) < (depth+bd)/2+3
                       for _, bx, bz, bw, bd, *_ in sites):
                    continue
                yield ['arcade', x, z, w, depth, 12+(col*7+j*11+i*4) % 13, (col*3+j+i) % 6]


def lanes():
    # 只让原有道路中心线上的三条支路跨河，间隔的街区留给步行。
    for x in (-671, -1159, -1647):
        mid, wide = section(x)
        points = []
        for i in range(-8, 9):
            t = i / 8
            points.append([mid+t*(wide+24), 2.49 + 8.7*(1-t*t)])
        yield dict(x=x, half=8.4, path=points)


def bridge(river):
    sections = []
    # 正桥两跨，每跨八格。坡道与道路曲线使用相同的采样间隔。
    for i in range(-8, 25):
        z = NORTH + i * (SPAN/8 if i >= 0 else RAMP/8)
        if i > 16:
            z = SOUTH + (i-16)*RAMP/8
        y = 2.49 + RISE * max(0, 1 - max(0, NORTH-z, z-SOUTH)/RAMP)
        top = y
        if 0 <= i <= 16:
            top += (10.6, 13.8, 15.8, 16.6, 16.6, 16.6, 15.8, 13.8)[i % 8]
        sections.append([river(z)[0]-42.5, z, y, top])
    return dict(north=NORTH, south=SOUTH, rail=RAIL, ramp=RAMP, rise=RISE, sections=sections, creek=CREEK, lanes=list(lanes()))


def structure(data):
    for crossing in data['lanes']:
        path = crossing['path']
        for (z, y), (z1, y1) in zip(path, path[1:]):
            yield [crossing['x'], (z+z1)/2, crossing['half'], (z1-z)/2, min(y, y1)-1.4, max(y, y1)+.6, 0]
    points = data['sections']
    mid = points[len(points)//2]
    yield [mid[0], mid[1], RAIL+1, 2.4, 0, DECK, 0]
    for (x1, z1, y1, h1), (x2, z2, y2, h2) in zip(points, points[1:]):
        for i in range(3):
            t = (i+.5)/3
            x, z = x1+t*(x2-x1), z1+t*(z2-z1)
            top, y, dz = h1+t*(h2-h1), y1+t*(y2-y1), (z2-z1)/6
            span = NORTH < z < SOUTH
            yield [x, z, RAIL+2.5, dz, y-1.4 if span else 0, y+.3, 0]
            if span:
                yield [x, z, RAIL, dz, top-.8, top+.6, 0]
                for side in (-1, 1):
                    yield [x+side*RAIL, z, 1.1, dz, y, top+.4, 0]


TAKEOFF = ['外白渡桥', -47, 86, -693, -math.pi/2]


def _sight(key, group, name, point, radius, spot, note):
    return dict(key=key, group=group, name=name, point=point, radius=radius, spot=spot, note=note)


SIGHTS = [
    _sight('clock', '江岸', '海关钟影', [-455, 120, -24], 44, 0,
           '从外滩钟楼向东滑翔。飞过钟面上方，看江面从屋脊后展开。'),
    _sight('ferry', '江岸', '十六铺水纹', [45, 20, 536], 46, 4,
           '从浦江水面起飞，沿船迹向北。松开操纵杆，在江风上低飞。'),
    _sight('bridge', '江岸', '外白渡桥', [-317, 74, -693], 49, 5,
           '朝西看两跨钢桁架。桥下的苏州河在这里汇进黄浦江。'),
    _sight('creek', '江岸', '苏河转弯', [-901, 56, -650], 51, 5,
           '越过外白渡桥，循苏州河向西。在第一个弯道稍稍压低机头。'),
    _sight('pearl', '城中', '明珠灯影', [387, 272, -427], 47, 1,
           '从东方明珠西北侧看上球体。收章后向右转，绕开塔柱。'),
    _sight('globe', '城中', '双球映江', [375, 108, -183], 44, 0,
           '飞越江心后微微左转，国际会议中心的两颗玻璃球在塔下。'),
    _sight('circle', '城中', '银色圆环', [600, 39, -329], 46, 1,
           '起飞后轻点左转，同时压低机头约五秒。看到环形天桥就松杆拉平。'),
    _sight('park', '城中', '中心绿地', [1080, 75, -42], 63, 0,
           '从外滩向东，起飞时上推约三秒再松杆。越过楼群，在金茂大厦东北找一片绿地。'),
    _sight('window', '云端', '空中之窗', [1110, 437, 192], 29, 3,
           '迎着环球金融中心顶部的天窗飞。保持机翼水平，从两侧楼身之间穿过。'),
    _sight('spiral', '云端', '云上旋塔', [924, 657, 373], 38, 2,
           '从上海中心上空朝西北出发，看玻璃幕墙沿楼身向上旋转。'),
    _sight('jin', '云端', '金茂塔尖', [892, 456, 63], 42, 3,
           '从天窗穿出后向右转，在阶梯形塔尖上方借一阵风。'),
    _sight('river', '云端', '一江两岸', [83, 390, 120], 82, 3,
           '穿出天窗后向右稍偏，继续飞向江心。暂停取景，转向东面看摩天楼群。'),
]
