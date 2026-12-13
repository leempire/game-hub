import { meters } from '../ridge/world';
import type { Habitat } from './sim';

type Point = { x: number; z: number };
/** 只在标记静态目标时寻路。沿水面避开海岛，简化成少数几个可见的转弯点。
 * 不自动前进，玩家上推摇杆才会获得朝向辅助。 */
export function channel(w: Habitat, p: Point, target: Point) {
  const rules = w.data.water!;
  const open = (x: number, z: number) =>
    w.height(x, z) + rules.floor + 0.5 <= rules.surface &&
    !w.blocked(x, rules.surface, z, w.rules.radius + 0.85);
  const straight = (a: Point, b: Point) => {
    const n = Math.ceil(meters(a, b) / 0.8);
    for (let j = 1; j < n; j++) {
      const t = j / n;
      if (!open(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false;
    }
    return true;
  };
  if (straight(p, target)) return [];
  const step = 6,
    r = Math.floor(w.data.limit / step),
    side = 2 * r + 1;
  const key = (x: number, z: number) => x + r + (z + r) * side;
  const xy = (k: number) => ({ x: ((k % side) - r) * step, z: (Math.floor(k / side) - r) * step });
  const start = key(Math.round(p.x / step), Math.round(p.z / step));
  const end = key(Math.round(target.x / step), Math.round(target.z / step));
  const previous = new Int32Array(side * side);
  previous.fill(-1);
  previous[start] = start;
  const nodes = [start];
  const score = new Float32Array(previous.length);
  // 离目的地较近的水格优先，尤其避免跨湖寻路时遍历整张图。
  while (nodes.length && previous[end] < 0) {
    let nearest = 0;
    for (let i = 1; i < nodes.length; i++) if (score[nodes[i]] < score[nodes[nearest]]) nearest = i;
    const k = nodes[nearest];
    nodes[nearest] = nodes[nodes.length - 1];
    nodes.pop();
    const pos = k === start ? p : xy(k);
    for (const delta of [1, -1, side, -side, side - 1, side + 1, 1 - side, -side - 1]) {
      const next = k + delta;
      if (previous[next] !== -1) continue;
      if (Math.abs((next % side) - (k % side)) > 1) continue;
      const q = next === end ? target : xy(next);
      if (next !== end && !open(q.x, q.z)) {
        previous[next] = -2;
        continue;
      }
      // 格心之间也可能有突出的浅滩或石头。某条边不通时仍允许从另一侧进入。
      if (!straight(pos, q)) continue;
      previous[next] = k;
      score[next] = (target.x - q.x) ** 2 + (target.z - q.z) ** 2;
      nodes.push(next);
    }
  }
  if (previous[end] < 0) return [];
  const points = [target];
  for (let i = previous[end]; i !== start; i = previous[i]) points.push(xy(i));
  const path: Point[] = [];
  let last = p;
  for (let i = points.length - 2; i >= 0; i--) {
    if (!straight(last, points[i])) {
      last = points[i + 1];
      path.push(last);
    }
  }
  return path;
}
