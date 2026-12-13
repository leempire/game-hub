import { packStep, sweep, corral } from './pod';
import { angle, clamp } from '../ridge/world';
import type { Beast, Habitat, Wolf } from './sim';

export interface DiveRules {
  surface: number;
  breath: number;
  floor: number;
  sink: number;
  rise: number;
  cast: number;
  focus: number;
  drop: number;
  vertical: number;
  deep: number;
  airUse: number;
  airGain: number;
  low: number;
  shells: [number, number][];
  shellRadius: number;
  shellXp: number;
}
export interface Diver {
  vy: number;
  oxygen: number;
  gasping: boolean;
  shells: number[];
  deep: boolean;
  target: number;
}

export function fishDistance(p: Wolf, a: Beast) {
  return Math.sqrt((p.x - a.x) ** 2 + (p.z - a.z) ** 2 + (p.y - a.y!) ** 2);
}

export function swimTarget(w: Habitat, s: Wolf, heading: number) {
  const f = w.data.water!;
  let nearest = -1,
    score = Infinity;
  for (let i = 0; i < s.beasts.length; i++) {
    const a = s.beasts[i];
    if (a.down || Math.abs(s.y - a.y!) > f.drop) continue;
    const d = fishDistance(s, a);
    if (d > f.cast) continue;
    const delta = Math.abs(angle(Math.atan2(a.x - s.x, s.z - a.z) - heading));
    if (delta > f.focus) continue;
    const cost = delta * 17 + d * 0.37;
    if (cost < score) {
      nearest = i;
      score = cost;
    }
  }
  return nearest;
}

const turns = [0, 1.34, -1.34, Math.PI];
function school(
  w: Habitat,
  s: Wolf,
  alert: number,
  story: () => void,
  capture: (a: Beast, k: number, surprise: boolean) => void,
) {
  const tick = s.tick,
    { hunt: h, levels, spawns, species, rules } = w.data;
  const dt = 1 / rules.rate;
  for (let i = 0; i < s.beasts.length; i++) {
    const a = s.beasts[i];
    if (a.down && a.down > tick) continue;
    const [k, hx, hz] = spawns[i];
    if (a.down) reset(a, i, hx, hz, levels![i]);
    const dx = a.x - s.x,
      dz = a.z - s.z;
    if (dx * dx + dz * dz > h.view * h.view) {
      if (a.flight && tick > a.flight) reset(a, i, hx, hz, levels![i]);
      continue;
    }
    const fish = species[k],
      d = fishDistance(s, a);
    if (
      s.leap &&
      !s.hit &&
      d <= h.touch + fish.size &&
      (!s.pod || s.water!.target === -1 || s.water!.target === i)
    ) {
      const x = a.x - 0.5 * dx,
        z = a.z - 0.5 * dz,
        y = (s.y + a.y!) * 0.5;
      if (y > w.height(x, z) && !w.blocked(x, y, z, 0.065)) {
        s.hit = true;
        capture(a, k, a.flight <= tick || tick - a.alarm <= h.ambush);
        if (s.pod) sweep(w, s, i, capture, story);
        continue;
      }
    }
    if (s.pod && corral(w, s, i, a)) continue;
    if (d < fish.alert * alert) {
      if (tick >= a.flight) a.alarm = tick;
      a.flight = tick + h.aggro;
    }
    const phase = tick * 0.031 + hx * 0.088 + hz * 0.063;
    let yaw: number, speed: number, y: number;
    if (a.flight > tick) {
      yaw = Math.atan2(dx, -dz) + Math.sin(i * 4.86 + tick * 0.22) * fish.zig;
      speed = fish.speed * (tick - a.alarm < 6 ? 0.47 : 1);
      y = a.y! + clamp((a.y! - s.y) * 0.43 - 0.73, -2.4, 1.75) * dt;
    } else {
      const u = hx + 2.4 * Math.sin(phase) - a.x,
        v = hz + 2.05 * Math.cos(phase * 0.87) - a.z;
      yaw = Math.atan2(u, -v);
      speed = Math.min(Math.abs(u) + Math.abs(v) < 6 ? 1.2 : 2.8, Math.hypot(u, v) * 1.34);
      y = a.y! + clamp((levels![i] + 0.42 * Math.cos(phase) - a.y!) * 0.14, -0.08, 0.08);
    }
    a.speed = 0;
    for (const turn of turns) {
      const heading = yaw + turn,
        x = a.x + Math.sin(heading) * speed * dt,
        z = a.z - Math.cos(heading) * speed * dt;
      const base = w.height(x, z) + 0.42;
      if (base > -0.6) continue;
      const level = clamp(y, base, -0.55);
      if (!w.blocked(x, level, z, fish.size * 0.52)) {
        a.x = x;
        a.y = level;
        a.z = z;
        a.yaw = heading;
        a.speed = speed;
        break;
      }
    }
  }
}
function reset(a: Beast, i: number, x: number, z: number, y: number) {
  a.x = x;
  a.y = y;
  a.z = z;
  a.yaw = Math.sin(i * 13.2) * 3;
  a.flight = 0;
  a.alarm = -100;
  a.daze = 0;
  a.down = 0;
  a.speed = 0;
}

/** 坐标、氧气与群游按服务端参数预测，动作与奖励交由服务端复算。 */
export function swim(
  w: Habitat,
  s: Wolf,
  ax: number,
  az: number,
  flags: number,
  factor: (i: number) => number,
  capture: (a: Beast, k: number, surprise: boolean) => void,
  story: () => void,
) {
  const { water: f, hunt: h, rules: r } = w.data,
    p = s.water!;
  if (!f) return;
  const dt = 1 / r.rate;
  let yaw = ax || az ? Math.atan2(ax, -az) : s.yaw;
  if (flags & 4 && !s.leap && !p.gasping && s.ready <= s.tick && s.energy >= h.cost) {
    s.leap = h.leap;
    s.leaps++;
    s.energy -= h.cost;
    s.hit = false;
    s.ready = s.tick + h.cooldown;
    p.target = swimTarget(w, s, yaw);
    s.yaw = yaw;
  }
  const dash = !!s.leap,
    down = !!(flags & 1) && !(dash || p.gasping),
    up = p.gasping || (!!(flags & 2) && !down && !dash);
  s.stealth = down;
  s.sprint = up;
  let speed: number;
  if (dash) {
    speed = h.jumpSpeed * factor(2);
    yaw = s.yaw;
    p.vy = 0;
    if (p.target >= 0) {
      const a = s.beasts[p.target],
        dx = a.x - s.x,
        dz = a.z - s.z,
        dy = a.y! - s.y;
      const length = Math.max(0.01, Math.hypot(dx, dz)),
        lead = Math.min(0.105, length / speed) * a.speed;
      yaw = Math.atan2(dx + Math.sin(a.yaw) * lead, -dz + Math.cos(a.yaw) * lead);
      speed = Math.min(speed, length * r.rate);
      p.vy = clamp((dy * speed) / length, -f.vertical, f.vertical);
    }
  } else {
    speed = r.speed * Math.min(1, Math.hypot(ax, az) / 100) * factor(0);
    const vy = down ? -f.sink : up ? f.rise : 0;
    p.vy += (vy - p.vy) * 0.38;
    const gain = h.recovery * (0.54 + 0.0046 * s.food);
    s.energy = Math.min(100, s.energy + gain * (speed ? 0.83 : 1.45));
  }
  const { x, y, z } = s;
  let u = x + Math.sin(yaw) * speed * dt,
    v = z - Math.cos(yaw) * speed * dt;
  const nx = w.height(u, z) + f.floor;
  if (nx > f.surface || w.blocked(u, Math.max(y, nx), z, r.radius)) u = x;
  const nz = w.height(u, v) + f.floor;
  if (nz > f.surface || w.blocked(u, Math.max(y, nz), v, r.radius)) v = z;
  let level = clamp(y + p.vy * dt, w.height(u, v) + f.floor, f.surface);
  if (level < y && w.blocked(u, level, v, r.radius)) level = y;
  p.vy = (level - y) * r.rate;
  const delta = Math.sqrt((x - u) ** 2 + (z - v) ** 2 + (y - level) ** 2);
  s.meters += delta;
  s.x = u;
  s.y = level;
  s.z = v;
  s.yaw = yaw;
  s.speed = Math.hypot(x - u, z - v) * r.rate;
  if (delta > 0.0001) s.food = Math.max(0, s.food - h.digestion * (dash ? 2 : 1));
  if (level >= f.breath) {
    p.oxygen = Math.min(100, p.oxygen + f.airGain);
    if (p.oxygen >= f.low) p.gasping = false;
  } else {
    p.oxygen = Math.max(0, p.oxygen - (f.airUse * (dash ? 1.72 : 1)) / factor(3));
    if (!p.oxygen) {
      p.gasping = true;
      s.leap = 0;
    }
  }
  if (s.pod) packStep(w, s, flags, yaw, story);
  school(w, s, factor(1), story, capture);
  if (!p.deep && s.y <= -f.deep) {
    p.deep = true;
    story();
  }
  const radius = f.shellRadius;
  for (let i = 0; i < f.shells.length; i++) {
    const [cx, cz] = f.shells[i];
    if (p.shells.includes(i) || Math.abs(s.x - cx) > radius || Math.abs(s.z - cz) > radius) continue;
    if ((s.x - cx) ** 2 + (s.z - cz) ** 2 + (s.y - w.height(cx, cz) - 0.36) ** 2 < radius ** 2) {
      p.shells.push(i);
      s.xp += f.shellXp;
      story();
    }
  }
  if (dash) {
    s.leap = s.hit ? 0 : Math.max(0, s.leap - 1);
    if (!s.leap) p.target = -1;
  }
}
