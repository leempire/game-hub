import { type V3, seeded } from '../cape/space';
import { Sculpt, tint, Material as M } from './sculpt';

// 月牙泉阁群。四面的瓦垄随屋面弧线抬起，四角逐级收分。
function roof(m: Sculpt, floor: number, width: number, depth: number, rise: number, top: boolean) {
  const tile = 0x384e50,
    edge = 0x80928c;
  const crest = top ? Math.max(0.5, width - depth) : width * 0.61;
  const dx = width - crest,
    dz = depth - (top ? 0.15 : depth * 0.58);
  for (let side = 0; side < 4; side++) {
    const along = side % 2 === 0;
    const spans = 16;
    const vertex = (u: number, t: number): V3 => {
      const w = width - dx * t,
        d = depth - dz * t;
      const y =
        floor + rise * t * (0.35 + 0.65 * t) + 0.17 * depth * Math.pow(Math.abs(u), 5) * (1 - t) ** 2;
      const sign = side < 2 ? 1 : -1;
      return [(along ? u * w : w) * sign, y, (along ? d : -u * d) * sign];
    };
    for (let i = 0; i < spans; i++) {
      const a = (i / spans) * 2 - 1,
        b = ((i + 1) / spans) * 2 - 1;
      for (let j = 0; j < 5; j++) {
        const t = j / 5,
          q = (j + 1) / 5;
        m.panel(vertex(a, t), vertex(b, t), vertex(b, q), vertex(a, q), tint(tile, i % 2 ? 0.93 : 1.08));
        if (!j) m.rod(vertex(a, t), vertex(b, t), 0.13, 0.13, edge, M.Matte, 5);
        if (!i) m.rod(vertex(a, t), vertex(a, q), 0.155, 0.16, edge, M.Matte, 6);
      }
    }
  }
  if (top) {
    m.rod([-crest - 0.36, floor + rise, 0], [crest + 0.36, floor + rise, 0], 0.24, 0.24, edge);
    for (const i of [-1, 1])
      m.rod(
        [crest * i, floor + rise, 0],
        [(crest + 0.43) * i, floor + rise + 0.57, 0],
        0.2,
        0.085,
        edge,
      );
  }
}

export function pavilion(m: Sculpt, width: number, depth: number, height: number) {
  const count = height > 20 ? 4 : height > 9 ? 2 : 1;
  const vermilion = 0x9d3927,
    trim = 0xdea45b,
    shadow = 0x4e291d;
  m.box([0, 0.32, 0], [2 * width + 0.55, 1.47, 2 * depth + 0.55], 0xb8956b, M.Boulder);
  const floor = (height - 1) / (count + 0.61);
  for (let j = 0; j < count; j++) {
    const y = 1 + j * floor;
    const w = width * (1 - 0.105 * j),
      d = depth * (1 - 0.102 * j);
    const band = y + floor * 0.81;
    m.box([0, y + 0.48 * floor, 0], [1.66 * w, floor, 1.67 * d], shadow, M.Timber);
    m.box([0, y + 0.17, 0], [2 * w, 0.35, 2 * d], vermilion, M.Timber);
    m.box([0, band - 0.11, 0], [2.05 * w, 0.43, 2.05 * d], vermilion, M.Timber);
    for (const s of [-1, 1]) {
      for (let i = -3; i <= 3; i++) {
        const x = w * i * 0.304;
        m.box([x, y + 0.42 * floor, s * d * 0.94], [0.23, floor * 0.85, 0.23], vermilion, M.Timber);
        m.box([x, band - 0.35, s * d * 0.94], [0.34, 0.19, 0.33], trim);
        if (i !== 3) {
          const center = x + w * 0.152;
          m.box([center, y + 0.445 * floor, s * d * 0.845], [w * 0.22, 0.45 * floor, 0.14], 0xaa7040);
          for (let u = -1; u <= 1; u++)
            m.box(
              [center + u * w * 0.065, y + 0.445 * floor, s * (d * 0.845 + 0.077)],
              [0.078, 0.45 * floor, 0.073],
              shadow,
            );
          m.box([center, y + 0.45 * floor, s * (d * 0.845 + 0.08)], [w * 0.23, 0.088, 0.08], shadow);
        }
      }
      m.box([0, y + 1.08, s * d], [2 * w, 0.14, 0.13], vermilion);
      for (let i = -9; i <= 9; i++)
        m.box([(i * w) / 9, y + 0.64, s * d], [0.086, 0.94, 0.094], vermilion);
      for (let i = -2; i <= 2; i++)
        m.box([s * w * 0.94, y + 0.42 * floor, i * d * 0.43], [0.23, 0.86 * floor, 0.23], vermilion);
    }
    roof(m, band, w + 1, d + 1, (j === count - 1 ? 0.73 : 0.39) * floor, j === count - 1);
  }
}

export function bambooRaft(m: Sculpt) {
  const stalk = 0xb78d46;
  for (let i = -6; i <= 6; i++) {
    const x = i * 0.173;
    const path: V3[] = [
      [x, 0.36, -4.52],
      [x, 0.105, -3.52],
      [x, 0.031, -2.9],
      [x, 0.031, 3.14],
      [x, 0.29, 4.46],
    ];
    m.tube(
      path,
      [0.082, 0.09, 0.091, 0.09, 0.072],
      tint(stalk, 0.82 + Math.cos(i * 4) * 0.136),
      M.Timber,
      7,
    );
  }
  for (const z of [-3.8, -2.33, -0.85, 0.75, 1.86, 3.16])
    m.box([0, 0.17, z], [2.3, 0.13, 0.16], 0x56341c);
  for (const s of [-1, 1])
    for (const z of [-0.27, 1.92])
      m.rod([s * 0.89, 0.09, z], [s * 0.89, 1.96, z], 0.052, 0.046, stalk, M.Timber);
  for (let i = 0; i < 17; i++) {
    const at = (k: number, z: number): V3 => [
      (k / 8.5 - 1) * 1.218,
      2.06 - 0.42 * (k / 8.5 - 1) ** 2,
      z,
    ];
    m.panel(at(i, 2.21), at(i + 1, 2.21), at(i + 1, -0.72), at(i, -0.72), i % 2 ? 0x855932 : 0x68482a);
  }
  for (const z of [0.39, 1.39]) m.box([0, 0.58, z], [1.7, 0.46, 0.41], 0x96662b, M.Timber);
  m.rod([-1.12, 0.18, -3.1], [1.41, 2.69, -1.45], 0.04, 0.031, stalk, M.Timber);
  m.ellipsoid([0.89, 1.54, -0.49], [0.17, 0.24, 0.17], 0xc7331c, M.Canvas, 10);
}

export function cairn(m: Sculpt) {
  const r = seeded(256);
  for (let j = 0; j < 8; j++) {
    const k = 0.6 - 0.056 * j;
    m.ellipsoid(
      [0.17 * r() - 0.075, 0.14 + j * 0.218, 0.11 * r()],
      [k, 0.161, k * 0.75],
      tint(0x907965, 0.69 + r() * 0.62),
      M.Boulder,
      9,
    );
  }
}
