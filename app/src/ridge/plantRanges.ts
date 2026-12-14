import type { BufferSet, Device } from '../cape/gl';
import type { V3 } from '../cape/space';
import type { Visible } from './clip';

interface Patch {
  start: number;
  count: number;
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
  radius: number;
  rootX: number;
  rootZ: number;
  reach: number;
}

// 顶点已经按整棵树或一块草地排在一起。只在进入新地格时计算包围盒，
// 然后让投影、倒影和主镜头各自筛选范围。转动视角不会重新上传顶点。
export class PlantRanges {
  private patches: Patch[] = [];
  private known = new WeakMap<Float32Array, Patch>();
  reset() {
    this.patches.length = 0;
  }
  add(data: Float32Array, start: number, stride: number) {
    if (!data.length) return;
    let patch = this.known.get(data);
    if (!patch) {
      let left = Infinity,
        right = -Infinity,
        back = Infinity,
        front = -Infinity,
        bottom = Infinity,
        top = -Infinity;
      const rootX = data[0],
        rootZ = data[2];
      let reach = 0;
      for (let i = 0; i < data.length; i += stride) {
        const x = data[i] + data[i + 3],
          y = data[i + 1] + data[i + 4],
          z = data[i + 2] + data[i + 5];
        left = Math.min(left, x);
        right = Math.max(right, x);
        bottom = Math.min(bottom, y, data[i + 1]);
        top = Math.max(top, y);
        back = Math.min(back, z);
        front = Math.max(front, z);
        const a = data[i] - rootX,
          b = data[i + 2] - rootZ;
        reach = Math.max(reach, a * a + b * b);
      }
      // 给风摆和草叶远端缩短留余量。所有分枝的可见距离仍按树根计算。
      const dx = (right - left) * 0.5 + 0.37,
        dy = (top - bottom) * 0.5 + 0.12,
        dz = (front - back) * 0.5 + 0.16;
      patch = {
        start: 0,
        count: (data.length / (stride * 4)) * 6,
        x: (left + right) * 0.5,
        y: (bottom + top) * 0.5,
        z: (back + front) * 0.5,
        dx,
        dy,
        dz,
        radius: Math.hypot(dx, dy, dz),
        rootX,
        rootZ,
        reach: Math.sqrt(reach),
      };
      this.known.set(data, patch);
    }
    patch.start = (start / (stride * 4)) * 6;
    this.patches.push(patch);
  }
  draw(device: Device, buffer: BufferSet, visible: Visible, eye: V3, range: number) {
    if (!buffer.elements || !buffer.count) return;
    const gl = device.gl,
      type = buffer.elements.type;
    gl.bindVertexArray(buffer.array);
    let start = -1,
      end = 0;
    const bytes = type === gl.UNSIGNED_SHORT ? 2 : 4;
    for (const a of this.patches) {
      const d = (a.rootX - eye[0]) ** 2 + (a.rootZ - eye[2]) ** 2;
      if (d > (range + a.reach) ** 2 || !visible(a.x, a.y, a.z, a.radius, a.dx, a.dy, a.dz))
        continue;
      // 省掉零星面片的绘制指令有时比提交它们更贵。把相近的连续段合成一次绘制。
      if (start >= 0 && a.start - end >= 660) {
        gl.drawElements(gl.TRIANGLES, end - start, type, bytes * start);
        start = -1;
      }
      if (start < 0) start = a.start;
      end = a.start + a.count;
    }
    if (start >= 0) gl.drawElements(gl.TRIANGLES, end - start, type, bytes * start);
  }
}
