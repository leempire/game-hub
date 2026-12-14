import test from 'node:test';
import assert from 'node:assert/strict';
import { exact, factor, geometry, moved, settings, short, spread } from '../app/src/masque/format.ts';

test('常规数字、小数倍率与几十位大整数均保持精度，桌面只显示缩写', () => {
  assert.equal(short(999999), '999999');
  assert.equal(short(4100200), '410万');
  assert.equal(short(123456789), '1.23亿');
  assert.equal(short('987654321123456789987654321'), '9.87e26');
  assert.equal(exact('987654321123456789987654321'), '987,654,321,123,456,789,987,654,321');
  assert.equal(factor(105), '1.05');
  assert.equal(factor(320), '3.2');
  assert.equal(factor('12345678912345678932', true), '123,456,789,123,456,789.32');
  for (let digits = 1; digits <= 95; digits++) {
    assert(short('9'.repeat(digits)).length <= 7);
  }
});

test('横竖方向一致，计分条和控制栏不挤手牌，桌面容纳完整牌组', () => {
  for (const [w,h] of [[568,275],[568,320],[640,360],[844,390],[896,414],[1366,768],[1920,1080]]) {
    const a = geometry(w,h), b = geometry(h,w);
    assert.deepEqual(a.u(90), b.u(90));
    assert(a.top + a.row + a.strip + a.lower + a.foot <= h);
    assert(a.area <= w && a.top >= 44 && a.foot >= 44 && a.cardH >= 62);
    assert.equal(a.rotated, false);
    assert.equal(b.rotated, true);
    for (const count of [7,8,9,11]) {
      const row = spread(a.area - 32, Math.floor(a.cardH * .704), count, a.u(9));
      assert(row.width <= a.area - 31);
      assert(row.step >= 40);
    }
  }
});

test('换位不改输入，不会生成不存在的牌，损坏的偏好设置可恢复', () => {
  const ids = [51,31,2,4];
  assert.deepEqual(moved(ids,1,3), [51,2,4,31]);
  assert.deepEqual(moved(ids,3,0), [4,51,31,2]);
  assert.deepEqual(moved(ids,-1,3), [51,31,2,4]);
  assert.deepEqual(ids, [51,31,2,4]);
  assert.equal(settings('{"keys":false}').keys, false);
  assert.deepEqual(settings('{'), {keys:true,sound:true,speed:1});
  assert.deepEqual(settings('{"sound":false,"speed":0}'), {keys:true,sound:false,speed:0});
  assert.deepEqual(settings('{"speed":-3}'), {keys:true,sound:true,speed:1});
});
