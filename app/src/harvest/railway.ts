import type { Device } from '../cape/gl';
import { pose, type V3 } from '../cape/space';
import { Material as M, Sculpt, skeleton, tint } from '../ridge/sculpt';
import type { Actor } from '../ridge/scene';
import type { Farmland } from './farm';
import type { Farm, FarmFrame } from './types';

const iron = 0x313236,
  steel = 0x52585a,
  red = 0x9d3620,
  brass = 0xe5a449,
  stone = 0xc49166;
const sides = [-1, 1];
const cargo = [0xd8a34d, 0xbb4829, 0x895885, 0xd3d5bf];
const centers = [-3.54, -1, 1.54, 4.4, ...cargo.flatMap((_, i) => [8 + i * 10, 14 + i * 10])];
type Book = NonNullable<Farm['rail']>;

// 每段有独立剔除范围，只画镜头附近的桥跨。
function bridge() {
  const m = new Sculpt(false);
  m.box([0, -0.71, 0], [40, 0.88, 4.84], stone, M.Boulder);
  m.box([0, -0.24, 0], [40, 0.31, 4.19], 0x504444, M.Boulder);
  for (const s of sides) {
    m.box([0, -1.14, 2.35 * s], [40, 0.38, 0.21], iron, M.Alloy);
    m.box([0, -0.01, 1.16 * s], [40, 0.2, 0.16], steel, M.Alloy);
    m.box([0, 0.52, 2.31 * s], [40, 0.087, 0.08], iron);
    for (let j = -20; j < 20; j += 4) m.box([j, 0.07, 2.31 * s], [0.09, 1.06, 0.09], iron);
  }
  for (let j = -20; j < 20; j += 1.25) m.box([j, -0.121, 0], [0.41, 0.13, 3.82], 0x70432f, M.Timber);
  return m;
}

function pier() {
  const m = new Sculpt(false);
  m.shape(
    [
      [-18, 1.59, 2.29],
      [-4, 1.18, 1.89],
      [-3.21, 1.21, 1.9],
      [-1.5, 3.13, 2.13],
      [-0.96, 3.12, 2.12],
    ],
    (i) => (i === 2 ? 0x7d5341 : stone),
    M.Boulder,
    8,
    0.32,
  );
  for (const z of sides) m.box([0, -2.84, z * 1.86], [2.16, 0.44, 0.18], 0x8a5643);
  return m;
}

function convoy(detail: boolean) {
  const m = new Sculpt(detail);
  // 锅炉、铜箍、汽笛、前灯、驾驶室与车钩。
  m.box([0.1, 1.68, 0], [11.78, 0.54, 3.21], red, M.Shell);
  m.rod([-5.31, 3.27, 0], [2.34, 3.27, 0], 1.27, 1.27, iron, M.Alloy, detail ? 18 : 10);
  m.rod([-5.53, 3.27, 0], [-5.31, 3.27, 0], 1.01, 1.35, steel, M.Alloy, 12);
  m.rod([-4.3, 4.11, 0], [-4.3, 5.7, 0], 0.34, 0.53, iron, M.Alloy, 10);
  m.rod([-4.3, 5.64, 0], [-4.3, 5.83, 0], 0.66, 0.66, brass, M.Alloy, 10);
  m.rod([-1.97, 4.24, 0], [-1.97, 5.08, 0], 0.51, 0.49, brass, M.Alloy, 10);
  m.rod([-5.76, 4.33, 0], [-5.31, 4.33, 0], 0.29, 0.38, 0xffe7a2, M.Glow, 9);
  m.box([3.82, 3.28, 0], [3.28, 3.35, 3.47], 0x27504b, M.Shell);
  m.box([3.82, 5.02, 0], [4.21, 0.36, 3.97], iron, M.Alloy);
  m.box([-5.83, 1.08, 0], [0.39, 1.01, 3.55], red);
  for (const s of sides) {
    m.box([3.77, 3.91, 1.75 * s], [2.4, 1.36, 0.12], 0x658995, M.Window);
    m.box([3.86, 3.91, 1.86 * s], [0.12, 1.42, 0.14], brass);
    m.box([-0.81, 2.3, 1.36 * s], [8.29, 0.16, 0.11], brass, M.Alloy);
    m.box([3.83, 2.9, 1.75 * s], [3.31, 0.19, 0.11], brass, M.Alloy);
  }
  for (const x of [-4.96, -3.14, -0.92, 1.4])
    m.rod([x, 3.27, 0], [x + 0.119, 3.27, 0], 1.302, 1.302, brass, M.Alloy, 12);
  cargo.forEach((color, i) => {
    const x = 11 + 10 * i;
    m.box([x - 0.18, 1.51, 0], [10.31, 0.34, 1.91], iron);
    m.box([x, 2.72, 0], [9.24, 2.33, 3.29], color, M.Shell);
    for (const s of sides) {
      m.box([x, 3.94, 1.65 * s], [9.44, 0.19, 0.19], steel);
      m.box([x, 1.67, 1.65 * s], [9.44, 0.29, 0.22], iron);
      for (let a = -4; a <= 4; a += detail ? 1 : 2)
        m.box([x + a, 2.74, 1.67 * s], [0.123, 2.27, 0.14], tint(color, 0.66));
    }
    // 谷堆只在该节装满后露出车沿。
    m.bone = 13 + i;
    m.ellipsoid([0, 0, 0], [4.44, 0.74, 1.62], tint(color, 1.25), M.Matte, detail ? 12 : 7);
    m.bone = 0;
  });
  centers.forEach((_, i) => {
    m.bone = i + 1;
    const r = i < 3 ? 1.01 : 0.74;
    for (const s of sides) {
      m.rod([0, 0, s * 1.05], [0, 0, s * 1.34], r, r, iron, M.Alloy, detail ? 14 : 8);
      if (!detail) continue;
      m.rod([0, 0, s * 1.34], [0, 0, s * 1.4], r * 0.81, r * 0.81, steel, M.Alloy, 12);
      for (let j = 0; j < 3; j++)
        m.at(
          [0, 0, s * 1.41],
          0,
          () => m.box([0, 0, 0], [0.102, 1.64 * r, 0.12], iron),
          0,
          (Math.PI * j) / 3,
        );
      m.rod([0, 0, s * 1.45], [0, 0, s * 1.55], 0.24, 0.24, i < 3 ? red : iron, M.Alloy, 7);
    }
  });
  for (let i = 0; i < 5; i++) {
    m.bone = 17 + i;
    m.ellipsoid([0, 0, 0], [0.98, 0.76, 1], 0xc8c1af, M.Matte, detail ? 8 : 5);
  }
  return m;
}

export function railway(device: Device, v: Farmland, book: Book) {
  const track = bridge().upload(device),
    tube = pier().upload(device);
  const spans: Actor[] = [];
  for (let x = -220; x <= 220; x += 40)
    spans.push({
      x,
      y: book.height,
      z: 0,
      radius: 21,
      shape: track,
      pose: pose([x, book.height, 0]),
      reflect: false,
    });
  // 桥墩共享几何，按两岸和河床的基座高度确定可见性。
  const piers: Actor[] = book.piers.map(([x, z]) => ({
    x,
    y: v.ground(x, z) + 4,
    z,
    radius: 14,
    shape: tube,
    pose: pose([x, book.height, 0]),
    reflect: false,
  }));
  const engines = [convoy(false).upload(device), convoy(true).upload(device)];
  const rig = skeleton();
  return (list: Actor[], f: FarmFrame, eye: V3) => {
    const t = f.train;
    if (!t) return;
    const high = eye[1] > book.height - 2.1 && Math.abs(eye[2]) < 27 && Math.abs(f.trip.z) < 16;
    for (const span of spans) if (!high || Math.abs(span.x - eye[0]) > 33) list.push(span);
    list.push(...piers);
    const seconds = f.railTime ?? f.trip.tick / v.rules.rate;
    const u = seconds - (t.due / v.rules.rate - book.interval);
    // 发车前减速停车，结算后从原位起步。开局第一班从东侧驶入。
    const incoming = !t.no || u > book.interval * 0.5;
    const motion = incoming
      ? Math.max(0, (book.interval - 4 - u) / (t.no ? book.interval * 0.5 - 4 : book.interval - 4))
      : Math.max(0, u / (book.interval * 0.5));
    const x = -21 + (incoming ? 1 : -1) * 318 * motion * motion;
    if (x > 246 || x < -305 || (high && Math.abs(x + 20 - eye[0]) < 51)) return;
    const root = pose([x, book.height + 0.09, 0]);
    rig.bones.set(root);
    centers.forEach((at, i) => {
      const r = i < 3 ? 1.01 : 0.74;
      rig.put(i + 1, root, [at, r, 0], 0, 0, -x / r);
    });
    cargo.forEach((_, i) => {
      const filled = incoming ? t.bins[i] >= t.need : t.last.includes(i);
      rig.put(13 + i, root, [11 + i * 10, filled ? 3.8 : 2.61, 0]);
    });
    for (let i = 0; i < 5; i++) {
      const a = (seconds * 0.91 + i * 0.2) % 1;
      rig.put(
        17 + i,
        root,
        [-4.3 + a * (2.14 + 10.7 * motion), 5.83 + 5.9 * a, 0.29 * Math.sin(seconds * 2 + i)],
        0,
        0,
        seconds + i,
        Math.sin(Math.PI * a) * 1.14 + 0.17,
      );
    }
    const near = Math.hypot(x + 20 - eye[0], eye[2]) < 74;
    list.push({
      x: x + 20,
      y: book.height + 4,
      z: 0,
      radius: 30,
      shape: engines[Number(near)],
      pose: rig.bones,
      reflect: false,
      shadow: engines[0],
    });
  };
}
