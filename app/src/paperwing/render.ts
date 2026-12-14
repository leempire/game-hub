import { pictureScale } from '../ridge/budget';
import { resolution } from '../ridge/resolve';
import { wingCity as colors } from '../theme';
import { Device, type BufferSet, type Program, type MapSource } from '../cape/gl';
import {
  add,
  identity,
  multiply,
  orthographic,
  scale,
  view,
  pose,
  point,
  project,
  sub,
  seeded,
  type Mat,
  type V3,
} from '../cape/space';
import { Airspace, bearing, coord, position, type Sky } from './flight';
import { lighting, type Camera } from './camera';
import { createCity, visible, type Progress } from './city';
import { launchPose } from './waterfront';
import { shores } from './blocks';
import { M, Mesh } from './mesh';
import {
  ferry,
  glider,
  ghostWing,
  target,
  swirl,
  track,
  ring,
  waymark,
  paperBurst,
  riversideTraffic,
} from './props';
import type { Frame } from './director';
import * as shader from './shaders';

function ripples() {
  const rand = seeded(72681),
    out = new Uint8Array(128 * 128 * 4);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = rand() * 255;
    out[i + 1] = rand() * 255;
    out[i + 2] = rand() * 255;
    out[i + 3] = 255;
  }
  return out;
}
const unit: V3 = [1, 1, 1];
function surfaceBoat(t: number, idx: number): V3 {
  const sign = idx % 2 === 0 ? 1 : -1;
  const z = ((((2640 + (idx * 397 + 404) + t * (idx % 2 ? 6.6 : -8.4)) % 2640) + 2640) % 2640) - 1320;
  const x = shores(z)[0] + 162 + (idx % 2) * 293 + Math.sin(idx * 4.8) * 65;
  return [x, sign, z];
}
function boatPose(t: number, i: number, b: V3) {
  const [x, s, z] = b;
  const angle = -Math.atan((shores(z + 4)[0] - shores(z - 4)[0]) / 8);
  return pose(
    [x, 0.18 + Math.sin(t + i) * 0.165, z],
    (s < 0 ? Math.PI : 0) + angle,
    0.019 * Math.cos(t * 1.2 + i),
    0.024 * Math.sin(t * 0.9),
  );
}

export async function scene(
  d: Device,
  space: Airspace,
  clouds: MapSource,
  high: boolean,
  progress: Progress,
) {
  const gl = d.gl,
    c = space.city;
  const sky = d.program(shader.skyV, shader.skyF);
  const city = d.program(shader.solidV, shader.solidF);
  const water = d.program(shader.riverV, shader.riverF);
  const sun = d.program(shader.shadowV, shader.shadowF);
  sky.samplers({ clouds: 0 });
  city.samplers({ shadowMap: 1 });
  water.samplers({ normals: 2, reflection: 3 });
  const dome = d.buffer(new Float32Array([-1, -1, 3, -1, -1, 3]), [2]);
  const scalePicture = resolution(d, dome);
  const skyMap = d.texture(clouds);
  const noise = d.texture(ripples(), 128, 128);
  const shadow = high ? d.target(2048, 2048, true) : undefined;
  const reflected = d.target(high ? 612 : 324, high ? 324 : 174);
  await progress(13);
  const built = await createCity(d, c, high, progress);
  const flakes = paperBurst().upload(d);
  const shadeWing = ghostWing().upload(d);
  const traffic = riversideTraffic().upload(d);
  const sails = [ferry(0).upload(d), ferry(1).upload(d)];
  const planes = [0, 1, 2].map((i) => glider(i).upload(d));
  const active = target(true).upload(d),
    next = target(false).upload(d),
    sign = waymark().upload(d);
  const aura = new Mesh();
  ring(aura, 0.946, 0.153, colors.yellow);
  ring(aura, 0.45, 0.014, colors.white);
  const bloom = aura.upload(d),
    thermal = swirl().upload(d);
  const dash = new Mesh();
  dash.sphere([0, 0, 0], 0.62, colors.white, M.light, 5, 3);
  const dot = dash.upload(d);
  const scratch = new Float32Array(1728);
  const stream = d.buffer(scratch, [3, 3, 3, 2, 1], true);
  const left: V3[] = [],
    right: V3[] = [],
    stamps: number[] = [];
  let snap = -1,
    leg = -1,
    at = -1;
  let lastSky: Sky | undefined,
    light = identity,
    prior = -1,
    mirrorSnap = -1;
  await progress(84);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.disable(gl.CULL_FACE);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  function constants(p: Program, f: Frame, cam: Camera) {
    const info = lighting[f.sky];
    p.use();
    p.vec('eye', cam.eye);
    p.vec('key', info.key);
    p.vec('sky', info.sky);
    p.vec('sun', info.sun);
    p.vec('mist', info.mist);
    p.set('time', f.time);
    p.set('dusk', Number(f.sky === 'sunset'));
    p.set('night', Number(f.sky === 'night'));
    p.set('low', Number(!high));
    p.matrix('vp', cam.vp);
  }
  let grade = 0;
  function cityBatch(cam: Camera, mirror: boolean) {
    if (mirror) {
      d.draw(built.reflection);
      return;
    }
    const cityRange = Math.hypot(cam.eye[0] - 790, cam.eye[2]);
    const far = grade >= 2 ? 802 : high ? 1710 : 1040;
    d.draw(cityRange < far ? built.landmarks : built.distant);
    if (cityRange < 2150) d.draw(cityRange < far ? built.parks : built.gardens);
    for (const p of built.pieces) {
      if (!visible(cam, p)) continue;
      const range = Math.hypot(p.center[0] - cam.eye[0], p.center[2] - cam.eye[2]);
      if (range < far) d.draw(p.model);
      else if (p.distant) d.draw(p.distant);
    }
    d.draw(built.land);
    d.draw(built.far);
    if (grade < 2 || Math.abs(cam.eye[0]) < 607) d.draw(traffic);
  }
  function shade(f: Frame) {
    if (!shadow || f.sky === lastSky) return;
    lastSky = f.sky;
    if (f.sky === 'night') return;
    const focus: V3 = [121, 30, 0];
    const sunDir = lighting[f.sky].sun;
    light = multiply(orthographic(1820, 8, 7740), view(add(focus, scale(sunDir, 3740)), focus).matrix);
    d.targetView(shadow);
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    sun.use();
    sun.matrix('light', light);
    for (const batch of [built.distant, built.parks]) d.draw(batch);
    for (const district of built.pieces) d.draw(district.model);
  }
  function model(b: BufferSet, m: Mat, xyz: V3 = unit, alpha = 1) {
    city.matrix('pose', m);
    city.vec('size', xyz);
    city.set('opacity', alpha);
    d.draw(b);
  }
  function drawSky(f: Frame, cam: Camera) {
    constants(sky, f, cam);
    sky.vec('forward', cam.forward);
    sky.vec('right', scale(cam.right, Math.tan(cam.fov / 2) * cam.aspect));
    sky.vec('up', scale(cam.vertical, Math.tan(cam.fov / 2)));
    gl.depthMask(false);
    d.draw(dome);
    gl.depthMask(true);
  }
  function drawCity(f: Frame, cam: Camera, mirror: boolean) {
    constants(city, f, cam);
    city.set('mirror', mirror ? -1 : 1);
    const bridge = c.bridge;
    city.set('bridgeRise', bridge?.rise ?? 0);
    if (bridge) city.vec('crossing', [bridge.north, bridge.south, bridge.ramp]);
    city.matrix('light', light);
    city.set('shadowStep', shadow && f.sky !== 'night' && !mirror ? 0.52 / shadow.width : 0);
    city.matrix('pose', identity);
    city.vec('size', unit);
    city.set('opacity', 1);
    cityBatch(cam, mirror);
    if (bridge && cam.eye[0] < 980 && cam.eye[2] < 820) {
      for (const start of [1277, 714, 1805])
        model(sails[0], launchPose(bridge, f.time, start), [0.54, 0.4, 0.58]);
    }
    for (let i = 0; i < 6; i++) {
      const b = surfaceBoat(f.time, i);
      model(sails[i % 2], boatPose(f.time, i, b));
    }
  }
  function wake(f: Frame, cam: Camera, m: Mat) {
    const p = f.run.plane;
    if (
      f.snap !== snap ||
      f.preview ||
      f.run.leg < leg ||
      (left.length && Math.hypot(...sub(position(p), left[left.length - 1])) > 28)
    ) {
      snap = f.snap;
      leg = f.run.leg;
      left.length = right.length = stamps.length = 0;
      at = -1;
    }
    if (f.preview || f.lens === 'nose' || !f.opts.guides) return;
    if (f.time - at > 0.019) {
      at = f.time;
      left.push(point(m, [-1.875, 0.285, 1.39]));
      right.push(point(m, [1.875, 0.285, 1.39]));
      stamps.push(at);
      while (left.length > 13 || at - stamps[0] > 0.298) {
        stamps.shift();
        left.shift();
        right.shift();
      }
    }
    if (left.length < 2) return;
    const trail = new Mesh();
    const w = p.lifting ? 0.048 : 0.022;
    for (const strip of [left, right])
      track(trail, strip, p.lifting ? colors.cyan : colors.white, w, cam.eye);
    ribbon(trail, p.lifting ? 0.8 : 0.49);
  }
  function ribbon(trail: Mesh, alpha: number) {
    // 两组尾迹顺序提交，复用一份每帧最多 24 个四边形的暂存区。
    if (!trail.index.length || trail.index.length * 12 > scratch.length) return;
    let i = 0;
    for (const j of trail.index) {
      for (let k = 0; k < 12; k++) scratch[i++] = trail.data[j * 12 + k];
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, stream.id);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, scratch);
    stream.count = i / 12;
    model(stream, identity, unit, alpha);
  }
  function drawGuides(f: Frame, cam: Camera) {
    if (f.preview || f.photo || f.run.result) return;
    const run = f.run;
    const course = run.route === 'free' ? undefined : c.routes[run.route];
    const ring = course?.rings[run.leg];
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    if (f.shadow) {
      const { at, heading, pitch, bank, alpha, tail } = f.shadow;
      const distance = Math.hypot(...sub(cam.eye, at));
      if (distance > 3) {
        if (tail.length > 1) {
          const fade = new Mesh();
          track(fade, tail, colors.mint, Math.min(0.54, 0.073 + distance * 0.0025), cam.eye);
          ribbon(fade, alpha * 0.8);
        }
        model(shadeWing, pose(at, heading, pitch + 0.045, -bank * 0.87), unit, alpha);
      }
    }
    if (f.glow > 0 && !f.opts.steady && f.lens !== 'nose') {
      const q = 1 - f.glow;
      const spread = 0.33 + 2.81 * Math.sqrt(q);
      const at = position(f.run.plane);
      at[1] -= q * q * 2.65;
      model(
        flakes,
        pose(at, f.run.plane.heading, f.run.plane.pitch, 0.36 * q),
        [spread, spread, spread * 0.66],
        f.glow * 0.914,
      );
    }
    if (f.opts.guides)
      for (const [x, z, r, y] of c.thermals) {
        const dx = cam.eye[0] - x,
          dz = cam.eye[2] - z;
        const dist = Math.hypot(dx, dz);
        if (dist < 702) {
          const floating = Math.sin(f.time * 0.73 + x) * 4.5;
          model(thermal, pose([x, 1 + floating, z], f.time * 0.63), [r, y, r], 0.34 * (1 - dist / 820));
        }
      }
    if (f.sight && run.route === 'free') {
      const p = f.sight.point;
      const delta = sub(p, cam.eye);
      const r = Math.max(f.sight.radius, Math.hypot(...delta) * 0.052);
      const pitch = Math.atan2(delta[1], Math.hypot(delta[0], delta[2]));
      const a = bearing(cam.eye, p);
      model(sign, pose(p, a, pitch), [r, r, r], 0.91);
    }
    if (course && ring) {
      const previous = run.leg ? course.rings[run.leg - 1] : course.start;
      const a = bearing(previous, ring),
        r = ring[3],
        p = coord(ring);
      const m = pose(p, a);
      const nextRing = course.rings[run.leg + 1];
      if (nextRing && f.opts.guides) {
        const rad = nextRing[3];
        model(next, pose(coord(nextRing), bearing(ring, nextRing)), [rad, rad, rad], 0.39);
        const delta = sub(coord(nextRing), p);
        for (let j = 0; j < 7; j++) {
          const u = (f.time * 0.14 + j / 7) % 1;
          const pt = add(p, scale(delta, 0.1 + u * 0.84));
          const size = 1.29 + 0.25 * Math.sin(f.time * 3 + j);
          model(dot, pose(pt), [size, size, size], 0.69);
        }
      }
      const t = r * (1.025 + 0.042 * Math.sin(f.time * 2.78));
      model(bloom, m, [t, t, t], 0.29);
      model(active, m, [r, r, r]);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    if (ring) return project(cam.vp, coord(ring));
    if (f.sight && run.route === 'free') return project(cam.vp, f.sight.point);
  }

  return (f: Frame, cam: Camera, level: number) => {
    const w = gl.drawingBufferWidth,
      h = gl.drawingBufferHeight;
    const p = f.run.plane;
    gl.enable(gl.DEPTH_TEST);
    grade = level;
    const output = scalePicture.select(level);
    const factor = output ? pictureScale(level, w, h) : 1;
    shade(f);
    d.useTex(0, skyMap);
    d.useTex(1, shadow?.texture ?? noise);
    d.useTex(2, noise);
    const nearShore = Math.abs(cam.eye[0] - shores(cam.eye[2])[0]) < 1500;
    const mirror = nearShore;
    const interval = f.preview ? 0.216 : level >= 2 ? 0.087 : 0.026;
    const tint = lighting[f.sky].mist;
    if (mirror && (prior < 0 || f.time - prior >= interval || mirrorSnap !== f.snap)) {
      d.useTex(3, null);
      d.targetView(reflected);
      gl.clearColor(tint[0], tint[1], tint[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      drawCity(f, cam, true);
      scalePicture.discard();
      prior = f.time;
      mirrorSnap = f.snap;
    }
    scalePicture.begin(output);
    gl.clearColor(tint[0], tint[1], tint[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    drawCity(f, cam, false);
    d.useTex(3, reflected.texture);
    constants(water, f, cam);
    water.pair('canvas', Math.round(w * factor), Math.round(h * factor));
    water.set('hasMirror', mirror ? 1 : 0);
    water.vec('hullA', surfaceBoat(f.time, 2));
    water.vec('hullB', surfaceBoat(f.time, 3));
    d.draw(built.river);
    drawSky(f, cam);
    city.use();
    const target = drawGuides(f, cam);
    if (f.preview && cam.aspect >= 1.03) {
      const angle = Math.atan2(cam.forward[0], -cam.forward[2]);
      const free = f.run.route === 'free';
      const k = 8.12;
      const half = Math.tan(cam.fov * 0.5) * k;
      const x = (free ? 0.108 : 0.284) * half * cam.aspect;
      const y = half * (-0.466 + 0.028 * Math.sin(f.time * 1.34));
      const center = add(
        add(cam.eye, scale(cam.forward, k)),
        add(scale(cam.right, x), scale(cam.vertical, y)),
      );
      const size = Math.min(0.988, cam.aspect * (free ? 0.32 : 0.462));
      model(
        planes[f.opts.skin],
        pose(
          center,
          angle + 0.736 + 0.086 * Math.sin(f.time * 0.77),
          0.209,
          -0.377 + 0.066 * Math.sin(f.time * 1.11),
        ),
        [size, size, size],
      );
    } else if (!f.preview && f.lens !== 'nose' && (!f.photo || f.photo.wing)) {
      const modelMatrix = pose(position(p), p.heading, p.pitch + 0.045 + p.draft * 0.008, -p.bank * 0.87);
      gl.enable(gl.BLEND);
      gl.depthMask(false);
      wake(f, cam, modelMatrix);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      if (cam.near > 2.5) model(planes[f.opts.skin], modelMatrix);
    }
    scalePicture.finish(output);
    return target;
  };
}
