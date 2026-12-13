import { add, sub, norm, cross, scale, point, pose, identity, multiply, type V3 } from './space';

export const enum Surface {
  Paint,
  Stone,
  Sand,
  Timber,
  Tile,
  Metal,
  Glass,
  Leaf,
  Glow,
  Rubber,
  Plaster,
  Cliff,
  Fabric,
  Grate,
  Gauge,
  Dial,
}

export const STRIDE = 10;
export const color = (n: number): V3 => [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
export function shade(n: number, amount: number) {
  const tone = (bits: number) => Math.min(255, Math.max(0, Math.round(((n >> bits) & 255) * amount)));
  return (tone(16) << 16) + (tone(8) << 8) + tone(0);
}

// 每个场景块连续存储位置、法线、颜色和材质编号。上传后即可释放 CPU 端顶点。
export class Mesh {
  private storage = new Float32Array(STRIDE * 256);
  private cursor = 0;
  private transform = identity;
  get vertices() {
    return this.storage.subarray(0, this.cursor);
  }
  at(center: V3, heading: number, fn: () => void, pitch = 0, roll = 0) {
    const prev = this.transform;
    this.transform = multiply(prev, pose(center, heading, pitch, roll));
    fn();
    this.transform = prev;
  }
  // 平滑同材质曲面，保留折角。
  smooth(emit: () => void, minDot = 0.31) {
    const start = this.cursor;
    emit();
    const t = this.storage;
    const groups = new Map<string, number[]>();
    for (let i = start; i < this.cursor; i += STRIDE) {
      const key =
        Math.round(t[i] * 1e3) +
        ',' +
        Math.round(t[i + 1] * 1e3) +
        ',' +
        Math.round(t[i + 2] * 1e3) +
        ',' +
        t[i + 9];
      const group = groups.get(key);
      if (group) group.push(i);
      else groups.set(key, [i]);
    }
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      const smooth = group.map(i => {
        let x = 0,
          y = 0,
          z = 0;
        for (const k of group) {
          const weight = t[i + 3] * t[k + 3] + t[i + 4] * t[k + 4] + t[i + 5] * t[k + 5];
          if (weight < minDot) continue;
          x += t[k + 3];
          y += t[k + 4];
          z += t[k + 5];
        }
        return norm([x, y, z]);
      });
      group.forEach((offset, i) => t.set(smooth[i], offset + 3));
    }
  }
  private write(p: V3, n: V3, c: V3, material: Surface) {
    if (this.cursor + STRIDE > this.storage.length) {
      const next = new Float32Array(this.storage.length * 2);
      next.set(this.storage);
      this.storage = next;
    }
    const t = this.storage,
      i = this.cursor;
    t[i] = p[0];
    t[i + 1] = p[1];
    t[i + 2] = p[2];
    t[i + 3] = n[0];
    t[i + 4] = n[1];
    t[i + 5] = n[2];
    t[i + 6] = c[0];
    t[i + 7] = c[1];
    t[i + 8] = c[2];
    t[i + 9] = material;
    this.cursor += STRIDE;
  }
  // 松针使用独立的叶面坐标，片元法线由叶面的实际空间方向确定。
  tuft(center: V3, w: number, h: number, angle: number, tilt: number, tint: number) {
    const col = color(tint);
    const t = multiply(this.transform, pose(center, angle, tilt));
    const a = point(t, [-w, h, 0]),
      b = point(t, [w, h, 0]),
      c = point(t, [w, -h, 0]),
      d = point(t, [-w, -h, 0]);
    this.write(a, [0, 0, 1], col, Surface.Leaf);
    this.write(b, [1, 0, 1], col, Surface.Leaf);
    this.write(c, [1, 1, 1], col, Surface.Leaf);
    this.write(a, [0, 0, 1], col, Surface.Leaf);
    this.write(c, [1, 1, 1], col, Surface.Leaf);
    this.write(d, [0, 1, 1], col, Surface.Leaf);
  }
  tri(a: V3, b: V3, c: V3, tint: number, mat = Surface.Paint, d?: V3) {
    const t = this.transform;
    const u = point(t, a),
      v = point(t, b),
      w = point(t, c);
    const normal = norm(cross(sub(v, u), sub(w, u))),
      col = color(tint);
    this.write(u, normal, col, mat);
    this.write(v, normal, col, mat);
    this.write(w, normal, col, mat);
    if (d) {
      this.write(u, normal, col, mat);
      this.write(w, normal, col, mat);
      this.write(point(t, d), normal, col, mat);
    }
  }
  quad(a: V3, b: V3, c: V3, d: V3, tint: number, mat = Surface.Paint) {
    this.tri(a, b, c, tint, mat, d);
  }
  box([x, y, z]: V3, w: number, h: number, l: number, tint: number, mat = Surface.Paint) {
    w *= 0.5;
    h *= 0.5;
    l *= 0.5;
    const a: V3 = [x - w, y - h, z - l],
      b: V3 = [x + w, y - h, z - l],
      c: V3 = [x + w, y - h, z + l],
      d: V3 = [x - w, y - h, z + l];
    const e: V3 = [x - w, y + h, z - l],
      f: V3 = [x + w, y + h, z - l],
      g: V3 = [x + w, y + h, z + l],
      k: V3 = [x - w, y + h, z + l];
    this.quad(a, b, c, d, tint, mat);
    this.quad(e, k, g, f, tint, mat);
    this.quad(a, e, f, b, tint, mat);
    this.quad(b, f, g, c, tint, mat);
    this.quad(c, g, k, d, tint, mat);
    this.quad(d, k, e, a, tint, mat);
  }
  tube(a: V3, b: V3, r: number, tint: number, mat = Surface.Paint, segments = 8, r2 = r, caps = true) {
    const axis = norm(sub(b, a));
    const u = norm(cross(axis, Math.abs(axis[1]) < 0.95 ? [0, 1, 0] : [0, 0, 1]));
    const v = cross(axis, u);
    let p = add(a, scale(u, r)),
      q = add(b, scale(u, r2));
    for (let i = 1; i <= segments; i++) {
      const t = (2 * Math.PI * i) / segments,
        offset = add(scale(u, Math.cos(t)), scale(v, Math.sin(t)));
      const k = add(a, scale(offset, r)),
        l = add(b, scale(offset, r2));
      if (!r2) this.tri(p, k, b, tint, mat);
      else this.quad(p, k, l, q, tint, mat);
      if (caps) {
        this.tri(a, k, p, tint, mat);
        if (r2) this.tri(b, q, l, tint, mat);
      }
      p = k;
      q = l;
    }
  }
  pillar([x, y, z]: V3, h: number, r: number, tint: number, mat = Surface.Paint, n = 10, r2 = r, caps = true) {
    this.tube([x, y, z], [x, y + h, z], r, tint, mat, n, r2, caps);
  }
  rail(path: V3[], r: number, tint: number, mat = Surface.Metal, sides = 6) {
    for (let i = 1; i < path.length; i++) this.tube(path[i - 1], path[i], r, tint, mat, sides, r, false);
  }
}
