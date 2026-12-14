import { add, cross, norm, scale, sub, type V3 } from '../cape/space';
import type { Device } from '../cape/gl';

export const TAU = Math.PI * 2;
export const UP: V3 = [0, 1, 0];
export const rgb = (n: number): V3 => [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
export const M = {
  stone: 0,
  glass: 1,
  house: 2,
  classic: 3,
  metal: 4,
  light: 5,
  wing: 6,
  road: 7,
  leaf: 8,
  sign: 9,
  ruby: 10,
  rail: 11,
  face: 12,
  spiral: 13,
  roof: 14,
  field: 15,
  swift: 16,
  pearl: 17,
  arrow: 18,
  star: 19,
  pond: 20,
  square: 21,
  garden: 22,
  tiles: 23,
  traffic: 24,
  headlights: 25,
} as const;
type Point = [number, number];
export type Section = { y: number; loop: Point[] };
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);

// 只在建模阶段生成数组。每一组网格只上传一次，绘制时复用 VAO。
export class Mesh {
  data: number[] = [];
  index: number[] = [];
  get size() {
    return this.data.length / 12;
  }
  vertex(p: V3, n: V3, color: number, style: number, u: number, v: number) {
    this.data.push(
      p[0],
      p[1],
      p[2],
      n[0],
      n[1],
      n[2],
      (color >> 16) / 255,
      ((color >> 8) & 255) / 255,
      (color & 255) / 255,
      u,
      v,
      style,
    );
  }
  triangle(a: V3, b: V3, c: V3, color: number, style: number = M.stone, normal?: V3) {
    const k = this.size,
      n = normal ?? norm(cross(sub(b, a), sub(c, a)));
    this.vertex(a, n, color, style, 0, 0);
    this.vertex(b, n, color, style, 1, 0);
    this.vertex(c, n, color, style, 0, 1);
    this.index.push(k, k + 1, k + 2);
  }
  quad(
    a: V3,
    b: V3,
    c: V3,
    d: V3,
    color: number,
    style: number = M.stone,
    normal?: V3,
    width = len(sub(b, a)),
    height = len(sub(d, a)),
    u = 0,
    v = 0,
  ) {
    const k = this.size,
      n = normal ?? norm(cross(sub(b, a), sub(d, a)));
    this.vertex(a, n, color, style, u, v);
    this.vertex(b, n, color, style, u + width, v);
    this.vertex(c, n, color, style, u + width, v + height);
    this.vertex(d, n, color, style, u, v + height);
    this.index.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    style: number = M.stone,
    roof = color,
    bottom = false,
  ) {
    const a = x - w / 2,
      b = x + w / 2,
      l = z - d / 2,
      r = z + d / 2,
      t = y + h;
    this.quad([a, y, r], [b, y, r], [b, t, r], [a, t, r], color, style, [0, 0, 1], w, h);
    this.quad([b, y, l], [a, y, l], [a, t, l], [b, t, l], color, style, [0, 0, -1], w, h);
    this.quad([a, y, l], [a, y, r], [a, t, r], [a, t, l], color, style, [-1, 0, 0], d, h);
    this.quad([b, y, r], [b, y, l], [b, t, l], [b, t, r], color, style, [1, 0, 0], d, h);
    this.quad(
      [a, t, r],
      [b, t, r],
      [b, t, l],
      [a, t, l],
      roof,
      style === M.light ? M.light : M.roof,
      UP,
      w,
      d,
    );
    if (bottom) this.quad([a, y, l], [b, y, l], [b, y, r], [a, y, r], color, M.stone, [0, -1, 0], w, d);
  }
  // 各层从 +x 开始，随角度增加朝 +z 绕行。可自由修改截面、转角和半径。
  loft(path: Section[], color: number, style: number = M.stone, cap = true, smooth = false) {
    const count = path[0].loop.length;
    const face = (a: Point, b: Point, dy: number): V3 => norm([b[1] - a[1], dy, a[0] - b[0]]);
    const vec = (s: Section, i: number): V3 => [s.loop[i][0], s.y, s.loop[i][1]];
    let offset = 0;
    const lengths = path[0].loop.map((p, i) => len(sub(vec(path[0], (i + 1) % count), vec(path[0], i))));
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      for (let q = 1; q < path.length; q++) {
        const cur = path[q - 1],
          next = path[q];
        const a = vec(cur, i),
          b = vec(cur, j),
          c = vec(next, j),
          d = vec(next, i);
        const n = norm(cross(sub(d, a), sub(b, a)));
        if (!smooth) {
          this.quad(a, b, c, d, color, style, n, lengths[i], next.y - cur.y, offset, cur.y);
        } else {
          const k = this.size;
          const normal = (s: Section, h: number) => {
            const x = face(s.loop[(h + count - 1) % count], s.loop[(h + 1) % count], 0);
            return norm([x[0], n[1], x[2]]);
          };
          this.vertex(a, normal(cur, i), color, style, offset, cur.y);
          this.vertex(b, normal(cur, j), color, style, offset + lengths[i], cur.y);
          this.vertex(c, normal(next, j), color, style, offset + lengths[i], next.y);
          this.vertex(d, normal(next, i), color, style, offset, next.y);
          this.index.push(k, k + 1, k + 2, k, k + 2, k + 3);
        }
      }
      offset += lengths[i];
    }
    if (cap) {
      const s = path[path.length - 1];
      for (let i = 1; i < count - 1; i++)
        this.triangle(
          vec(s, 0),
          vec(s, i),
          vec(s, i + 1),
          color,
          style === M.light ? M.light : M.roof,
          UP,
        );
    }
  }
  column(
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    hue: number,
    style: number = M.stone,
    slices = 10,
    top = r,
    depth = 1,
    phase = 0,
  ) {
    const ring = (radius: number, v: number): Section => ({
      y: v,
      loop: Array.from({ length: slices }, (_, i) => {
        const angle = (TAU * i) / slices + phase;
        return [x + Math.cos(angle) * radius, z + Math.sin(angle) * radius * depth];
      }),
    });
    this.loft([ring(r, y), ring(top, y + h)], hue, style, true, slices >= 12);
  }
  rod(a: V3, b: V3, r: number, hue: number, style: number = M.metal, slices = 5, top = r) {
    const axis = norm(sub(b, a));
    const ex = norm(cross(axis, Math.abs(axis[1]) < 0.9 ? UP : [1, 0, 0]));
    const ez = cross(ex, axis);
    const side = (i: number) =>
      add(scale(ex, Math.cos((TAU * i) / slices)), scale(ez, Math.sin((TAU * i) / slices)));
    let norm0 = side(0);
    for (let i = 1; i <= slices; i++) {
      const norm1 = side(i);
      this.quad(
        add(a, scale(norm0, r)),
        add(a, scale(norm1, r)),
        add(b, scale(norm1, top)),
        add(b, scale(norm0, top)),
        hue,
        style,
        norm(add(norm0, norm1)),
      );
      norm0 = norm1;
    }
  }
  sphere(
    center: V3,
    radius: number,
    hue: number,
    style: number = M.metal,
    slices = 14,
    rows = 9,
    tall = 1,
  ) {
    const first = this.size;
    for (let j = 0; j <= rows; j++) {
      const phi = Math.PI * (j / rows - 0.5),
        rim = Math.cos(phi),
        dy = Math.sin(phi);
      for (let i = 0; i <= slices; i++) {
        const a = (TAU * i) / slices,
          n: V3 = [rim * Math.cos(a), dy, rim * Math.sin(a)];
        const p = add(center, scale(n, radius));
        p[1] = center[1] + radius * dy * tall;
        this.vertex(p, n, hue, style, a * radius, (phi + Math.PI / 2) * radius);
        if (i && j) {
          const q = first + j * (slices + 1) + i;
          this.index.push(q - slices - 2, q - 1, q, q, q - slices - 1, q - slices - 2);
        }
      }
    }
  }
  upload(d: Device) {
    const b = d.buffer(new Float32Array(this.data), [3, 3, 3, 2, 1]);
    d.indices(b, this.size > 65535 ? new Uint32Array(this.index) : new Uint16Array(this.index));
    this.data = [];
    this.index = [];
    return b;
  }
}
