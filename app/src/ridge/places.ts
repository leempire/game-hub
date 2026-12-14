import { creek } from './banks';
import type { BufferSet, Device } from '../cape/gl';
import { seeded, type V3 } from '../cape/space';
import { Material as M, Sculpt, tint } from './sculpt';
import type { Visible } from './terrain';
import type { Valley } from './world';
import { pavilion, bambooRaft, cairn } from './landmarks';

const beam = 0x71432b,
  cedar = 0xa86c41,
  plank = 0xb28e65,
  dark = 0x342925;
const paint = 0x804235,
  rim = 0xe6cba3,
  iron = 0x35404a,
  rope = 0xb79874;
const sides = [-1, 1];
const wood = M.Timber;

function gable(m: Sculpt, x: number, z: number, y: number, rise: number, roof: number) {
  const lean = Math.atan2(rise, x + 0.58);
  const span = Math.hypot(x + 0.58, rise);
  for (const s of sides) {
    const r = z + 0.73;
    m.triangle([-x, y, z * s], [x, y, z * s], [0, y + rise, z * s], cedar, wood);
    m.box([0, y + 0.08, z * s], [x * 2 + 0.23, 0.181, 0.175], dark, wood);
    m.at(
      [(s * (x + 0.58)) / 2, y + rise / 2, 0],
      0,
      () => {
        m.box([0, 0.018, 0], [span + 0.081, 0.17, 2 * r], roof, M.Alloy);
        for (let j = -r; j <= r; j += 0.41)
          m.box([0, 0.125, j], [span + 0.06, 0.032, 0.046], tint(roof, 0.69), M.Alloy);
        for (const k of sides) m.box([0, -0.049, k * r], [span + 0.13, 0.246, 0.078], rim, wood);
      },
      0,
      -s * lean,
    );
    m.box([s * (x + 0.59), y, 0], [0.128, 0.235, 2 * r], beam, wood);
  }
  m.rod(
    [0, y + rise + 0.053, -z - 0.812],
    [0, y + rise + 0.053, z + 0.812],
    0.142,
    0.142,
    iron,
    M.Alloy,
  );
}

function pane(m: Sculpt, w: number, h: number, lit = false) {
  m.box([0, 0, 0], [w + 0.21, h + 0.22, 0.08], dark, wood);
  m.box([0, 0, 0.048], [w, h, 0.032], lit ? 0xebac5a : 0x294052, lit ? M.Glow : M.Window);
  for (const k of [-1, 0, 1]) {
    m.box([(k * w) / 2, 0, 0.092], [0.063, h + 0.093, 0.082], rim, wood);
    m.box([0, (k * h) / 2, 0.092], [w + 0.047, 0.067, 0.087], rim, wood);
  }
  m.box([0, -h / 2 - 0.091, 0.068], [w + 0.34, 0.069, 0.346], cedar, wood);
}

function cabin(m: Sculpt, w: number, d: number, h: number, green: boolean) {
  const r = seeded(343);
  const e = h - 2.08;
  m.box([0, 0.002, 0], [w * 2 + 0.26, 0.79, d * 2 + 0.26], 0xbab5a9, M.Boulder);
  m.box([0, e * 0.49, 0], [w * 2 - 0.12, e, d * 2 - 0.12], dark, wood);
  for (let y = 0.41; y < e; y += 0.231)
    for (const s of sides) {
      const c = tint(cedar, 0.76 + r() * 0.41);
      m.rod([-w - 0.2, y + s * 0.054, d * s], [w + 0.2, y + s * 0.054, d * s], 0.144, 0.144, c, wood, 9);
      m.rod([w * s, y, -d - 0.193], [w * s, y, d + 0.193], 0.131, 0.131, c, wood, 9);
      for (const k of sides)
        m.ellipsoid([w * k, y, d * s + s * 0.196], [0.125, 0.121, 0.016], plank, wood, 8);
    }
  gable(m, w, d, e, h - e, green ? 0x40504a : paint);
  m.box([w * 0.57, e + 0.923, -1.2], [0.66, 3.21, 0.72], 0xac9583, M.Boulder);
  m.box([w * 0.57, e + 2.55, -1.2], [0.82, 0.139, 0.861], iron, M.Alloy);
  for (const s of sides) {
    m.at([s * (w + 0.163), 1.93, 0], (-s * Math.PI) / 2, () => pane(m, 1.841, 1.174, true));
    for (const k of sides)
      m.at([k * w * 0.602, 1.951, s * (d + 0.166)], s === 1 ? 0 : Math.PI, () =>
        pane(m, 1.336, 1.343, k === -1),
      );
    m.box([0, 1.51, s * (d + 0.18)], [1.47, 2.49, 0.162], dark, wood);
    for (let j = -3; j <= 3; j++)
      m.box([j * 0.173, 1.51, s * (d + 0.283)], [0.166, 2.337, 0.081], tint(paint, 1.29), wood);
    m.box([0.45, 1.39, s * (d + 0.34)], [0.146, 0.166, 0.103], iron, M.Alloy);
    m.ellipsoid([0.47, 1.39, s * (d + 0.408)], [0.056, 0.061, 0.061], sand, M.Alloy);
    m.at([0, 2.092, s * (d + 0.332)], s === 1 ? 0 : Math.PI, () => pane(m, 0.653, 0.659));
    m.box([0, 0.241, s * (d + 0.473)], [2.126, 0.429, 1.01], beam, wood);
    m.box([0, 0.11, s * (d + 1.02)], [2.34, 0.211, 0.448], plank, wood);
    m.box([0, 2.988, s * (d + 0.432)], [2.321, 0.117, 0.914], iron, M.Alloy);
    m.box([0.806, 2.338, s * (d + 0.31)], [0.179, 0.326, 0.224], 0xffba58, M.Glow);
  }
}

const sand = 0xe3bc63;
function tower(m: Sculpt) {
  for (const i of sides)
    for (const s of sides) {
      m.rod([i * 1.92, -0.73, s * 1.92], [i * 1.34, 7.61, s * 1.34], 0.17, 0.138, beam, wood, 9);
      for (let level = 0; level < 3; level++) {
        const y = level * 2.48,
          k = 1.93 - level * 0.19;
        m.rod([i * k, y, s * k], [-i * (k - 0.19), y + 2.48, s * (k - 0.19)], 0.091, 0.096, plank, wood);
        m.rod([i * k, y, s * k], [i * (k - 0.19), y + 2.48, -s * (k - 0.19)], 0.091, 0.096, cedar, wood);
      }
    }
  for (let j = 0; j < 27; j++)
    m.rod([-0.433, j * 0.275, -1.944], [0.433, j * 0.275, -1.944], 0.045, 0.045, iron, M.Alloy, 5);
  for (const s of sides) m.box([s * 0.419, 3.64, -1.944], [0.088, 7.75, 0.088], iron, M.Alloy);
  m.box([0, 7.51, 0], [5.31, 0.23, 5.31], beam, wood);
  m.box([0, 8.936, 0], [3.42, 2.76, 3.42], paint, wood);
  for (let k = 0; k < 4; k++)
    m.at([0, 0, 0], k * 1.57079632679, () => {
      m.at([0, 9.41, 1.72], 0, () => pane(m, 2.78, 1.25, true));
      for (let j = -4; j <= 4; j++) m.box([j * 0.619, 8.11, 2.47], [0.074, 1.21, 0.074], plank, wood);
      m.box([0, 8.66, 2.47], [5.12, 0.101, 0.13], plank, wood);
    });
  gable(m, 1.733, 1.722, 10.31, 1.5, iron);
  m.rod([1.85, 7.51, 2.13], [1.85, 13.61, 2.13], 0.044, 0.022, iron, M.Alloy);
  m.panel(
    [1.87, 13.55, 2.13],
    [3.49, 13.23, 2.38],
    [3.29, 12.47, 2.36],
    [1.87, 12.719, 2.13],
    0xf27523,
    M.Shell,
  );
}

function pier(m: Sculpt, v: Valley) {
  const [a, b, l, r, h] = v.data.pier,
    mid = (r + l) / 2;
  const n = Math.ceil((b - a) / 0.231);
  const rng = seeded(414);
  for (let i = 0; i < n; i++) {
    const d = (b - a) / n;
    m.box(
      [a + d * (i + 0.5), h - 0.11, mid],
      [d - 0.011, 0.22, r - l + rng() * 0.08],
      tint(plank, 0.82 + 0.241 * rng()),
      wood,
    );
  }
  for (const z of [l + 0.19, r - 0.19]) {
    m.box([(a + b) / 2, h - 0.307, z], [b - a, 0.334, 0.26], beam, wood);
    for (let x = a + 0.2; x <= b; x += 3.44) {
      const w = h + 0.56 + 0.21 * rng();
      m.rod([x, -4, z], [x, w, z], 0.156, 0.121, beam, wood, 10);
      m.ellipsoid([x, w, z], [0.123, 0.03, 0.121], cedar, wood, 10);
      m.rod([x, w - 0.16, z], [x, w - 0.068, z], 0.129, 0.129, rope, M.Canvas, 10);
      if (x + 3.44 < b)
        m.tube(
          [
            [x, w - 0.123, z],
            [x + 1.71, h + 0.19, z],
            [x + 3.44, h + 0.526, z],
          ],
          [0.023, 0.026, 0.023],
          rope,
          M.Canvas,
        );
    }
  }
}

// 由下而上在回声瀑背后的陡坡上找等高线。岩板前端错开，根部收进崖壁，
// 深水槽少长苔，两侧的石缝保留浅绿。全部并入瀑布已有的静态网格。
function ledges(m: Sculpt, v: Valley) {
  const random = seeded(13577);
  function wall(z: number, y: number) {
    let a = -243,
      b = -222;
    for (let i = 0; i < 9; i++) {
      const x = (a + b) * 0.5;
      if (v.height(x, z) > y) a = x;
      else b = x;
    }
    return (a + b) * 0.5;
  }
  for (let base = 1.94; base < 30; ) {
    const height = Math.min(31.29 - base, 0.72 + random() * 2.17);
    const lean = (random() - 0.5) * 0.136;
    for (let start = -56 + 4.98 * random(); start < -24; ) {
      const width = 1.39 + random() * 3.71;
      const outer = Math.min(1, Math.abs(start + width * 0.5 + 39) / 8);
      const reach = (0.15 + 1.04 * random()) * (0.21 + 0.68 * outer);
      const color = tint(0xb9c3c8, 0.81 + 0.179 * random());
      const moss = outer > 0.61 && random() < 0.7;
      const slices = [
        0,
        0.111 + 0.08 * random(),
        0.46 + random() * 0.13,
        0.82 + random() * 0.1,
        1,
      ].map((t, i) => {
        const z = start + width * t;
        const y =
          base + lean * (z + 39) + 0.43 * Math.sin(z * 0.42 + base * 0.094) + random() * 0.361;
        const f = wall(z, Math.min(30.9, Math.max(2.31, y + height * 0.61)));
        const edge = Math.min(1, Math.max(0, (15.2 - Math.abs(z + 39)) * 0.34));
        // 水帘最下段贴近潭边，岩板在水下收回，避免穿过水面。
        const lip =
          f -
          1.16 +
          edge * (1.11 + (i === 0 || i === 4 ? -0.57 : reach * (0.47 + random() * 0.959)));
        const x = Math.abs(z + 39) < 5.84 ? Math.min(lip, -228.38 - 0.174 * y) : lip;
        const top = y + height * (0.94 + random() * 0.26);
        const layer = (random() - 0.57) * 0.4;
        const offset = (random() - 0.5) * 0.53;
        return [
          [f - 1.86, y - 0.12, z],
          [x - 0.17, y + 0.04, z + offset],
          [x + 0.049 + layer, y + (0.22 + random() * 0.21) * height, z - offset * 0.57],
          [x - 0.077 - layer, top - height * 0.13, z + offset * 0.41],
          [x - 0.53, top, z - offset * 0.66],
          [f - 2.17, top + 0.073, z],
        ] as V3[];
      });
      for (let i = 1; i < slices.length; i++) {
        const a = slices[i - 1],
          b = slices[i];
        for (let j = 0; j < 5; j++)
          m.panel(
            a[j],
            a[j + 1],
            b[j + 1],
            b[j],
            j >= 3 && moss ? 0x9ca45d : j === 0 ? tint(color, 0.768) : color,
            M.Boulder,
          );
      }
      start += width * (0.658 + 0.26 * random());
    }
    base += height * 0.904;
  }
}

function falls(m: Sculpt, v: Valley) {
  const rng = seeded(133);
  for (let i = 0; i < 30; i++) {
    const x = -227.57 + rng() * 2.31,
      z = -44.617 + rng() * 11.26;
    m.ellipsoid(
      [x, v.height(x, z) + 0.062, z],
      [1.21 * rng() + 0.41, 0.063 + rng() * 0.17, 0.27 + rng() * 0.626],
      0xefefef,
      M.Foam,
      8,
    );
  }
  ledges(m, v);
  // 岸边湿石埋入河床，远离标牌和附近的动物。
  for (let i = 0; i < 64; i++) {
    const x = -225.14 + rng() * 30;
    const z = creek(x, (i % 2 ? 1 : -1) * (0.91 + rng() * 0.17));
    const r = (0.095 + 0.87 * rng() ** 2) * Math.min(1, 0.22 + Math.abs(x + 219) * 0.17);
    m.ellipsoid(
      [x, v.height(x, z) - 0.087 * r, z],
      [r, r * 0.577, r * 0.73],
      tint(0xbec3b3, 0.762 + rng() * 0.43),
      M.Boulder,
      7,
      0.61,
    );
  }
  const bank = (x: number, f: number): V3 => {
    const z = creek(x, f);
    return [x, v.height(x, z) + 0.097, z];
  };
  for (let i = 0; i < 58; i++)
    for (let j = -4; j < 4; j++) {
      const x = -228 + i * 0.97;
      m.panel(
        bank(x, j / 4),
        bank(x, (j + 1) / 4),
        bank(x + 0.97, (j + 1) / 4),
        bank(x + 0.97, j / 4),
        0x589693,
        M.Cascade,
      );
    }
}

function marker(m: Sculpt, alpine: boolean) {
  m.rod([0, -0.6, 0], [0, 2.35, 0], 0.096, 0.071, beam, wood, 10);
  m.box([0, 1.953, 0], [1.33, 0.33, 0.094], alpine ? paint : cedar, wood);
  m.box([0, 1.557, 0], [1.04, 0.308, 0.089], 0x344638, wood);
  for (const s of sides) {
    m.triangle(
      [0.661, 2.119, s * 0.046],
      [0.856, 1.951, s * 0.046],
      [0.661, 1.791, s * 0.046],
      cedar,
      wood,
    );
    m.triangle(
      [-0.51, 1.407, s * 0.043],
      [-0.721, 1.551, s * 0.043],
      [-0.51, 1.71, s * 0.043],
      0x344638,
      wood,
    );
    m.triangle([-0.51, 1.861, s * 0.053], [-0.39, 2.051, s * 0.053], [-0.28, 1.861, s * 0.053], rim);
    m.box([0.14, 1.961, s * 0.053], [0.627, 0.033, 0.004], rim);
    m.box([-0.12, 1.554, s * 0.05], [0.426, 0.045, 0.004], rim);
  }
}

// 观景台两侧的小碎石沿着实测地表埋入，留出路口和正中的相机视野。
function ledge(m: Sculpt, v: Valley) {
  const origin = v.data.places[0],
    area = v.data.area;
  const originHeight = v.height(origin.x, origin.z);
  const rand = seeded(area === 'wuling' ? 8662 : area === 'yamdrok' ? 14256 : 727);
  const c = Math.cos(origin.yaw),
    s = Math.sin(origin.yaw);
  for (const side of [-1, 1]) {
    const broad = area === 'kanas' ? side < 0 : side > 0;
    const across = side * ((broad ? 3.66 : 2.94) + rand() * 0.4);
    for (let i = 0; i < 22; i++) {
      const offset = across + (rand() - 0.5) * (i > 4 ? 4.3 : 1.84);
      if (Math.abs(offset) < 1.62) continue;
      const near = rand() * (i > 4 ? 3.31 : 1.2) - 0.93;
      const x = origin.x + offset * c + near * s,
        z = origin.z + offset * s - near * c;
      const y = v.height(x, z);
      if (y < originHeight - 1.28) continue;
      const r =
        (i === 0 ? 0.82 : i < 4 ? 0.25 + rand() * 0.28 : 0.058 + rand() ** 2 * 0.155) *
        (broad ? 1.23 : 0.768);
      const flat = area === 'wuling' ? 0.393 : 0.523;
      m.at(
        [x, y - r * 0.198, z],
        rand() * 2.7,
        () => {
          const color = area === 'yamdrok' ? 0xfce1bb : area === 'wuling' ? 0xcaccbc : 0xf0e9d9;
          m.shape(
            [
              [-0.59 * r, 0.63 * r, 0.65 * r],
              [0.057 * r, 1.12 * r, 0.77 * r],
              [flat * r, 0.807 * r, 0.478 * r],
              [flat * 1.18 * r, 0.425 * r, 0.342 * r, 0.113 * r],
              [flat * 1.21 * r, 0.006 * r, 0.006 * r, 0.183 * r],
            ],
            tint(color, 0.736 + rand() * 0.36),
            M.Boulder,
            9,
            0.622,
            0.156,
          );
        },
        rand() * 0.31 - 0.17,
        rand() * 0.23 - 0.136,
      );
    }
  }
}

export function places(device: Device, v: Valley) {
  const list: { mesh: BufferSet; x: number; y: number; z: number; r: number }[] = [];
  const add = (m: Sculpt, x: number, z: number, r: number) => {
    list.push({ mesh: m.upload(device), x, y: v.height(x, z), z, r });
  };
  for (const [i, [x, z, w, d, h]] of v.data.huts.entries()) {
    const m = new Sculpt();
    m.at([x, v.height(x, z), z], 0, () => {
      if (v.data.area === 'dunhuang') pavilion(m, w, d, h);
      else if (i === 2) tower(m);
      else cabin(m, w, d, h, i === 1);
    });
    add(m, x, z, Math.max(19, h + 6));
  }
  if (!v.data.area || v.data.area === 'songhu') {
    const dock = new Sculpt();
    pier(dock, v);
    add(dock, 136, 42, 23);
    const waterfall = new Sculpt();
    falls(waterfall, v);
    add(waterfall, -203, -39, 51);
  }
  if (v.data.vista && ['kanas', 'yamdrok', 'wuling'].includes(v.data.area ?? '')) {
    const m = new Sculpt();
    ledge(m, v);
    add(m, v.data.places[0].x, v.data.places[0].z, 9);
  }
  if (v.data.raft) {
    const [x, z, yaw] = v.data.raft;
    const vessel = new Sculpt();
    vessel.at([x, 0, z], yaw, () => bambooRaft(vessel));
    add(vessel, x, z, 18);
  }
  for (const [i, p] of v.data.places.entries()) {
    const m = new Sculpt();
    // 路标位于观景方向的侧后方，避免遮住第一视角取景。
    const side = i === 0 ? -4.1 : 4.26;
    const x = p.x + side * Math.cos(p.yaw) - 2.65 * Math.sin(p.yaw),
      z = p.z + 2.65 * Math.cos(p.yaw) + side * Math.sin(p.yaw);
    if (v.height(x, z) < -0.06) continue;
    m.at([x, v.height(x, z), z], p.yaw + 0.18, () =>
      v.data.area === 'yamdrok' ? cairn(m) : marker(m, i === 3),
    );
    add(m, x, z, 4);
  }
  return (visible: Visible) => {
    for (const a of list) if (visible(a.x, a.y, a.z, a.r)) device.draw(a.mesh);
  };
}

export function boulders(device: Device, v: Valley) {
  const grid = new Map<number, number[][]>();
  for (const [kind, x, z, r] of v.data.objects) {
    if (kind !== 1) continue;
    const key = Math.floor(x / 128) * 1024 + Math.floor(z / 128);
    const a = grid.get(key) ?? [];
    a.push([x, z, r]);
    grid.set(key, a);
  }
  const regions: { mesh: BufferSet; x: number; z: number; box: ReturnType<Sculpt['bounds']> }[] = [];
  const rng = seeded(7291);
  for (const rocks of grid.values()) {
    const m = new Sculpt(false);
    const x = Math.floor(rocks[0][0] / 128) * 128 + 64,
      z = Math.floor(rocks[0][1] / 128) * 128 + 64;
    for (const [a, b, r] of rocks) {
      const y = v.height(a, b);
      m.at(
        [a, y - r * 0.092, b],
        rng() * 6.28,
        () => {
          const c = tint(y > 130 ? 0xf9fbfe : 0xdbdcd4, 0.77 + rng() * 0.38);
          m.shape(
            [
              [-r * 0.83, r * 0.7, r * 0.7],
              [-r * 0.063, r * 1.03, r * 0.882],
              [r * 0.52, r * 0.844, r * 0.64],
              [r * 0.84, r * 0.453, r * 0.39, r * 0.062, -r * 0.071],
              [r * 0.887, r * 0.003, r * 0.003],
            ],
            c,
            M.Boulder,
            12,
            0.81,
            0.102,
          );
        },
        rng() * 0.46 - 0.23,
        rng() * 0.474 - 0.237,
      );
    }
    regions.push({ mesh: m.upload(device), x, z, box: m.bounds() });
  }
  return (visible: Visible, eye: V3) => {
    for (const t of regions) {
      // 149 米是原有的水下和阴影距离容差。保留它单独判断远近，视锥边界使用真实顶点。
      const b = t.box;
      if (
        (eye[0] - t.x) ** 2 + (eye[2] - t.z) ** 2 < 289 ** 2 &&
        visible(b.x, b.y, b.z, 149, b.dx, b.dy, b.dz)
      )
        device.draw(t.mesh);
    }
  };
}
