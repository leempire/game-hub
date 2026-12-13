import { seeded, type V3 } from '../cape/space';
import { Sculpt, Material as M, tint } from '../ridge/sculpt';

const white = 0xf7f5ed,
  smoke = 0xc2bdb4,
  grey = 0xa7a39d,
  coal = 0x302f31,
  ink = 0x141318;
const sides = [-1, 1];

function pelage(m: Sculpt) {
  const r = seeded(107);
  // 肩胛与后胯隆起，腰线收窄，腹部保留一条浅色长毛。
  const profile = [
    [-0.53, 0.635, 0.041],
    [-0.49, 0.631, 0.122],
    [-0.39, 0.626, 0.182],
    [-0.3, 0.629, 0.192],
    [-0.16, 0.619, 0.183],
    [-0.02, 0.61, 0.172],
    [0.11, 0.619, 0.147],
    [0.22, 0.642, 0.159],
    [0.328, 0.653, 0.178],
    [0.421, 0.652, 0.158],
    [0.482, 0.641, 0.104],
    [0.517, 0.642, 0.036],
  ];
  m.tube(
    profile.map(([z, y]) => [0, y, z]),
    profile.map((p) => p[2]),
    (i, j) => tint(j >= 12 && j < 18 ? white : j >= 2 && j < 8 ? grey : smoke, 0.97 + 0.064 * r()),
    M.Rosette,
    20,
    1.29,
  );
  m.ellipsoid([0, 0.466, -0.179], [0.133, 0.093, 0.268], white, M.Fur, 16);
  if (m.detail)
    for (let j = 1; j < profile.length - 1; j++) {
      const [z, y, a] = profile[j];
      for (let k = 0; k < 48; k++) {
        const b = r() * Math.PI * 2,
          c = Math.cos(b),
          s = Math.sin(b);
        const x = c * a * 0.97,
          h = y + s * a * 1.25;
        m.triangle(
          [x, h, z],
          [x + s * 0.021, h - c * 0.023, z + 0.007],
          [x + c * 0.022, h + s * 0.018 - 0.03, z + 0.06 + r() * 0.057],
          tint(s < -0.59 ? white : s > 0.55 ? grey : smoke, 0.8 + 0.34 * r()),
          M.Fur,
        );
      }
    }
}
function face(m: Sculpt) {
  m.bone = 1;
  m.tube(
    [
      [0, -0.073, 0.109],
      [0, 0.007, 0.049],
      [0, 0.069, -0.045],
      [0, 0.146, -0.14],
      [0, 0.164, -0.217],
    ],
    [0.137, 0.197, 0.187, 0.169, 0.118],
    smoke,
    M.Spots,
    18,
    1.06,
  );
  m.bone = 2;
  m.tube(
    [
      [0, -0.019, -0.175],
      [0, 0.001, -0.14],
      [0, 0.009, -0.094],
      [0, 0.019, -0.047],
      [0, 0.015, 0.029],
      [0, 0.002, 0.108],
      [0, -0.007, 0.154],
    ],
    [0.057, 0.116, 0.157, 0.171, 0.175, 0.139, 0.052],
    (i, j) => (j > 10 && j < 18 ? white : smoke),
    M.Spots,
    20,
    0.96,
  );
  m.ellipsoid([0, -0.095, -0.133], [0.101, 0.059, 0.088], white, M.Fur, 14);
  m.ellipsoid([0, -0.026, -0.16], [0.064, 0.082, 0.076], 0xc1aea2, M.Fur, 14);
  m.ellipsoid([0, -0.022, -0.225], [0.043, 0.024, 0.019], ink, M.Leather, 12);
  m.ellipsoid([0, -0.019, -0.233], [0.037, 0.017, 0.014], 0xb17470, M.Leather, 12);
  m.rod([0, -0.035, -0.23], [0, -0.077, -0.217], 0.004, 0.004, ink, M.Matte, 5);
  for (const u of sides) {
    m.ellipsoid([u * 0.052, -0.059, -0.174], [0.066, 0.049, 0.059], white, M.Fur, 13);
    m.tube(
      [
        [0.092 * u, 0.006, -0.08],
        [0.12 * u, -0.03, -0.047],
        [0.151 * u, -0.047, 0.028],
        [0.2 * u, -0.098, 0.086],
      ],
      [0.033, 0.061, 0.069, 0.008],
      white,
      M.Fur,
      12,
      1.14,
    );
    m.rod([0.005 * u, -0.08, -0.22], [0.083 * u, -0.098, -0.184], 0.003, 0.006, coal, M.Matte);
    m.rod([0.015 * u, -0.015, -0.246], [0.029 * u, -0.02, -0.245], 0.003, 0.006, ink, M.Matte);
    m.tube(
      [
        [0.038 * u, 0.071, -0.164],
        [0.082 * u, 0.082, -0.137],
        [0.125 * u, 0.067, -0.095],
      ],
      [0.008, 0.022, 0.009],
      white,
      M.Fur,
      9,
    );
    m.tube(
      [
        [0.049 * u, 0.045, -0.175],
        [0.085 * u, 0.033, -0.147],
        [0.13 * u, 0.043, -0.097],
        [0.158 * u, 0.039, -0.042],
      ],
      [0.003, 0.016, 0.018, 0.006],
      coal,
      M.Matte,
      8,
    );
    m.at(
      [u * 0.083, 0.039, -0.145],
      -0.5 * u,
      () => {
        m.ellipsoid([0, 0, 0], [0.038, 0.021, 0.016], ink, M.Matte, 14);
        m.ellipsoid([0, 0.001, -0.011], [0.019, 0.017, 0.009], 0xafd7bf, M.Alloy, 12);
        m.ellipsoid([0, 0.001, -0.016], [0.009, 0.012, 0.007], ink, M.Lens, 12);
        m.ellipsoid([-0.005, 0.008, -0.024], [0.004, 0.004, 0.002], white, M.Matte, 8);
      },
      0,
      0.17 * u,
    );
    if (m.detail)
      for (let i = 0; i < 7; i++) {
        const a = i % 3;
        const base: V3 = [u * (0.048 + 0.014 * a), -0.046 - 0.009 * Math.floor(i / 3), -0.231 + 0.003 * a];
        m.ellipsoid(base, [0.004, 0.004, 0.004], coal, M.Matte, 6);
        m.tube(
          [
            base,
            [u * (0.136 + 0.006 * a), -0.051 - 0.011 * i, -0.268],
            [u * (0.225 + 0.016 * a), -0.065 - 0.019 * i, -0.251 + 0.018 * a],
          ],
          [0.0014, 0.001, 0.0002],
          white,
          M.Matte,
          4,
        );
      }
    m.bone = u > 0 ? 18 : 19;
    m.ellipsoid([u * 0.009, 0.036, 0.018], [0.071, 0.083, 0.04], coal, M.Fur, 16);
    m.ellipsoid([u * 0.01, 0.031, 0.047], [0.046, 0.039, 0.014], white, M.Fur, 12);
    m.ellipsoid([u * 0.008, 0.044, -0.011], [0.052, 0.057, 0.019], 0xcbad9c, M.Fur, 12);
    m.bone = 2;
  }
}

export const tailIds = [3, 16, 17, 20, 21, 22, 23];
export const segment = 0.153;
export function leopardModel(detail: boolean) {
  const m = new Sculpt(detail);
  pelage(m);
  face(m);
  tailIds.forEach((id, j) => {
    m.bone = id;
    const end = j === tailIds.length - 1;
    const radius = 0.065 + 0.012 * Math.sin((Math.PI * j) / 6);
    m.tube(
      [
        [0, 0, -0.041],
        [0, 0, 0.012],
        [0, 0, 0.059],
        [0, 0, 0.11],
        [0, 0, segment],
        [0, 0, 0.189],
      ],
      [radius * 0.76, radius, radius, radius, end ? 0.047 : radius, end ? 0.005 : radius * 0.81],
      (i, k) => (i === 2 || (j < 3 && k % 5 === 1) || (end && i >= 3) ? coal : j >= 4 ? white : smoke),
      M.Fur,
      14,
    );
  });
  for (let i = 0; i < 4; i++) {
    const rear = i > 1;
    m.bone = 4 + 3 * i;
    m.shape(
      [
        [0.165, 0.034, 0.066],
        [0.088, 0.082, 0.128],
        [0.008, 0.091, 0.149],
        [-0.095, 0.087, 0.134, 0, rear ? -0.021 : 0.02],
        [-0.177, 0.079, 0.11, 0, rear ? -0.036 : 0.016],
        [-0.264, 0.061, 0.073],
        [-0.33, 0.038, 0.05],
      ],
      smoke,
      M.Spots,
      15,
    );
    m.bone++;
    m.shape(
      [
        [0.04, 0.047, 0.06],
        [0, 0.058, 0.062],
        [-0.112, 0.044, 0.054, 0, rear ? 0.061 : 0],
        [-0.203, 0.041, 0.041, 0, rear ? 0.081 : 0.003],
        [-0.289, 0.039, 0.042, 0, rear ? 0.024 : 0],
        [-0.35, 0.037, 0.035],
      ],
      0xe1dcd3,
      M.Spots,
      13,
    );
    m.bone++;
    m.ellipsoid([0, 0.009, -0.021], [0.066, 0.054, 0.079], white, M.Fur, 12, 0.81);
    if (detail)
      for (let j = 0; j < 4; j++)
        m.ellipsoid(
          [(j - 1.5) * 0.03, 0, -0.082],
          [0.022, 0.036, 0.043 - 0.007 * Math.abs(j - 1.5)],
          white,
          M.Fur,
          9,
        );
  }
  return m;
}
