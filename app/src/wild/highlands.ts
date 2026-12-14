import { identity, norm, pose, seeded, type V3 } from '../cape/space';
import { Material as M, Sculpt, skeleton, tint } from '../ridge/sculpt';
import { atmosphere } from './rain';
import type { Actor, LandscapeArt } from '../ridge/scene';
import type { WildFrame } from './art';
import { follower } from './follower';
import { peregrine, seabird, wingbeat } from './falcon';
import { eagleModel, eagleRig } from './eagle';
import { hareModel, preyRig } from './fauna';
import type { Habitat, Beast } from './sim';

function marmot(detail: boolean) {
  const m = new Sculpt(detail);
  m.ellipsoid([0, 0.224, 0.02], [0.178, 0.168, 0.316], 0xad773f, M.Fur, 17);
  m.ellipsoid([0, 0.141, -0.043], [0.147, 0.111, 0.264], 0xd39c5a, M.Fur, 13);
  m.tube(
    [
      [0, 0.229, 0.163],
      [0, 0.201, 0.332],
      [0, 0.147, 0.469],
      [0, 0.158, 0.56],
    ],
    [0.057, 0.068, 0.042, 0.005],
    0x6c4631,
    M.Fur,
    11,
  );
  m.bone = 1;
  m.ellipsoid([0, 0.008, -0.054], [0.138, 0.129, 0.154], 0xb78a54, M.Fur, 17);
  m.ellipsoid([0, -0.036, -0.131], [0.102, 0.077, 0.115], 0xf0c487, M.Fur, 13);
  m.ellipsoid([0, -0.021, -0.23], [0.051, 0.027, 0.026], 0x342822, M.Leather, 11);
  for (const [i, side] of [-1, 1].entries()) {
    m.bone = 1;
    m.ellipsoid([side * 0.111, 0.074, 0.003], [0.039, 0.056, 0.041], 0x6d4c36, M.Fur, 11);
    m.ellipsoid([side * 0.093, 0.031, -0.141], [0.026, 0.026, 0.027], 0x1c1916, M.Lens, 10);
    for (let j = 0; j < 2; j++) {
      m.bone = 2 + i + j * 2;
      m.tube(
        [
          [0, 0.011, 0],
          [0, -0.056, 0.024],
          [0, -0.14, -0.035],
          [0, -0.168, -0.091],
        ],
        [0.058, 0.065, 0.045, 0.014],
        0x92603a,
        M.Fur,
        10,
      );
    }
  }
  return m;
}

function pheasant(detail: boolean) {
  const m = new Sculpt(detail);
  m.ellipsoid([0, 0.311, 0.008], [0.147, 0.143, 0.29], 0xb54b27, M.Fur, 19);
  for (const [i, side] of [-1, 1].entries()) {
    m.bone = 0;
    m.ellipsoid([side * 0.109, 0.329, 0.062], [0.071, 0.119, 0.231], 0x795237, M.Feather, 13);
    if (detail)
      for (let j = 0; j < 7; j++) {
        const z = 0.051 + j * 0.03;
        m.tube(
          [
            [side * 0.14, 0.412, z - 0.08],
            [side * 0.168, 0.37, z],
            [side * 0.134, 0.35, z + 0.06],
          ],
          [0.018, 0.028, 0.003],
          j % 2 ? 0xd1a679 : 0x95582e,
          M.Feather,
          7,
          0.59,
        );
      }
    m.tube(
      [
        [0, 0.382, 0.125],
        [side * 0.031, 0.42, 0.389],
        [side * 0.047, 0.469, 0.61],
        [side * 0.059, 0.472, 0.878],
      ],
      [0.051, 0.057, 0.032, 0.002],
      (j) => (j === 1 ? 0x835839 : 0x4e3426),
      M.Feather,
      9,
      0.41,
    );
    m.bone = 2 + i;
    m.tube(
      [
        [0, 0, 0],
        [0, -0.084, 0.024],
        [0, -0.199, -0.048],
        [0, -0.207, -0.138],
      ],
      [0.043, 0.024, 0.017, 0.003],
      0x978161,
      M.Leather,
      8,
    );
  }
  m.bone = 1;
  m.tube(
    [
      [0, -0.094, 0.031],
      [0, 0.016, 0],
      [0, 0.051, -0.019],
      [0, 0.101, -0.029],
      [0, 0.154, -0.059],
    ],
    [0.114, 0.088, 0.069, 0.057, 0.063],
    (i) => [0x994122, 0xf2eedb, 0x2c493d, 0x254038][i],
    M.Fur,
    12,
  );
  m.ellipsoid([0, 0.166, -0.084], [0.077, 0.073, 0.089], 0x23444b, M.Feather, 14);
  m.rod([0, 0.153, -0.147], [0, 0.141, -0.224], 0.028, 0.002, 0xe8c782, M.Leather, 9);
  for (const side of [-1, 1]) {
    m.ellipsoid([side * 0.061, 0.162, -0.096], [0.022, 0.045, 0.065], 0xbe3024, M.Shell, 11);
    m.ellipsoid([side * 0.079, 0.176, -0.112], [0.01, 0.013, 0.012], 0x211f1a, M.Lens, 8);
    m.rod([side * 0.041, 0.2, -0.046], [side * 0.056, 0.247, 0.056], 0.019, 0.002, 0x254641, M.Feather);
  }
  return m;
}

function groundPose(w: Habitat, a: Beast, k: number, tick: number, i: number, clock: number) {
  if (!k) return preyRig(w, a, 0, tick, i, clock);
  const { put, bones } = skeleton();
  const { x, z, yaw } = a;
  const motion = Math.min(1, a.speed / 2);
  const phase = clock * (a.speed > 3 ? 24 : 8) + i;
  const bounce = Math.abs(Math.sin(phase)) * 0.047 * motion;
  const fallen = a.down ? Math.min(1, (tick - a.down + w.data.species[k].delay) / 7) : 0;
  const slope = Math.atan(
    (w.height(x + 0.25 * Math.sin(yaw), z - 0.25 * Math.cos(yaw)) - w.height(x, z)) * 4,
  );
  const root = put(0, identity, [x, w.height(x, z) + bounce - 0.09 * fallen, z], yaw, slope, fallen * 0.83);
  const bob = 0.25 * Math.sin(clock * 2 + i) * (1 - motion);
  if (k === 1) {
    put(1, root, [0, 0.28, -0.208], bob, bob);
    for (const side of [-1, 1])
      for (let j = 0; j < 2; j++)
        put(
          (side === 1 ? 3 : 2) + j * 2,
          root,
          [side * 0.101, 0.182, j ? 0.179 : -0.147],
          0,
          Math.sin(phase + (j ? Math.PI : 0)) * motion * side * 0.75,
        );
  } else {
    put(1, root, [0, 0.389, -0.168], bob, 0.42 * bob - 0.41 * motion);
    for (const side of [-1, 1])
      put(side === 1 ? 3 : 2, root, [side * 0.068, 0.213, 0.027], 0, Math.cos(phase) * motion * side * 0.79);
  }
  return bones;
}

function eyrie() {
  const m = new Sculpt(false);
  const r = seeded(694);
  m.ellipsoid([0, -0.32, 0], [1.9, 1.11, 1.5], 0xa68e76, M.Boulder, 17, 0.65);
  m.ellipsoid([0, 0.725, 0], [0.89, 0.129, 0.89], 0x624430, M.Timber, 17);
  for (let i = 0; i < 142; i++) {
    const t = r() * 6.28,
      d = r() * 0.71;
    const x = Math.cos(t) * d,
      z = Math.sin(t) * d;
    const y = 0.858 + r() * 0.038 - d * d * 0.048;
    m.rod(
      [x, y, z],
      [x + (r() - 0.5) * 0.47, y + r() * 0.043, z + (r() - 0.5) * 0.47],
      0.017,
      0.003,
      tint(i % 5 === 0 ? 0xe1bf7c : 0x926030, 0.42 + r() * 0.78),
      M.Timber,
      4,
    );
  }
  for (let i = 0; i < 103; i++) {
    const a = i * 2.4,
      radius = 0.65 + r() * 0.39;
    const x = Math.cos(a),
      z = Math.sin(a);
    const y = 0.786 + r() * 0.23;
    m.rod(
      [radius * x - 0.23 * z, y, radius * z + 0.23 * x],
      [radius * x + 0.47 * z, y + 0.038, radius * z - 0.47 * x],
      0.048,
      0.012,
      tint(0xad8150, 0.47 + r() * 0.97),
      M.Timber,
      5,
    );
  }
  return m;
}

// 短弧随风上升。不同高度的轨迹断开，保留观察地面的空隙。
function gusts() {
  const m = new Sculpt(false);
  for (let j = 0; j < 5; j++) {
    const arc: V3[] = [];
    const radii: number[] = [];
    for (let k = 0; k <= 19; k++) {
      const f = k / 19;
      const a = j * 3.922 + f * 1.93,
        r = 9 + j * 0.81;
      arc.push([r * Math.sin(a), 3 + j * 6.1 + f * 9, r * Math.cos(a)]);
      radii.push(0.012 + 0.104 * Math.sin(Math.PI * f));
    }
    m.tube(arc, radii, 0xafdee1, M.Glow, 4);
  }
  return m;
}

// 鹰眼的金色小折线跟随猎物，保留真实地形遮挡。随距离缩放以便高空辨认。
function locator() {
  const m = new Sculpt(false);
  for (const side of [-1, 1]) {
    m.rod([0, 0, 0], [side * 0.59, 0.49, 0], 0.112, 0.052, 0xffcf52, M.Glow, 6);
    m.rod([side * 0.59, 0.49, 0], [side * 0.87, 0.62, 0], 0.056, 0.008, 0xffeb9d, M.Glow, 6);
  }
  return m;
}

export const skyArt: LandscapeArt = {
  label: '野境追踪三维飞行',
  plateau: true,
  textures: { coat: require('../../assets/wild/pelt.png') },
  diurnal: true,
  atmosphere,
  sun: norm([0.615, 0.59, -0.426]),
  cast(device, valley, high) {
    const w = valley as Habitat;
    const falcon = !!w.data.ride;
    const bird = (falcon ? peregrine(high) : eagleModel(high)).upload(device);
    const nest = eyrie().upload(device);
    const homes = w.data.places.map(({ x, z }) => {
      const y = w.ground(x, z);
      return { x, y, z, radius: 2.4, shape: nest, pose: pose([x, y, z]) };
    });
    const mark = locator().upload(device);
    const updraft = gusts().upload(device);
    const lifts = w.data.air!.lift.map(([x, z, r]) => ({ x, z, y: w.ground(x, z), r }));
    const group = (detail: boolean) =>
      (falcon
        ? [0, 1, 2].map((i) => seabird(i, detail))
        : [hareModel(detail), marmot(detail), pheasant(detail)]
      ).map((m) => m.upload(device));
    const near = group(true),
      far = group(false);
    const child = follower(w);
    return (frame, eye, hide) => {
      const f = frame as WildFrame;
      const s = f.wolf;
      const actors: Actor[] = [];
      if (!hide)
        actors.push({
          x: s.x,
          y: s.y,
          z: s.z,
          radius: 1.5,
          shape: bird,
          pose: eagleRig(w, s, f.clock, f.heading, f.gaze),
        });
      const pup = child(f);
      if (pup && Math.hypot(pup.p.x - eye[0], pup.p.y - eye[1], pup.p.z - eye[2]) > 0.79) {
        const { p, size, clock } = pup;
        actors.push({
          x: p.x,
          y: p.y,
          z: p.z,
          radius: 1.36,
          shape: bird,
          reflect: false,
          pose: eagleRig(w, p, clock, p.yaw, 0, size),
        });
      }
      for (const home of homes)
        if (Math.hypot(home.x - eye[0], home.y - eye[1], home.z - eye[2]) < 128) actors.push(home);
      for (const l of lifts) {
        if (Math.hypot(l.x - eye[0], l.z - eye[2]) > (f.scent ? 240 : 66)) continue;
        const y = Math.max(l.y, s.y - 18);
        actors.push({
          x: l.x,
          y: y + 20,
          z: l.z,
          radius: 32,
          shape: updraft,
          pose: pose([l.x, y, l.z], -f.clock * 0.74 + l.x),
          reflect: false,
        });
      }
      for (let i = 0; i < s.beasts.length; i++) {
        const a = s.beasts[i],
          k = w.data.spawns[i][0];
        if (a.down && a.down - s.tick <= w.data.species[k].delay - 7) continue;
        const y = a.y ?? w.height(a.x, a.z);
        const d = Math.hypot(a.x - eye[0], a.z - eye[2], y - eye[1]);
        if (f.scent && i === f.track && !a.down && d > 3) {
          const scale = Math.max(0.45, d * 0.028);
          const center = y + 0.75 + (0.52 + Math.sin(f.clock * 4) * 0.13) * scale;
          const lock = skeleton();
          const matrix = lock.put(0, identity, [a.x, center, a.z], f.lens.yaw, f.lens.pitch, 0, scale);
          actors.push({
            x: a.x,
            y: center,
            z: a.z,
            radius: scale * 1.6,
            shape: mark,
            pose: matrix,
            reflect: false,
          });
        }
        if (d > (high ? 145 : 102)) continue;
        actors.push({
          x: a.x,
          y: y + 0.32,
          z: a.z,
          radius: 1.6,
          shape: (d < (high ? 29 : 15) ? near : far)[k],
          marked: f.marked === i,
          pose: falcon ? wingbeat(a, k, i, f.clock) : groundPose(w, a, k, s.tick, i, f.clock),
          reflect: d < 42,
        });
      }
      return actors;
    };
  },
};
