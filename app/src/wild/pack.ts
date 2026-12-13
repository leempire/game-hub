import type { Habitat, Wolf } from './sim';

export interface Family {
  name: string;
  need: number;
  dens: number[];
  voices: string[];
  distance: number;
  cooldown: number;
  bonus: number;
  chase: number;
  hold: number;
  speed: number;
  reward: number;
  xp: number;
  food: number;
}
export interface Pack {
  joined: boolean;
  meters: number;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  target: number;
  until: number;
  ready: number;
  calls: number;
  caught: number;
  helped: number;
  kin: number[];
  blocked: number;
}

function clear(w: Habitat, x: number, z: number) {
  return (
    Math.abs(x) <= w.data.limit &&
    Math.abs(z) <= w.data.limit &&
    !w.blocked(x, w.ground(x, z) + 0.11, z, w.rules.radius)
  );
}

function regroup(w: Habitat, s: Wolf, p: Pack) {
  Object.assign(p, { x: s.x, z: s.z, yaw: s.yaw, speed: 0, target: -1, until: 0, caught: 0, blocked: 0 });
  for (const off of [1.95, -1.95, Math.PI]) {
    const x = s.x + Math.sin(s.yaw + off) * 2.4,
      z = s.z - Math.cos(s.yaw + off) * 2.4;
    if (clear(w, x, z)) {
      p.x = x;
      p.z = z;
      break;
    }
  }
}

export function echo(w: Habitat, s: Wolf) {
  if (!s.pack || !w.data.family) return -1;
  for (const i of w.data.family.dens) {
    const d = w.data.places[i];
    if (s.found.includes(i) && !s.pack.kin.includes(i) && Math.hypot(d.x - s.x, d.z - s.z) <= w.rules.explore)
      return i;
  }
  return -1;
}

export function candidate(s: Wolf, f: Family) {
  let best = Infinity,
    picked = -1;
  const u = Math.sin(s.yaw),
    v = -Math.cos(s.yaw);
  for (let i = 0; i < s.beasts.length; i++) {
    const a = s.beasts[i];
    if (a.down) continue;
    const dx = a.x - s.x,
      dz = a.z - s.z,
      r = Math.hypot(dx, dz);
    if (r > f.distance || dx * u + dz * v < r * 0.15) continue;
    const score = 1.5 * r - 0.5 * (dx * u + dz * v);
    if (score < best) {
      best = score;
      picked = i;
    }
  }
  return picked;
}

function call(w: Habitat, s: Wolf, p: Pack, f: Family) {
  if (s.stock < f.need) return;
  if (!p.joined) {
    p.joined = true;
    regroup(w, s, p);
  }
  const den = echo(w, s);
  if (den !== -1) {
    p.kin.push(den);
    p.ready = 0;
    s.xp += f.reward;
    return;
  }
  if (s.tick < p.ready || p.target !== -1) return;
  const i = candidate(s, f);
  if (i === -1) return;
  p.calls++;
  p.target = i;
  p.until = s.tick + f.chase;
  p.ready = s.tick + f.cooldown - f.bonus * p.kin.length;
}

export function credit(w: Habitat, s: Wolf, index: number) {
  const p = s.pack,
    f = w.data.family;
  if (!p || !f || p.target !== index) return;
  if (p.caught > s.tick) {
    p.helped++;
    s.carry += f.food;
    s.xp += f.xp;
  }
  p.target = -1;
  p.caught = 0;
}

export function companion(w: Habitat, s: Wolf, howl: boolean) {
  const p = s.pack,
    f = w.data.family;
  if (!p || !f) return;
  if (howl) call(w, s, p, f);
  if (!p.joined) return;
  const tick = s.tick,
    gap = Math.hypot(p.x - s.x, p.z - s.z);
  if (gap > 55 || p.blocked > 30) {
    regroup(w, s, p);
    return;
  }
  if (p.target >= 0 && (tick >= p.until || s.beasts[p.target].down)) {
    p.target = -1;
    p.caught = 0;
  }
  let x: number, z: number;
  if (p.target >= 0) {
    const a = s.beasts[p.target];
    x = a.x;
    z = a.z;
    if (!p.caught && Math.hypot(x - p.x, z - p.z) <= 2.15 && clear(w, (x + p.x) * 0.5, (z + p.z) * 0.5)) {
      const until = tick + f.hold;
      p.caught = p.until = until;
      a.daze = Math.max(a.daze, until);
      a.alarm = tick - w.data.hunt.ambush - 1;
      a.flight = Math.max(a.flight, until);
    }
    if (p.caught) {
      x += Math.cos(a.yaw) * 1.24;
      z += Math.sin(a.yaw) * 1.24;
    }
  } else {
    x = s.x + Math.sin(s.yaw + 1.85) * 2.15;
    z = s.z - Math.cos(s.yaw + 1.85) * 2.15;
  }
  const dx = x - p.x,
    dz = z - p.z,
    length = Math.hypot(dx, dz);
  p.speed = 0;
  if (length < (p.target >= 0 ? 0.55 : 0.95)) {
    p.blocked = 0;
    return;
  }
  let speed = p.target >= 0 ? f.speed : Math.min(f.speed, Math.max(3, s.speed + 2, length * 2.4));
  if (w.ground(p.x, p.z) <= -w.rules.depth + 0.001) speed = Math.min(speed, w.rules.swim * 1.45);
  const stride = Math.min(length, speed / w.rules.rate),
    yaw = Math.atan2(dx, -dz);
  for (const off of [0, 0.82, -0.82, 1.48, -1.48]) {
    const u = p.x + Math.sin(yaw + off) * stride,
      v = p.z - Math.cos(yaw + off) * stride;
    if (clear(w, u, v)) {
      p.meters += stride;
      Object.assign(p, { x: u, z: v, yaw: yaw + off, speed, blocked: off ? p.blocked + 1 : 0 });
      return;
    }
  }
  p.blocked++;
}
