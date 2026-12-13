"""连续高度场、坡面、静态碰撞及分区。三维游戏共用，地标与规则来自各地图。"""
import base64
import struct


def clamp(v, a, b):
    return max(a, min(b, v))


class Landscape:
    def __init__(self, land, side, step, limit, rules, *, places, species=(), herds=(), huts=(), pier=()):
        self.side, self.step, self.limit = side, step, limit
        self.huts, self.rules = huts, rules
        # 没有栈桥时用反序边界，任何坐标都落在原有地表。
        self.pier = pier or [1, -1, 1, -1, 0]
        if len(land) != side * side * 3:
            raise ValueError('地形尺寸不符')
        self.heights = struct.unpack_from(f'<{side * side}h', land)
        self.trails = land[side * side * 2:]
        self.cells = {}
        self.objects = []
        self.data = dict(side=side, step=step, limit=limit, rules=rules,
                         places=places, species=species, herds=herds, huts=huts, pier=self.pier,
                         land=base64.b64encode(land).decode(), objects=self.objects)

    def terrain(self, x, z):
        # 固定沿右上到左下拆三角，和绘制索引相同。
        a, b = x / self.step + self.side // 2, z / self.step + self.side // 2
        a, b = clamp(a, 0, self.side - 1.000001), clamp(b, 0, self.side - 1.000001)
        i = int(a) + int(b) * self.side
        u, v = a - int(a), b - int(b)
        h = self.heights
        if u + v <= 1:
            return (h[i] * (1 - u - v) + h[i+1] * u + h[i+self.side] * v) / 16
        return (h[i+self.side+1] * (u + v - 1) + h[i+1] * (1 - v) + h[i+self.side] * (1 - u)) / 16

    def ground(self, x, z):
        y = self.terrain(x, z)
        x0, x1, z0, z1, deck = self.pier
        if x0 <= x <= x1 and z0 <= z <= z1:
            y = max(y, deck)
        return max(-self.rules['depth'], y)

    def footing(self, x, z):
        # 起跳从侧面越过低矮石块后，必须落到石顶。落回地表会把玩家夹进碰撞圆。
        y = self.ground(x, z)
        cx, cz = int(x // 10), int(z // 10)
        for ix in range(cx-1, cx+2):
            for iz in range(cz-1, cz+2):
                for a, b, r, top in self.cells.get((ix, iz), ()):
                    if (x-a)**2 + (z-b)**2 < (r + self.rules['radius'])**2:
                        y = max(y, top)
        return y

    def blocked(self, x, y, z, radius=0):
        for u, v, a, b, h in self.huts:
            if abs(u - x) < a + radius and abs(v - z) < b + radius and y < self.terrain(u, v) + h:
                return True
        cx, cz = int(x // 10), int(z // 10)
        for ix in range(cx-1, cx+2):
            for iz in range(cz-1, cz+2):
                for a, b, r, top in self.cells.get((ix, iz), ()):
                    if y < top and (x-a)**2 + (z-b)**2 < (r + radius)**2:
                        return True
        return False

    def place(self, kind, x, z, size):
        # 草木与石块是有体积的。用格网保存局部碰撞候选，移动时无需遍历整片林。
        r = size * (.018 if kind == 0 else .88)
        cx, cz = int(x // 10), int(z // 10)
        for ix in range(cx-1, cx+2):
            for iz in range(cz-1, cz+2):
                if any((x-u)**2 + (z-v)**2 < (r+w+1.3)**2
                       for u, v, w, *_ in self.cells.get((ix, iz), ())):
                    return
        self.objects.append([kind, x, z, size])
        y = self.terrain(x, z)
        self.cells.setdefault((cx, cz), []).append((x, z, r, y + size * (1 if kind == 0 else .82)))
