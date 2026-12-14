import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import * as finder from '../app/src/gameFinder.ts';
import { createLibrary, recentKeys } from '../app/src/gameLibrary.ts';

const require = createRequire(new URL('../app/package.json', import.meta.url));
const ts = require('typescript'),
  catalog = {};
const source = readFileSync(new URL('../app/src/games.tsx', import.meta.url), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
}).outputText;
runInNewContext(code, { exports: catalog, require: key => (key === './gameFinder' ? finder : {}) });
const index = finder.indexGames(catalog.HOME_GAMES, catalog.HOME_GAME_CATEGORIES);
const all = Array.from(index, row => row.game.key);
const known = new Set(all);
const keys = (...args) => finder.findGames(index, ...args).map(g => g.key);
const search = (q, cat = 'all', size = 0, list) => keys(q, cat, size, list);
const flush = () => new Promise(resolve => setImmediate(resolve));

test('the complete catalogue can be found by title, spelling, short name, key and initials', () => {
  assert.deepEqual(search(''), all);
  assert.equal(new Set(all).size, all.length);
  for (const { game, names } of index) {
    for (const text of [game.title, game.short, game.key, names[3], names[4]]) {
      assert.ok(text.length && search(text).includes(game.key), [text, game.key]);
    }
    assert.equal(search(game.title)[0], game.key);
  }
  for (const [text, key] of Object.entries({
    ＸＹＸＧ: 'starfall',
    '推塔 灵脉': 'starfall',
    'xingyun xiagu': 'starfall',
    SY: 'revolution',
    数演: 'revolution',
    黑白棋: 'reversi',
    猜颜色: 'color_duel',
    宠物自走棋: 'isle_pack',
    '双人 fdst': 'isle_pack',
    'auto battler': 'isle_pack',
    hszy: 'paperwing',
    '纸飞机': 'paperwing',
    '上海 飞行': 'paperwing',
    qmjc: 'masque',
    '扑克 构筑': 'masque',
    '戏面': 'masque',
    jwhx: 'cape',
    yjzz: 'wild',
    '动物 捕猎': 'wild',
    '金雕 飞行': 'wild',
    fsyy: 'harvest',
    '割麦子 联机': 'harvest',
    '3D 增量': 'harvest',
    wlxj: 'ridge',
    '摄影 开放世界': 'ridge',
    '3D 模拟器': 'cape',
    黄金矿工: 'gold_miner',
    '蜘蛛 接龙': 'spider',
    塔防: 'stasis',
    ｕＮｏ: 'uno',
    2048: '2048',
  }))
    assert.equal(search(text)[0], key, text);
  assert.deepEqual(search('词库里没有'), []);
});

test('party and category intersect with text and personal lists without new seat rules', () => {
  assert.deepEqual(search('双人 推塔'), ['starfall']);
  assert.deepEqual(search('4人', 'coop').sort(), ['abyss', 'harvest', 'ridge', 'stasis', 'turtle_soup']);
  assert.deepEqual(search('合影', 'coop', 6), ['ridge']);
  assert.deepEqual(search('喀纳斯', 'single', 1), ['ridge']);
  assert.deepEqual(search('结伴', 'all', 7), []);
  assert.deepEqual(search('徒步 两人', 'single'), []);
  assert.deepEqual(search('', 'all', 10), ['starfall']);
  assert.deepEqual(search('', 'single', 2), []);
  assert.deepEqual(search('', 'all', 3, ['starfall', 'guandan', 'doudizhu']), ['starfall', 'doudizhu']);
  assert.deepEqual(search('', 'all', 0, []), []);
  assert.deepEqual(search('', 'all', 0, ['starfall', 'unknown', 'starfall', 'revolution']), [
    'starfall',
    'revolution',
  ]);
  for (const { game } of index) {
    const [lo, hi] = game.players;
    assert.ok(lo >= 1 && (hi === null || hi >= lo));
    assert.ok(search('', 'all', lo).includes(game.key));
    if (hi != null) assert.ok(!search('', 'all', hi + 1).includes(game.key));
    if (lo > 1) assert.ok(!search('', 'all', lo - 1).includes(game.key));
  }
});

test('a late read preserves early taps and serializes rapid edits per account', async () => {
  let resolve,
    writing = false;
  const saved = new Map();
  const storage = {
    getItem: key =>
      saved.get(key) ??
      new Promise(done => {
        resolve = done;
      }),
    async setItem(key, value) {
      assert.equal(writing, false);
      writing = true;
      await Promise.resolve();
      saved.set(key, value);
      writing = false;
    },
  };
  const a = createLibrary(storage, 7, known);
  const unsub = a.subscribe(() => {});
  a.toggle('starfall');
  a.visit('revolution', 100);
  resolve(
    JSON.stringify({ stars: ['ludo', 'ludo', 'starfall', 'retired'], played: [null, { key: 'fish', at: 50 }] }),
  );
  await flush();
  assert.deepEqual(a.getSnapshot().stars, ['starfall', 'ludo']);
  a.toggle('starfall');
  a.toggle('fish');
  a.setLayout('list');
  a.visit('fish', 150);
  a.visit('fish', 160);
  unsub();
  await flush();
  const b = createLibrary(storage, 7, known);
  b.subscribe(() => {});
  await flush();
  assert.deepEqual(a.getSnapshot(), b.getSnapshot());
  assert.deepEqual(b.getSnapshot().stars, ['fish', 'ludo']);
  assert.deepEqual(b.getSnapshot().played, [
    { key: 'fish', at: 160 },
    { key: 'revolution', at: 100 },
  ]);
  const other = createLibrary(storage, 8, known);
  other.subscribe(() => {});
  resolve('{bad JSON');
  await flush();
  assert.deepEqual(other.getSnapshot().stars, []);
  assert.equal(other.getSnapshot().layout, 'grid');
});

test('storage errors keep play and favorites functional, without overwriting unread data', async () => {
  let writes = 0;
  const a = createLibrary(
    {
      async getItem() {
        throw Error('offline');
      },
      async setItem() {
        writes++;
      },
    },
    2,
    known,
  );
  a.toggle('starfall');
  await flush();
  a.toggle('ludo');
  await flush();
  assert.equal(writes, 0);
  assert.equal(a.getSnapshot().temporary, true);
  assert.deepEqual(a.getSnapshot().stars, ['ludo', 'starfall']);
  const b = createLibrary(
    {
      async getItem() {
        return null;
      },
      async setItem() {
        throw Error('quota');
      },
    },
    2,
    known,
  );
  b.visit('revolution', 100);
  await flush();
  assert.ok(b.getSnapshot().temporary);
  assert.equal(b.getSnapshot().played[0].key, 'revolution');
});

test('local solo visits and server results merge by time with no unknown or duplicate games', () => {
  const at = Date.UTC(2026, 11, 1);
  const local = [
    { key: 'revolution', at },
    { key: 'lighthouse', at: at - 5000 },
  ];
  const server = ['fish', 'revolution', 'starfall', 'old', 'starfall'].map((game, i) => ({
    game,
    last_played_at: new Date(at + 1000 - 1000 * i).toISOString(),
  }));
  assert.deepEqual(recentKeys(known, local, server), ['fish', 'revolution', 'starfall', 'lighthouse']);
});
