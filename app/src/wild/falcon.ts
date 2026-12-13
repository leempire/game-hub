import { identity, seeded, type V3 } from '../cape/space';
import { Material as M, Sculpt, skeleton, tint } from '../ridge/sculpt';
import { feather } from './eagle';
import type { Beast } from './sim';

const back = 0x43566d,
  dark = 0x1a2333,
  ivory = 0xeee3c8,
  foot = 0xf2b836;
const pair = [-1, 1];

export function peregrine(detail: boolean) {
  const m = new Sculpt(detail),
    rand = seeded(662);
  m.tube(
    [
      [0, 0.012, -0.28],
      [0, 0, -0.194],
      [0, -0.016, -0.103],
      [0, -0.007, 0.05],
      [0, 0.001, 0.139],
      [0, 0.007, 0.245],
    ],
    [0.046, 0.088, 0.108, 0.098, 0.074, 0.033],
    back,
    M.Fur,
    17,
    0.95,
  );
  m.ellipsoid([0, -0.047, -0.039], [0.098, 0.079, 0.184], ivory, M.Fur, 16);
  for (let j = 0; j < 9; j++) {
    const z = -0.165 + j * 0.034;
    const y = Math.sqrt(Math.max(0, 1 - ((z + 0.039) / 0.184) ** 2));
    const points: V3[] = [];
    for (let i = -4; i <= 4; i++)
      points.push([
        Math.sin(i * 0.36) * 0.098 * y,
        -0.047 - Math.cos(i * 0.36) * 0.079 * y,
        z + 0.005 * Math.cos(i * 0.94),
      ]);
    m.tube(
      points,
      points.map(() => 0.004),
      dark,
      M.Fur,
      4,
    );
  }
  for (let i = -3; i <= 3; i++)
    for (let r = 0; r < 5; r++) {
      const x = (i + 0.25 * (r % 2)) * 0.022,
        z = -0.218 + 0.061 * r;
      const y = 0.098 - 4.61 * x * x - 0.54 * z * z;
      feather(
        m,
        [x * 0.91, y - 0.014, z],
        [x, y - 0.015 - (0.013 * r) / 4, z + 0.136],
        0.024,
        tint(back, 0.9 + rand() * 0.38),
        0.012,
      );
    }
  m.bone = 1;
  m.ellipsoid([0, 0, -0.043], [0.076, 0.082, 0.109], ivory, M.Fur, 15);
  m.bone = 2;
  m.ellipsoid([0, 0.001, -0.027], [0.078, 0.081, 0.093], dark, M.Fur, 17);
  m.ellipsoid([0, -0.032, -0.02], [0.08, 0.053, 0.081], ivory, M.Fur, 16);
  for (const side of pair) {
    m.tube(
      [
        [0.067 * side, 0.011, -0.064],
        [0.078 * side, -0.029, -0.048],
        [0.063 * side, -0.082, -0.047],
      ],
      [0.023, 0.022, 0.008],
      dark,
      M.Fur,
      9,
    );
    m.ellipsoid([0.06 * side, 0.006, -0.076], [0.021, 0.023, 0.024], foot, M.Matte, 11);
    m.ellipsoid([0.067 * side, 0.006, -0.079], [0.016, 0.018, 0.019], 0x101117, M.Window, 12);
    m.ellipsoid([0.074 * side, 0.012, -0.094], [0.004, 0.004, 0.003], 0xfff6d9, M.Glow, 5);
  }
  m.tube(
    [
      [0, -0.015, -0.083],
      [0, -0.02, -0.122],
      [0, -0.032, -0.151],
      [0, -0.062, -0.145],
    ],
    [0.031, 0.028, 0.012, 0.002],
    (i) => (i === 0 ? foot : dark),
    M.Shell,
    11,
  );
  m.bone = 3;
  for (let i = -4; i <= 4; i++)
    feather(
      m,
      [i * 0.009, 0.02, 0],
      [i * 0.025, 0.007, 0.363 - 0.003 * i * i],
      0.026,
      tint(back, 0.77 + rand() * 0.33),
      0.014,
      true,
      true,
    );
  for (const [k, side] of pair.entries()) {
    m.bone = 4 + k;
    m.tube(
      [
        [0, 0, 0],
        [0.093 * side, 0.026, 0.041],
        [0.239 * side, 0.016, 0.071],
      ],
      [0.069, 0.072, 0.056],
      back,
      M.Fur,
      10,
      0.64,
    );
    for (let j = 0; j < 8; j++)
      feather(
        m,
        [side * 0.029 * j, 0.016, 0.008 * j],
        [side * (0.06 + j * 0.042), -0.013, 0.342 - 0.003 * j],
        0.046,
        tint(back, 0.83 + rand() * 0.41),
        0.02,
        false,
        true,
      );
    m.bone = 6 + k;
    m.tube(
      [
        [0, 0, 0],
        [0.156 * side, 0.006, -0.085],
        [0.305 * side, 0.009, -0.133],
      ],
      [0.055, 0.056, 0.038],
      back,
      M.Fur,
      10,
      0.61,
    );
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      feather(
        m,
        [t * side * 0.296, 0.001, -t * 0.134],
        [side * (0.104 + 0.396 * t), -0.009, 0.276 - 0.106 * t],
        0.059,
        tint(back, 0.84 + rand() * 0.38),
        0.019,
        true,
        true,
      );
      feather(
        m,
        [t * side * 0.3, 0.023, -t * 0.153],
        [side * (0.09 + 0.349 * t), 0.012, 0.108 - 0.086 * t],
        0.044,
        tint(0x67809a, 0.73 + rand() * 0.31),
        0.022,
      );
    }
    m.bone = 8 + k;
    // 主翼羽逐根合向狭尖的翼尖，收翼时绕腕骨向后折。
    for (let i = 0; i < 10; i++) {
      const t = i / 9;
      feather(
        m,
        [side * 0.103 * t, 0.01, 0.007],
        [side * (0.17 + 0.37 * t), 0.012 + 0.034 * t, 0.333 - 0.267 * t],
        0.057 - 0.019 * t,
        tint(i > 5 ? dark : back, 0.82 + rand() * 0.4),
        0.021,
        true,
        true,
      );
    }
    for (let i = 0; i < 8; i++)
      feather(
        m,
        [side * 0.027 * i, 0.024, 0.001],
        [side * (0.107 + i * 0.04), 0.024, 0.16 - i * 0.014],
        0.037,
        tint(back, 0.75 + rand() * 0.52),
        0.021,
      );
    m.bone = 10 + k;
    m.ellipsoid([0, 0, 0.061], [0.035, 0.046, 0.073], 0xd6cba9, M.Fur, 9);
    m.rod([0, -0.017, 0.063], [0, -0.047, 0.158], 0.012, 0.009, foot, M.Leather);
    for (let i = -1; i <= 1; i++)
      m.tube(
        [
          [0, -0.047, 0.158],
          [0.013 * i, -0.056, 0.185],
          [0.017 * i, -0.076, 0.172],
        ],
        [0.009, 0.007, 0.001],
        (j) => (j ? dark : foot),
        M.Leather,
        6,
      );
  }
  return m;
}

export function seabird(kind: number, detail: boolean) {
  const m = new Sculpt(detail),
    blue = kind === 0,
    swallow = kind === 1;
  const body = blue ? 0x8494ad : swallow ? 0x263145 : 0xf7f9f4;
  const wings = blue ? 0x627187 : swallow ? 0x20283a : 0xafc0d0;
  m.ellipsoid([0, 0, 0.01], [0.074, 0.078, 0.206], body, M.Fur, 12);
  m.ellipsoid([0, 0.046, -0.147], [0.065, 0.068, 0.078], blue ? 0x406661 : body, M.Fur, 10);
  m.rod([0, 0.044, -0.164], [0, 0.027, -0.286], 0.03, 0.004, kind === 2 ? foot : dark, M.Shell, 6);
  for (const side of pair) {
    if (detail) m.ellipsoid([side * 0.059, 0.058, -0.171], [0.01, 0.01, 0.01], dark, M.Window, 6);
    feather(
      m,
      [0, 0.015, 0.114],
      [side * (swallow ? 0.131 : 0.049), -0.02, swallow ? 0.42 : 0.33],
      swallow ? 0.045 : 0.072,
      wings,
    );
  }
  for (const [i, side] of pair.entries()) {
    m.bone = 1 + i;
    const tip = swallow ? 0.125 : 0.036;
    m.triangle([0, 0, -0.049], [side * 0.347, 0.018, -0.108], [0, 0.004, 0.192], wings, M.Fur);
    m.triangle([0, 0.004, 0.192], [side * 0.347, 0.018, -0.108], [side * 0.378, 0, 0.113], wings, M.Fur);
    m.triangle(
      [side * 0.347, 0.018, -0.108],
      [side * 0.65, 0.012, tip],
      [side * 0.35, 0, 0.13],
      swallow ? dark : wings,
      M.Fur,
    );
    if (detail)
      for (let j = 0; j < 7; j++)
        feather(
          m,
          [side * 0.24, 0.015, -0.03],
          [side * (0.324 + j * 0.058), -0.004, 0.19 - j * 0.02],
          0.056,
          j > 4 ? dark : wings,
          0.01,
        );
  }
  return m;
}

export function wingbeat(a: Beast, k: number, i: number, clock: number) {
  const { put, bones } = skeleton();
  const wave = clock * [23, 32, 13][k] + i;
  const beat = Math.sin(wave) * (k === 2 ? 0.21 : 0.55);
  const root = put(
    0,
    identity,
    [a.x, a.y!, a.z],
    a.yaw,
    Math.cos(wave * 0.19) * 0.09,
    (i % 2 ? 1 : -1) * 0.216,
    [0.87, 0.77, 1.31][k],
  );
  put(1, root, [-0.042, 0.02, -0.034], 0, 0, -beat);
  put(2, root, [0.042, 0.02, -0.034], 0, 0, beat);
  return bones;
}
