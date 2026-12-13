// 以引擎生成海图和驾驶样本。无需启动 API、Metro 或图形上下文。
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const ts = createRequire(new URL('../app/package.json', import.meta.url))('typescript');
const modules = new Map();
function load(name) {
  if (modules.has(name)) return modules.get(name);
  const src = readFileSync(new URL('../app/src/cape/' + name + '.ts', import.meta.url), 'utf8');
  const js = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  modules.set(name, exports);
  runInNewContext(js, { exports, require: load });
  return exports;
}
const { chart, start, samples } = JSON.parse(
  execFileSync(
    'python',
    [
      '-c',
      `
import json, math, random
from app.game import cape
r = random.Random(717)
cases = []
for key, route in cape.ROUTES.items():
    for i in range(54):
        h = cape.chart()['start']
        if i % 3 == 1:
            x,z,radius,_ = r.choice(cape.ISLANDS[:7])
            angle = r.uniform(0, math.tau)
            h.update(x=x-(radius+7)*math.sin(angle), z=z+(radius+7)*math.cos(angle), heading=angle, speed=10)
        if i % 3 == 2:
            h.update(z=144, x=10, heading=math.pi, speed=12)
        before = h.copy()
        orders = [[r.randint(3,40), r.randint(-100,100), r.randint(-100,100), r.choice([0,100,-100]), r.randrange(5)==0] for i in range(12)]
        hits = 0
        for frames, *control in orders:
            for _ in range(frames):
                hits += int(cape.move(h, route['current'], *control))
        cases.append(dict(start=before,route=key,orders=orders,expected=h,hits=hits))
print(json.dumps(dict(chart=cape.chart(),start=cape.new_voyage('light'),samples=cases)))
`,
    ],
    { encoding: 'utf8', cwd: new URL('../server/', import.meta.url) },
  ),
);
const { move, replay, compress } = load('./helm');
const { Pilot, defaults } = load('./pilot');
const { camera, light, boatPose, waterGrid, seabed, windRipples } = load('./water');
const { project, perspective, multiply } = load('./space');
const { coast } = load('./coast');
const { launch, helmWheel } = load('./launch');
const { STRIDE } = load('./mesh');

test('helm prediction agrees with authoritative turns, reverse, rock and pier collisions', () => {
  let hits = 0;
  for (const sample of samples) {
    const { route, orders, expected } = sample;
    const h = { ...sample.start };
    const course = chart.routes[route];
    const stream = [];
    let count = 0;
    for (const [n, p, r, s, b] of orders) {
      const cmd = [1, p, r, s, Number(b)];
      for (let i = 0; i < n; i++) {
        count += Number(move(h, chart, course.current, cmd));
        compress(stream, cmd);
      }
      assert.equal(cmd[0], 1);
    }
    assert.equal(count, sample.hits);
    hits += count;
    assert.ok(stream.length <= orders.length);
    assert.deepEqual({ ...replay(chart, course, sample.start, stream) }, h);
    for (const key of Object.keys(expected)) {
      assert.ok(Math.abs(h[key] - expected[key]) < 1e-6, route + ' ' + key + ' ' + h[key] + ' vs ' + expected[key]);
    }
  }
  assert.ok(hits > 100);
});

test('terrain, sea and launch meshes contain complete triangles and align with navigable water', () => {
  let triangles = 0;
  const inspect = mesh => {
    const v = mesh.vertices;
    assert.ok(v.length && v.length % (STRIDE * 3) === 0);
    assert.ok(v.every(Number.isFinite));
    triangles += v.length / STRIDE / 3;
  };
  inspect(launch());
  inspect(helmWheel());
  for (const chunk of coast(chart)) inspect(chunk.mesh);
  assert.ok(triangles > 50000);
  for (const size of [82, 140]) {
    const grid = waterGrid(size);
    assert.equal(grid.length, 12 * size * size);
    assert.ok(grid.every(Number.isFinite));
    assert.ok(grid[0] < -chart.boat.coast && grid.at(-2) > chart.boat.coast);
  }
  const size = 256,
    depth = seabed(chart, size);
  const index = v => Math.floor((0.5 + v / (2 * chart.boat.coast)) * size);
  const at = (x, z) => depth[(index(z) * size + index(x)) * 4];
  assert.ok(at(chart.start.x, chart.start.z) > 200); // 港池位于近岸浅水区
  for (const [x, z] of chart.islands) assert.equal(at(x, z), 0);
  assert.deepEqual(windRipples(128), windRipples(128));
});

test('each camera has real perspective, correct projection and a motion comfort setting', () => {
  for (const mode of ['chase', 'deck', 'overhead']) {
    for (const aspect of [320 / 568, 2, 2.45]) {
      const h = { ...chart.start, speed: 8, heading: 1.7, yaw: 0.35 };
      const cam = camera(h, { mode, azimuth: 0, elevation: 0, steady: false }, 2, light.haze.force, aspect, chart);
      const vp = multiply(perspective(cam.fov, aspect), cam.matrix);
      const { x, y, w } = project(vp, cam.focus);
      assert.ok(w > 0 && Math.abs(x) < 1e-4 && Math.abs(y) < 1e-4);
      assert.equal(boatPose(h, 2, 1, true)[1], 0);
      assert.notEqual(boatPose(h, 2, 1, false)[1], 0);
    }
  }
});

test('chase camera clears cliff edges, harbor buildings and moored boats at the stern', () => {
  for (const [x, z, heading] of [
    [23.6, -130, -Math.PI / 2],
    [-21.8, 102, Math.PI / 2],
    [18, 144, -Math.PI / 2],
  ]) {
    const h = { ...chart.start, x, z, heading };
    const lens = { mode: 'chase', azimuth: 0, elevation: 0, steady: false };
    const cam = camera(h, lens, 0, 1, 1.9, chart);
    const [a, y, b] = cam.eye;
    assert.ok(y > 6);
    for (const [cx, cz, r] of chart.islands) assert.ok(Math.hypot(a - cx, b - cz) > r);
    for (const [cx, cz, w, d, kind] of chart.quays)
      if (kind !== 'pier') {
        assert.ok(Math.abs(a - cx) > w || Math.abs(b - cz) > d);
      }
    const p = project(multiply(perspective(cam.fov, 1.9), cam.matrix), [h.x, 1, h.z]);
    assert.ok(p.w > 0 && Math.abs(p.x) < 0.7 && Math.abs(p.y) < 0.7);
  }
});

function session(save = () => assert.fail('unexpected save'), voyage = structuredClone(start)) {
  const audio = [];
  const prefs = [];
  const pilot = new Pilot(
    chart,
    { revision: 4, records: {}, voyage },
    defaults,
    save,
    {
      resume: () => audio.push('start'),
      silence: () => audio.push('mute'),
      mix: () => audio.push('mix'),
      play: k => audio.push(k),
    },
    value => prefs.push(value),
  );
  pilot.setReady(true);
  return { pilot, audio, prefs };
}
const settle = () => new Promise(resolve => setImmediate(resolve));
function response(revision, tick) {
  const hull = replay(chart, chart.routes.light, chart.start, [[tick, 100, 0, 0, 0]]);
  return { revision, records: {}, voyage: { ...start, hull, tick } };
}

test('free cruise leaves the active voyage alone, held keys release on pause or background', () => {
  const { pilot: p, prefs, audio } = session();
  p.select('free', 'sunset');
  p.embark();
  assert.equal(p.tick(0.1).weather, 'sunset');
  p.gear(130);
  p.keyDown('a');
  p.keyDown('e');
  p.tick(0.2);
  assert.equal(p.get().throttle, 100);
  assert.equal(p.get().steer, -100);
  assert.equal(p.get().jet, 100);
  p.keyDown('d');
  p.tick(0.2);
  assert.equal(p.get().steer, 0);
  p.keyUp('d');
  p.tick(0.2);
  assert.equal(p.get().steer, -100);
  p.keyDown('c');
  assert.equal(p.get().camera, 'deck');
  p.keyDown('c', true);
  assert.equal(p.get().camera, 'deck');
  p.look([10, 10], 650, 320);
  p.look([50, 50], 650, 320);
  assert.notEqual(p.tick(0.1).lens.azimuth, 0);
  p.keyDown('r');
  assert.equal(p.tick(0.1).lens.azimuth, 0);
  p.keyDown(' ');
  assert.ok(p.get().brake);
  p.suspend(true);
  assert.equal(p.get().panel, 'pause');
  assert.equal(audio.at(-1), 'mute');
  const before = p.get().time;
  assert.equal(p.tick(70), null);
  p.suspend(false);
  p.tick(20);
  assert.equal(p.get().time, before);
  p.pause('settings');
  p.change('sound', false);
  p.close();
  assert.equal(p.get().panel, 'pause');
  p.close();
  p.tick(0.2);
  assert.equal(p.get().jet, 0);
  assert.equal(p.get().steer, 0);
  assert.equal(p.get().brake, false);
  assert.equal(p.get().throttle, 0);
  assert.equal(prefs.at(-1).sound, false);
  p.pause();
  p.recover();
  assert.deepEqual({ ...p.get().hull }, chart.start);
  p.pause();
  p.port();
  assert.equal(p.get().progress.revision, 4);
  assert.deepEqual(p.get().progress.voyage, start);
  p.dispose();
});

test('loss of a reply retries the identical input and replays the still pending tail', async () => {
  const sent = [];
  const { pilot: p } = session(packet => new Promise((resolve, reject) => sent.push({ packet, resolve, reject })));
  p.embark(true);
  p.gear(100);
  for (let i = 0; i < 7; i++) p.tick(0.2);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].packet.orders[0][0], 30);
  assert.equal(sent[0].packet.revision, 4);
  const h = p.get().hull;
  sent[0].reject(Error('timeout'));
  await settle();
  assert.equal(p.get().panel, 'sync');
  p.close();
  assert.equal(p.get().panel, 'sync');
  p.retry();
  assert.equal(sent[1].packet, sent[0].packet);
  sent[1].resolve(response(5, 30));
  await settle();
  assert.deepEqual(p.get().hull, h);
  p.pause();
  assert.equal(sent.length, 3);
  assert.equal(sent[2].packet.revision, 5);
  assert.equal(sent[2].packet.orders[0][0], 12);
  p.port();
  assert.equal(p.get().phase, 'drive');
  sent[2].resolve(response(6, 42));
  await settle();
  assert.equal(p.get().saving, false);
  p.port();
  p.select('rescue');
  p.embark();
  assert.equal(p.get().panel, 'replace');
  p.close();
  p.embark(true);
  assert.equal(p.get().mode, 'light');
  assert.equal(p.get().time, 42 / chart.boat.hz);
  p.dispose();
});

test('late authoritative finish discards unconfirmed motion, then a new run starts at rest', async () => {
  let reply;
  const { pilot: p, audio } = session(
    () =>
      new Promise(resolve => {
        reply = resolve;
      }),
  );
  p.embark(true);
  p.gear(100);
  for (let i = 0; i < 8; i++) p.tick(0.2);
  const data = response(5, 25);
  data.voyage.result = { success: true, ticks: 25, stars: 3 };
  data.voyage.leg = chart.routes.light.marks.length;
  reply(data);
  await settle();
  assert.equal(p.get().phase, 'result');
  assert.equal(p.get().saving, false);
  assert.equal(audio.at(-1), 'arrival');
  assert.deepEqual({ ...p.get().hull }, { ...data.voyage.hull });
  p.embark();
  reply(response(6, 0));
  await settle();
  assert.equal(p.get().phase, 'drive');
  assert.equal(p.get().time, 0);
  assert.equal(p.get().throttle, 0);
  assert.deepEqual({ ...p.get().hull }, { ...chart.start });
  p.dispose();
});
