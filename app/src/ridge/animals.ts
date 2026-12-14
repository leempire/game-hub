import { identity, type V3 } from '../cape/space';
import { Material as M, Sculpt, skeleton, tint } from './sculpt';
import { clamp, type Herd, type Valley } from './world';

const ink = 0x201a1b,
  ivory = 0xf8e7bc,
  hoof = 0x352826,
  cream = 0xf8e8cd;
const sides = [-1, 1];

function crown(m: Sculpt, s: number, goat: boolean) {
  if (goat) {
    const path: V3[] = Array.from({ length: 18 }, (_, i) => {
      const t = i / 17;
      return [
        s * (0.069 + 0.126 * Math.sin(t * 1.91)),
        0.089 + 0.365 * Math.sin(t * 2.54),
        -0.01 + 0.49 * t * t,
      ];
    });
    m.tube(
      path,
      path.map((_, i) => 0.053 * (1 - i / 18)),
      (i) => (i % 2 ? 0x574332 : 0x79614b),
      M.Fur,
      9,
    );
    return;
  }
  const horn = 0xb99067;
  const beam: V3[] = [
    [s * 0.052, 0.069, 0],
    [s * 0.115, 0.19, 0.078],
    [s * 0.232, 0.33, 0.146],
    [s * 0.31, 0.514, 0.239],
    [s * 0.303, 0.615, 0.343],
    [s * 0.255, 0.749, 0.433],
  ];
  m.tube(beam, [0.033, 0.031, 0.028, 0.026, 0.018, 0.002], (i) => tint(horn, 0.69 + i * 0.12), M.Fur);
  const tines: [number, number, number, number][] = [
    [1, 0.14, 0.322, -0.131],
    [2, 0.236, 0.533, -0.018],
    [3, 0.365, 0.736, 0.126],
    [4, 0.378, 0.811, 0.342],
    [4, 0.251, 0.84, 0.267],
  ];
  for (const [j, x, y, z] of tines) {
    const [a, b, c] = beam[j];
    m.tube(
      [beam[j], [(a + s * x) * 0.5, (b + y) * 0.5, (c + z) * 0.5 - 0.032], [x * s, y, z]],
      [0.02, 0.014, 0.001],
      (i) => (i ? 0xc9b68b : horn),
      M.Fur,
      6,
    );
  }
}

function hoofed(m: Sculpt, goat: boolean, female: boolean) {
  const fur = goat ? 0x87776a : female ? 0xbc7443 : 0xa5643a;
  const chest = goat ? 0x64584a : female ? 0x985534 : 0x68412e;
  m.tube(
    [
      [0, 1.033, -0.72],
      [0, 1.027, -0.626],
      [0, 1.024, -0.48],
      [0, 1.015, -0.279],
      [0, 1.013, 0.014],
      [0, 1.044, 0.268],
      [0, 1.032, 0.461],
      [0, 1.043, 0.596],
      [0, 1.066, 0.714],
    ],
    [0.027, 0.156, 0.222, 0.216, 0.24, 0.212, 0.219, 0.171, 0.02],
    (i, j) =>
      j >= 10 && j <= 13 ? tint(fur, 1.27) : j >= 2 && j <= 5 ? tint(fur, 0.893) : i < 3 ? chest : fur,
    M.Fur,
    16,
    1.344,
  );
  m.ellipsoid([0, 0.835, 0.071], [0.138, 0.083, 0.323], goat ? 0xbda883 : 0xd7ad7b, M.Fur);
  m.ellipsoid([0, 1.065, 0.623], [0.153, 0.212, 0.091], ivory, M.Fur, 14);
  m.tube(
    [
      [0, 1.209, 0.543],
      [0, 1.15, 0.705],
      [0, 1.029, 0.744],
    ],
    [0.043, 0.061, 0.004],
    fur,
    M.Fur,
  );
  for (const s of sides) {
    const side = s === 1 ? 2 : 0;
    m.bone = 0;
    m.ellipsoid([0.127 * s, 1.056, -0.453], [0.129, 0.279, 0.207], tint(chest, 1.06), M.Fur);
    m.ellipsoid([0.127 * s, 1.04, 0.433], [0.124, 0.283, 0.215], tint(fur, 0.987), M.Fur);
    if (female)
      for (let j = 0; j < 8; j++) {
        const z = 0.452 - j * 0.092;
        m.ellipsoid(
          [s * (0.218 + 0.009 * Math.cos(j)), 1.07 + 0.068 * Math.sin(4 * j), z],
          [0.012, 0.014, 0.022],
          ivory,
          M.Fur,
          6,
        );
      }
    for (const rear of [0, 1]) {
      const id = 3 + side + rear * 4;
      m.bone = id;
      const b = rear ? 0.134 : -0.035;
      m.tube(
        [
          [0, 0.101, 0],
          [0, -0.035, 0],
          [0, -0.207, rear ? -0.04 : 0.011],
          [0, -0.36, b * 0.76],
          [0, -0.467, b],
        ],
        [rear ? 0.133 : 0.115, rear ? 0.132 : 0.103, 0.077, 0.048, 0.041],
        rear ? fur : chest,
        M.Fur,
        9,
        1.273,
      );
      m.bone = id + 1;
      m.tube(
        [
          [0, 0.061, 0],
          [0, 0, 0],
          [0, -0.091, -0.018],
          [0, -0.321, rear ? -0.082 : 0.012],
          [0, -0.39, rear ? -0.116 : -0.012],
          [0, -0.425, rear ? -0.127 : -0.025],
        ],
        [0.035, 0.046, 0.035, 0.028, 0.032, 0.031],
        (i) => (i > 3 ? hoof : tint(chest, 0.84)),
        M.Fur,
        8,
      );
      m.ellipsoid([0, -0.433, rear ? -0.138 : -0.041], [0.044, 0.044, 0.076], hoof, M.Leather, 8, 0.7);
    }
  }
  m.bone = 1;
  m.tube(
    [
      [0, -0.1, 0.142],
      [0, 0.012, 0.041],
      [0, 0.114, -0.118],
      [0, 0.209, -0.279],
      [0, 0.312, -0.414],
      [0, 0.401, -0.483],
    ],
    [0.173, 0.211, 0.197, 0.162, 0.126, 0.101],
    (i, j) => (j < 3 ? tint(chest, 1.19) : tint(chest, 0.9 + i * 0.057)),
    M.Fur,
    14,
  );
  if (!female)
    for (let j = 0; j < 16; j++) {
      const t = j / 16;
      m.tube(
        [
          [0, 0.155 + t * 0.221, -t * 0.42],
          [0, 0.29 + t * 0.165, 0.055 - t * 0.406],
          [0, 0.33 + t * 0.142, 0.079 - t * 0.44],
        ],
        [0.045, 0.027, 0.002],
        tint(chest, 0.75),
        M.Fur,
        6,
      );
    }
  m.bone = 2;
  m.ellipsoid([0, 0.02, 0], [0.123, 0.155, 0.163], tint(chest, 1.2), M.Fur, 16);
  m.tube(
    [
      [0, 0.044, -0.037],
      [0, 0, -0.124],
      [0, -0.061, -0.213],
      [0, -0.115, -0.312],
      [0, -0.117, -0.34],
    ],
    [0.104, 0.098, 0.076, 0.059, 0.027],
    (i) => (i < 2 ? fur : 0xbb936e),
    M.Fur,
    13,
    1.25,
  );
  m.ellipsoid([0, -0.13, -0.328], [0.06, 0.046, 0.051], ink, M.Leather, 11);
  m.ellipsoid([0, -0.132, -0.216], [0.053, 0.06, 0.109], ivory, M.Fur);
  if (goat)
    m.tube(
      [
        [0, -0.16, -0.21],
        [0, -0.226, -0.202],
        [0, -0.313, -0.136],
      ],
      [0.047, 0.033, 0.004],
      hoof,
      M.Fur,
    );
  for (const s of sides) {
    m.ellipsoid([s * 0.098, 0.029, -0.094], [0.018, 0.024, 0.026], ink, M.Lens, 9);
    m.ellipsoid([s * 0.112, 0.038, -0.102], [0.005, 0.007, 0.007], ivory, M.Alloy, 6);
    m.tube(
      [
        [s * 0.071, 0.059, 0.044],
        [s * 0.17, 0.113, 0.087],
        [s * 0.254, 0.171, 0.129],
      ],
      [0.022, 0.064, 0.002],
      fur,
      M.Fur,
      9,
      0.68,
    );
    m.tube(
      [
        [s * 0.089, 0.069, 0.028],
        [s * 0.171, 0.115, 0.062],
        [s * 0.236, 0.163, 0.11],
      ],
      [0.012, 0.046, 0.001],
      0xd1ae87,
      M.Fur,
      7,
      0.64,
    );
    if (!female) crown(m, s, goat);
  }
}

function fox(m: Sculpt) {
  const rust = 0xd36026,
    red = 0xb6471b;
  m.tube(
    [
      [0, 0.363, -0.306],
      [0, 0.368, -0.203],
      [0, 0.346, -0.071],
      [0, 0.361, 0.115],
      [0, 0.373, 0.269],
      [0, 0.367, 0.306],
    ],
    [0.019, 0.114, 0.113, 0.094, 0.102, 0.042],
    (i, j) => (j === 9 || j === 10 ? cream : rust),
    M.Fur,
    13,
    1.245,
  );
  m.ellipsoid([0, 0.285, -0.191], [0.09, 0.114, 0.114], cream, M.Fur);
  m.bone = 11;
  m.tube(
    [
      [0, 0, 0],
      [0, -0.056, 0.128],
      [0, -0.126, 0.265],
      [0, -0.121, 0.401],
      [0, -0.082, 0.497],
      [0, -0.068, 0.576],
    ],
    [0.025, 0.065, 0.088, 0.076, 0.043, 0.002],
    (i) => (i > 2 ? cream : i ? rust : red),
    M.Fur,
    12,
  );
  m.bone = 1;
  m.tube(
    [
      [0, -0.051, 0.071],
      [0, 0.019, -0.028],
      [0, 0.12, -0.095],
    ],
    [0.081, 0.116, 0.07],
    rust,
    M.Fur,
  );
  m.bone = 2;
  m.ellipsoid([0, 0, 0], [0.107, 0.106, 0.125], rust, M.Fur, 14);
  m.tube(
    [
      [0, 0.012, -0.029],
      [0, -0.011, -0.102],
      [0, -0.038, -0.196],
    ],
    [0.091, 0.067, 0.022],
    (i, j) => (j > 7 ? cream : rust),
    M.Fur,
    12,
  );
  m.ellipsoid([0, -0.037, -0.194], [0.024, 0.02, 0.019], ink, M.Leather);
  for (const s of sides) {
    m.bone = 2;
    m.tube(
      [
        [s * 0.05, 0.041, 0.017],
        [s * 0.063, 0.094, 0.037],
        [s * 0.081, 0.162, 0.027],
      ],
      [0.048, 0.047, 0.004],
      (i) => (i ? ink : red),
      M.Fur,
      8,
      0.58,
    );
    m.triangle(
      [s * 0.045, 0.073, -0.001],
      [s * 0.081, 0.146, 0.003],
      [s * 0.098, 0.083, -0.003],
      cream,
      M.Fur,
    );
    m.ellipsoid([s * 0.071, 0.022, -0.093], [0.014, 0.016, 0.017], ink, M.Lens);
    m.tube(
      [
        [s * 0.038, -0.029, -0.061],
        [s * 0.093, -0.034, 0],
        [s * 0.149, -0.033, 0.058],
      ],
      [0.052, 0.057, 0.002],
      cream,
      M.Fur,
    );
    const side = s === 1 ? 2 : 0;
    for (const rear of [0, 1]) {
      const id = 3 + side + rear * 4;
      m.bone = id;
      m.tube(
        [
          [0, 0.033, 0],
          [0, -0.067, rear ? -0.029 : 0],
          [0, -0.169, rear ? 0.059 : 0.006],
        ],
        [0.058, 0.055, 0.024],
        red,
        M.Fur,
        8,
        1.41,
      );
      m.bone = id + 1;
      m.tube(
        [
          [0, 0.026, 0],
          [0, -0.029, -0.01],
          [0, -0.153, rear ? -0.053 : -0.01],
        ],
        [0.022, 0.023, 0.018],
        ink,
        M.Fur,
        7,
      );
      m.ellipsoid([0, -0.17, rear ? -0.082 : -0.036], [0.029, 0.024, 0.048], ink, M.Fur, 8);
    }
  }
}

function bird(m: Sculpt, eagle: boolean) {
  const feather = eagle ? 0x473126 : 0xeaf2f5;
  m.ellipsoid([0, 0, 0], [0.121, 0.122, 0.297], feather, M.Fur, 16);
  for (let j = -4; j <= 4; j++) {
    m.at([0, 0, 0.198], j * 0.082, () => {
      m.ellipsoid([0, 0, 0.106], [0.033, 0.014, 0.157], tint(feather, 0.81 + j * 0.019), M.Fur, 7);
    });
  }
  if (!eagle) {
    for (const s of sides) {
      m.tube(
        [
          [s * 0.044, -0.026, 0.035],
          [s * 0.057, -0.239, 0.079],
          [s * 0.06, -0.519, -0.004],
        ],
        [0.019, 0.012, 0.009],
        ink,
        M.Leather,
      );
      for (let j = -1; j <= 1; j++)
        m.rod([s * 0.06, -0.511, 0], [s * 0.06 + j * 0.055, -0.521, -0.101], 0.01, 0.003, ink);
      m.ellipsoid([s * 0.078, 0, 0.011], [0.066, 0.107, 0.232], 0xf8fcff, M.Fur);
    }
    m.bone = 1;
    m.tube(
      [
        [0, 0, 0],
        [0, 0.061, -0.069],
        [0, 0.144, -0.046],
        [0, 0.212, 0.026],
        [0, 0.287, -0.039],
        [0, 0.346, -0.12],
      ],
      [0.092, 0.071, 0.053, 0.041, 0.039, 0.036],
      feather,
      M.Fur,
      10,
    );
  } else {
    for (const s of sides) {
      m.bone = s === 1 ? 3 : 5;
      m.ellipsoid([s * 0.216, 0, 0.012], [0.31, 0.053, 0.15], feather, M.Fur, 14, 0.73);
      for (let j = 0; j < 12; j++)
        m.ellipsoid(
          [s * (j * 0.039), -0.01, 0.136],
          [0.037, 0.016, 0.102],
          tint(feather, 0.73 + j * 0.019),
          M.Fur,
          7,
        );
      m.bone++;
      m.ellipsoid([s * 0.191, 0, 0], [0.257, 0.042, 0.111], feather, M.Fur, 12);
      for (let j = 0; j < 14; j++) {
        m.at([s * (0.045 + 0.024 * j), -0.01, 0], -s * (0.18 + j * 0.113), () => {
          m.ellipsoid([0, 0, 0.132], [0.04, 0.014, 0.171], tint(feather, 0.81 - j * 0.021), M.Fur, 7);
        });
      }
    }
  }
  m.bone = 2;
  m.ellipsoid([0, 0, 0], [0.062, 0.061, 0.09], eagle ? 0x99602d : feather, M.Fur);
  for (const s of sides) m.ellipsoid([s * 0.054, 0.008, -0.042], [0.009, 0.014, 0.012], ink, M.Lens, 7);
  m.tube(
    [
      [0, -0.003, -0.061],
      [0, -0.014, -0.117],
      [0, eagle ? -0.061 : -0.026, eagle ? -0.13 : -0.279],
    ],
    [0.029, 0.022, 0.002],
    0xe39d27,
    M.Leather,
    8,
  );
}

export function animalModel(kind: number, female = false, detail = true) {
  const m = new Sculpt(detail);
  if (kind === 0 || kind === 2) hoofed(m, kind === 2, female);
  else if (kind === 1) fox(m);
  else bird(m, kind === 4);
  return m;
}

export function animalRig(v: Valley, herd: Herd, tick: number) {
  const animal = v.animal(herd, tick),
    { pos, yaw, size, t } = animal;
  const kind = v.data.species[animal.kind].model ?? animal.kind;
  const [x, y, z] = pos,
    sec = tick / v.rules.rate,
    phase = sec * (kind === 1 ? 7.1 : 3.51) + herd[6];
  const rig = skeleton(),
    put = rig.put;
  const small = kind === 1,
    eagle = kind === 4,
    goat = kind === 2;
  const bodyScale = goat ? 0.669 * size : size;
  const fore = small ? 0.204 : 0.433;
  const dy = (d: number) => v.height(x + Math.sin(yaw) * d, z - Math.cos(yaw) * d);
  const tilt =
    kind >= 3
      ? 0
      : clamp(
          Math.atan2(dy(fore * bodyScale) - dy(-fore * bodyScale), 2 * fore * bodyScale),
          -0.53,
          0.53,
        );
  const bodyY =
    y + (kind === 3 ? 0.522 * size : eagle ? 0 : (-0.02 + 0.011 * Math.sin(phase * 2)) * size);
  const body = put(0, identity, [x, bodyY, z], yaw, tilt, eagle ? -0.201 : 0, bodyScale);
  if (kind >= 3) {
    const bow = (0.5 + 0.5 * Math.cos(t * 1.33)) ** 3;
    const neck = eagle ? body : put(1, body, [0, 0, -0.154], 0, -bow * 1.27);
    put(
      2,
      neck,
      eagle ? [0, 0.061, -0.28] : [0, 0.344, -0.123],
      0.31 * Math.sin(t * 2),
      eagle ? -0.119 : -0.044,
    );
    if (eagle)
      for (const s of sides) {
        const i = s === 1 ? 3 : 5;
        const flap = 0.082 + 0.36 * Math.pow(0.5 + 0.5 * Math.cos(t * 1.68), 4);
        const wing = put(
          i,
          body,
          [s * 0.087, 0.032, -0.04],
          0,
          0,
          s * (0.13 + flap * Math.sin(sec * 5.83)),
        );
        put(
          i + 1,
          wing,
          [s * 0.445, 0, 0],
          0,
          0,
          s * (0.042 + flap * 0.73 * Math.sin(sec * 5.83 - 0.94)),
        );
      }
  } else {
    const bow = Math.pow(0.5 + 0.5 * Math.cos(t * 2.71 + 1.19), 4);
    const neck = put(
      1,
      body,
      small ? [0, 0.363, -0.19] : [0, 1.05, -0.428],
      Math.sin(sec * 0.82) * 0.13,
      small ? -0.64 * bow : 0.13 - 1.9 * bow,
    );
    put(
      2,
      neck,
      small ? [0, 0.112, -0.116] : [0, 0.411, -0.501],
      Math.sin(sec * 1.04 + herd[6]) * 0.35,
      small ? -0.044 : 0.83 * bow,
    );
    if (small) put(11, body, [0, 0.383, 0.247], Math.sin(phase * 0.48) * 0.42, 0.093 * Math.cos(t * 4));
    for (const s of sides)
      for (const rear of [0, 1]) {
        const id = (s === 1 ? 5 : 3) + rear * 4;
        const swing = s * (rear ? -1 : 1) * Math.sin(phase);
        const a: V3 = small
          ? [s * 0.073, 0.357, rear ? 0.205 : -0.19]
          : [s * 0.126, 0.943, rear ? 0.421 : -0.454];
        const upper = put(id, body, a, 0, swing * (small ? 0.462 : 0.176) - tilt * 0.561);
        put(
          id + 1,
          upper,
          small ? [0, -0.169, rear ? 0.059 : 0.006] : [0, -0.467, rear ? 0.134 : -0.035],
          0,
          -0.218 * Math.max(0, -swing) - tilt * 0.439,
        );
      }
  }
  return rig.bones;
}
