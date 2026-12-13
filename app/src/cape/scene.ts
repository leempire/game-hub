import { gull, coast, buoy, liferaft } from './coast';
import { launch, helmWheel } from './launch';
import { Device, type Maps, type Program, type BufferSet, type Target } from './gl';
import { type Chart, type Hull, type Mark, type Weather, clamp } from './helm';
import type { Mesh } from './mesh';
import * as glsl from './shaders';
import {
  identity,
  add,
  multiply,
  orthographic,
  perspective,
  pose,
  project,
  scale,
  view,
  type V3,
  type Mat,
} from './space';
import { boatPose, camera, light, seabed, waterGrid, waveAt, windRipples, type Lens } from './water';

export interface Frame {
  hull: Hull;
  lens: Lens;
  intro?: boolean;
  time: number;
  weather: Weather;
  mark?: Mark;
  previous?: Mark;
  holding?: boolean;
}
export type Quality = 'high' | 'fast';
interface Piece {
  buffer: BufferSet;
  model: Mat;
}
interface Static extends Piece {
  x: number;
  z: number;
  radius: number;
  range: number;
  name: string;
}
interface Trace {
  x: number;
  z: number;
  s: number;
  c: number;
  time: number;
  power: number;
}

const materials = {
  rock: 0,
  clouds: 1,
  ripples: 2,
  shoreline: 3,
  shadow: 4,
  boatShadow: 5,
  reflections: 6,
  pine: 7,
};
const layout = [3, 3, 3, 1];
const ortho = (origin: V3, sun: V3, radius: number) => {
  const camera = view(add(origin, scale(sun, radius * 1.86)), origin);
  return multiply(orthographic(radius, 0.1, radius * 4), camera.matrix);
};
const near = (o: Static, x: number, z: number, range: number) => Math.hypot(o.x - x, o.z - z) - o.radius < range;

// 用一条随船移动的带状网格记录真实轨迹。转舵后不会把原先的泡沫一起转过去。
class Trail {
  private path: Trace[] = [];
  private vertices = new Float32Array(64 * 2 * 7);
  private buffer: BufferSet;
  constructor(private device: Device) {
    this.buffer = device.buffer(this.vertices, [2, 2, 3], true);
  }
  draw(h: Hull, t: number) {
    const { gl } = this.device;
    const c = Math.cos(h.heading),
      s = Math.sin(h.heading);
    const origin = { x: h.x - 0.48 * s, z: h.z + 0.48 * c, s, c, time: t, power: clamp(h.speed / 9, 0, 1) };
    const prev = this.path[0];
    const shift = prev ? Math.hypot(prev.x - origin.x, prev.z - origin.z) : 0;
    if (shift > 9 || prev?.time > t) this.path.length = 0;
    if (!this.path.length || shift > 1.08 || t - this.path[0].time > 0.47) this.path.unshift(origin);
    if (this.path.length > 63) this.path.length = 63;
    let dist = 0,
      last = origin,
      k = 0;
    for (const item of [origin, ...this.path]) {
      dist += Math.hypot(item.x - last.x, item.z - last.z);
      if (dist > 53 || t - item.time > 6.5) break;
      const width = 1.88 + dist * 0.269;
      const strength = item.power * clamp((6.4 - t + item.time) * 0.61, 0, 1);
      for (const side of [-1, 1]) {
        this.vertices.set([item.x, item.z, item.c * width, item.s * width, side, dist, strength], k);
        k += 7;
      }
      last = item;
    }
    if (k < 42) return;
    // 刚续航或画质重载时轨迹从中途开始，淡出末端，避免平整的截断边缘。
    this.vertices[k - 1] = 0;
    this.vertices[k - 8] = 0;
    this.buffer.count = k / 7;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer.id);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.vertices);
    this.device.draw(this.buffer, gl.TRIANGLE_STRIP);
  }
}

export async function createScene(
  device: Device,
  chart: Chart,
  maps: Maps,
  quality: Quality,
  checkpoint: (value: number) => Promise<void>,
) {
  const { gl } = device;
  const high = quality === 'high';
  await checkpoint(10);
  const program = device.program(glsl.solidV, glsl.solidF);
  const ocean = device.program(glsl.waterV, glsl.waterF);
  const atmosphere = device.program(glsl.skyV, glsl.skyF);
  const wake = device.program(glsl.wakeV, glsl.wakeF);
  const spray = device.program(glsl.sprayV, glsl.sprayF);
  const depth = device.program(glsl.shadowV, glsl.shadowF);
  for (const pass of [program, ocean, atmosphere, wake, depth]) pass.samplers(materials);
  await checkpoint(17);
  const terrain: Static[] = [];
  const upload = (m: Mesh) => device.buffer(m.vertices, layout);
  const rock = device.texture(maps.limestone);
  const sky = device.texture(maps.clouds);
  const leaves = device.texture(maps.pine, 0, 0, false);
  const textureSize = high ? 256 : 128;
  const noise = device.texture(windRipples(textureSize), textureSize, textureSize);
  await checkpoint(30);
  const seaSize = high ? 512 : 256;
  const bathymetry = device.texture(seabed(chart, seaSize), seaSize, seaSize, false);
  const water = device.buffer(waterGrid(high ? 140 : 82), [2]);
  await checkpoint(39);
  const craft = upload(launch()),
    wheel = upload(helmWheel()),
    raft = upload(liferaft());
  const green = upload(buoy(0x009f72)),
    red = upload(buoy(0xe63717));
  const birds = [-0.71, 0, 0.68, 1].map(a => upload(gull(a)));
  const trail = new Trail(device);
  await checkpoint(46);
  const blocks = 1 + chart.islands.length + chart.quays.length;
  for (const { mesh, ...chunk } of coast(chart)) {
    terrain.push({ ...chunk, model: identity, buffer: upload(mesh) });
    if (terrain.length % 4 === 0 || chunk.name === 'village')
      await checkpoint(46 + Math.floor((47 * terrain.length) / blocks));
  }
  await checkpoint(94);
  let landDepth: Target | undefined, shipDepth: Target | undefined, mirror: Target | undefined;
  if (high) {
    landDepth = device.target(2048, 2048, true);
    shipDepth = device.target(512, 512, true);
    mirror = device.target(816, 460);
  }
  device.useTex(0, rock);
  device.useTex(1, sky);
  device.useTex(2, noise);
  device.useTex(3, bathymetry);
  // 不允许同一次绘制把当前输出目标同时作为采样纹理。
  device.useTex(4, landDepth?.texture ?? rock);
  device.useTex(5, shipDepth?.texture ?? rock);
  device.useTex(6, mirror?.texture ?? rock);
  device.useTex(7, leaves);
  gl.disable(gl.CULL_FACE);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  let sunView: Mat = identity,
    boatView: Mat = identity;
  let last: { x: number; z: number; weather: Weather } | undefined;

  function draw(p: Program, items: Piece[]) {
    for (const item of items) {
      p.matrix('model', item.model);
      device.draw(item.buffer);
    }
  }
  function shadow(target: Target, projection: Mat, collection: Piece[]) {
    device.targetView(target);
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    depth.use();
    depth.matrix('projection', projection);
    draw(depth, collection);
  }
  function pass(p: Program, vp: Mat, eye: V3, weather: Weather, t: number) {
    const lightSource = light[weather];
    p.use();
    p.matrix('vp', vp);
    p.vec('eye', eye);
    p.vec('sun', lightSource.sun);
    p.vec('haze', lightSource.haze);
    p.set('time', t);
    p.set('dusk', Number(weather === 'sunset'));
    p.set('mist', Number(weather === 'haze'));
    p.set('fog', lightSource.fog);
    p.set('force', lightSource.force);
    p.matrix('sunView', sunView);
    p.matrix('boatView', boatView);
    p.set('shadowStep', landDepth ? 1 / landDepth.width : 0);
  }
  function render({ hull: h, time: t, lens, weather, mark, previous, holding, intro }: Frame) {
    const { x, z, heading: a } = h;
    const { sun, force } = light[weather];
    const aspect = gl.drawingBufferWidth / gl.drawingBufferHeight;
    const cam = camera(h, lens, t, force, aspect, chart);
    const eye = cam.eye;
    const projection = perspective(cam.fov, aspect);
    const shift = intro && aspect > 1.08 ? clamp(0.64 / aspect, 0.284, 0.47) : 0;
    const lift = intro ? (aspect <= 1.08 ? 0.36 : 0.129) : 0;
    projection[8] = -shift;
    projection[9] = -lift;
    const vp = multiply(projection, cam.matrix);
    const shipPose = boatPose(h, t, force, lens.mode === 'deck' && lens.steady);
    const ship = [
      { buffer: craft, model: shipPose },
      { buffer: wheel, model: multiply(shipPose, pose([0.29, 1.33, 0.42], 0, -0.39, -h.rudder * 2.21)) },
    ];
    if (landDepth && shipDepth) {
      if (!last || last.weather !== weather || Math.hypot(last.x - x, last.z - z) > 40) {
        last = { x, z, weather };
        sunView = ortho([x, 0, z], sun, 133);
        shadow(
          landDepth,
          sunView,
          terrain.filter(o => o.name !== 'peaks' && near(o, x, z, 245)),
        );
      }
      boatView = ortho([x, 1, z], sun, 6.2);
      shadow(shipDepth, boatView, ship);
    }
    const floating: Piece[] = [];
    if (mark) {
      const start = previous ?? chart.start;
      const angle = Math.atan2(mark.x - start.x, start.z - mark.z);
      for (const dir of [-1, 1]) {
        const px = mark.x + dir * mark.radius * Math.cos(angle),
          pz = mark.z + dir * mark.radius * Math.sin(angle);
        floating.push({
          buffer: dir > 0 ? green : red,
          model: pose([px, waveAt(px, pz, t, force), pz], 0, Math.sin(t * 2) * 0.049),
        });
      }
      if (mark.kind === 'rescue') {
        floating.push({
          buffer: raft,
          model: pose([mark.x, waveAt(mark.x, mark.z, t, force), mark.z], 0, Math.cos(t) * 0.11),
        });
      }
    }
    for (let i = 0; i < 7; i++) {
      const theta = i * 0.77 + t * (0.18 + i * 0.008);
      const pos: V3 = [
        -6 + Math.sin(theta) * (39 + i * 4.96),
        14 + i * 1.13 + Math.sin(theta * 2) * 2,
        69 + Math.cos(theta) * 38 - i * 19,
      ];
      const flap = Math.sin(t * 5.6 + i * 2.32);
      floating.push({
        buffer: birds[Math.round((flap + 1) * 1.5)],
        model: pose(pos, Math.PI / 2 - theta, 0, 0.25),
      });
    }
    const visible = terrain.filter(o => {
      const d = Math.hypot(o.x - eye[0], o.z - eye[2]);
      return d <= o.range + o.radius && (o.x - eye[0]) * cam.back[0] + (o.z - eye[2]) * cam.back[2] < o.radius + 22;
    });
    // 靠泊船只的平面碰撞边界固定在系缆位置，仅随局部水面升沉和横摇。
    for (const item of visible) {
      if (item.name !== 'yacht' && item.name !== 'trawler') continue;
      const lift = waveAt(item.x, item.z, t, force) * 0.71;
      const roll = Math.sin(t * 1.519 + item.x) * 0.017 * force;
      item.model = multiply(pose([item.x, lift, item.z], 0, 0, roll), pose([-item.x, 0, -item.z]));
    }
    if (mirror) {
      device.targetView(mirror);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      pass(program, vp, eye, weather, t);
      program.set('mirror', -1);
      program.set('detail', 0);
      draw(
        program,
        visible.filter(o => o.name !== 'peaks' && near(o, x, z, 254)),
      );
      draw(program, ship);
      draw(program, floating);
    }
    device.targetView();
    gl.clearColor(0.51, 0.721, 0.823, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(null);
    pass(atmosphere, vp, eye, weather, t);
    const f = Math.tan(cam.fov / 2);
    atmosphere.vec('rightRay', scale(cam.right, aspect * f));
    atmosphere.vec('upRay', scale(cam.vertical, f));
    atmosphere.vec(
      'dir',
      add(scale(cam.back, -1), add(scale(cam.right, -shift * aspect * f), scale(cam.vertical, -lift * f))),
    );
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    pass(program, vp, eye, weather, t);
    program.set('mirror', 1);
    program.set('detail', 1);
    program.pair('readings', clamp(Math.abs(h.speed) / 17, 0, 1), 0.049 + Math.abs(h.power) * 0.899);
    program.four('boat', x, z, Math.sin(a), Math.cos(a));
    program.set('coast', chart.boat.coast);
    program.four('goal', mark?.x ?? 0, mark?.z ?? 0, mark ? 1 : 0, 0);
    draw(program, ship);
    draw(program, visible);
    draw(program, floating);
    pass(ocean, vp, eye, weather, t);
    ocean.pair('center', Math.round(x / 2) * 2, Math.round(z / 2) * 2);
    ocean.four('boat', x, z, Math.sin(a), Math.cos(a));
    ocean.four('mark', mark?.x ?? 0, mark?.z ?? 0, mark?.hold ? mark.radius : 0, Number(!!holding));
    ocean.set('travel', clamp(Math.abs(h.speed) / 9, 0, 1));
    ocean.set('coast', chart.boat.coast);
    ocean.set('reflectStrength', Number(!!mirror));
    device.draw(water);
    wake.use();
    wake.matrix('vp', vp);
    wake.set('force', force);
    wake.set('time', t);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    trail.draw(h, t);
    if (h.speed > 3) {
      gl.bindVertexArray(null);
      spray.use();
      spray.matrix('vp', vp);
      spray.set('time', t);
      spray.set('force', force);
      spray.four('boat', x, z, Math.sin(a), Math.cos(a));
      spray.pair('travel', h.speed, (gl.drawingBufferHeight * 0.5) / f);
      gl.drawArrays(gl.POINTS, 0, high ? 568 : 214);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    return mark ? project(vp, [mark.x, 2.7, mark.z]) : undefined;
  }
  return render;
}
