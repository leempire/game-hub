import type { Habitat, Wolf, Beast } from './sim';

export type Ride = {
  charges: number;
  frames: number;
  gain: number;
  recover: number;
  combo: number;
  bonus: number;
  drop: number;
  escape: number;
  lanes: [number, number, number, number, number, number][];
};
export type Sail = {
  charges: number;
  until: number;
  climbs: number;
  streak: number;
  best: number;
  chain: number;
  high: boolean;
  steep: number;
};

export function soar(w: Habitat, s: Wolf, flags: number) {
  const q = s.sail!,
    r = w.data.ride!;
  if (flags & 8 && !s.leap && q.charges > 0 && q.until <= s.tick) {
    q.charges--;
    q.until = s.tick + r.frames;
    q.climbs++;
    s.energy = Math.min(100, s.energy + r.recover);
  }
  return q.until > s.tick;
}

export function flock(
  w: Habitat,
  s: Wolf,
  hide: number,
  caught: (a: Beast, k: number, high: boolean) => void,
) {
  const tick = s.tick,
    q = s.sail!,
    r = w.data.ride!,
    h = w.data.hunt;
  if (tick > q.chain) q.streak = 0;
  for (let i = 0; i < s.beasts.length; i++) {
    const a = s.beasts[i];
    if (a.down) {
      if (tick < a.down) continue;
      a.down = 0;
      a.alarm = -100;
    }
    const [cx, cz, alt, radius, phase, step] = r.lanes[i];
    const k = w.data.spawns[i][0],
      prey = w.data.species[k];
    const avoid = tick - a.alarm;
    const sidestep = avoid > 0 && avoid < r.escape ? Math.sin((avoid * Math.PI) / r.escape) : 0;
    const t = phase + step * tick + sidestep * 0.17;
    const u = Math.sin(t),
      v = Math.cos(t);
    const x = cx + u * radius,
      y = alt + Math.sin(2 * t + 0.23) * 3.1 + sidestep * 2.65,
      z = cz - v * radius * 0.69;
    a.speed = Math.min(18, Math.hypot(x - a.x, z - a.z) * w.rules.rate);
    a.x = x;
    a.y = y;
    a.z = z;
    a.yaw = Math.atan2(v * step, -u * step * 0.69);
    if (Math.abs(x - s.x) > h.view || Math.abs(z - s.z) > h.view) continue;
    const d = Math.hypot(x - s.x, y - s.y, z - s.z);
    if (d <= prey.alert * hide && tick - a.alarm > 2 * r.escape) {
      a.alarm = tick;
      a.flight = tick + r.escape;
    }
    const target = s.air!.target;
    if (!s.leap || s.hit || (target !== -1 && target !== i) || d > h.touch + prey.size) continue;
    s.hit = true;
    q.charges = Math.min(r.charges, q.charges + 1);
    q.streak++;
    q.chain = tick + r.combo;
    q.best = Math.max(q.best, q.streak);
    if (q.streak >= 2) {
      s.xp += r.bonus;
      s.carry++;
    }
    if (q.high) q.steep++;
    caught(a, k, q.high);
  }
}
