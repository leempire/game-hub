import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const require = createRequire(new URL('../app/package.json', import.meta.url));
const ts = require('typescript');
const source = readFileSync(new URL('../app/src/revolutionNumbers.ts', import.meta.url), 'utf8');
const helpers = {};
runInNewContext(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: helpers });
const { shiftCount, sliderStep, fittedSize, percentage } = helpers;

test('stepper keeps integers above Number precision exact and never steps below one', () => {
  for (const text of ['2', '9', '10', '100', '91199', '9007199254740993', '1' + '0'.repeat(39)]) {
    for (const sign of [1, -1]) assert.equal(shiftCount(text, sign), String(BigInt(text) + BigInt(sign)));
  }
  assert.equal(shiftCount('1', -1), null);
  assert.equal(shiftCount('9'.repeat(40), 1), null);
  for (const invalid of ['0', '-1', '0.5', '1e33', '', 'NaN']) assert.equal(shiftCount(invalid, 1), null);
});

test('track includes both ends and supports a tenth of a percentage point', () => {
  assert.equal(sliderStep(50, 0, 12), 0);
  assert.equal(sliderStep(-6, 280, 12), 0);
  assert.equal(sliderStep(140, 280, 12), 500);
  assert.equal(sliderStep(880, 280, 12), 1000);
  for (let i = 0; i <= 1000; i++) assert.equal(sliderStep(12 + i * 0.24, 264, 12), i);
  assert.equal(percentage(0), '1 次');
  assert.equal(percentage(275), '27.5%');
  assert.equal(percentage(1000), '100%');
});

test('readouts preserve the configured font for short values and fit mixed numbers and text', () => {
  assert.equal(fittedSize('9.99', 55, 14), 14);
  const description = '每级让单个程序的产量翻倍';
  assert.equal(fittedSize(description, 142, 13), 11);
  for (let width = 112; width <= 170; width++) {
    assert.ok(Math.ceil(fittedSize(description, width, 13)) * description.length <= width);
  }
  assert.ok(fittedSize('1.9e150', 54, 14) < 13);
  assert.ok(fittedSize('9999999999999', 126, 18) <= 15);
  assert.ok(fittedSize('每秒产出 9.876e198 神经网络', 200, 14) >= 12);
});
