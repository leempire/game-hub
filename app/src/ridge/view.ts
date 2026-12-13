import { add, multiply, norm, orthographic, perspective, scale, view, type V3 } from '../cape/space';
import { clamp, type Lens, type Shot, type Trip, type Valley } from './world';

export type Quality = 'high' | 'low';
export interface Frame {
  trip: Pick<Trip, 'x' | 'y' | 'z' | 'vy' | 'yaw' | 'meters' | 'tick'>;
  // 潜水时眼睛与跟随机位都受湖床和水线约束。普通涉水仍维持水面视角。
  submerged?: boolean;
  mount?: { anchor: number; lift: number; distance: number; shoulder: number; eyes: number };
  lens: Lens;
  photo: boolean;
  shot?: Shot;
  speed: number;
  heading: number;
  clock: number;
  title?: boolean;
  light?: { sun: V3; tint: V3 };
}

export function camera(v: Valley, frame: Frame, aspect: number) {
  const { trip: p, photo, shot, mount } = frame;
  const { yaw, pitch, zoom } = shot ?? frame.lens;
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
  else if (photo) eye = [p.x, p.y + (mount?.eyes ?? v.rules.eyes), p.z];
  else {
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
