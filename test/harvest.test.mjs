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
