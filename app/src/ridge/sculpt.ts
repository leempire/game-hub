import {
  add,
  cross,
  identity,
  multiply,
  norm,
  point,
  pose,
  scale,
  sub,
  type Mat,
  type V3,
} from '../cape/space';
import type { Device } from '../cape/gl';

export const enum Material {
  Matte,
  Shell,
  Canvas,
  Leather,
  Alloy,
  Lens,
  Fur,
  Timber,
  Boulder,
  Window,
  Glow,
  Cascade,
  Foam,
  Feather,
  Scale,
  Fin,
  Rosette,
  Spots,
  Orca,
  Wet,
}
export const tint = (color: number, amount: number) => {
  const channel = (s: number) => Math.max(0, Math.min(255, Math.round(((color >> s) & 255) * amount)));
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
};
export type Ring = [number, number, number, number?, number?];
type Face = number | ((layer: number, side: number) => number);
const origin: V3 = [0, 0, 0];
const up: V3 = [0, 1, 0];

function rotate(m: Mat, n: V3): V3 {
  return [
    m[0] * n[0] + m[4] * n[1] + m[8] * n[2],
    m[1] * n[0] + m[5] * n[1] + m[9] * n[2],
    m[2] * n[0] + m[6] * n[1] + m[10] * n[2],
  ];
}
const roundPower = (x: number, e: number) => Math.sign(x) * Math.pow(Math.abs(x), e);

// 扫掠不同截面构造衣服、身体与四肢。每个顶点随局部骨架运动，静止物体共用单位矩阵。
export class Sculpt {
  private transform = identity;
  private data: number[] = [];
  private faces: number[] = [];
  bone = 0;
  constructor(public detail = true) {}
  bounds() {
    let minX = Infinity,
      minY = Infinity,
      minZ = Infinity,
      maxX = -Infinity,
      maxY = -Infinity,
      maxZ = -Infinity;
    const v = this.data;
    for (let i = 0; i < v.length; i += 11) {
      minX = Math.min(minX, v[i]);
      maxX = Math.max(maxX, v[i]);
      minY = Math.min(minY, v[i + 1]);
      maxY = Math.max(maxY, v[i + 1]);
      minZ = Math.min(minZ, v[i + 2]);
      maxZ = Math.max(maxZ, v[i + 2]);
    }
    const dx = (maxX - minX) * 0.5,
      dy = (maxY - minY) * 0.5,
      dz = (maxZ - minZ) * 0.5;
    return { x: minX + dx, y: minY + dy, z: minZ + dz, dx, dy, dz, r: Math.hypot(dx, dy, dz) };
  }
  get vertices() {
    // 足迹等少数需要复制骨骼的使用者仍可取得三角形展开的顶点。
    const stream = new Float32Array(this.faces.length * 11);
    for (let i = 0; i < this.faces.length; i++) {
      const src = this.faces[i] * 11;
      for (let j = 0; j < 11; j++) stream[i * 11 + j] = this.data[src + j];
    }
    return stream;
  }
  upload(device: Device, adjust?: (vertices: Float32Array) => void) {
    const vertices = new Float32Array(this.data);
    adjust?.(vertices);
    const mesh = device.buffer(vertices, [3, 3, 3, 2]);
    // WebGL2 固定重启索引占用 0xffff，超过 65535 个顶点即用 32 位。
    device.indices(mesh, mesh.count <= 65535 ? new Uint16Array(this.faces) : new Uint32Array(this.faces));
    return mesh;
  }
  at(offset: V3, yaw: number, fn: () => void, pitch = 0, roll = 0) {
    const prev = this.transform;
    this.transform = multiply(prev, pose(offset, yaw, pitch, roll));
    fn();
    this.transform = prev;
  }
  private vertex(p: V3, n: V3, color: number, mat: Material) {
    this.data.push(
      ...point(this.transform, p),
      ...rotate(this.transform, n),
      ((color >> 16) & 255) / 255,
      ((color >> 8) & 255) / 255,
      (color & 255) / 255,
      mat,
      this.bone,
    );
  }
  triangle(a: V3, b: V3, c: V3, col: number, mat = Material.Matte) {
    const n = norm(cross(sub(b, a), sub(c, a)));
    const start = this.data.length / 11;
    this.faces.push(start, start + 1, start + 2);
    this.vertex(a, n, col, mat);
    this.vertex(b, n, col, mat);
    this.vertex(c, n, col, mat);
  }
  panel(a: V3, b: V3, c: V3, d: V3, col: number, mat = Material.Matte) {
    this.triangle(a, b, c, col, mat);
    this.triangle(a, c, d, col, mat);
  }
  private loft(rows: V3[][], col: Face, mat: Material) {
    const n = rows[0].length;
    const normals = rows.map((row, i) =>
      row.map((p, j) => {
        const row0 = rows[Math.max(0, i - 1)],
          row1 = rows[Math.min(rows.length - 1, i + 1)];
        const tangent = sub(row[(j + 1) % n], row[(j + n - 1) % n]);
        return norm(cross(sub(row1[j], row0[j]), tangent));
      }),
    );
    if (typeof col === 'number') {
      // 均匀表面按环共享顶点。带逐面配色的表面只在同一面内复用。
      const start = this.data.length / 11;
      for (let i = 0; i < rows.length; i++) {
        for (let j = 0; j < n; j++) {
          this.vertex(rows[i][j], normals[i][j], col, mat);
          if (i === rows.length - 1) continue;
          const a = start + i * n + j,
            d = start + i * n + ((j + 1) % n);
          this.faces.push(a, a + n, d + n, a, d + n, d);
        }
      }
      return;
    }
    for (let i = 0; i < rows.length - 1; i++)
      for (let j = 0; j < n; j++) {
        const k = (j + 1) % n,
          c = col(i, j);
        const a = rows[i][j],
          b = rows[i + 1][j],
          d = rows[i][k],
          e = rows[i + 1][k];
        const first = this.data.length / 11;
        this.faces.push(first, first + 1, first + 2, first, first + 2, first + 3);
        this.vertex(a, normals[i][j], c, mat);
        this.vertex(b, normals[i + 1][j], c, mat);
        this.vertex(e, normals[i + 1][k], c, mat);
        this.vertex(d, normals[i][k], c, mat);
      }
  }
  shape(profile: Ring[], color: Face, mat = Material.Matte, sides = 14, exponent = 1, wrinkle = 0) {
    const n = this.detail ? sides : Math.max(5, Math.ceil(sides * 0.58));
    const up = profile[0][0] < profile[profile.length - 1][0] ? 1 : -1;
    const rows = profile.map(([y, w, d, x = 0, z = 0], i) =>
      Array.from({ length: n }, (_, j): V3 => {
        const a = ((j * Math.PI * 2) / n) * up;
        const t = 1 + wrinkle * (Math.sin(i * 3.1 + a * 4) + Math.cos(i * 2 + a * 3.0));
        return [
          x + roundPower(Math.cos(a), exponent) * w * t,
          y + wrinkle * d * 0.63 * Math.cos(3 * a + i * 1.68),
          z + roundPower(Math.sin(a), exponent) * d * t,
        ];
      }),
    );
    this.loft(rows, color, mat);
  }
  ellipsoid(c: V3, r: V3, color: number, mat = Material.Matte, n = 12, exponent = 1) {
    const rings = this.detail ? Math.max(4, Math.floor(n * 0.58)) : 4;
    const rows: Ring[] = Array.from({ length: rings + 1 }, (_, i) => {
      const a = Math.PI * (i / rings - 0.5);
      const t = Math.max(0.007, roundPower(Math.cos(a), exponent));
      return [roundPower(Math.sin(a), exponent) * r[1] + c[1], t * r[0], t * r[2], c[0], c[2]];
    });
    this.shape(rows, color, mat, n, exponent);
  }
  tube(path: V3[], radii: number[], color: Face, mat = Material.Matte, sides = 8, ratio = 1) {
    const n = this.detail ? sides : Math.max(4, Math.floor(sides * 0.67));
    const rows: V3[][] = [];
    let tangent: V3 | undefined;
    for (let i = 0; i < path.length; i++) {
      const p = path[i];
      const axis = norm(sub(path[Math.min(i + 1, path.length - 1)], path[Math.max(0, i - 1)]));
      if (!tangent) tangent = Math.abs(axis[1]) > 0.98 ? [1, 0, 0] : norm(cross(axis, up));
      const b = norm(cross(tangent, axis));
      tangent = norm(cross(axis, b));
      const a = tangent,
        r = radii[i];
      rows.push(
        Array.from({ length: n }, (_, j) => {
          const t = (j * Math.PI * 2) / n;
          return add(add(p, scale(a, r * Math.cos(t))), scale(b, r * ratio * Math.sin(t)));
        }),
      );
    }
    this.loft(rows, color, mat);
  }
  rod(a: V3, b: V3, r: number, t: number, color: number, mat = Material.Matte, n = 7) {
    this.tube([a, b], [r, t], color, mat, n);
  }
  box([x, y, z]: V3, [w, h, d]: V3, color: number, mat = Material.Matte) {
    const a: V3 = [x - w / 2, y - h / 2, z - d / 2],
      b: V3 = [x + w / 2, y - h / 2, z - d / 2],
      c: V3 = [x + w / 2, y - h / 2, z + d / 2],
      e: V3 = [x - w / 2, y - h / 2, z + d / 2];
    const off: V3 = [0, h, 0],
      u = add(a, off),
      v = add(b, off),
      j = add(c, off),
      k = add(e, off);
    this.panel(a, b, c, e, color, mat);
    this.panel(k, j, v, u, color, mat);
    this.panel(a, u, v, b, color, mat);
    this.panel(b, v, j, c, color, mat);
    this.panel(c, j, k, e, color, mat);
    this.panel(e, k, u, a, color, mat);
  }
}

export function skeleton() {
  const bones = new Float32Array(16 * 24);
  bones.set(identity);
  return {
    bones,
    put(i: number, parent: Mat, offset: V3 = origin, yaw = 0, pitch = 0, roll = 0, size = 1) {
      const m = multiply(parent, pose(offset, yaw, pitch, roll));
      if (size !== 1) for (let j = 0; j < 12; j++) m[j] *= size;
      bones.set(m, 16 * i);
      return m;
    },
  };
}
