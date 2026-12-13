import { soar } from './flock';
import { clamp } from '../ridge/world';
import type { Habitat, Wolf } from './sim';

export interface Sky {
  ceiling: number;
  floor: number;
  launch: number;
  slow: number;
  turn: number;
  sink: number;
  flap: number;
  descend: number;
  cast: number;
  focus: number;
  circle: number;
  liftFrames: number;
  drop: number;
  brake: number;
  pullup: number;
  lift: [number, number, number, number][];
  glide: number;
  liftXp: number;
  lock: number;
  eyeReach: number;
}
export interface Flight {
  vy: number;
  bank: number;
  climbing: number;
  thermal: number;
  used: number[];
  target: number;
  flying: boolean;
  rise: number;
}
const tau = 2 * Math.PI;
const turn = (x: number) => x - Math.floor((x + Math.PI) / tau) * tau;
function thermal(f: Sky, p: Wolf): [number, number] {
  for (let i = 0; i < f.lift.length; i++) {
    const [x, z, r, lift] = f.lift[i];
    const dx = p.x - x,
      dz = p.z - z;
    const r2 = (dx * dx + dz * dz) / (r * r);
    if (r2 < 1) return [i, lift * (1 - r2 * r2)];
  }
  return [-1, 0];
}

export function diveTarget(w: Habitat, p: Wolf, heading: number) {
  const f = w.data.air!;
  let best = -1,
    score = Infinity;
  for (let i = 0; i < p.beasts.length; i++) {
    const a = p.beasts[i];
    if (a.down) continue;
    const dx = a.x - p.x,
      dz = a.z - p.z;
    const r = Math.hypot(dx, dz);
    if (r > f.cast) continue;
    const y = p.y - (a.y ?? w.ground(a.x, a.z));
    const yaw = Math.atan2(dx, -dz),
      error = Math.abs(turn(yaw - heading));
    if (y < -1 || y > f.cast || error > f.focus || Math.abs(turn(yaw - p.yaw)) > f.lock) continue;
    const rank = error * 125 + Math.hypot(r, y) * 0.15;
    if (rank < score) {
      best = i;
      score = rank;
    }
  }
  return best;
}

// 这里只推进飞行，地面与空中猎物分别在重放层更新。
export function fly(
  w: Habitat,
  s: Wolf,
  ax: number,
  az: number,
  flags: number,
  factor: (i: number) => number,
) {
  const a = s.air!,
    f = w.data.air!,
    { hunt: h, rules: r, limit } = w.data;
  const dt = 1 / r.rate;
  const boost = s.sail && soar(w, s, flags);
  const moving = !!(ax || az);
  if (!a.flying && !(moving || flags)) return;
  const power = Math.min(1, Math.hypot(ax, az) / 100);
  let heading = moving ? Math.atan2(ax, -az) : s.yaw;
  if (!a.flying) {
    a.flying = true;
    a.vy = f.launch;
  }
  if (flags & 4 && !s.leap && s.ready <= s.tick && s.energy >= h.cost) {
    s.leaps++;
    s.energy -= h.cost;
    s.leap = h.leap;
    s.hit = false;
    s.ready = s.tick + h.cooldown;
    a.target = diveTarget(w, s, heading);
    a.rise = 0;
    if (s.sail) {
      s.sail.until = 0;
      s.sail.high = a.target >= 0 && s.y - s.beasts[a.target].y! >= w.data.ride!.drop;
    }
  }
  const dive = !!s.leap;
  const down = !dive && !!(flags & 1);
  const flap = !!(flags & 2) && !dive && !down && s.energy >= (s.sprint ? h.drain : 6);
  s.stealth = down;
  s.sprint = flap;
  const [index, lift] = thermal(f, s);
  if (index !== a.thermal) {
    a.climbing = 0;
    a.thermal = index;
  }
  if (!dive && !down && lift > f.glide) {
    a.climbing++;
    if (a.climbing >= f.liftFrames && !a.used.includes(index)) {
      a.used.push(index);
      s.xp += f.liftXp;
    }
  }
  if (flap) s.energy = Math.max(0, s.energy - h.drain);
  else if (!dive) {
    const recover = h.recovery * factor(3) * (0.51 + 0.0049 * s.food);
    s.energy = Math.min(100, s.energy + recover * (lift > 2 ? 2.1 : 1));
  }
  s.food = Math.max(0, s.food - h.digestion * (flap ? 2 : 1));
  let speed;
  if (dive) {
    speed = h.jumpSpeed * factor(2);
    let vy = -f.drop * 0.76;
    if (a.target >= 0) {
      const prey = s.beasts[a.target];
      const dx = prey.x - s.x,
        dz = prey.z - s.z;
      const length = Math.max(0.01, Math.hypot(dx, dz));
      const height = s.y - (prey.y ?? w.ground(prey.x, prey.z) + f.floor);
      const lead = Math.min(0.15, length / speed) * prey.speed;
      heading = Math.atan2(dx + Math.sin(prey.yaw) * lead, -dz + Math.cos(prey.yaw) * lead);
      speed = Math.min(
        speed,
        Math.max(4, length * r.rate),
        Math.max(5, (length * f.drop) / Math.max(1, height)),
      );
      vy = clamp((-height * speed) / length, -f.drop, f.pullup);
    }
    a.vy = vy;
  } else {
    if (!moving) heading += f.circle * dt;
    speed = (f.slow + (r.speed - f.slow) * power) * factor(0);
    if (down) speed *= 1.22;
    let vy = down ? -f.descend : lift + (flap ? f.flap : -f.sink);
    if (a.rise > 0) {
      vy = Math.max(vy, f.pullup);
      a.rise--;
    }
    if (boost && !down) {
      vy = Math.max(vy, w.data.ride!.gain);
      speed *= 1.21;
    }
    a.vy += (vy - a.vy) * 0.23;
  }
  const maxTurn = f.turn * dt * (dive ? 1.55 : 1);
  const steer = clamp(turn(heading - s.yaw), -maxTurn, maxTurn);
  a.bank += (clamp(steer / (dt * 1.6), -1, 1) - a.bank) * 0.21;
  let yaw = turn(s.yaw + steer);
  const x = s.x,
    z = s.z;
  let u = x + Math.sin(yaw) * speed * dt,
    v = z - Math.cos(yaw) * speed * dt;
  if (Math.abs(u) > limit || Math.abs(v) > limit) {
    u = clamp(u, -limit, limit);
    v = clamp(v, -limit, limit);
    yaw = Math.atan2(-u, v);
  }
  const minimum = w.ground(u, v) + f.floor;
  let y = clamp(s.y + a.vy * dt, minimum, Math.max(minimum, f.ceiling));
  if (minimum > s.y + 1.55 || w.blocked(u, y, v, r.radius)) {
    u = x;
    v = z;
    y = s.y + f.flap * dt;
    a.rise = f.brake;
    s.leap = 0;
  }
  a.vy = (y - s.y) * r.rate;
  s.meters += Math.sqrt((x - u) ** 2 + (z - v) ** 2 + (s.y - y) ** 2);
  s.x = u;
  s.z = v;
  s.y = y;
  s.yaw = yaw;
  s.speed = speed;
  return dive;
}
