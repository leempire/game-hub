import { add, cross, lerp, norm, scale, sub, type V3 } from '../cape/space';

// 和远处林冠采样同一株。河边一丛竹在远近两档都保留分秆的外形。
export const isBamboo = (area: string | undefined, x: number) =>
  area === 'guilin' && Math.sin(x * 141.25) <= 0.1;

interface Canopy {
  quad(
    root: V3,
    vertices: V3[],
    uv: number[],
    type: number,
    tint: number,
    h: number,
    stage: number,
  ): void;
}

const vertical: V3 = [0, 1, 0];
const polar = (a: number, r: number, y: number): V3 => [Math.cos(a) * r, y, Math.sin(a) * r];

// 共用林地的动态顶点批次。不同画质的主干和分叉位置一致，近处多画一层叶面。
export function broadTree(
  mesh: Canopy,
  root: V3,
  h: number,
  bamboo: boolean,
  random: () => number,
  close: boolean,
) {
  const spin = random() * Math.PI * 2;
  const tint = 0.83 + 0.32 * random();
  const wood = bamboo ? 4 : 3;
  // 主干截面在水平面上，横向伸出的树枝改用枝条的垂直截面。
  function limb(a: V3, b: V3, ra: number, rb: number, sides: number, branch = false) {
    const d = sub(b, a);
    const tangent = branch ? norm(cross(d, vertical)) : ([1, 0, 0] as V3);
    const side = branch ? norm(cross(tangent, d)) : ([0, 0, 1] as V3);
    const normal = (i: number) => {
      const angle = (i * Math.PI * 2) / sides;
      return add(scale(tangent, Math.cos(angle)), scale(side, Math.sin(angle)));
    };
    let p = normal(0);
    for (let i = 0; i < sides; i++) {
      const q = normal(i + 1);
      mesh.quad(
        root,
        [add(a, scale(p, ra)), add(a, scale(q, ra)), add(b, scale(p, rb)), add(b, scale(q, rb))],
        [i / sides, -a[1] * 0.58, (i + 1) / sides, -b[1] * 0.58],
        wood,
        tint,
        h,
        branch ? 1 : 0,
      );
      p = q;
    }
  }
  function spray(
    at: V3,
    angle: number,
    length: number,
    rise: number,
    roll: number,
    variant: number,
    light: number,
  ) {
    const tip = add(at, polar(angle, length, rise));
    const u = (variant & 1) * 0.5,
      v = bamboo ? 0 : 0.5;
    const unit = polar(angle + Math.PI * 0.5, Math.cos(roll), Math.sin(roll));
    const wing = scale(unit, Math.hypot(length, rise) * (bamboo ? 0.272 : 0.422));
    if (bamboo) {
      const mid = lerp(at, tip, 0.405);
      mid[1] += length * (0.164 + 0.095 * Math.cos(angle + rise * 2));
      tip[1] -= length * 0.183;
      const span = scale(wing, 0.722);
      const color = tint * light;
      mesh.quad(
        root,
        [sub(at, span), sub(mid, wing), add(at, span), add(mid, wing)],
        [u + 0.004, v + 0.001, u + 0.201, v + 0.499],
        1,
        color,
        h,
        0,
      );
      mesh.quad(
        root,
        [sub(mid, wing), sub(tip, wing), add(mid, wing), add(tip, wing)],
        [u + 0.201, v + 0.001, u + 0.499, v + 0.499],
        1,
        color,
        h,
        0,
      );
      return;
    }
    mesh.quad(
      root,
      [sub(at, wing), sub(tip, wing), add(at, wing), add(tip, wing)],
      [u + 0.001, v + 0.001, u + 0.499, v + 0.499],
      1,
      tint * light,
      h,
      0,
    );
  }
  if (bamboo) {
    // 一根直秆居中，其余向四周弯曲。最外侧到冠部才展开，根部保留原碰撞半径。
    for (let i = 0; i < 7; i++) {
      const a = spin + i * 2.39996 + 0.27 * random();
      const reach = i ? h * (0.076 + 0.087 * random()) : h * 0.022;
      const size = h * (i ? 0.629 + 0.291 * random() : 0.94);
      const radius = h * (0.00284 + 0.00132 * random());
      const center = (t: number) =>
        polar(a, 0.014 * h * (i ? 1 : 0) + reach * t * (0.265 + 0.735 * t), t * size);
      let prev = center(-0.074);
      const curve: V3[] = [prev];
      const steps = close ? 5 : 3;
      for (let j = 1; j <= steps; j++) {
        const next = center(j / steps);
        limb(
          prev,
          next,
          radius * (1 - 0.7 * ((j - 1) / steps) ** 2),
          radius * (1 - 0.7 * (j / steps) ** 2),
          close ? 5 : 3,
        );
        curve.push(next);
        prev = next;
      }
      const start = 0.22 + 0.28 * random();
      for (let j = 0; j <= 8; j++) {
        const t = start + (1 - start) * (j / 8);
        const k = Math.min(steps - 1, Math.floor(t * steps));
        const vertex = lerp(
          curve[k],
          curve[k + 1],
          k === 0 ? (t + 0.074) / (1 / steps + 0.074) : t * steps - k,
        );
        const phase = a + j * 2.4 + random() * 0.49;
        const length = size * (0.112 + 0.123 * random()) * (1.21 - 0.34 * t);
        const lift = length * (0.028 + random() * 0.37 + 0.07 * t);
        const twist = random() * 1.553 - 0.73;
        const light = 0.724 + 0.272 * t + 0.157 * random();
        spray(vertex, phase, length, lift, twist, j, light);
        if (close || j % 2 === 0)
          spray(
            vertex,
            phase + 0.73,
            length * 0.916,
            lift * 0.34 - 0.09 * length,
            twist - 1.34,
            j + 1,
            light * 0.953,
          );
      }
      // 弧梢向外探出，叶片遮住细秆末端。
      spray(prev, a, h * 0.096, 0.041 * h, 0.58, i, 1.15);
      spray(prev, a - 0.9, h * 0.077, 0.023 * h, -0.64, i + 1, 1.05);
    }
    return;
  }
  const lean = (0.038 + 0.069 * random()) * h;
  const bend = (t: number) => polar(spin + 1.53 * Math.sin(6 * t), t * lean, t * h);
  const sections = [-0.06, 0.035, 0.234, 0.491, 0.7, 0.876];
  const radius = [0.026, 0.015, 0.012, 0.009, 0.006, 0.002];
  for (let i = 1; i < sections.length; i++)
    limb(bend(sections[i - 1]), bend(sections[i]), h * radius[i - 1], h * radius[i], close ? 9 : 6);
  for (let i = 0; i < 13; i++) {
    const t = 0.285 + i * 0.047 + 0.018 * random();
    let k = 1;
    while (sections[k] < t) k++;
    const start = lerp(
      bend(sections[k - 1]),
      bend(sections[k]),
      (t - sections[k - 1]) / (sections[k] - sections[k - 1]),
    );
    const a = spin + 2.39996 * i + 0.59 * random();
    const reach = h * (0.093 + 0.085 * random()) * (1.32 - 0.52 * t);
    const elbow = add(start, polar(a + 0.12, reach * 0.58, h * (0.032 + 0.068 * random())));
    const end = add(elbow, polar(a - 0.082, reach * 0.42, h * (0.042 + 0.04 * random())));
    limb(start, elbow, 0.0066 * h, 0.0037 * h, close ? 5 : 3, true);
    limb(elbow, end, 0.0037 * h, 0.0012 * h, 3, true);
    for (let j = 0; j < 7; j++) {
      const angle = a + 2.39996 * j + 0.35 * random();
      const length = h * (0.117 + random() * 0.081) * (1.17 - 0.32 * t);
      const rise = (random() * 0.837 - 0.232) * length;
      const origin = j < 3 ? lerp(elbow, end, j * 0.39) : end;
      const light = 0.667 + 0.309 * t + random() * 0.282;
      const roll = random() * 1.48 - 0.74;
      spray(origin, angle, length, rise, roll, j, light);
      if (close || j % 2 === 0)
        spray(
          origin,
          angle - 0.56,
          length * 0.965,
          rise * 0.57 + 0.213 * length,
          roll + 1.68,
          j + 1,
          light,
        );
    }
  }
}
