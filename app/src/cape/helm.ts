// 海图来自服务端。客户端只预测操船运动，任务推进、时限、评分和存档由服务端确认。
export type Weather = 'day' | 'sunset' | 'haze';
export type Mode = 'light' | 'sunset' | 'rescue' | 'free';
export type Current = [number, number];
export type Order = [frames: number, throttle: number, rudder: number, side: number, brake: number];
export type Island = [x: number, z: number, radius: number, height: number];
export type Pier = [
  x: number,
  z: number,
  halfWidth: number,
  halfDepth: number,
  type: 'village' | 'wall' | 'yacht' | 'trawler' | 'pier',
];
export interface Hull {
  x: number;
  z: number;
  heading: number;
  speed: number;
  drift: number;
  yaw: number;
  power: number;
  rudder: number;
  impact: number;
}
export interface Mark {
  label: string;
  x: number;
  z: number;
  radius: number;
  speed: number;
  hold: number;
  kind: 'gate' | 'berth' | 'rescue' | 'pickup';
}
export interface Route {
  title: string;
  description: string;
  weather: Weather;
  current: Current;
  marks: Mark[];
  par: number;
  limit: number;
}
export type RouteId = Exclude<Mode, 'free'>;
export interface Chart {
  boat: {
    hz: number;
    thrust: number;
    reverse: number;
    braking: number;
    drag: number;
    resistance: number;
    yaw: number;
    drift: number;
    radius: number;
    length: number;
    coast: number;
    engineResponse: number;
    helmResponse: number;
    reverseLimit: number;
    jetLimit: number;
    turningSpeed: number;
    reverseTurn: number;
    jetTurn: number;
    yawResponse: number;
    slip: number;
    driftResponse: number;
    impactSpeed: number;
    impactDelay: number;
    rebound: [number, number, number, number];
  };
  scoring: { impact: number; recover: number; late: number; ceiling: number; floor: number; stars: number[] };
  free: Route;
  islands: Island[];
  quays: Pier[];
  routes: Record<RouteId, Route>;
  start: Hull;
}
export interface Result {
  success: boolean;
  ticks: number;
  score: number;
  stars: number;
  distance: number;
}
export interface Voyage {
  route: RouteId;
  hull: Hull;
  tick: number;
  leg: number;
  hold: number;
  hits: number;
  resets: number;
  distance: number;
  result: Result | null;
}
export interface Progress {
  revision: number;
  voyage: Voyage | null;
  records: Partial<Record<RouteId, { score: number; ticks: number; stars: number; count: number }>>;
}

export const TAU = Math.PI * 2;
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(v, b));
export const angleDelta = (radians: number) => Math.atan2(Math.sin(radians), Math.cos(radians));
export const bearing = (h: Hull, m: Mark) => Math.atan2(m.x - h.x, h.z - m.z);
export const distance = (h: Hull, m: Mark) => Math.hypot(h.x - m.x, h.z - m.z);

function contact(x: number, z: number, chart: Chart): Current | null {
  const r = chart.boat.radius;
  const limit = chart.boat.coast - r;
  if (Math.abs(x) > limit || Math.abs(z) > limit) return [clamp(x, -limit, limit) - x, clamp(z, -limit, limit) - z];
  for (const [cx, cz, radius] of chart.islands) {
    const dx = x - cx,
      dz = z - cz;
    if (Math.abs(dx) >= radius + r || Math.abs(dz) >= radius + r) continue;
    const d = Math.hypot(dx, dz);
    if (d < radius + r) {
      if (!d) return [radius + r, 0];
      const k = (radius + r) / d - 1;
      return [dx * k, dz * k];
    }
  }
  for (const [cx, cz, w, h] of chart.quays) {
    const dx = x - cx,
      dz = z - cz;
    if (Math.abs(dx) >= w + r || Math.abs(dz) >= h + r) continue;
    const ox = dx - clamp(dx, -w, w),
      oz = dz - clamp(dz, -h, h);
    const d = Math.hypot(ox, oz);
    if (d >= r) continue;
    if (d) return [ox * (r / d - 1), oz * (r / d - 1)];
    if (w - Math.abs(dx) < h - Math.abs(dz)) return [(dx >= 0 ? w + r : -w - r) - dx, 0];
    return [0, (dz >= 0 ? h + r : -h - r) - dz];
  }
  return null;
}

// 预测误差会在收到权威位置后通过重放尚未确认的输入消除。跨端一致性测试见 cape.test.mjs。
export function move(h: Hull, chart: Chart, current: Current, [, throttle, steer, side, brake]: Order) {
  const b = chart.boat,
    dt = 1 / b.hz;
  let power = h.power + ((brake ? 0 : throttle * 0.01) - h.power) * dt * b.engineResponse;
  const rudder = h.rudder + (steer * 0.01 - h.rudder) * dt * b.helmResponse;
  let v = h.speed;
  const force = brake ? 0 : power * (power >= 0 ? b.thrust : b.reverse);
  v += (force - v * (b.resistance + b.drag * Math.abs(v))) * dt;
  if (brake) v -= clamp(v, -b.braking * dt, b.braking * dt);
  v = Math.max(-b.reverseLimit, v);
  const jet = side * 0.01 * clamp(1 - Math.abs(v) / b.jetLimit, 0, 1);
  const turn = b.yaw * rudder * clamp(v / b.turningSpeed, -b.reverseTurn, 1) + b.jetTurn * jet;
  let yaw = h.yaw + (turn - h.yaw) * dt * b.yawResponse;
  let drift = h.drift + (jet * b.drift - v * yaw * b.slip - h.drift) * dt * b.driftResponse;
  const radians = (h.heading + yaw * dt) % TAU;
  const heading = radians < 0 ? radians + TAU : radians;
  const s = Math.sin(heading),
    c = Math.cos(heading);
  const vx = s * v + c * drift + current[0],
    vz = -c * v + s * drift + current[1];
  let x = h.x + vx * dt,
    z = h.z + vz * dt;
  let impact = Math.max(0, h.impact - 1),
    hit = false;
  for (const offset of [b.length, 0, -b.length]) {
    const wall = contact(x + s * offset, z - c * offset, chart);
    if (!wall) continue;
    const [dx, dz] = wall;
    x += dx;
    z += dz;
    if (vx * dx + vz * dz < 0) {
      if (!impact && Math.hypot(vx, vz) > b.impactSpeed) {
        impact = b.impactDelay;
        hit = true;
      }
      const [longitudinal, transverse, turn, engine] = b.rebound;
      v *= longitudinal;
      drift *= transverse;
      yaw *= turn;
      power *= engine;
      break;
    }
  }
  Object.assign(h, { x, z, speed: v, drift, yaw, power, rudder, heading, impact });
  return hit;
}

export function compress(list: Order[], input: Order) {
  const last = list[list.length - 1];
  if (last && last.slice(1).every((v, i) => v === input[i + 1])) last[0] += input[0];
  else list.push([...input]);
}

export function replay(chart: Chart, course: Route, confirmed: Hull, orders: Order[]) {
  const hull = { ...confirmed };
  for (const order of orders) for (let i = 0; i < order[0]; i++) move(hull, chart, course.current, order);
  return hull;
}
