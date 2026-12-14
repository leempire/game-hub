// 将纯 WebGL 模块打成自包含测试脚本，使用游戏自己的 TS 和资源，不启动 Metro。
const path = require('node:path');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '../app');
const ts = createRequire(path.join(root, 'package.json'))('typescript');
const modules = new Map();
function collect(name) {
  if (modules.has(name)) return;
  const source = fs.readFileSync(path.join(root, 'src', name + '.ts'), 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  modules.set(name, '');
  const body = js.replace(/require\(["']([^"']+)["']\)/g, (_, id) => {
    const child = path.posix.join(path.posix.dirname(name), id);
    if (child.startsWith('../assets/')) return JSON.stringify(child.slice(3));
    collect(child);
    return 'require(' + JSON.stringify(child) + ')';
  });
  modules.set(name, JSON.stringify(name) + ':(exports,require)=>{' + body + '\n}');
}

function run(factories) {
  const cache = new Map();
  function require(key) {
    if (cache.has(key)) return cache.get(key);
    const mod = {};
    cache.set(key, mod);
    factories[key](mod, require);
    return mod;
  }
  window.landscape = async ({ game, world, state, quality, count, step = 0, compare = false, phase = 0 }) => {
    const { createScene, localArt } = require('ridge/scene');
    const { Device } = require('cape/gl');
    const eagle = game === 'eagle' || game === 'falcon';
    const otter = game === 'otter' || game === 'dive';
    const leopard = game === 'leopard';
    const ocean = game === 'orca' || game === 'pod';
    const wild = ocean || leopard || game === 'wild' || eagle || otter;
    const farm = game === 'harvest' || game === 'terrace' || game === 'rail';
    const Terrain = farm
      ? require('harvest/farm').Farmland
      : wild
        ? require('wild/sim').Habitat
        : require('ridge/world').Valley;
    const v = new Terrain(world);
    const art = ocean
      ? require('wild/lake').oceanArt
      : leopard
        ? require('wild/art').frostArt
        : otter
          ? require('wild/lake').lakeArt
          : eagle
            ? require('wild/highlands').skyArt
            : farm
              ? require('harvest/art').landscape(v)
              : wild
                ? require('wild/art').wildArt
                : undefined;
    if (farm) v.receive(state);
    const canvas = document.querySelector('canvas');
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: quality === 'high',
      preserveDrawingBuffer: true,
    });
    const maps = Object.fromEntries(
      await Promise.all(
        Object.entries({ ...localArt(v), ...art?.textures }).map(async ([id, url]) => {
          const image = new Image();
          image.src = url;
          await image.decode();
          return [id, image];
        }),
      ),
    );
    // 统计提交给 GL 的缓冲数据总量，包括启动和重传。显存用量还取决于纹理与驱动。
    const alloc = gl.bufferData.bind(gl);
    let submitted = 0;
    gl.bufferData = (target, data, usage) => {
      submitted += typeof data === 'number' ? data : data.byteLength;
      return alloc(target, data, usage);
    };
    const device = new Device(gl);
    const draw = await createScene(device, v, maps, quality, async () => {}, art);
    const pixel = new Uint8Array(4);
    let triangles = 0,
      calls = 0;
    for (const method of ['drawElements', 'drawArrays', 'drawArraysInstanced', 'drawElementsInstanced']) {
      const invoke = gl[method].bind(gl);
      gl[method] = (...args) => {
        calls++;
        const vertices = method.startsWith('drawElements') ? args[1] : args[2];
        const faces =
          args[0] === gl.TRIANGLE_STRIP
            ? Math.max(0, vertices - 2)
            : args[0] === gl.TRIANGLES
              ? vertices / 3
              : 0;
        triangles +=
          faces *
          (method === 'drawElementsInstanced' ? args[4] : method === 'drawArraysInstanced' ? args[3] : 1);
        return invoke(...args);
      };
    }
    function render(i, level) {
      const start = farm ? state.players[1] : state;
      const p = { ...start, z: start.z - i * 0.18, yaw: (world.vista ? start.yaw : 0) + i * 0.012, speed: 4.5 };
      p.y = v.ground(p.x, p.z);
      const lens = {
        yaw: p.yaw,
        pitch: world.vista ? world.pitch : -0.14,
        zoom: 1,
        aspect: gl.drawingBufferWidth / gl.drawingBufferHeight,
      };
      const frame = { trip: p, lens, photo: false, speed: 4.5, heading: 0, clock: i * 0.04, title: false };
      if (wild)
        Object.assign(frame, {
          wolf: p,
          track: 0,
          gaze: 0,
          scent: true,
          mount: { distance: 3.86, lift: 0.66, shoulder: 0.34, anchor: 0.75, eyes: 0.95 },
        });
      if (leopard) lens.pitch = -0.263;
      if (ocean) {
        const below = game === 'pod';
        frame.mount = { distance: 10.7, lift: below ? 1.31 : 0.92, shoulder: 0.71, anchor: 0.34, eyes: 1.52 };
        if (below) {
          p.y = -4.98;
          p.z -= 5;
        }
        frame.submerged = below;
        p.meters = i * 0.37;
        lens.pitch = below ? -0.075 : -0.283;
      }
      if (otter) {
        frame.mount = {
          distance: 2.78,
          lift: game === 'dive' ? 0.374 : 0.052,
          shoulder: 0.117,
          anchor: 0.092,
          eyes: 0.415,
        };
        frame.submerged = game === 'dive';
        if (frame.submerged) {
          p.y = -2.75;
          p.z -= 13.2;
        }
        p.meters = i * 0.18;
        lens.pitch = frame.submerged ? -0.16 : -0.31;
      }
      if (eagle) {
        Object.assign(p, {
          x: -127,
          z: -96 - i * 0.82,
          y: 138 + i * 0.23,
          speed: 19.5,
          tick: i,
          air: { ...p.air, bank: 0.46, flying: true, vy: 1.46 },
        });
        if (game === 'falcon') Object.assign(p, { x: -96 + i * 0.48, y: 68 + i * 0.13, z: 204 - i * 0.64 });
        lens.pitch = -0.455;
        lens.yaw = 1.09 + i * 0.012;
        frame.heading = lens.yaw;
        frame.mount = { distance: 3.24, lift: 0.34, shoulder: 0, anchor: 0.1, eyes: 0.26 };
      }
      if (farm) {
        lens.pitch = -0.263;
        p.tick = i;
        Object.assign(frame, {
          trucks: state.players.map((driver) => ({ ...driver, z: p.z, driver, meters: i * 0.18 })),
          uid: p.id,
          mills: 0,
          millAngle: world.places.map(() => 0),
          flow: state.flow,
          train: state.train,
          railTime: 19 + i * 0.05,
          mount: { distance: 11.6, lift: 1.55, shoulder: 0, anchor: 1.55, eyes: 2.45 },
        });
      }
      if (wild) {
        frame.light = require('wild/daylight').daylight(phase + (i * 0.04) / 180, art.sun);
        frame.marked = world.cycle.phases[phase].target;
      }
      draw(frame, level);
      // 读一像素让 CPU 等待 GPU 提交完成。结果用于同设备前后对比。
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      if (gl.getError() || gl.isContextLost()) throw Error('WebGL draw failed');
    }
    // ABBA 排列两轮相同路线，均衡设备冷热、其他进程负载和启动缓存的影响。
    const sequence = compare && step ? [0, step, step, 0] : [step];
    const stats = new Map();
    for (const level of sequence) {
      const stat = stats.get(level) || { times: [], calls: 0, triangles: 0 };
      for (let i = 0; i < 4; i++) render(i, level);
      calls = triangles = 0;
      for (let i = 0; i < count; i++) {
        const t = performance.now();
        render(i, level);
        stat.times.push(performance.now() - t);
      }
      stat.calls += calls;
      stat.triangles += triangles;
      stats.set(level, stat);
    }
    device.release();
    const results = [...stats].map(([step, { times, calls, triangles }]) => {
      times.sort((a, b) => a - b);
      const frames = times.length;
      return {
        game,
        quality,
        frames,
        step,
        median_ms: times[Math.ceil(0.5 * frames) - 1],
        p90_ms: times[Math.ceil(0.9 * frames) - 1],
        buffer_data_bytes: submitted,
        mean_draws: Math.round(calls / frames),
        mean_triangles: Math.round(triangles / frames),
      };
    });
    return compare ? results : results[0];
  };
}
for (const id of [
  'harvest/art',
  'harvest/farm',
  'wild/art',
  'wild/daylight',
  'wild/highlands',
  'wild/lake',
  'wild/sim',
  'ridge/scene',
  'ridge/world',
  'cape/gl',
])
  collect(id);
process.stdout.write('(' + run + ')({' + [...modules.values()].join(',') + '});');
