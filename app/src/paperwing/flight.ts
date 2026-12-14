// 只预测运动。通过哪一环、成绩和存档版本均以服务端按帧重放的结果为准。
import type { V3 } from '../cape/space';

export type Sky = 'day' | 'sunset' | 'night';
export type Key = 'letter' | 'breeze' | 'neon' | 'creek' | 'halo';
export type Mode = Key | 'free';
export type Ring = [number, number, number, number, string];
export type Site = [string, number, number, number, number, number, number];
export type Solid = [number, number, number, number, number, number, number];
export type Order = [number, number, number, number];
export type Input = [number, number, number];
export type Spot = [string, number, number, number, number];
export type Draft = [number, number, number, number, number];
export type Route = {
  name: string;
  title: string;
  sky: Sky;
  difficulty: number;
  par: number;
  desc: string;
  start: V3;
  rings: Ring[];
};
export type Rules = {
  hz: number;
  cruise: number;
  yaw: number;
  climb: number;
  dive: number;
  glide: number;
  restore: number;
  cost: number;
  power: number;
  lift: number;
  minSpeed: number;
  maxSpeed: number;
  range: [number, number, number, number];
};
export type Bridge = {
  north: number;
  south: number;
  rise: number;
  ramp: number;
  rail: number;
  lanes: { x: number; half: number; path: [number, number][] }[];
  sections: [number, number, number, number][];
  creek: [number, number, number][];
};
export type Sight = {
  key: string;
  group: string;
  name: string;
  note: string;
  point: V3;
  radius: number;
  spot: number;
};
export type Chart = {
  bridge?: Bridge;
  sights?: Sight[];
  routes: Record<Key, Route>;
  buildings: Site[];
  spots: Spot[];
  solids: Solid[];
  rules: Rules;
  portal: { bottom: number; top: number; half: number };
  pearls: [number, number][];
  thermals: Draft[];
};
export type Plane = {
  x: number;
  y: number;
  z: number;
  heading: number;
  bank: number;
  pitch: number;
  speed: number;
  wind: number;
  lifting: boolean;
  draft: number;
};
export type Score = { score: number; ticks: number; stars: number; centers: number };
export type TimeTrial = { ticks: number; splits: number[] };
export type Sample = [number, number, number, number, number, number, number, number];
export type Run = {
  splits?: number[];
  route: Mode;
  ticks: number;
  hits: number;
  resets: number;
  centers: number;
  leg: number;
  distance: number;
  plane: Plane;
  result: Score | null;
};
type Stop = { leg: number; ticks: number };
export type Progress = {
  parked?: Partial<Record<Key, Stop>>;
  revision: number;
  run: Run | null;
  records: Partial<Record<Key, Score & { count: number; fast?: TimeTrial }>>;
  ghost?: Sample[] | null;
};
export type City = Progress & { chart: Chart };
export type Command = { revision: number } & (
  | { route: Key; resume?: true }
  | { orders: Order[] }
  | { recover: true }
);

const tau = Math.PI * 2;
export const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));
export const position = (p: Plane): V3 => [p.x, p.y, p.z];
export const coord = (p: Ring | V3): V3 => [p[0], p[1], p[2]];
export const bearing = (a: V3 | Ring, b: V3 | Ring) => Math.atan2(b[0] - a[0], a[2] - b[2]);
export const wrap = (theta: number) => theta - tau * Math.floor((theta + Math.PI) / tau);
export const copyRun = (r: Run): Run => ({ ...r, plane: { ...r.plane }, splits: r.splits?.slice() });

function craft(r: Rules, pos: V3 | Ring, heading: number): Plane {
  return {
    x: pos[0],
    y: pos[1],
    z: pos[2],
    heading,
    bank: 0,
    pitch: -r.glide,
    speed: r.cruise,
    wind: 100,
    lifting: false,
    draft: 0,
  };
}

export function savedFlights({ parked, run }: Progress): (Stop & { key: Key })[] {
  const stops = (Object.keys(parked ?? {}) as Key[]).map((key) => ({ key, ...parked![key]! }));
  if (run && !run.result && run.route !== 'free')
    stops.push({ key: run.route, leg: run.leg, ticks: run.ticks });
  return stops;
}

export function nextFlight(progress: Progress, mode: Mode) {
  const stops = savedFlights(progress);
  return mode === 'free' ? stops[stops.length - 1] : stops.find((item) => item.key === mode);
}

// 只在接近当前环且大致对准时预告下一段。使用航段方向，避免掠过环心时角度跳变。
export function turnHint(route: Route, run: Run): string {
  const { leg, plane } = run;
  const ring = route.rings[leg],
    next = route.rings[leg + 1];
  if (!ring || !next || Math.hypot(ring[0] - plane.x, ring[2] - plane.z) > 127) return '';
  const approach = bearing(route.rings[leg - 1] ?? route.start, ring);
  if (Math.abs(wrap(approach - plane.heading)) > 0.64) return '';
  const angle = (wrap(bearing(ring, next) - approach) * 180) / Math.PI;
  const turn =
    Math.abs(angle) < 12 ? '' : (angle < 0 ? '左转 ' : '右转 ') + Math.round(Math.abs(angle)) + '°';
  const change = next[1] - ring[1];
  const climb = Math.abs(change) < 16 ? '' : change > 0 ? '抬头' : '下俯';
  if (!turn && !climb) return '';
  return '过环后 ' + [turn, climb].filter(Boolean).join(' · ');
}

export function spawn(c: Chart, mode: Mode, spot = 0): Run {
  let plane: Plane;
  if (mode === 'free') {
    const [, x, y, z, facing] = c.spots[spot];
    plane = craft(c.rules, [x, y, z], facing);
  } else {
    const route = c.routes[mode];
    plane = craft(c.rules, route.start, bearing(route.start, route.rings[0]));
  }
  return {
    route: mode,
    ticks: 0,
    splits: [],
    hits: 0,
    resets: 0,
    centers: 0,
    leg: 0,
    distance: 0,
    plane,
    result: null,
  };
}

// 宽 128 米的网格。只检测机翼和镜头附近的建筑部分。
export class Airspace {
  readonly grid = new Map<number, Solid[]>();
  constructor(readonly city: Chart) {
    for (const obj of city.solids) {
      const [x, z, w, d] = obj;
      for (let i = Math.floor((x - w - 4) / 128); i <= Math.floor((x + w + 4) / 128); i++) {
        for (let j = Math.floor((z - d - 4) / 128); j <= Math.floor((z + d + 4) / 128); j++) {
          const cell = i * 128 + j;
          const items = this.grid.get(cell);
          if (items) items.push(obj);
          else this.grid.set(cell, [obj]);
        }
      }
    }
  }

  inside(x: number, y: number, z: number, pad = 1): boolean {
    const items = this.grid.get(Math.floor(x / 128) * 128 + Math.floor(z / 128));
    if (!items) return false;
    for (const [bx, bz, w, d, bottom, top, shape] of items) {
      if (y < bottom - pad || y > top + pad || Math.abs(x - bx) > w + pad || Math.abs(z - bz) > d + pad)
        continue;
      if (!shape) return true;
      let r2 = ((x - bx) / (w + pad)) ** 2 + ((z - bz) / (d + pad)) ** 2;
      if (shape === 2) r2 += ((y - (top + bottom) / 2) / (w + pad)) ** 2;
      if (r2 <= 1) return true;
    }
    return false;
  }

  reset(run: Run, spot: number, hit = false) {
    if (run.route === 'free') run.plane = spawn(this.city, 'free', spot).plane;
    else {
      const route = this.city.routes[run.route];
      const p = run.leg ? route.rings[run.leg - 1] : route.start;
      run.plane = craft(this.city.rules, p, bearing(p, route.rings[run.leg]));
    }
    if (hit) run.hits++;
    else run.resets++;
  }
}

function fly(c: Chart, p: Plane, turn: number, pitch: number, lift: number): number {
  const r = c.rules;
  const dt = 1 / r.hz;
  p.bank += (turn - p.bank) * (dt * 5.8);
  p.pitch += (pitch * (pitch > 0 ? r.climb : r.dive) - r.glide - p.pitch) * (dt * 5);
  p.lifting = !!lift && p.wind >= r.cost * dt;
  p.wind = clamp(p.wind + (p.lifting ? -r.cost : lift ? 0 : r.restore) * dt, 0, 100);
  p.heading += p.bank * r.yaw * dt * clamp(r.cruise / p.speed, 0.63, 1.14);
  if (Math.abs(p.heading) > Math.PI) p.heading -= Math.sign(p.heading) * tau;
  const a = p.pitch;
  const target =
    r.cruise - (a > 0 ? 29 : 38) * (a + r.glide) - 3 * p.bank ** 2 + (p.lifting ? r.power : 0);
  p.speed = clamp(p.speed + (target - p.speed) * (dt * 0.9), r.minSpeed, r.maxSpeed);
  p.draft = 0;
  for (const [x, z, radius, top, strength] of c.thermals) {
    const t = 1 - ((p.x - x) ** 2 + (p.z - z) ** 2) / radius ** 2;
    if (t > 0 && p.y < top) p.draft = Math.max(p.draft, strength * t * Math.min(1, (top - p.y) / 32));
  }
  p.wind = Math.min(100, p.wind + p.draft * 0.7 * dt);
  let vy = Math.sin(a) * p.speed + (p.lifting ? r.lift : 0) + p.draft - 1.25 * p.bank ** 2;
  if (p.y < 16 && pitch >= -0.12) {
    vy += Math.max(0, (16 - p.y) * 0.56) + Math.max(0, -vy) * Math.min(1, (16 - p.y) / 5);
  }
  const dy = Math.min(r.range[3] - p.y, vy * dt);
  p.y += dy;
  const h = Math.cos(a) * p.speed * dt;
  p.x += Math.sin(p.heading) * h;
  p.z -= Math.cos(p.heading) * h;
  return Math.hypot(h, dy);
}

export function complete(c: Chart, r: Run): boolean {
  return r.route !== 'free' && r.leg >= c.routes[r.route].rings.length;
}

export type Event = 'building' | 'water' | 'edge' | 'ring' | 'center' | 'finish';

export function move(space: Airspace, run: Run, spot: number, input: Input): Event | undefined {
  const c = space.city;
  if (complete(c, run)) return;
  const p = run.plane;
  const oldX = p.x,
    oldZ = p.z;
  run.ticks++;
  run.distance += fly(c, p, input[0] / 100, input[1] / 100, input[2]);
  const [west, east, end] = c.rules.range;
  const edge = p.x < west || p.x > east || Math.abs(p.z) > end;
  if (edge || p.y < 2 || space.inside(p.x, p.y, p.z)) {
    space.reset(run, spot, true);
    return edge ? 'edge' : p.y < 2 ? 'water' : 'building';
  }
  if (run.route === 'free') return;
  const r = c.routes[run.route],
    ring = r.rings[run.leg];
  const x = p.x - ring[0],
    y = p.y - ring[1],
    z = p.z - ring[2];
  if (Math.abs(x) > ring[3] + 3 || Math.abs(z) > ring[3] + 3) return;
  const prev = run.leg ? r.rings[run.leg - 1] : r.start;
  const dx = ring[0] - prev[0],
    dz = ring[2] - prev[2];
  const len = Math.sqrt(dx * dx + dz * dz);
  const depth = (dx * x + dz * z) / len;
  if (Math.abs(depth) > 1.35 && depth * (dx * (oldX - ring[0]) + dz * (oldZ - ring[2])) > 0) return;
  const lateral = (dz * x - dx * z) / len;
  const dist2 = lateral * lateral + y * y;
  if (dist2 > ring[3] ** 2) return;
  const center = dist2 <= (ring[3] * 0.46) ** 2;
  if (center) run.centers++;
  run.leg++;
  run.splits?.push(run.ticks);
  return run.leg === r.rings.length ? 'finish' : center ? 'center' : 'ring';
}

export function compress(orders: Order[], input: Input) {
  const prev = orders[orders.length - 1];
  if (prev && prev[1] === input[0] && prev[2] === input[1] && prev[3] === input[2] && prev[0] < 300)
    prev[0]++;
  else orders.push([1, ...input]);
}

export function replay(space: Airspace, run: Run, orders: Order[]) {
  const copy = copyRun(run);
  for (const [frames, x, y, lift] of orders) {
    for (let i = 0; i < frames; i++) move(space, copy, 0, [x, y, lift]);
  }
  return copy;
}
