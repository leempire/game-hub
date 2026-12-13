import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  newBattle,
  nextView,
  opponentSlot,
  position,
  promptFor,
  resultName,
  rowSlots,
  stepTime,
  targets,
} from '../app/src/islePack.ts';

test('only complete starts and syncs can reset the crew or enter another match', () => {
  const start = {
    match_id: 'a',
    revision: 0,
    guide: { pets: {} },
    last: null,
    ready: { black: false, white: false },
  };
  assert.equal(nextView(null, start, false), null);
  const first = nextView(null, start, true);
  const battle = nextView(first, { match_id: 'a', revision: 4, last: { number: 1 } }, false);
  assert.strictEqual(battle.guide, first.guide);
  assert.ok(newBattle(first, battle));
  const shop = nextView(battle, { match_id: 'a', revision: 5 }, false);
  assert.strictEqual(shop.last, battle.last);
  assert.ok(!newBattle(battle, shop));
  const ready = nextView(shop, { match_id: 'a', revision: 5, ready: { black: false, white: true } }, false);
  assert.equal(ready.ready.white, true);
  assert.strictEqual(nextView(ready, start, true), ready);
  assert.strictEqual(nextView(ready, { ...start, match_id: 'b' }, false), ready);
  const final = nextView(ready, { ...ready, winner: 'white', reason: 'surrender' }, false);
  assert.strictEqual(nextView(final, ready, false), final);
  assert.ok(!newBattle(null, final));
  assert.ok(newBattle(ready, { ...final, reason: 'victories', last: { number: 2 } }));
  const restart = nextView(final, { ...start, match_id: 'b' }, true);
  assert.equal(restart.last, null);
  assert.equal(restart.revision, 0);
});

test('picking a shop offer or a crew slot uses distinct server actions at the same indices', () => {
  const moves = ['recruit', 'upgrade', 'replace', 'wear', 'feed', 'swap', 'merge'].map(op => ({
    op,
    source: 1,
    target: 3,
  }));
  moves.push({ op: 'flag', target: 3 }, { op: 'sell', source: 1 }, { op: 'recruit', source: 3, target: 1 });
  assert.deepEqual(targets(moves, { from: 'market', index: 1 }, 3), moves.slice(0, 5));
  assert.deepEqual(targets(moves, { from: 'team', index: 1 }, 3), moves.slice(5, 7));
  assert.deepEqual(targets(moves, { from: 'rival', index: 1 }, 3), []);
  assert.deepEqual(targets(moves, null, 1), []);
  assert.deepEqual(targets(moves, { from: 'team', index: 1 }, 2), []);
  assert.deepEqual(targets([], { from: 'market', index: 1 }, 3), []);
});

test('replacement, selling, merging and changing gear visibly state what is lost', () => {
  const g = {
    team: [
      { name: '舟龟', refund: 2 },
      { name: '舟龟', charm: 'seed', replace_cost: 1 },
    ],
    market: [{ key: 'hare' }, { key: 'shell' }],
    guide: { pets: { hare: { name: '芽兔' } }, supplies: { seed: { name: '新芽' }, shell: { name: '珍珠扣' } } },
  };
  const act = (op, source = 0) => promptFor(g, { op, source, target: 1 });
  assert.match(act('replace'), /一星芽兔.*上路后援.*舟龟.*1 金币.*保留/);
  assert.match(act('sell'), /舟龟.*2 金币.*失去/);
  assert.match(act('merge'), /合并.*星数.*点心/);
  assert.match(act('wear', 1), /珍珠扣.*失去.*新芽/);
  assert.equal(act('swap'), '');
  assert.equal(act('upgrade'), '');
});

test('cross-lane clashes move only the two leads and preserve the viewer perspective', () => {
  assert.deepEqual(rowSlots('black', 0), [1, 0, 4, 5]);
  assert.deepEqual(rowSlots('white', 0), [5, 4, 0, 1]);
  assert.deepEqual(rowSlots('white', 1), [7, 6, 2, 3]);
  assert.deepEqual([0, 1, 2, 3].map(position), ['上路先锋', '上路后援', '下路先锋', '下路后援']);
  const step = { kind: 'clash', sources: [0, 0, 1, 6, 7], targets: [6, 7, 0] };
  assert.equal(opponentSlot(step, 0), 6);
  assert.equal(opponentSlot(step, 6), 0);
  assert.equal(opponentSlot(step, 1), undefined);
  assert.equal(opponentSlot({ ...step, kind: 'spark' }, 0), undefined);
  assert.ok(stepTime(step) > stepTime({ kind: 'buff' }));
  assert.equal(resultName('draw', 'white'), '平局');
  assert.equal(resultName('black', 'white'), '失利');
});

test('the two portrait sheets, supplies and scenes ship alongside seven distinct audio cues', () => {
  const folder = new URL('../app/assets/isle_pack/', import.meta.url);
  const files = readdirSync(folder);
  const images = files.filter(name => name.endsWith('.webp'));
  const sounds = files.filter(name => name.endsWith('.wav'));
  assert.equal(images.length, 6);
  assert.equal(sounds.length, 7);
  const sources = ['IslePackArt.tsx', 'islePackAudio.ts']
    .map(name => readFileSync(new URL('../app/src/' + name, import.meta.url), 'utf8'))
    .join('\n');
  const lengths = new Set();
  for (const name of files) {
    assert.ok(sources.includes('../assets/isle_pack/' + name));
    const data = readFileSync(new URL(name, folder));
    assert.equal(data.toString('ascii', 0, 4), 'RIFF');
    assert.equal(data.toString('ascii', 8, 12), images.includes(name) ? 'WEBP' : 'WAVE');
    if (sounds.includes(name)) {
      assert.equal(data.readUInt32LE(24), 24000);
      assert.equal(data.readUInt16LE(34), 16);
      lengths.add(data.length);
      let peak = 0;
      for (let i = 44; i < data.length; i += 2) peak = Math.max(peak, Math.abs(data.readInt16LE(i)));
      assert.ok(peak > 2000 && peak < 30000);
    }
  }
  assert.equal(lengths.size, 7);
});
