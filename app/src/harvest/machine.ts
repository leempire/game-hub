import { multiply, pose, type Mat, type V3 } from '../cape/space';
import { Material as M, Sculpt, skeleton, tint } from '../ridge/sculpt';
import type { Farmland } from './farm';
import type { Truck } from './types';

const rim = 0xf3e6bb,
  steel = 0x475461,
  glass = 0x2e6276,
  dark = 0x1b2226,
  tire = 0x23272b,
  orange = 0xff900f;
const wheels: [V3, number][] = [
  [[-1.02, 0.8, -1.03], 0.8],
  [[1.02, 0.8, -1.03], 0.8],
  [[-0.9, 0.54, 1.47], 0.54],
  [[0.9, 0.54, 1.47], 0.54],
];
function wheel(m: Sculpt, r: number, side: number, paint: number) {
  const a = side * r;
  const profile = [
    [-0.356, 0.01],
    [-0.35, 0.78],
    [-0.28, 0.955],
    [0.26, 0.955],
    [0.35, 0.8],
    [0.355, 0.51],
    [0.37, 0.47],
    [0.375, 0.32],
    [0.41, 0.28],
    [0.418, 0.01],
  ];
  m.tube(
    profile.map(([x]): V3 => [x * a, 0, 0]),
    profile.map(([, y]) => y * r),
    (i) => (i < 5 ? tire : i === 6 ? rim : i === 7 ? steel : paint),
    M.Matte,
    m.detail ? 22 : 14,
  );
  if (!m.detail) return;
  for (let i = 0; i < 18; i++) {
    const theta = (i * Math.PI) / 9;
    m.at(
      [0, 0, 0],
      0,
      () => {
        for (const j of [-1, 1])
          m.at([j * r * 0.13, r * 0.962, 0], -0.47 * j, () => {
            m.box([0, 0, 0], [r * 0.39, r * 0.075, r * 0.113], 0x303237);
          });
        if (i % 3 === 0) m.box([a * 0.422, r * 0.19, 0], [0.034, 0.046, 0.046], rim, M.Alloy);
      },
      theta,
    );
  }
}

export function machine(paint: number, detail: boolean) {
  const m = new Sculpt(detail);
  const lighter = tint(paint, 1.18),
    deep = tint(paint, 0.64);
  m.box([0, 0.78, 0.16], [1.52, 0.46, 4.2], dark, M.Alloy);
  m.box([0, 1.12, 0.73], [1.83, 0.74, 3.25], deep, M.Shell);
  m.box([0, 1.64, 1.02], [2.08, 1.04, 2.69], paint, M.Shell);
  m.box([0, 2.12, 1.03], [2.07, 0.11, 2.64], rim, M.Shell);
  // 倾斜的储粮箱，敞口里能看到收获的麦粒。
  m.at([0, 2.18, 0.58], 0, () => {
    m.shape(
      [
        [0, 0.87, 0.78],
        [0.55, 1.15, 1.04],
        [0.69, 1.15, 1.04],
        [0.69, 1.04, 0.95],
        [0.49, 0.93, 0.81],
      ],
      (i) => (i === 0 ? deep : i === 1 ? paint : dark),
      M.Shell,
      12,
      0.27,
    );
    m.ellipsoid([0, 0.52, 0], [1.06, 0.214, 0.94], 0xe7b851, M.Canvas, 12, 0.69);
  });
  // 后罩、百叶散热窗、工作灯与安全标记。
  m.box([0, 1.69, 2.37], [1.59, 0.66, 0.09], dark);
  if (detail) {
    for (let i = 0; i < 7; i++) m.box([0, 1.41 + i * 0.088, 2.424], [1.55, 0.039, 0.033], steel, M.Alloy);
    m.box([0, 1.72, 2.446], [0.52, 0.26, 0.025], rim, M.Alloy);
    m.triangle([-0.14, 1.62, 2.467], [0.14, 1.62, 2.467], [0, 1.824, 2.467], paint);
  }
  for (const d of [-1, 1]) {
    m.box([d * 0.926, 1.8, 2.389], [0.16, 0.34, 0.08], 0xc52812, M.Glow);
    m.box([d * 0.926, 1.937, 2.393], [0.17, 0.108, 0.092], 0xffdd6d, M.Glow);
    m.box([d * 1.041, 1.747, 1.1], [0.028, 0.13, 2.27], rim, M.Shell);
    m.box([d * 0.78, 1.63, -1], [0.64, 0.126, 1.62], deep, M.Shell);
    m.box([d * 0.94, 1.177, 1.48], [0.59, 0.09, 1.186], paint, M.Shell);
    if (detail) {
      m.box([d * 0.91, 1.015, 2.014], [0.25, 0.245, 0.15], dark, M.Alloy);
      m.box([d * 1.051, 1.43, 1.38], [0.032, 0.37, 1.2], steel, M.Alloy);
      for (let i = 0; i < 7; i++) m.box([d * 1.077, 1.43, 0.89 + i * 0.154], [0.03, 0.35, 0.053], dark);
    }
  }
  // 驾驶室、车窗立柱、防晒顶、后视镜。
  m.box([0, 1.56, -1.285], [1.81, 0.33, 1.46], paint, M.Shell);
  m.box([0, 2.325, -1.26], [1.63, 1.25, 1.27], glass, M.Window);
  for (const x of [-0.83, 0.83])
    for (const z of [-1.91, -0.616]) m.box([x, 2.36, z], [0.083, 1.384, 0.092], dark);
  m.box([0, 2.99, -1.33], [1.975, 0.15, 1.67], rim, M.Shell);
  m.box([0, 3.112, -1.255], [1.734, 0.13, 1.37], lighter, M.Shell);
  m.rod([0.748, 3.14, -0.95], [0.748, 3.38, -0.95], 0.104, 0.08, orange, M.Glow);
  for (const d of [-1, 1]) {
    m.box([d * 0.69, 2.915, -2.177], [0.293, 0.116, 0.057], 0xffefc2, M.Glow);
    if (detail) {
      m.rod([d * 0.83, 2.77, -1.84], [d * 1.182, 2.78, -1.72], 0.029, 0.028, dark);
      m.box([d * 1.16, 2.62, -1.725], [0.16, 0.332, 0.115], steel, M.Alloy);
    }
  }
  // 卸粮管留在车侧，梯子沿箱体落在后桥外侧。
  m.tube(
    [
      [0.962, 1.22, -0.15],
      [1.14, 2.55, -0.12],
      [1.143, 2.67, 0.022],
      [1.14, 2.744, 2.5],
      [1.15, 2.43, 2.72],
    ],
    [0.168, 0.17, 0.185, 0.154, 0.181],
    (i) => (i === 3 ? dark : paint),
    M.Shell,
    10,
  );
  if (detail) {
    for (const z of [-0.24, 0.22]) m.rod([-1.235, 0.35, z], [-1.139, 2.24, z], 0.026, 0.026, rim, M.Alloy);
    for (let i = 0; i < 7; i++)
      m.box([-1.23 + 0.013 * i, 0.4 + 0.245 * i, 0], [0.073, 0.046, 0.49], steel, M.Alloy);
  }
  for (let i = 0; i < wheels.length; i++) {
    m.bone = i + 1;
    wheel(m, wheels[i][1], Math.sign(wheels[i][0][0]), paint);
  }
  // 收割台独立横向伸缩，外侧护板和滚筒围绕自己的轴转动。
  m.bone = 5;
  m.box([0, -0.335, 0.172], [1, 0.165, 1.12], dark, M.Alloy);
  m.box([0, 0.027, 0.569], [1, 0.686, 0.119], deep, M.Shell);
  m.box([0, 0.363, 0.587], [1.008, 0.07, 0.142], lighter, M.Shell);
  m.box([0, -0.31, -0.411], [1, 0.096, 0.18], rim, M.Alloy);
  m.bone = 6;
  m.rod([-0.51, 0, 0], [0.51, 0, 0], 0.074, 0.074, steel, M.Alloy, 8);
  for (let j = 0; j < 6; j++)
    m.at(
      [0, 0, 0],
      0,
      () => {
        m.box([0, 0.31, 0], [1, 0.052, 0.054], 0x222e34, M.Alloy);
        for (const x of [-0.472, 0, 0.472]) m.box([x, 0.16, 0], [0.008, 0.34, 0.051], steel, M.Alloy);
      },
      (j * Math.PI) / 3,
    );
  for (const d of [-1, 1]) {
    m.bone = d < 0 ? 7 : 8;
    m.box([0, -0.111, 0.04], [0.145, 0.53, 1.14], paint, M.Shell);
    m.box([0, 0.028, -0.16], [0.166, 0.369, 0.63], lighter, M.Shell);
    m.box([0, 0.196, -0.154], [0.17, 0.115, 0.62], rim, M.Shell);
  }
  return m;
}

export function truckPose(v: Farmland, p: Truck, clock: number) {
  const { x, z, yaw, meters, speed } = p,
    s = Math.sin(yaw),
    c = Math.cos(yaw);
  const ground = (a: number, b: number) => v.ground(x + c * a - s * b, z + s * a + c * b);
  const pitch = Math.atan((ground(0, -1.32) - ground(0, 1.32)) / 2.64);
  const roll = Math.atan((ground(1, 0) - ground(-1, 0)) * 0.5);
  const y = (ground(0, 0) + ground(0, -1.32) + ground(0, 1.32)) / 3;
  const rig = skeleton();
  const root = pose([x, y + Math.min(speed * 0.0018, 0.024) * Math.sin(clock * 17), z], yaw, pitch, roll);
  rig.bones.set(root);
  wheels.forEach(([point, r], i) => rig.put(i + 1, root, point, 0, -meters / r));
  const width = p.driver.width;
  const mount = multiply(root, pose([0, 0.546, -2.47]));
  const stretch = (bone: number, matrix: Mat) => {
    for (let i = 0; i < 3; i++) matrix[i] *= width;
    rig.bones.set(matrix, bone * 16);
  };
  for (const d of [-1, 1]) rig.put(d < 0 ? 7 : 8, mount, [d * width * 0.5, 0, 0]);
  stretch(6, multiply(mount, pose([0, 0.063, -0.032], 0, -0.8 * meters - clock * 0.58)));
  stretch(5, mount);
  return rig.bones;
}
