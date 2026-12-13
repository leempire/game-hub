import type { Habitat, Wolf } from './sim';
import { clamp } from '../ridge/world';

export interface Crags {
  shelves: [number, number][];
  distance: number;
  climb: number;
  gain: number;
  drop: number;
  aim: number;
  bonus: number;
  prints: number;
  link: number;
  refund: number;
  recovery: number;
  cost: number;
  arch: number;
  rise: number;
  minHop: number;
  maxClimb: number;
  up: number;
  down: number;
  turn: number;
  near: number;
  reachFrames: number;
  lead: number;
  leadTime: number;
  slow: number;
}
export interface Leopard {
  prints: number[];
  last: number;
  streak: number;
  best: number;
  until: number;
  drops: number;
  shelf: number;
  target: number;
  high: boolean;
  origin: number[];
  end: number[];
  arch: number;
}

export function ledge(w: Habitat, s: Wolf, local = true) {
  const c = w.data.cat,
    p = s.cat;
  if (!c || !p) return -1;
  let best = Infinity,
    index = -1;
  for (let i = 0; i < c.shelves.length; i++) {
    const [x, z] = c.shelves[i];
    const d = Math.hypot(x - s.x, z - s.z);
    if (local && (d <= c.minHop || d > c.climb || w.ground(x, z) > s.y + c.maxClimb)) continue;
    const score = d + (p.prints.includes(i) ? w.data.limit * 4 : 0);
    if (score < best) {
      best = score;
      index = i;
    }
  }
  return index;
}

export function approach(w: Habitat, s: Wolf, a: { x: number; z: number }) {
  const c = w.data.cat!;
  const drop = s.y - w.ground(a.x, a.z);
  return {
    drop,
    reach:
      c.distance * (1 + s.talents[2] * w.data.hunt.talents[2].step * 0.01) + (drop >= c.drop ? c.gain : 0),
  };
}

function seek(w: Habitat, s: Wolf, yaw: number) {
  const c = w.data.cat!;
  let index = -1,
    best = 1000;
  for (let i = 0; i < s.beasts.length; i++) {
    const a = s.beasts[i];
    if (a.down) continue;
    const x = a.x - s.x,
      z = a.z - s.z,
      d = Math.hypot(x, z);
    if (d > c.distance * (1 + s.talents[2] * w.data.hunt.talents[2].step * 0.01) + c.gain) continue;
    const { reach, drop } = approach(w, s, a);
    if (d > reach || drop < -c.up || drop > c.down) continue;
    const diff = Math.atan2(x, -z) - yaw;
    const turn = Math.abs(Math.atan2(Math.sin(diff), Math.cos(diff)));
    const score = d + turn * c.turn;
    if ((turn <= c.aim || d < c.near) && score < best) {
      best = score;
      index = i;
    }
  }
  return index;
}

export function arc(w: Habitat, s: Wolf, yaw: number, shelf = -1) {
  const c = w.data.cat!,
    frames = w.data.hunt.leap;
  let x,
    z,
    target = -1;
  if (shelf >= 0) [x, z] = c.shelves[shelf];
  else {
    target = seek(w, s, yaw);
    if (target >= 0) {
      const a = s.beasts[target],
        lead = Math.min(c.lead, a.speed * c.leadTime);
      x = a.x + Math.sin(a.yaw) * lead;
      z = a.z - Math.cos(a.yaw) * lead;
    } else {
      const d = c.distance * (1 + s.talents[2] * w.data.hunt.talents[2].step * 0.01);
      x = s.x + Math.sin(yaw) * d;
      z = s.z - Math.cos(yaw) * d;
    }
  }
  x = clamp(x, -w.data.limit, w.data.limit);
  z = clamp(z, -w.data.limit, w.data.limit);
  const y = w.ground(x, z);
  if (w.blocked(x, y + 0.04, z, w.rules.radius)) return null;
  let arch = c.arch;
  const u = s.x,
    h = s.y,
    v = s.z;
  for (let k = 1; k < frames; k++) {
    const t = k / frames;
    const needed =
      (w.ground(u + (x - u) * t, v + (z - v) * t) - (h + (y - h) * t) + 0.08) / (4 * t * (1 - t));
    if (needed > c.rise) return null;
    arch = Math.max(arch, needed);
  }
  for (let k = 1; k < frames; k++) {
    const t = k / frames;
    if (
      w.blocked(
        u + (x - u) * t,
        h + (y - h) * t + arch * 4 * t * (1 - t) + 0.05,
        v + (z - v) * t,
        w.rules.radius,
      )
    )
      return null;
  }
  return { origin: [u, h, v], end: [x, y, z], arch, shelf, target, high: shelf < 0 && h - y >= c.drop };
}

export function spring(w: Habitat, s: Wolf, ax: number, az: number, flags: number) {
  const c = w.data.cat!,
    cat = s.cat!,
    h = w.data.hunt;
  const hop = !!(flags & 8);
  if (flags & 12 && !s.leap && s.tick >= s.ready && s.energy >= (hop ? c.cost : h.cost)) {
    const i = hop ? ledge(w, s) : -1;
    const path = hop && i < 0 ? null : arc(w, s, ax || az ? Math.atan2(ax, -az) : s.yaw, i);
    if (path) {
      Object.assign(cat, path);
      s.yaw = Math.atan2(path.end[0] - s.x, s.z - path.end[2]);
      s.hit = s.sprint = false;
      s.leap = h.leap;
      s.ready = s.tick - 1 + (hop ? c.recovery : h.cooldown);
      s.energy -= hop ? c.cost : h.cost;
      s.leaps++;
    }
  }
  if (!s.leap) return false;
  const t = (1 + h.leap - s.leap) / h.leap;
  const [a, b, d] = cat.end,
    [u, y, v] = cat.origin;
  const x = u + (a - u) * t,
    z = v + (d - v) * t;
  const delta = Math.hypot(s.x - x, s.z - z);
  s.x = x;
  s.z = z;
  s.y = y + (b - y) * t + 4 * t * (1 - t) * cat.arch;
  s.speed = delta * w.rules.rate;
  s.meters += delta;
  return true;
}

export function land(w: Habitat, s: Wolf) {
  const c = w.data.cat!,
    cat = s.cat!,
    i = cat.shelf;
  if (i >= 0) {
    if (!cat.prints.includes(i)) {
      cat.prints.push(i);
      s.xp += c.prints;
    }
    const linked = cat.last !== i && cat.until >= s.tick;
    cat.streak = linked ? cat.streak + 1 : 1;
    cat.best = Math.max(cat.best, cat.streak);
    cat.last = i;
    cat.until = s.tick + c.link;
    if (linked) s.energy = Math.min(100, s.energy + c.refund);
  }
  cat.shelf = cat.target = -1;
  cat.high = false;
  cat.origin = [];
  cat.end = [];
  cat.arch = 0;
  s.speed = 0;
}
