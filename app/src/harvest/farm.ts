import { Valley } from '../ridge/world';
import type { Farm, Match } from './types';

// 同一块地在多人重叠收割时也只有一个成熟时刻。只在开季和断线恢复时重置全表。
export class Farmland extends Valley<Farm> {
  readyAt: Float32Array;
  rare: Uint8Array;
  changes = 0;
  redrawAll = true;
  readonly changedTiles = new Set<number>();
  constructor(data: Farm) {
    super(data);
    this.readyAt = new Float32Array(data.size);
    this.rare = new Uint8Array(data.size);
  }
  receive(msg: Match) {
    if (msg.full) {
      this.redrawAll = true;
      this.changedTiles.clear();
      this.readyAt.fill(0);
      this.rare.fill(0);
      for (const id of msg.rare ?? []) this.rare[id] = 1;
    }
    for (const [id, time] of msg.cuts) {
      this.readyAt[id] = time;
      if (!this.redrawAll) this.changedTiles.add(id);
    }
    if (msg.full || msg.cuts.length) this.changes++;
  }
  locate(x: number, z: number, pad = 0) {
    const { cell, fields } = this.data;
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i];
      if (x >= f.x - pad && x < f.x + f.cols * cell + pad && z >= f.z - pad && z < f.z + f.rows * cell + pad)
        return i;
    }
    return -1;
  }
  center(i: number) {
    const f = this.data.fields[i];
    return { ...f, x: f.x + f.cols * this.data.cell * 0.5, z: f.z + f.rows * this.data.cell * 0.5 };
  }
  uncut(i: number, frame: number) {
    const field = this.data.fields[i],
      n = field.cols * field.rows;
    let left = 0;
    for (let id = field.start; id < field.start + n; id++) if (this.readyAt[id] <= frame) left++;
    return left / n;
  }
}

// 大数字的字号、基线和每个数字的位置保持稳定，购买门槛向上取整，余额向下取整。
export function amount(n: number, roundUp = false) {
  if (n < 10000) return String(Math.max(0, Math.floor(n)));
  const [by, unit] = n >= 1e8 ? ([1e8, '亿'] as const) : ([1e4, '万'] as const);
  const places = n / by < 10 ? 2 : n / by < 100 ? 1 : 0;
  const factor = 10 ** places;
  return String((roundUp ? Math.ceil : Math.floor)((n * factor) / by) / factor) + unit;
}
export function clock(seconds: number) {
  const n = Math.floor(seconds);
  return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
}
