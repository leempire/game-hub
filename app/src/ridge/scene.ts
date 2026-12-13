import type { Device, MapSource, Program } from '../cape/gl';
import { identity, type Mat } from '../cape/space';
import { camera, lightCamera, sunlight, type Frame, type Quality } from './view';
import { landMap, mountains, breeze, frustum, type Visible } from './terrain';
import type { Valley } from './world';
import { places, boulders } from './places';
import { animalModel, animalRig } from './animals';
import { ranger, stride } from './ranger';
import { forest } from './forest';
import * as shader from './shaders';

export const ids = {
  crag: require('../../assets/ridge/rock_face_04_diff_1k.jpg'),
  cragNormal: require('../../assets/ridge/rock_face_04_nor_gl_1k.jpg'),
  grass: require('../../assets/ridge/grass_ground_diff_1k.jpg'),
  pathTex: require('../../assets/ridge/rocky_trail_diff_1k.jpg'),
  snow: require('../../assets/ridge/snow_02_diff_1k.jpg'),
  bark: require('../../assets/ridge/pine_bark_diff_1k.jpg'),
  needle: require('../../assets/ridge/fir_tree_01_twig_diff_1k.jpg'),
  needleAlpha: require('../../assets/ridge/fir_tree_01_twig_alpha_1k.jpg'),
  trees: require('../../assets/ridge/spruces.png'),
  flora: require('../../assets/ridge/flora.png'),
  clouds: require('../../assets/cape/clouds.jpg'),
};
export type Textures = Record<keyof typeof ids, MapSource>;

export async function createScene(
  device: Device,
  v: Valley,
  images: Textures,
  quality: Quality,
  progress: (n: number) => Promise<void>,
) {
  const gl = device.gl,
    high = quality === 'high';
  const sun = sunlight;
  const size = high ? 1536 : 768;
  const shadowMap = device.target(size, size, true);
  const mirror = device.target(high ? 768 : 384, high ? 432 : 216);
  const maps = {
    ...Object.fromEntries(
      Object.entries(images).map(([key, source]) => [
        key,
        device.texture(source, 0, 0, !['trees', 'flora', 'needle', 'needleAlpha'].includes(key)),
      ]),
    ),
    map: device.texture(landMap(v), v.side, v.side, false),
    noiseTex: device.texture(breeze(), 256, 256),
    shadowMap: shadowMap.texture,
    image: mirror.texture,
  };
  const entries = Object.entries(maps);
  const units = Object.fromEntries(entries.map(([k], i) => [k, i]));
  const program = (a: string, b: string) => {
    const p = device.program(a, b);
    p.samplers(units);
    p.pair('region', v.side * v.step, v.step * v.half);
    p.set('pixel', 1 / size);
    return p;
  };
  await progress(36);
  const sky = program(shader.skyV, shader.skyF);
  const ground = program(shader.landV, shader.landF);
  const terrainShadow = program(shader.landV, shader.shadowF);
  const leaves = program(shader.plantV, shader.plantF),
    treeShadow = program(shader.plantV, shader.plantShadowF);
  const figure = program(shader.figureV, shader.figureF),
    figureShadow = program(shader.figureV, shader.shadowF);
  const water = program(shader.waterV, shader.waterF);
  const quad = device.buffer(new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), [2]);
  await progress(54);
  const hills = mountains(device, v);
  await progress(72);
  const trees = forest(device, v, high);
  await progress(81);
  const buildings = places(device, v);
  await progress(85);
  const rocks = boulders(device, v);
  const hiker = ranger().upload(device);
  const species = v.data.species.map((_, kind) => animalModel(kind).upload(device));
  const doe = animalModel(0, true).upload(device);
  await progress(92);
  const bind = () => entries.forEach(([, map], i) => device.useTex(i, map));
  return (frame: Frame) => {
    const width = gl.drawingBufferWidth,
      height = gl.drawingBufferHeight;
    const { trip: p, shot } = frame;
    const aspect = shot?.aspect ?? width / height;
    const { main, mirror: reflection, hide } = camera(v, frame, aspect);
    const time = frame.clock;
    const light = lightCamera(main.eye, main.dir, sun, quality);
    const shadowVisible: Visible = (x, y, z, r) =>
      Math.hypot(x - light.origin[0], y - light.origin[1], z - light.origin[2]) <= light.radius + r;
    const fr = (cam: typeof main) => frustum(cam.eye, cam.dir, cam.cone);
    const mainVisible = fr(main),
      reflectVisible = fr(reflection);
    const clear = () => {
      gl.clearColor(1, 1, 1, 1);
      gl.clearDepth(1);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    };
    let vp: Mat = light.vp;
    let eye = main.eye,
      reflected = false;
    function activate(program: Program) {
      program.use();
      program.matrix('vp', vp);
      program.matrix('lightVP', light.vp);
      program.vec('eye', eye);
      program.vec('sun', sun);
      program.set('time', time);
      program.set('mirror', reflected ? 1 : 0);
    }
    const plants = (shadow: boolean) => {
      const program = shadow ? treeShadow : leaves;
      activate(program);
      program.vec('visitor', main.eye);
      program.set('range', trees.range);
      trees.draw(reflected, shadow);
    };
    const bones = stride(v, frame);
    const animals = v.data.herds.flatMap((herd) => {
      const tick = shot?.tick ?? p.tick;
      const {
        pos: [x, y, z],
        kind,
        size,
      } = v.animal(herd, tick);
      if (Math.hypot(x - main.eye[0], z - main.eye[2]) > v.rules.reach + 42) return [];
      return [
        { x, y, z, shape: kind === 0 && size < 0.9 ? doe : species[kind], pose: animalRig(v, herd, tick) },
      ];
    });
    const figures = (shadow: boolean, visible: Visible) => {
      const program = shadow ? figureShadow : figure;
      activate(program);
      program.matrix('bones[0]', identity);
      buildings(visible);
      rocks(visible, main.eye);
      if (!hide) {
        program.matrix('bones[0]', bones);
        device.draw(hiker);
      }
      for (const a of animals)
        if (visible(a.x, a.y, a.z, 3)) {
          program.matrix('bones[0]', a.pose);
          device.draw(a.shape);
        }
    };
    trees.update(main.eye);
    bind();
    device.useTex(units.shadowMap, null);
    device.targetView(shadowMap);
    clear();
    activate(terrainShadow);
    hills.draw(shadowVisible);
    figures(true, shadowVisible);
    plants(true);
    device.useTex(units.shadowMap, maps.shadowMap);
    const waterInFrame = mainVisible(0, 0, 0, 204);
    const aspectWidth = Math.min(width, Math.round(height * aspect)),
      aspectHeight = Math.min(height, Math.round(width / aspect));
    function draw(cam: typeof main, visible: Visible, reflect: boolean) {
      vp = cam.vp;
      eye = cam.eye;
      reflected = reflect;
      device.targetView(reflect ? mirror : undefined);
      clear();
      if (!reflect && shot)
        gl.viewport(
          Math.floor((width - aspectWidth) / 2),
          Math.floor((height - aspectHeight) / 2),
          aspectWidth,
          aspectHeight,
        );
      activate(sky);
      sky.vec('dir', cam.dir);
      sky.vec('across', cam.across);
      sky.vec('up', cam.up);
      gl.depthMask(false);
      device.draw(quad);
      gl.depthMask(true);
      activate(ground);
      ground.four('contact', p.x, p.y, p.z, hide ? 0 : 1);
      hills.draw(visible);
      figures(false, visible);
      plants(false);
      if (!reflect && waterInFrame) {
        activate(water);
        water.four('wake', p.x, p.z, 0, hide || p.y > 0.12 ? 0 : 1);
        device.draw(quad);
      }
    }
    if (waterInFrame) {
      device.useTex(units.image, null);
      draw(reflection, reflectVisible, true);
      device.useTex(units.image, maps.image);
    }
    draw(main, mainVisible, false);
    gl.bindVertexArray(null);
    return main;
  };
}
