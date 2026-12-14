import { wingCity as c } from '../theme';
import { add, cross, lerp, norm, scale, seeded, sub, type V3 } from '../cape/space';
import { M, Mesh, TAU, UP } from './mesh';

// 用发光的折边和半透明纸面区别于玩家的实体纸机。
export function ghostWing() {
  const m = new Mesh();
  const nose: V3 = [0, 0.1, -2.28];
  const spine: V3 = [0, -0.34, 1.22];
  for (const side of [-1, 1]) {
    const tip: V3 = [side * 1.95, 0.27, 1.42];
    const root: V3 = [side * 0.2, 0.045, 1];
    m.triangle(nose, tip, root, c.cyan, M.light, UP);
    m.triangle(nose, root, spine, c.ocean, M.light);
    m.rod(nose, tip, 0.055, c.mint, M.light, 4);
    m.rod(root, tip, 0.086, c.whiteBlue, M.light, 4);
    m.rod(tip, [side * 1.84, 0.62, 1.55], 0.052, c.mint, M.light, 4);
  }
  return m;
}

// 一张纸向内折出双层中脊、三角翼与竖起的翼梢，机头沿 -z。
export function glider(skin: number) {
  const m = new Mesh();
  const shade = c.underside[skin],
    tint = c.trim[skin],
    paper = c.wing[skin],
    seam = c.seam[skin];
  const nose: V3 = [0, 0.115, -2.28];
  for (const s of [-1, 1]) {
    const root: V3 = [s * 0.19, 0.045, 1.03];
    const spine: V3 = [s * 0.041, -0.37, 1.37];
    const tip: V3 = [s * 1.93, 0.24, 1.42];
    const fold: V3 = [s * 1.79, 0.207, 1.39];
    const tab: V3 = [s * 1.87, 0.414, 1.48];
    const valley: V3 = [s * 0.012, 0.082, 0.76];
    m.triangle(nose, valley, spine, seam, M.wing, [s * 0.9, 0.1, 0.32]);
    m.triangle(nose, root, spine, shade, M.wing, [-s * 0.88, 0.27, 0.12]);
    const n = norm([-s * 0.106, 1, 0.035]);
    m.triangle(nose, fold, root, paper, M.wing, n);
    const fore = lerp(nose, fold, 0.56);
    m.triangle(nose, fold, tip, shade, M.wing, UP);
    m.triangle(fore, tip, tab, tint, M.wing, norm([-s * 0.58, 0.76, 0.31]));
    m.triangle(fore, tab, fold, seam, M.wing, norm([-s * 0.78, 0.36, 0.32]));
    const uv = (a: number, b: number, lift = 0.006): V3 =>
      add(lerp(nose, lerp(root, fold, a), b), scale(n, lift));
    m.quad(uv(0.02, 0.91), uv(0.96, 0.8), uv(0.96, 0.874), uv(0.02, 0.973), tint, M.wing, n);
    m.quad(uv(0.08, 0.858), uv(0.96, 0.746), uv(0.96, 0.763), uv(0.08, 0.875), seam, M.wing, n);
    m.quad(uv(0.9, 0.185), uv(0.995, 0.171), uv(0.995, 0.97), uv(0.941, 0.925), tint, M.wing, n);
    m.triangle(nose, uv(0.078, 1), uv(0, 1), shade, M.wing, n);
    m.triangle(
      uv(0.095, 0.115),
      uv(0.21, 0.992),
      uv(0.098, 0.995),
      paper,
      M.wing,
      norm([-s * 0.27, 0.864, -0.16]),
    );
    m.rod(nose, root, 0.012, tint, M.wing, 3, 0.013);
    m.rod(root, fold, 0.012, shade, M.wing, 3, 0.019);
    m.rod(spine, root, 0.018, seam, M.wing, 3, 0.012);
    // 一侧叠一枚纸燕，另一侧保留纸面的留白。
    if (s === 1) {
      m.triangle(uv(0.24, 0.683), uv(0.421, 0.411), uv(0.418, 0.57), tint, M.wing, n);
      m.triangle(uv(0.421, 0.411), uv(0.675, 0.654), uv(0.428, 0.587), seam, M.wing, n);
      m.triangle(uv(0.43, 0.6), uv(0.488, 0.669), uv(0.65, 0.653), tint, M.wing, n);
    } else {
      for (const j of [0.63, 0.68, 0.73]) {
        m.quad(uv(j, 0.68), uv(j + 0.019, 0.67), uv(j + 0.019, 0.745), uv(j, 0.747), seam, M.wing, n);
      }
    }
  }
  return m;
}

export function ferry(variant: number) {
  const m = new Mesh();
  const w = 7.1,
    fore = -17.9,
    aft = 16.8;
  const hull: [number, number][] = [
    [w, aft],
    [-w, aft],
    [-w, -11],
    [-w * 0.76, -16],
    [0, fore - 4],
    [w * 0.76, -16],
    [w, -11],
  ];
  m.loft(
    [
      { y: 0, loop: hull.map(([x, z]) => [x * 0.87, z * 0.92]) },
      { y: 3.3, loop: hull },
    ],
    variant ? c.red : c.ink,
    M.metal,
  );
  m.box(0, 3.2, 0, 14.4, 0.5, 33, c.white);
  if (variant) {
    m.box(0, 3.6, 8, 12.1, 4, 13, c.cream, M.house);
    m.box(0, 7.6, 9, 10.6, 3, 10, c.blue, M.glass);
    m.box(0, 10.6, 9, 11.8, 0.5, 12, c.cream);
    m.box(0, 3.55, -7, 11, 2.5, 15, c.grey, M.metal);
    for (let i = 0; i < 3; i++) m.box((i - 1) * 3.64, 6, -7, 3.38, 3, 13, [c.red, c.orange, c.blue][i]);
  } else {
    for (let i = 0; i < 2; i++) {
      const y = 3.7 + i * 3.9;
      m.box(0, y, 1, 12 - i * 0.86, 3.5, 28, c.glazing, M.rail);
      m.box(0, y + 3.5, 1, 14 - i * 0.8, 0.4, 29, c.cream, M.light);
      for (let j = 0; j < 7; j++)
        for (const s of [-1, 1]) m.box(s * (6.1 - i * 0.42), y, -11 + j * 4, 0.4, 3.5, 0.4, c.cream);
    }
    m.box(0, 11.4, -6, 9, 3.1, 8, c.blue, M.glass);
    m.box(0, 14.4, -6, 10, 0.54, 9, c.white);
    for (const x of [-2.5, 2.5]) {
      m.column(x, 11.3, 7, 1.54, 5, c.red, M.metal, 7);
      m.column(x, 15.8, 7, 1.54, 0.86, c.ink, M.metal, 7);
    }
  }
  m.column(0, 3, -12, 0.22, 16, c.white, M.metal, 5);
  m.box(0, 17, -11, 0.2, 1.47, 2.6, c.scarlet, M.sign);
  return m;
}

// 环的中心在局部原点，面朝 -z，中心净半径为 1。透明光晕单独绘制。
export function ring(
  m: Mesh,
  r: number,
  width: number,
  hue: number,
  segments = 80,
  mode: number = M.light,
) {
  function point(i: number, rad: number): V3 {
    return [rad * Math.cos((TAU * i) / segments), rad * Math.sin((TAU * i) / segments), 0];
  }
  for (let i = 0; i < segments; i++) {
    m.quad(
      point(i, r),
      point(i, r + width),
      point(i + 1, r + width),
      point(i + 1, r),
      hue,
      mode,
      [0, 0, -1],
      1,
      1,
    );
  }
}

// 观景点只需要接近。四方邮戳与计时航线的圆环区分开。
export function waymark() {
  const m = new Mesh();
  ring(m, 0.73, 0.046, c.mint, 4);
  ring(m, 0.776, 0.023, c.ocean, 4);
  ring(m, 0.22, 0.048, c.cream, 26);
  for (let i = 0; i < 4; i++) {
    const a = (TAU * i) / 4;
    const p = (x: number, y: number): V3 => [
      x * Math.cos(a) - y * Math.sin(a),
      y * Math.cos(a) + x * Math.sin(a),
      0,
    ];
    m.triangle(p(0.6, 0), p(0.88, 0.092), p(0.88, -0.092), c.yellow, M.light);
    m.quad(p(0.97, 0.036), p(1.14, 0.036), p(1.14, -0.036), p(0.97, -0.036), c.mint, M.sign);
  }
  return m;
}

export function target(main: boolean) {
  const m = new Mesh();
  const color = main ? c.yellow : c.whiteBlue;
  ring(m, 1, 0.045, color);
  ring(m, 1.044, 0.019, main ? c.orange : c.cyan, 80, M.sign);
  if (main) {
    for (let i = 0; i < 48; i++) {
      const a = (TAU * i) / 48;
      const point = (r: number, da: number): V3 => [r * Math.cos(a + da), r * Math.sin(a + da), -0.015];
      if (i % 12 === 0)
        m.triangle(point(0.86, 0), point(1.17, -0.099), point(1.17, 0.099), c.white, M.light);
      else if (i % 2 === 0) {
        m.quad(
          point(1.095, 0),
          point(1.16, 0),
          point(1.16, 0.017),
          point(1.095, 0.017),
          c.cream,
          M.light,
        );
      }
    }
  }
  return m;
}

export function swirl() {
  const m = new Mesh();
  for (let i = 0; i < 4; i++) {
    const p = (j: number, dr: number): V3 => {
      const a = (j * TAU) / 36 + (i * TAU) / 4,
        r = 0.88 + dr + 0.054 * Math.cos(a * 3);
      return [Math.cos(a) * r, 0.13 + 0.63 * (j / 40) + 0.045 * i, Math.sin(a) * r];
    };
    for (let j = 0; j < 40; j++) {
      const s = 0.02 * Math.sin((j * Math.PI) / 40);
      m.quad(p(j, 0), p(j, s), p(j + 1, s), p(j + 1, 0), c.mint, M.light);
    }
    for (let j = 0; j < 4; j++) {
      const a = TAU * (i * 0.25 + j * 0.043),
        x = Math.sin(a) * 0.73,
        z = Math.cos(a) * 0.73,
        h = 0.2 + 0.2 * j;
      m.triangle([x - 0.041, h, z], [x + 0.041, h, z], [x, h + 0.052, z], c.white, M.light);
    }
  }
  return m;
}

export function track(m: Mesh, samples: V3[], color: number, width: number, eye: V3) {
  for (let j = 1; j < samples.length; j++) {
    const a = samples[j - 1],
      b = samples[j];
    const normal = norm(cross(sub(b, a), sub(a, eye)));
    const s = scale(normal, (width * (j - 1)) / samples.length),
      t = scale(normal, (width * j) / samples.length);
    m.quad(sub(a, s), add(a, s), add(b, t), sub(b, t), color, M.light);
  }
}

// 同车道共用速度，保留最小车距。初始纵坐标与车道放进纹理坐标，镜头每帧只提交一次。
export function riversideTraffic() {
  const m = new Mesh();
  const paint = [c.cream, c.red, c.cyan, c.silver, c.white, c.grey, c.ink, c.gold, c.paleGlass];
  const rand = seeded(215);
  for (const shore of [-1, 1]) {
    for (const lane of [33, 39, 46, 52]) {
      for (let i = 0; i < 31; i++) {
        const station = -1800 + ((i + 0.1 + rand() * 0.7) * 3600) / 31;
        const bus = i % 9 === 0 && lane !== 39 && lane !== 46;
        const start = m.size;
        const length = bus ? 10.2 : 4.32;
        m.box(0, 2.64, 0, 2.16, 0.78, length, paint[Math.floor(rand() * paint.length)], M.traffic);
        m.box(
          0,
          3.42,
          0.17,
          1.98,
          bus ? 2.12 : 0.73,
          bus ? 9.52 : 2.68,
          bus ? c.blue : c.shadow,
          M.traffic,
        );
        if (bus) m.box(0, 5.51, 0.17, 1.99, 0.22, 9.53, c.cream, M.traffic);
        const lamp = m.size;
        m.box(0, 3.08, -length * 0.51, 1.62, 0.28, 0.18, c.white, M.headlights);
        m.box(0, 3.08, length * 0.51, 1.62, 0.28, 0.18, c.scarlet, M.headlights);
        for (let k = start; k < m.size; k++) {
          m.data[k * 12 + 9] = shore * lane;
          m.data[k * 12 + 10] = station;
          m.data[k * 12 + 11] = k < lamp ? M.traffic : M.headlights;
        }
      }
    }
  }
  // 三小群江鸥在轮渡上方的弧线中滑行。
  for (const flock of [-3, 0, 4]) {
    for (let i = 0; i < 9; i++) {
      const first = m.size;
      const phase = flock + Math.abs(i - 4) * 0.021;
      const offset = flock + (i - 4) * 0.046;
      for (const s of [-1, 1]) {
        const h: V3 = [s * 0.84, 0.26, 0.29];
        m.triangle([0, 0, -0.46], h, [0, 0.03, 0.49], c.white, M.swift, UP);
        m.triangle([0, 0, 0.36], h, [s * 1.65, 0.09, -0.16], i % 3 ? c.white : c.silver, M.swift, UP);
      }
      for (let k = first; k < m.size; k++) {
        m.data[k * 12 + 9] = offset;
        m.data[k * 12 + 10] = phase;
      }
    }
  }
  return m;
}

// 穿环后从两侧散开的信纸碎片。把飞散方向烘进局部坐标，复用网格，不在每帧分配粒子。
export function paperBurst() {
  const m = new Mesh(),
    rng = seeded(4956);
  for (let i = 0; i < 38; i++) {
    const a = TAU * ((i + rng()) / 38),
      r = 1.4 + rng() * 3.25;
    const x = r * Math.cos(a),
      y = r * 0.65 * Math.sin(a),
      z = rng() * 5.1 - 3.2;
    const d = 0.085 + rng() * 0.21,
      l = d * (0.46 + 0.34 * rng());
    const u = Math.cos(a),
      v = Math.sin(a);
    const hue = [c.gold, c.whiteBlue, c.yellow, c.cream][i % 4];
    m.triangle(
      [x + u * d, y + v * d, z],
      [x - v * l, y + u * l, z - l],
      [x - u * d, y - v * d, z - 0.13],
      hue,
      M.star,
    );
    m.triangle(
      [x + u * d, y + v * d, z],
      [x + v * l, y - u * l, z],
      [x - u * d, y - v * d, z - 0.13],
      c.cream,
      M.star,
    );
  }
  return m;
}
