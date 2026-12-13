import { clamp, type Chart, type Hull, type Weather } from './helm';
import { pose, point, view, add, norm, sub, scale, seeded, type V3 } from './space';

export const waveAt = (x: number, z: number, t: number, force: number) => {
  const sea = clamp((103 - z) / 54, 0, 1);
  return (
    force *
    (0.42 + 0.58 * sea) *
    (0.14 * Math.sin(0.37 * x + 0.49 * z + 1.62 * t) +
      0.12 * Math.sin(0.28 * x - 0.19 * z + 1.98 * t) +
      0.058 * Math.sin(1.2 * x + 0.742 * z - 2.68 * t))
  );
};

export function boatPose(h: Hull, t: number, force: number, flat = false) {
  const { x, z, heading: a } = h;
  const sample = (dx: number, dz: number) =>
    waveAt(x + Math.cos(a) * dx - Math.sin(a) * dz, z + Math.sin(a) * dx + Math.cos(a) * dz, t, force);
  const nose = sample(0, -3),
    tail = sample(0, 3),
    right = sample(1.48, 0),
    left = sample(-1.48, 0);
  const planing = clamp(h.speed / 13, 0, 1);
  const pitch = flat ? 0 : Math.atan2(nose - tail, 6) + 0.06 * planing;
  const roll = flat ? 0 : Math.atan2(right - left, 2.96) - h.yaw * h.speed * 0.017;
  return pose([x, (nose + tail + right + left) * 0.25 + 0.084 * planing, z], a, pitch, roll);
}

export type CameraMode = 'deck' | 'chase' | 'overhead';
export interface Lens {
  mode: CameraMode;
  azimuth: number;
  elevation: number;
  steady: boolean;
}
// 沿船到镜头的路径对岸线求净空。靠岸时逐渐收短镜臂并抬高视点，避免穿过建筑。
function clearArm(chart: Chart, h: Hull, s: number, c: number, out: number) {
  let reach = out;
  const constrain = (cx: number, cz: number, w: number, d: number, round: boolean) => {
    const dx = h.x - cx,
      dz = h.z - cz;
    if (Math.abs(dx) > out + w + 3 || Math.abs(dz) > out + d + 3) return;
    for (let u = 0; u < reach; u += 1.35) {
      const x = Math.abs(dx - s * u),
        z = Math.abs(dz + c * u);
      const clearance = round ? Math.sqrt(x * x + z * z) - w : Math.hypot(Math.max(0, x - w), Math.max(0, z - d));
      reach = Math.min(reach, u + Math.max(0, clearance - 1.72) * 1.46);
    }
  };
  for (const [x, z, r] of chart.islands) constrain(x, z, r, r, true);
  for (const [x, z, w, d, kind] of chart.quays) if (kind !== 'pier') constrain(x, z, w, d, false);
  return reach;
}

export function camera(h: Hull, lens: Lens, t: number, force: number, aspect: number, chart: Chart) {
  const { mode, azimuth, elevation, steady } = lens;
  const heading = h.heading + azimuth,
    s = Math.sin(heading),
    c = Math.cos(heading);
  const flat = boatPose(h, t, force, steady);
  const speed = clamp(h.speed / 16, 0, 1);
  const narrow = clamp((1.46 - aspect) / 0.83, 0, 1);
  if (mode === 'deck') {
    const eye = point(flat, [0.285, 2.018, 1.134]);
    const tilt = elevation - 0.226;
    const local: V3 = [Math.sin(azimuth) * Math.cos(tilt), Math.sin(tilt), -Math.cos(azimuth) * Math.cos(tilt)];
    const target = point(flat, add([0.285, 2.018, 1.134], scale(local, 16)));
    const up = norm(sub(point(flat, [0, 1, 0]), point(flat, [0, 0, 0])));
    return { ...view(eye, target, up), fov: 1.175 + narrow * 0.26 };
  }
  if (mode === 'overhead') {
    const target: V3 = [h.x + s * 7, 0, h.z - c * 7];
    return { ...view([h.x - s * 11, 32 + elevation * 19, h.z + c * 11], target), fov: 1.05 };
  }
  const out = 11.78 + speed * 1.21 + narrow * 3.1;
  const y = 4.54 + elevation * 8 + 0.62 * narrow + speed * 0.61 + (steady ? 0 : flat[13] * 0.37);
  const reach = clearArm(chart, h, s, c, out);
  const pull = out - reach;
  const eye: V3 = [h.x - s * reach, Math.max(1.9, y) + pull * 1.69, h.z + c * reach];
  const ahead = 0.64 + (2.61 * reach) / out;
  const lookY = 1.14 + elevation * 1.2 + (steady ? 0 : flat[13] * 0.31);
  return { ...view(eye, [h.x + ahead * s, lookY, h.z - ahead * c]), fov: 0.882 + narrow * 0.16 + speed * 0.078 };
}

export const light = {
  day: { sun: norm([-0.35, 0.61, -0.67]), haze: [0.695, 0.847, 0.945], fog: 0.00188, force: 1 },
  sunset: { sun: norm([-0.46, 0.148, -0.872]), haze: [1, 0.675, 0.396], fog: 0.00246, force: 0.78 },
  haze: { sun: norm([0.61, 0.42, -0.81]), haze: [0.728, 0.804, 0.827], fog: 0.00724, force: 1.55 },
} satisfies Record<Weather, { sun: V3; haze: V3; fog: number; force: number }>;

// 近船的水面细分更密，远处仅需表示轮廓。
export function waterGrid(size: number) {
  const cells = new Float32Array(size * size * 12);
  const coord = (i: number) => {
    const f = (i * 2) / size - 1;
    return Math.sign(f) * (9 * Math.abs(f) + 59 * f * f + 993 * f ** 6);
  };
  let k = 0;
  for (let j = 0; j < size; j++) {
    const a = coord(j),
      b = coord(j + 1);
    for (let i = 0; i < size; i++) {
      const x = coord(i),
        z = coord(i + 1);
      cells.set([x, a, x, b, z, b, x, a, z, b, z, a], k);
      k += 12;
    }
  }
  return cells;
}

// 用海图生成离岸距离，控制浅水、礁石附近的白沫和贴岸暗部。仅访问岸边的小块区域。
export function seabed(chart: Chart, size: number) {
  const field = new Uint8Array(size * size * 4).fill(255);
  const step = (chart.boat.coast * 2) / size;
  function piece(x: number, z: number, w: number, h: number, round: boolean, pier: boolean) {
    const reach = pier ? 7 : 28;
    const a = (d: number) => clamp(Math.floor(d / step + size * 0.5), 0, size - 1);
    for (let j = a(z - h - reach); j <= a(z + h + reach); j++) {
      const v = Math.abs((j + 0.5 - size * 0.5) * step - z);
      for (let i = a(x - w - reach); i <= a(x + w + reach); i++) {
        const u = Math.abs((i + 0.5 - size * 0.5) * step - x);
        const d = round ? Math.sqrt(u * u + v * v) - w : Math.hypot(Math.max(0, u - w), Math.max(0, v - h));
        if (d > reach) continue;
        const k = (j * size + i) * 4;
        if (!pier) field[k] = Math.min(field[k], Math.max(0, (d / reach) * 255));
        else field[k + 1] = Math.min(field[k + 1], (d / reach) * 255);
      }
    }
  }
  for (const [x, z, r] of chart.islands) piece(x, z, r, r, true, false);
  for (const [x, z, w, h, kind] of chart.quays) piece(x, z, w, h, false, kind !== 'village' && kind !== 'wall');
  return field;
}

// 可平铺的细浪法线、泡沫噪声和独立随机场，免去片元中的多层噪声计算。
export function windRipples(size: number) {
  const field = new Uint8Array(size * size * 4);
  const n = seeded(7081);
  const heights = new Float32Array(size * size);
  for (let span = 2; span <= 32; span *= 2) {
    const m = size / span;
    const noise = Float32Array.from({ length: m * m }, () => n() - 0.5);
    const amp = 0.17 * Math.sqrt(span);
    for (let j = 0; j < size; j++) {
      const v = Math.floor(j / span) * m,
        b = (v + m) % noise.length,
        f = (j % span) / span;
      for (let i = 0; i < size; i++) {
        const u = Math.floor(i / span),
          a = (u + 1) % m,
          t = (i % span) / span;
        heights[j * size + i] +=
          ((noise[v + u] * (1 - t) + noise[v + a] * t) * (1 - f) +
            (noise[b + u] * (1 - t) + noise[b + a] * t) * f) *
          amp;
      }
    }
  }
  for (let i = 0; i < size * size; i++) {
    const right = i % size === size - 1 ? i + 1 - size : i + 1;
    const down = (i + size) % heights.length;
    field[i * 4] = clamp(128 + (heights[right] - heights[i]) * 680, 0, 255);
    field[i * 4 + 1] = clamp(128 + (heights[down] - heights[i]) * 680, 0, 255);
    field[i * 4 + 2] = clamp(128 + heights[i] * 196, 0, 255);
    field[i * 4 + 3] = n() * 255;
  }
  return field;
}
