import { type BufferSet, type Device } from '../cape/gl';
import { norm, seeded, type V3 } from '../cape/space';
import { clamp, type Valley } from './world';

export type Visible = (x: number, y: number, z: number, radius: number) => boolean;

function relief(x: number, z: number) {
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
    return Math.sin(a + b * 0.35) * 0.53 + Math.cos(b * 1.26 - a * 0.36) * 0.36 + Math.sin(a * 0.7 - b) * 0.35;
  };
  const rough = 44 * f(105) - 35 * Math.abs(f(49)) + 17 * f(23) - 12 * Math.abs(f(13)) + 5 * f(5.5);
  return 56 + Math.max(0, h * 0.572 + rough);
}

interface Tile {
  x: number;
  y: number;
  z: number;
  r: number;
  start: number;
  count: number;
}
export function mountains(device: Device, valley: Valley) {
  const s = valley.side,
    edge = valley.half * valley.step;
  const outer = 48,
    n = s + outer * 2,
    tiles: Tile[] = [];
  const grid = new Float32Array(n * n * 6);
  const local = (i: number) => {
    const u = i - outer - valley.half;
    const d = Math.max(0, Math.abs(u) - valley.half);
    return u * valley.step + Math.sign(u) * (d * 3 + d * d * 0.39);
  };
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = local(i),
        z = local(j);
      const fade = clamp((Math.max(Math.abs(x), Math.abs(z)) - edge) / 236, 0, 1);
      const h = valley.height(x, z);
      const off = (j * n + i) * 6;
      grid[off] = x;
      grid[off + 2] = z;
      grid[off + 1] = fade === 0 ? h : h + (relief(x, z) - h) * fade;
    }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const p = (j * n + i) * 6;
      const w = i ? p - 6 : p,
        e = i === n - 1 ? p : p + 6,
        t = j ? p - n * 6 : p,
        b = j === n - 1 ? p : p + n * 6;
      const normal = norm([
        (grid[w + 1] - grid[e + 1]) / (grid[e] - grid[w]),
        1,
        (grid[t + 1] - grid[b + 1]) / (grid[b + 2] - grid[t + 2]),
      ]);
      grid.set(normal, p + 3);
    }
  const gl = device.gl;
  const mesh = device.buffer(grid, [3, 3]);
  const indices = new Uint32Array((n - 1) ** 2 * 6);
  let k = 0;
  for (let j = 0; j < n - 1; j += 48)
    for (let i = 0; i < n - 1; i += 48) {
      const start = k,
        x = (local(i) + local(i + 48)) * 0.5,
        z = (local(j) + local(j + 48)) * 0.5;
      let lo = 1e6,
        hi = -1e6;
      for (let b = j; b < j + 48; b++)
        for (let a = i; a < i + 48; a++) {
          const p = b * n + a;
          indices[k++] = p;
          indices[k++] = p + n;
          indices[k++] = p + 1;
          indices[k++] = p + 1;
          indices[k++] = p + n;
          indices[k++] = p + n + 1;
          lo = Math.min(lo, grid[p * 6 + 1]);
          hi = Math.max(hi, grid[p * 6 + 1]);
        }
      const y = (lo + hi) / 2;
      tiles.push({ x, y, z, r: Math.hypot(x - local(i), z - local(j), y - lo) + 5, start, count: k - start });
    }
  device.indices(mesh, indices);
  return {
    draw(visible: Visible) {
      gl.bindVertexArray(mesh.array);
      for (const t of tiles)
        if (visible(t.x, t.y, t.z, t.r)) gl.drawElements(gl.TRIANGLES, t.count, gl.UNSIGNED_INT, t.start * 4);
    },
  };
}

// R 步道，G 树冠与石块遮蔽，B 水深，A 林下覆盖。所有距离层共用，避免远景悬浮。
export function landMap(v: Valley) {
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

export function frustum(eye: V3, dir: V3, halfAngle: number, far = 2700): Visible {
  const c = Math.cos(halfAngle),
    s = Math.sin(halfAngle);
  return (x, y, z, r) => {
    const dx = x - eye[0],
      dy = y - eye[1],
      dz = z - eye[2];
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist > r + far) return false;
    if (dist < r) return true;
    return dx * dir[0] + dy * dir[1] + dz * dir[2] >= c * Math.sqrt(dist * dist - r * r) - r * s;
  };
}

export function replaceBuffer(device: Device, buf: BufferSet, data: Float32Array, stride: number) {
  const gl = device.gl;
  gl.bindBuffer(gl.ARRAY_BUFFER, buf.id);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
  buf.count = data.length / stride;
}
