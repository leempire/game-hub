import type { Habitat, Wolf } from './sim';
import { angle, clamp } from '../ridge/world';
import type { WildFrame } from './art';

// 只为画面预测同伴运动。奖励、成长和是否同行都不依赖帧率或镜头。
export function follower(w: Habitat) {
  let x = 0,
    y = 0,
    z = 0,
    heading = 0,
    at = -1,
    path = 0,
    previous = -1;
  const water = w.data.water;
  return (frame: WildFrame) => {
    const p = frame.wolf,
      q = p.pup;
    if (!q?.mode) {
      at = -1;
      return null;
    }
    const size = 0.452 + q.stage * 0.082;
    const side = p.air ? 1.8 : p.pod ? 4.17 : p.water ? 0.83 : 1.14;
    const span = p.air ? side * 0.91 : side * 0.52;
    const sin = Math.sin(frame.heading),
      cos = Math.cos(frame.heading);
    const lift = p.y - w.ground(p.x, p.z);
    const height = (a: number, b: number) => {
      if (water)
        return Math.max(
          w.height(a, b) + water.floor,
          Math.min(water.surface, p.y - 0.08 - 0.17 * Math.sin(frame.clock * 2.2) ** 2),
        );
      if (p.air) return Math.max(w.ground(a, b) + 0.64, p.y + 0.22 + 0.24 * Math.cos(frame.clock * 2.46));
      return w.ground(a, b) + (p.cat && p.leap ? Math.max(0, lift) * 0.96 : 0);
    };
    const clear = (a: number, b: number, h: number) => {
      if (Math.max(Math.abs(a), Math.abs(b)) > w.data.limit || w.blocked(a, h + 0.13, b, 0.242 * size))
        return false;
      if (water) return h <= water.surface + 0.01;
      return !!p.air || Math.abs(h - p.y) < 1.36;
    };
    let tx = p.x,
      tz = p.z,
      ty = p.y;
    for (const k of [-1, -0.66, 1, 0.63, 0]) {
      const a = p.x - cos * k * side - sin * span,
        b = p.z - sin * k * side + cos * span;
      const h = height(a, b);
      if (clear(a, b, h)) {
        tx = a;
        tz = b;
        ty = h;
        break;
      }
    }
    const elapsed = frame.clock - at;
    const d = Math.hypot(tx - x, ty - y, tz - z);
    if (at < 0 || elapsed > 0.64 || elapsed < 0 || d > side * 5 + 3 || p.tick < previous) {
      x = tx;
      y = ty;
      z = tz;
      heading = frame.heading;
    }
    const dt = clamp(elapsed, 0, 0.12);
    previous = p.tick;
    at = frame.clock;
    const blend = 1 - Math.exp(-dt * (p.air ? 17 : p.water ? 10 : 14));
    const a = x + (tx - x) * blend,
      b = z + (tz - z) * blend;
    const h = water || p.air ? y + (ty - y) * blend : height(a, b);
    const stride = Math.hypot(a - x, b - z);
    if (dt > 0 && stride > 0.001) {
      const yaw = Math.atan2(a - x, z - b);
      heading = angle(heading + clamp(angle(yaw - heading), -dt * 6, dt * 6));
    } else heading = angle(heading + angle(frame.heading - heading) * dt * 2.4);
    if (clear(a, b, h)) {
      x = a;
      y = h;
      z = b;
      path += stride;
    } else {
      x = tx;
      y = ty;
      z = tz;
    }
    const runner: Wolf = {
      ...p,
      x,
      y,
      z,
      speed: dt ? Math.min(1.6 * p.speed + 2.8, stride / dt) : p.speed,
      yaw: heading,
      meters: path / size,
      leap: p.leap,
    };
    return { p: runner, size, clock: frame.clock * 1.156 + 0.52 };
  };
}
