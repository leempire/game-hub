import { identity } from '../cape/space';
import { skeleton } from '../ridge/sculpt';
import { angle, clamp } from '../ridge/world';
import type { Habitat, Wolf } from './sim';
import { segment, tailIds } from './leopard';

const sides = [-1, 1];
// 两节腿分别解算肩／髋与腕跗角度。落脚时对坡面采样，腾空时转成伸展姿态。
export function quadrupedRig(
  w: Habitat,
  s: Pick<Wolf, 'x' | 'y' | 'z' | 'speed' | 'stealth' | 'leap' | 'meters' | 'cat'>,
  clock: number,
  heading: number,
  focus: number,
  scale = 1,
) {
  const rig = skeleton(),
    put = rig.put;
  const { x, z } = s;
  const cat = s.cat;
  const swim = s.y <= -w.rules.depth + 0.001;
  const walk = clamp(s.speed / 3.4, 0, 1);
  const run = clamp((s.speed - 6) / 6.7, 0, 1);
  const crouch = Number(s.stealth && !swim && !s.leap);
  const reach = s.leap ? Math.sin(Math.PI * (1 - s.leap / w.data.hunt.leap)) : 0;
  const phase = cat
    ? s.meters * (s.stealth ? 5.6 : 2.56)
    : swim
      ? clock * 6.8
      : s.meters * (s.stealth ? 5.2 : 2.95);
  const stride = walk * (0.024 * Math.sin(phase * 2) * (1 - run) + 0.051 * run * Math.sin(phase + 0.2));
  const sn = Math.sin(heading),
    cs = Math.cos(heading);
  const slope = (d: number) => w.ground(x + sn * d, z - cs * d);
  const airborne = cat && s.leap > 0;
  const pitch = airborne
    ? Math.atan2(
        cat.end[1] - cat.origin[1] + 4 * cat.arch * ((s.leap * 2) / w.data.hunt.leap - 1),
        Math.hypot(cat.end[0] - cat.origin[0], cat.end[2] - cat.origin[2]),
      )
    : 0;
  const tilt = airborne
    ? clamp(pitch, -0.74, 0.71)
    : swim
      ? 0
      : clamp(Math.atan2(slope(0.34) - slope(-0.34), 0.68), -0.67, 0.67);
  const y = swim
    ? -0.58 + 0.021 * Math.sin(clock * 3)
    : s.y + (airborne ? 0 : stride) - 0.118 * crouch + (cat ? 0 : reach * 0.54);
  const body = put(
    0,
    identity,
    [x, y, z],
    heading,
    tilt + run * walk * Math.cos(phase) * 0.073,
    walk * 0.024 * Math.sin(phase),
    scale,
  );
  const gaze = angle(focus - heading);
  const neck = put(
    1,
    body,
    [0, 0.676, -0.315],
    clamp(gaze * 0.19, -0.39, 0.39),
    swim ? 0.27 : -0.292 * crouch - 0.203 * run - 0.049 + Math.sin(clock * 2.8) * 0.023,
  );
  const head = put(
    2,
    neck,
    cat ? [0, 0.169, -0.253] : [0, 0.231, -0.225],
    clamp(gaze * 0.51, -0.58, 0.58),
    0.13 * crouch + 0.122 * run - tilt * 0.34 + 0.045 * Math.sin(clock),
    Math.sin(clock * 0.92) * 0.032,
  );
  for (const side of sides) {
    const twitch = Math.pow(0.5 + 0.5 * Math.sin(clock * 2.04 + side), 23);
    put(
      side > 0 ? 18 : 19,
      head,
      cat ? [side * 0.11, 0.111, 0.05] : [side * 0.079, 0.095, 0.037],
      -side * (0.19 + 0.22 * twitch),
      0.008 + run * 0.42 + twitch * 0.33,
      -side * (0.13 + run * 0.24),
    );
  }
  if (cat) {
    let parent = body;
    for (let i = 0; i < tailIds.length; i++) {
      const sway = Math.sin(clock * 1.86 - i * 0.44) + walk * 0.81 * Math.cos(phase * 0.51 - i * 0.49);
      const wave = Math.sin(clock * 1.64 - i * 0.39);
      const drop = swim || airborne ? 0.15 : 0.83 - 0.48 * run;
      parent = put(
        tailIds[i],
        parent,
        i === 0 ? [0, 0.703, 0.419] : [0, 0, segment],
        0.118 * sway + (1 - run) * 0.14 * (i > 3 ? 1 : 0),
        (i === 0 ? drop : i > 2 ? -0.295 * drop - 0.115 : 0) + wave * 0.046,
      );
    }
  } else {
    const tail = put(
      3,
      body,
      [0, 0.717, 0.406],
      Math.sin(phase * 0.5) * 0.205 * walk + Math.sin(clock * 1.74) * 0.15,
      swim ? 0.04 : 0.31 - 0.46 * run + 0.071 * Math.cos(phase),
    );
    put(
      16,
      tail,
      [0, -0.125, 0.233],
      Math.sin(clock * 2.6) * 0.196 + walk * Math.sin(phase + 0.82) * 0.23,
      -0.04 + 0.14 * Math.cos(phase + 1.3),
    );
  }
  for (let i = 0; i < 4; i++) {
    const rear = i >= 2,
      side = i % 2 ? 1 : -1;
    const beat = phase + (rear ? Math.PI : 0) + (side === 1 ? Math.PI * (1 - run) + 0.724 * run : 0);
    const ext = Math.sin(beat) * walk;
    const lift = Math.max(0, Math.cos(beat)) * walk * (0.096 + 0.125 * run);
    const lx = side * (cat ? 0.124 : rear ? 0.109 : 0.116);
    const lz = rear ? 0.327 : -0.323;
    const step = -(0.188 + 0.113 * run) * ext * (1 - reach) + (rear ? 0.41 : -0.435) * reach;
    const gx = x + cs * lx - sn * (lz + step),
      gz = z + sn * lx + cs * (lz + step);
    const floor =
      swim || airborne ? 0 : clamp(w.ground(gx, gz) - s.y + (lz + step) * Math.sin(tilt), -0.13, 0.16);
    const h = swim
      ? 0.41 + 0.08 * Math.cos(beat)
      : 0.589 + stride - 0.117 * crouch - lift - floor - 0.168 * reach;
    const d = clamp(Math.hypot(h, step), 0.104, 0.63899);
    const a = 0.3,
      b = 0.34;
    const aim = Math.atan2(-step, h);
    const bend = (rear ? 1 : -1) * Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
    const thigh = aim + bend,
      foot = aim - Math.asin(clamp((Math.sin(bend) * a) / b, -1, 1));
    const id = i * 3 + 4;
    const hip = put(id, body, [lx, 0.634, lz], 0, thigh);
    const ankle = put(id + 1, hip, [0, -a, 0], 0, foot - thigh);
    put(id + 2, ankle, [0, -b, 0], 0, -foot - lift * 2.16 - 0.5 * reach);
  }
  return rig.bones;
}
