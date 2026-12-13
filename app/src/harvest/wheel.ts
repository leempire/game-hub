import { Material as M, Sculpt, tint } from '../ridge/sculpt';
import type { V3 } from '../cape/space';

// 水车绕横轴旋转，独立的承重梁、承水槽和轴承保持静止。
export function wheel(open: boolean) {
  const m = new Sculpt(false);
  const oak = 0x996137,
    iron = 0x383a40;
  const pair = [-1, 1],
    tau = Math.PI * 2;
  const wood = open ? 0xbf7933 : 0x765342;
  m.box([0, 0.135, 0], [3.82, 0.358, 7.32], 0xbeb29f, M.Boulder);
  m.box([0, 0.347, 0], [2.56, 0.114, 7.07], open ? 0x3b9695 : 0x65462f, open ? M.Lens : M.Timber);
  for (const side of pair) {
    m.box([side * 1.49, 0.62, 0], [0.56, 0.713, 7.18], 0x92705a, M.Boulder);
    for (const f of pair) {
      m.rod([side * 1.54, 0.74, 2.24 * f], [side * 1.54, 3.74, 0], 0.25, 0.22, oak, M.Timber, 7);
      m.box([side * 1.5, 1.04, f * 2.24], [0.69, 0.25, 0.71], iron, M.Alloy);
    }
    m.box([side * 1.54, 3.67, 0], [0.41, 0.45, 1.52], oak, M.Timber);
    m.box([side * 1.53, 4.06, 0], [0.81, 0.18, 1.62], open ? 0x289789 : 0xae4230, M.Shell);
  }
  m.rod([-1.93, 3.62, 0], [1.93, 3.62, 0], 0.255, 0.255, iron, M.Alloy);
  m.bone = 1;
  const point = (side: number, a: number, r: number): V3 => [side * 0.833, r * Math.sin(a), r * Math.cos(a)];
  for (let i = 0; i < 24; i++) {
    const a = (i * tau) / 24,
      b = ((i + 1) * tau) / 24;
    for (const side of pair) {
      m.rod(point(side, a, 2.84), point(side, b, 2.84), 0.151, 0.151, wood, M.Timber, 5);
      if (i % 2) m.rod(point(side, a, 0.0), point(side, a, 2.8), 0.11, 0.083, oak, M.Timber, 5);
    }
    m.at(
      [0, 0, 0],
      0,
      () => {
        m.box([0, 0, 2.77], [1.73, 0.09, 0.592], tint(wood, 1 + 0.17 * (i % 2)), M.Timber);
        m.box([0, 0.24, 3.024], [1.71, 0.53, 0.08], oak, M.Timber);
      },
      -a,
    );
  }
  for (const side of pair) m.rod([0, 0, 0], [side * 0.95, 0, 0], 0.42, 0.46, wood, M.Timber, 10);
  return m;
}
