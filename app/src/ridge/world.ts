import type { V3 } from '../cape/space';

export interface Site {
  name: string;
  x: number;
  z: number;
  yaw: number;
  note: string;
}
export interface Species {
  model?: number;
  name: string;
  site: number;
  center: number;
  span: number;
  note: string;
}
export interface Rules {
  rate: number;
  speed: number;
  run: number;
  swim: number;
  jump: number;
  gravity: number;
  depth: number;
  eyes: number;
  radius: number;
  explore: number;
  reach: number;
  lens: number[];
  fov: number;
  album: number;
}
export type Herd = [number, number, number, number, number, number, number, number, number];
export type Scenery = [number, number, number, number];
export interface Destination {
  key: string;
  name: string;
  region: string;
  note: string;
  sites: number;
  found: number;
  shots: number;
}

export interface Vista {
  version: 1;
  extra: number;
  growth: number;
  sun: V3;
  elevations: string;
  light: string;
}

export interface Region {
  vista?: Vista;
  area?: string;
  name?: string;
  pitch?: number;
  framing?: number[];
  relief?: string;
  areas?: Destination[];
  raft?: [number, number, number] | null;
  side: number;
  step: number;
  limit: number;
  land: string;
  places: Site[];
  species: Species[];
  herds: Herd[];
  objects: Scenery[];
  huts: number[][];
  pier: number[];
  rules: Rules;
}
export interface Lens {
  yaw: number;
  pitch: number;
  zoom: number;
  aspect: number;
}
export type Gesture = 'wave' | 'cheer' | 'heart';
export interface Hiker {
  id: number;
  seat: number;
  x: number;
  y: number;
  z: number;
  vy: number;
  yaw: number;
  speed: number;
  meters: number;
  pose: Gesture | '';
}
export interface Shot extends Lens {
  author?: number;
  actors?: Hiker[];
  seen?: number[];
  group?: boolean;
  no: number;
  kind: number | null;
  score: number;
  site: number;
  tick: number;
  x: number;
  y: number;
  z: number;
}
export interface Trip {
  x: number;
  y: number;
  z: number;
  vy: number;
  yaw: number;
  tick: number;
  meters: number;
  found: number[];
  best: Record<string, Shot>;
  album: Shot[];
  shots: number;
}
export interface Save {
  revision: number;
  trip: Trip;
}
export type Order = [number, number, number, number];
export type Command = { revision: number; orders: Order[]; lens?: Lens; travel?: number };
export const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
export const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const bearing = (x: number, z: number, site: Pick<Site, 'x' | 'z'>) =>
  Math.atan2(site.x - x, z - site.z);
export const meters = (a: { x: number; z: number }, b: { x: number; z: number }) =>
  Math.hypot(a.x - b.x, a.z - b.z);

export function unpack(s: string, length: number) {
  // 在分配内存之前先校验长度。原生 JS 引擎无需 atob 或 Buffer。
  const pad = (3 - (length % 3)) % 3;
  if (typeof s !== 'string' || s.length !== 4 * Math.ceil(length / 3) || !s.endsWith('='.repeat(pad)))
    throw Error('山谷地图尺寸不符');
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const table = new Int16Array(128).fill(-1);
  for (let i = 0; i < 64; i++) table[alphabet.charCodeAt(i)] = i;
  const buf = new Uint8Array(length);
  let count = 0,
    bits = 0,
    word = 0;
  for (let i = 0; i < s.length - pad; i++) {
    const k = table[s.charCodeAt(i)];
    if (!(k >= 0)) throw Error('山谷地图数据不完整');
    word = (word << 6) | k;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      buf[count++] = (word >> bits) & 255;
    }
  }
  if (count !== length) throw Error('山谷地图尺寸不符');
  return buf;
}

function decode(s: string, n: number) {
  const buf = unpack(s, n * 3);
  const heights = new Float32Array(n);
  const view = new DataView(buf.buffer);
  for (let i = 0; i < n; i++) heights[i] = view.getInt16(i * 2, true) / 16;
  return { heights, trails: buf.subarray(2 * n) };
}

export class Valley<T extends Region = Region> {
  readonly heights: Float32Array;
  readonly trails: Uint8Array;
  readonly side: number;
  readonly step: number;
  readonly half: number;
  readonly rules: Rules;
  private cells = new Map<number, Scenery[]>();
  constructor(readonly data: T) {
    this.side = data.side;
    this.step = data.step;
    this.half = (data.side - 1) * 0.5;
    this.rules = data.rules;
    const { heights, trails } = decode(data.land, this.side * this.side);
    this.heights = heights;
    this.trails = trails;
    for (const [kind, x, z, h] of data.objects) {
      const key = Math.floor(x / 10) * 1024 + Math.floor(z / 10);
      let list = this.cells.get(key);
      if (!list) {
        list = [];
        this.cells.set(key, list);
      }
      list.push([
        x,
        z,
        h * (kind === 0 ? 0.018 : 0.88),
        this.height(x, z) + h * (kind === 0 ? 1 : 0.82),
      ]);
    }
  }
  height(x: number, z: number) {
    const s = this.side,
      a = clamp(x / this.step + this.half, 0, s - 1.000001),
      b = clamp(z / this.step + this.half, 0, s - 1.000001);
    const i = Math.floor(a) + Math.floor(b) * s,
      u = a % 1,
      v = b % 1,
      h = this.heights;
    return u + v <= 1
      ? h[i] * (1 - u - v) + h[i + 1] * u + h[i + s] * v
      : h[i + s + 1] * (u + v - 1) + h[i + 1] * (1 - v) + h[i + s] * (1 - u);
  }
  ground(x: number, z: number) {
    const y = this.height(x, z);
    const [x0, x1, z0, z1, deck] = this.data.pier;
    return Math.max(-this.rules.depth, x >= x0 && x <= x1 && z >= z0 && z <= z1 ? Math.max(y, deck) : y);
  }
  footing(x: number, z: number) {
    let y = this.ground(x, z);
    const cx = Math.floor(x / 10),
      cz = Math.floor(z / 10);
    for (let i = cx - 1; i <= cx + 1; i++)
      for (let j = cz - 1; j <= cz + 1; j++) {
        const cell = this.cells.get(i * 1024 + j);
        if (cell)
          for (const [a, b, r, top] of cell)
            if ((x - a) ** 2 + (z - b) ** 2 < (r + this.rules.radius) ** 2) y = Math.max(y, top);
      }
    return y;
  }
  trail(x: number, z: number) {
    const a = x / this.step + this.half,
      b = z / this.step + this.half,
      u = a % 1,
      v = b % 1;
    const i = Math.floor(a) + Math.floor(b) * this.side,
      h = this.trails;
    return (
      ((h[i] * (1 - u) + h[i + 1] * u) * (1 - v) +
        (h[i + this.side] * (1 - u) + h[i + this.side + 1] * u) * v) /
      255
    );
  }
  blocked(x: number, y: number, z: number, r = 0) {
    for (const [a, b, w, d, h] of this.data.huts)
      if (Math.abs(x - a) < w + r && Math.abs(z - b) < d + r && y < this.height(a, b) + h) return true;
    const cx = Math.floor(x / 10),
      cz = Math.floor(z / 10);
    for (let i = cx - 1; i <= cx + 1; i++)
      for (let j = cz - 1; j <= cz + 1; j++) {
        const cell = this.cells.get(i * 1024 + j);
        if (cell)
          for (const [a, b, t, top] of cell)
            if (y < top && (x - a) ** 2 + (z - b) ** 2 < (r + t) ** 2) return true;
      }
    return false;
  }
  animal(herd: Herd, tick: number) {
    const [kind, a, b, rx, rz, speed, phase, size, fly] = herd;
    const t = phase + speed * (tick / this.rules.rate);
    const x = a + rx * Math.sin(t),
      z = b + rz * Math.cos(t);
    const y = fly ? this.height(a, b) + fly + 2.2 * Math.sin(t * 2) : Math.max(-0.18, this.height(x, z));
    const yaw = Math.atan2(rx * Math.cos(t), rz * Math.sin(t));
    const pos: V3 = [x, y, z];
    return { pos, yaw, kind, size, t };
  }
}

// 预测严格沿用服务端下发的参数、采样顺序与拆轴碰撞。发现、相片和最佳成绩只看回包。
export function step(v: Valley, p: Trip, ax: number, az: number, flags: number) {
  const r = v.rules,
    max = v.data.limit;
  const floor = v.footing(p.x, p.z);
  const swim = floor <= -r.depth && p.y <= floor + 0.001;
  if (flags & 1 && !swim && p.y <= floor + 0.001) p.vy = r.jump;
  if (ax || az) {
    p.yaw = Math.atan2(ax, -az);
    const pace = swim ? r.swim : flags & 2 ? r.run : r.speed;
    let d = pace / (Math.max(100, Math.hypot(ax, az)) * r.rate);
    const rise = v.ground(p.x + ax * d, p.z + az * d) - floor;
    d /= Math.sqrt(1 + clamp((rise * r.rate) / pace, 0, 2.5) ** 2);
    let x = clamp(p.x + ax * d, -max, max),
      z = clamp(p.z + az * d, -max, max);
    if (v.blocked(x, p.y + 0.18, p.z, r.radius)) x = p.x;
    if (v.blocked(x, p.y + 0.18, z, r.radius)) z = p.z;
    p.meters += Math.hypot(x - p.x, z - p.z);
    p.x = x;
    p.z = z;
  }
  const next = v.footing(p.x, p.z);
  if (p.vy || p.y > floor + 0.001 || floor - next > 0.54) {
    p.vy -= r.gravity / r.rate;
    p.y += p.vy / r.rate;
    if (p.y <= next) {
      p.y = next;
      p.vy = 0;
    }
  } else p.y = next;
  p.tick++;
}

export function replay(v: Valley, trip: Trip, orders: Order[]) {
  const p = { ...trip };
  for (const [n, x, z, f] of orders) for (let i = 0; i < n; i++) step(v, p, x, z, i ? f & ~1 : f);
  return p;
}

export function record(orders: Order[], x: number, z: number, flags: number) {
  const last = orders[orders.length - 1];
  if (
    last &&
    !(flags & 1) &&
    last[1] === x &&
    last[2] === z &&
    (last[3] & ~1) === flags &&
    last[0] < 300
  )
    last[0]++;
  else orders.push([1, x, z, flags]);
}

export function sight(v: Valley, p: Trip, lens: Lens) {
  const { yaw, pitch, zoom, aspect } = lens;
  const r = v.rules,
    half = Math.tan(r.fov * 0.5) / zoom;
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    a = Math.sin(pitch),
    b = Math.cos(pitch);
  const eye = p.y + r.eyes;
  let selected: { kind: number; score: number; x: number; y: number; distance: number } | undefined;
  for (const herd of v.data.herds) {
    const {
      pos: [u, h, w],
      kind,
      size,
    } = v.animal(herd, p.tick);
    const species = v.data.species[kind];
    const dx = u - p.x,
      dy = h + size * species.center - eye,
      dz = w - p.z;
    const front = dx * s - dz * c,
      depth = front * b + dy * a,
      distance = Math.hypot(dx, dy, dz);
    if (depth < 0.6 || distance > r.reach) continue;
    const x = (dx * c + dz * s) / (depth * half * aspect),
      y = (dy * b - front * a) / (depth * half);
    const off = Math.hypot(x, y),
      fill = (species.span * size) / (2 * depth * half);
    if (off > 0.84 || fill < 0.045 || fill > 1.4) continue;
    const count = Math.ceil(distance / 0.34);
    let i = 1;
    for (; i < count; i++) {
      const k = i / count,
        px = p.x + dx * k,
        py = eye + dy * k,
        pz = p.z + dz * k;
      if (py < v.ground(px, pz) || v.blocked(px, py, pz, 0.055)) break;
    }
    if (i !== count) continue;
    const score = Math.floor(100.5 - off * 41 - Math.min(46, Math.abs(fill - 0.51) * 95));
    if (!selected || score > selected.score) selected = { kind, score, x, y, distance };
  }
  return selected;
}
