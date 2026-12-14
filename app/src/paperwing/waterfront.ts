import { pose, seeded, type V3 } from '../cape/space';
import { wingCity as c } from '../theme';
import { shores, tree } from './blocks';
import type { Bridge, Site } from './flight';
import { M, Mesh, UP } from './mesh';

// 河口在三片江岸网格上开槽，向西逐段收窄。水面与主河道共用倒影和波纹。
// 各段都按服务端给出的断面画，桥下或水面上不会残留地面。
export function creek(
  ground: Mesh,
  water: Mesh,
  b: Bridge,
  detail: (x: number, z: number) => Mesh,
  high: boolean,
) {
  const rng = seeded(1907);
  const points = b.creek;
  const min = b.north - 126,
    max = b.south + 126;
  function bank(x: number, z: number, x1: number, z1: number, sign: number, mouth = false) {
    const side = sign;
    const len = Math.hypot(x1 - x, z1 - z);
    const line = (y: number, y1: number, off: number, off1: number, col: number, mat: number = M.stone) =>
      ground.quad(
        [x, y, z + side * off],
        [x1, y, z1 + side * off],
        [x1, y1, z1 + side * off1],
        [x, y1, z + side * off1],
        col,
        mat,
        off === off1 ? [0, 0, -side] : UP,
        len,
        Math.abs(off1 - off) + Math.abs(y1 - y),
      );
    line(-1, 2.9, 0, 0, c.matte);
    line(2.1, 2.62, -0.1, -0.1, c.gold, M.sign);
    line(2.9, 2.9, 0, 9, c.walk);
    line(2.75, 2.75, 9, 14, c.grass);
    if (x1 < -1950) return;
    const count = Math.ceil(len / (high ? 18 : 30));
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const xx = x + (x1 - x) * t,
        zz = z + (z1 - z) * t;
      if (mouth && Math.abs(xx - shores(zz)[0] + 42.5) < 31) continue;
      if (b.lanes.some((lane) => Math.abs(xx - lane.x) < lane.half + 4.1)) continue;
      const m = detail(xx, zz);
      tree(m, xx, zz + side * 11, 6.5 + 4.3 * rng(), rng);
      if (i % 2 === 0) {
        m.box(xx, 2.9, zz + side * 2, 0.29, 4.7, 0.29, c.ink, M.metal);
        m.box(xx, 7.52, zz + side * 2, 0.8, 1.04, 0.8, c.cream, M.light);
      }
      if (high)
        m.rod(
          [xx, 3.65, zz + side],
          [xx + (x1 - x) / count, 3.65, zz + side + (z1 - z) / count],
          0.11,
          c.silver,
          M.metal,
          3,
        );
    }
  }
  for (let k = 0; k < points.length - 1; k++) {
    const [x, z, r] = points[k],
      [x1, z1, r1] = points[k + 1];
    water.quad([x, 0, z - r], [x1, 0, z1 - r1], [x1, 0, z1 + r1], [x, 0, z + r], c.blue, M.stone, UP);
    for (const sign of [-1, 1]) {
      const edge = sign < 0 ? min : max;
      ground.quad(
        [x, 2, z + sign * r],
        [x1, 2, z1 + sign * r1],
        [x1, 2, edge],
        [x, 2, edge],
        c.city,
        M.field,
        UP,
      );
      bank(x, z + sign * r, x1, z1 + sign * r1, sign);
    }
  }
  for (const z of [b.north, b.south])
    bank(points[0][0], z, shores(z)[0], z, z === b.north ? -1 : 1, true);
}

// 两跨钢桁架。正桥横梁在顶端，中央的车行通道是空的。
// 远景和江面倒影用同一批截面，仅省略近处的人行道、灯具和铆接构件。
export function truss(m: Mesh, b: Bridge, detailed: boolean, mirror = false) {
  for (const lane of b.lanes) {
    const { x, half: r, path } = lane;
    for (let i = 0; i < path.length - 1; i++) {
      const [z, y] = path[i],
        [zz, h] = path[i + 1];
      const layer = (width: number, off: number, hue: number, mat: number = M.stone) =>
        m.quad(
          [x - width, y + off, z],
          [x + width, y + off, z],
          [x + width, h + off, zz],
          [x - width, h + off, zz],
          hue,
          mat,
          off < 0 ? [0, -1, 0] : UP,
          width * 2,
          zz - z,
          0,
          z,
        );
      layer(r, 0, c.walk);
      layer(r, -1.2, c.shadow);
      if (!mirror) layer(6.75, 0.06, c.road, M.road);
      for (const dir of [-1, 1]) {
        const v = x + r * dir;
        m.quad([v, y - 1.25, z], [v, h - 1.25, zz], [v, h, zz], [v, y, z], c.stone[1], M.stone, [
          dir,
          0,
          0,
        ]);
        m.rod([v, y + 0.71, z], [v, h + 0.71, zz], 0.23, c.gold, M.sign, 4);
        if (detailed) {
          m.box(v, y, z, 0.44, 1.04, 0.44, c.stone[2]);
          if (i % 4 === 0) {
            m.rod([v, y, z], [v, y + 4.52, z], 0.14, c.grey, M.metal);
            m.box(v, y + 4.5, z, 0.65, 0.97, 0.65, c.cream, M.light);
          }
        }
      }
    }
  }
  const stations = b.sections,
    edge = b.rail;
  const middle = stations[(stations.length - 1) / 2];
  m.box(middle[0], -1, middle[1], (edge + 1) * 2, middle[2], 4.8, c.matte, M.stone, c.silver);
  for (const sign of [-1, 1]) {
    const x = middle[0] + sign * edge;
    m.column(x, -0.7, middle[1], 2.54, middle[2], c.matte, M.stone, 8);
  }
  for (let j = 0; j < stations.length - 1; j++) {
    const [x, z, y, top] = stations[j],
      [xx, zz, yy, h] = stations[j + 1];
    const inside = z >= b.north && zz <= b.south;
    const low = inside ? y - 1.35 : 1.92,
      nextLow = inside ? yy - 1.35 : 1.92;
    const half = edge + 2;
    const strip = (a: number, d: number, dy: number, hue: number, mat: number = M.stone) =>
      m.quad(
        [x + a, y + dy, z],
        [x + d, y + dy, z],
        [xx + d, yy + dy, zz],
        [xx + a, yy + dy, zz],
        hue,
        mat,
        UP,
        d - a,
        zz - z,
        0,
        z,
      );
    strip(-half, half, -0.08, c.walk);
    strip(-13.5, 13.5, 0.02, c.road, M.road);
    m.quad(
      [x - half, low, z],
      [x + half, low, z],
      [xx + half, nextLow, zz],
      [xx - half, nextLow, zz],
      c.shadow,
      M.metal,
      [0, -1, 0],
    );
    for (const sign of [-1, 1]) {
      const p = x + sign * half,
        q = xx + sign * half;
      m.quad([p, low, z], [q, nextLow, zz], [q, yy, zz], [p, y, z], c.shadow, M.metal, [sign, 0, 0]);
      const a = x + sign * edge,
        d = xx + sign * edge;
      const girder = (aa: V3, bb: V3, r: number, hue: number, material: number = M.metal) =>
        m.rod(aa, bb, r, hue, material, 4);
      girder([p, y + 0.82, z], [q, yy + 0.82, zz], 0.17, c.gold, M.sign);
      if (detailed) {
        girder([p, y, z], [p, y + 0.94, z], 0.14, c.ink);
        if (j % 2 === 0) {
          m.column(p, y, z, 0.19, 4.5, c.shadow, M.metal, 5);
          m.column(p, y + 4.5, z, 0.48, 0.9, c.cream, M.light, 6);
        }
      }
      if (!inside) continue;
      girder([a, y - 0.5, z], [d, yy - 0.5, zz], 0.8, c.smoke);
      girder([a, y, z], [a, top, z], 0.51, c.silver);
      girder([a, top, z], [d, h, zz], 0.7, c.silver);
      const left = j % 8 < 4;
      girder([a, left ? y : top, z], [d, left ? h : yy, zz], 0.42, c.matte);
      if (zz === b.south) girder([d, yy, zz], [d, h, zz], 0.53, c.silver);
      girder([a, top + 0.51, z], [d, h + 0.51, zz], 0.23, c.gold, M.light);
      if (!mirror)
        girder([a + 0.34 * sign, y + 0.4, z], [a + 0.34 * sign, top - 0.2, z], 0.19, c.gold, M.sign);
      if (detailed) {
        girder([a, left ? top : y, z], [(a + d) * 0.5, (yy + h) * 0.5, (zz + z) * 0.5], 0.18, c.silver);
        girder([a, top - 0.22, z], [xx - sign * edge, h - 0.22, zz], 0.24, c.smoke);
        m.box(a, top - 0.69, z, 1.36, 1.5, 1.36, c.matte, M.metal, c.silver);
        m.box(a + sign * 0.72, top - 0.2, z, 0.24, 0.5, 0.54, c.yellow, M.light);
      }
    }
    if (inside) {
      m.rod([x - edge, top, z], [x + edge, top, z], 0.63, c.matte, M.metal, 4);
      if (zz === b.south) m.rod([xx - edge, h, zz], [xx + edge, h, zz], 0.63, c.matte, M.metal, 4);
      if (detailed && j % 2 === 0)
        m.rod([x - 6, top - 0.58, z], [x + 6, top - 0.58, z], 0.16, c.cream, M.light, 4);
    }
  }
}

// 屋脊顺河分段。远景只保留连续的砖墙和暖色屋面，近看可以分辨廊柱和门楣。
export function arcade(m: Mesh, site: Site, detailed: boolean) {
  const [, x, z, w, d, h, k] = site;
  const brick = [c.stone[4], c.rust, c.stone[2], c.stone[3], c.stone[1], c.brass][k];
  const roof = k % 3 ? c.rust : c.roof;
  if (!detailed) {
    m.box(x, 1.96, z, w, h - 3, d, brick, M.classic, roof);
    return;
  }
  const eaves = h - 2.76;
  const facade = d > 30;
  m.box(x, 1.95, z, w, eaves - 2, d, brick, M.classic, c.shadow);
  for (const dir of [-1, 1]) {
    const dx = w * 0.5 + 0.35,
      dz = (d * 0.5 + 0.44) * dir;
    m.quad(
      [x - dx, h, z],
      [x + dx, h, z],
      [x + dx, eaves, z + dz],
      [x - dx, eaves, z + dz],
      roof,
      M.roof,
      [0, 0.96, dir * 0.28],
    );
    m.triangle(
      [x + dir * w * 0.5, h, z],
      [x + dir * w * 0.5, eaves, z - d * 0.5],
      [x + dir * w * 0.5, eaves, z + d * 0.5],
      brick,
      M.stone,
      [dir, 0, 0],
    );
    m.box(x, eaves - 0.7, z + dz - 0.37 * dir, w + 0.94, 0.53, 0.67, c.cream);
    m.box(x, 2, z + dz, w - 0.95, 4.3, 1.04, c.smoke, M.glass);
    m.box(x, 6.3, z + dz, w + 0.11, 0.57, 2.5, brick, M.stone, c.stone[0]);
    m.box(x, 6.05, z + dz + dir * 1.24, w - 0.12, 0.21, 0.21, k % 3 ? c.cream : c.yellow, M.sign);
    for (let i = -2; i <= 2; i++)
      m.box(x + (i * (w - 0.89)) / 4, 2, z + dz + dir * 0.76, 0.71, 4.35, 0.71, c.stone[0]);
    if (facade) m.box(x + dir * (w * 0.5 - 2.3), eaves - 1, z - 1, 1.85, 3.6, 1.85, c.matte, M.roof);
  }
}

// 游船沿同一条河道断面走封闭航线，两端绕弯，船头朝切线方向。
export function launchPose(b: Bridge, time: number, offset: number) {
  const r = 17,
    bend = Math.PI * r,
    far = -1810,
    near = -403,
    len = near - far;
  function sample(s: number): V3 {
    s = s % (2 * (len + bend));
    let x: number, v: number;
    if (s < len) {
      x = far + s;
      v = -r;
    } else if (s < len + bend) {
      const a = (s - len) / r;
      x = near + r * Math.sin(a);
      v = -r * Math.cos(a);
    } else if (s < 2 * len + bend) {
      x = near - (s - len - bend);
      v = r;
    } else {
      const a = (s - 2 * len - bend) / r;
      x = far - r * Math.sin(a);
      v = r * Math.cos(a);
    }
    let z = b.creek[0][1];
    for (let i = 1; i < b.creek.length; i++) {
      const [x0, z0] = b.creek[i - 1],
        [x1, z1] = b.creek[i];
      if (x >= x1) {
        z = z0 + (z1 - z0) * Math.max(0, (x - x0) / (x1 - x0));
        break;
      }
    }
    return [x, 0.11 + 0.063 * Math.sin(time * 1.7 + offset), z + v];
  }
  const station = time * 4.4 + offset,
    p = sample(station),
    a = sample(station + 2);
  return pose(
    p,
    Math.atan2(a[0] - p[0], p[2] - a[2]),
    0.0091 * Math.sin(time),
    0.013 * Math.cos(time * 1.7),
  );
}
