import { add, multiply, norm, orthographic, perspective, scale, view, type V3 } from '../cape/space';
import { clamp, type Hiker, type Lens, type Shot, type Trip, type Valley } from './world';

export type Quality = 'high' | 'low';
export interface Frame {
  trip: Pick<Trip, 'x' | 'y' | 'z' | 'vy' | 'yaw' | 'meters' | 'tick'>;
  // 潜水时眼睛与跟随机位都受湖床和水线约束。普通涉水仍维持水面视角。
  submerged?: boolean;
  mount?: { anchor: number; lift: number; distance: number; shoulder: number; eyes: number };
  lens: Lens;
  crew?: Hiker[];
  self?: number;
  group?: boolean;
  fixedCamera?: { eye: V3; pitch: number; yaw: number };
  gesture?: Hiker['pose'];
  photo: boolean;
  shot?: Shot;
  speed: number;
  heading: number;
  clock: number;
  title?: boolean;
  light?: { sun: V3; tint: V3 };
}

// 与房间快门共用同样的回扫顺序，预览时在山体或树干前收短脚架。
export function tripod(v: Valley, p: Pick<Trip, 'x' | 'y' | 'z'>, lens: Lens, crew: Hiker[] = []) {
  const { yaw, pitch, aspect } = lens;
  const a = Math.sin(yaw),
    b = Math.cos(yaw);
  let left = 0,
    right = 0,
    back = 0;
  for (const q of crew) {
    const dx = q.x - p.x,
      dz = q.z - p.z;
    if (Math.abs(q.y - p.y) > 2 || Math.hypot(dx, dz) > 5.8 || Math.abs(dx * a - dz * b) > 2.8) continue;
    const side = dx * b + dz * a;
    left = Math.min(left, side);
    right = Math.max(right, side);
    back = Math.max(back, dz * b - dx * a);
  }
  const center = (left + right) / 2,
    span = (right - left) / 2 + 0.67;
  const length = Math.min(19, Math.max(4.48, 4.6 / aspect + 2.81, (span * 2.37) / aspect + back));
  const anchor = p.y + 1.06;
  let slope = Math.tan(0.085 - pitch),
    setup: { eye: V3; pitch: number } | undefined;
  for (let i = 1; i <= 40; i++) {
    const u = (length * Math.cos(pitch) * i) / 40;
    const x = p.x + center * b - u * a,
      z = p.z + center * a + u * b;
    const floor = Math.max(v.ground(x, z) + 0.29, 0.25);
    slope = Math.max(slope, (floor - anchor) / u);
    if (slope > 1.62) break;
    const y = anchor + u * slope;
    if (v.blocked(x, y, z, 0.24)) break;
    if (Math.hypot(u, y - anchor) >= 3.64) setup = { eye: [x, y, z], pitch: 0.085 - Math.atan(slope) };
  }
  return setup;
}

export function camera(v: Valley, frame: Frame, aspect: number) {
  const { trip: p, photo, shot, mount } = frame;
  const groupEye =
    !shot && photo && frame.group
      ? (frame.fixedCamera ?? tripod(v, p, frame.lens, frame.crew))
      : undefined;
  const { zoom } = shot ?? frame.lens;
  const yaw = shot?.yaw ?? frame.fixedCamera?.yaw ?? frame.lens.yaw;
  const pitch = groupEye?.pitch ?? (shot ?? frame.lens).pitch;
  const s = Math.sin(yaw),
    c = Math.cos(yaw),
    a = Math.cos(pitch),
    b = Math.sin(pitch);
  const dir: V3 = [s * a, b, -c * a];
  const fov =
    photo || shot
      ? 2 * Math.atan(Math.tan(v.rules.fov * 0.5) / zoom)
      : clamp(1.004 + (1.23 - aspect) * 0.31, 0.962, 1.26);
  const swimming = p.y <= -v.rules.depth + 0.001;
  let eye: V3,
    hide = !!(shot || photo);
  if (shot) eye = [shot.x, shot.y, shot.z];
  else if (photo) {
    eye = groupEye?.eye ?? [p.x, p.y + (mount?.eyes ?? v.rules.eyes), p.z];
    hide = !groupEye;
  } else {
    const anchor: V3 = [p.x, swimming && !frame.submerged ? 0.34 : p.y + (mount?.anchor ?? 1.245), p.z];
    const length = mount?.distance ?? (frame.title ? 6.82 : 5.05);
    const shoulder = mount?.shoulder ?? (frame.title ? -1.84 : 0.62);
    const offset: V3 = [
      -dir[0] * length + shoulder * c,
      (mount?.lift ?? 0.93) - dir[1] * length,
      -dir[2] * length + shoulder * s,
    ];
    eye = anchor;
    for (let i = 1; i <= 28; i++) {
      const target = add(anchor, scale(offset, i / 28));
      const [x, y, z] = target;
      if (frame.submerged) {
        const bed = v.height(x, z) + 0.23;
        if (bed > -0.16) break;
        target[1] = clamp(y, bed, -0.16);
        if (v.blocked(x, target[1], z, 0.2)) break;
      } else {
        if (v.blocked(x, y, z, 0.24)) break;
        target[1] = Math.max(0.26, v.ground(x, z) + 0.24, y);
      }
      eye = target;
    }
    if (Math.hypot(eye[0] - p.x, eye[2] - p.z) < 0.67) {
      hide = true;
      eye = [p.x, p.y + (mount?.eyes ?? v.rules.eyes), p.z];
    }
  }
  if (frame.submerged) eye[1] = Math.min(-0.16, eye[1]);
  const half = Math.tan(fov * 0.5),
    cone = Math.atan(half * Math.hypot(aspect, 1));
  const projection = perspective(fov, aspect, 0.065, 3400);
  function lens(eye: V3, dir: V3) {
    const basis = view(eye, add(eye, dir));
    return {
      ...basis,
      dir,
      vp: multiply(projection, basis.matrix),
      across: scale(basis.right, aspect * half),
      up: scale(basis.vertical, half),
      cone,
    };
  }
  const main = lens(eye, dir);
  const mirror = lens([eye[0], -eye[1], eye[2]], [dir[0], -dir[1], dir[2]]);
  return { main, mirror, hide };
}

export function lightCamera(eye: V3, dir: V3, sun: V3, quality: Quality, extent = 1) {
  const size = extent * (quality === 'high' ? 43 : 31);
  const p = add(eye, scale(dir, size * 0.34));
  const origin: V3 = [Math.round(p[0]), Math.round(p[1]), Math.round(p[2])];
  const camera = view(add(origin, scale(sun, 112)), origin);
  return { origin, vp: multiply(orthographic(size, 1, 223), camera.matrix), radius: size * 1.8 };
}
export const sunlight = norm([0.54, 0.5, -0.72]);
