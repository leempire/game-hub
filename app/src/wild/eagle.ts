import { identity, lerp, seeded, type V3 } from '../cape/space';
import { Material as M, Sculpt, skeleton, tint } from '../ridge/sculpt';
import { clamp } from '../ridge/world';
import type { Habitat, Wolf } from './sim';

// 从羽轴向两侧铺不对称的羽片，末端变窄并向上翘。翼梢单独留缝。
export function feather(
  m: Sculpt,
  base: V3,
  tip: V3,
  width: number,
  color: number,
  bend = 0,
  shaft = false,
  bar = false,
) {
  const dx = tip[0] - base[0],
    dz = tip[2] - base[2];
  const n = width / (Math.hypot(dx, dz) || 1);
  const ox = dz * n,
    oz = -dx * n;
  let prev: V3[] | undefined;
  const stem: V3[] = [];
  const profile = shaft
    ? [
        [0, 0.21],
        [0.24, 0.95],
        [0.6, 1],
        [0.78, 0.84],
        [0.94, 0.54],
        [1, 0.08],
      ]
    : [
        [0, 0.31],
        [0.41, 1],
        [0.86, 0.9],
        [1, 0.18],
      ];
  for (let i = 0; i < profile.length; i++) {
    const [t, w] = profile[i],
      p = lerp(base, tip, t);
    const crest = Math.sin(Math.PI * t);
    p[1] += bend * crest;
    const row: V3[] = [
      [p[0] - ox * w * 1.09, p[1] - width * 0.18 * w, p[2] - oz * w * 1.09],
      p,
      [p[0] + ox * w * 0.91, p[1] - width * 0.115 * w, p[2] + oz * w * 0.91],
    ];
    if (prev) {
      const k = bar && i === 2 ? 1.43 : i === 1 ? 0.78 : i === profile.length - 1 ? 0.93 : 1;
      m.panel(prev[0], row[0], row[1], prev[1], tint(color, k * 1.049), M.Feather);
      m.panel(prev[1], row[1], row[2], prev[2], tint(color, k * 0.96), M.Feather);
    }
    if (m.detail && shaft && i < 4) stem.push([p[0], p[1] + 0.0009, p[2]]);
    prev = row;
  }
  if (stem.length) m.tube(stem, [0.0017, 0.00158, 0.0011, 0.00029], tint(color, 1.55), M.Feather, 4);
}

function wing(m: Sculpt, side: number, i: number) {
  const rand = seeded(1581);
  const p = (x: number, y: number, z: number): V3 => [side * x, y, z];
  // 肱骨、尺骨与腕部各用一个转轴，覆羽在关节处重叠。
  m.bone = 4 + i;
  m.tube(
    [p(-0.034, 0, 0), p(0.023, 0, 0.027), p(0.144, 0.022, 0.052), p(0.253, 0.019, 0.079)],
    [0.063, 0.133, 0.139, 0.114],
    0x483529,
    M.Fur,
    13,
    0.389,
  );
  for (let j = 0; j < 7; j++) {
    const f = j / 6;
    feather(
      m,
      p(0.23 * f, 0.015, 0.034 + 0.063 * f),
      p(0.322 * f - 0.044, -0.024 + 0.019 * f, 0.374 + 0.056 * f),
      0.046,
      tint(0x493a34, 0.81 + rand() * 0.29),
      0.014,
      true,
      true,
    );
  }
  for (let layer = 0; layer < 3; layer++) {
    for (let j = 0; j < 7; j++) {
      const f = (j + 0.38 * (layer % 2)) / 7;
      const q = layer * 0.037;
      feather(
        m,
        p(0.25 * f, 0.055 + q * 0.32, -0.046 + 0.08 * f - q),
        p(0.272 * f - 0.006, 0.027 + q * 0.48, 0.289 + 0.079 * f - 2.34 * q),
        0.037,
        tint([0x644c3b, 0x78563b, 0x674329][layer], 0.83 + rand() * 0.4),
        0.024,
      );
    }
  }
  m.bone = 6 + i;
  m.tube(
    [p(-0.065, 0, 0.001), p(0.096, 0, -0.048), p(0.246, 0.01, -0.107), p(0.341, 0.014, -0.136)],
    [0.092, 0.112, 0.097, 0.07],
    0x513929,
    M.Fur,
    12,
    0.342,
  );
  for (let j = 0; j < 10; j++) {
    const f = j / 9;
    feather(
      m,
      p(0.315 * f - 0.044, 0.021, -0.133 * f),
      p(0.413 * f - 0.043, -0.028 + 0.029 * f, 0.351 - 0.127 * f - 0.021 * f * f),
      0.041,
      tint(0x463835, 0.845 + 0.26 * rand()),
      0.013,
      true,
      true,
    );
  }
  for (let layer = 0; layer < 3; layer++) {
    const n = layer === 0 ? 8 : 10;
    for (let j = 0; j < n; j++) {
      const f = (j + 0.381 * (layer % 2)) / n;
      const q = layer * 0.035;
      feather(
        m,
        p(0.324 * f - 0.043, 0.032 + q * 0.3, -0.125 * f - 0.011 - q),
        p(0.44 * f - 0.032, 0.009 + q * 0.51, 0.25 - 0.155 * f - 2.26 * q),
        0.035,
        tint([0x614b41, 0x876b51, 0x5e432d][layer], 0.84 + 0.36 * rand()),
        0.017,
      );
    }
  }
  m.bone = 8 + i;
  const tips = [
    [0.472, 0.122, -0.124],
    [0.556, 0.132, -0.053],
    [0.579, 0.111, 0.024],
    [0.566, 0.074, 0.103],
    [0.534, 0.044, 0.174],
    [0.479, 0.025, 0.24],
    [0.415, 0.009, 0.294],
    [0.35, -0.005, 0.331],
    [0.273, -0.018, 0.354],
    [0.204, -0.021, 0.364],
    [0.134, -0.023, 0.364],
    [0.076, -0.025, 0.367],
  ];
  for (let j = tips.length - 1; j >= 0; j--) {
    const [x, y, z] = tips[j];
    feather(
      m,
      p(0.029 - 0.009 * j, 0.006 - 0.00054 * j, -0.059 + 0.0146 * j),
      p(x, y, z),
      j < 5 ? 0.0402 : 0.048,
      tint(j < 6 ? 0x352d2a : 0x493c35, 0.876 + rand() * 0.223),
      j < 6 ? -0.034 : 0.018,
      true,
      j >= 4,
    );
  }
  for (let layer = 0; layer < 2; layer++) {
    for (let j = 0; j < 10; j++) {
      const f = j / 9;
      feather(
        m,
        p(-0.064, 0.033, -0.028 + f * 0.062),
        p(
          (0.345 - 0.291 * f) * (1 - 0.34 * layer),
          0.023 + 0.01 * layer,
          (-0.126 + f * 0.391) * (1 - 0.36 * layer),
        ),
        0.036,
        tint(layer === 0 ? 0x544139 : 0x775a42, 0.84 + rand() * 0.32),
        0.018,
      );
    }
  }
}

function eagleHead(m: Sculpt) {
  m.bone = 1;
  m.tube(
    [
      [0, 0, 0.056],
      [0, 0.026, -0.018],
      [0, 0.035, -0.096],
      [0, 0.026, -0.149],
    ],
    [0.087, 0.079, 0.059, 0.046],
    (i) => [0x7d5332, 0x945f32, 0xb17a40][i],
    M.Fur,
    17,
    0.91,
  );
  const rand = seeded(642);
  for (let j = 0; j < 17; j++) {
    const q = (j - 8) / 8;
    const y = 0.099 - 0.049 * q * q;
    feather(
      m,
      [q * 0.047, y - 0.023, -0.088],
      [q * 0.086, y - 0.021 + rand() * 0.009, 0.081 + rand() * 0.047],
      0.011,
      tint(0xc28b49, 0.71 + rand() * 0.45),
      0.023,
    );
  }
  m.bone = 2;
  m.ellipsoid([0, 0.005, -0.019], [0.063, 0.063, 0.08], 0x895b2a, M.Fur, 19);
  m.ellipsoid([0, -0.017, -0.047], [0.056, 0.043, 0.058], 0x644630, M.Fur, 14);
  // 蜡膜、上喙弧线、下喙和眼上突出的眉骨。
  m.tube(
    [
      [0, -0.012, -0.071],
      [0, -0.009, -0.102],
      [0, -0.017, -0.135],
      [0, -0.033, -0.154],
      [0, -0.056, -0.158],
    ],
    [0.034, 0.029, 0.019, 0.011, 0.0017],
    (i) => [0xd19637, 0x686157, 0x3c3731, 0x201f1d][i],
    M.Leather,
    12,
    0.87,
  );
  m.tube(
    [
      [0, -0.033, -0.068],
      [0, -0.038, -0.091],
      [0, -0.034, -0.138],
    ],
    [0.031, 0.027, 0.008],
    0x423a2e,
    M.Leather,
    10,
    0.38,
  );
  for (const side of [-1, 1]) {
    m.ellipsoid([side * 0.048, 0.006, -0.059], [0.0125, 0.015, 0.019], 0x241b16, M.Matte, 11);
    m.ellipsoid([side * 0.056, 0.007, -0.066], [0.0075, 0.011, 0.012], 0xedaa36, M.Alloy, 14);
    m.ellipsoid([side * 0.061, 0.007, -0.07], [0.0048, 0.0081, 0.0073], 0x1c1815, M.Lens, 12);
    m.ellipsoid([side * 0.062, 0.011, -0.076], [0.0014, 0.002, 0.0019], 0xfff1dd, M.Glow, 8);
    m.tube(
      [
        [side * 0.059, 0.018, -0.025],
        [side * 0.055, 0.024, -0.064],
        [side * 0.034, 0.012, -0.096],
      ],
      [0.016, 0.012, 0.006],
      0xb88546,
      M.Fur,
      10,
      0.68,
    );
    m.ellipsoid([side * 0.024, 0.002, -0.104], [0.003, 0.004, 0.008], 0x533e25, M.Matte, 8);
  }
}

export function eagleModel(detail: boolean) {
  const m = new Sculpt(detail),
    rand = seeded(651);
  m.tube(
    [
      [0, 0, -0.277],
      [0, 0, -0.203],
      [0, 0, -0.105],
      [0, -0.012, 0.038],
      [0, -0.009, 0.15],
      [0, -0.006, 0.242],
    ],
    [0.027, 0.079, 0.111, 0.118, 0.087, 0.046],
    (i) => [0x89502e, 0x674126, 0x553821, 0x4e3524, 0x452d1c][i],
    M.Fur,
    19,
    0.91,
  );
  for (let j = 0; j < 5; j++)
    for (let i = -3; i <= 3; i++) {
      const x = (i + 0.3 * (j % 2)) * 0.026,
        z = 0.056 - 0.062 * j;
      const y = 0.103 - 5.1 * x * x - 0.89 * z * z;
      feather(
        m,
        [x * 0.84, y - 0.015, z],
        [x * 1.07, y - 0.021 - 0.009 * (j < 2 ? 1 : 0), z + 0.154 + rand() * 0.031],
        0.027,
        tint(j > 2 ? 0x785337 : 0x564034, 0.72 + rand() * 0.42),
        0.014,
      );
    }
  eagleHead(m);
  for (const [i, side] of [-1, 1].entries()) {
    wing(m, side, i);
    m.bone = 10 + i;
    m.tube(
      [
        [0, 0.038, -0.028],
        [0, 0, 0.02],
        [0, -0.039, 0.082],
        [0, -0.049, 0.127],
      ],
      [0.048, 0.049, 0.036, 0.019],
      0x7b5536,
      M.Fur,
      11,
    );
    m.rod([0, -0.039, 0.094], [0, -0.075, 0.139], 0.014, 0.011, 0xbc7f34, M.Leather);
    for (let k = -1; k <= 1; k++) {
      const x = k * 0.021;
      m.tube(
        [
          [0, -0.073, 0.136],
          [x * 0.74, -0.09, 0.129],
          [x, -0.097, 0.104],
          [x, -0.087, 0.086],
        ],
        [0.0068, 0.006, 0.00421, 0.00061],
        (q) => (q > 0 ? 0x272521 : 0xc39143),
        M.Leather,
        6,
      );
    }
  }
  m.bone = 3;
  for (let i = 0; i < 12; i++) {
    const q = (i - 5.5) / 5.5;
    feather(
      m,
      [q * 0.06, 0.026 - 0.015 * q * q, 0],
      [q * 0.164, -0.026 - 0.034 * q * q, 0.357 - 0.057 * q * q],
      0.029,
      tint(0x483930, 0.86 + 0.24 * rand()),
      0.013,
      true,
      true,
    );
  }
  return m;
}

export function eagleRig(w: Habitat, s: Wolf, clock: number, heading: number, gaze: number, scale = 1) {
  const a = s.air!;
  const { put, bones } = skeleton();
  const dive = s.leap > 0 ? clamp((s.tick - (s.ready - w.data.hunt.cooldown)) * 0.18, 0, 1) : 0;
  const wave = clock * (s.sail ? 18.36 : 12.42);
  const strength =
    s.sail && s.sail.until > s.tick ? 0.82 : s.sprint ? 0.92 : a.rise ? 0.58 : !a.flying ? 0.024 : 0;
  const beat = strength * Math.sin(wave) + Math.sin(clock * 2.4) * 0.023;
  const pitch = clamp(Math.atan2(a.vy, Math.max(8, s.speed)) * 0.76, -0.99, 0.68);
  const roll = -a.bank * 0.71;
  const root = put(
    0,
    identity,
    [s.x, s.y + 0.047 * strength * Math.sin(wave - 1.4), s.z],
    heading,
    pitch,
    roll,
    scale,
  );
  const neck = put(1, root, [0, 0.012, -0.186], gaze * 0.21, -pitch * 0.38, -roll * 0.33);
  put(
    2,
    neck,
    [0, 0.035, -0.086],
    gaze * 0.48,
    -pitch * 0.45 - 0.217 + 0.044 * Math.sin(clock * 2),
    -roll * 0.53,
  );
  put(
    3,
    root,
    [0, 0.001, 0.164],
    a.bank * 0.184,
    -0.127 + pitch * 0.42 + beat * 0.059,
    roll * 0.37,
    1 - 0.14 * dive,
  );
  for (const [i, side] of [-1, 1].entries()) {
    const upper = put(
      4 + i,
      root,
      [side * 0.074, 0.029, -0.094],
      side * (0.083 + 0.654 * dive),
      0.019,
      side * (0.124 + beat * 0.665),
    );
    const fore = put(
      6 + i,
      upper,
      [side * 0.228, 0.016, 0.071],
      side * (-0.037 - 0.47 * dive),
      -0.047,
      side * (-0.076 + strength * 0.28 * Math.sin(wave - 0.85)),
    );
    put(
      8 + i,
      fore,
      [side * 0.302, 0.013, -0.133],
      side * (0.032 + (s.sail ? 1.16 : 0.817) * dive),
      0.055,
      side * (0.113 + strength * 0.351 * Math.sin(wave - 1.79)),
    );
    put(10 + i, root, [side * 0.054, -0.052, 0.012], 0, dive * 0.86);
  }
  return bones;
}
