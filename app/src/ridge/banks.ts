import type { Valley } from './world';

// 松湖的栈桥与瀑布下游沿用可行走的地表。两层地被用相同的边界避开木板和浅溪。
export function clearGround(v: Valley, x: number, z: number) {
  if (v.data.area !== 'songhu') return false;
  const [west, east, north, south] = v.data.pier;
  if (x >= west - 0.41 && x <= east + 0.41 && z >= north - 0.41 && z <= south + 0.41) return true;
  return x >= -228 && x <= -171 && Math.abs(z - creek(x, 0)) < creek(x, 1) - creek(x, 0) + 0.13;
}

export function creek(x: number, side: number) {
  const u = x + 228;
  return (
    -39 +
    side * (2.65 + 2.69 * Math.exp(-((u - 3) ** 2) / 28) + 0.27 * Math.cos(u * 1.7)) +
    0.57 * Math.sin(u * 0.44)
  );
}
