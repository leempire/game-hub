import { identity, seeded, type V3 } from '../cape/space';
import { Material as M, Sculpt, skeleton, tint } from '../ridge/sculpt';
import { clamp } from '../ridge/world';
import type { Beast } from './sim';

const hues = [
  [0x3f5c64, 0xa2bdc9, 0xf6ead5, 0x8c7660],
  [0x3e6152, 0xa8ada3, 0xdad0bb, 0xb25d47],
  [0x725126, 0xe88f24, 0xffce71, 0xbc542a],
];
const sea = [
  [0x2b526e, 0xa3cede, 0xe1eff2, 0x718680],
  [0x177879, 0x589dae, 0xb2d6d9, 0x425571],
  [0x5e7452, 0xa49269, 0xeae0bf, 0x817454],
];
export function fish(kind: number, detail: boolean, ocean = false) {
  const [back, side, belly, fin] = (ocean ? sea : hues)[kind];
  const m = new Sculpt(detail),
    n = detail ? 18 : Math.floor(18 * 0.67);
  const height = kind === 1 ? 1.29 : kind === 0 ? 1.92 : 1.74;
  const shade = (i: number, j: number) => {
    const y = Math.sin(((j + 0.5) * Math.PI * 2) / n);
    if (kind === 1 && i > 0 && Math.abs(y) < 0.21) return 0xcb887f;
    return y > 0.44 ? tint(back, 1.34 - y * 0.52) : y < -0.53 ? belly : tint(side, 1.033 - 0.32 * y);
  };
  m.tube(
    [
      [0, -0.021, -0.438],
      [0, -0.011, -0.39],
      [0, -0.004, -0.315],
      [0, 0, -0.224],
      [0, 0, -0.083],
      [0, 0, 0.024],
      [0, 0.0, 0.116],
    ],
    [0.012, 0.042, 0.07, 0.091, 0.095, 0.085, 0.063],
    shade,
    M.Scale,
    18,
    height,
  );
  // 背鳍、鳃盖和斑点。身体前半部保持稳定，后半部、尾柄和尾鳍各有转轴。
  const top = 0.091 * height;
  m.panel(
    [0, top * 0.8, -0.122],
    [0, top + 0.083, -0.074],
    [0, top + 0.057, 0.046],
    [0, top * 0.79, 0.05],
    fin,
    M.Fin,
  );
  if (detail)
    for (let i = 0; i < 10; i++) {
      const t = i / 10;
      m.rod(
        [0, top * 0.77, -0.117 + 0.16 * t],
        [0, top + 0.078 - 0.032 * t, -0.077 + 0.126 * t],
        0.003,
        0.0014,
        tint(fin, 0.7 + i * 0.055),
        M.Fin,
        4,
      );
    }
  const rng = seeded(862);
  for (const s of [-1, 1]) {
    const p = (x: number, y: number, z: number): V3 => [s * x, y, z];
    m.ellipsoid(p(0.061, 0.023, -0.329), [0.014, 0.029, 0.029], 0xead293, M.Shell, 9);
    m.ellipsoid(p(0.071, 0.023, -0.331), [0.009, 0.019, 0.019], 0x08151c, M.Lens, 9);
    m.tube(
      [p(0.067, 0.055, -0.272), p(0.087, 0, -0.247), p(0.072, -0.064, -0.261)],
      [0.003, 0.006, 0.003],
      tint(back, 1.23),
      M.Scale,
      6,
    );
    if (detail && kind === 1) {
      for (let i = 0; i < 35; i++) {
        const z = rng() * 0.235 - 0.203,
          a = rng() * 1.2 + 0.12;
        m.ellipsoid(
          p(0.093 * Math.cos(a), top * Math.sin(a), z),
          [0.006, 0.007, 0.008],
          0x293732,
          M.Scale,
          6,
        );
      }
    }
    m.bone = s === 1 ? 5 : 4;
    m.panel(
      [0, 0, 0],
      p(0.094, -0.052, 0.073),
      p(0.098, -0.078, 0.163),
      p(0.0, -0.028, 0.067),
      tint(fin, 1.17),
      M.Fin,
    );
    m.bone = 0;
  }
  m.bone = 1;
  m.tube(
    [
      [0, 0, -0.016],
      [0, 0.0, 0.037],
      [0, 0.0, 0.116],
      [0, 0.004, 0.185],
    ],
    [0.082, 0.07, 0.048, 0.028],
    shade,
    M.Scale,
    18,
    height,
  );
  m.triangle([0, -0.079, 0.062], [0, -0.153, 0.15], [0, -0.02, 0.181], fin, M.Fin);
  m.bone = 2;
  m.tube(
    [
      [0, 0, -0.038],
      [0, 0, 0.018],
      [0, 0.003, 0.081],
    ],
    [0.042, 0.03, 0.021],
    shade,
    M.Scale,
    18,
    height,
  );
  m.bone = 3;
  for (const dir of [-1, 1]) {
    m.panel([0, 0, -0.041], [0, dir * 0.049, 0.004], [0, dir * 0.139, 0.192], [0, 0, 0.136], fin, M.Fin);
    if (detail)
      for (let i = 0; i < 8; i++) {
        const t = i / 7;
        m.rod(
          [0, dir * t * 0.046, -0.012],
          [0, dir * t * 0.134, 0.127 + 0.062 * t],
          0.0027,
          0.001,
          tint(fin, 0.83 + 0.31 * rng()),
          M.Fin,
          4,
        );
      }
  }
  return m;
}

export function fishRig(a: Beast, index: number, size: number, t: number) {
  const rig = skeleton();
  const phase = t * (a.speed > 2 ? 19 : 7) + index * 2.42;
  const swing = 0.18 + clamp(a.speed / 16, 0, 0.36);
  const root = rig.put(
    0,
    identity,
    [a.x, a.y!, a.z],
    a.yaw + 0.055 * Math.cos(phase),
    0.047 * Math.sin(phase * 0.36),
    0.031 * Math.sin(phase),
    size,
  );
  const rear = rig.put(1, root, [0, 0, 0.047], Math.sin(phase) * swing * 0.67);
  const tail = rig.put(2, rear, [0, 0, 0.154], Math.sin(phase - 0.87) * swing);
  rig.put(3, tail, [0, 0, 0.069], Math.sin(phase - 1.49) * swing * 1.37);
  for (const i of [0, 1]) {
    const d = i ? 1 : -1;
    rig.put(
      4 + i,
      root,
      [d * 0.079, -0.041, -0.199],
      d * 0.22 * Math.cos(phase * 0.73),
      0.126 * Math.sin(phase * 0.73),
    );
  }
  return rig.bones;
}
