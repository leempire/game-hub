import type { V3 } from '../cape/space';
import { clamp, wrap, type Sample } from './flight';

export type Shadow = { at: V3; heading: number; pitch: number; bank: number; alpha: number; tail: V3[] };

// 轨迹按飞行时钟插值。超长路线压缩过采样间距，用帧号二分查找。
export function locate(points: Sample[], time: number) {
  let lo = 0,
    hi = points.length - 1;
  if (hi < 1 || time < points[0][0] || time > points[hi][0]) return;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid][0] <= time) lo = mid;
    else hi = mid;
  }
  const a = points[lo],
    b = points[hi];
  const f = (time - a[0]) / Math.max(1, b[0] - a[0]);
  if (a[7] !== b[7] && f > 0 && f < 1) return;
  const mix = (k: number) => a[k] + (b[k] - a[k]) * f;
  const at: V3 = [mix(1) / 10, mix(2) / 10, mix(3) / 10];
  return {
    at,
    heading: wrap(a[4] / 1000 + wrap((b[4] - a[4]) / 1000) * f),
    pitch: mix(5) / 1000,
    bank: mix(6) / 1000,
    segment: f === 1 ? b[7] : a[7],
  };
}

export function shadow(
  points: Sample[] | null | undefined,
  tick: number,
  player: V3,
  hz: number,
): Shadow | undefined {
  if (!points) return;
  const pose = locate(points, tick);
  if (!pose) return;
  const { at } = pose;
  const distance = Math.hypot(at[0] - player[0], at[1] - player[1], at[2] - player[2]);
  const alpha = 0.68 * clamp((distance - 3.6) / 8, 0, 1) * clamp((365 - distance) / 110, 0, 1);
  if (alpha < 0.02) return;
  const tail: V3[] = [];
  for (let i = 1; i <= 8; i++) {
    const last = locate(points, tick - i * hz * 0.073);
    if (!last || last.segment !== pose.segment) break;
    tail.push(last.at);
  }
  tail.reverse();
  tail.push(at);
  return { ...pose, tail, alpha };
}

export function duration(ticks: number, hz: number) {
  const hundredths = Math.round((ticks * 100) / hz);
  const minutes = Math.floor(hundredths / 6000);
  const seconds = ((hundredths % 6000) / 100).toFixed(2);
  return minutes + ':' + seconds.padStart(5, '0');
}

export function difference(ticks: number, hz: number) {
  return ticks ? (ticks < 0 ? '快 ' : '慢 ') + (Math.abs(ticks) / hz).toFixed(2) + ' 秒' : '持平';
}
