import { clamp, copyRun, wrap, type Run, type Sky, type Plane } from './flight';

export const capacity = 12;
// 只记这次取景所需的数据。读档时船、光照和纸机姿态可以从同一时刻重绘。
export type Postcard = {
  plane: Plane;
  sky: Sky;
  time: number;
  spin: number;
  tilt: number;
  zoom: number;
  wing: boolean;
  skin: number;
};
export type ViewChange = Partial<Pick<Postcard, 'sky' | 'spin' | 'tilt' | 'zoom' | 'wing'>>;
const skies: Sky[] = ['day', 'sunset', 'night'];

export function editView(photo: Postcard, change: ViewChange): Postcard {
  const next = { ...photo, ...change };
  next.zoom = clamp(next.zoom, 0.62, 2.1);
  next.spin = wrap(next.spin);
  next.tilt = clamp(next.tilt, -1.06, 0.64);
  return next;
}

function valid(card: unknown): card is Postcard {
  if (!card || typeof card !== 'object') return false;
  const c = card as Postcard;
  if (!c.plane || !skies.includes(c.sky) || typeof c.wing !== 'boolean' || ![0, 1, 2].includes(c.skin))
    return false;
  const p = c.plane;
  const fields = [
    c.spin,
    c.tilt,
    c.zoom,
    c.time,
    p.x,
    p.y,
    p.z,
    p.speed,
    p.bank,
    p.pitch,
    p.heading,
    p.draft,
    p.wind,
  ];
  return (
    fields.every(Number.isFinite) &&
    Math.abs(p.x) < 4096 &&
    Math.abs(p.y) < 2000 &&
    Math.abs(p.z) < 4096 &&
    c.time >= 0 &&
    c.time < 1e8 &&
    Math.abs(c.spin) <= Math.PI &&
    Math.abs(p.heading) <= Math.PI &&
    Math.abs(p.bank) <= 1.01 &&
    Math.abs(p.pitch) <= 1.02 &&
    p.draft >= 0 &&
    p.draft < 100 &&
    p.speed >= 0 &&
    p.speed < 100 &&
    typeof p.lifting === 'boolean'
  );
}
export function album(raw: unknown): Postcard[] {
  return Array.isArray(raw)
    ? raw
        .filter(valid)
        .slice(0, capacity)
        .map((p) => editView(p, {}))
    : [];
}

export function expose(run: Run, sky: Sky, time: number, skin: number): Postcard {
  return { plane: { ...run.plane }, sky, time, skin, wing: true, zoom: 1, spin: 0, tilt: -0.096 };
}
export function frameRun(run: Run, card: Postcard) {
  const r = copyRun(run);
  r.plane = { ...card.plane };
  return r;
}
