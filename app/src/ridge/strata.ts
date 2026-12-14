import { seeded } from '../cape/space';
import { clamp, type Valley } from './world';

// 喀斯特溶蚀、节理和高山碎脊只改变远景。单个浮点属性可以无损存三个 8 位量，
// 同一个地表三角形上的草木共用重心插值。步行、取景与动物判定范围内回到原网格。
function encode(x: number, y: number, z: number) {
  const component = (v: number) => clamp(Math.round(v * 8), -127, 127) + 128;
  return component(x) * 65536 + component(y) * 256 + component(z);
}

function noiseField() {
  const random = seeded(84742);
  const values = Float32Array.from({ length: 256 * 256 }, () => random() - 0.5);
  return (x: number, z: number) => {
    const i = Math.floor(x),
      j = Math.floor(z);
    const a = x - i,
      b = z - j;
    const w = i & 255,
      e = (i + 1) & 255,
      t = (j & 255) * 256,
      s = ((j + 1) & 255) * 256;
    return (
      (values[t + w] * (1 - a) + values[t + e] * a) * (1 - b) +
      (values[s + w] * (1 - a) + values[s + e] * a) * b
    );
  };
}

// 月牙泉的两端在行走网格内向南延伸，远望时出现两道非自然的深沟。
// 逐行跨过沟槽拟合两侧沙梁，将高差与对应坡向写入同一个位移属性。
function dunes(v: Valley) {
  const h = v.heights,
    side = v.side;
  const profile = h.slice();
  const ramp = (x: number) => {
    const t = clamp(x, 0, 1);
    return t * t * (3 - 2 * t);
  };
  for (let j = v.half + 28; j < side; j++) {
    const z = (j - v.half) * v.step;
    const crest = 151 * Math.sqrt((z + 61) / 115);
    const a = Math.floor((crest - 83) / v.step);
    const b = Math.ceil((crest + 85) / v.step);
    for (const sign of [-1, 1]) {
      const start = j * side + v.half;
      const l = h[start + sign * a],
        r = h[start + sign * b];
      const sag = 9.38 + 6.73 * Math.sin(z * 0.028 + sign);
      for (let i = a + 1; i < b; i++) {
        const k = start + sign * i,
          t = (i - a) / (b - a);
        const target = l * (1 - t) + r * t - sag * Math.sin(t * Math.PI);
        const w =
          ramp((z - 73) / 70) *
          ramp((576 - z) / 112) *
          ramp((i * v.step - 143) / 38) *
          ramp(t * 5.6) *
          ramp((1 - t) * 5.6);
        profile[k] += (target - h[k]) * w;
      }
    }
  }
  // 跨过沟槽后保留缓坡的连续坡向，避免强烈的侧光把细小法线差放大成黑线。
  const softened = profile.slice();
  for (let j = v.half + 31; j < side - 4; j++) {
    for (let i = 4; i < side - 4; i++) {
      const k = j * side + i;
      const d = Math.abs(i - v.half) * v.step;
      if (d < 135 || d > 466) continue;
      let x = 0;
      for (let t = -4; t <= 4; t++) x += profile[k + t] * (5 - Math.abs(t));
      softened[k] = x / 25;
    }
  }
  for (let j = v.half + 35; j < side - 7; j++)
    for (let i = 4; i < side - 4; i++) {
      const k = j * side + i;
      if (profile[k] === h[k]) continue;
      let x = 0;
      for (let t = -3; t <= 3; t++) x += softened[k + t * side] * (4 - Math.abs(t));
      profile[k] = x / 16;
    }
  // 沙脊的方向随主坡缓慢偏转。下风坡较陡，小沙舌在接近绿洲时收平。
  for (let j = 1; j < side - 1; j++) {
    const z = (j - v.half) * v.step;
    for (let i = 1; i < side - 1; i++) {
      const k = j * side + i,
        y = profile[k];
      if (y <= 7) continue;
      const x = (i - v.half) * v.step;
      const w = ramp((y - 7) / 62) * ramp((570 - Math.max(Math.abs(x), Math.abs(z))) / 86);
      const phase = x * 0.0393 + z * 0.0292 + 1.24 * Math.sin(0.0194 * z - 0.011 * x) + 0.0157 * y;
      const crest = 1 - Math.sqrt((1 - Math.cos(phase + 0.398 * Math.sin(phase))) * 0.5 + 0.0021);
      profile[k] +=
        w *
        ((crest - 0.36) * (7.65 + 3.54 * Math.sin(z * 0.039 + x * 0.012)) +
          3.12 * Math.sin(z * 0.041 - x * 0.0127 + Math.sin(0.0224 * x)));
    }
  }
  function vertex(i: number) {
    const rise = profile[i] - h[i];
    if (rise === 0) return 0;
    const dx = (profile[i - 1] - profile[i + 1]) / (2 * v.step);
    const dz = (profile[i - side] - profile[i + side]) / (2 * v.step);
    return encode(dx * 9, rise / 10, dz * 9);
  }
  return { vertex, anchor: () => 0, profile };
}

export function strata(v: Valley) {
  const area = v.data.area;
  if (!v.data.vista) return;
  if (area === 'dunhuang') return dunes(v);
  const pillar = area === 'wuling',
    karst = area === 'guilin';
  const s = v.side,
    h = v.heights;
  const delta = new Float32Array(s * s * 3);
  const noise = noiseField();
  for (let j = 1; j < s - 1; j++)
    for (let i = 1; i < s - 1; i++) {
      const k = j * s + i,
        y = h[k];
      if (y < 12) continue;
      const x = (i - v.half) * v.step,
        z = (j - v.half) * v.step;
      const a = (h[k - 1] - h[k + 1]) / (2 * v.step);
      const b = (h[k - s] - h[k + s]) / (2 * v.step);
      const up = 1 / Math.sqrt(a * a + b * b + 1);
      const steep = clamp((0.96 - up) * 1.42, 0, 1);
      let strength = clamp((y - 12) / (pillar || karst ? 44 : 126), 0, 1);
      strength *= clamp(Math.min(i, j, s - 1 - i, s - 1 - j) / 5, 0, 1);
      if (area === 'kanas') strength *= 0.51;
      if (!pillar && !karst) strength *= steep;
      if (strength < 0.003) continue;
      const u = x + 0.036 * y,
        w = z - 0.069 * y;
      const arch = noise(u / 14, w / 14);
      const split = noise(w / 5.4, (x + 0.093 * y) / 5.4);
      const shelf = noise((x + z * 0.71) / 61, y / 5.7);
      const ridge = noise(x / 38, z / 38);
      let push = 0,
        lift = 0;
      if (pillar) {
        const seam = clamp(arch * 13 + split * 3, -1, 1);
        push = clamp(arch * 9.4 + seam * 1.31 + split * 4.7 + shelf * 1.99 + 1.56, -1.57, 7.71);
        lift = arch * 15 + split * 5.7 + ridge * 12 + shelf * 3;
      } else if (karst) {
        push = arch * 9.7 + split * 4.3 + shelf * 2.1 + 1.1;
        lift = arch * 18 + split * 9 + ridge * 25 + shelf * 3.24;
      } else {
        push = 2.84 * arch + split * 1.21;
        lift = arch * 14 + split * 7.7 + ridge * 13 + shelf * 3.61;
      }
      const out = push * strength * up * steep;
      delta[3 * k] = a * out;
      delta[3 * k + 1] = clamp(lift * strength, -13, 13);
      delta[3 * k + 2] = b * out;
    }
  function vertex(i: number) {
    return encode(delta[3 * i], delta[3 * i + 1], delta[3 * i + 2]);
  }
  function anchor(x: number, z: number) {
    const u = clamp(x / v.step + v.half, 0, s - 1.000001),
      w = clamp(z / v.step + v.half, 0, s - 1.000001);
    const i = Math.floor(u),
      j = Math.floor(w),
      a = u - i,
      b = w - j;
    const k = (j * s + i) * 3;
    const component = (o: number) => {
      const p = k + o,
        q = p + 3,
        r = p + 3 * s;
      return a + b <= 1
        ? delta[p] * (1 - a - b) + delta[q] * a + delta[r] * b
        : delta[q] * (1 - b) + delta[r] * (1 - a) + delta[r + 3] * (a + b - 1);
    };
    return encode(component(0), component(1), component(2));
  }
  return { vertex, anchor, profile: undefined };
}

// 即使倒影、实体和主镜头分开绘制，几何也只依赖同一个观察点。
export const ridgeShift = `
#ifdef VISTA
uniform vec3 observer;
vec3 sculpture(vec3 q,float bits){
  if(bits<1.)return vec3(0.);
  vec3 values=mod(floor(bits/vec3(65536.,256.,1.)),256.);
#ifdef OASIS
  return vec3(0.,(values.y-128.)*1.25,0.)*smoothstep(140.,342.,distance(q,observer));
#else
  return (values-128.)*.125*smoothstep(126.,235.,distance(q,observer));
#endif
}
#endif
`;
