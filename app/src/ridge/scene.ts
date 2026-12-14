import type { Device, MapSource, Program, BufferSet, Target } from '../cape/gl';
import { identity, norm, dot, sub, type Mat, type V3 } from '../cape/space';
import { camera, lightCamera, sunlight, type Frame, type Quality } from './view';
import { landMap, mountains, waterways, breeze, skyline } from './terrain';
import { frustum, type Visible } from './clip';
import type { Valley } from './world';
import { cascade, streamV, streamF } from './cascade';
import { places, boulders } from './places';
import { animalModel, animalRig } from './animals';
import { ranger, stride } from './ranger';
import { twigs } from './twigs';
import { forest } from './forest';
import { groundcover, groundV, groundF } from './groundcover';
import * as shader from './shaders';
import { strata } from './strata';
import { canopies, paintFloor, woodland, woodlandV, woodlandF } from './woodland';
import { bedrockV, bedrockF } from './geology';
import { auxiliaryScale } from './budget';
import { resolution } from './resolve';
import { riverF, mirrorWeight } from './ripples';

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
export type Textures = Record<
  Exclude<keyof typeof ids, 'snow' | 'needle' | 'needleAlpha'>,
  MapSource
> & {
  needle?: MapSource;
  needleAlpha?: MapSource;
  snow?: MapSource;
  coat?: MapSource;
  grain?: MapSource;
  bedrock?: MapSource;
  underwood?: MapSource;
};

// 只为当前地貌解码一组材质，最重的区域也保持在 16 个纹理单元内。
export function localArt(v: Valley) {
  const { area, vista } = v.data;
  const trees =
    area === 'guilin' || area === 'dunhuang'
      ? require('../../assets/ridge_trips/grove.webp')
      : ids.trees;
  if (!vista) return { ...ids, trees };
  const bedrock =
    area === 'guilin' || area === 'wuling'
      ? require('../../assets/ridge_trips/scarp.webp')
      : area === 'dunhuang'
        ? require('../../assets/ridge_trips/aeolian.webp')
        : require('../../assets/ridge_trips/erratic.webp');
  const { snow, needle, needleAlpha, ...common } = ids;
  const broad = area === 'guilin' || area === 'dunhuang';
  return {
    ...common,
    ...(broad ? {} : { needle, needleAlpha }),
    trees,
    bedrock,
    ...(area === 'yamdrok' ? {} : { underwood: require('../../assets/ridge_trips/underwood.webp') }),
  };
}
export interface Actor {
  x: number;
  y: number;
  z: number;
  radius: number;
  shape: BufferSet;
  pose: Mat;
  // 近处角色可省去倒影，在主要镜头和光照中保持相同位置。
  reflect?: boolean;
  marked?: boolean;
  // 远处薄片、发光微粒等可以省略投影，近处高面数角色可复用低精模型。
  shadow?: BufferSet | false;
}
export interface LandscapeArt {
  label: string;
  textures?: Partial<Record<keyof typeof ids | 'coat' | 'grain', number>>;
  sun?: V3;
  autumn?: boolean;
  frost?: boolean;
  plateau?: boolean;
  diurnal?: boolean;
  lake?: boolean;
  meadow?: (x: number, z: number) => boolean;
  cast: (device: Device, v: Valley, high: boolean) => (frame: Frame, eye: V3, hide: boolean) => Actor[];
  // 大片动态地物可合批绘制，和地形共用深度、光照、相机。
  atmosphere?: (device: Device, high: boolean) => (vp: Mat, eye: V3, across: V3, frame: Frame) => void;
  field?: (
    device: Device,
    v: Valley,
    high: boolean,
    units: Record<string, number>,
  ) => (vp: Mat, eye: V3, frame: Frame, visible: Visible, sun: V3, light: Mat, area: number) => void;
}

function hikers(device: Device, v: Valley): ReturnType<LandscapeArt['cast']> {
  const hiker = ranger().upload(device);
  const jackets = new Map([[0, hiker]]);
  const species = v.data.species.map((animal, kind) => animalModel(animal.model ?? kind).upload(device));
  const doe = animalModel(0, true).upload(device);
  return (frame, eye, hide) => {
    const actors: Actor[] = [];
    const p = frame.trip;
    const tick = frame.shot?.tick ?? p.tick;
    const crew = frame.shot ? frame.shot.actors : frame.crew;
    if (crew) {
      for (const actor of crew) {
        const self = !frame.shot && actor.id === frame.self;
        const { x, y, z, seat } = actor;
        if ((self && hide) || Math.hypot(x - eye[0], z - eye[2]) > v.rules.reach + 42) continue;
        let shape = jackets.get(seat);
        if (!shape) {
          shape = ranger(seat).upload(device);
          jackets.set(seat, shape);
        }
        const face = frame.group && !frame.shot && !hide;
        const heading = face ? Math.atan2(eye[0] - x, z - eye[2]) : self ? frame.heading : actor.yaw;
        const pose = stride(v, {
          ...frame,
          trip: { ...actor, tick },
          speed: face ? 0 : actor.speed,
          heading,
          gesture: actor.pose,
          lens:
            self && !face
              ? frame.lens
              : {
                  ...frame.lens,
                  yaw: heading,
                  pitch:
                    face || frame.shot?.group
                      ? Math.min(
                          2.3,
                          Math.max(
                            -1.25,
                            3.25 * Math.atan2(eye[1] - y - 1.6, Math.hypot(x - eye[0], z - eye[2])),
                          ),
                        )
                      : 0,
                },
        });
        actors.push({ x, y: y + 1, z, radius: 2, shape, pose });
      }
    } else if (!hide) {
      actors.push({ x: p.x, y: p.y + 1, z: p.z, radius: 2, shape: hiker, pose: stride(v, frame) });
    }
    for (const herd of v.data.herds) {
      const {
        pos: [x, y, z],
        kind,
        size,
      } = v.animal(herd, tick);
      if (Math.hypot(x - eye[0], z - eye[2]) > v.rules.reach + 42) continue;
      actors.push({
        x,
        y,
        z,
        radius: 3,
        shape: (v.data.species[kind].model ?? kind) === 0 && size < 0.9 ? doe : species[kind],
        pose: animalRig(v, herd, tick),
      });
    }
    return actors;
  };
}

export async function createScene(
  device: Device,
  v: Valley,
  images: Textures,
  quality: Quality,
  progress: (n: number) => Promise<void>,
  art?: LandscapeArt,
  grouped = false,
) {
  const gl = device.gl,
    high = quality === 'high';
  const area = v.data.area;
  const vista = skyline(v.data.vista, v.side);
  const grove = area === 'guilin' || area === 'dunhuang';
  const midday =
    art?.sun ??
    v.data.vista?.sun ??
    (area === 'dunhuang'
      ? norm([-0.89, 0.43, 0.24])
      : area === 'wuling'
        ? norm([0.75, 0.65, 0.16])
        : area === 'yamdrok'
          ? norm([-0.5, 0.71, 0.43])
          : sunlight);
  // 只为当前区域编译相应材质，其他复用渲染器的游戏不引入区域分支。
  const climate: Record<string, string> = {
    guilin: 'KARST',
    wuling: 'PILLARS',
    dunhuang: 'OASIS',
    yamdrok: 'TIBET',
    kanas: 'ALTAI',
  };
  const zone = area && climate[area];
  const meadow =
    area === 'dunhuang'
      ? (x: number, z: number) => v.height(x, z) < 3.2 && z < 82 && z > -95 && Math.abs(x) < 165
      : area === 'yamdrok'
        ? (x: number, z: number) => Math.cos(x * 0.29 + z * 0.17) > -0.22
        : undefined;
  const size = art?.lake ? (high ? 768 : 384) : high ? 1280 : 640;
  const shadowMap = device.target(size, size, true);
  const mirror = device.target(high ? 640 : 320, high ? 360 : 180);
  if (vista) await progress(29);
  const shape = strata(v);
  const woods = woodland(v, shape);
  const floor = landMap(v, vista);
  paintFloor(woods, floor, v, midday);
  if (vista) await progress(33);
  const maps = {
    ...Object.fromEntries(
      Object.entries(images).map(([key, source]) => [
        key,
        device.texture(
          source,
          0,
          0,
          !['trees', 'underwood', 'flora', 'needle', 'needleAlpha', 'grain'].includes(key),
        ),
      ]),
    ),
    ...(vista && grove ? { fronds: device.texture(twigs(), 0, 0, false) } : {}),
    map: device.texture(floor, v.side, v.side, false),
    noiseTex: device.texture(breeze(), 256, 256),
    shadowMap: shadowMap.texture,
    image: mirror.texture,
  };
  const entries = Object.entries(maps);
  const units = Object.fromEntries(entries.map(([k], i) => [k, i]));
  const program = (a: string, b: string) => {
    const flags =
      (vista ? '#define VISTA\n' : '') +
      (vista && grove ? '#define GROVE\n' : '') +
      (grouped ? '#define TRIP_PARTY\n' : '') +
      (zone ? '#define ' + zone + '\n' : '') +
      (art?.frost ? '#define FROST\n' : '') +
      (art?.lake ? '#define LAKE\n' : '') +
      (art?.diurnal ? '#define TWILIGHT\n' : '');
    const define = (source: string, fragment = false) =>
      source.replace(
        shader.head,
        shader.head + flags + (vista && fragment ? '#define PIXEL_SKY\n' : ''),
      );
    const p = device.program(define(a), define(b, true));
    p.samplers(units);
    p.pair('region', v.side * v.step, v.step * v.half);
    p.set('pixel', 1 / size);
    p.set('useCoat', images.coat ? 1 : 0);
    p.set('plateau', art?.plateau ? 1 : 0);
    p.set('autumn', art?.autumn ? 1 : 0);
    p.set('broadleaf', art?.autumn || grove ? 1 : 0);
    return p;
  };
  await progress(36);
  const sky = program(shader.skyV, shader.skyF);
  // 主视角地表在水面以上始终不透明，保留移动 GPU 的提前深度测试。
  const surface = vista ? bedrockF : shader.landF;
  const terrainV = vista ? bedrockV : shader.landV;
  const clipped = program(terrainV, surface);
  const solid = program(terrainV, surface.replace(shader.head, shader.head + '#define LAND_OPAQUE\n'));
  const terrainShadow = program(terrainV, shader.shadowF);
  const groveProgram = woods ? program(woodlandV, woodlandF) : undefined;
  const leaves = program(shader.plantV, shader.plantF),
    treeShadow = program(shader.plantV, shader.plantShadowF);
  const figure = program(shader.figureV, shader.figureF),
    figureShadow = program(shader.figureV, shader.shadowF);
  const water = program(shader.waterV, vista ? riverF : shader.waterF);
  const quad = device.buffer(new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), [2]);
  const scale = resolution(device, quad, art ? 16 : 24);
  await progress(54);
  const hills = mountains(device, v, vista, shape);
  const lake = waterways(device, v);
  await progress(72);
  const verge = vista
    ? { program: program(groundV, groundF), surface: groundcover(device, v, high) }
    : undefined;
  const upper = canopies(device, woods);
  const trees = forest(
    device,
    v,
    high,
    art?.autumn || grove,
    art?.frost ? (x, z) => v.ground(x, z) < 34 : (art?.meadow ?? meadow),
    art?.plateau,
  );
  await progress(81);
  const falls =
    !art && (!area || area === 'songhu')
      ? { mesh: cascade(device), program: program(streamV, streamF) }
      : undefined;
  const buildings = art ? null : places(device, v);
  await progress(85);
  const rocks = boulders(device, v);
  const cast = (art?.cast ?? hikers)(device, v, high);
  const field = art?.field?.(device, v, high, units);
  const atmosphere = art?.atmosphere?.(device, high);
  await progress(92);
  // 场景创建时绑定一次。分辨率缓冲与上采样只会占用 0 号槽位。
  // 阴影和倒影的槽位在各自写入后立即恢复。
  entries.forEach(([, map], i) => device.useTex(i, map));
  let previous:
    | {
        sun: V3;
        eye: V3;
        dir: V3;
        vp: Mat;
        aspect: number;
        cone: number;
        time: number;
        area: number;
        shot?: number;
      }
    | undefined;
  return (frame: Frame, step = 0, print?: Target) => {
    const level = frame.shot || (frame.photo && !art) ? 0 : step;
    const output = print ? undefined : scale.select(level);
    // 仅使用原缓冲的左下区域，渲染档位变化时不分配新显存。
    const area = auxiliaryScale(level);
    const shadowEdge = Math.round(size * area);
    const shadowArea = shadowEdge / size;
    const width = print?.width ?? gl.drawingBufferWidth,
      height = print?.height ?? gl.drawingBufferHeight;
    const { trip: p, shot } = frame;
    const sun = frame.light?.sun ?? midday;
    const aspect = shot?.aspect ?? width / height;
    const { main, mirror: reflection, hide } = camera(v, frame, aspect);
    const time = frame.clock;
    const submerged = !!frame.submerged;
    const light = lightCamera(main.eye, main.dir, sun, quality, art?.lake ? 0.55 : 1);
    const inShadow = frustum(light.vp);
    const shadowVisible: Visible = (x, y, z, r, dx, dy, dz) =>
      (x - light.origin[0]) ** 2 + (y - light.origin[1]) ** 2 + (z - light.origin[2]) ** 2 <=
        (light.radius + r) ** 2 && inShadow(x, y, z, r, dx, dy, dz);
    const view = frustum(main.vp);
    const mainVisible: Visible = submerged
      ? (x, y, z, r, dx, dy, dz) =>
          y < r &&
          (x - main.eye[0]) ** 2 + (z - main.eye[2]) ** 2 < (63 + r) ** 2 &&
          view(x, y, z, r, dx, dy, dz)
      : view;
    const clear = (border = false) => {
      // 只给照片画幅之外留深底色。阴影纹理仍以最远深度清屏。
      if (border) gl.clearColor(0.031, 0.065, 0.066, 1);
      else gl.clearColor(1, 1, 1, 1);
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
      if (vista) program.vec('observer', main.eye);
      program.vec('sun', sun);
      if (frame.light) program.vec('tint', frame.light.tint);
      program.set('time', time);
      program.set('shadowArea', shadowArea);
      program.set('mirror', reflected ? 1 : 0);
    }
    const plants = (shadow: boolean, visible: Visible) => {
      if (!shadow && upper && groveProgram) {
        activate(groveProgram);
        groveProgram.vec('visitor', main.eye);
        groveProgram.set('range', trees.range);
        upper(visible);
      }
      const program = shadow ? treeShadow : leaves;
      activate(program);
      program.vec('visitor', main.eye);
      program.set('range', trees.range);
      trees.draw(reflected, shadow, visible, main.eye);
    };
    const actors = cast(frame, main.eye, hide);
    const airborne =
      !!art?.plateau && main.eye[1] - v.ground(main.eye[0], main.eye[2]) > light.radius + 22;
    const figures = (shadow: boolean, visible: Visible) => {
      const program = shadow ? figureShadow : figure;
      activate(program);
      program.matrix('bones[0]', identity);
      if (!shadow || !airborne) {
        buildings?.(visible);
        rocks(visible, main.eye);
      }
      for (const a of actors)
        if (
          (!reflected || a.reflect !== false) &&
          (!shadow || a.shadow !== false) &&
          visible(a.x, a.y, a.z, a.radius)
        ) {
          program.matrix('bones[0]', a.pose);
          if (a.marked && !shadow) program.set('marked', 1);
          device.draw(shadow && a.shadow ? a.shadow : a.shape);
          if (a.marked && !shadow) program.set('marked', 0);
        }
    };
    if (!submerged) trees.update(main.eye);
    device.useTex(0, entries[0][1]);
    device.useTex(units.shadowMap, null);
    device.targetView(shadowMap);
    if (area < 1) gl.viewport(0, 0, shadowEdge, shadowEdge);
    clear();
    if (!airborne) {
      activate(terrainShadow);
      // 碧流湖光线近垂直，水下仍保留礁石和浅滩的阴影。
      hills.draw(
        shadowVisible,
        art?.lake ? light.origin : main.eye,
        art?.lake ? 0.43 : 1,
        submerged ? 'mirror' : undefined,
        art?.lake ? light.radius + 2 : Infinity,
      );
      if (!submerged) plants(true, shadowVisible);
    }
    figures(true, shadowVisible);
    scale.discard();
    device.useTex(units.shadowMap, maps.shadowMap);
    const waterInFrame = !submerged && lake.visible(mainVisible);
    const mirrorMix = vista ? mirrorWeight(main.eye[1]) : 1;
    const aspectWidth = Math.min(width, Math.round(height * aspect)),
      aspectHeight = Math.min(height, Math.round(width / aspect));
    function draw(cam: typeof main, visible: Visible, reflect: boolean) {
      vp = cam.vp;
      eye = cam.eye;
      reflected = reflect;
      if (reflect) {
        device.targetView(mirror);
        if (area < 1)
          gl.viewport(0, 0, Math.round(mirror.width * area), Math.round(mirror.height * area));
      } else if (print) device.targetView(print);
      else scale.begin(output);
      clear(!reflect && !!shot && !art);
      if (!reflect && shot)
        gl.viewport(
          Math.floor((width - aspectWidth) / 2),
          Math.floor((height - aspectHeight) / 2),
          aspectWidth,
          aspectHeight,
        );
      const ground = reflect || submerged ? clipped : solid;
      activate(ground);
      if (grouped) {
        // 照片只使用快门记录，避免把当前所在位置的阴影投到相册里。
        const feet = shot ? shot.actors : frame.crew;
        let count = 0;
        for (const q of feet ?? []) {
          if (
            (!shot && hide && q.id === frame.self) ||
            Math.hypot(q.x - main.eye[0], q.z - main.eye[2]) > 68
          )
            continue;
          ground.four('footprints[' + count + ']', q.x, q.y, q.z, 1);
          if (++count >= 6) break;
        }
        ground.set('footCount', count);
      } else ground.four('contact', p.x, p.y, p.z, hide ? 0 : 1);
      if (art?.lake) {
        hills.draw(
          visible,
          main.eye,
          reflect ? 0.35 : high ? 0.75 : 0.51,
          // 深海里能从水面看见远端海沟，提前剔除深层地块会露出天空。
          reflect ? 'mirror' : submerged ? 'dive' : art.frost ? undefined : 'shore',
          submerged ? 64 : Infinity,
        );
      } else {
        // 瘦长石峰和扭曲河岸在远处也保留轮廓，倒影略降一档。
        const reduced = !!vista && (reflect || !high || level >= 2);
        const detail = zone === 'PILLARS' ? (reduced ? 2.22 : 3.04) : zone ? (reduced ? 1.08 : 1.42) : 1;
        if (vista && !reflect) gl.enable(gl.CULL_FACE);
        hills.draw(
          visible,
          main.eye,
          detail *
            (reflect ? 0.47 : high && !reduced ? Math.min(3, shot?.zoom ?? frame.lens.zoom) * 1.36 : 1),
        );
        if (vista && !reflect) gl.disable(gl.CULL_FACE);
      }
      // 先有地表深度，让天空和水下光束只在露出的天空区域求值。
      activate(sky);
      sky.vec('dir', cam.dir);
      sky.vec('across', cam.across);
      sky.vec('up', cam.up);
      gl.depthMask(false);
      device.draw(quad);
      gl.depthMask(true);
      figures(false, visible);
      if (!reflect && field) field(vp, eye, frame, visible, sun, light.vp, shadowArea);
      if (!submerged) plants(false, visible);
      if (!reflect && verge) {
        activate(verge.program);
        verge.program.set('range', verge.surface.range);
        verge.surface.draw(main.eye, visible);
      }
      if (!reflect && waterInFrame) {
        activate(water);
        water.set('mirrorArea', area);
        if (vista) water.set('mirrorMix', mirrorMix);
        water.matrix('reflectedVP', previous?.vp ?? reflection.vp);
        water.four('wake', p.x, p.z, 0, hide || p.y > 0.12 ? 0 : 1);
        if (art?.lake || vista) {
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        }
        lake.draw();
        if (art?.lake || vista) gl.disable(gl.BLEND);
      }
      if (falls && visible(-231, 16, -39, 22)) {
        activate(falls.program);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        device.draw(falls.mesh);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }
    }
    if (waterInFrame && mirrorMix > 0) {
      // 以记录倒影时的投影矩阵采样，微小位移不会让岸线和水中倒影错开。
      // 镜头大幅转向、切换焦距、回看照片或临水时更频繁地更新。
      const delta = previous ? sub(main.eye, previous.eye) : null;
      const altitude = art?.plateau ? Math.min(4, Math.max(1, main.eye[1] / 35)) : 1;
      const threshold = art?.lake
        ? high
          ? 0.92
          : 1.42
        : main.eye[1] < 2
          ? 0.17
          : altitude * (high ? 0.58 : 0.9);
      // 降档时沿用原有的反射矩阵重投影，转身、切镜和照片始终立即重绘。
      const reuse = 1 / area;
      if (
        !previous ||
        !delta ||
        time < previous.time ||
        dot(sun, previous.sun) < 0.99995 ||
        time - previous.time >
          reuse * (art?.lake ? (high ? 0.138 : 0.218) : Math.min(altitude, 2) * (high ? 0.09 : 0.16)) ||
        previous.area !== area ||
        previous.aspect !== aspect ||
        previous.cone !== main.cone ||
        previous.shot !== shot?.no ||
        dot(delta, delta) > (threshold * reuse) ** 2 ||
        dot(previous.dir, main.dir) < 1 - 0.0009 * reuse
      ) {
        device.useTex(units.image, null);
        draw(reflection, frustum(reflection.vp), true);
        scale.discard();
        device.useTex(units.image, maps.image);
        previous = {
          sun,
          eye: main.eye,
          dir: main.dir,
          vp: reflection.vp,
          aspect,
          area,
          cone: main.cone,
          time,
          shot: shot?.no,
        };
      }
    }
    draw(main, mainVisible, false);
    atmosphere?.(main.vp, main.eye, main.across, frame);
    scale.finish(output);
    gl.bindVertexArray(null);
    return main;
  };
}
