import { clamp } from '../ridge/world';
import type { Wolf, Habitat, Beast } from './sim';

export interface PodRules {
  count: number;
  radius: number;
  roundup: number;
  hold: number;
  reuse: number;
  strike: number;
  limit: number;
  xp: number;
  food: number;
}
export interface Pod {
  calls: number;
  sweeps: number;
  best: number;
  ready: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  school: number;
  begin: number;
  formed: number;
  end: number;
  cx: number;
  cy: number;
  cz: number;
}

export function nearestSchool(s: Wolf, b: PodRules, yaw: number) {
  let best = Infinity,
    index = -1;
  for (let i = 0; i < s.beasts.length; i += b.count) {
    let alive = 0,
      score = Infinity;
    for (let j = i; j < i + b.count; j++) {
      const a = s.beasts[j];
      if (a.down) continue;
      const dx = a.x - s.x,
        dz = a.z - s.z,
        dy = a.y! - s.y,
        d = Math.sqrt(dx * dx + dz * dz + dy * dy);
      if (d > b.radius) continue;
      alive++;
      score = Math.min(score, d + 9 * (1 - Math.cos(yaw - Math.atan2(dx, -dz))));
    }
    if (alive >= 2 && score < best) {
      best = score;
      index = i;
    }
  }
  return index;
}

export function packStep(w: Habitat, s: Wolf, flags: number, yaw: number, story: () => void) {
  const p = s.pod!,
    b = w.data.pod!,
    t = s.tick;
  if (s.water!.gasping || t >= p.end) p.school = -1;
  else if (p.school >= 0) {
    let alive = 0;
    for (let i = p.school; i < p.school + b.count; i++) if (!s.beasts[i].down) alive++;
    if (alive < 2) p.school = -1;
  }
  if (flags & 8 && !s.water!.gasping && p.ready <= t) {
    const i = nearestSchool(s, b, yaw);
    if (i >= 0) {
      const fish = s.beasts.slice(i, i + b.count).filter((a) => !a.down);
      const [cx, cy, cz] = (['x', 'y', 'z'] as const).map(
        (k) => fish.reduce((n, a) => n + a[k]!, 0) / fish.length,
      );
      if (w.height(cx, cz) + 3.6 < Math.min(0, cy + 2.6) && !w.blocked(cx, cy, cz, 2)) {
        Object.assign(p, {
          school: i,
          cx,
          cy: Math.min(-1.65, Math.max(w.height(cx, cz) + 2.2, cy)),
          cz,
          begin: t,
          formed: 0,
          end: t + b.roundup + b.hold,
          ready: t + b.reuse,
          calls: p.calls + 1,
        });
        story();
      }
    }
  }
  let x: number, y: number, z: number, pace: number;
  if (p.school >= 0) {
    const phase = (t - p.begin) * 0.104;
    x = p.cx + 7 * Math.cos(phase);
    y = p.cy - 0.45 + Math.sin(phase) * 0.6;
    z = p.cz + 7 * Math.sin(phase);
    pace = 24;
  } else {
    x = s.x + 7 * Math.cos(s.yaw) - 4 * Math.sin(s.yaw);
    y = s.y - 0.43 + 0.32 * Math.sin(t * 0.06);
    z = s.z + 7 * Math.sin(s.yaw) + 4 * Math.cos(s.yaw);
    pace = 21;
  }
  const dx = x - p.x,
    dy = y - p.y,
    dz = z - p.z,
    distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const rate = w.rules.rate,
    f = Math.min(pace / rate / Math.max(0.01, distance), 0.45),
    u = p.x + dx * f,
    v = p.z + dz * f;
  const floor = w.height(u, v) + 1.2;
  if (floor > -0.75 || w.blocked(u, Math.max(floor, p.y + dy * f), v, 0.84)) {
    p.speed = 0;
    if (p.school < 0 && distance > 22) Object.assign(p, { x: s.x, y: s.y, z: s.z, yaw: s.yaw });
    return;
  }
  p.x = u;
  p.y = clamp(p.y + dy * f, floor, -0.75);
  p.z = v;
  p.speed = distance * f * rate;
  if (distance > 0.14) p.yaw = Math.atan2(dx, -dz);
  if (p.school >= 0 && !p.formed && t - p.begin >= b.roundup && distance < 5) p.formed = t;
}

export function corral(w: Habitat, s: Wolf, i: number, a: Beast) {
  const p = s.pod!,
    b = w.data.pod!;
  if (p.school < 0 || i < p.school || i >= p.school + b.count) return false;
  const t = s.tick - p.begin,
    theta = (i - p.school) * 1.57 + t * 0.081;
  const radius = 1.23 + Math.max(0, 1 - t / b.roundup) * 4.23;
  const dx = p.cx + radius * Math.sin(theta) - a.x,
    dy = p.cy + 0.48 * Math.sin(theta * 2) - a.y!,
    dz = p.cz + radius * Math.cos(theta) - a.z;
  const f = Math.min(0.26, 0.65 / Math.max(0.01, Math.sqrt(dx * dx + dy * dy + dz * dz)));
  const x = a.x + dx * f,
    z = a.z + dz * f,
    floor = w.height(x, z) + 0.5,
    y = clamp(a.y! + dy * f, floor, -0.55);
  if (floor > -0.55 || w.blocked(x, y, z, 0.5)) return false;
  a.x = x;
  a.y = y;
  a.z = z;
  a.speed = Math.hypot(dx, dz) * f * w.rules.rate;
  a.yaw = Math.atan2(dx, -dz);
  a.flight = 0;
  a.alarm = -100;
  return true;
}
export function sweep(
  w: Habitat,
  s: Wolf,
  i: number,
  capture: (a: Beast, k: number, surprise: boolean) => void,
  story: () => void,
) {
  const p = s.pod!,
    b = w.data.pod!,
    k = p.school;
  if (k < 0 || !p.formed || i < k || i >= k + b.count) return;
  let taken = 1;
  for (let j = k; j < k + b.count; j++) {
    const a = s.beasts[j];
    if (a.down || taken >= b.limit) continue;
    const dx = a.x - s.x,
      dy = a.y! - s.y,
      dz = a.z - s.z;
    if (dx ** 2 + dy ** 2 + dz ** 2 > b.strike ** 2) continue;
    const x = s.x + dx * 0.5,
      y = s.y + dy * 0.5,
      z = s.z + dz * 0.5;
    if (y > w.height(x, z) && !w.blocked(x, y, z, 0.18)) {
      capture(a, w.data.spawns[j][0], false);
      taken++;
    }
  }
  if (taken >= 2) {
    p.sweeps++;
    p.best = Math.max(taken, p.best);
    p.school = -1;
    s.xp += b.xp;
    s.carry += b.food;
    story();
  }
}
