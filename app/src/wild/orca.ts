import type { Device } from '../cape/gl';
import { identity, multiply, pose, type V3 } from '../cape/space';
import { Material as M, Sculpt, skeleton } from '../ridge/sculpt';
import { clamp } from '../ridge/world';

const dark = 0x121e2b,
  blue = 0x162431;
// 连续蒙皮沿脊柱分配到 10 段，胸鳍单独绕肩关节转动。局部 -Z 为吻端。
export function orca(device: Device, high: boolean, juvenile = false) {
  const skin = new Sculpt(high);
  const outline = [
    [-2.98, -0.154, 0.014],
    [-2.96, -0.13, 0.139],
    [-2.9, -0.112, 0.266],
    [-2.81, -0.066, 0.35],
    [-2.68, -0.015, 0.438],
    [-2.53, 0.034, 0.519],
    [-2.31, 0.055, 0.596],
    [-2, 0.077, 0.663],
    [-1.63, 0.081, 0.754],
    [-1.12, 0.068, 0.823],
    [-0.57, 0.043, 0.854],
    [-0.16, 0.024, 0.853],
    [0.25, 0, 0.798],
    [0.58, -0.037, 0.731],
    [0.91, -0.088, 0.662],
    [1.21, -0.141, 0.554],
    [1.49, -0.195, 0.437],
    [1.77, -0.208, 0.355],
    [2.03, -0.184, 0.298],
    [2.29, -0.139, 0.246],
    [2.51, -0.104, 0.207],
    [2.74, -0.063, 0.179],
    [2.94, -0.04, 0.157],
    [3.08, -0.024, 0.124],
    [3.2, -0.011, 0.063],
    [3.25, 0, 0.002],
  ];
  const spine = outline.map(([z, y]): V3 => [0, y, z]);
  skin.tube(
    spine,
    outline.map((v) => v[2]),
    dark,
    M.Orca,
    36,
    1.029,
  );
  const h = juvenile ? 0.82 : 1;
  skin.shape(
    [
      [0.62, 0.171, 0.84, 0, 0.1],
      [0.82, 0.139, 0.668, 0, 0.074],
      [0.94, 0.097, 0.468, 0, 0.016],
      [1.18 * h + 0.08, 0.075, 0.303, 0, 0.016],
      [1.57 * h, 0.048, 0.197, 0, 0.088],
      [1.93 * h, 0.035, 0.12, 0, 0.174],
      [2.16 * h, 0.025, 0.072, 0, 0.25],
      [2.21 * h, 0.015, 0.01, 0, 0.288],
    ],
    dark,
    M.Wet,
    16,
  );
  for (const side of [1, -1]) {
    // 后翼凹进的水平双叶尾鳍。
    const leaf = [
      [0.01, 3.074, 0.278],
      [0.21, 3.078, 0.383],
      [0.39, 3.126, 0.33],
      [0.67, 3.2, 0.255],
      [0.91, 3.289, 0.179],
      [1.094, 3.42, 0.09],
      [1.21, 3.52, 0.024],
      [1.233, 3.54, 0.003],
    ];
    skin.tube(
      leaf.map(([x, z]): V3 => [side * x, -0.04 * x * x, z]),
      leaf.map((t) => t[2]),
      blue,
      M.Wet,
      18,
      0.285,
    );
    const fin = [
      [0.55, -0.28, -1.29, 0.24],
      [0.81, -0.346, -1.22, 0.36],
      [1.13, -0.459, -1.18, 0.447],
      [1.49, -0.602, -1.08, 0.423],
      [1.76, -0.69, -1, 0.35],
      [1.938, -0.722, -0.94, 0.216],
      [2.025, -0.727, -0.899, 0.069],
      [2.039, -0.721, -0.88, 0.005],
    ];
    skin.bone = side === 1 ? 12 : 13;
    skin.tube(
      fin.map(([x, y, z]): V3 => [side * x, y, z]),
      fin.map((t) => t[3]),
      blue,
      M.Wet,
      20,
      0.225,
    );
    skin.bone = 0;
    skin.ellipsoid([side * 0.586, -0.056, -2.319], [0.035, 0.043, 0.071], 0x090e10, M.Lens, 12);
    skin.ellipsoid([side * 0.612, -0.04, -2.34], [0.009, 0.012, 0.017], 0xc3e6ef, M.Lens, 6);
    if (high)
      skin.tube(
        [
          [side * 0.565, -0.175, -2.31],
          [side * 0.517, -0.19, -2.5],
          [side * 0.425, -0.221, -2.684],
          [side * 0.316, -0.232, -2.808],
          [side * 0.206, -0.234, -2.91],
          [side * 0.06, -0.233, -2.96],
        ],
        [0.006, 0.014, 0.014, 0.014, 0.013, 0.006],
        0x080a12,
        M.Matte,
        6,
      );
  }
  skin.ellipsoid([0, 0.818, -1.61], [0.079, 0.018, 0.055], 0x060c19, M.Wet, 12);
  const v = skin.vertices;
  for (let j = 0; j < v.length; j += 11) {
    if (v[j + 10] === 0 && v[j + 2] > 0.57) v[j + 10] = Math.min(10, Math.ceil((v[j + 2] - 0.57) / 0.255));
  }
  return device.buffer(v, [3, 3, 3, 2]);
}
type Body = { x: number; y: number; z: number; speed: number };
export function orcaRig(s: Body, t: number, heading: number, vy: number, beat: number, size: number) {
  const rig = skeleton(),
    glide = clamp(Math.hypot(s.speed, vy) * 0.082, 0, 1),
    amp = 0.147 + glide * 0.73;
  const tilt = clamp(Math.atan2(vy, Math.max(s.speed, 5)), -1.1, 1.14);
  const root = rig.put(
    0,
    identity,
    [s.x, s.y + 0.18 + 0.087 * Math.sin(t * 2.37), s.z],
    heading,
    tilt + 0.064 * amp * Math.sin(beat),
    0.059 * glide * Math.sin(beat * 0.48),
    size,
  );
  for (let i = 1; i <= 10; i++) {
    const a = i * 0.1,
      z = 0.57 + i * 0.255;
    const joint = multiply(
      root,
      pose(
        [0, a * a * 0.625 * amp * Math.sin(beat - 1.5 * a), z],
        0.038 * Math.sin(beat * 0.5) * a,
        0.18 * amp * a * Math.cos(beat - a * 1.5),
      ),
    );
    rig.put(i, joint, [0, 0, -z]);
  }
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? 1 : -1,
      x = 0.61 * side;
    const joint = multiply(
      root,
      pose(
        [x, -0.28, -1.28],
        side * glide * 0.11,
        0.17 * glide,
        side * (0.135 * Math.sin(beat * 0.5) - tilt * 0.22),
      ),
    );
    rig.put(12 + i, joint, [-x, 0.28, 1.28]);
  }
  return rig.bones;
}

export function froth() {
  const m = new Sculpt(false);
  for (let i = 0; i < 22; i++) {
    m.bone = i;
    m.ellipsoid([0, 0, 0], [0.076, 0.127, 0.076], i % 2 ? 0xa7ebf5 : 0x61d2f3, M.Glow, 7);
    m.ellipsoid([-0.19, -0.25, 0.08], [0.051, 0.058, 0.052], 0xd8ffff, M.Glow, 6);
    m.ellipsoid([0.14, 0.31, -0.11], [0.036, 0.045, 0.036], 0xefffff, M.Glow, 6);
  }
  return m;
}

export function reef(known: boolean) {
  const m = new Sculpt();
  for (let i = 0; i < 9; i++) {
    const a = i * 2.39,
      r = i === 8 ? 0 : 1.1;
    const x = r * Math.cos(a),
      z = r * Math.sin(a),
      height = i === 8 ? 2.25 : 1 + 0.43 * Math.sin(i * 3);
    m.at(
      [x, 0, z],
      a,
      () =>
        m.shape(
          [
            [-0.86, 0.65, 0.62],
            [height * 0.4, 0.47, 0.37],
            [height, 0.35, 0.27],
            [height + 0.21, 0.06, 0.14],
          ],
          0x566e7d,
          M.Boulder,
          7,
        ),
      0.15,
      -0.07,
    );
  }
  for (let i = 0; i < 3; i++)
    m.ellipsoid(
      [0, 2 + i * 0.47, 0],
      [0.24 - i * 0.06, 0.21 - i * 0.05, 0.24 - i * 0.06],
      known ? 0x527179 : 0x40ebff,
      known ? M.Shell : M.Glow,
      10,
    );
  return m;
}

export function floe(seed: number) {
  const m = new Sculpt(true);
  for (let i = 0; i < 8; i++) {
    const a = i * 2.38 + seed,
      t = i === 0 ? 3 : 0.91 + 0.71 * Math.sin(a);
    m.at(
      [i ? Math.cos(a) * 3 : 0, 0, i ? Math.sin(a) * 3 : 0],
      a,
      () =>
        m.shape(
          [
            [-1.3, t * 0.57, t * 0.56],
            [-0.2, t, t * 0.83],
            [0.36 * t, t * 0.69, t * 0.55],
            [t * 0.59, t * 0.31, t * 0.12],
          ],
          (j) => (j < 1 ? 0x72b8cc : 0xe2f3f8),
          M.Shell,
          9,
          1,
          0.08,
        ),
      i * 0.021,
      -0.19,
    );
  }
  return m;
}
