import { Mesh, Surface as M, shade } from './mesh';
import { seeded, type V3 } from './space';
import { TAU, type Chart, type Island, type Pier } from './helm';

type Random = () => number;
const stone = 0xc4b299,
  concrete = 0xc6b9a3,
  pearl = 0xf7f3e5,
  slate = 0x354855,
  metal = 0x97a8ac,
  red = 0xc74423,
  blue = 0x175973;
export interface Block {
  mesh: Mesh;
  x: number;
  z: number;
  radius: number;
  range: number;
  name: string;
}

function scatterRock(
  m: Mesh,
  r: Random,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  tint: number,
  mat = M.Stone,
  n = 6,
) {
  const edge: V3[] = [];
  for (let i = 0; i < n; i++) {
    const t = ((i + r() * 0.35) * TAU) / n;
    edge.push([x + w * Math.sin(t), y + h * (r() * 0.4 - 0.14), z + d * Math.cos(t)]);
  }
  const top: V3 = [x + (r() - 0.5) * w * 0.68, y + h, z + (r() - 0.5) * d * 0.6],
    bottom: V3 = [x, y - h, z];
  for (let i = 0; i < n; i++) {
    const a = edge[i],
      b = edge[(i + 1) % n];
    m.tri(a, b, top, shade(tint, 0.9 + 0.15 * r()), mat);
    m.tri(b, a, bottom, shade(tint, 0.67 + 0.15 * r()), mat);
  }
}

function pine(m: Mesh, r: Random, x: number, y: number, z: number, h: number, thin: boolean) {
  const tint = shade([0xa9bcb0, 0xa1b4b3, 0xc3cba8, 0xbfcfbd, 0xb2c5aa][Math.floor(r() * 5)], r() * 0.31 + 0.77);
  const base: V3 = [x, y - 0.35, z],
    joint: V3 = [x + h * (r() - 0.5) * 0.06, y + h * 0.53, z];
  m.tube(base, joint, h * 0.028, 0x654b32, M.Timber, 5, h * 0.019, false);
  m.tube(joint, [x, y + h * 0.87, z], h * 0.019, 0x644723, M.Timber, 4, 0.017, false);
  const phase = r() * Math.PI;
  if (thin) {
    for (let i = 0; i < 6; i++) {
      const level = i >> 1;
      const center: V3 = [x, y + h * (0.416 + level * 0.22), z];
      m.tuft(
        center,
        h * (0.161 - level * 0.024),
        h * (0.309 - level * 0.043),
        phase + i * 1.41,
        (r() - 0.5) * 0.32,
        shade(tint, 0.67 + level * 0.102),
      );
    }
    return;
  }
  const w = h * (0.265 + r() * 0.14);
  for (let i = 0; i < 6; i++) {
    const t = i * 2.386 + phase,
      dx = Math.cos(t) * w * 0.585,
      dz = Math.sin(t) * w * 0.585;
    const tip: V3 = [x + dx, y + h * (0.681 + i * 0.041), z + dz];
    if (i % 2 === 0) m.tube(joint, tip, h * 0.012, 0x65442e, M.Timber, 4, 0.028, false);
    m.tuft(
      tip,
      w * (r() * 0.38 + 0.598),
      h * (0.135 + r() * 0.101),
      t,
      0.39 - r() * 0.829,
      shade(tint, 0.898 + i * 0.048),
    );
    m.tuft(tip, w * 0.61, h * 0.201, t + 1.39, 0.824 + r() * 0.68, shade(tint, 0.776 + i * 0.051));
  }
}

function beacon(m: Mesh, x: number, y: number, z: number) {
  m.at([x, y, z], 0, () => {
    m.pillar([0, 0, 0], 2.1, 4.4, 0xa68c71, M.Stone, 14, 3.84);
    m.pillar([0, 2, 0], 10.1, 3.2, pearl, M.Plaster, 22, 2.42);
    m.pillar([0, 12, 0], 4.18, 2.47, red, M.Plaster, 22, 2.08);
    m.pillar([0, 16, 0], 3.9, 2.12, pearl, M.Plaster, 22, 1.87);
    m.pillar([0, 19.6, 0], 0.96, 1.96, stone, M.Stone, 20, 2.57);
    m.pillar([0, 20.5, 0], 0.23, 2.7, slate, M.Metal, 24);
    m.pillar([0, 20.68, 0], 0.38, 1.76, slate, M.Metal, 20);
    m.pillar([0, 21, 0], 1.82, 1.49, 0xffca75, M.Glow, 20);
    m.pillar([0, 22.8, 0], 0.3, 1.92, slate, M.Metal, 20);
    m.pillar([0, 23.1, 0], 1.67, 1.83, red, M.Metal, 20, 0.24);
    m.pillar([0, 24.71, 0], 1.68, 0.072, slate, M.Metal);
    const rim: V3[] = [];
    for (let i = 0; i <= 12; i++) {
      const a = (TAU * i) / 12;
      rim.push([Math.cos(a) * 2.47, 21.77, Math.sin(a) * 2.47]);
      if (i === 12) continue;
      m.at([0, 0, 0], a, () => {
        m.pillar([2.47, 20.6, 0], 1.2, 0.057, slate, M.Metal, 5);
        m.pillar([1.49, 21, 0], 1.91, 0.086, slate, M.Metal, 5);
        if (i % 3 === 0) {
          for (const [h, d] of [
            [6, 2.87],
            [10, 2.56],
            [17.7, 2.01],
          ]) {
            m.box([0, h, d], 0.72, 1.32, 0.27, slate, M.Glass);
            m.box([0, h - 0.71, d], 0.95, 0.16, 0.43, grayStone, M.Plaster);
          }
        }
      });
    }
    m.rail(rim, 0.064, slate);
  });
}
const grayStone = 0xb0a89a;

function land(m: Mesh, feature: Island, idx: number, r: Random) {
  const [x, z, radius, height] = feature;
  const steps = radius > 24 ? 58 : 15;
  const layer = Array.from({ length: steps }, (_, i) => {
    const a = (i * TAU) / steps;
    return [Math.sin(a), Math.cos(a), r() - 0.5, r() - 0.5];
  });
  m.smooth(() => {
    let prev: V3[] = [];
    // 不规则山脊与风化带，水线半径仍是服务端碰撞边界。
    for (const [ratio, y, variation, roughness, col, mat] of [
      [1, -1 / height, 0, 0, 0x5d6353, M.Stone],
      [1, 0.01, 0, 0, 0x605944, M.Stone],
      [0.96, Math.min(0.22, 1.56 / height), 0.055, 0.13, 0xbda78e, M.Stone],
      [0.83, 0.52, 0.18, 0.37, 0xccc2ae, M.Cliff],
      [0.65, 0.77, 0.24, 0.29, stone, M.Cliff],
      [0.45, 0.925, 0.18, 0.13, 0x8e8a54, M.Sand],
      [0.2, 1, 0.1, 0.06, 0x868753, M.Sand],
      [0, 1, 0, 0, 0x8a8657, M.Sand],
    ]) {
      const ring = layer.map(([dx, dz, a, b]): V3 => {
        const rad = (ratio + variation * a) * radius;
        return [x + dx * rad, height * (y + roughness * b), z + dz * rad];
      });
      if (prev.length)
        for (let j = 0; j < steps; j++) {
          const next = (j + 1) % steps,
            tint = shade(col, 0.973 + r() * 0.054);
          m.tri(prev[j], prev[next], ring[next], tint, mat);
          if (ratio) m.tri(prev[j], ring[next], ring[j], tint, mat);
        }
      prev = ring;
    }
  }, 0.024);
  for (let j = 0; j < radius * 1.095; j++) {
    const theta = r() * TAU,
      s = Math.min(5.6, radius * 0.16) * (0.33 + r() * 0.89),
      a = radius - s * 0.841;
    scatterRock(
      m,
      r,
      x + Math.cos(theta) * a,
      0.4,
      z + Math.sin(theta) * a,
      s,
      s * (0.72 + r()),
      s,
      shade(0xaea18b, 0.8 + r() * 0.33),
      M.Cliff,
      8,
    );
  }
  if (radius < 14) return;
  for (let j = 0; j < radius * 1.4; j++) {
    const theta = r() * TAU,
      f = Math.sqrt(r()) * 0.682;
    if (idx === 0 && f < 0.27) continue;
    const dx = Math.cos(theta) * f,
      dz = Math.sin(theta) * f;
    pine(m, r, x + dx * radius, height * (0.906 - 0.81 * f * f) - 0.67, z + dz * radius, 4 + r() * 7.4, r() > 0.66);
  }
  if (!idx) beacon(m, x, height - 0.45, z);
}

// 远处重叠山脊。每层使用连续极坐标，转向一周没有接缝。
export function horizon() {
  const m = new Mesh(),
    r = seeded(428);
  m.smooth(() => {
    for (let layer = 0; layer < 3; layer++) {
      const steps = 390,
        dist = 626 + layer * 162;
      const heights = Array.from({ length: steps }, (_, i) => {
        const a = (i * TAU) / steps;
        return Math.max(
          -4,
          (0.94 +
            0.48 * Math.cos(5 * a + layer * 1.4) +
            0.38 * Math.sin(9 * a - layer) +
            0.138 * Math.cos(16 * a) +
            0.079 * Math.cos(35 * a + layer) +
            0.052 * Math.cos(72 * a) +
            0.066 * r()) *
            (51 + layer * 25) -
            0.56 * Math.abs(Math.cos(a)) ** 8 * 98,
        );
      });
      const ring = (i: number, s: number, h: number): V3 => {
        const a = (TAU * i) / steps;
        return [dist * Math.sin(a) * s, Math.max(-8, heights[i % steps] * h), dist * Math.cos(a) * s];
      };
      for (let i = 0; i < steps; i++) {
        const near = ring(i, 0.79, 0),
          next = ring(i + 1, 0.79, 0);
        near[1] = next[1] = -14;
        const top = ring(i, 1, 1),
          far = ring(i + 1, 1, 1);
        const mid = ring(i, 0.885, 0.63),
          mid2 = ring(i + 1, 0.885, 0.63);
        const tint = shade([0x526451, 0x616d66, 0x637076][layer], 0.89 + r() * 0.18);
        m.quad(near, next, mid2, mid, tint, M.Cliff);
        m.quad(mid, mid2, far, top, shade(tint, 1.15), M.Cliff);
      }
    }
  }, 0.04);
  return m;
}

function villa(m: Mesh, r: Random, w: number, h: number, d: number, detail: boolean) {
  const plaster = [0xefdcb6, 0xffefd0, 0xefc089, 0xf5e4ce, 0xc88569, 0xe5ae76][Math.floor(r() * 6)];
  const tile = shade(0xb5512d, 0.87 + r() * 0.31);
  const shutters = r() > 0.5 ? 0x386359 : blue;
  m.box([0, h * 0.5, 0], w, h, d, plaster, M.Plaster);
  const x = w / 2 + 0.42,
    z = d / 2 + 0.49,
    rise = d * 0.27;
  for (const side of [-1, 1]) {
    const t = side * x;
    m.tri([t, h, -z], [t, h, z], [t, h + rise, 0], plaster, M.Plaster);
    const end = side * z;
    m.quad([-x, h, end], [x, h, end], [x, h + rise, 0], [-x, h + rise, 0], tile, M.Tile);
    m.box([0, h - 0.07, end], x * 2, 0.17, 0.15, 0x73503a, M.Timber);
  }
  m.tube([-x, h + rise, 0], [x, h + rise, 0], 0.146, tile, M.Tile, 6);
  m.box([x * 0.63, h + rise * 0.82, -z * 0.36], 0.64, 2.5, 0.65, stone, M.Plaster);
  m.box([x * 0.63, h + rise * 0.82 + 1.21, -z * 0.36], 0.84, 0.21, 0.83, tile, M.Tile);
  const floors = Math.round(h / 3.16);
  const panes = Math.max(2, Math.round(w / 3.09));
  for (let row = 0; row < floors; row++) {
    const y = ((row + 0.51) * h) / floors;
    for (let i = 0; i < panes; i++) {
      const sx = ((i - (panes - 1) * 0.5) * w) / panes;
      const door = !row && i === 0;
      const front = d * 0.5;
      m.box([sx, door ? 1.22 : y, front], 1.09, door ? 2.46 : 1.65, 0.126, 0x193642, M.Glass);
      if (!detail) {
        // 绕到外海也能看见后排房子的背窗和窗板。
        const plane = -front - 0.06;
        m.quad(
          [sx - 0.618, y - 0.83, plane],
          [sx + 0.618, y - 0.83, plane],
          [sx + 0.618, y + 0.84, plane],
          [sx - 0.618, y + 0.84, plane],
          0x213c4a,
          M.Glass,
        );
        for (const a of [-0.959, 0.669]) {
          m.quad(
            [sx + a, y - 0.86, plane],
            [sx + a + 0.29, y - 0.86, plane],
            [sx + a + 0.29, y + 0.86, plane],
            [sx + a, y + 0.86, plane],
            shutters,
            M.Grate,
          );
        }
        continue;
      }
      m.box([sx, y - 0.846, front + 0.12], 1.424, 0.116, 0.36, grayStone, M.Stone);
      for (const sign of [-1, 1]) m.box([sx + sign * 0.78, y, front + 0.1], 0.438, 1.68, 0.11, shutters, M.Grate);
      m.box([sx, y, front + 0.076], 0.067, 1.6, 0.054, pearl);
      if (row === 1 && i % 2) {
        m.box([sx, y - 1.12, front + 0.4], 2.49, 0.166, 1.038, concrete, M.Stone);
        m.box([sx, y - 0.17, front + 0.89], 2.41, 0.1, 0.085, slate, M.Metal);
        for (let j = -2; j <= 2; j++)
          m.box([sx + j * 0.56, y - 0.631, front + 0.89], 0.05, 0.904, 0.054, slate, M.Metal);
      }
    }
  }
  if (detail && r() > 0.23) {
    const awning = r() > 0.46 ? shutters : tile;
    const stripes = 9;
    m.at(
      [0, 2.621, d * 0.5 + 0.86],
      0,
      () => {
        for (let i = 0; i < stripes; i++) {
          const col = i % 2 ? pearl : awning;
          const ax = ((i - 4) * 0.83 * w) / stripes;
          m.box([ax, 0, 0], (0.84 * w) / stripes, 0.073, 1.87, col, M.Fabric);
          m.box([ax, -0.116, 0.91], (0.84 * w) / stripes, 0.25, 0.055, col, M.Fabric);
        }
      },
      0.22,
    );
  }
  for (const side of [-1, 1]) {
    for (let j = 0; j < 2; j++)
      for (let k = 0; k < floors; k++) {
        m.box(
          [(side * w) / 2, ((k + 0.51) * h) / floors, (j - 0.5) * d * 0.5],
          0.105,
          1.44,
          1.1,
          0x244249,
          M.Glass,
        );
      }
  }
}

function village(m: Mesh, r: Random, box: Pier) {
  const [x, z, w, h] = box;
  const across = w > h;
  const length = (across ? w : h) * 2;
  const count = Math.floor(length / 13.4);
  m.at([x, 0, z], across ? Math.PI : (Math.sign(x) * Math.PI) / 2, () => {
    const edge = across ? h : w;
    m.box([0, 0.12, 0], length, 2.42, edge * 2, concrete, M.Stone);
    m.box([0, 1.333, edge - 0.36], length, 0.17, 0.86, grayStone, M.Plaster);
    m.box([0, 0.182, edge + 0.012], length, 0.408, 0.08, 0x695e47, M.Stone);
    m.box([0, 3.26, -4.75], length, 3.99, edge + 9.5, 0xb8aa83, M.Stone);
    // 外港一面的挡浪石、步道与树荫。
    const outside = seeded(880 + Math.abs(x * 31 + z));
    m.box([0, 1.47, -edge + 0.6], length, 0.36, 1.15, grayStone, M.Stone);
    for (let i = 0; i < count; i++) {
      const sx = ((i + 0.5) * length) / count - length / 2;
      const height = 6.8 + Math.floor(r() * 2) * 3.15;
      m.at([sx, 1.33, edge - 10], (r() - 0.5) * 0.068, () => villa(m, r, 9.45 + r() * 2.9, height, 8.46, true));
      m.at([sx + 1.49, 5.24, edge - 25], 0.09 - r() * 0.18, () =>
        villa(m, r, 10 + r() * 1.85, 8.46 + r() * 7, 10, false),
      );
      pine(m, r, sx - 6.09, 1.33, edge - 6.19, 5 + r() * 4, true);
      if (i % 2) pine(m, r, sx + 2.86, 1.33, edge - 3.79, 5 + r() * 2, false);
      pine(m, outside, sx, 1.36, -edge + 3.4, 6.74 + outside() * 4, false);
      const lamp = sx - 3.78;
      m.pillar([lamp, 1.33, edge - 1.67], 4.83, 0.073, slate, M.Metal, 6);
      m.pillar([lamp, 6.1, edge - 1.67], 0.56, 0.19, 0xffda97, M.Glow, 6, 0.27);
      m.pillar([lamp, 6.65, edge - 1.67], 0.17, 0.38, slate, M.Metal, 6, 0.031);
      for (const dx of [-3, 0, 3]) {
        m.tube([sx + dx, 1, edge + 0.07], [sx + dx, 0.91, edge + 0.31], 0.38, 0x1a2431, M.Rubber);
        m.pillar([sx + dx, 1.34, edge - 0.45], 0.268, 0.131, slate, M.Metal, 6);
        m.pillar([sx + dx, 1.6, edge - 0.45], 0.08, 0.191, slate, M.Metal, 6);
      }
    }
  });
}

function pier(m: Mesh, box: Pier) {
  const [x, z, w, h, kind] = box,
    length = 2 * Math.max(w, h),
    edge = Math.min(w, h);
  m.at([x, 0, z], w >= h ? 0 : Math.PI / 2, () => {
    const wall = kind === 'wall';
    m.box(
      [0, wall ? 0.628 : 0.81, 0],
      length,
      wall ? 2.56 : 0.27,
      2 * edge,
      wall ? grayStone : 0xa88558,
      wall ? M.Stone : M.Timber,
    );
    if (wall) {
      m.box([0, 1.92, 0], length, 0.24, 2 * edge, grayStone, M.Stone);
      const p = -Math.sign(x) * (length / 2 - 1.6),
        tone = x < 0 ? red : 0x00896f;
      m.pillar([p, 2, 0], 0.36, 1.02, grayStone, M.Stone);
      m.pillar([p, 2.3, 0], 3.72, 0.816, tone, M.Paint, 12, 0.558);
      m.pillar([p, 3.65, 0], 0.58, 0.812, pearl);
      m.pillar([p, 5.95, 0], 0.2, 0.818, slate, M.Metal);
      m.pillar([p, 6.13, 0], 0.78, 0.359, tone, M.Glow);
      m.pillar([p, 6.89, 0], 0.22, 0.468, tone, M.Metal, 8, 0.1);
      return;
    }
    for (const s of [-1, 1]) {
      m.box([0, 0.72, edge * s], length, 0.48, 0.194, 0x765239, M.Timber);
      m.box([0, 0.91, edge * s], length, 0.083, 0.21, 0xece5cc);
      for (let j = -length * 0.5 + 0.6; j < length * 0.5; j += 3.4) {
        const p: V3 = [j, -0.84, (edge - 0.103) * s];
        m.pillar(p, 2.04, 0.159, 0x715337, M.Timber, 6);
        m.pillar([j, 1.19, p[2]], 0.058, 0.17, metal, M.Metal, 6);
        m.pillar([j, 0.119, p[2] + s * 0.19], 0.671, 0.146, 0x303d45, M.Rubber, 7);
      }
    }
  });
}

function moored(m: Mesh, box: Pier, i: number) {
  const [x, z, , , type] = box,
    sail = type === 'yacht';
  const paint = [red, blue, slate, 0x1d817c][i % 4];
  m.at([x, 0, z], i % 2 ? Math.PI : 0, () => {
    for (const sign of [-1, 1]) {
      const x1 = sign * 1.83;
      m.quad([0, 0.13, -5.18], [x1, 0.07, -2.46], [x1, 1.23, -2.46], [0, 1.62, -5.18], sail ? pearl : paint);
      m.tri([0, 1.62, -5.18], [x1, 1.23, -2.46], [0, 1.23, -2.46], pearl);
      m.tube([0, 1.62, -5.18], [x1, 1.23, -2.46], 0.071, paint, M.Metal);
      m.box([x1, 0.87, 0.84], 0.067, 0.182, 6.59, sail ? paint : pearl);
      m.box([x1, 1.25, 0.84], 0.1, 0.1, 6.62, 0x23323b, M.Rubber);
      m.rail(
        [
          [0, 2.04, -5.18],
          [x1, 1.91, -2.46],
          [x1, 1.83, 4.24],
        ],
        0.023,
        metal,
      );
      for (let k = -2; k < 5; k += 2) {
        m.pillar([x1, 1.2, k], 0.665, 0.029, metal, M.Metal, 4);
        m.pillar([x1 * 1.07, 0.414, k], 0.765, 0.156, sail ? pearl : 0x223038, M.Rubber);
      }
    }
    m.box([0, 0.473, 1.011], 3.61, 1.51, 6.928, sail ? pearl : paint);
    m.box([0, 1.26, 0.84], 3.37, 0.1, 6.6, 0xc88b50, M.Timber);
    m.box([0, 1.52, -0.756], 2.55, 0.76, 3.31, pearl);
    const cabin = sail ? 2.03 : 2.58;
    m.box([0, cabin - 0.43, -0.727], 2.52, 0.956, 3.07, 0x294e64, M.Glass);
    m.box([0, cabin + 0.046, -0.713], 2.73, 0.147, 3.28, pearl);
    for (const k of [-1.13, 0, 1.13]) m.box([k, 2, 0.819], 0.077, cabin - 1.81, 0.146, pearl);
    if (sail) {
      m.pillar([0, 1.93, -1.12], 11.79, 0.067, metal, M.Metal, 6, 0.028);
      m.tube([0, 3.31, -1.12], [0, 3.31, 3.89], 0.184, blue, M.Fabric);
      for (const p of [
        [0, 1.56, -5.17],
        [1.69, 1.34, 1.39],
        [-1.69, 1.34, 1.39],
      ] as V3[])
        m.tube([0, 13.69, -1.12], p, 0.017, slate, M.Metal, 4);
      m.tri([0, 12.4, -1.12], [0, 13.4, -1.12], [0.58, 12.76, 0.3], red, M.Fabric);
    } else {
      m.pillar([0, 2.6, -0.52], 3.16, 0.081, grayStone, M.Metal, 6);
      m.tube([-1.5, 4.44, -0.52], [1.5, 4.44, -0.52], 0.062, metal, M.Metal, 6);
      for (const sign of [-1, 1]) {
        m.box([sign, 1.69, 3.06], 0.83, 0.74, 1.16, 0x488973, M.Grate);
        m.pillar([sign, 1.36, 2.1], 1.02, 0.3, 0xf87824, M.Paint, 9);
      }
    }
  });
}

export function* coast(chart: Chart): Generator<Block> {
  const r = seeded(766);
  yield { mesh: horizon(), name: 'peaks', x: 0, z: 0, radius: 1200, range: 1800 };
  for (const [i, shape] of chart.islands.entries()) {
    const mesh = new Mesh();
    land(mesh, shape, i, r);
    yield { mesh, name: 'island', x: shape[0], z: shape[1], radius: shape[2] + 17, range: 900 };
  }
  for (const [i, p] of chart.quays.entries()) {
    const mesh = new Mesh(),
      [x, z, w, h, name] = p;
    if (name === 'village') village(mesh, r, p);
    else if (name === 'yacht' || name === 'trawler') moored(mesh, p, i);
    else pier(mesh, p);
    yield { mesh, x, z, name, radius: Math.hypot(w, h) + 15, range: name === 'village' ? 600 : 390 };
  }
}

export function buoy(tint: number) {
  const m = new Mesh();
  m.pillar([0, -0.41, 0], 0.58, 0.697, tint, M.Paint, 12, 0.87);
  m.pillar([0, 0.157, 0], 0.19, 0.884, slate, M.Rubber, 12);
  m.pillar([0, 0.337, 0], 0.39, 0.87, tint, M.Paint, 12, 0.577);
  m.pillar([0, 0.68, 0], 1.03, 0.347, tint, M.Paint, 12, 0.233);
  m.pillar([0, 1.01, 0], 0.293, 0.342, pearl, M.Paint, 12, 0.316);
  m.pillar([0, 1.69, 0], 0.134, 0.479, slate, M.Metal);
  m.pillar([0, 1.824, 0], 0.429, 0.186, 0xffe580, M.Glow);
  m.pillar([0, 2.22, 0], 0.363, 0.306, tint, M.Paint, 10, 0.056);
  return m;
}

export function liferaft() {
  const m = new Mesh();
  const path: V3[] = Array.from({ length: 13 }, (_, i) => [
    Math.sin((i * TAU) / 12) * 1.32,
    0.19,
    Math.cos((i * TAU) / 12) * 1.54,
  ]);
  m.rail(path, 0.226, 0xff5717, M.Rubber, 8);
  m.pillar([0, 0.21, 0], 0.82, 1.37, 0xf78318, M.Fabric, 12, 0.71);
  m.pillar([0, 1.03, 0], 0.027, 0.71, 0xffd47c, M.Fabric, 12);
  m.box([0, 0.821, 1.018], 0.78, 0.68, 0.08, slate);
  m.pillar([-0.701, 0.42, 0], 1.92, 0.039, metal, M.Metal, 5);
  m.tri([-0.701, 1.65, 0], [-0.701, 2.31, 0], [-1.64, 2.02, 0], red, M.Fabric);
  return m;
}

export function gull(wing: number) {
  const m = new Mesh();
  for (const dir of [-1, 1]) {
    const a: V3 = [dir * 0.42, 0.12 + 0.14 * wing, -0.12],
      b: V3 = [dir * 0.36, 0.079 + 0.14 * wing, 0.16];
    m.quad([0, 0, -0.109], a, b, [0, 0, 0.195], pearl);
    m.tri(a, b, [dir * 0.99, wing * 0.53, 0.13], 0xd5dbdf);
  }
  m.tube([0, 0, -0.207], [0, 0, 0.26], 0.061, pearl, M.Paint, 5, 0.029);
  return m;
}
