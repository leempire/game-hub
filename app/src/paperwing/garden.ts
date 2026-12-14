import { wingCity as c } from '../theme';
import { seeded, type V3 } from '../cape/space';
import { TAU, UP, Mesh, M } from './mesh';
import { tree } from './blocks';

// 中心绿地。玉兰形游步道绕开水面，环岛的人行天桥与地面车道分层。
export function garden(m: Mesh, high: boolean) {
  const rand = seeded(9147);
  const pt = (t: number, r: number, h: number, x = 1080, z = -42, ratio = 0.89): V3 => [
    x + Math.cos(t) * r,
    h,
    z + Math.sin(t) * r * ratio,
  ];
  const count = 64;
  const pool = (t: number) => 46 + 7 * Math.cos(t * 3) + 6 * Math.sin(t * 4 - 0.5);
  const petals = (t: number) => 88 + 16 * Math.cos(t * 6.0);
  for (let i = 0; i < count; i++) {
    const a = (TAU * i) / count,
      b = (TAU * (i + 1)) / count;
    const lane = (fn: (t: number) => number, y: number, w: number, hue: number, mat: number) => {
      const x = fn(a),
        z = fn(b);
      m.quad(pt(a, x, y), pt(b, z, y), pt(b, z + w, y), pt(a, x + w, y), hue, mat, UP);
    };
    m.triangle([1080, 2.24, -42], pt(a, 133, 2.24), pt(b, 133, 2.24), c.grass, M.garden, UP);
    m.triangle([1080, 2.37, -42], pt(a, pool(a), 2.37), pt(b, pool(b), 2.37), c.cyan, M.pond, UP);
    lane(pool, 2.36, 3.3, c.walk, M.tiles);
    lane(petals, 2.42, 5.2, c.walk, M.tiles);
    lane(() => 117, 2.49, 2.8, c.cream, M.tiles);
    if (i % 8 === 0)
      m.quad(
        pt(a, pool(a), 2.51),
        pt(a + 0.049, pool(a), 2.51),
        pt(a + 0.023, 132, 2.51),
        pt(a, 132, 2.51),
        c.walk,
        M.tiles,
        UP,
      );
    if (high || i % 2 === 0) {
      for (const radius of [petals(a) - 8, 125]) {
        const [x, , z] = pt(a, radius, 0);
        tree(m, x, z, rand() * 7 + 6, rand);
      }
    }
    if (i % 2 === 0) {
      const [x, , z] = pt(a, 114, 0);
      m.box(x, 2.45, z, 0.53, 3, 0.53, c.shadow);
      m.box(x, 5.45, z, 0.91, 0.91, 0.91, c.gold, M.light);
    }
  }
  // 白帆形亭子与扇形环湖观景台。
  m.column(1038, 2.6, -79, 14.9, 0.67, c.walk, M.tiles, 13);
  m.rod([1036, 3, -78], [1041, 29, -79], 0.54, c.white, M.metal, 6, 0.23);
  for (let i = 0; i < 8; i++) {
    const a = (TAU * i) / 8,
      b = (TAU * (i + 1)) / 8;
    const tl = (t: number): V3 => [
      1038 + Math.cos(t) * 14.9,
      6 + 1.9 * Math.sin(t * 2 + 0.94),
      -79 + Math.sin(t) * 14.9,
    ];
    m.triangle([1040, 24, -79], tl(a), tl(b), c.cream, M.sign, UP);
  }
}

export function roundabout(m: Mesh, high: boolean) {
  const rand = seeded(563);
  const pt = (t: number, r: number, y: number): V3 => [600 + Math.cos(t) * r, y, -329 + Math.sin(t) * r];
  for (let i = 0; i < 64; i++) {
    const a = (TAU * i) / 64,
      b = (TAU * (i + 1)) / 64;
    const ring = (r: number, s: number, y: number, hue: number, mat: number) => {
      m.quad(pt(a, r, y), pt(b, r, y), pt(b, s, y), pt(a, s, y), hue, mat, UP, s - r, 7, r, i * 7);
    };
    const face = (r: number, y: number, h: number, hue: number, mat: number) => {
      m.quad(pt(a, r, y), pt(b, r, y), pt(b, r, y + h), pt(a, r, y + h), hue, mat);
    };
    m.triangle([600, 2.63, -329], pt(a, 47, 2.63), pt(b, 47, 2.63), c.lawn, M.garden, UP);
    ring(47, 49, 2.63, c.cream, M.tiles);
    ring(49, 89, 2.63, c.road, M.road);
    ring(89, 97, 2.63, c.walk, M.tiles);
    ring(24, 30, 2.65, c.walk, M.tiles);
    ring(66, 76, 13, c.white, M.tiles);
    ring(66, 76, 11, c.grey, M.stone);
    for (const r of [66, 76]) {
      face(r, 11, 2, c.white, M.metal);
      face(r, 12.6, 0.39, c.gold, M.light);
      face(r, 13, 1.1, c.paleGlass, M.metal);
      face(r, 14.1, 0.2, c.whiteBlue, M.sign);
    }
    if (i % 4 === 0) {
      const [x, , z] = pt(a, 71, 0);
      m.column(x, 2, z, 1.35, 9, c.silver, M.metal, 6, 2.5);
    }
    if (i % 2 === 0) {
      const [x, , z] = pt(a, 37, 0);
      tree(m, x, z, 6 + rand() * 5, rand);
      if (high) {
        const [x, , z] = pt(a, 94, 0);
        tree(m, x, z, 6 + rand() * 7, rand);
      }
    }
  }
  m.column(600, 2.65, -329, 9, 3, c.cream, M.metal, 20);
  for (let i = 0; i < 6; i++) {
    const a = (TAU * i) / 6;
    m.rod(pt(a, 2, 5), pt(a + 0.48, 12, 19), 2, c.gold, M.sign, 6, 0.5);
  }
}
