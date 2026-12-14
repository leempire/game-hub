import { follower } from './follower';
import type { BufferSet } from '../cape/gl';
import { identity, norm, pose, seeded, type V3 } from '../cape/space';
import { animalModel } from '../ridge/animals';
import { Material as M, Sculpt, skeleton } from '../ridge/sculpt';
import { atmosphere } from './rain';
import type { Actor, LandscapeArt } from '../ridge/scene';
import type { Frame } from '../ridge/view';
import { clamp } from '../ridge/world';
import { hareModel, preyRig } from './fauna';
import { type Wolf, type Habitat, wind } from './sim';
import { wolfModel } from './wolf';
import { leopardModel } from './leopard';
import { quadrupedRig } from './quadruped';
import { ledge } from './climb';

export type WildFrame = Frame & {
  wolf: Wolf;
  marked?: number;
  landing?: number[];
  shell?: number;
  gaze: number;
  track: number;
  scent: boolean;
};
function nest(w: Habitat, x: number, z: number) {
  const m = new Sculpt();
  const r = seeded(201);
  for (let i = 0; i < 70; i++) {
    const a = r() * 6.283;
    const p: V3 = [Math.sin(a) * (1.03 + 0.39 * r()), 0, Math.cos(a) * (1.03 + 0.39 * r())];
    const q: V3 = [p[0] + Math.cos(a) * 0.49, 0, p[2] - Math.sin(a) * 0.49];
    p[1] = w.ground(x + p[0], z + p[2]) - w.ground(x, z);
    q[1] = w.ground(x + q[0], z + q[2]) - w.ground(x, z) + r() * 0.064;
    m.rod(p, q, 0.034, 0.011, i % 2 ? 0xb78f5b : 0x826140, M.Timber, 5);
  }
  return m;
}

function paw() {
  const m = new Sculpt(false);
  m.ellipsoid([0, 0, 0.033], [0.052, 0.014, 0.046], 0xffce69, M.Glow, 7);
  for (const u of [-1, 1])
    for (const j of [0, 1]) {
      m.ellipsoid(
        [u * (0.018 + 0.037 * j), 0, -0.038 + 0.022 * j],
        [0.014, 0.011, 0.023],
        0xffe498,
        M.Glow,
        7,
      );
    }
  return m;
}

function trace(w: Habitat, f: WildFrame, shape: BufferSet): Actor | null {
  const p = f.wolf,
    a = p.beasts[f.track];
  if (!f.scent || !a || a.down) return null;
  const len = Math.hypot(a.x - p.x, a.z - p.z);
  if (len < 2) return null;
  const heading = Math.atan2(a.x - p.x, p.z - a.z);
  const base = wind(w, p.tick);
  const trail = skeleton();
  for (let i = 0; i < 18; i++) {
    const t = (i + 0.15) * 0.055;
    const flutter = (i % 2 === 0 ? 0.16 : -0.16) + Math.sin(f.clock + i * 0.28) * 0.17;
    const distance = 0.62 + t * Math.min(24, len - 1);
    const x = p.x + Math.sin(heading) * distance + Math.cos(heading) * flutter;
    const z = p.z - Math.cos(heading) * distance + Math.sin(heading) * flutter;
    const spark = (i + 18 - ((f.clock * 5) % 18)) % 18;
    const y = Math.max(0.11, w.ground(x, z)) + 0.12 + 0.105 * Math.cos(f.clock * 3 - i);
    const lift = clamp(1 - Math.abs(9 - spark) * 0.29, 0, 1);
    trail.put(
      i,
      identity,
      [x + 0.145 * lift * Math.sin(base), y + lift * 0.28, z - 0.145 * lift * Math.cos(base)],
      heading,
      -0.59,
      0,
      1.08 + t * 1.39 + 0.44 * lift,
    );
  }
  return { x: p.x, y: p.y, z: p.z, radius: 33, shape, pose: trail.bones, reflect: false };
}

export const wildArt: LandscapeArt = {
  label: '野境追踪三维河谷',
  textures: { trees: require('../../assets/wild/birches.png'), coat: require('../../assets/wild/pelt.png') },
  autumn: true,
  diurnal: true,
  atmosphere,
  sun: norm([-0.74, 0.42, -0.66]),
  cast(device, valley, high) {
    const w = valley as Habitat;
    const wolf = (w.data.cat ? leopardModel : wolfModel)(high).upload(device);
    // 浅色外毛和冷色耳尖，保留深色眼鼻。使用简化骨架网格，只有同伴出场时才上传。
    let companion: BufferSet | undefined;
    function frost() {
      if (!companion) {
        companion = wolfModel(false).upload(device, (mesh) => {
          for (let j = 0; j < mesh.length; j += 11) {
            if (mesh[j + 9] !== M.Fur || mesh[j + 6] < 0.15) continue;
            const grey = mesh[j + 6] * 0.32 + mesh[j + 7] * 0.55 + mesh[j + 8] * 0.13;
            mesh[j + 6] = Math.min(1, 0.38 + 0.66 * grey);
            mesh[j + 7] = Math.min(1, 0.43 + 0.599 * grey);
            mesh[j + 8] = Math.min(1, 0.47 + 0.52 * grey);
          }
        });
      }
      return companion;
    }
    const models = (detail: boolean) =>
      [hareModel(detail), animalModel(0, false, detail), animalModel(2, false, detail)].map((m) =>
        m.upload(device),
      );
    const near = models(true),
      far = models(false);
    const homes = w.data.places.map((site) => {
      const x = site.x - Math.sin(site.yaw) * 4.7,
        z = site.z + Math.cos(site.yaw) * 4.7;
      const y = w.ground(x, z) + 0.036;
      return { x, y, z, radius: 2, shape: nest(w, x, z).upload(device), pose: pose([x, y, z]) };
    });
    const tracks = paw();
    const aim = new Sculpt(false);
    if (w.data.cat)
      for (const u of [-1, 1]) {
        aim.rod([u * 0.28, 0.19, 0], [0, 0, 0], 0.059, 0.084, 0x512407, M.Matte, 8);
        aim.rod([u * 0.28, 0.19, 0.056], [0, 0, 0.061], 0.035, 0.056, 0xff9629, M.Glow, 8);
      }
    const reticle = w.data.cat ? aim.upload(device) : null;
    const shelfPaw = w.data.cat ? tracks.upload(device) : null;
    const data = tracks.vertices,
      reduced = new Float32Array(data.length * 18);
    for (let i = 0; i < 18; i++) {
      reduced.set(data, data.length * i);
      for (let j = 10 + i * data.length; j < (i + 1) * data.length; j += 11) reduced[j] = i;
    }
    const path = device.buffer(reduced, [3, 3, 3, 2]);
    const child = follower(w);
    return (frame, eye, hide) => {
      const f = frame as WildFrame;
      const s = f.wolf;
      const actors: Actor[] = [];
      if (!hide)
        actors.push({
          x: s.x,
          y: s.y + 0.52,
          z: s.z,
          radius: 2.6,
          shape: wolf,
          pose: quadrupedRig(w, s, f.clock, f.heading, f.gaze),
        });
      const pup = child(f);
      if (pup && Math.hypot(pup.p.x - eye[0], pup.p.z - eye[2]) > 0.6) {
        const { p, size, clock } = pup;
        actors.push({
          x: p.x,
          y: p.y + 0.38,
          z: p.z,
          radius: 1.9,
          shape: wolf,
          reflect: false,
          pose: quadrupedRig(w, p, clock, p.yaw, f.heading, size),
        });
      }
      const pack = s.pack;
      if (pack?.joined) {
        const y = w.ground(pack.x, pack.z);
        const motion = {
          x: pack.x,
          z: pack.z,
          y,
          speed: pack.speed,
          meters: pack.meters,
          stealth: s.stealth && pack.target < 0,
          leap: 0,
        };
        actors.push({
          x: pack.x,
          y: y + 0.48,
          z: pack.z,
          radius: 2.4,
          shape: frost(),
          pose: quadrupedRig(w, motion, f.clock, pack.yaw, pack.yaw, 0.9),
        });
      }
      for (const home of homes) if (Math.hypot(home.x - eye[0], home.z - eye[2]) <= 53) actors.push(home);
      for (let i = 0; i < s.beasts.length; i++) {
        const a = s.beasts[i];
        if (a.down && a.down - s.tick <= w.data.species[w.data.spawns[i][0]].delay - 7) continue;
        const dist = Math.hypot(a.x - eye[0], a.z - eye[2]);
        if (dist > (high ? 127 : 94)) continue;
        const k = w.data.spawns[i][0];
        actors.push({
          x: a.x,
          y: w.height(a.x, a.z) + 0.8,
          z: a.z,
          radius: 2.4,
          shape: (dist < (high ? 31 : 18) ? near : far)[k],
          marked: f.marked === i,
          pose: preyRig(w, a, k, s.tick, i, f.clock),
          reflect: dist < 55,
        });
      }
      if (shelfPaw && w.data.cat && s.cat) {
        const aimed = s.leap ? s.cat.shelf : ledge(w, s);
        for (let i = 0; i < w.data.cat.shelves.length; i++) {
          const [x, z] = w.data.cat.shelves[i];
          const dist = Math.hypot(x - s.x, z - s.z);
          if (dist > 59 || (i !== aimed && s.cat.prints.includes(i))) continue;
          const y = w.ground(x, z) + 0.86 + 0.15 * Math.sin(f.clock * 2.3);
          const ui = skeleton();
          ui.put(
            0,
            identity,
            [x, y, z],
            Math.atan2(x - eye[0], eye[2] - z),
            -Math.PI / 2,
            0,
            (i === aimed ? 5.3 : 3.4) + dist * 0.074,
          );
          actors.push({ x, y, z, radius: 1.1, shape: shelfPaw, pose: ui.bones, reflect: false });
        }
      }
      if (reticle && f.landing) {
        const [x, h, z] = f.landing;
        const y = h + 1.16 + 0.09 * Math.sin(f.clock * 4.4);
        actors.push({
          x,
          y,
          z,
          radius: 0.56,
          shape: reticle,
          pose: pose([x, y, z], Math.atan2(x - eye[0], eye[2] - z)),
          reflect: false,
        });
      }
      const marker = trace(w, f, path);
      if (marker) actors.push(marker);
      return actors;
    };
  },
};

export const frostArt: LandscapeArt = {
  ...wildArt,
  label: '野境追踪云脊雪岭',
  autumn: false,
  frost: true,
  textures: { coat: require('../../assets/wild/pelt.png') },
  sun: norm([-0.69, 0.51, -0.62]),
};
