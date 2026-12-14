import { type BufferSet, type Device } from '../cape/gl';
import { norm, seeded, type V3 } from '../cape/space';
import { clamp, unpack, type Valley, type Vista } from './world';

import type { strata } from './strata';
import type { Visible } from './clip';
export type { Visible } from './clip';

function relief(x: number, z: number, area?: string) {
  if (area === 'dunhuang') {
    return (
      46 + 53 * Math.abs(Math.sin(x / 136 + 1.56 * Math.cos(z / 191))) + 25 * Math.sin((x - z) / 118)
    );
  }
  if (area === 'guilin' || area === 'wuling') {
    const spine = Math.cos(x / 42 + Math.sin(z / 51)) * Math.sin(z / 53 + Math.cos(x / 96));
    const shoulder = area === 'wuling' ? Math.pow(Math.max(0, spine), 0.34) : Math.max(0, spine);
    return 22 + 174 * shoulder + 35 * Math.sin(x / 95);
  }
  // 可行走边界以外的冰川与锯齿形山脊。最内圈与服务端网格共用一排顶点。

  let h = 0;
  const peaks = [
    [-910, -1030, 605, 536],
    [-550, -835, 488, 412],
    [-273, -1015, 550, 500],
    [-38, -843, 385, 366],
    [204, -986, 445, 418],
    [531, -760, 665, 565],
    [812, -243, 431, 590],
    [933, 206, 606, 680],
    [838, 871, 525, 575],
    [305, 953, 483, 690],
    [-210, 872, 586, 796],
    [-759, 884, 698, 703],
    [-970, 365, 452, 584],
    [-939, -212, 635, 749],
    [-1087, -635, 590, 740],
  ];
  for (const [px, pz, height, width] of peaks) {
    h = Math.max(h, height * (1 - Math.hypot(px - x, pz - z) / width));
  }
  const f = (m: number) => {
    const a = x / m,
      b = z / m;
    return (
      Math.sin(a + b * 0.35) * 0.53 + Math.cos(b * 1.26 - a * 0.36) * 0.36 + Math.sin(a * 0.7 - b) * 0.35
    );
  };
  const rough = 44 * f(105) - 35 * Math.abs(f(49)) + 17 * f(23) - 12 * Math.abs(f(13)) + 5 * f(5.5);
  if (area === 'yamdrok') return 127 + Math.max(0, h * 0.58 + rough * 0.85);
  if (area === 'kanas') return 85 + Math.max(0, h * 0.44 + rough * 0.62);
  return 56 + Math.max(0, h * 0.572 + rough);
}

interface Tile {
  x: number;
  y: number;
  z: number;
  r: number;
  dx: number;
  dz: number;
  lo: number;
  hi: number;
  outside: boolean;
  distance: number;
  lod: { count: number; offset: number }[];
}
// 地表和可行走物理共用原网格。外围是扫描线顺序的有符号高度差。
export function skyline(vista: Vista | undefined, side: number) {
  if (!vista) return;
  if (
    vista.version !== 1 ||
    vista.extra !== 144 ||
    side !== 385 ||
    !Number.isFinite(vista.growth) ||
    vista.growth <= 0 ||
    vista.growth > 0.2 ||
    !Array.isArray(vista.sun) ||
    vista.sun.length !== 3 ||
    !vista.sun.every(Number.isFinite) ||
    vista.sun[1] <= 0 ||
    Math.abs(Math.hypot(...vista.sun) - 1) > 0.001
  )
    throw Error('山脊数据版本不匹配，请更新游戏资源');
  const n = side + 2 * vista.extra;
  const bytes = unpack(vista.elevations, (n * n - side * side) * 2);
  const raw = new DataView(bytes.buffer);
  const light = unpack(vista.light, n * n * 2);
  return { extra: vista.extra, growth: vista.growth, light, raw };
}

export function mountains(
  device: Device,
  valley: Valley,
  vista = skyline(valley.data.vista, valley.side),
  shape?: ReturnType<typeof strata>,
) {
  const s = valley.side,
    edge = valley.half * valley.step;
  const outer = vista?.extra ?? 48,
    stride = vista ? 9 : 6,
    n = s + outer * 2,
    tiles: Tile[] = [];
  const heights = new Float32Array(n * n);
  const axis = new Float32Array(n);
  const local = (i: number) => axis[i];
  const remap = vista ? new Uint32Array(n * n) : null;
  let count = 0,
    previous = 0,
    cursor = 0;
  for (let i = 0; i < n; i++) {
    const u = i - outer - valley.half;
    const d = Math.max(0, Math.abs(u) - valley.half);
    axis[i] = u * valley.step + Math.sign(u) * (vista ? d * d * vista.growth : d * 3 + d * d * 0.39);
  }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const beyond = i < outer || i >= n - outer || j < outer || j >= n - outer;
      if (!beyond) heights[k] = valley.heights[(j - outer) * s + i - outer];
      else if (vista) {
        previous += vista.raw.getInt16(cursor, true);
        heights[k] = previous / 16;
        cursor += 2;
      } else {
        const x = local(i),
          z = local(j);
        const fade = clamp((Math.max(Math.abs(x), Math.abs(z)) - edge) / 236, 0, 1);
        const h = valley.height(x, z);
        heights[k] = h + (relief(x, z, valley.data.area) - h) * fade;
      }
      if (beyond && remap) {
        // 外圈最密的索引跨两格。分块边缘保留全体顶点与接缝用的扇心。
        const a = i % 48,
          b = j % 48;
        const edgePivot = i & j & 1 && (a === 1 || a === 47 || b === 1 || b === 47);
        if (a && b && (i | j) & 1 && !edgePivot) continue;
      }
      if (remap) remap[k] = count + 1;
      count++;
    }
  const grid = new Float32Array(count * stride);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const vertex = remap ? remap[k] - 1 : k;
      if (vertex < 0) continue;
      const off = vertex * stride;
      grid[off] = local(i);
      grid[off + 1] = heights[k];
      grid[off + 2] = local(j);
      // 用完整网格估算法线，缩减外围顶点不会改变山脊明暗。
      const w = i > 0 ? i - 1 : i,
        e = i < n - 1 ? i + 1 : i;
      const t = j > 0 ? j - 1 : j,
        b = j < n - 1 ? j + 1 : j;
      const dx = (heights[j * n + w] - heights[j * n + e]) / (axis[e] - axis[w]);
      const dz = (heights[t * n + i] - heights[b * n + i]) / (axis[b] - axis[t]);
      const unit = 1 / Math.sqrt(dx * dx + 1 + dz * dz);
      grid[off + 3] = dx * unit;
      grid[off + 4] = unit;
      grid[off + 5] = dz * unit;
      if (vista) {
        grid[off + 6] = vista.light[k * 2] / 31;
        grid[off + 7] = vista.light[k * 2 + 1] / 31;
        if (shape && i >= outer && i < n - outer && j >= outer && j < n - outer)
          grid[off + 8] = shape.vertex((j - outer) * s + i - outer);
      }
    }
  const gl = device.gl;
  const mesh = device.buffer(grid, vista ? [3, 3, 2, 1] : [3, 3]);
  const total = (n - 1) ** 2;
  const indices = new Uint32Array(vista ? 3 * total + 6 * (s - 1) ** 2 : 9 * total);
  let k = 0;
  const levels = [1, 2, 4, 8];
  const push = (a: number, b: number, c: number) => {
    indices[k++] = remap ? remap[a] - 1 : a;
    indices[k++] = remap ? remap[b] - 1 : b;
    indices[k++] = remap ? remap[c] - 1 : c;
  };
  const fan = (a: number, dir: number, span: number, step: number, pivot: number) => {
    for (let t = 0; t < span; t += step) push(a + t * dir, a + (t + step) * dir, pivot);
  };
  for (let j = 0; j < n - 1; j += 48)
    for (let i = 0; i < n - 1; i += 48) {
      const x = (local(i) + local(i + 48)) * 0.5,
        z = (local(j) + local(j + 48)) * 0.5;
      let lo = 1e6,
        hi = -1e6;
      for (let b = j; b <= j + 48; b++)
        for (let a = i; a <= i + 48; a++) {
          const h = heights[b * n + a];
          lo = Math.min(lo, h);
          hi = Math.max(hi, h);
          if (shape?.profile && a >= outer && b >= outer && a < n - outer && b < n - outer) {
            const dune = shape.profile[(b - outer) * s + a - outer];
            lo = Math.min(lo, dune);
            hi = Math.max(hi, dune);
          }
        }
      const outside = i < outer || j < outer || i >= n - outer - 1 || j >= n - outer - 1;
      // 两个外圈块从不使用一格精度。边缘共用两格间距，只在接触核心区时一格一格拼接。
      const skip = !!vista && outside;
      const innerX = i >= outer && i + 48 <= n - outer - 1;
      const innerZ = j >= outer && j + 48 <= n - outer - 1;
      const left = skip && !(innerZ && i === n - outer - 1) ? 2 : 1;
      const rightEdge = skip && !(innerZ && i + 48 === outer) ? 2 : 1;
      const top = skip && !(innerX && j === n - outer - 1) ? 2 : 1;
      const foot = skip && !(innerX && j + 48 === outer) ? 2 : 1;
      const lod = levels.map((d) => {
        if (vista && outside && d === 1) return { offset: 0, count: 0 };
        const start = k;
        for (let b = j; b < j + 48; b += d)
          for (let a = i; a < i + 48; a += d) {
            const p = b * n + a,
              right = p + d,
              bottom = p + d * n,
              end = bottom + d;
            const w = a === i ? left : d,
              e = a + d === i + 48 ? rightEdge : d;
            const t = b === j ? top : d,
              f = b + d === j + 48 ? foot : d;
            if (d === 1 || (w === d && e === d && t === d && f === d)) {
              push(p, bottom, right);
              push(right, bottom, end);
            } else {
              const pivot = p + ((n + 1) * d) / 2;
              fan(p, n, d, w, pivot);
              fan(bottom, 1, d, f, pivot);
              fan(end, -n, d, e, pivot);
              fan(right, -1, d, t, pivot);
            }
          }
        return { offset: start * 4, count: k - start };
      });
      const y = (lo + hi) / 2;
      const extra = vista && hi > 7 ? 22 : 0;
      tiles.push({
        x,
        y,
        z,
        r: Math.hypot(x - local(i), z - local(j), y - lo) + 5 + extra,
        lod,
        dx: x - local(i) + extra,
        dz: z - local(j) + extra,
        lo: lo - extra,
        hi,
        distance: 0,
        outside,
      });
    }
  if (k > indices.length) throw Error('山谷索引过长');
  device.indices(mesh, indices.subarray(0, k));
  const ordered: Tile[] = [];
  return {
    draw(
      visible: Visible,
      eye: V3,
      detail: number,
      pass?: 'dive' | 'mirror' | 'shore',
      range = Infinity,
    ) {
      gl.bindVertexArray(mesh.array);
      // 优先写入近山深度，让后方被遮挡的远景尽早退出片元处理。
      ordered.length = 0;
      for (const t of tiles) {
        if (!visible(t.x, t.y, t.z, t.r, t.dx, t.y - t.lo, t.dz)) continue;
        const x = Math.max(0, Math.abs(t.x - eye[0]) - t.dx);
        const z = Math.max(0, Math.abs(t.z - eye[2]) - t.dz);
        t.distance = x * x + z * z;
        // 大块外山的包围球常包住镜头，用水平包围盒再收紧一次。
        if (t.distance > range * range) continue;
        if (pass === 'dive' && t.lo > 0) continue;
        if (pass === 'mirror' && t.hi < -0.07) continue;
        if (pass === 'shore' && t.hi < -0.35 && t.distance > 54 * 54) continue;
        ordered.push(t);
      }
      ordered.sort((a, b) => a.distance - b.distance);
      for (const t of ordered) {
        const d2 = t.distance / (detail * detail);
        // 最外圈已经逐渐加宽网格间距，保留天际线轮廓。
        const level = t.outside
          ? !vista
            ? detail >= 1
              ? 1
              : 2
            : detail >= 2.3 ||
                (detail >= 1.27 && t.distance < 1280 ** 2) ||
                (detail >= 1 && t.distance < 663 ** 2)
              ? 1
              : t.distance > 1690 ** 2
                ? 3
                : 2
          : d2 < 95 ** 2
            ? 0
            : d2 < 265 ** 2
              ? 1
              : d2 < 470 ** 2
                ? 2
                : 3;
        const lod = t.lod[level];
        gl.drawElements(gl.TRIANGLES, lod.count, gl.UNSIGNED_INT, lod.offset);
      }
    },
  };
}

// 只在可能有水的网格上方提交水面。岸线仍由全精度地形的深度测试裁剪。
export function waterways(device: Device, v: Valley) {
  const regions: [number, number][] = [];
  const water: number[] = [];
  const cells = 12;
  const width = cells * v.step;
  for (let i = 0; i < v.side - 1; i += cells)
    for (let j = 0; j < v.side - 1; j += cells) {
      let wet = false;
      for (let z = j; z <= j + cells && !wet; z++)
        for (let x = i; x <= i + cells; x++)
          if (v.heights[z * v.side + x] <= 0.2) {
            wet = true;
            break;
          }
      if (!wet) continue;
      const a = (i - v.half) * v.step,
        b = (j - v.half) * v.step;
      regions.push([a + width * 0.5, b + width * 0.5]);
      water.push(a, b, a + width, b, a, b + width, a + width, b, a + width, b + width, a, b + width);
    }
  const patch = device.buffer(new Float32Array(water), [2]);
  return {
    visible: (test: Visible) => regions.some(([x, z]) => test(x, 0, z, width * 0.71)),
    draw: () => device.draw(patch),
  };
}

// R 步道，G 树冠与石块遮蔽，B 水深，A 山体日照（其他游戏保留林下覆盖）。
export function landMap(v: Valley, vista?: ReturnType<typeof skyline>) {
  const n = v.side,
    buf = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    buf[i * 4] = v.trails[i];
    buf[i * 4 + 1] = 255;
    buf[i * 4 + 2] = clamp(128 + v.heights[i] * 16, 0, 255);
  }
  for (const [kind, x, z, size] of v.data.objects) {
    const a = x / v.step + v.half,
      b = z / v.step + v.half;
    const width = (kind === 0 ? size * 0.41 : size * 1.55) / v.step;
    for (let j = Math.max(0, Math.ceil(b - width)); j <= Math.min(n - 1, b + width); j++) {
      for (let i = Math.max(0, Math.ceil(a - width)); i <= Math.min(n - 1, a + width); i++) {
        const k = (i + j * n) * 4;
        const weight = Math.max(0, 1 - Math.hypot(i - a, j - b) / width);
        buf[k + 1] = Math.max(82, buf[k + 1] * (1 - weight * weight * 0.71));
        if (!kind) buf[k + 3] = Math.min(255, buf[k + 3] + weight * 176);
      }
    }
  }
  if (vista) {
    // 实体、植被和所在山坡共用同一份日照。
    const extra = vista.extra,
      stride = n + extra * 2;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = ((j + extra) * stride + i + extra) * 2;
        buf[(j * n + i) * 4 + 3] = Math.round((255 * vista.light[k + 1]) / 31);
      }
  }
  return buf;
}

// 小尺度水面波纹。由多层周期格噪声的梯度构成，可以无缝滚动。
export function breeze() {
  const n = 256;
  const random = seeded(42917),
    buf = new Uint8Array(n * n * 4);
  const grid = new Float32Array(n * n);
  for (let d = 4; d <= 128; d *= 2) {
    const noise = Float32Array.from({ length: d * d }, () => random() - 0.5);
    const f = (x: number, y: number) => noise[(y % d) * d + (x % d)];
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const a = (i * d) / n,
          b = (j * d) / n,
          x = Math.floor(a),
          y = Math.floor(b);
        const u = (a - x) ** 2 * (3 - 2 * (a - x)),
          v = (b - y) ** 2 * (3 - 2 * (b - y));
        grid[j * n + i] +=
          ((f(x, y) * (1 - u) + f(x + 1, y) * u) * (1 - v) +
            (f(x, y + 1) * (1 - u) + f(x + 1, y + 1) * u) * v) /
          Math.pow(d / 4, 0.86);
      }
  }
  const h = (i: number, j: number) => grid[((j + n) % n) * n + ((i + n) % n)];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = (j * n + i) * 4;
      const normal = norm([(h(i - 1, j) - h(i + 1, j)) * 15, 1, (h(i, j - 1) - h(i, j + 1)) * 15]);
      buf[k] = 128 + normal[0] * 126;
      buf[k + 1] = 128 + normal[2] * 126;
      buf[k + 2] = clamp(128 + h(i, j) * 176, 0, 255);
      buf[k + 3] = random() * 255;
    }
  return buf;
}

export function replaceBuffer(device: Device, buf: BufferSet, data: Float32Array, stride: number) {
  const gl = device.gl;
  gl.bindBuffer(gl.ARRAY_BUFFER, buf.id);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
  buf.count = data.length / stride;
}
