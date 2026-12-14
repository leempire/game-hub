import { add, cross, dot, multiply, norm, perspective, scale, sub, view, type V3 } from '../cape/space';
import { position, clamp, type Airspace, type Sky } from './flight';
import type { Frame } from './director';

export const lighting = {
  day: {
    sun: norm([-0.63, 0.75, -0.36]),
    mist: [0.763, 0.873, 0.946],
    key: [1, 0.966, 0.833],
    sky: [0.123, 0.37, 0.713],
  },
  sunset: {
    sun: norm([0.94, 0.18, 0.427]),
    mist: [1, 0.72, 0.497],
    key: [1, 0.662, 0.318],
    sky: [0.272, 0.311, 0.576],
  },
  night: {
    sun: norm([-0.78, 0.364, 0.43]),
    mist: [0.13, 0.174, 0.308],
    key: [0.225, 0.283, 0.376],
    sky: [0.016, 0.038, 0.132],
  },
} satisfies Record<Sky, { sun: V3; mist: V3; key: V3; sky: V3 }>;

function aim(heading: number, pitch: number): V3 {
  return [Math.sin(heading) * Math.cos(pitch), Math.sin(pitch), -Math.cos(heading) * Math.cos(pitch)];
}

export function camera(space: Airspace, scene: Frame, aspect: number) {
  const p = scene.run.plane,
    pos = position(p);
  const narrow = clamp((1.47 - aspect) / 0.83, 0, 1),
    wide = scene.lens === 'wide';
  let eye: V3, focus: V3;
  let fov =
    0.963 +
    narrow * 0.25 +
    (wide ? 0.136 : 0) +
    (scene.opts.steady ? 0 : clamp((p.speed - 34) / 250, 0, 0.078));
  if (scene.photo) fov = clamp((0.872 + narrow * 0.26) / scene.photo.zoom, 0.378, 1.45);
  const roll = scene.opts.steady || scene.preview ? 0 : p.bank * 0.07;
  if (scene.preview) {
    const t = scene.time * 0.098;
    // 候机画面放慢视差，给左侧航线卡留出阅读空白。
    const offset = clamp((aspect - 0.9) * 0.17, 0, 0.262);
    const orbit = scene.run.route === 'free';
    const height = orbit ? p.y + 7 : 126 + Math.cos(t * 0.82) * 12;
    const bearing = orbit ? p.heading : Math.PI * 0.502 - offset;
    const moving = orbit ? 0 : 37 * Math.sin(t);
    eye = orbit ? [p.x, height, p.z] : [-615 + moving, height, -27 + Math.sin(t * 0.79) * 83];
    focus = add(eye, scale(aim(bearing, orbit ? -0.11 : 0.035), 400));
    fov = 0.792 + narrow * 0.48;
  } else {
    const heading = p.heading + scene.spin;
    const tilt = clamp((scene.photo ? 0 : p.pitch * 0.73) + scene.tilt, -1.1, 1.09);
    const look = aim(heading, tilt);
    if (scene.lens === 'nose') {
      eye = add(pos, [0, 0.24, 0]);
      focus = add(eye, scale(aim(heading, tilt - 0.029), 150));
      if (!scene.photo) fov += 0.112;
    } else {
      const distance = (scene.photo ? 12.56 : wide ? 13.5 : 9.34) + narrow * 3.42;
      const diff = norm([-look[0], -look[1] + (wide ? 0.448 : 0.323), -look[2]]);
      let reach = distance;
      for (let d = 1; d <= distance + 1; d += 0.68) {
        const sample = add(pos, scale(diff, d));
        if (sample[1] < 0.78 || space.inside(sample[0], sample[1], sample[2], 0.68)) {
          reach = Math.min(reach, Math.max(0.69, d - 1));
          break;
        }
      }
      eye = add(pos, scale(diff, reach));
      const pitch = clamp(tilt - (scene.photo ? 0.208 : wide ? 0.242 : 0.068), -1.23, 1.12);
      focus = add(eye, scale(aim(heading, pitch), 120));
      if (reach < 3.8) fov += 0.24 * (1 - reach / 3.8);
    }
  }
  const forward = norm(sub(focus, eye)),
    right = norm(cross(forward, [0, 1, 0]));
  const basis = view(eye, focus, add([0, 1, 0], scale(right, roll)));
  // 大部分镜头前方留有足够净空。增加近裁面距离，提高移动设备 16 位深度的远景精度。
  const near = scene.preview
    ? 3.5
    : scene.lens === 'nose'
      ? 0.57
      : clamp(dot(sub(pos, eye), forward) - 3.21, 0.38, 3.8);
  const vp = multiply(perspective(fov, aspect, near, 6550), basis.matrix);
  return { ...basis, forward, vp, fov, aspect, near: dot(sub(pos, eye), forward) };
}
export type Camera = ReturnType<typeof camera>;
