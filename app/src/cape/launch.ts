// 「白鹭号」双机巡航艇，单位为米。以不同水线的横剖面放样船壳。
import { Mesh, Surface as M, shade } from './mesh';
import type { V3 } from './space';

const pearl = 0xf6f4e9,
  gray = 0xd3d9d4,
  blue = 0x123a55,
  orange = 0xf25c1b,
  steel = 0xc6ced0,
  black = 0x17242e;
const leather = 0xc28e5f;
const stations = [
  // 首尾，半宽，舷缘高度，龙骨高度
  [-4.86, 0.025, 1.53, 0.25],
  [-4.54, 0.57, 1.45, -0.19],
  [-3.82, 1.09, 1.33, -0.55],
  [-2.68, 1.43, 1.19, -0.78],
  [-1.65, 1.59, 1.1, -0.84],
  [-0.2, 1.64, 1.03, -0.82],
  [1.52, 1.59, 0.98, -0.74],
  [3.11, 1.51, 0.92, -0.64],
  [3.79, 1.38, 0.89, -0.55],
];

function hull(mesh: Mesh) {
  const tones = [blue, 0x123148, blue, orange, pearl, gray, black, pearl, pearl, gray];
  const rail: V3[] = [];
  for (const side of [-1, 1]) {
    rail.length = 0;
    let last: V3[] | undefined;
    for (const [z, half, top, base] of stations) {
      const x = half * side;
      const p: V3[] = [
        [0, base, z],
        [x * 0.62, base * 0.66, z],
        [x * 0.88, 0.055, z],
        [x * 0.955, top * 0.42, z],
        [x * 0.962, top * 0.475, z],
        [x * 0.993, top - 0.145, z],
        [x, top - 0.12, z],
        [x * 1.012, top - 0.065, z],
        [x, top, z],
        [x * 0.865, top + 0.016, z],
        [x * 0.82, 0.39, z],
      ];
      if (last) {
        const prev: V3[] = last;
        for (let j = 0; j < tones.length; j++) mesh.quad(prev[j], prev[j + 1], p[j + 1], p[j], tones[j]);
        mesh.quad(p[10], prev[10], [0, 0.39, prev[10][2]], [0, 0.39, z], 0xc6986a, M.Timber);
        if (z <= -1.65) mesh.quad(prev[9], p[9], [0, top, z], [0, prev[9][1], prev[9][2]], pearl);
      }
      if (z < 2) {
        const height = z < -0.2 ? 0.43 : 0.28;
        const a: V3 = [x * 0.94, top, z],
          b: V3 = [x * 0.965, top + height, z];
        mesh.tube(a, b, 0.018, steel, M.Metal, 6);
        rail.push(b);
      }
      last = p;
    }
    mesh.rail(rail, 0.026, steel, M.Metal);
    if (last) {
      for (let i = 0; i < 9; i++)
        mesh.quad(last[i], last[i + 1], [0, last[i + 1][1], 3.79], [0, last[i][1], 3.79], tones[i]);
    }
    for (const z of [-1.52, 1, 2.76]) {
      const x = side * (z > 2 ? 1.4 : 1.49),
        y = z > 2 ? 0.96 : 1.08;
      mesh.box([x, y + 0.012, z], 0.092, 0.035, 0.24, steel, M.Metal);
      mesh.tube([x, y + 0.057, z - 0.14], [x, y + 0.057, z + 0.14], 0.029, steel, M.Metal);
    }
    mesh.box([side * 0.52, 1.216, -2.71], 0.8, 0.15, 1.17, leather, M.Fabric);
    mesh.box([side * 0.52, 1.298, -2.71], 0.81, 0.018, 1.15, 0xe1af7e, M.Fabric);
    mesh.box([side * 0.96, 1.034, -2.18], 0.16, 0.073, 0.23, side > 0 ? 0x40ed9a : 0xff4b29, M.Glow);
  }
  mesh.box([0, 1.37, -4.1], 0.24, 0.064, 0.5, steel, M.Metal);
  mesh.pillar([0, 1.39, -4.1], 0.053, 0.095, black, M.Rubber);
  mesh.box([0, 0.36, 3.71], 2.74, 0.12, 0.76, gray);
  mesh.box([0, 0.43, 3.71], 2.68, 0.05, 0.73, 0xc49158, M.Timber);
  for (const side of [-1, 1]) {
    mesh.box([side * 1.11, 0.53, 3.84], 0.47, 0.09, 0.89, pearl);
    mesh.box([side * 1.11, 0.58, 3.83], 0.4, 0.025, 0.83, leather, M.Timber);
  }
}

function motor(m: Mesh, x: number) {
  m.box([x, 0.32, 3.91], 0.48, 0.56, 0.45, black, M.Rubber);
  m.pillar([x, -0.43, 4.26], 0.91, 0.22, black, M.Metal);
  m.box([x, 0.29, 4.27], 0.66, 0.11, 0.91, 0x334149, M.Metal);
  const outline = [
    [-0.32, -0.37],
    [-0.23, -0.51],
    [0.23, -0.51],
    [0.32, -0.37],
    [0.338, 0.19],
    [0.241, 0.443],
    [-0.241, 0.443],
    [-0.338, 0.19],
  ];
  let base: V3[] = [];
  for (const [y, w, z, tone] of [
    [0.38, 0.68, 0, black],
    [0.57, 0.98, 0.03, black],
    [0.64, 1, 0.05, steel],
    [0.76, 1, 0.06, blue],
    [1.12, 0.99, 0.105, black],
    [1.22, 0.9, 0.075, 0x23323b],
    [1.26, 0.61, 0.04, 0x30404c],
  ]) {
    const next: V3[] = outline.map(([dx, dz]) => [x + dx * w, y, 4.2 + dz * w + z]);
    if (base.length)
      next.forEach((p, i) => {
        const j = (i + 1) % next.length;
        m.quad(base[i], base[j], next[j], p, tone, M.Metal);
      });
    base = next;
  }
  base.forEach((p, i) => m.tri(p, base[(i + 1) % base.length], [x, 1.27, 4.24], black, M.Metal));
  for (let j = 0; j < 4; j++)
    m.box([x, 1.035 - 0.029 * j, 4.759 - j * 0.003], 0.31, 0.016, 0.03, 0x53626e, M.Grate);
  m.box([x, 0.83, 4.742], 0.22, 0.062, 0.03, pearl);
  m.box([x - 0.06, 0.83, 4.765], 0.08, 0.055, 0.005, orange);
  for (const sign of [-1, 1]) {
    m.box([x + sign * 0.335, 0.857, 4.22], 0.009, 0.038, 0.49, orange);
  }
}

function seat(m: Mesh, x: number, z: number, w: number, h: number) {
  m.box([x, 0.61, z], w * 0.89, 0.4, 0.6, gray);
  m.box([x, 0.83, z], w, 0.14, 0.66, 0xad7650, M.Fabric);
  m.box([x, 0.933, z - 0.015], w, 0.09, 0.67, leather, M.Fabric);
  m.box([x, 1.04 + h / 2, z + 0.32], w, 0.24 + h, 0.15, pearl);
  m.box([x, 1.1 + h / 2, z + 0.232], w - 0.045, 0.19 + h, 0.14, 0xcc966b, M.Fabric);
  m.box([x, 1.2 + h, z + 0.32], w, 0.14, 0.23, leather, M.Fabric);
  const count = Math.ceil(w / 0.26);
  for (let i = 1; i < count; i++)
    m.box([x - w * 0.5 + (w * i) / count, 1.072 + h / 2, z + 0.154], 0.011, 0.16 + h, 0.012, 0x926443);
  m.box([x, 1.05 + h * 0.5, z + 0.405], w * 0.88, 0.08, 0.019, gray);
  m.box([x, 1.05 + h * 0.5, z + 0.418], w * 0.68, 0.05, 0.027, black, M.Grate);
}

function consoleDeck(m: Mesh) {
  m.box([0, 0.841, -0.42], 1.55, 0.899, 1.23, pearl);
  m.box([0, 1.251, -0.346], 1.61, 0.112, 1.26, 0x293b42, M.Rubber);
  m.box([0, 1.48, -0.552], 1.66, 0.376, 0.75, 0x192d39, M.Rubber);
  m.box([0, 1.69, -0.58], 1.64, 0.12, 0.71, 0x26323b, M.Fabric);
  m.box([0, 1.67, -0.15], 1.65, 0.058, 0.094, gray);
  m.at(
    [0, 1.509, -0.063],
    0,
    () => {
      m.box([0, 0, 0], 1.575, 0.354, 0.12, black, M.Rubber);
      m.box([-0.399, 0, 0.061], 0.54, 0.3, 0.032, 0x465156, M.Metal);
      m.box([-0.399, 0, 0.081], 0.498, 0.264, 0.02, 0x142e43, M.Gauge);
      for (let i = 0; i < 4; i++)
        m.box([-0.685, -0.1 + 0.067 * i, 0.067], 0.04, 0.038, 0.019, i === 3 ? orange : gray);
      for (const x of [0.13, 0.47]) {
        m.tube([x, 0, 0.048], [x, 0, 0.109], 0.14, steel, M.Metal, 32);
        m.tube([x, 0, 0.107], [x, 0, 0.115], 0.126, black, M.Dial, 32);
        for (let j = 0; j < 23; j++) {
          const t = (j / 22 - 0.5) * Math.PI * 1.52;
          const at = (r: number): V3 => [x + Math.sin(t) * r, Math.cos(t) * r, 0.118];
          m.tube(at(j % 4 ? 0.092 : 0.078), at(0.108), 0.0037, j > 18 ? orange : pearl, M.Glow, 4);
        }

        m.tube([x, 0, 0.114], [x, 0, 0.129], 0.016, gray, M.Metal);
      }
    },
    -0.52,
  );
  m.tube([0.29, 1.21, 0.16], [0.29, 1.33, 0.42], 0.079, black, M.Rubber);
  for (const x of [-0.564, -0.494, -0.424, -0.354, -0.284, -0.214, -0.144]) {
    m.box([x, 1.307, 0.327], 0.046, 0.09, 0.05, black);
    m.box([x, 1.329, 0.354], 0.029, 0.015, 0.01, x < -0.51 ? orange : 0x56ccbd, M.Glow);
  }
  m.box([0.69, 1.25, 0.365], 0.24, 0.12, 0.244, steel, M.Metal);
  for (const x of [0.64, 0.734]) {
    m.tube([x, 1.282, 0.36], [x, 1.464, 0.273], 0.023, steel, M.Metal);
    m.tube([x - 0.037, 1.47, 0.27], [x + 0.037, 1.47, 0.27], 0.048, black, M.Rubber);
  }
  m.tube([-0.25, 1.728, -0.53], [-0.25, 1.816, -0.53], 0.081, black, M.Rubber, 16, 0.052);
  for (const sign of [-1, 1]) {
    const x = 0.82 * sign;
    m.rail(
      [
        [x, 1.05, -1.22],
        [x, 1.67, -1.22],
        [x, 2.68, -0.79],
        [x, 2.73, 1.38],
        [x, 0.44, 1.55],
      ],
      0.041,
      steel,
    );
    m.rail(
      [
        [x, 0.43, 0.95],
        [x, 1.76, 0.95],
        [x, 2.72, 1.3],
      ],
      0.034,
      steel,
    );
    m.rail(
      [
        [sign * 0.75, 1.63, -0.94],
        [sign * 0.755, 2.28, -0.76],
        [sign * 0.755, 2.32, -0.71],
      ],
      0.022,
      gray,
    );
    m.box([x, 1.48, -0.77], 0.015, 0.52, 0.69, 0x203a4c, M.Glass);
  }
  m.box([0, 2.692, 0.254], 2.075, 0.086, 2.51, pearl);
  m.box([0, 2.729, 0.254], 2.19, 0.053, 2.597, blue);
  m.box([0, 2.772, 0.254], 2.143, 0.034, 2.56, pearl);
  m.box([0, 2.8, 0.671], 1.66, 0.048, 1.17, 0x183b52, M.Glass);
  for (let j = -3; j <= 3; j++) m.box([j * 0.233, 2.826, 0.671], 0.012, 0.008, 1.17, steel);
  for (const z of [0.1, 0.68, 1.245]) m.box([0, 2.827, z], 1.66, 0.008, 0.012, steel);
  m.pillar([0, 2.78, -0.448], 0.197, 0.059, steel, M.Metal);
  m.pillar([0, 2.93, -0.448], 0.163, 0.273, pearl, M.Paint, 24, 0.256);
  m.pillar([0, 3.006, -0.448], 0.024, 0.276, gray, M.Metal, 24);
  m.pillar([0.733, 2.78, 0.44], 0.82, 0.014, steel, M.Metal, 5);
  m.pillar([0.733, 3.52, 0.44], 0.065, 0.031, pearl, M.Glow);
  m.box([0, 2.745, 1.566], 0.75, 0.055, 0.036, orange);
  for (const x of [-0.77, 0.77]) m.box([x, 2.744, 1.566], 0.237, 0.051, 0.036, x > 0 ? 0x66e2b9 : 0xff4832, M.Glow);
}

export function launch() {
  const m = new Mesh();
  hull(m);
  consoleDeck(m);
  for (const side of [-1, 1]) {
    m.smooth(() => motor(m, side * 0.404), 0.45);
    seat(m, side * 0.36, 0.9, 0.652, 0.31);
    m.box([side * 1.346, 0.88, 2.14], 0.09, 0.13, 0.658, shade(steel, 0.72), M.Metal);
  }
  seat(m, 0, 2.92, 2.032, 0.075);
  m.box([0, 0.46, 1.942], 1.59, 0.028, 0.772, steel, M.Metal);
  m.box([0, 0.482, 1.942], 1.54, 0.018, 0.722, leather, M.Timber);
  return m;
}

export function helmWheel() {
  const m = new Mesh();
  const rim: V3[] = [];
  for (let i = 0; i <= 36; i++) {
    const t = (i * Math.PI) / 18;
    const point: V3 = [0.191 * Math.sin(t), 0.191 * Math.cos(t), 0];
    rim.push(point);
    if (i % 12 === 6) m.tube([0, 0, -0.031], point, 0.024, steel, M.Metal, 6, 0.015);
  }
  m.rail(rim, 0.021, black, M.Rubber, 8);
  m.rail(rim.slice(0, 2), 0.022, orange);
  m.tube([0, 0, -0.056], [0, 0, 0.005], 0.059, steel, M.Metal, 20);
  m.tube([0, 0, 0.006], [0, 0, 0.018], 0.049, blue, M.Metal, 20);
  m.tri([-0.026, -0.02, 0.019], [0.021, 0, 0.019], [0.015, 0.027, 0.019], pearl);
  return m;
}
