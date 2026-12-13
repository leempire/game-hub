import { norm, type V3 } from '../cape/space';

// 白天沿用三座栖息地各自的日照。换相前平滑过渡，太阳和月亮共用阴影相机。
const sunset = norm([0.21, 0.185, -0.97]);
const moon = norm([-0.295, 0.406, -0.91]);
const sunrise = norm([-0.42, 0.225, -0.874]);
const colors: V3[] = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

function interpolate(a: V3, b: V3, f: number): V3 {
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

export function daylight(t: number, noon: V3 = [0.45, 0.58, -0.68]) {
  const pos = [noon, sunset, moon, sunrise];
  const i = Math.floor(t);
  const k = (i + 1) % pos.length;
  const x = Math.max(0, (t - i - 0.54) / 0.46);
  const transition = x * x * (3 - 2 * x);
  // 停留在每个时段时，主光也会缓慢移动。换相处位移和速度连续。
  const sun = interpolate(pos[i], pos[k], transition);
  sun[0] += 0.122 * Math.sin(2 * Math.PI * t);
  sun[1] += (i === 2 ? 0.1 : 0.047) * Math.sin(Math.PI * (t - i)) ** 2;
  return { sun: norm(sun), tint: interpolate(colors[i], colors[k], transition) };
}
