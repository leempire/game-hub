import { weatherCatch, advanceWeather, copyWeather, type Weather } from './weather';
import { grow, observe, copyPup, type Pup } from './young';
import type { Pod, PodRules } from './pod';
import { spring, land, type Leopard, type Crags } from './climb';
import { flock, type Sail, type Ride } from './flock';
import { advanceTrail, copyTrail, type Trail } from './trails';
import { claim, type Calendar, type Cycle } from './cycle';
import { credit, companion, type Family, type Pack } from './pack';
import { swim as diveStep, type DiveRules, type Diver } from './swim';
import { fly, type Flight, type Sky } from './air';
import { Valley, clamp, type Region, type Species, type Order } from '../ridge/world';

export interface Prey extends Species {
  speed: number;
  alert: number;
  zig: number;
  vigor: number;
  size: number;
  rations: number;
  xp: number;
  restore: number;
  delay: number;
}
export interface HuntRules {
  walk: number;
  stalk: number;
  dash: number;
  jumpSpeed: number;
  leap: number;
  cost: number;
  cooldown: number;
  touch: number;
  slowed: number;
  daze: number;
  ambush: number;
  aggro: number;
  view: number;
  wind: number;
  breeze: number[];
  hiddenBonus: number;
  recoverHunt: number;
  drain: number;
  recovery: number;
  digestion: number;
  stash: number;
  discovery: number;
  quest: number;
  ranks: number[];
  talents: { name: string; desc: string; unit: string; step: number; cap: number }[];
  story: { title: string; text: string; task: string; field: string; goal: number; site: number }[];
}
export interface WildRegion extends Region {
  cycle: Calendar;
  ride?: Ride;
  cat?: Crags;
  air?: Sky;
  family?: Family;
  water?: DiveRules;
  pod?: PodRules;
  levels?: number[];
  hunt: HuntRules;
  spawns: [number, number, number][];
  species: Prey[];
}
export class Habitat extends Valley<WildRegion> {}
export interface Beast {
  y?: number;
  x: number;
  z: number;
  yaw: number;
  flight: number;
  alarm: number;
  daze: number;
  down: number;
  speed: number;
}
export interface Wolf {
  cycle: Cycle;
  sail?: Sail;
  trail?: Trail;
  pup?: Pup;
  weather?: Weather;
  cat?: Leopard;
  air?: Flight;
  pack?: Pack;
  water?: Diver;
  pod?: Pod;
  tick: number;
  meters: number;
  x: number;
  z: number;
  y: number;
  yaw: number;
  energy: number;
  food: number;
  carry: number;
  stock: number;
  xp: number;
  talents: number[];
  found: number[];
  kills: number[];
  hidden: number;
  chapter: number;
  leaps: number;
  leap: number;
  ready: number;
  hit: boolean;
  stealth: boolean;
  sprint: boolean;
  speed: number;
  beasts: Beast[];
}
export interface Save {
  revision: number;
  state: Wolf;
}
export interface Command {
  revision: number;
  orders: Order[];
  travel?: number;
  rest?: number;
  trial?: number;
  nurture?: number;
  forecast?: number;
  learn?: number;
}
export type Intent = Pick<Command, 'travel' | 'learn' | 'rest' | 'trial' | 'nurture' | 'forecast'>;
export const clone = (s: Wolf): Wolf => ({
  ...s,
  ...(s.sail ? { sail: { ...s.sail } } : {}),
  ...(s.trail ? { trail: copyTrail(s.trail) } : {}),
  ...(s.weather ? { weather: copyWeather(s.weather) } : {}),
  ...(s.pup ? { pup: copyPup(s.pup) } : {}),
  cycle: { offset: s.cycle.offset, marks: s.cycle.marks.slice() },
  ...(s.cat
    ? {
        cat: { ...s.cat, prints: s.cat.prints.slice(), origin: s.cat.origin.slice(), end: s.cat.end.slice() },
      }
    : {}),
  ...(s.pod ? { pod: { ...s.pod } } : {}),
  ...(s.pack ? { pack: { ...s.pack, kin: s.pack.kin.slice() } } : {}),
  ...(s.water ? { water: { ...s.water, shells: s.water.shells.slice() } } : {}),
  ...(s.air ? { air: { ...s.air, used: s.air.used.slice() } } : {}),
  talents: s.talents.slice(),
  found: s.found.slice(),
  kills: s.kills.slice(),
  beasts: s.beasts.map((a) => ({ ...a })),
});
export const rank = (w: Habitat, s: Wolf) => w.data.hunt.ranks.filter((n) => s.xp >= n).length;
export const points = (w: Habitat, s: Wolf) => rank(w, s) - 1 - s.talents.reduce((a, b) => a + b, 0);
export const factor = (w: Habitat, s: Wolf, i: number) =>
  1 + s.talents[i] * w.data.hunt.talents[i].step * 0.01;
export const wind = (w: Habitat, tick: number) => {
  const [base, period, swing, drift] = w.data.hunt.breeze;
  return base + Math.sin(tick * period) * swing + tick * drift;
};
export const progress = (s: Wolf): Record<string, number> => ({
  calls: s.pod?.calls ?? 0,
  sweeps: s.pod?.sweeps ?? 0,
  ice: Number(s.found.includes(4)),
  prints: s.cat?.prints.length ?? 0,
  combo: s.sail?.best ?? 0,
  climbs: s.sail?.climbs ?? 0,
  moon: Number(s.found.includes(3)),
  chain: s.cat?.best ?? 0,
  south: Number(s.found.includes(5)),
  carp: s.kills[0],
  trout: s.kills[1],
  gold: s.kills[2],
  deep: Number(s.water?.deep ?? false),
  shells: s.water?.shells.length ?? 0,
  twins: Number(s.found.includes(5)),
  hare: s.kills[0],
  deer: s.kills[1],
  goat: s.kills[2],
  stock: s.stock,
  marmot: s.kills[1],
  bird: s.kills[2],
  west: Number(s.found.includes(1)),
  east: Number(s.found.includes(2)),
  soar: s.air?.used.length ?? 0,
  thermals: s.air?.used.length ?? 0,
  birch: Number(s.found.includes(1)),
  bay: Number(s.found.includes(2)),
});
function story(w: Habitat, s: Wolf) {
  const values = progress(s);
  const h = w.data.hunt;
  while (s.chapter < h.story.length) {
    const item = h.story[s.chapter];
    if (values[item.field] < item.goal) break;
    s.chapter++;
    s.xp += h.quest;
  }
}
function sites(w: Habitat, s: Wolf) {
  const { places, hunt: h } = w.data;
  for (let i = 0; i < places.length; i++) {
    const d = places[i];
    if (Math.abs(d.x - s.x) > w.rules.explore) continue;
    let distance = Math.hypot(d.x - s.x, d.z - s.z);
    if (s.air) distance = Math.hypot(distance, s.y - w.ground(d.x, d.z));
    if (distance <= w.rules.explore && !s.found.includes(i)) {
      s.found.push(i);
      s.xp += h.discovery;
      story(w, s);
    }
    if (s.carry && distance < h.stash) {
      s.stock += s.carry;
      s.carry = 0;
      story(w, s);
    }
  }
}
function resetBeast(w: Habitat, a: Beast, i: number) {
  const [, x, z] = w.data.spawns[i];
  Object.assign(a, { x, z, yaw: Math.sin(i * 13.2) * 3, flight: 0, alarm: -100, daze: 0, down: 0, speed: 0 });
}
function capture(w: Habitat, s: Wolf, a: Beast, kind: number, surprise: boolean) {
  const prey = w.data.species[kind];
  a.down = s.tick + prey.delay;
  a.speed = a.flight = a.daze = 0;
  s.kills[kind]++;
  s.hidden += Number(surprise);
  s.carry += prey.rations;
  claim(w, s, a);
  observe(w, s, kind);
  weatherCatch(w, s, kind);
  s.xp += prey.xp + (surprise ? w.data.hunt.hiddenBonus : 0);
  s.food = Math.min(100, s.food + prey.restore);
  s.energy = Math.min(100, s.energy + w.data.hunt.recoverHunt);
  story(w, s);
}

// 预测服务端的离散输入重放，警觉、体力和奖励采用服务端下发的参数。
function pack(w: Habitat, s: Wolf) {
  const { hunt: h, species, spawns, limit } = w.data;
  const t = s.tick;
  const cat = s.cat;
  const scent =
    (cat && s.leap ? w.data.cat!.slow : 1) *
    (s.air ? 1 : s.stealth ? h.stalk : s.sprint ? h.dash : 1) *
    factor(w, s, 1);
  const wx = Math.sin(wind(w, t)),
    wz = -Math.cos(wind(w, t));
  for (let i = 0; i < s.beasts.length; i++) {
    const a = s.beasts[i];
    if (a.down) {
      if (t < a.down) continue;
      resetBeast(w, a, i);
    }
    const dx = a.x - s.x,
      dz = a.z - s.z;
    let dist = Math.hypot(dx, dz);
    if (dist > h.view) {
      if (a.flight && t > a.flight) resetBeast(w, a, i);
      continue;
    }
    const [k, hx, hz] = spawns[i],
      prey = species[k];
    if (s.air) dist = Math.hypot(dist, s.y - w.ground(a.x, a.z) - prey.center);
    if (cat && s.leap) dist = Math.hypot(dist, Math.max(0, Math.abs(s.y - w.ground(a.x, a.z)) - prey.center));
    const attack =
      !cat || (cat.shelf < 0 && s.leap <= w.data.cat!.reachFrames && (cat.target < 0 || cat.target === i));
    if (
      attack &&
      s.leap &&
      !s.hit &&
      dist <= h.touch + prey.size &&
      !w.blocked(a.x - dx * 0.5, s.y + 0.32, a.z - dz * 0.5, 0.07)
    ) {
      const surprise = !!cat?.high || a.flight <= t || t - a.alarm <= h.ambush;
      s.hit = true;
      if (prey.vigor === 1 || surprise || a.daze > t) {
        credit(w, s, i);
        capture(w, s, a, k, surprise);
        if (cat?.high) {
          cat.drops++;
          s.xp += w.data.cat!.bonus;
          s.carry++;
        }
        continue;
      }
      a.daze = t + h.daze;
      a.flight = t + h.aggro;
      a.alarm = t - h.ambush - 1;
    }
    const exposed = (wx * dx + wz * dz) / Math.max(0.001, dist);
    const hidden = cat && s.leap && cat.shelf < 0 && cat.target === i;
    if (!hidden && dist < prey.alert * scent * (1 + h.wind * exposed)) {
      if (!a.flight || a.flight < t) a.alarm = t;
      a.flight = t + h.aggro;
    }
    let yaw: number, speed: number;
    if (a.flight > t) {
      yaw = Math.atan2(dx, -dz) + prey.zig * Math.sin(t * 0.179 + i * 13.4);
      speed = prey.speed * (t - a.alarm < 7 ? 0.58 : 1);
      if (a.daze > t) speed *= h.slowed;
    } else {
      const phase = t * 0.011 + i * 1.7;
      const u = hx + 2.3 * Math.sin(phase) - a.x,
        v = hz + 1.8 * Math.cos(phase * 0.77) - a.z;
      const away = Math.hypot(u, v);
      if (away < 0.45 || (away < 5 && Math.cos(phase * 0.81) > 0.07)) {
        a.speed = 0;
        continue;
      }
      yaw = Math.atan2(u, -v);
      speed = away > 6 ? 2.45 : 0.95;
    }
    const stride = speed / w.rules.rate;
    const turn = i % 2 ? 1 : -1;
    a.speed = 0;
    for (const off of [0, 1.16 * turn, -1.16 * turn, 2.12 * turn, -2.12 * turn, Math.PI]) {
      const heading = yaw + off;
      const x = a.x + Math.sin(heading) * stride,
        z = a.z - Math.cos(heading) * stride;
      if (Math.abs(x) > limit - 1 || Math.abs(z) > limit - 1) continue;
      const y = w.height(x, z);
      if (y > -0.18 && !w.blocked(x, y + 0.13, z, prey.size * 0.46)) {
        a.x = x;
        a.z = z;
        a.yaw = heading;
        a.speed = speed;
        break;
      }
    }
  }
}

export function step(w: Habitat, s: Wolf, ax: number, az: number, flags: number) {
  move(w, s, ax, az, flags);
  grow(w, s);
  if (advanceWeather(w, s)) story(w, s);
  if (s.trail?.run && advanceTrail(w, s)) story(w, s);
}
function move(w: Habitat, s: Wolf, ax: number, az: number, flags: number) {
  const { rules: r, hunt: h, limit } = w.data;
  s.tick++;
  if (s.cat && w.data.cat) {
    if (spring(w, s, ax, az, flags)) {
      pack(w, s);
      if (!--s.leap) {
        land(w, s);
        story(w, s);
        sites(w, s);
      }
      return;
    }
    flags &= 3;
  }
  if (s.water && w.data.water) {
    diveStep(
      w,
      s,
      ax,
      az,
      flags,
      (i) => factor(w, s, i),
      (a, k, hidden) => capture(w, s, a, k, hidden),
      () => story(w, s),
    );
    sites(w, s);
    return;
  }
  if (s.air && w.data.air) {
    const climbs = s.sail?.climbs;
    const known = s.air.used.length;
    const dive = fly(w, s, ax, az, flags, (i) => factor(w, s, i));
    if (climbs !== s.sail?.climbs || known !== s.air.used.length) story(w, s);
    if (s.sail) flock(w, s, factor(w, s, 1), (a, k, high) => capture(w, s, a, k, high));
    else pack(w, s);
    if (s.air.flying) sites(w, s);
    if (dive) {
      s.leap = s.hit ? 0 : Math.max(0, s.leap - 1);
      if (!s.leap) {
        s.air.rise = w.data.air.brake;
        s.air.target = -1;
        s.air.vy = w.data.air.pullup;
      }
    }
    return;
  }
  const moving = ax !== 0 || az !== 0,
    swim = s.y <= -r.depth + 0.001;
  if (!s.leap) {
    if (moving) s.yaw = Math.atan2(ax, -az);
    s.stealth = !!(flags & 1) && !swim;
    s.sprint = !!(flags & 2) && moving && !swim && !s.stealth && s.energy >= (s.sprint ? h.drain : 4);
    if (flags & 4 && !swim && s.ready <= s.tick && s.energy >= h.cost) {
      s.energy -= h.cost;
      s.leap = h.leap;
      s.leaps++;
      s.ready = s.tick + h.cooldown;
      s.hit = false;
    }
  }
  let speed: number;
  if (s.leap) speed = h.jumpSpeed * factor(w, s, 2);
  else {
    const power = Math.min(1, Math.hypot(ax, az) / 100);
    speed = power * (swim ? r.swim : s.stealth ? h.walk : s.sprint ? r.run * factor(w, s, 0) : r.speed);
    if (s.sprint) s.energy = Math.max(0, s.energy - h.drain);
    else
      s.energy = Math.min(
        100,
        s.energy + h.recovery * factor(w, s, 3) * (moving ? 0.68 : 1.45) * (0.39 + 0.0061 * s.food),
      );
  }
  if (moving) s.food = Math.max(0, s.food - h.digestion * (s.sprint ? 2 : 1));
  s.speed = speed;
  if (speed) {
    const { x, z } = s;
    const dx = (Math.sin(s.yaw) * speed) / r.rate,
      dz = (-Math.cos(s.yaw) * speed) / r.rate;
    const slope = clamp(((w.ground(x + dx, z + dz) - s.y) * r.rate) / speed, 0, 1.2);
    const drag = 1 / Math.sqrt(1 + slope * slope);
    let u = clamp(x + dx * drag, -limit, limit),
      v = clamp(z + dz * drag, -limit, limit);
    if (w.blocked(u, Math.min(s.y, w.ground(u, z)) + 0.11, z, r.radius)) u = x;
    if (w.blocked(u, Math.min(s.y, w.ground(u, v)) + 0.11, v, r.radius)) v = z;
    s.meters += Math.hypot(u - x, v - z);
    s.x = u;
    s.z = v;
    s.y = w.ground(u, v);
  }
  if (s.pack) companion(w, s, !!(flags & 8));
  pack(w, s);
  if (speed) sites(w, s);
  if (s.leap) s.leap--;
}

export function record(queue: Order[], x: number, z: number, flags: number) {
  const last = queue[queue.length - 1];
  if (last && !(flags & 12) && last[1] === x && last[2] === z && (last[3] & 3) === flags && last[0] < 200)
    last[0]++;
  else queue.push([1, x, z, flags]);
}

export function replay(w: Habitat, initial: Wolf, orders: Order[]) {
  const s = clone(initial);
  for (const [n, ax, az, flags] of orders)
    for (let i = 0; i < n; i++) step(w, s, ax, az, i ? flags & 3 : flags);
  return s;
}
