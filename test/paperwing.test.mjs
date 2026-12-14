import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

const ts = createRequire(new URL('../app/package.json', import.meta.url))('typescript');
const src = readFileSync(new URL('../app/src/paperwing/flight.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const model = {};
runInNewContext(compiled, { exports: model });
const fixtures = JSON.parse(
  execFileSync(
    'python3',
    [
      '-c',
      `
import json,random
from app.game import paperwing as w
rng=random.Random(7221)
tests=[]
for key in w.ROUTES:
    for n in range(5):
        run=w.new_run(key)
        orders=[[300, 0, 0, 0] for _ in range(3)] if not n else [
            [rng.randint(1,38),rng.randint(-100,100),rng.randint(-100,100),rng.randint(0,1)] for _ in range(100)]
        w.advance(run,orders)
        tests.append([key,orders,run])
print(json.dumps([w.chart(),tests]))
`,
    ],
    { cwd: fileURLToPath(new URL('../server/', import.meta.url)) },
  ),
);

test('纸翼五条航线的转弯、借风、撞楼、过环与分段回放均与后端一致', () => {
  const [chart, runs] = fixtures;
  const city = new model.Airspace(chart);
  assert.equal(runs.length, 25);
  let hits = 0,
    passed = 0;
  for (const [key, orders, reference] of runs) {
    const first = model.spawn(chart, key);
    const half = model.replay(city, first, orders.slice(0, 20));
    const run = model.replay(city, half, orders.slice(20));
    assert.equal(first.ticks, 0);
    for (const field of ['leg', 'ticks', 'hits', 'centers', 'resets'])
      assert.equal(run[field], reference[field], field);
    for (const field in reference.plane) {
      const value = reference.plane[field];
      if (typeof value === 'number')
        assert.ok(Math.abs(run.plane[field] - value) < 1e-6, key + ' ' + field);
      else assert.equal(value, run.plane[field]);
    }
    assert.ok(Math.abs(run.distance - reference.distance) < 1e-6);
    hits += run.hits;
    passed += run.leg;
  }
  assert.ok(hits > 0 && passed > 2);
});

test('自由飞行起点不碰楼，光环天窗可通行，复位保持游览模式', () => {
  const [chart] = fixtures;
  const city = new model.Airspace(chart);
  for (let i = 0; i < chart.spots.length; i++) {
    const run = model.spawn(chart, 'free', i);
    assert.ok(!city.inside(...model.position(run.plane)));
    const previous = { ...run.plane };
    run.plane.x = -10000;
    assert.equal(model.move(city, run, i, [0, 0, 0]), 'edge');
    assert.equal(run.route, 'free');
    assert.deepEqual({ ...run.plane }, previous);
  }
  assert.ok(!city.inside(1110, 437, 192) && city.inside(1110, 437, 235));
  const seq = [];
  for (let i = 0; i < 310; i++) model.compress(seq, [0, 0, 0]);
  model.compress(seq, [0, 0, 1]);
  assert.deepEqual(
    seq.map((x) => x[0]),
    [300, 10, 1],
  );
});

const mods = new Map([['./flight', model]]);
function load(id) {
  if (mods.has(id)) return mods.get(id);
  const source = readFileSync(new URL('../app/src/paperwing/' + id + '.ts', import.meta.url), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  mods.set(id, exports);
  runInNewContext(code, { exports, require: load });
  return exports;
}

const { Director } = load('./director');
const { preferences } = load('./prefs');
const { camera } = load('./camera');
const { createCity } = load('./city');
const { project } = load('../cape/space');
const [catalog] = fixtures;
const settle = () => new Promise((resolve) => setImmediate(resolve));

function harness(previous = null, prefs = null) {
  const calls = [],
    audio = [],
    memory = [];
  const progress = { revision: 0, records: {}, run: previous };
  const game = new Director(
    { chart: catalog, ...progress },
    preferences(prefs),
    (cmd) => new Promise((resolve, reject) => calls.push({ cmd, resolve, reject })),
    (opts) => memory.push(JSON.stringify(opts)),
    {
      resume() {
        audio.push('music');
      },
      silence() {
        audio.push('stop');
      },
      dispose() {
        audio.push('dispose');
      },
      update() {},
      cue(id) {
        audio.push(id);
      },
    },
  );
  game.setReady(true);
  async function accept(result) {
    const call = calls.at(-1),
      cmd = call.cmd;
    assert.equal(cmd.revision, progress.revision);
    if (cmd.route) progress.run = model.spawn(catalog, cmd.route);
    if (cmd.orders) progress.run = model.replay(game.space, progress.run, cmd.orders);
    if (cmd.recover) {
      progress.run = model.copyRun(progress.run);
      game.space.reset(progress.run, 0);
    }
    if (result) progress.run.result = result;
    progress.revision++;
    call.resolve({ ...progress });
    await settle();
  }
  return { game, calls, audio, memory, accept, progress };
}

test('候机、暂停、失焦和画质切换不产生隐形输入，离场后不再播放', () => {
  const { game: g, calls, audio } = harness();
  g.select('free', 4, 'night');
  g.start();
  assert.equal(g.get().sky, 'night');
  g.keyDown(' ', false);
  g.keyDown('d', false);
  g.moveStick(0.5, 0.8);
  g.tick(0.18);
  assert.ok(g.get().run.plane.lifting);
  g.suspend(true);
  assert.equal(g.tick(0.2), undefined);
  g.suspend(false);
  const stop = g.get().run.ticks;
  g.tick(0.2);
  assert.equal(g.get().run.ticks, stop);
  assert.equal(g.get().steer, 0);
  g.close();
  g.tick(0.17);
  assert.ok(!g.get().run.plane.lifting);
  g.setReady(false, 13);
  assert.equal(g.get().panel, 'pause');
  g.setReady(true);
  assert.equal(g.get().panel, 'pause');
  g.recover();
  assert.equal(g.get().run.plane.y, catalog.spots[4][2]);
  g.dispose();
  assert.equal(g.tick(0.2), undefined);
  assert.equal(audio.at(-1), 'dispose');
  assert.equal(calls.length, 0);
});

test('保存丢回执时操纵分段保留，重试、排队复位与一个版本只写一次', async () => {
  const { game: g, calls, accept, progress } = harness();
  g.start();
  g.start();
  assert.equal(calls.length, 1);
  await accept();
  for (let j = 0; j < 7; j++) g.tick(0.2);
  assert.equal(calls.length, 2);
  assert.equal(g.get().run.ticks, 42);
  g.recover();
  assert.equal(g.get().panel, 'pause');
  calls.at(-1).reject(Error('暂时离线'));
  await settle();
  assert.equal(g.get().panel, 'sync');
  g.close();
  assert.equal(g.get().panel, 'sync');
  g.retry();
  g.retry();
  assert.equal(calls[2].cmd, calls[1].cmd);
  await accept();
  assert.deepEqual(
    [...calls.at(-1).cmd.orders].map((order) => order[0]),
    [12],
  );
  await accept();
  assert.equal(calls.at(-1).cmd.recover, true);
  await accept();
  assert.equal(progress.run.ticks, 42);
  assert.equal(g.get().run.resets, 1);
  assert.equal(g.get().panel, undefined);
  assert.equal(g.get().saving, false);
  g.open('pause');
  g.port();
  g.select('letter');
  g.start();
  assert.equal(g.get().panel, 'replace');
  g.close();
  g.resume();
  assert.equal(g.get().run.route, 'letter');
  assert.equal(g.get().run.ticks, 42);
  g.dispose();
});

test('仅凭客户端预测到终点不会提前结算，后端回包才交付分数', async () => {
  const last = model.spawn(catalog, 'letter');
  last.leg = catalog.routes.letter.rings.length - 1;
  const r = catalog.routes.letter.rings[last.leg];
  Object.assign(last.plane, { x: r[0] + 1, y: r[1], z: r[2], heading: -Math.PI / 2 });
  const { game: g, calls, accept, audio } = harness(last);
  g.resume();
  g.tick(0.16);
  assert.equal(calls.length, 1);
  assert.equal(g.get().page, 'fly');
  g.tick(0.2);
  assert.equal(g.get().run.ticks, 1);
  assert.equal(audio.includes('finish'), false);
  await accept({ ticks: 1, stars: 3, score: 951, centers: 1 });
  assert.equal(g.get().page, 'result');
  assert.equal(g.get().run.result.score, 951);
  assert.equal(audio.filter((c) => c === 'finish').length, 1);
  g.dispose();
});

test('取景不消耗计时，明信片可重绘、翻阅、删除和限量，损坏选项可以恢复', () => {
  const { game: g, memory, calls } = harness();
  g.select('free', 2, 'sunset');
  g.start();
  g.tick(0.18);
  g.open('pause');
  const original = g.get().run;
  g.open('photo');
  for (let i = 0; i < 14; i++) {
    g.compose({ sky: 'night', spin: i, tilt: i / 20, zoom: i, wing: i % 2 === 1 });
    g.storeView();
    g.storeView();
    g.tick(0.2);
  }
  assert.equal(g.get().opts.album.length, 12);
  assert.equal(memory.length, 14);
  assert.ok(memory.at(-1).length < 9600);
  const shot = g.tick(0.2);
  assert.equal(shot.sky, 'night');
  assert.ok(shot.photo.zoom <= 2.1);
  g.close();
  assert.equal(g.get().panel, 'pause');
  assert.equal(g.get().sky, 'sunset');
  assert.deepEqual(g.get().run, original);
  assert.equal(calls.length, 0);
  const { game: h } = harness(null, memory.at(-1));
  h.open('photo');
  assert.equal(h.get().photoIndex, 0);
  assert.equal(h.tick(0.18).sky, 'night');
  assert.equal(h.tick(0.18).time, shot.time);
  h.browse(-1);
  assert.equal(h.get().photoIndex, 11);
  for (let i = 0; i < 12; i++) h.browse(0, true);
  assert.equal(h.get().panel, undefined);
  assert.equal(h.get().opts.album.length, 0);
  assert.equal(preferences('null').skin, 0);
  assert.equal(preferences('{"album":[{},2,null],"skin":999}').album.length, 0);
  g.dispose();
  h.dispose();
});

test('城市所有模型和顶点索引有效，旋转后的追尾镜头不会穿过楼体', async () => {
  const dev = {
    buffer(data) {
      assert.equal(data.length % 12, 0);
      assert.ok(data.every(Number.isFinite));
      return { count: data.length / 12 };
    },
    indices(b, inds) {
      assert.ok(inds.length > 0 && inds.length % 3 === 0 && inds.every((i) => i >= 0 && i < b.count));
      b.tris = inds.length / 3;
    },
  };
  for (const high of [true, false]) {
    const scene = await createCity(dev, catalog, high, async () => {});
    assert.ok(scene.river.tris > 100);
    assert.ok(scene.landmarks.tris >= scene.distant.tris);
    assert.ok(scene.pieces.length > 10);
    assert.ok(scene.reflection.tris < 12000);
  }
  const { game } = harness();
  game.select('free');
  game.start();
  const f = game.tick(0);
  for (const aspect of [0.59, 1.78, 2.17]) {
    const cam = camera(game.space, f, aspect);
    const pos = project(cam.vp, model.position(f.run.plane));
    assert.ok(pos.w > 0 && Math.abs(pos.x) < 0.05 && pos.y > -0.74 && pos.y < 0);
  }
  // 贴近环球西墙并向西飞。若保持原跟随距离，镜头会穿进墙里。
  Object.assign(f.run.plane, { x: 1066, z: 192, y: 120, heading: -Math.PI / 2 });
  const cam = camera(game.space, f, 2);
  assert.ok(cam.near < 5 && !game.space.inside(...cam.eye, 0.5));
  game.dispose();
});

test('个人航迹用较短弧插值，复位处断开，靠近自己或离得过远时不遮挡', () => {
  const { locate, shadow, duration, difference } = load('./ghost');
  const points = [
    [0, 0, 0, 0, 3100, 100, 0, 0],
    [6, 50, 200, 300, -3100, 300, -160, 0],
    [12, -3000, 450, 712, 0, 0, 0, 1],
    [18, -2960, 490, 665, 0, 100, 0, 1],
  ];
  const mid = locate(points, 3);
  assert.deepEqual([...mid.at], [2.5, 10, 15]);
  assert.ok(Math.abs(Math.abs(mid.heading) - Math.PI) < 1e-5);
  assert.equal(locate(points, 9), undefined);
  assert.equal(locate(points, 12).segment, 1);
  assert.equal(locate(points, 22), undefined);
  assert.equal(shadow(points, 6, [5, 20, 30], 30), undefined);
  assert.equal(shadow(points, 6, [0, 0, 640], 30), undefined);
  const ghost = shadow(points, 18, [-295, 40, 100], 30);
  assert.ok(ghost.tail.length >= 2 && ghost.tail.every((p) => p[0] < -290));
  assert.equal(duration(1799, 30), '0:59.97');
  assert.equal(duration(1800, 30), '1:00.00');
  assert.equal(difference(-4, 30), '快 0.13 秒');
  assert.equal(difference(0, 30), '持平');
});

test('同飞与保存互不干扰，续飞和重试不丢轨迹，取景时收起', async () => {
  const { game, calls, progress, accept } = harness();
  const track = [
    [0, -6790, 1280, -240, 1571, 0, 0, 0],
    [90, -5720, 1250, -240, 1571, 0, 0, 0],
  ];
  progress.records.letter = { fast: { ticks: 1800, splits: [321, 500, 820] } };
  progress.ghost = track;
  game.start();
  await accept();
  delete progress.ghost;
  assert.ok(game.tick(0.1).shadow);
  game.setOption({ ghost: false });
  assert.equal(game.tick(0.1).shadow, undefined);
  game.setOption({ ghost: true });
  for (let i = 0; i < 6; i++) game.tick(0.16);
  assert.equal(calls.length, 2);
  await accept();
  assert.ok(game.tick(0.05).shadow);
  assert.deepEqual([...game.get().reference], [321, 500, 820]);
  game.open('pause');
  await accept();
  assert.equal(game.tick(0.1).shadow, undefined);
  game.open('photo');
  assert.equal(game.tick(0.1).shadow, undefined);
  game.close();
  game.port();
  game.resume();
  assert.ok(game.tick(0.1).shadow);
  game.dispose();
});

test('观景册十二个地点都可从推荐地点用键盘飞到，沿路也能盖章，计时航程不变', () => {
  const saved = model.spawn(catalog, 'neon');
  // 键盘按下的起始帧、持续帧数、按键。其余七枚章都能随风滑翔抵达。
  const paths = {
    circle: [
      [30, 160, 's'],
      [30, 3, 'a'],
    ],
    park: [[0, 90, 'w']],
    globe: [[540, 8, 'a']],
    jin: [
      [400, 20, 'd'],
      [430, 30, ' '],
    ],
    river: [[410, 2, 'd']],
  };
  let raw = null;
  for (const sight of catalog.sights) {
    const { game: g, calls, memory, progress } = harness(saved, raw);
    g.select('free', 0, 'sunset');
    g.open('journal');
    g.navigate(sight.key, true);
    assert.equal(g.get().page, 'fly');
    assert.equal(g.get().sky, 'sunset');
    assert.equal(g.get().spot, sight.spot);
    assert.equal(g.tick(0).sight.key, sight.key);
    for (let i = 0; i < 1800 && g.get().sight; i++) {
      for (const [at, size, key] of paths[sight.key] ?? []) {
        if (i === at) g.keyDown(key, false);
        if (i === at + size) g.keyUp(key);
      }
      g.tick(1 / catalog.rules.hz);
      assert.equal(g.get().run.hits, 0, sight.key);
    }
    assert.equal(g.get().sight, undefined, sight.key);
    assert.ok(g.get().opts.stamps.includes(sight.key), sight.key);
    if (sight.key === 'creek') assert.ok(g.get().opts.stamps.includes('bridge'));
    assert.equal(calls.length, 0);
    assert.equal(progress.run, saved);
    raw = memory.at(-1) ?? raw;
    g.dispose();
  }
  assert.equal(preferences(raw).stamps.length, 12);
});

test('自由飞行改道保留位置，取消、重访与取景不重复盖章', () => {
  const raw = JSON.stringify({ stamps: ['bad word', 4, null, 'clock', 'gone', 'clock'] });
  const { game: g, calls, memory } = harness(null, raw);
  assert.deepEqual([...g.get().opts.stamps], ['clock']);
  assert.equal(g.keyDown('j', false), false);
  g.select('free', 5);
  g.open('journal');
  g.navigate('clock');
  g.start();
  assert.equal(g.get().spot, 5);
  g.tick(0.2);
  const state = JSON.stringify(g.get().run);
  g.keyDown('j', false);
  g.navigate('missing');
  assert.equal(g.get().panel, 'journal');
  g.navigate('bridge', true);
  assert.equal(g.get().panel, 'journal');
  g.navigate('river');
  assert.equal(JSON.stringify(g.get().run), state);
  g.open('photo');
  assert.equal(g.tick(0.2).sight, undefined);
  g.close();
  g.open('chart');
  g.navigate();
  assert.equal(g.get().sight, undefined);
  assert.equal(JSON.stringify(g.get().run), state);
  for (let i = 0; i < 40; i++) g.tick(0.2);
  assert.deepEqual([...g.get().opts.stamps], ['clock', 'bridge']);
  g.recover();
  g.keyDown('j', false);
  g.navigate('bridge');
  for (let i = 0; i < 40; i++) g.tick(0.2);
  assert.equal(g.get().sight, undefined);
  assert.match(g.get().note, /抵达/);
  assert.equal(memory.length, 1);
  assert.equal(calls.length, 0);
  g.dispose();
});

test('游船沿苏州河双向通航，两次调头无瞬移且能从三座支桥下穿过', () => {
  const { launchPose } = load('./waterfront');
  const b = catalog.bridge;
  const passes = new Set();
  const city = new model.Airspace(catalog);
  let prior = launchPose(b, 0, 0);
  for (let i = 1; i <= 7000; i++) {
    const now = launchPose(b, i / 10, 0);
    const x = now[12],
      z = now[14];
    const dx = x - prior[12],
      dz = z - prior[14];
    assert.ok(Math.hypot(dx, dz) < 0.49 && -now[8] * dx - now[10] * dz > 0.4);
    const index = b.creek.findIndex(([left], k) => k > 0 && x >= left);
    const [x0, y0, w0] = b.creek[index - 1],
      [x1, y1, w1] = b.creek[index];
    const t = Math.max(0, (x - x0) / (x1 - x0));
    const lateral = Math.abs(z - (y0 + t * (y1 - y0)));
    assert.ok(lateral + 12 < w0 + t * (w1 - w0));
    for (const lane of b.lanes) {
      if (Math.abs(x - lane.x) < lane.half) {
        passes.add(lane.x);
        assert.ok(!city.inside(x, 5.5, z));
      }
    }
    prior = now;
  }
  assert.equal(passes.size, 3);
});

test('航线各自保留进度，续飞切回旧记录会等待服务端快照', async () => {
  const last = model.spawn(catalog, 'halo');
  last.ticks = 330;
  const { game: g, calls } = harness(last);
  assert.equal(g.get().mode, 'halo');
  assert.equal(g.get().sky, 'night');
  g.select('creek');
  g.start();
  assert.equal(g.get().panel, undefined);
  const current = model.spawn(catalog, 'creek');
  const parked = { halo: { ticks: last.ticks, leg: last.leg } };
  calls[0].resolve({ run: current, revision: 1, records: {}, parked });
  await settle();
  assert.equal(g.get().run.route, 'creek');
  g.open('pause');
  g.port();
  assert.equal(model.nextFlight(g.get().progress, 'free').key, 'creek');
  assert.equal(model.nextFlight(g.get().progress, 'neon'), undefined);
  g.select('halo');
  g.start();
  assert.equal(g.get().panel, 'replace');
  g.close();
  g.resume();
  g.resume();
  assert.equal(calls.length, 2);
  assert.deepEqual({ ...calls.at(-1).cmd }, { revision: 1, route: 'halo', resume: true });
  calls.at(-1).resolve({ run: last, revision: 2, records: {}, parked: { creek: { leg: 0, ticks: 0 } } });
  await settle();
  assert.equal(g.get().page, 'fly');
  assert.equal(g.get().sky, 'night');
  assert.equal(g.get().run.ticks, 330);
  g.dispose();
});

test('过环提示只在接近、对准时出现，区分左右、抬头和最后一环', () => {
  const route = { start: [0, 0, 0], rings: [[0, 0, -240], [-240, 31, -240], [-240, 0, -360]] };
  const run = { leg: 0, plane: { x: 0, z: 0, heading: 0 } };
  assert.equal(model.turnHint(route, run), '');
  run.plane.z = -190;
  assert.equal(model.turnHint(route, run), '过环后 左转 90° · 抬头');
  run.plane.heading = Math.PI;
  assert.equal(model.turnHint(route, run), '');
  run.plane = { x: -170, z: -240, heading: -Math.PI / 2 };
  run.leg++;
  assert.equal(model.turnHint(route, run), '过环后 右转 90° · 下俯');
  run.leg++;
  assert.equal(model.turnHint(route, run), '');
});
