import { wingCity as c } from '../theme';
import type { Bridge, Site } from './flight';
import { M, Mesh, UP, TAU } from './mesh';

export function bund(m: Mesh, site: Site) {
  const [kind, x, z, w, d, h, variant] = site;
  const wall = c.stone[variant];
  const top = ['dome', 'clock', 'spire'].includes(kind)
    ? Math.round(h * (kind === 'dome' ? 0.7 : 0.45))
    : h;
  const front = x + w * 0.5;
  m.box(x, 2, z, w, top - 2, d, wall, M.classic, c.roof);
  m.box(x, 2, z, w + 1.6, 5, d + 2, c.stone[1]);
  for (const dy of [7, top - 6, top - 0.9]) {
    m.box(x, dy, z, w + 1.7, 1.33, d + 1.7, c.cream);
    m.box(front + 1, dy, z, 0.42, 0.52, d, c.gold, M.sign);
  }
  // 石柱、柱帽、门楣。低处飞过时保留真实纵深。
  const cols = kind === 'dome' ? 8 : 6;
  for (let j = 0; j < cols; j++) {
    const zz = z + (j - (cols - 1) * 0.5) * 4.75;
    m.column(front + 2, 6.7, zz, 1.24, top - 12.3, c.cream, M.stone, 7, 0.92);
    m.box(front + 2, top - 7.4, zz, 2.7, 1.5, 2.7, c.cream);
  }
  for (const sign of [-1, 1]) {
    const zz = z + sign * (d / 2 - 6);
    m.box(front, 2, zz, 4.4, top - 1, 12, c.cream, M.classic);
    m.box(front + 1, top, zz, 4.4, 1.1, 13, c.cream);
    m.box(x, top + 0.1, zz, 17, 2, 8, c.roof, M.roof);
  }
  m.box(front + 1, top - 4, z, 5.3, 3.9, cols * 5 + 4, c.cream);
  m.box(front + 1, 2, z, 6, 5, cols * 5, c.shadow, M.house);
  if (kind === 'clock') {
    const xx = x + 14;
    m.box(xx, top, z, 25, 26, 25, c.cream, M.classic);
    m.box(xx, top + 23, z, 27, 2, 27, c.gold, M.light);
    m.box(xx, top + 25, z, 23, 15, 23, c.stone[0]);
    const y = top + 25;
    for (const s of [1, -1]) {
      const a = xx + 11.68 * s,
        b = z + 11.68 * s;
      m.quad(
        [a, y, z + 8 * s],
        [a, y, z - 8 * s],
        [a, y + 16, z - 8 * s],
        [a, y + 16, z + 8 * s],
        c.white,
        M.face,
        [s, 0, 0],
        1,
        1,
      );
      m.quad(
        [xx - 8 * s, y, b],
        [xx + 8 * s, y, b],
        [xx + 8 * s, y + 16, b],
        [xx - 8 * s, y + 16, b],
        c.white,
        M.face,
        [0, 0, s],
        1,
        1,
      );
    }
    m.box(xx, y + 14.5, z, 25, 2, 25, c.cream);
    m.column(xx, y + 16.5, z, 16.8, h - y - 16.5, c.copper, M.metal, 4, 3, 1, TAU / 8);
    m.column(xx, h, z, 0.35, 8, c.white, M.metal, 6);
    m.box(xx, h + 5, z + 2.8, 0.48, 3.3, 5.7, c.red, M.sign);
  } else if (kind === 'dome') {
    m.column(x, top, z, 19, 6, c.cream, M.classic, 18);
    m.sphere([x, top + 5, z], 17, c.copper, M.metal, 22, 13, 0.88);
    m.column(x, top + 4, z, 17.8, 1.3, c.gold, M.light, 18);
    m.column(x, h - 1, z, 2.3, 3, c.cream, M.metal, 8, 0.25);
  } else if (kind === 'spire') {
    m.box(x, top, z, 26, h * 0.29, 26, c.stone[1], M.classic);
    m.column(x, top + h * 0.29, z, 19, h * 0.256, c.copper, M.metal, 4, 1, 1, TAU / 8);
  } else {
    m.box(x, top, z, 31, 4, 37, c.roof, M.metal);
    m.box(x + 6, top + 4, z - 3, 9, 1.7, 18, c.pale, M.metal);
  }
}

export function tower(m: Mesh, b: Site, near: boolean) {
  const [kind, x, z, w, d, h, k] = b;
  const tone = c.glass[k],
    stone = c.stone[k],
    facing = h > 70 ? M.glass : M.house;
  if (kind === 'mall') {
    // 步行街上的两层檐口、临街橱窗与露台。
    const face = k % 2 ? c.stone[k] : c.cream;
    m.box(x, 2, z, w, h - 3, d, face, k % 3 ? M.house : M.glass, c.grey);
    m.box(x, 2.2, z, w + 0.72, 5.2, d + 0.72, tone, M.rail);
    m.box(x, 7.4, z, w + 1.17, 0.71, d + 1.17, k % 2 ? c.gold : c.whiteBlue, M.sign);
    m.box(x, h - 1.2, z, w + 0.8, 1.2, d + 0.8, face, M.stone, c.walk);
    m.box(
      x - w * 0.141,
      h,
      z - d * 0.078,
      w * 0.39,
      0.46,
      d * 0.54,
      k % 4 ? c.grass : c.blue,
      M.stone,
      k % 4 ? c.grass : c.blue,
    );
    m.box(x + w * 0.21, h, z + d * 0.19, w * 0.26, 1, d * 0.33, c.cream, M.roof);
    return;
  }
  if (kind === 'round') {
    m.column(x, 0, z, w / 2, h, tone, M.glass, near ? 16 : 10, w / 2, d / w);
    if (near) {
      m.column(x, h - 1.5, z, w / 2 + 0.3, 1.5, c.whiteBlue, M.sign, 14, w / 2, d / w);
      m.column(x, h, z, w * 0.35, 4, c.silver, M.roof, 14);
    }
    return;
  }
  if (kind === 'globe') {
    m.box(x, 2, z, w, 29, d, c.cream, M.classic);
    for (const q of [-1, 1]) {
      const zz = z + q * 43;
      m.sphere([x - 11, 32, zz], 24, c.glazing, M.spiral, 24, 16);
      m.column(x - 11, 31, zz, 24.3, 1.5, c.gold, M.light, 24);
      m.column(x - 11, 25, zz, 25.3, 4, c.cream, M.metal, 24);
    }
    m.box(x - 42, 3, z, 6, 23, d * 0.94, c.glazing, M.glass);
    return;
  }
  if (kind === 'crown' || kind === 'gate' || kind === 'hotel') {
    const roof = kind === 'crown',
      hh = roof ? h * 0.7 : h - 7;
    m.box(x, 1, z, w, hh, d, tone, M.glass);
    for (const s of [-1, 1]) {
      m.box(x + s * w * 0.47, 1, z, 4.2, hh + 2, d + 1.1, c.silver, M.rail);
      for (const q of [-1, 1]) m.box(x + s * w * 0.48, 0, z + q * d * 0.5, 2, hh + 4, 2, c.cream, M.sign);
    }
    m.box(x, hh, z, w + 1, 4, d + 1, c.gold, M.sign);
    m.box(x, hh + 4, z, w * 0.84, 3, d * 0.84, c.shadow);
    if (roof) {
      m.column(x, hh + 6, z, w * 0.34, h * 0.23, c.glazing, M.glass, 8, w * 0.11);
      m.column(x, h - 9, z, 4.5, 10, c.gold, M.light, 8, 0.6);
    }
    return;
  }
  const step = kind === 'step';
  m.box(x, 0, z, w, step ? h * 0.73 : h, d, h > 70 ? tone : stone, facing, c.grey);
  if (step) {
    m.box(x, h * 0.73, z, w * 0.85, h * 0.19, d * 0.85, tone, M.glass, c.grey);
    m.box(x, h * 0.92, z, w * 0.65, h * 0.08, d * 0.65, stone, M.metal);
    if (near) m.box(x, h - 1, z, w * 0.67, 1.52, d * 0.67, k % 2 ? c.gold : c.cyan, M.sign);
  }
  if (near && h > 40) {
    m.box(x - w * 0.06, h, z - d * 0.08, w * 0.37, 3 + d * 0.015, d * 0.38, c.matte, M.roof);
    m.box(x + w * 0.106, h, z + d * 0.2, w * 0.19, 2, d * 0.15, c.silver, M.roof);
    if (h > 100 && k % 2) {
      m.column(x, h, z, 1.3, 12, c.white, M.metal, 4, 0.65);
      m.sphere([x, h + 12, z], 1.17, c.scarlet, M.light, 6, 4);
    }
  }
}

// 两岸步道与车辆共用河道曲线，近景加行道树、路标、路灯。
export function shores(z: number) {
  const t = Math.min(2050, Math.max(-2050, z));
  const middle = -39 + 0.000215 * t * t + 46 * Math.sin(t * 0.0033),
    half = 322 + 16 * Math.cos(t * 0.004);
  return [middle - half, middle + half];
}
export function ground(
  m: Mesh,
  sea: Mesh,
  rng: () => number,
  detail: boolean,
  foliage: (x: number, z: number) => Mesh,
  bridge?: Bridge,
) {
  for (let i = -132; i < 132; i++) {
    const a = i * 42,
      b = a + 42,
      l = shores(a),
      r = shores(b);
    sea.quad([l[0] - 1, 0, a], [l[1] + 1, 0, a], [r[1] + 1, 0, b], [r[0] - 1, 0, b], c.blue, M.stone, UP);
    for (let k = 0; k <= 1; k++) {
      const s = k * 2 - 1;
      const x0 = l[k],
        x1 = r[k];
      const strip = (u: number, v: number, y: number, tone: number, style: number = M.stone) =>
        m.quad(
          [x0 + s * u, y, a],
          [x0 + s * v, y, a],
          [x1 + s * v, y, b],
          [x1 + s * u, y, b],
          tone,
          style,
          UP,
          Math.abs(u - v),
          b - a,
          0,
          a,
        );
      const face = (u: number, low: number, top: number, color: number, style: number = M.stone) =>
        m.quad(
          [x0 + u * s, low, a],
          [x1 + u * s, low, b],
          [x1 + u * s, top, b],
          [x0 + u * s, top, a],
          color,
          style,
          [-s, 0, 0],
        );
      if (!k && bridge && a >= bridge.north - 126 && b <= bridge.south + 126) {
        const end = bridge.creek[0][0];
        if (a >= bridge.north && b <= bridge.south) {
          sea.quad([end, 0, a], [l[0] - 1, 0, a], [r[0] - 1, 0, b], [end, 0, b], c.blue, M.stone, UP);
          continue;
        }
        m.quad([x0, 2, a], [end, 2, a], [end, 2, b], [x1, 2, b], c.city, M.field, UP);
      } else strip(0, 5800, 2, k ? c.lawn : c.city, M.field);
      if (Math.abs(i) > 56) continue;
      strip(0, 14, 2.65, c.walk);
      strip(14, 29, 2.52, c.grass);
      strip(29, 56, 2.49, c.road, M.road);
      strip(56, 64, 2.41, c.walk);
      face(0, -1, 3.1, c.grey);
      face(-0.08, 2.58, 3.0, c.gold, M.sign);
      face(14, 2, 2.65, c.grey);
      if (Math.abs(i) > 39) continue;
      const decor = foliage(x0, a);
      for (let q = 0; q < (detail ? 3 : 2); q++) {
        const t = (q + 0.25) / (detail ? 3 : 2);
        const z = a + t * 42;
        const x = x0 * (1 - t) + x1 * t + 21 * s;
        const h = 7 + rng() * 5;
        tree(decor, x, z, h, rng);
      }
      if (detail && Math.abs(i) < 28) {
        decor.box(x0 + 12 * s, 2.5, a, 0.44, 6, 0.44, c.shadow);
        decor.box(x0 + 12 * s, 8.5, a, 0.93, 1.3, 0.93, c.cream, M.light);
        decor.box(x0 + 1.1 * s, 2.5, a, 0.39, 1.7, 0.39, c.ink, M.metal);
        decor.rod([x0 + 1.1 * s, 4.12, a], [x1 + 1.1 * s, 4.12, b], 0.16, c.grey, M.metal, 3);
      }
    }
  }
}

export function tree(m: Mesh, x: number, z: number, h: number, rng: () => number) {
  const color = c.leaf[Math.floor(rng() * c.leaf.length)];
  if (h > 9) m.box(x, 2, z, 0.69, h * 0.54, 0.69, c.roof);
  m.sphere([x, h * 0.74 + 2, z], h * 0.48, color, M.leaf, 5, 3, 1.06);
}
