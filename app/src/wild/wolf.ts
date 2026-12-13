import { identity, seeded, type V3 } from '../cape/space';
import { Sculpt, Material as M, skeleton, tint } from '../ridge/sculpt';
import { angle, clamp } from '../ridge/world';
import type { Habitat, Wolf } from './sim';

const charcoal = 0x484440,
  soot = 0x2c2b2a,
  tawny = 0xa88c6c,
  silver = 0x988e80;
const ash = 0x746b60,
  grey = 0x65615d,
  ivory = 0xeee1c8,
  fog = 0xc9bba4,
  dark = 0x201e1c;
const sides = [-1, 1];

// 肩峰、腰腹、后胯分段，深背浅腹。少量独立毛簇打碎轮廓，随局部骨架一起运动。
function coat(m: Sculpt) {
  const random = seeded(391);
  const profile = [
    [-0.489, 0.645, 0.033, 0.061],
    [-0.444, 0.641, 0.129, 0.204],
    [-0.357, 0.638, 0.156, 0.252],
    [-0.226, 0.625, 0.165, 0.243],
    [-0.107, 0.628, 0.153, 0.225],
    [0.042, 0.649, 0.137, 0.188],
    [0.174, 0.665, 0.127, 0.168],
    [0.286, 0.681, 0.145, 0.17],
    [0.39, 0.68, 0.139, 0.157],
    [0.457, 0.681, 0.101, 0.122],
    [0.496, 0.688, 0.027, 0.054],
  ];
  const bands = [
    silver,
    ash,
    grey,
    charcoal,
    soot,
    soot,
    charcoal,
    grey,
    ash,
    silver,
    tawny,
    fog,
    ivory,
    ivory,
    ivory,
    ivory,
    ivory,
    ivory,
    fog,
    tawny,
  ];
  m.tube(
    profile.map(([z, y]) => [0, y, z]),
    profile.map((a) => a[2]),
    (i, j) => tint(bands[j], 0.95 + random() * 0.11 + (i < 2 ? 0.07 : 0)),
    M.Fur,
    20,
    1.397,
  );
  m.ellipsoid([0, 0.524, -0.37], [0.128, 0.166, 0.145], fog, M.Fur, 16);
  m.tube(
    [
      [0, 0.807, -0.448],
      [0, 0.842, -0.281],
      [0, 0.822, -0.08],
      [0, 0.81, 0.12],
      [0, 0.83, 0.274],
      [0, 0.779, 0.44],
    ],
    [0.045, 0.082, 0.063, 0.055, 0.063, 0.02],
    (i, j) => (j % 3 === 0 ? charcoal : soot),
    M.Fur,
    12,
    0.66,
  );
  if (!m.detail) return;
  for (let i = 1; i < profile.length - 1; i++) {
    const [z, y, w, h] = profile[i];
    for (let n = 0; n < 42; n++) {
      const a = random() * 6.28;
      const sy = Math.sin(a),
        sx = -Math.cos(a);
      const root: V3 = [sx * w * 0.99, y + sy * h * 0.89, z + random() * 0.045];
      const tip: V3 = [
        sx * (w + 0.009 + random() * 0.013),
        root[1] - 0.025 + sy * 0.028,
        z + 0.054 + random() * 0.052,
      ];
      const color = sy > 0.76 ? charcoal : sy > 0.12 ? grey : sy > -0.35 ? tawny : fog;
      const b: V3 = [root[0] + sy * 0.019, root[1] + Math.cos(a) * 0.021, root[2]];
      m.triangle(b, root, tip, tint(color, 0.73 + random() * 0.55), M.Fur);
    }
  }
}

function face(m: Sculpt) {
  m.bone = 1;
  m.tube(
    [
      [0, -0.075, 0.114],
      [0, -0.012, 0.053],
      [0, 0.089, -0.044],
      [0, 0.187, -0.144],
      [0, 0.248, -0.201],
      [0, 0.28, -0.222],
    ],
    [0.12, 0.195, 0.192, 0.151, 0.123, 0.098],
    (i, j) => (j >= 9 && j <= 15 ? fog : j >= 3 && j < 7 ? charcoal : ash),
    M.Fur,
    18,
    1.12,
  );
  // 后颈鬃毛向外分束，近景能辨认颈部转动。
  const r = seeded(817);
  for (const side of sides) {
    m.tube(
      [
        [side * 0.035, 0.21, -0.164],
        [side * 0.089, 0.114, -0.088],
        [side * 0.105, 0.02, -0.002],
        [side * 0.11, -0.109, 0.032],
      ],
      [0.051, 0.094, 0.083, 0.002],
      (i) => (i === 2 ? fog : silver),
      M.Fur,
      11,
      1.11,
    );
    for (let j = 0; j < (m.detail ? 67 : 14); j++) {
      const a = r() * 2.55 - 0.93;
      const t = r();
      const x = side * Math.cos(a) * (0.138 + t * 0.044),
        y = 0.21 - 0.16 * t + Math.sin(a) * 0.128,
        z = -0.177 + t * 0.145 + Math.sin(a) * 0.115;
      m.triangle(
        [x, y, z],
        [x + side * 0.013, y + 0.023, z + 0.021],
        [x * 1.16, y - 0.075 - r() * 0.061, z + 0.076 + r() * 0.095],
        tint(a > 0.56 ? grey : a > -0.41 ? silver : fog, 0.79 + r() * 0.44),
        M.Fur,
      );
    }
  }
  m.bone = 2;
  m.tube(
    [
      [0, 0.003, -0.218],
      [0, 0.021, -0.145],
      [0, 0.029, -0.086],
      [0, 0.044, -0.036],
      [0, 0.033, 0.029],
      [0, 0.011, 0.104],
      [0, 0.006, 0.155],
    ],
    [0.053, 0.078, 0.103, 0.128, 0.145, 0.119, 0.052],
    (i, j) => (j > 10 && j < 17 ? ivory : j > 1 && j < 8 ? grey : silver),
    M.Fur,
    20,
    0.867,
  );
  m.tube(
    [
      [0, -0.023, -0.32],
      [0, -0.016, -0.26],
      [0, -0.004, -0.18],
      [0, 0.015, -0.126],
      [0, 0.027, -0.064],
    ],
    [0.04, 0.061, 0.069, 0.079, 0.073],
    (i, j) => (j >= 7 ? ivory : j === 3 || j === 4 ? grey : tawny),
    M.Fur,
    14,
    0.71,
  );
  m.tube(
    [
      [0, -0.073, -0.303],
      [0, -0.086, -0.229],
      [0, -0.072, -0.102],
      [0, -0.062, 0.029],
    ],
    [0.031, 0.053, 0.068, 0.094],
    ivory,
    M.Fur,
    14,
    0.5,
  );
  m.ellipsoid([0, -0.008, -0.313], [0.052, 0.034, 0.033], dark, M.Leather, 14, 0.78);
  for (const u of sides) {
    m.ellipsoid([u * 0.026, -0.004, -0.344], [0.011, 0.008, 0.004], 0x0c0b0c, M.Matte, 8);
    m.tube(
      [
        [u * 0.039, -0.056, -0.309],
        [u * 0.059, -0.062, -0.264],
        [u * 0.066, -0.061, -0.176],
        [u * 0.085, -0.035, -0.103],
      ],
      [0.002, 0.006, 0.005, 0.002],
      dark,
      M.Matte,
      6,
    );
    m.tube(
      [
        [u * 0.048, -0.042, -0.169],
        [u * 0.096, -0.034, -0.089],
        [u * 0.112, -0.021, -0.012],
        [u * 0.145, -0.039, 0.044],
        [u * 0.174, -0.073, 0.097],
      ],
      [0.013, 0.042, 0.057, 0.043, 0.004],
      ivory,
      M.Fur,
      10,
    );
    m.tube(
      [
        [u * 0.047, 0.068, -0.156],
        [u * 0.089, 0.055, -0.114],
        [u * 0.109, 0.061, -0.067],
        [u * 0.131, 0.045, 0.006],
      ],
      [0.008, 0.019, 0.023, 0.006],
      grey,
      M.Fur,
      11,
      0.74,
    );
    m.tube(
      [
        [u * 0.035, 0.078, -0.153],
        [u * 0.077, 0.093, -0.119],
        [u * 0.103, 0.08, -0.076],
      ],
      [0.008, 0.017, 0.008],
      fog,
      M.Fur,
      8,
    );
    m.at(
      [u * 0.076, 0.043, -0.134],
      -0.43 * u,
      () => {
        m.ellipsoid([0, 0, 0], [0.035, 0.017, 0.015], dark, M.Matte, 12);
        m.ellipsoid([0, 0.001, -0.01], [0.015, 0.014, 0.008], 0xd39439, M.Alloy, 14);
        m.ellipsoid([0, 0.002, -0.017], [0.007, 0.009, 0.004], 0x0b0a0a, M.Lens, 10);
        m.ellipsoid([-0.005, 0.007, -0.021], [0.0038, 0.0038, 0.002], 0xfff5de, M.Matte, 8);
      },
      0,
      u * 0.19,
    );
    m.bone = u === 1 ? 18 : 19;
    m.shape(
      [
        [-0.012, 0.067, 0.047],
        [0.047, 0.061, 0.044, u * 0.009, 0.007],
        [0.118, 0.039, 0.021, u * 0.022, 0.018],
        [0.177, 0.008, 0.006, u * 0.031, 0.035],
      ],
      (i, j) => (i === 2 ? soot : j >= 7 && j < 12 ? tawny : grey),
      M.Fur,
      14,
    );
    m.triangle(
      [u * 0.024, 0.145, 0.004],
      [u * 0.055, 0.029, -0.042],
      [-u * 0.037, 0.028, -0.041],
      0x68493b,
      M.Fur,
    );
    m.triangle(
      [u * 0.023, 0.129, 0.002],
      [u * 0.034, 0.043, -0.046],
      [-u * 0.02, 0.039, -0.045],
      0xb0947b,
      M.Fur,
    );
    m.bone = 2;
  }
}

export function wolfModel(detail = true) {
  const m = new Sculpt(detail);
  coat(m);
  face(m);
  // 尾根和尾梢能各自转动。
  m.bone = 3;
  m.tube(
    [
      [0, 0.02, -0.037],
      [0, 0, 0.055],
      [0, -0.067, 0.154],
      [0, -0.134, 0.243],
      [0, -0.153, 0.292],
    ],
    [0.046, 0.086, 0.093, 0.098, 0.065],
    (i, j) => (j >= 2 && j <= 5 ? charcoal : ash),
    M.Fur,
    16,
  );
  m.bone = 16;
  m.tube(
    [
      [0, 0.026, -0.052],
      [0, -0.015, 0.042],
      [0, -0.081, 0.142],
      [0, -0.117, 0.217],
      [0, -0.128, 0.301],
      [0, -0.132, 0.364],
    ],
    [0.075, 0.101, 0.103, 0.081, 0.054, 0.006],
    (i, j) => (i >= 4 ? soot : i === 3 ? charcoal : j > 8 ? fog : grey),
    M.Fur,
    16,
  );
  for (let i = 0; i < 4; i++) {
    const rear = i >= 2;
    const id = 4 + 3 * i;
    m.bone = id;
    m.shape(
      [
        [0.147, 0.043, 0.083],
        [0.062, 0.083, 0.127],
        [-0.037, 0.086, 0.132],
        [-0.153, 0.071, 0.107, 0, rear ? -0.024 : 0.024],
        [-0.231, 0.053, 0.077, 0, 0.008],
        [-0.301, 0.042, 0.052],
        [-0.323, 0.029, 0.035],
      ],
      (a, j) => (a < 3 ? (j % 4 === 0 ? ash : silver) : a === 3 ? tawny : fog),
      M.Fur,
      13,
    );
    m.bone = id + 1;
    m.shape(
      [
        [0.038, 0.039, 0.048],
        [0, 0.05, 0.054],
        [-0.081, 0.036, 0.043, 0, rear ? 0.042 : 0.005],
        [-0.176, 0.029, 0.032, 0, rear ? 0.07 : 0.007],
        [-0.233, 0.024, 0.026, 0, rear ? 0.057 : 0.007],
        [-0.317, 0.028, 0.032],
        [-0.352, 0.026, 0.024],
      ],
      (a) => (a < 3 ? fog : ivory),
      M.Fur,
      11,
    );
    m.bone = id + 2;
    m.ellipsoid([0, 0, -0.018], [0.045, 0.044, 0.074], fog, M.Fur, 10, 0.77);
    if (detail)
      for (const j of [-1, 0, 1])
        m.ellipsoid(
          [j * 0.024, -0.013, -0.072],
          [0.022, 0.025, 0.039 - Math.abs(j) * 0.009],
          ivory,
          M.Fur,
          8,
        );
  }
  return m;
}

// 两节腿分别解算肩／髋与腕跗角度。落脚时对坡面采样，腾空时转成伸展姿态。
export function wolfRig(
  w: Habitat,
  s: Pick<Wolf, 'x' | 'y' | 'z' | 'speed' | 'stealth' | 'leap' | 'meters'>,
  clock: number,
  heading: number,
  focus: number,
  scale = 1,
) {
  const rig = skeleton(),
    put = rig.put;
  const { x, z } = s;
  const swim = s.y <= -w.rules.depth + 0.001;
  const walk = clamp(s.speed / 3.4, 0, 1);
  const run = clamp((s.speed - 6) / 6.7, 0, 1);
  const crouch = Number(s.stealth && !swim && !s.leap);
  const reach = s.leap ? Math.sin(Math.PI * (1 - s.leap / w.data.hunt.leap)) : 0;
  const phase = swim ? clock * 6.8 : s.meters * (s.stealth ? 5.2 : 2.95);
  const stride = walk * (0.024 * Math.sin(phase * 2) * (1 - run) + 0.051 * run * Math.sin(phase + 0.2));
  const sn = Math.sin(heading),
    cs = Math.cos(heading);
  const slope = (d: number) => w.ground(x + sn * d, z - cs * d);
  const tilt = swim ? 0 : clamp(Math.atan2(slope(0.34) - slope(-0.34), 0.68), -0.67, 0.67);
  const y = swim ? -0.58 + 0.021 * Math.sin(clock * 3) : s.y + stride - 0.118 * crouch + reach * 0.54;
  const body = put(
    0,
    identity,
    [x, y, z],
    heading,
    tilt + run * walk * Math.cos(phase) * 0.073,
    walk * 0.024 * Math.sin(phase),
    scale,
  );
  const gaze = angle(focus - heading);
  const neck = put(
    1,
    body,
    [0, 0.676, -0.315],
    clamp(gaze * 0.19, -0.39, 0.39),
    swim ? 0.27 : -0.292 * crouch - 0.203 * run - 0.049 + Math.sin(clock * 2.8) * 0.023,
  );
  const head = put(
    2,
    neck,
    [0, 0.231, -0.225],
    clamp(gaze * 0.51, -0.58, 0.58),
    0.13 * crouch + 0.122 * run - tilt * 0.34 + 0.045 * Math.sin(clock),
    Math.sin(clock * 0.92) * 0.032,
  );
  for (const side of sides) {
    const twitch = Math.pow(0.5 + 0.5 * Math.sin(clock * 2.04 + side), 23);
    put(
      side > 0 ? 18 : 19,
      head,
      [side * 0.079, 0.095, 0.037],
      -side * (0.19 + 0.22 * twitch),
      0.008 + run * 0.42 + twitch * 0.33,
      -side * (0.13 + run * 0.24),
    );
  }
  const tail = put(
    3,
    body,
    [0, 0.717, 0.406],
    Math.sin(phase * 0.5) * 0.205 * walk + Math.sin(clock * 1.74) * 0.15,
    swim ? 0.04 : 0.31 - 0.46 * run + 0.071 * Math.cos(phase),
  );
  put(
    16,
    tail,
    [0, -0.125, 0.233],
    Math.sin(clock * 2.6) * 0.196 + walk * Math.sin(phase + 0.82) * 0.23,
    -0.04 + 0.14 * Math.cos(phase + 1.3),
  );
  for (let i = 0; i < 4; i++) {
    const rear = i >= 2,
      side = i % 2 ? 1 : -1;
    const beat = phase + (rear ? Math.PI : 0) + (side === 1 ? Math.PI * (1 - run) + 0.724 * run : 0);
    const ext = Math.sin(beat) * walk;
    const lift = Math.max(0, Math.cos(beat)) * walk * (0.096 + 0.125 * run);
    const lx = side * (rear ? 0.109 : 0.116);
    const lz = rear ? 0.327 : -0.323;
    const step = -(0.188 + 0.113 * run) * ext * (1 - reach) + (rear ? 0.41 : -0.435) * reach;
    const gx = x + cs * lx - sn * (lz + step),
      gz = z + sn * lx + cs * (lz + step);
    const floor = swim ? 0 : clamp(w.ground(gx, gz) - s.y + (lz + step) * Math.sin(tilt), -0.13, 0.16);
    const h = swim
      ? 0.41 + 0.08 * Math.cos(beat)
      : 0.589 + stride - 0.117 * crouch - lift - floor - 0.168 * reach;
    const d = clamp(Math.hypot(h, step), 0.104, 0.63899);
    const a = 0.3,
      b = 0.34;
    const aim = Math.atan2(-step, h);
    const bend = (rear ? 1 : -1) * Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
    const thigh = aim + bend,
      foot = aim - Math.asin(clamp((Math.sin(bend) * a) / b, -1, 1));
    const id = i * 3 + 4;
    const hip = put(id, body, [lx, 0.634, lz], 0, thigh);
    const ankle = put(id + 1, hip, [0, -a, 0], 0, foot - thigh);
    put(id + 2, ankle, [0, -b, 0], 0, -foot - lift * 2.16 - 0.5 * reach);
  }
  return rig.bones;
}
