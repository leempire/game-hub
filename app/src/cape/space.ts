// 列主序。世界的 y 轴竖直向上，船头在局部 -z 方向。
export type V3 = [number, number, number];
export type Mat = Float32Array;

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: V3, n: number): V3 => [n * a[0], n * a[1], n * a[2]];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const norm = (a: V3) => scale(a, 1 / (Math.sqrt(dot(a, a)) || 1));
export const lerp = (a: V3, b: V3, t: number): V3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

export function seeded(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function multiply(a: Mat, b: Mat): Mat {
  const out = new Float32Array(16);
  for (let i = 0; i < 16; i += 4)
    for (let j = 0; j < 4; j++) {
      out[i + j] = a[j] * b[i] + a[j + 4] * b[i + 1] + a[j + 8] * b[i + 2] + a[j + 12] * b[i + 3];
    }
  return out;
}

export function point(m: Mat, [x, y, z]: V3): V3 {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

export function project(m: Mat, position: V3) {
  const p = point(m, position);
  const w = m[3] * position[0] + m[7] * position[1] + m[11] * position[2] + m[15];
  return { x: p[0] / w, y: p[1] / w, w };
}

// 沿局部横轴纵摇、沿纵轴横摇，再绕世界竖轴旋转。
export function pose([x, y, z]: V3, heading = 0, pitch = 0, roll = 0): Mat {
  const s = Math.sin(heading),
    c = Math.cos(heading);
  const a = Math.cos(pitch),
    b = Math.sin(pitch),
    d = Math.cos(roll),
    e = Math.sin(roll);
  return new Float32Array([
    c * d - s * b * e,
    a * e,
    s * d + c * b * e,
    0,
    -c * e - s * b * d,
    a * d,
    -s * e + c * b * d,
    0,
    -s * a,
    -b,
    c * a,
    0,
    x,
    y,
    z,
    1,
  ]);
}

export const identity = pose([0, 0, 0]);

export function perspective(fov: number, aspect: number, near = 0.08, far = 1700) {
  const f = 1 / Math.tan(fov / 2),
    inv = 1 / (near - far);
  return new Float32Array([
    f / aspect,
    0,
    0,
    0,
    0,
    f,
    0,
    0,
    0,
    0,
    (far + near) * inv,
    -1,
    0,
    0,
    2 * far * near * inv,
    0,
  ]);
}

export function orthographic(radius: number, near: number, far: number) {
  const d = 1 / (near - far);
  return new Float32Array([1 / radius, 0, 0, 0, 0, 1 / radius, 0, 0, 0, 0, 2 * d, 0, 0, 0, (far + near) * d, 1]);
}

export function view(eye: V3, focus: V3, up: V3 = [0, 1, 0]) {
  const back = norm(sub(eye, focus)),
    right = norm(cross(up, back)),
    vertical = cross(back, right);
  const matrix = new Float32Array([
    right[0],
    vertical[0],
    back[0],
    0,
    right[1],
    vertical[1],
    back[1],
    0,
    right[2],
    vertical[2],
    back[2],
    0,
    -dot(eye, right),
    -dot(eye, vertical),
    -dot(eye, back),
    1,
  ]);
  return { eye, focus, back, right, vertical, matrix };
}
