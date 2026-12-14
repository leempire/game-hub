import { follower } from './follower';
import { identity, norm, pose, seeded, type V3 } from '../cape/space';
import { Material as M, Sculpt, skeleton, tint } from '../ridge/sculpt';
import { clamp, angle } from '../ridge/world';
import { atmosphere } from './rain';
import type { Actor, LandscapeArt } from '../ridge/scene';
import type { WildFrame } from './art';
import type { Habitat } from './sim';
import { otter, otterRig } from './otter';
import { fish, fishRig } from './shoal';
import { orca, orcaRig, froth, reef, floe } from './orca';
import { kelp } from './kelp';

// 蚌壳围绕铰链打开。拾取前一颗珍珠反光，拾取后的空壳仍是回游时的地标。
function mussel(open: boolean) {
  const m = new Sculpt(true);
  for (let i = 0; i < 2; i++) {
    m.at(
      [0, 0.087, 0.16],
      0,
      () => {
        const outline = (t: number, r: number, inside = false): V3 => {
          const bend = Math.sin(t * 2.77 - 1.385);
          const y = 0.104 * Math.sin(r * Math.PI) * Math.cos(bend * 1.28) + (inside ? 0 : 0.012);
          return [bend * r * 0.332, y * (i ? 1 : -1), -(0.156 + 0.38 * Math.cos(bend * 1.37)) * r];
        };
        for (let j = 0; j < 25; j++) {
          const a = j / 25,
            b = (j + 1) / 25;
          const color = tint(0x644732, j % 2 ? 1.31 : 0.883);
          for (let k = 0; k < 5; k++) {
            const r = k / 5,
              s = (k + 1) / 5;
            m.panel(outline(a, r), outline(a, s), outline(b, s), outline(b, r), color, M.Fin);
            m.panel(
              outline(a, r, true),
              outline(a, s, true),
              outline(b, s, true),
              outline(b, r, true),
              0xe5d4bc,
              M.Fin,
            );
          }
          m.panel(outline(a, 1), outline(b, 1), outline(b, 1, true), outline(a, 1, true), 0xfdd793, M.Fin);
        }
      },
      i ? (open ? 1.53 : 0.602) : -0.089,
    );
  }
  if (!open) m.ellipsoid([0, 0.222, -0.131], [0.106, 0.106, 0.106], 0xffdf9c, M.Glow, 18);
  return m;
}
function lodge(seed: number) {
  const m = new Sculpt(),
    r = seeded(seed);
  for (let j = 0; j < 65; j++) {
    const a = r() * Math.PI * 2,
      u = Math.sin(a),
      v = Math.cos(a);
    const h = 0.18 + r() * 0.55;
    m.rod(
      [u * (0.54 + h), -0.39, v * (0.54 + h)],
      [u * 0.46 + 0.46 * v, h * 0.37, v * 0.46 - 0.46 * u],
      0.112,
      0.046,
      tint(0x76543c, 0.67 + r() * 0.77),
      M.Timber,
      7,
    );
    if (j % 5 === 1) {
      const stem: V3 = [u * 1.74, 0.62 + r() * 0.58, v * 1.74];
      m.rod([u * 1.42, -0.46, v * 1.42], stem, 0.024, 0.012, 0x939340, M.Shell, 5);
      m.rod(
        stem,
        [stem[0] + u * 0.046, stem[1] + 0.332, stem[2] + v * 0.046],
        0.051,
        0.045,
        0x734621,
        M.Fur,
        7,
      );
    }
  }
  return m;
}
function pearls() {
  const m = new Sculpt(false);
  for (let i = 0; i < 16; i++) {
    m.bone = i;
    m.ellipsoid([0, 0, 0], [0.027, 0.025, 0.025], i % 2 ? 0xffdd83 : 0x9eeee9, M.Glow, 7);
  }
  return m;
}
export const lakeArt: LandscapeArt = {
  label: '野境追踪三维碧流湖',
  lake: true,
  textures: { coat: require('../../assets/wild/pelt.png') },
  diurnal: true,
  atmosphere,
  sun: norm([0.38, 0.89, -0.42]),
  field: kelp,
  cast(device, valley, high) {
    const w = valley as Habitat;
    const sea = !!w.data.pod;
    const shape = (detail: boolean) => (sea ? orca(device, detail) : otter(detail).upload(device));
    const head = shape(high),
      silhouette = high ? shape(false) : head;
    const calf = sea ? orca(device, false, true) : null;
    const ring = sea ? froth().upload(device) : null;
    const models = (detail: boolean) => [0, 1, 2].map((i) => fish(i, detail, sea).upload(device));
    const close = models(true),
      far = models(false);
    const bed = sea ? reef : mussel;
    const shell = bed(false).upload(device),
      opened = bed(true).upload(device);
    const beads = pearls().upload(device);
    const places = w.data.places.map(({ x: x0, z: z0, yaw }, i) => {
      const gap = sea ? 14 : 4.96;
      const x = x0 - gap * Math.cos(yaw) - 1.2 * Math.sin(yaw),
        z = z0 - gap * Math.sin(yaw) + 1.2 * Math.cos(yaw);
      return {
        x,
        y: 0.07,
        z,
        radius: sea ? 5 : 2.45,
        shape: (sea ? floe(i) : lodge(i + 371)).upload(device),
        pose: pose([x, 0.07, z]),
      };
    });
    const shells = w.data.water!.shells.map(([x, z], i) => {
      const y = w.height(x, z) + 0.124;
      return { x, y, z, radius: sea ? 3.3 : 1.1, pose: pose([x, y, z], i * 3.48), reflect: false };
    });
    const child = follower(w);
    return (frame, eye, hide) => {
      const f = frame as WildFrame;
      const s = f.wolf,
        p = s.water!;
      const list: Actor[] = [];
      if (!hide) {
        list.push({
          x: s.x,
          y: s.y,
          z: s.z,
          radius: sea ? 4.2 : 2.3,
          shape: head,
          shadow: silhouette,
          pose: sea
            ? orcaRig(s, f.clock, f.heading, p.vy, s.meters * 0.58 + f.clock * 1.91, 1)
            : otterRig(s, f.clock, f.heading, f.gaze),
          reflect: false,
        });
      }
      const pup = child(f);
      if (pup && Math.hypot(pup.p.x - eye[0], pup.p.y - eye[1], pup.p.z - eye[2]) > (sea ? 1.96 : 0.59)) {
        const { p: young, size, clock } = pup;
        list.push({
          x: young.x,
          y: young.y,
          z: young.z,
          radius: sea ? 3.69 : 1.65,
          shape: head,
          shadow: silhouette,
          reflect: false,
          pose: sea
            ? orcaRig(young, clock, young.yaw, p.vy, young.meters * 0.58 + clock * 1.91, size * 0.76)
            : otterRig(young, clock, young.yaw, 0, size),
        });
      }
      if (s.pod && calf && ring) {
        const a = s.pod;
        if (Math.hypot(eye[0] - a.x, eye[1] - a.y, eye[2] - a.z) > 2.45)
          list.push({
            x: a.x,
            y: a.y,
            z: a.z,
            radius: 3.8,
            pose: orcaRig(a, f.clock, a.yaw, 0, f.clock * 4.72, 0.76),
            shape: calf,
            reflect: false,
          });
        if (a.school >= 0) {
          const rig = skeleton(),
            r = 3.71 + 2.4 * Math.max(0, 1 - (s.tick - a.begin) / w.data.pod!.roundup);
          for (let i = 0; i < 22; i++) {
            const phase = i * 2.4 + f.clock * 1.25;
            const h = ((i * 0.18 + f.clock * 0.52) % 1) - 0.5;
            rig.put(
              i,
              identity,
              [a.cx + r * Math.cos(phase), Math.min(0.01, a.cy + 4 * h), a.cz + r * Math.sin(phase)],
              phase,
              0,
              0,
              a.formed ? 1.76 : 1.15,
            );
          }
          list.push({
            x: a.cx,
            y: a.cy,
            z: a.cz,
            radius: 9,
            shape: ring,
            pose: rig.bones,
            shadow: false,
            reflect: false,
          });
        }
      }
      for (const home of places) {
        const d = Math.hypot(home.x - eye[0], home.z - eye[2]);
        if (
          d > (sea ? 5 : 2.1) &&
          d < (sea ? 120 : 66) &&
          Math.hypot(home.x - s.x, home.z - s.z) > (sea ? 5.5 : 2.26)
        )
          list.push(home);
      }
      for (let i = 0; i < s.beasts.length; i++) {
        const a = s.beasts[i];
        if (a.down) continue;
        const d = (a.x - eye[0]) ** 2 + (a.z - eye[2]) ** 2 + (a.y! - eye[1]) ** 2;
        if (d > (sea ? (high ? 61 : 49) : high ? 46 : 32) ** 2) continue;
        const k = w.data.spawns[i][0];
        list.push({
          x: a.x,
          y: a.y!,
          z: a.z,
          radius: 1.46,
          shape: (d < (high ? 11 : 7.5) ** 2 ? close : far)[k],
          shadow: d < (high ? 17 : 12) ** 2 ? far[k] : false,
          marked: f.marked === i,
          pose: fishRig(a, i, w.data.species[k].span, f.clock),
          reflect: false,
        });
      }
      const trace = f.scent ? s.beasts[f.track] : null;
      const guide = f.shell != null ? shells[f.shell] : undefined;
      for (let i = 0; i < shells.length; i++) {
        const point = shells[i];
        if (Math.abs(point.x - eye[0]) > 42 || Math.abs(point.z - eye[2]) > 42) continue;
        const found = p.shells.includes(i);
        list.push({ ...point, shadow: false, shape: found ? opened : shell });
        if (!found) {
          const bubbles = skeleton();
          for (let j = 0; j < 16; j++) {
            const t = ((j + f.clock * 2.54) % 16) / 16;
            const y =
              point.y + (sea ? 2.6 : 0.44) + t * Math.min(sea ? 13 : 6, -point.y - (sea ? 2.84 : 0.59));
            const r = 0.036 + 0.21 * t;
            bubbles.put(
              j,
              identity,
              [point.x + Math.sin(t * 8 + f.clock) * r, y, point.z + Math.cos(t * 8 + f.clock * 0.4) * r],
              0,
              0,
              0,
              0.86 + 0.51 * Math.sin(5 * t + 0.3),
            );
          }
          list.push({ ...point, radius: 7, pose: bubbles.bones, shadow: false, shape: beads });
        }
      }
      const target = guide ?? (trace && !trace.down ? { x: trace.x, z: trace.z, y: trace.y! } : null);
      if (target && !f.title) {
        const yaw = Math.atan2(target.x - s.x, s.z - target.z);
        const d = Math.hypot(target.x - s.x, target.z - s.z, target.y - s.y);
        if (d > 2.2 && Math.abs(angle(yaw - f.lens.yaw)) < 1.46) {
          const rig = skeleton();
          for (let j = 0; j < 16; j++) {
            const t = (j + 0.27) * 0.061 * clamp(27 / d, 0, 1);
            const x = s.x + (target.x - s.x) * t,
              z = s.z + (target.z - s.z) * t;
            const level = s.y + (target.y - s.y) * t + 0.14 + 0.095 * Math.sin(t * 8 + f.clock * 1.86);
            const band = (j + 16 - ((f.clock * 6) % 16)) % 16;
            const radius =
              Math.min(1.67, 0.69 + d * 0.02) * (0.48 + 0.71 * Math.exp(-0.19 * (band - 8) ** 2));
            rig.put(j, identity, [x, Math.max(w.height(x, z) + 0.08, level), z], yaw, 0, 0, radius);
          }
          list.push({
            x: s.x,
            y: s.y,
            z: s.z,
            radius: 32,
            pose: rig.bones,
            shadow: false,
            shape: beads,
            reflect: false,
          });
        }
      }
      return list;
    };
  },
};

export const oceanArt: LandscapeArt = {
  ...lakeArt,
  label: '野境追踪三维北岬鲸湾',
  frost: true,
  textures: {},
  sun: norm([0.52, 0.77, -0.38]),
};
