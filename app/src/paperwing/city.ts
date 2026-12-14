import type { Device, BufferSet } from '../cape/gl';
import { seeded, sub, dot, type V3 } from '../cape/space';
import { wingCity as c } from '../theme';
import type { Camera } from './camera';
import { M, Mesh } from './mesh';
import { bund, ground, shores, tower, tree } from './blocks';
import { arcade, creek, truss } from './waterfront';
import { garden, roundabout } from './garden';
import { landmark } from './landmarks';
import type { Chart } from './flight';

export type Piece = { center: V3; radius: number; model: BufferSet; distant?: BufferSet };
export type Progress = (pct: number) => Promise<void>;

export async function createCity(d: Device, catalog: Chart, high: boolean, progress: Progress) {
  const blocks = new Map<string, { main: Mesh; low: Mesh }>();
  const grid = 586;
  function district(x: number, z: number) {
    const key = Math.floor(x / grid) + ':' + Math.floor(z / grid);
    let tile = blocks.get(key);
    if (!tile) {
      tile = { main: new Mesh(), low: new Mesh() };
      blocks.set(key, tile);
    }
    return tile;
  }
  const rng = seeded(1949);
  const floor = new Mesh(),
    water = new Mesh();
  const pieces: Piece[] = [];
  const hero = new Mesh(),
    lite = new Mesh(),
    bank = new Mesh(),
    reflection = new Mesh();
  ground(floor, water, rng, high, (x, z) => district(x, z).main, catalog.bridge);
  if (catalog.bridge) {
    const bridge = catalog.bridge;
    creek(floor, water, bridge, (x, z) => district(x, z).main, high);
    const steel = district(bridge.sections[0][0], bridge.north);
    truss(steel.main, bridge, high);
    truss(steel.low, bridge, false);
    truss(reflection, bridge, false, true);
  }
  const land = floor.upload(d),
    river = water.upload(d);
  await progress(25);
  for (const site of catalog.buildings) {
    const [kind, x, z, w, depth, h, k] = site;
    if (landmark(hero, catalog, site, !high)) {
      if (high) landmark(lite, catalog, site, true);
      // 水中倒影随波纹变形，用同一组截面高度的简化模型保留剪影。
      if (kind === 'pearl') {
        for (const [y, r] of catalog.pearls) reflection.sphere([x, y, z], r, c.rose, M.ruby, 12, 6);
        reflection.column(x, 0, z, 15, 282, c.white, M.pearl, 6);
        reflection.column(x, 282, z, 6, h - 282, c.rose, M.pearl, 5, 1.4);
        for (const dir of [-1, 1])
          reflection.rod([x, 2, z + dir * 54], [x, 90, z], 6, c.pale, M.pearl, 4);
      } else if (kind === 'window') landmark(reflection, catalog, site);
      else
        reflection.column(
          x,
          1,
          z,
          w * 0.5,
          h,
          kind === 'spiral' ? c.paleGlass : c.glazing,
          M.glass,
          10,
          kind === 'spiral' ? w * 0.31 : w * 0.082,
        );
      continue;
    }
    // 江面只需要楼群的轮廓。单独合批，省去每个街区重复提交和树冠、屋顶等细节。
    if (kind === 'arcade') {
      const { main, low } = district(x, z);
      arcade(main, site, high);
      arcade(low, site, false);
      arcade(reflection, site, false);
      continue;
    }
    const historic = ['bund', 'clock', 'dome', 'spire'].includes(kind);
    reflection.box(
      x,
      0,
      z,
      w,
      historic ? Math.min(h, 46) : h,
      depth,
      historic ? c.stone[k] : c.glass[k],
      historic ? M.classic : M.glass,
    );
    const { main, low } = district(x, z);
    if (historic) {
      bund(main, site);
      if (kind === 'bund') low.box(x, 1, z, w, h, depth, c.stone[k], M.classic, c.roof);
      else bund(low, site);
    } else {
      tower(main, site, Math.abs(z) < 1100 && x >= -980 && x < 1440);
      if (kind === 'mall' || kind === 'slab')
        low.box(
          x,
          1,
          z,
          w,
          h,
          depth,
          kind === 'mall' ? c.stone[k] : c.glass[k],
          h > 61 ? M.glass : M.house,
          c.grey,
        );
      else tower(low, site, false);
    }
  }
  await progress(41);
  const landmarks = hero.upload(d),
    distant = high ? lite.upload(d) : landmarks;
  for (const [key, part] of blocks) {
    const [x, z] = key.split(':').map(Number);
    pieces.push({
      center: [(x + 0.5) * grid, 106, (z + 0.5) * grid],
      radius: 534,
      model: part.main.upload(d),
      distant: part.low.size ? part.low.upload(d) : undefined,
    });
  }
  for (const s of [-1, 1]) {
    // 给远处地平线分出高低错落的楼顶。边界以外只参与景深。
    for (let i = 0; i < 306; i++) {
      const z = rng() * 5460 - 2730;
      const x = s * ((s > 0 ? 2262 : 1910) + rng() * 1150);
      if (Math.abs(z) > 2100 && x < shores(z)[1] + 94 && x > shores(z)[0] - 94) continue;
      if (catalog.bridge && x < 0 && z > -937 && z < -479) continue;
      const gray = c.glass[i % 6];
      bank.box(x, -1, z, 60 + 67 * rng(), 36 + rng() ** 2 * 218, 98, gray, M.house);
    }
  }
  for (let i = 0; i < 260; i++) {
    const x = rng() * 4030 - 1840,
      z = (i % 2 ? 0.5 : -0.5) * (3710 + rng() * 1548);
    if (x < shores(z)[1] + 98 && x > shores(z)[0] - 98) continue;
    bank.box(x, 0, z, 60 + 45 * rng(), 42 + rng() * 164, 89, c.glass[i % 6], M.house);
  }
  const far = bank.upload(d);
  await progress(52);
  const square = new Mesh(),
    smallPark = new Mesh();
  // 陆家嘴的中心花园、环形天桥和街心绿岛。
  for (let i = 0; i < (high ? 380 : 182); i++) {
    const x = rng() * 815 + 406,
      z = rng() * 1080 - 526;
    if (x < shores(z)[1] + 74) continue;
    if (
      catalog.buildings
        .slice(0, 15)
        .some((b) => Math.abs(b[1] - x) < b[3] / 2 + 11 && Math.abs(b[2] - z) < b[4] / 2 + 11)
    )
      continue;
    if (
      Math.abs(z / 121 - Math.round(z / 121)) > 0.395 &&
      Math.abs(x / 122 - Math.round(x / 122)) > 0.395
    )
      tree(square, x, z, 6 + rng() * 7, rng);
  }
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 12; i++) {
      const z = -134 + i * 26;
      const x = 747 + side * (29 + Math.sin(i * 0.61) * 5);
      tree(square, x, z, rng() * 6 + 8, rng);
    }
  }
  garden(square, high);
  roundabout(square, high);
  garden(smallPark, false);
  roundabout(smallPark, false);
  const parks = square.upload(d),
    gardens = smallPark.upload(d);
  return {
    land,
    river,
    landmarks,
    distant,
    pieces,
    parks,
    gardens,
    far,
    reflection: reflection.upload(d),
  };
}

export const visible = (camera: Camera, b: Piece) => {
  const v = sub(b.center, camera.eye),
    f = dot(v, camera.forward);
  if (f < -b.radius) return false;
  const h = Math.tan(camera.fov * 0.5);
  return (
    Math.abs(dot(camera.right, v)) <
      Math.max(0, f) * h * camera.aspect + b.radius * (1 + h * camera.aspect) &&
    Math.abs(dot(camera.vertical, v)) < Math.max(0, f) * h + b.radius * (1 + h)
  );
};
