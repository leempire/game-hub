import test from 'node:test';
import assert from 'node:assert/strict';
import { spiderHint } from '../app/src/spider.ts';

test('蜘蛛提示优先推荐完成牌组，其次翻开暗牌', () => {
  const columns = [[9, 8], [10], [null, 4], [5], [13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2], [1]];
  const connect = { source: 0, index: 0, target: 1 };
  const reveal = { source: 2, index: 1, target: 3 };
  const complete = { source: 5, index: 0, target: 4 };
  const before = columns.map(column => [...column]);
  assert.equal(spiderHint({ columns, legal_moves: [connect, reveal, complete] }).move, complete);
  const hint = spiderHint({ columns, legal_moves: [connect, reveal] });
  assert.equal(hint.move, reveal);
  assert.equal(hint.effect, '翻开一张暗牌');
  assert.deepEqual(columns, before);
});

test('蜘蛛提示保留能推进的合法移牌，跳过整列平移到空位', () => {
  const columns = [[9, 8], [], [9]];
  const exchange = { source: 0, index: 0, target: 1 };
  const split = { source: 0, index: 1, target: 2 };
  assert.equal(spiderHint({ columns, legal_moves: [exchange] }), null);
  assert.equal(spiderHint({ columns, legal_moves: [exchange, split] }).move, split);
});
