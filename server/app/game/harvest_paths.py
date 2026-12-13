"""一次性建立地块入口的反向路线表。车辆按原有碰撞模拟执行，路径不含玩家状态。"""

import math
from array import array


class Roads:
    STEP = 6

    def __init__(self, land, bounds):
        self.limit = land.limit
        self.radius = land.rules["radius"]
        self.half = land.limit // self.STEP
        self.size = self.half * 2 + 1
        self.bounds = bounds
        self.open = bytearray([1]) * (self.size * self.size)
        # 任何相邻格心的连线到端点的最短距离不超过半条对角线，连线可以安全通过。
        margin = self.radius + self.STEP * math.sqrt(0.5) + 0.08
        for group in land.cells.values():
            for x, z, r, _ in group:
                self._reserve(x, z, r + margin, r + margin, True)
        for x, z, a, b, _ in land.huts:
            self._reserve(x, z, a + margin, b + margin, False)

        self.near = [[] for _ in self.open]
        for k, free in enumerate(self.open):
            if not free:
                continue
            side = self.size
            for shift in (1, -1, side, -side, side + 1, side - 1, -side + 1, -side - 1):
                n = k + shift
                if 0 <= n < len(self.open) and abs(n % side - k % side) <= 1 and self.open[n]:
                    self.near[k].append(n)
        self.paths = [self._hints(rect) for rect in bounds]

    def _reserve(self, x, z, w, d, circle):
        first = max(-self.half, math.ceil((x - w) / self.STEP))
        last = min(self.half, math.floor((x + w) / self.STEP))
        for b in range(
            max(-self.half, math.ceil((z - d) / self.STEP)),
            min(self.half, math.floor((z + d) / self.STEP)) + 1,
        ):
            for a in range(first, last + 1):
                if not circle or (a * self.STEP - x) ** 2 + (b * self.STEP - z) ** 2 <= w * w:
                    self.open[self._key(a, b)] = 0

    def _key(self, a, b):
        return a + self.half + (b + self.half) * self.size

    def _point(self, k):
        return ((k % self.size - self.half) * self.STEP, (k // self.size - self.half) * self.STEP)

    def _hints(self, rect):
        left, top, right, bottom = rect
        seen = array("h", [-1]) * len(self.open)
        queue = []
        for a in range(math.ceil((left + 1) / self.STEP), math.floor((right - 1) / self.STEP) + 1):
            for b in range(math.ceil((top + 1) / self.STEP), math.floor((bottom - 1) / self.STEP) + 1):
                k = self._key(a, b)
                if self.open[k]:
                    queue.append(k)
                    seen[k] = k
        for k in queue:
            for n in self.near[k]:
                if seen[n] < 0:
                    seen[n] = k
                    queue.append(n)
        return seen

    def route(self, world, x, z, index):
        """返回稀疏转向点。若在过密的外围树林中，则等待玩家先驶回空地。"""
        left, top, right, bottom = self.bounds[index]
        if left <= x <= right and top <= z <= bottom:
            return []
        a, b = round(x / self.STEP), round(z / self.STEP)
        prev = self.paths[index]
        start = self._key(a, b)
        if prev[start] < 0:
            start = self._entrance(world, prev, x, z, a, b)
            if start < 0:
                return None
        turns = (
            [self._point(start)]
            if math.hypot(x - self._point(start)[0], z - self._point(start)[1]) > 0.12
            else []
        )
        k = start
        while prev[k] != k:
            nxt = prev[k]
            if nxt - k != prev[nxt] - nxt:
                turns.append(self._point(nxt))
            k = nxt
        return turns

    def _entrance(self, world, prev, x, z, a, b):
        options = []
        for j in range(max(-self.half, b - 3), min(self.half, b + 3) + 1):
            for i in range(max(-self.half, a - 3), min(self.half, a + 3) + 1):
                k = self._key(i, j)
                if prev[k] < 0:
                    continue
                u, v = self._point(k)
                options.append((math.hypot(x - u, z - v), k, u - x, v - z))
        for distance, k, dx, dz in sorted(options)[:12]:
            n = max(1, math.ceil(distance / 0.47))
            for t in range(1, n):
                u, v = x + dx * t / n, z + dz * t / n
                if world.blocked(u, world.ground(u, v) + 0.55, v, self.radius + 0.08):
                    break
            else:
                return k
        return -1
