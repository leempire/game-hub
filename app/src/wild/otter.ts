import { identity, seeded, type V3 } from '../cape/space';
import { Material as M, Sculpt, skeleton, tint } from '../ridge/sculpt';
import { clamp } from '../ridge/world';
import type { Wolf } from './sim';

const brown = 0x613f2b,
  back = 0x42291f,
  bib = 0xc19672,
  sand = 0xebc69d,
  paw = 0x35231f;

/** 长背与后腰错开起伏，尾巴由基部向后传递波形。模型朝本地 -Z。 */
export function otter(high: boolean) {
  const m = new Sculpt(high);
  const n = high ? 22 : Math.floor(22 * 0.67);
  const fur = (i: number, j: number) => {
    const up = Math.sin(((j + 0.5) * Math.PI * 2) / n);
    return up < -0.66
      ? tint(bib, 0.77)
      : up > 0.44
        ? back
        : tint(brown, 0.99 + 0.025 * Math.cos(i * 2.7 + j));
  };
  m.tube(
    [
      [0, 0.026, -0.412],
      [0, 0.032, -0.334],
      [0, 0.025, -0.255],
      [0, 0.012, -0.155],
      [0, 0, 0],
      [0, 0, 0.105],
      [0, 0.006, 0.19],
      [0, 0, 0.236],
    ],
    [0.062, 0.104, 0.133, 0.151, 0.155, 0.142, 0.112, 0.061],
    fur,
    M.Fur,
    22,
    0.86,
  );
  m.bone = 1;
  m.tube(
    [
      [0, 0, -0.131],
      [0, 0.004, -0.039],
      [0, 0.007, 0.066],
      [0, 0.001, 0.166],
      [0, -0.006, 0.231],
      [0, -0.011, 0.28],
    ],
    [0.118, 0.143, 0.146, 0.134, 0.094, 0.06],
    fur,
    M.Fur,
    22,
    0.82,
  );
  // 颈部、脸、耳、鼻子。眼睛略向前，嘴角旁长触须分三层外展。
  m.bone = 2;
  m.tube(
    [
      [0, 0.015, -0.187],
      [0, 0.004, -0.092],
      [0, -0.025, 0],
      [0, -0.03, 0.1],
    ],
    [0.086, 0.105, 0.115, 0.089],
    (_, j) => (Math.sin(((j + 0.5) * Math.PI * 2) / n) < -0.26 ? bib : brown),
    M.Fur,
    22,
    0.97,
  );
  m.bone = 3;
  m.tube(
    [
      [0, 0.002, -0.176],
      [0, 0.009, -0.147],
      [0, 0.014, -0.095],
      [0, 0.02, -0.042],
      [0, 0.017, 0.029],
      [0, 0.007, 0.1],
      [0, -0.008, 0.139],
    ],
    [0.04, 0.073, 0.115, 0.132, 0.125, 0.095, 0.051],
    (i, j) => {
      const up = Math.sin(((j + 0.5) * Math.PI * 2) / n);
      return up < -0.32 ? bib : up > 0.68 ? back : i <= 1 ? 0x855637 : brown;
    },
    M.Fur,
    22,
    0.85,
  );
  m.ellipsoid([0, -0.044, -0.127], [0.077, 0.034, 0.083], bib, M.Fur, 15);
  m.ellipsoid([0, -0.034, -0.153], [0.071, 0.014, 0.066], 0x251616, M.Matte, 12);
  m.ellipsoid([0, 0.035, -0.205], [0.044, 0.025, 0.023], 0x21191b, M.Leather, 16, 0.76);
  for (const s of [-1, 1]) {
    m.ellipsoid([s * 0.105, 0.086, 0.019], [0.032, 0.038, 0.021], brown, M.Fur, 13);
    m.ellipsoid([s * 0.106, 0.088, 0.004], [0.019, 0.026, 0.011], 0x351f1b, M.Leather, 12);
    m.ellipsoid([s * 0.042, -0.002, -0.16], [0.055, 0.049, 0.058], sand, M.Fur, 17);
    m.ellipsoid([s * 0.081, 0.047, -0.116], [0.023, 0.022, 0.017], 0x33261f, M.Leather, 14);
    m.ellipsoid([s * 0.084, 0.05, -0.121], [0.016, 0.017, 0.016], 0x0b0a0b, M.Lens, 13);
    m.ellipsoid([s * 0.086, 0.058, -0.134], [0.004, 0.004, 0.003], 0xf5f9ff, M.Glow, 7);
    m.ellipsoid([s * 0.021, 0.039, -0.226], [0.009, 0.006, 0.003], 0x09070a, M.Matte, 8);
    for (let i = 0; i < (high ? 14 : 8); i++) {
      const h = (i % 5) * 0.0052 - 0.018,
        sign = i % 2 ? 1 : -1,
        reach = 0.153 + 0.009 * i;
      const p: V3 = [s * (0.066 + 0.004 * (i % 4)), h, -0.186 - (i % 4) * 0.004];
      if (high) m.ellipsoid(p, [0.0028, 0.0028, 0.0028], paw, M.Matte, 6);
      m.tube(
        [
          p,
          [s * 0.125, h + 0.011 * sign, -0.202],
          [s * reach, h + 0.019 * sign + 0.005 * i, -0.141 - 0.011 * (i % 5)],
        ],
        [0.00132, 0.00083, 0.00025],
        0xf6e9cd,
        M.Matte,
        4,
      );
    }
  }
  // 两处关节和带蹼的脚。后脚更长，用于向后拨水。
  for (let i = 0; i < 4; i++) {
    const side = i % 2 ? 1 : -1;
    const rear = i >= 2,
      reach = rear ? 0.19 : 0.14;
    m.bone = 4 + i;
    m.tube(
      [
        [0, 0.024, 0],
        [0.022 * side, -0.021, 0.027],
        [side * 0.048, -0.058, 0.072],
        [side * 0.049, -0.073, reach],
      ],
      [rear ? 0.076 : 0.055, rear ? 0.081 : 0.061, 0.05, 0.033],
      brown,
      M.Fur,
      12,
      0.9,
    );
    m.bone = 8 + i;
    m.ellipsoid([0, 0, 0.054], [0.053, 0.025, rear ? 0.101 : 0.076], paw, M.Fur, 13);
    for (let j = -2; j <= 2; j++) {
      const toe = (rear ? 0.171 : 0.119) - Math.abs(j) * 0.013;
      m.rod([j * 0.014, 0, 0.06], [j * 0.024, -0.006, toe], 0.017, 0.01, paw, M.Fur, 7);
      if (high)
        m.rod(
          [j * 0.024, -0.006, toe],
          [j * 0.025, -0.008, toe + 0.013],
          0.007,
          0.001,
          0x998879,
          M.Leather,
          5,
        );
      if (j !== -2)
        m.triangle(
          [0, -0.002, 0.03],
          [(j - 1) * 0.024, -0.004, toe - 0.017],
          [j * 0.024, -0.005, toe - 0.007],
          0x58372b,
          M.Fin,
        );
    }
  }
  const radii = [0.083, 0.073, 0.06, 0.047, 0.034, 0.024, 0.012, 0.001];
  for (let i = 0; i < 7; i++) {
    m.bone = 12 + i;
    m.tube(
      [
        [0, 0, -0.025],
        [0, 0, 0.016],
        [0, 0, 0.09],
      ],
      [radii[i], radii[i], radii[i + 1]],
      tint(back, 1.12 - i * 0.028),
      M.Fur,
      14,
      0.8,
    );
  }
  if (high) {
    m.bone = 0;
    const r = seeded(192);
    for (let j = 0; j < 120; j++) {
      const a = (r() - 0.5) * 2.24,
        z = r() * 0.285 - 0.21;
      const p: V3 = [Math.sin(a) * 0.148, Math.cos(a) * 0.126 - z * 0.071, z];
      m.rod(
        p,
        [p[0] * 1.04, p[1] * 1.02, z + 0.045],
        0.003,
        0.0002,
        tint(brown, 0.52 + 0.71 * r()),
        M.Fur,
        4,
      );
    }
  }
  return m;
}

export function otterRig(s: Wolf, clock: number, heading: number, look: number, scale = 1) {
  const water = s.water!,
    near = s.y > -0.44,
    glide = clamp(Math.hypot(s.speed, water.vy) * 0.14, 0, 1);
  const rig = skeleton();
  const beat = s.meters * 2.83 + clock * 2.78;
  const bob = 0.009 * Math.sin(beat * 1.21);
  const wave = glide * 0.135 * Math.sin(beat);
  const incline = clamp(Math.atan2(water.vy, Math.max(s.speed, 2.72)), -0.93, 0.95);
  const root = rig.put(
    0,
    identity,
    [s.x, s.y + 0.067 + bob, s.z],
    heading,
    incline + wave * 0.41,
    Math.sin(beat * 0.5) * glide * 0.083,
    scale,
  );
  const hips = rig.put(1, root, [0, 0.0, 0.142], 0, wave);
  const neck = rig.put(2, root, [0, 0.055, -0.293], look * 0.28, (near ? 0.36 : 0.086) - wave * 0.76);
  rig.put(
    3,
    neck,
    [0, 0.027, -0.138],
    look * 0.66,
    (near ? -0.28 : -0.052) - incline * 0.38,
    Math.cos(clock * 1.43) * 0.048,
  );
  for (let i = 0; i < 4; i++) {
    const side = i % 2 ? 1 : -1,
      rear = i >= 2;
    const angle = beat * (rear ? 1 : 1.24) + i * Math.PI + 0.6;
    const move = glide * 0.8 + 0.2;
    const stroke = 0.5 + 0.5 * Math.cos(angle);
    const limb = rig.put(
      4 + i,
      rear ? hips : root,
      [side * (rear ? 0.092 : 0.104), -0.043, rear ? 0.107 : -0.194],
      -side * (0.06 + 0.62 * move * stroke),
      0.26 * move * Math.sin(angle + 1.3),
      side * 0.084,
    );
    rig.put(
      8 + i,
      limb,
      [side * 0.049, -0.073, rear ? 0.19 : 0.14],
      side * (0.36 - 0.56 * stroke),
      0.48 * move * Math.sin(angle),
      side * (0.37 + 0.22 * Math.cos(angle)),
    );
  }
  let parent = hips;
  for (let i = 0; i < 7; i++) {
    const phase = beat - i * 0.53;
    parent = rig.put(
      12 + i,
      parent,
      [0, i ? 0 : -0.008, i ? 0.078 : 0.219],
      0.055 * Math.sin(phase * 0.71),
      (0.035 + 0.124 * glide) * Math.sin(phase) - (near ? 0.025 : 0),
    );
  }
  return rig.bones;
}
