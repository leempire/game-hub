import { PlantRanges } from './plantRanges';
import type { Visible } from './clip';
import { broadTree, isBamboo } from './branches';
import { clearGround } from './banks';
import type { Device, BufferSet } from '../cape/gl';
import { seeded, type V3 } from '../cape/space';
import { replaceBuffer } from './terrain';
import { type Scenery, type Valley } from './world';

const sizes = [3, 3, 2, 4];
const stride = 12;
// 同一叶片的四个顶点拥有独立的 UV，两个三角形共享对角线。
export function foliageIndices(quads: number) {
  // 0xffff 在 WebGL2 是固定图元重启索引。
  const result = quads * 4 < 65536 ? new Uint16Array(quads * 6) : new Uint32Array(quads * 6);
  for (let i = 0; i < quads; i++) {
    const a = i * 4,
      b = i * 6;
    result[b] = a;
    result[b + 1] = a + 1;
    result[b + 2] = result[b + 3] = a + 2;
    result[b + 4] = a + 1;
    result[b + 5] = a + 3;
  }
  return result;
}

function stream(device: Device, buffer: BufferSet) {
  let capacity = 0;
  return (data: Float32Array) => {
    replaceBuffer(device, buffer, data, stride);
    const quads = buffer.count / 4;
    // 跨过草地格时只更新顶点。以 25% 的余量扩容，短批次只绘制有效前缀。
    if (quads > capacity) {
      capacity = Math.ceil(quads * 1.25);
      device.indices(buffer, foliageIndices(capacity));
    }
    if (buffer.elements) buffer.elements.count = quads * 6;
  };
}

class Leaves {
  constructor(
    private readonly autumn = false,
    private readonly meadowAt?: (x: number, z: number) => boolean,
  ) {}
  items: number[] = [];
  // 0 远林，1 小枝，2 草花，3 树皮，4 竹秆。仅在远林中把本地横轴转向镜头。
  quad(
    center: V3,
    verts: V3[],
    uv: number[],
    material: number,
    tint: number,
    scale: number,
    variant: number,
  ) {
    for (let k = 0; k < 4; k++) {
      this.items.push(
        center[0],
        center[1],
        center[2],
        verts[k][0],
        verts[k][1],
        verts[k][2],
        uv[k % 2 ? 2 : 0],
        uv[k >= 2 ? 3 : 1],
        material,
        tint,
        scale,
        variant,
      );
    }
  }
  tree(v: Valley, x: number, z: number, h: number, r: () => number) {
    const y = v.height(x, z);
    const broad = v.data.area === 'guilin' || v.data.area === 'dunhuang';
    const w = h * ((broad ? 0.236 : 0.159) + r() * 0.083);
    const idx = broad ? (!isBamboo(v.data.area, x) ? 0.5 : 0) : r() > 0.48 ? 0.5 : 0;
    this.quad(
      [x, y - h * 0.026, z],
      [
        [-w, 0, 0],
        [w, 0, 0],
        [-w, h, 0],
        [w, h, 0],
      ],
      [idx + 0.005, 0.999, idx + 0.495, 0.002],
      0,
      0.75 + r() * 0.43,
      h,
      r(),
    );
  }
  trunk(v: Valley, x: number, z: number, h: number, r: () => number, detail: boolean) {
    const y = v.height(x, z);
    const center: V3 = [x, y, z];
    if (v.data.vista && (v.data.area === 'guilin' || v.data.area === 'dunhuang')) {
      broadTree(this, center, h, isBamboo(v.data.area, x), r, detail);
      return;
    }
    const rad = h * 0.018;
    const bark = (a: number, l: number): V3 => {
      const k = rad * (1 - l * 0.92 + 0.63 * Math.max(0, 1 - l * 19));
      return [Math.cos(a) * k, h * l, Math.sin(a) * k];
    };
    const layers = [-0.08, 0.063, 0.58, 0.968];
    for (let i = 0; i < 9; i++) {
      const a = (i * Math.PI * 2) / 9,
        b = ((i + 1) * Math.PI * 2) / 9;
      for (let j = 0; j < layers.length - 1; j++) {
        const p = layers[j],
          q = layers[j + 1];
        this.quad(
          center,
          [bark(a, p), bark(b, p), bark(a, q), bark(b, q)],
          [i / 9, -p * 5, (i + 1) / 9, -q * 5],
          3,
          0.92,
          h,
          0,
        );
      }
    }
    const tint = r() * 0.33 + 0.77;
    // 高处枝条趋短且上扬，树冠并非圆锥，也不会随观察者整棵旋转。
    const n = this.autumn ? (detail ? 79 : 47) : detail ? 161 : 87,
      base = this.autumn ? 0.29 + r() * 0.089 : 0.115 + r() * 0.165;
    for (let i = 0; i < n; i++) {
      const q = i / n,
        l = base + (0.966 - base) * q;
      const a = i * 2.39996 + 0.55 * r();
      const c = Math.cos(a),
        s = Math.sin(a);
      const len =
        (0.14 + 0.096 * r()) *
          h *
          (this.autumn ? 0.55 + 0.49 * Math.sin(q * 3.65) : Math.pow(1 - q, 0.665)) +
        0.18;
      const rise = len * (r() * 0.51 - (this.autumn ? 0.01 : 0.42) + q * 0.36) + 0.072;
      const width = len * (0.34 + r() * 0.25);
      const lean = (r() - 0.5) * 1.21;
      const side =
        v.data.area === 'dunhuang' || v.data.area === 'guilin'
          ? v.data.area === 'dunhuang' || Math.sin(x * 141.25) > 0.1
            ? 0.5
            : 0
          : (x * 141.25) % 1 > 0.5 || (x * 141.25) % 1 < -0.5
            ? 0.5
            : 0;
      const ai = this.autumn
        ? [side + 0.022, 0.583, side + 0.478, 0.024]
        : r() > 0.54
          ? [0.281, 0.791, 0.641, 0.405]
          : [0.638, 0.387, 0.997, 0.023];
      const pt = (d: number, w: number): V3 => [
        len * d * c - s * width * w,
        h * l + rise * d + width * w * lean,
        len * d * s + c * width * w,
      ];
      this.quad(center, [pt(0, -1), pt(0, 1), pt(1, -1), pt(1, 1)], ai, 1, tint, h, q);
      if (detail && i % 2 === 0) {
        const mid = pt(0.31, 0),
          tip = pt(0.97, 0);
        const leaf = (p: V3, k: number): V3 => [p[0], p[1] + k * width * 0.62, p[2]];
        this.quad(center, [leaf(mid, -1), leaf(mid, 1), leaf(tip, -1), leaf(tip, 1)], ai, 1, tint, h, q);
      }
    }
  }
  field(v: Valley, a: number, b: number, high: boolean) {
    const r = seeded((Math.imul(a, 779777) + Math.imul(b, 552271)) ^ 755113);
    const lupines = Math.hypot(a + 260, b - 246) < 60;
    const density = 0.24 + 0.65 * r() + 0.25 * Math.sin(a * 0.63 - b * 0.45);
    const vista = !!v.data.vista;
    const region = v.data.area;
    const n = (high ? 80 : 54) * density;
    const limit = region === 'wuling' ? 293 : region === 'yamdrok' || region === 'kanas' ? 178 : 102;
    for (let k = 0; k < n; k++) {
      const x = a + r() * 4,
        z = b + r() * 4;
      const y = v.height(x, z),
        trail = v.trail(x, z);
      if (
        y < (region === 'guilin' ? 0.082 : 0.55) ||
        (vista && clearGround(v, x, z)) ||
        y > limit ||
        (vista &&
          Math.max(Math.abs(v.height(x + 0.8, z) - y), Math.abs(v.height(x, z + 0.8) - y)) > 0.76) ||
        (this.meadowAt && !this.meadowAt(x, z)) ||
        trail > r() * 0.84 ||
        v.blocked(x, y + 0.08, z, 0.09)
      )
        continue;
      const h = (0.19 + r() * 0.415) * (1 - trail * 0.49);
      const flower =
        v.data.area !== 'dunhuang' &&
        r() < (lupines ? 0.52 : vista ? 0.023 + 0.051 * density : 0.09 + density * 0.058);
      const variant = flower ? (lupines ? 2 : 1 + Math.floor(r() * 3)) : 0;
      const height =
        h *
        (flower ? 1.21 : 1) *
        (vista ? (flower ? 0.702 : 0.954) : 1) *
        (region === 'guilin' && y < 1 ? 0.957 + 0.821 * density : 1);
      const width = height * (0.48 + 0.31 * r());
      const u = (variant % 2) * 0.5,
        w = Math.floor(variant * 0.5) * 0.5;
      const tint = 0.73 + 0.41 * r();
      const orient = r() * 6.283;
      const center: V3 = [x, y - 0.049, z];
      for (let f = 0; f < (flower ? 2 : 1); f++) {
        const angle = orient + f * 1.46;
        const c = Math.cos(angle) * width,
          s = Math.sin(angle) * width;
        this.quad(
          center,
          [
            [-c, 0, -s],
            [c, 0, s],
            [-c, height, -s],
            [c, height, s],
          ],
          [u + 0.008, w + 0.488, u + 0.492, w + 0.005],
          2,
          tint,
          height,
          variant,
        );
      }
    }
  }
}

// 按 4 米草地格和单棵近树缓存 CPU 几何。只保留当前窗口，不随探索路程增长。
// 每 8 米移动一次窗口，合并后只上传两批近景。
function batches(ranges?: PlantRanges) {
  let cache = new Map<number, Float32Array>();
  let slab = new Float32Array(0);
  return (visit: (take: (key: number, fill: () => number[]) => void) => void) => {
    const next = new Map<number, Float32Array>();
    let n = 0;
    ranges?.reset();
    visit((k, fill) => {
      const data = cache.get(k) ?? new Float32Array(fill());
      next.set(k, data);
      ranges?.add(data, n, stride);
      n += data.length;
    });
    cache = next;
    if (slab.length < n) slab = new Float32Array(Math.ceil(n * 1.14));
    let start = 0;
    for (const data of next.values()) {
      slab.set(data, start);
      start += data.length;
    }
    return slab.subarray(0, n);
  };
}

export function forest(
  device: Device,
  v: Valley,
  high: boolean,
  autumn = false,
  meadow?: (x: number, z: number) => boolean,
  airborne = false,
) {
  const canopy = new Leaves(autumn, meadow);
  const grove = v.data.vista && (v.data.area === 'guilin' || v.data.area === 'dunhuang');
  const spruces: Scenery[] = [];
  const r = seeded(74625);
  for (const item of v.data.objects) {
    const [kind, x, z, h] = item;
    if (kind === 0) {
      spruces.push(item);
      if (!v.data.vista) canopy.tree(v, x, z, h, r);
    }
  }
  const distant = canopy.items.length ? device.buffer(new Float32Array(canopy.items), sizes) : null;
  if (distant) device.indices(distant, foliageIndices(distant.count / 4));
  const local = device.buffer(new Float32Array(0), sizes, true);
  const flowers = device.buffer(new Float32Array(0), sizes, true);
  const uploadTrees = stream(device, local),
    uploadFlowers = stream(device, flowers);
  const range = high ? 25 : 16;
  let lastX = NaN,
    lastY = NaN,
    lastZ = NaN;
  const branches = v.data.vista ? new PlantRanges() : undefined;
  const fields = v.data.vista ? new PlantRanges() : undefined;
  const gatherTrees = batches(branches),
    gatherGrass = batches(fields);
  const cells = Math.ceil((range + 6) / 4);
  function update(eye: V3) {
    const x = Math.round(eye[0] / 8) * 8,
      z = Math.round(eye[2] / 8) * 8;
    const y = airborne ? Math.round(eye[1] / 8) * 8 : 0;
    if (x === lastX && z === lastZ && y === lastY) return;
    lastY = y;
    lastX = x;
    lastZ = z;
    const near = gatherTrees((take) => {
      for (let i = 0; i < spruces.length; i++) {
        const tree = spruces[i],
          a = tree[1],
          b = tree[2];
        const d2 = (a - x) ** 2 + (b - z) ** 2;
        if (d2 > (range + 8) ** 2) continue;
        if (airborne && Math.abs(y - v.ground(a, b)) > range + 9) continue;
        const detail = high && d2 < 400;
        take(i * 2 + Number(detail), () => {
          const chunk = new Leaves(autumn, meadow);
          chunk.trunk(v, a, b, tree[3], seeded(Math.round(a * 541 + b * 1337)), detail);
          return chunk.items;
        });
      }
    });
    const grass = gatherGrass((take) => {
      for (let i = -cells; i <= cells; i++)
        for (let j = -cells; j <= cells; j++) {
          if ((i * i + j * j) * 16 > (range + 7) ** 2) continue;
          const a = x + i * 4,
            b = z + j * 4;
          if (airborne && Math.abs(y - v.ground(a, b)) > range + 17) continue;
          take(a * 4096 + b, () => {
            const chunk = new Leaves(autumn, meadow);
            chunk.field(v, a, b, high);
            return chunk.items;
          });
        }
    });
    uploadTrees(near);
    uploadFlowers(grass);
  }
  return {
    range,
    update,
    draw(reflection: boolean, shadow: boolean, visible: Visible, eye: V3) {
      if (distant) device.draw(distant);
      // 竹林和绿洲临水的近树在镜中用同一份三维枝干，草花仍只画在岸上。
      if (local.count && (!reflection || grove)) {
        if (branches) branches.draw(device, local, visible, eye, range + 1);
        else device.draw(local);
      }
      if (!reflection && flowers.count && (!shadow || high)) {
        if (fields) fields.draw(device, flowers, visible, eye, range);
        else device.draw(flowers);
      }
    },
  };
}
