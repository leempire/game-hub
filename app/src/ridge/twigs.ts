import { seeded } from '../cape/space';

// 两种竹枝、两种阔叶小枝共用一张图。按固定种子画出每枝的主脉和侧叶。
// 每场景只生成一次，重复进入和相册回放仍是同一株。枝梗的接点在格子左边中部。
export function twigs() {
  const w = 256,
    h = 192;
  const width = w * 2,
    height = h * 2;
  const rgba = new Uint8Array(width * height * 4);
  const r = seeded(497533);
  for (let cell = 0; cell < 4; cell++) {
    const bamboo = cell < 2;
    const ox = (cell % 2) * w,
      oy = Math.floor(cell / 2) * h;
    // 透明边留有叶片的底色，线性采样和缩小后不产生黑边。
    for (let y = 0; y < h; y++) {
      let k = ((y + oy) * width + ox) * 4;
      for (let x = 0; x < w; x++, k += 4) {
        rgba[k] = 67;
        rgba[k + 1] = 92;
        rgba[k + 2] = 36;
      }
    }
    function brush(
      x: number,
      y: number,
      dx: number,
      dy: number,
      radius: number,
      shade: number,
      leaf: boolean,
    ) {
      const len = Math.max(Math.hypot(dx, dy), 1);
      const nx = -dy / len,
        ny = dx / len;
      const bow = leaf ? (r() - 0.44) * len * 0.29 : 0;
      const red = leaf ? (bamboo ? 101 : 87) : 108;
      const green = leaf ? (bamboo ? 132 : 117) : 96;
      const blue = leaf ? (bamboo ? 39 : 42) : 56;
      const steps = Math.ceil(len * 1.7);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps,
          bend = 4 * t * (1 - t);
        const wide = leaf
          ? radius * bend * (1.28 - 0.47 * t) + 0.42
          : radius * (1 - 0.68 * t) + 0.5;
        const a = x + t * dx + nx * bow * bend,
          b = y + t * dy + ny * bow * bend;
        const light = shade * (0.791 + 0.31 * t);
        for (let j = -wide; j <= wide; j += 0.78) {
          const u = Math.round(a + j * nx),
            v = Math.round(b + j * ny);
          if (u < 2 || v < 2 || u > w - 3 || v > h - 3) continue;
          const f = light * (j < 0 ? 0.86 : 1.05) * (Math.abs(j) < 0.55 ? 1.24 : 1);
          const k = ((oy + v) * width + ox + u) * 4;
          rgba[k] = Math.min(255, red * f);
          rgba[k + 1] = Math.min(255, green * f);
          rgba[k + 2] = blue * f;
          rgba[k + 3] = 255;
        }
      }
    }
    const span = bamboo ? 181 : 204;
    const axis = (t: number) => h * 0.5 + (cell % 2 ? 18 : -13) * t * (2 - t);
    for (let j = 0; j < 8; j++) {
      brush(
        2 + (span * j) / 8,
        axis(j / 8),
        span / 8,
        axis((j + 1) / 8) - axis(j / 8),
        1.74 - j * 0.14,
        0.86,
        false,
      );
    }
    for (let j = 0; j < 11; j++) {
      const t = 0.066 + j * 0.083;
      const x = 2 + span * t,
        y = axis(t);
      const side = j % 2 ? 1 : -1;
      const dx = (29 + 27 * r()) * (1 - 0.53 * t);
      const dy = (28 + 30 * r()) * (1 - t * t) * side;
      const base = 0.78 + 0.47 * r();
      brush(x, y, dx, dy, 1.03, base, false);
      const count = bamboo ? 9 : 16;
      for (let i = 0; i < count; i++) {
        const u = (i + 1) / count;
        const dir = i % 2 ? 1 : -1;
        const a =
          Math.atan2(dy, dx) * (bamboo ? 0.46 : 0.87) +
          (i === count - 1 ? 0 : dir * (0.47 + 0.73 * r()) * (1 - 0.51 * u));
        const length = (bamboo ? 42 : 19) * (0.67 + 0.68 * r());
        const spread = length * (bamboo ? 0.052 + 0.037 * r() : 0.159 + 0.15 * r());
        brush(
          x + u * dx,
          y + u * dy,
          length * Math.cos(a),
          length * Math.sin(a),
          spread,
          base * (0.75 + 0.61 * r()),
          true,
        );
      }
    }
  }
  return { rgba, width, height };
}
