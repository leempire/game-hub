import type { Mat } from '../cape/space';

// 圆形包围体用于可动角色和树石。地形长宽与高度差异大，用三个半径测试包围盒。
export type Visible = (
  x: number,
  y: number,
  z: number,
  r: number,
  dx?: number,
  dy?: number,
  dz?: number,
) => boolean;

export function frustum(vp: Mat): Visible {
  // WebGL 列主序。六个裁面由 -w <= x,y,z <= w 得出，一次构造供整帧同一视角共用。
  const planes = new Float64Array(6 * 7);
  let i = 0;
  for (let row = 0; row < 3; row++) {
    for (let sign = -1; sign <= 1; sign += 2) {
      const nx = vp[3] + sign * vp[row],
        ny = vp[7] + sign * vp[4 + row],
        nz = vp[11] + sign * vp[8 + row];
      const inverse = 1 / Math.hypot(nx, ny, nz);
      planes[i++] = nx * inverse;
      planes[i++] = ny * inverse;
      planes[i++] = nz * inverse;
      planes[i++] = (vp[15] + sign * vp[12 + row]) * inverse;
      planes[i++] = Math.abs(nx) * inverse;
      planes[i++] = Math.abs(ny) * inverse;
      planes[i++] = Math.abs(nz) * inverse;
    }
  }
  return (x, y, z, r, dx, dy = 0, dz = 0) => {
    for (let j = 0; j < planes.length; j += 7) {
      const distance = x * planes[j] + y * planes[j + 1] + z * planes[j + 2] + planes[j + 3];
      if (distance >= 0) continue;
      const extent = dx === undefined ? r : dx * planes[j + 4] + dy * planes[j + 5] + dz * planes[j + 6];
      if (distance < -extent - 0.05) return false;
    }
    return true;
  };
}
