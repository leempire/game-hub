import { wingCity as c } from '../theme';
import type { Chart, Site } from './flight';
import type { V3 } from '../cape/space';
import { M, Mesh, TAU, type Section } from './mesh';

// 球形塔的三根斜撑与中心塔身分离。两层大球的金属腰带、经线和天线灯在夜间亮起。
function pearl(m: Mesh, city: Chart, x: number, z: number, lite: boolean) {
  for (let i = 0; i < 3; i++) {
    const a = (TAU * i) / 3,
      u = Math.sin(a),
      v = Math.cos(a);
    m.rod([x + u * 54, 2, z + v * 54], [x + u * 11, 103, z + v * 11], 6.4, c.white, M.pearl, 10, 4.9);
    m.column(x + u * 12, 2, z + v * 12, 5.15, 267, c.pale, M.pearl, 12);
    m.column(x + u * 12, 14, z + v * 12, 5.23, 3, c.gold, M.light, 10);
    m.column(x + u * 54, 2, z + v * 54, 10, 5, c.cream, M.metal);
    m.sphere([x + u * 52, 9, z + v * 52], 9.6, c.rose, M.ruby, 12, 7, 0.76);
  }
  m.column(x, 1, z, 39, 16, c.glazing, M.glass, 18, 33);
  m.column(x, 70, z, 8.7, 209, c.shadow, M.glass);
  for (const y of [142, 166, 191, 216, 237]) {
    m.sphere([x, y, z], 13.3, c.rose, M.ruby, lite ? 7 : 16, lite ? 4 : 8, 0.87);
    m.column(x, y - 1, z, 13.5, 2.2, c.pink, M.light, 16);
  }
  m.column(x, 249, z, 6.1, 107, c.white, M.pearl, 12, 4.6);
  for (const y of [302, 325, 339]) m.column(x, y, z, 6, 1.9, c.silver, M.metal);
  for (const [y, r] of city.pearls) {
    m.sphere([x, y, z], r, c.rose, M.ruby, lite ? 16 : 38, lite ? 8 : 22);
    for (const s of [-1, 1]) {
      m.column(x, y + r * 0.048 * s - 0.64, z, r * 1.02, 1.28, c.white, M.light, 32);
      m.column(x, y + r * 0.54 * s - 0.7, z, r * 0.87, 1.6, c.silver, M.metal, 32);
    }
    m.column(x, y - r * 0.035, z, r * 1.034, r * 0.07, c.ink, M.metal, 32);
    if (r > 15 && !lite) {
      for (let i = 0; i < 20; i++) {
        let prev: V3 = [x, y - r, z];
        for (let j = 1; j <= 14; j++) {
          const a = (i * TAU) / 20,
            t = (TAU * j) / 28;
          const point: V3 = [
            x + Math.cos(a) * Math.sin(t) * r * 1.009,
            y - Math.cos(t) * r,
            z + Math.sin(a) * Math.sin(t) * r * 1.009,
          ];
          m.rod(prev, point, 0.18, c.silver, M.metal, 3);
          prev = point;
        }
      }
    }
  }
  m.column(x, 344, z, 3.1, 105, c.pale, M.pearl, 9, 1.8);
  for (let i = 0; i < 10; i++) {
    m.column(x, 365 + i * 8.4, z, 3.13 - i * 0.12, 4.2, c.scarlet, M.sign, 9);
  }
  m.column(x, 447, z, 1.8, 21, c.silver, M.pearl, 8, 0.35);
  m.sphere([x, 468, z], 1.5, c.red, M.light, 8, 6);
}

// 收分圆角三角形，在塔身高度上连续旋转，外框、腰线与核心筒共用截面。
function shanghai(m: Mesh, x: number, z: number, h: number, lite: boolean) {
  const sides = lite ? 15 : 30;
  const layers = lite ? 12 : 54;
  function contour(t: number, extra = 0): Section {
    const loop: [number, number][] = [];
    for (let j = 0; j < sides; j++) {
      const a = (TAU * j) / sides,
        theta = a + (t * TAU) / 3 + 0.35;
      const radius = (61 - 21 * t) * (1 + 0.092 * Math.cos(3 * a) - 0.009 * Math.cos(6 * a)) + extra;
      loop.push([x + Math.cos(theta) * radius, z + Math.sin(theta) * radius]);
    }
    return { y: t * h, loop };
  }
  m.loft(
    Array.from({ length: layers + 1 }, (_, i) => contour(i / layers)),
    c.paleGlass,
    M.spiral,
    true,
    true,
  );
  for (const f of [0.05, 0.16, 0.275, 0.395, 0.516, 0.635, 0.756, 0.876, 0.95, 0.99]) {
    m.loft([contour(f, 0.42), contour(f + 0.005, 0.42)], c.silver, M.metal, false);
    m.loft([contour(f, 0.74), contour(f + 0.0016, 0.74)], c.cyan, M.sign, false);
  }
  for (const a of [0, sides / 3, (sides * 2) / 3]) {
    const steps = lite ? 8 : 34;
    for (let j = 0; j < steps; j++) {
      const p = contour(j / steps, 0.8),
        q = contour((j + 1) / steps, 0.8);
      m.rod(
        [p.loop[a][0], p.y, p.loop[a][1]],
        [q.loop[a][0], q.y, q.loop[a][1]],
        0.91,
        c.whiteBlue,
        M.sign,
        4,
      );
    }
  }
  m.loft([contour(0.991, 0.65), contour(1, 0.65)], c.cyan, M.light, false);
  m.column(x, h, z, 30, 1.3, c.ink, M.metal, 20);
  m.column(x, h + 1.3, z, 16, 1.9, c.silver, M.metal, 16);
}

function jinmao(m: Mesh, x: number, z: number, h: number, lite: boolean) {
  const bands = [
    0, 0.276, 0.392, 0.495, 0.582, 0.652, 0.711, 0.758, 0.796, 0.828, 0.858, 0.888, 0.91, 0.932,
  ];
  for (let i = 0; i < bands.length - 1; i++) {
    const base = bands[i] * h,
      top = bands[i + 1] * h,
      radius = 52 - bands[i] * 34 - i * 0.44;
    m.column(x, base, z, radius, top - base, c.blue, M.glass, 8, radius, 1, Math.PI / 8);
    m.column(x, top - 3.2, z, radius + 1.1, 2.5, c.silver, M.metal, 8, radius + 2.1, 1, Math.PI / 8);
    m.column(x, top - 0.8, z, radius + 2.13, 0.9, c.gold, M.sign, 8, radius + 2.13, 1, Math.PI / 8);
    if (lite) continue;
    for (let j = 0; j < 8; j++) {
      const t = ((j + 0.5) * TAU) / 8;
      const xx = x + Math.cos(t) * radius,
        zz = z + Math.sin(t) * radius;
      m.box(xx, base, zz, 2.9, top - base + 2, 2.9, c.white, M.metal);
      if (i < 7) {
        const dx = Math.cos(t + TAU / 16) * radius * 0.92,
          dz = Math.sin(t + TAU / 16) * radius * 0.92;
        m.box(x + dx, base, z + dz, 2.5, top - base, 2.5, c.pale, M.metal);
      }
    }
  }
  m.column(x, h * 0.932, z, 14, h * 0.043, c.cream, M.metal, 8, 6);
  m.column(x, h * 0.975, z, 5.4, h * 0.025, c.white, M.light, 8, 0.6);
}

function financial(m: Mesh, city: Chart, x: number, z: number, w: number, d: number, h: number) {
  const { bottom, top, half } = city.portal;
  m.box(x, 0, z, w, bottom, d, c.blue, M.glass);
  m.box(x, top, z, w, h - top, d, c.glazing, M.glass, c.silver, true);
  const x0 = w / 2,
    z0 = d / 2;
  for (const s of [1, -1]) {
    const mid = z + (s * (z0 + half)) / 2;
    m.box(x, bottom, mid, w, top - bottom, z0 - half, c.blue, M.glass);
    m.box(x, bottom, z + s * half, w, top - bottom, 1.8, c.cream, M.light);
    for (const a of [-1, 1]) {
      const xx = x + a * (x0 + 0.65);
      m.box(xx, 0.8, z + s * z0, 1.5, h, 2.2, c.silver, M.sign);
      m.rod([xx, 4, z + s * z0], [xx, bottom, z + s * half], 1.53, c.silver, M.metal, 5);
      m.rod([xx, bottom, z + s * half], [xx, h, z + s * z0], 1.44, c.whiteBlue, M.light, 5);
      m.box(xx, top - 1, z, 1.5, 2, d, c.cyan, M.sign);
    }
  }
  m.box(x, bottom, z, w, 1.3, half * 2, c.gold, M.light);
  m.box(x, top - 1.4, z, w, 1.4, half * 2, c.gold, M.light, c.gold, true);
  m.box(x, h - 0.7, z, w + 1, 1.1, d + 1, c.whiteBlue, M.light);
}

export function landmark(m: Mesh, city: Chart, b: Site, lite = false) {
  const [kind, x, z, w, d, h] = b;
  switch (kind) {
    case 'pearl':
      pearl(m, city, x, z, lite);
      return true;
    case 'spiral':
      shanghai(m, x, z, h, lite);
      return true;
    case 'window':
      financial(m, city, x, z, w, d, h);
      return true;
    case 'jin':
      jinmao(m, x, z, h, lite);
      return true;
    default:
      return false;
  }
}
