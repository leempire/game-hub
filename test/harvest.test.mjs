import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const ts = createRequire(new URL('../app/package.json', import.meta.url))('typescript');
const modules = new Map();
function load(name) {
  if (modules.has(name)) return modules.get(name);
  const source = readFileSync(new URL('../app/src/' + name + '.ts', import.meta.url), 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  modules.set(name, exports);
  runInNewContext(js, { exports, Error, require: (k) => load(path.posix.join(path.posix.dirname(name), k)) });
  return exports;
}
const { Farm, match } = JSON.parse(
  execFileSync(
    'python',
    [
      '-c',
      `
import json
from app.harvest_map import prairie
from app.game import harvest
gs=harvest.create([dict(id=1,nickname='A'),dict(id=2,nickname='B')],801)
print(json.dumps(dict(Farm={**prairie().data,**harvest.catalog()},match=harvest.snapshot(gs))))
`,
    ],
    { cwd: new URL('../server/', import.meta.url), encoding: 'utf8' },
  ),
);
const { Farmland, amount, clock } = load('harvest/farm');
const { Drive } = load('harvest/drive');

function session() {
  const v = new Farmland(Farm);
  const sent = [],
    audio = [];
  const game = new Drive(
    v,
    structuredClone(match),
    1,
    { quality: 'low', counter: false, sound: false },
    (msg) => {
      sent.push(msg);
      return true;
    },
    { play: (k) => audio.push(k), mix() {}, silence() {}, resume() {}, dispose() {} },
    () => {},
    {},
  );
  game.setReady(true);
  return { v, sent, audio, game };
}
function change(frame, base, detail = {}) {
  return { ...structuredClone(match), frame, base, full: false, rare: undefined, ...detail };
}

test('field coordinates, area fractions and maturity match the farm table', () => {
  const { v } = session();
  assert.equal(v.data.size, v.readyAt.length);
  assert.equal(
    v.rare.reduce((a, b) => a + b),
    match.rare.length,
  );
  for (const [i, f] of Farm.fields.entries()) {
    const point = v.center(i);
    assert.equal(v.locate(point.x, point.z), i);
    assert.equal(v.locate(f.x, f.z), i);
    assert.equal(v.locate(f.x + f.cols * Farm.cell, f.z), -1);
  }
  const f = Farm.fields[0];
  v.receive(
    change(4, 0, {
      cuts: [
        [0, 400],
        [1, 450],
      ],
    }),
  );
  assert.equal(v.uncut(0, 405), 1 - 1 / (f.cols * f.rows));
  assert.equal(v.uncut(0, 450), 1);
});
test('a missing delta requests a single full sync, reconnect clears stale inputs and stale land', () => {
  const { game, sent, v } = session();
  game.sync(change(2, 0, { cuts: [[7, 200]] }));
  assert.equal(v.readyAt[7], 200);
  game.sync(change(6, 4, { stock: 91, cuts: [[2, 900]] }));
  game.sync(change(8, 6, { stock: 98 }));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].op, 'sync');
  assert.equal(game.get().match.stock, 0);
  game.sync({ ...structuredClone(match), frame: 9, cuts: [[3, 300]] }, 'sync');
  assert.equal(v.readyAt[7], 0);
  assert.equal(v.readyAt[3], 300);
  game.auto();
  game.offline();
  assert.equal(game.get().cruise, false);
  game.sync({ ...match, frame: 11 });
  assert.equal(sent.at(-1).dz, 0);
  assert.equal(game.get().connected, true);
  game.sync(change(13, 11, { seed: 9999, stock: 100 }));
  assert.equal(game.get().match.stock, 0);
  game.dispose();
});
test('manual drive, turn, cruise, focus loss and stopping on overlays', () => {
  const { game, sent } = session();
  game.move(0.8, -0.2);
  assert.equal(sent.at(-1).dx, 80);
  const x = game.tick(0.05, 2).trip.x;
  assert.ok(x > match.players[0].x);
  game.move(0, 0);
  assert.equal(sent.at(-1).dx, 0);
  game.auto();
  assert.equal(sent.at(-1).dz, -100);
  game.keyDown('d');
  assert.equal(game.get().cruise, false);
  game.tick(0.111, 2);
  assert.equal(game.get().cruise, false);
  assert.equal(sent.at(-1).dx, 100);
  game.open('garage');
  assert.equal(sent.at(-1).dx, 0);
  const n = sent.length;
  game.move(1, 0);
  game.wind();
  game.tick(0.1, 1);
  assert.equal(sent.length, n);
  game.close();
  game.destination(3);
  game.auto();
  game.suspend(true);
  assert.equal(sent.at(-1).dz, 0);
  assert.equal(game.tick(0.1, 2), null);
  game.suspend(false);
  assert.equal(game.get().panel, 'pause');
  game.dispose();
});
test('upgrade request carries the displayed level and only changes after receipt', () => {
  const { game, sent } = session();
  const msg = change(2, 0);
  msg.players[0].coins = 100;
  game.sync(msg);
  game.open('garage');
  game.buy(0);
  game.buy(0);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].index, 0);
  assert.equal(sent[0].level, 0);
  assert.equal(sent[0].seed, match.seed);
  assert.equal(game.get().me.levels[0], 0);
  const next = change(2, 2);
  next.players[0].levels[0] = 1;
  game.sync(next, 'buy');
  assert.equal(game.get().me.levels[0], 1);
  assert.equal(game.get().pending, -1);
  game.dispose();
});
test('the second vehicle moves smoothly, a return to the barn snaps and a finish stops all input', () => {
  const { game, sent } = session();
  const msg = change(2, 0);
  const x = msg.players[1].x;
  msg.players[1].x += 1;
  game.sync(msg);
  assert.ok(Math.abs(game.tick(0.05, 2).trucks[1].x - x - 0.5) < 1e-8);
  game.sync({ ...match, finished: true, reason: 'restored', frame: 4, mills: 5 });
  game.auto();
  game.move(0, -1);
  game.wind();
  assert.equal(sent.length, 0);
  assert.equal(game.get().active, false);
  game.dispose();
});
test('data labels stay compact and rounding never overstates funds', () => {
  for (const [n, s] of [
    [9, '9'],
    [1000, '1000'],
    [9999, '9999'],
    [10000, '1万'],
    [99999, '9.99万'],
    [92345678, '9234万'],
    [101385123, '1.01亿'],
  ])
    assert.equal(amount(n), s);
  assert.equal(amount(10001, true), '1.01万');
  assert.equal(clock(65.8), '01:05');
  assert.equal(clock(3660), '61:00');
});

test('研究消耗本人的图纸，重复按键只发一次，回执到达再更新', () => {
  const { game, sent } = session();
  const initial = change(2, 0);
  initial.players[0].papers = 1;
  game.sync(initial);
  game.keyDown('t');
  assert.equal(game.get().panel, 'lab');
  game.research(1);
  game.research(1);
  assert.deepEqual(structuredClone(sent), [
    { type: 'harvest_action', op: 'research', index: 1, level: 0, seed: match.seed },
  ]);
  assert.equal(game.get().me.tech[1], 0);
  const updated = change(2, 2);
  updated.players[0].tech[1] = 1;
  game.sync(updated, 'research');
  assert.equal(game.get().me.tech[1], 1);
  assert.equal(game.get().pending, -1);
  game.dispose();
});
test('连续到达的快照只触发一轮 HUD 刷新，动作与掉线即时更新', () => {
  const { v, game } = session();
  let paints = 0;
  game.subscribe(() => paints++);
  for (let i = 1; i <= 32; i++) {
    const msg = change(2 * i, 2 * i - 2, { stock: i, cuts: [[i, 700 + i]] });
    game.sync(msg);
  }
  assert.equal(paints, 0);
  game.tick(0.13, 2);
  assert.equal(paints, 1);
  assert.equal(game.get().match.stock, 32);
  for (let i = 1; i <= 32; i++) assert.equal(v.readyAt[i], 700 + i);
  game.offline();
  assert.equal(paints, 2);
  assert.equal(game.get().connected, false);
  game.dispose();
});
test('同图 60 帧、10 次快照的每秒界面更新有上限，加载时不重绘 HUD', () => {
  const { game } = session();
  game.setReady(false);
  let paints = 0;
  game.subscribe(() => paints++);
  for (let i = 1; i <= 10; i++) game.sync(change(2 * i, 2 * i - 2));
  assert.equal(paints, 0);
  game.setReady(true);
  paints = 0;
  for (let i = 1; i <= 60; i++) {
    if (i % 6 === 0) game.sync(change(20 + i / 3, 18 + i / 3, { stock: i }));
    game.tick(1 / 60, 2);
  }
  assert.ok(paints > 2 && paints <= 9, paints);
  game.tick(0.15, 2);
  assert.equal(game.get().match.stock, 60);
  game.dispose();
});

test('dispatch sends only an intent, manual control, pause and app suspension take over', () => {
  const { game, sent } = session();
  const msg = change(1, 0, { pilot_ready: true });
  game.sync(msg);
  game.open('map');
  game.work(10);
  game.work(7);
  assert.equal(sent.length, 1);
  assert.deepEqual({ ...sent[0] }, { type: 'harvest_action', op: 'work', seed: match.seed, index: 10 });
  const reply = change(2, 1, { pilot_ready: true });
  reply.players[0].pilot = { field: 10, follow: false, working: false };
  game.sync(reply, 'work');
  assert.equal(game.get().panel, null);
  game.open('garage');
  game.close();
  game.tick(0.12, 2);
  assert.equal(sent.length, 1);
  game.auto();
  assert.equal(sent.at(-1).op, 'brake');
  game.move(0.3, -0.7);
  assert.equal(sent.at(-1).type, 'harvest_drive');
  game.move(0, 0);
  game.open('pause');
  assert.equal(sent.at(-1).op, 'brake');
  game.close();
  game.open('map');
  game.suspend(true);
  assert.equal(sent.at(-1).op, 'brake');
  game.dispose();
});

test('只有刷新界面才确认接收，多帧合并且断开后不会再确认旧帧', () => {
  const source = readFileSync(new URL('../app/src/harvest/flow.ts', import.meta.url), 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {},
    callbacks = new Map(),
    seen = [];
  let seq = 0;
  runInNewContext(js, {
    exports,
    requestAnimationFrame: (fn) => {
      callbacks.set(++seq, fn);
      return seq;
    },
    cancelAnimationFrame: (id) => callbacks.delete(id),
  });
  const flow = exports.harvestFlow((seed, n) => !!seen.push([seed, n]));
  const paint = () => {
    for (const cb of callbacks.values()) cb();
    callbacks.clear();
  };
  flow.accept(72, 2);
  flow.accept(72, 4);
  flow.accept(72, 6);
  assert.equal(callbacks.size, 1);
  paint();
  flow.accept(72, 8);
  paint();
  flow.accept(72, 10);
  paint();
  flow.accept(72, 14);
  flow.accept(99, 0);
  paint();
  flow.accept(99, 12);
  flow.reset();
  paint();
  assert.deepEqual(seen, [
    [72, 6],
    [72, 10],
    [99, 0],
  ]);
});

test('渲染长帧后先处理队列内的状态消息，真正断网时仍会重连', () => {
  const source = readFileSync(new URL('../app/src/harvest/flow.ts', import.meta.url), 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  runInNewContext(js, { exports });
  const expired = exports.harvestWatchdog(0);
  assert.equal(expired(1500, 700), false);
  assert.equal(expired(9300, 700), false);
  assert.equal(expired(10800, 9400), false);
  assert.equal(expired(18400, 9400), false);
  assert.equal(expired(26100, 9400), true);
  for (const at of [27600, 29100, 30600, 32100]) assert.equal(expired(at, 26100), false);
  assert.equal(expired(33600, 26100), true);
});

test('执照只提交岗位和当前修订，收到确认再更新，旧房不提交', () => {
  const { game, sent, audio } = session();
  game.assign(0);
  assert.equal(sent.length, 0);
  game.keyDown('t');
  game.assign(1);
  game.assign(1);
  assert.deepEqual(structuredClone(sent), [
    { type: 'harvest_action', op: 'assign', index: 1, revision: 0, seed: match.seed },
  ]);
  assert.equal(game.get().me.career.job, -1);
  const ack = change(2, 0);
  ack.players[0].career = { ...ack.players[0].career, job: 1, revision: 1, ready: 902 };
  game.sync(ack, 'assign');
  assert.equal(game.get().me.career.job, 1);
  assert.equal(game.get().pending, -1);
  assert.ok(audio.includes('upgrade'));
  const old = change(4, 2);
  delete old.players[0].career;
  game.sync(old, 'sync');
  game.assign(0);
  assert.equal(sent.length, 1);
  game.dispose();
});

test('compass tracks a field then the exposed relic, resolves on team pickup, and spends once', () => {
  const { game, sent, v } = session();
  assert.ok(game.keyDown('h'));
  assert.equal(game.get().panel, 'hunt');
  game.seekPiece(2);
  assert.equal(game.get().panel, null);
  assert.equal(game.target().name, v.center(match.relics.pieces[2].field).name);
  const found = change(2, 0);
  Object.assign(found.relics.pieces[2], { x: 15, z: 44 });
  game.sync(found);
  assert.equal(game.target().name, Farm.relics.names[2]);
  game.align();
  const shared = change(4, 2);
  shared.relics.pieces[2].by = 2;
  shared.relics.count = 1;
  shared.players.forEach((p) => (p.gears = 1));
  game.sync(shared);
  assert.equal(game.target(), null);
  game.open('hunt');
  game.modify(2);
  game.modify(1);
  assert.equal(sent.filter((x) => x.op === 'modify').length, 1);
  const ack = change(6, 4);
  ack.relics = shared.relics;
  ack.players[0].mods[2] = 1;
  game.sync(ack, 'modify');
  assert.equal(game.get().me.mods[2], 1);
  assert.equal(game.get().pending, -1);
  assert.equal(sent.at(-1).level, 0);
  game.close();
  game.dispose();
});

test('异地同时收割最多八段写入，不遗漏任何变化，不覆盖整张田表', () => {
  const { uploadRanges } = load('harvest/uploads');
  const n = Farm.size;
  for (const dirty of [
    [],
    [0],
    [n - 1],
    [0, n - 1],
    [7, 3, 99, 127, 1023, 1011, 1000, n - 4],
    Array.from({ length: 310 }, (_, i) => (i * 673) % n),
    Array.from({ length: 1050 }, (_, i) => i + 1),
  ]) {
    const parts = uploadRanges(new Set(dirty), n);
    assert.ok(parts.length <= 8);
    let last = 0;
    for (const [a, b] of parts) {
      assert.ok(last <= a && a < b && b <= n);
      last = b;
    }
    for (const k of dirty) assert.ok(parts.some(([a, b]) => a <= k && k < b));
  }
  const split = uploadRanges(new Set([92, 97, 113, n - 12, n - 1]), n);
  assert.equal(split.length, 2);
  assert.equal(
    split.reduce((s, [a, b]) => s + b - a, 0),
    34,
  );
});

test('远端采收不会更新近景穗，六辆车分散时只重写对应的成熟属性', () => {
  const { wheat } = load('harvest/wheat');
  const v = new Farmland(Farm);
  v.receive(match);
  const writes = [];
  const noop = () => {};
  let target = 0,
    counter = 0;
  const gl = {
    bindVertexArray: noop,
    bindBuffer: (_, id) => {
      target = id;
    },
    vertexAttribDivisor: noop,
    enableVertexAttribArray: noop,
    vertexAttribPointer: noop,
    drawElementsInstanced: noop,
    drawElements: noop,
    bufferSubData: (_, offset, data) => writes.push([target, offset, data.byteLength, data[0]]),
  };
  const draw = wheat(
    {
      gl,
      program: () => ({ samplers: noop, set: noop, use: noop, matrix: noop, vec: noop }),
      buffer: () => ({ id: ++counter, array: null }),
      indices: noop,
      byteAttribute: noop,
    },
    v,
    true,
    {},
  );
  const render = () => draw([], [0, 4, 131], { clock: 0, trip: { tick: 1 } }, () => true, [], []);
  render();
  const [[far], [near]] = writes;
  assert.notEqual(far, near);
  writes.length = 0;
  const ids = [1, 2, 5, 7, 10, 12].map((i) => Farm.fields[i].start + 31);
  v.receive(change(2, 0, { cuts: ids.map((i) => [i, i + 100]) }));
  render();
  assert.deepEqual(
    writes,
    ids.map((i) => [far, i * 32, 32, i + 100]),
  );
  writes.length = 0;
  const f = Farm.fields[0];
  const here = f.start + f.cols * (f.rows - 1) + Math.floor(f.cols / 2);
  v.receive(change(4, 2, { cuts: [[here, 733]] }));
  render();
  assert.equal(writes.length, 2);
  assert.equal(writes[0][3], 733);
  assert.equal(writes[1][0], near);
  writes.length = 0;
  v.receive(match);
  render();
  assert.equal(writes[0][2], Farm.size * 32);
  assert.equal(writes[1][0], near);
  // 对着反方向不再提交原来可见的麦穗，转回时恢复完整近景。
  const bytes = writes[1][2];
  writes.length = 0;
  const turn = (visible) => draw([], [0, 4, 131], { clock: 0, trip: { tick: 4 } }, visible, [], []);
  turn(() => false);
  assert.equal(writes.length, 0);
  turn((x) => x > 0);
  assert.equal(writes.length, 1);
  assert.ok(writes[0][2] > 0 && writes[0][2] < bytes);
  turn((x) => x > 0);
  assert.equal(writes.length, 1);
  render();
  assert.equal(writes[1][2], bytes);
});

test('共用磨坊，选择配方按个人修订提交，旧局不显示工坊', () => {
  const { game, sent, audio } = session();
  game.cook(1);
  assert.equal(sent.length, 0);
  game.keyDown('k');
  assert.equal(game.get().panel, 'kitchen');
  game.cook(3);
  game.cook(1);
  assert.deepEqual(structuredClone(sent), [
    { type: 'harvest_action', op: 'cook', index: 3, revision: 0, seed: match.seed },
  ]);
  assert.equal(game.get().me.kitchen.next, -1);
  const update = change(2, 0);
  update.players[0].kitchen = { ...update.players[0].kitchen, next: 3, revision: 1 };
  game.sync(update, 'cook');
  assert.equal(game.get().me.kitchen.next, 3);
  assert.equal(game.get().pending, -1);
  assert.ok(audio.includes('upgrade'));
  game.cook(3);
  assert.equal(sent.length, 1);
  game.cook(-1);
  assert.equal(sent[1].revision, 1);
  const old = change(4, 2);
  delete old.millhouse;
  delete old.players[0].kitchen;
  game.sync(old, 'sync');
  game.close();
  game.keyDown('k');
  assert.equal(game.get().panel, null);
  game.dispose();
});

test('列车班次只提示一次，选择高价作物只改变标记，收入以服务端回执为准', () => {
  const { game, sent, audio, v } = session();
  const train = {
    no: 0,
    due: 500,
    bins: [98, 0, 111, 43],
    wanted: 0,
    last: [],
    trips: 0,
    wagons: 0,
    full: 0,
    need: 98,
    permanent: 0,
    extra: 0,
    until: 0,
  };
  game.sync(change(498, 0, { train }));
  const next = {
    ...train,
    no: 1,
    due: 1000,
    last: [0, 2],
    bins: [0, 0, 13, 43],
    wanted: 1,
    trips: 1,
    wagons: 2,
    permanent: 5,
    extra: 33,
    until: 880,
  };
  game.sync(change(500, 498, { train: next }));
  game.sync(change(502, 500, { train: next }));
  assert.equal(audio.filter((k) => k === 'whistle').length, 1);
  assert.equal(game.get().match.train.extra, 33);
  game.open('map');
  const candidate = game.recommend(1);
  assert.equal(v.data.fields[candidate].crop, 1);
  assert.equal(game.get().panel, 'map');
  assert.equal(sent.length, 0);
  game.fieldFor(1);
  assert.equal(game.get().mark, candidate);
  assert.equal(game.get().match.stock, match.stock);
  game.dispose();
});

test('丰收冲刺只提交槽位、局号和个人修订，未确认不连发', () => {
  const { game, sent, audio } = session();
  game.keyDown('j');
  game.keyUp('j');
  assert.equal(game.get().panel, null);
  const init = change(2, 0, {
    rush: { limit: 3600, name: '未达标', thresholds: [1, 10, 20, 30], grade: 0 },
    mode: 'rush',
  });
  init.players[0].draft = {
    levels: Array(12).fill(0),
    branches: [0, 0, 0],
    offer: [0, 4, 9],
    rerolls: 2,
    available: 1,
    revision: 0,
  };
  game.sync(init, 'sync');
  game.keyDown('j');
  assert.equal(game.get().panel, 'rush');
  game.draft(-1);
  game.draft(0);
  assert.deepEqual(structuredClone(sent), [
    { type: 'harvest_action', op: 'draft', seed: match.seed, index: -1, revision: 0 },
  ]);
  const next = structuredClone(init);
  next.frame = 4;
  next.base = 2;
  Object.assign(next.players[0].draft, { revision: 1, rerolls: 1, offer: [1, 5, 10] });
  game.sync(next, 'draft');
  assert.ok(audio.includes('upgrade'));
  game.draft(1);
  assert.equal(sent[1].revision, 1);
  assert.equal(sent[1].index, 1);
  const done = structuredClone(next);
  done.frame = 6;
  done.base = 4;
  Object.assign(done.players[0].draft, { revision: 2, available: 0, branches: [0, 1, 0] });
  game.sync(done, 'draft');
  game.draft(2);
  assert.equal(sent.length, 2);
  assert.equal(game.get().pending, -1);
  assert.equal(clock(Math.ceil((done.rush.limit - 3599) / 20)), '00:01');
});
