import { identity, type V3 } from '../cape/space';
import { Sculpt, Material as M, skeleton } from '../ridge/sculpt';
import { clamp } from '../ridge/world';
import type { Beast, Habitat } from './sim';

export function hareModel(detail: boolean) {
  const m = new Sculpt(detail);
  const fur = 0xd2c4a7,
    cream = 0xfff6e3,
    grey = 0x928572;
  m.ellipsoid([0, 0.235, 0.046], [0.152, 0.177, 0.251], fur, M.Fur, 18);
  m.ellipsoid([0, 0.184, -0.079], [0.134, 0.123, 0.171], cream, M.Fur, 14);
  m.ellipsoid([0, 0.228, 0.286], [0.072, 0.067, 0.089], cream, M.Fur);
  m.bone = 1;
  m.ellipsoid([0, 0, 0], [0.112, 0.119, 0.147], fur, M.Fur, 14);
  m.ellipsoid([0, -0.042, -0.096], [0.084, 0.065, 0.089], cream, M.Fur);
  m.ellipsoid([0, -0.022, -0.181], [0.022, 0.015, 0.009], 0x603f39, M.Leather, 9);
  for (const u of [-1, 1]) {
    const id = u === 1 ? 2 : 3;
    m.bone = 1;
    m.ellipsoid([0.087 * u, 0.026, -0.073], [0.021, 0.023, 0.024], 0x1e1511, M.Lens, 10);
    m.ellipsoid([0.102 * u, 0.036, -0.089], [0.006, 0.006, 0.004], 0xfdf7ef, M.Glow, 7);
    m.bone = id;
    m.shape(
      [
        [-0.036, 0.024, 0.019],
        [0.067, 0.039, 0.026],
        [0.154, 0.048, 0.023],
        [0.218, 0.039, 0.017],
        [0.244, 0.009, 0.007],
      ],
      (i, j) => (i >= 3 ? 0x3d332b : j > 6 && j < 10 ? 0xbc9285 : fur),
      M.Fur,
      12,
    );
    m.bone = id + 2;
    m.ellipsoid([0, -0.082, 0], [0.032, 0.124, 0.034], cream, M.Fur, 9);
    m.ellipsoid([0, -0.177, -0.042], [0.033, 0.023, 0.073], cream, M.Fur, 9);
    m.bone = id + 4;
    m.ellipsoid([0, -0.039, 0.007], [0.073, 0.148, 0.108], grey, M.Fur, 10);
    m.ellipsoid([0, -0.147, -0.022], [0.052, 0.064, 0.098], fur, M.Fur, 9);
    m.ellipsoid([0, -0.201, -0.035], [0.039, 0.03, 0.103], cream, M.Fur, 9);
  }
  return m;
}

export function preyRig(v: Habitat, a: Beast, k: number, tick: number, i: number, clock: number, scale = 1) {
  const rig = skeleton(),
    put = rig.put;
  const down = a.down > tick;
  const fallen = down ? clamp((tick - a.down + v.data.species[k].delay) / 7, 0, 1) : 0;
  const { x, z, yaw } = a;
  const rush = a.flight > tick;
  const y = Math.max(-0.12, v.height(x, z));
  const size = (k === 2 ? 0.69 : k === 0 ? 1.07 : 0.95) * scale * (1 - fallen * 0.93);
  const n = k === 0 ? 0.172 : 0.396 * size;
  const ground = (d: number) => v.height(x + d * Math.sin(yaw), z - d * Math.cos(yaw));
  const slope = clamp(Math.atan2(ground(n) - ground(-n), n * 2), -0.61, 0.61);
  const phase = clock * (rush ? (k === 0 ? 22 : 15) : 4.83) + i * 1.48;
  const motion = clamp(a.speed / 0.91, 0, 1);
  const jump = (0.5 + 0.5 * Math.sin(phase)) * (rush ? 0.168 : 0.048) * motion;
  const root = put(
    0,
    identity,
    [x, y + jump * size, z],
    yaw,
    slope + (rush ? 0.081 : 0) * Math.cos(phase),
    fallen * 0.74,
    size,
  );
  const rest = rush ? 0 : Math.pow(0.5 + 0.5 * Math.sin(clock * 1.56 + i), 3);
  if (k === 0) {
    const head = put(1, root, [0, 0.327, -0.183], rest * 0.35, -rest * 0.49);
    for (const side of [-1, 1]) {
      const id = side === 1 ? 2 : 3;
      put(
        id,
        head,
        [side * 0.039, 0.084, 0.046],
        0,
        0.24 + (rush ? 0.97 : 0.095 * Math.sin(clock * 4.26 + i + side)),
        -side * 0.172,
      );
      put(id + 2, root, [side * 0.066, 0.208, -0.139], 0, Math.sin(phase + 0.31 * side) * motion * 0.77);
      put(id + 4, root, [side * 0.091, 0.229, 0.136], 0, -Math.sin(phase + 0.22 * side) * motion * 0.74);
    }
  } else {
    const neck = put(
      1,
      root,
      [0, 1.05, -0.428],
      Math.sin(clock * 0.82) * 0.106,
      0.12 - 1.9 * rest - (rush ? 0.38 : 0),
    );
    put(2, neck, [0, 0.411, -0.501], Math.sin(clock + i) * 0.19, 0.83 * rest - slope * 0.37);
    for (const side of [-1, 1])
      for (const rear of [0, 1]) {
        const id = (side === 1 ? 5 : 3) + rear * 4;
        const swing =
          Math.sin(phase + (rear ? Math.PI : 0) + (rush ? side * 0.47 : side > 0 ? Math.PI : 0)) * motion;
        const pivot: V3 = [side * 0.126, 0.943, rear ? 0.421 : -0.454];
        const upper = put(id, root, pivot, 0, swing * (rush ? 0.665 : 0.257) - slope * 0.56);
        put(id + 1, upper, [0, -0.467, rear ? 0.134 : -0.035], 0, -0.37 * Math.max(0, -swing) - slope * 0.44);
      }
  }
  return rig.bones;
}
