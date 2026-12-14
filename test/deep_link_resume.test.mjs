import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
const require = createRequire(new URL('../app/package.json', import.meta.url));
const ts = require('typescript'), exports = {};
const code = ts.transpileModule(readFileSync(new URL('../app/src/deepLink.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
runInNewContext(code, { exports, URL, require: name => name === 'react-native'
  ? { Platform: { OS: 'android' } } : { getInitialURL: async () => null } });
const open = exports.destinationAlreadyOpen;
test('late initial room link never reopens a room after any of its games is already on top', () => {
  const target = { screen: 'Room', params: { code: 'ABC123' } };
  for (const name of ['Room', 'Gomoku', 'Xiangqi', 'Dots', 'Uno', 'Stasis', 'Harvest', 'UltimateTicTacToe', 'Spider'])
    assert.equal(open(target, { name, params: { code: 'ABC123' } }), true, name);
});
test('a different room, profile or read-only spectator never consumes a player room link', () => {
  const target = { screen: 'Room', params: { code: 'ABC123' } };
  assert.equal(open(target, { name: 'Dots', params: { code: 'OTHER1' } }), false);
  assert.equal(open(target, { name: 'Profile' }), false);
  assert.equal(open(target, { name: 'Watch', params: { code: 'ABC123' } }), false);
  assert.equal(open(target, undefined), false);
});

test('chat startup links preserve numeric user IDs and never match unrelated rooms', async () => {
  const load = path => {
    const result = {};
    runInNewContext(code, { exports: result, URL, Number, window: { location: { pathname: path } },
      require: name => name === 'react-native' ? { Platform: { OS: 'web' } } : { getInitialURL: async () => null } });
    return result;
  };
  const chat = load('/chat/42');
  const route = await chat.takePendingRoute();
  assert.equal(route.screen, 'Chat'); assert.equal(route.params.userId, 42);
  assert.equal(chat.destinationAlreadyOpen(route, { name: 'Chat', params: { userId: 42 } }), true);
  assert.equal(chat.destinationAlreadyOpen(route, { name: 'Chat', params: { userId: 43 } }), false);
  assert.equal(chat.destinationAlreadyOpen(route, { name: 'Room', params: { code: 'ABC123' } }), false);
  for (const invalid of ['/chat/0', '/chat/-2', '/chat/NaN', '/chat/1.5', '/chat/9007199254740992'])
    assert.equal(await load(invalid).takePendingRoute(), null, invalid);
});

test('Cape restores a solo voyage link exactly once, including after login', async () => {
  for (const path of ['/cape', 'gamehub://cape', 'exp://host/--/cape']) {
    const entry = {};
    runInNewContext(code, { exports: entry, URL, require: name => name === 'react-native'
      ? { Platform: { OS: 'android' } } : { getInitialURL: async () => path } });
    const target = await entry.takePendingRoute();
    assert.equal(target.screen, 'Cape');
    assert.equal(entry.destinationAlreadyOpen(target, { name: 'Cape' }), true);
    assert.equal(entry.destinationAlreadyOpen(target, { name: 'Room' }), false);
    assert.equal(await entry.takePendingRoute(), null);
  }
});

for (const name of ['Ridge', 'Wild', 'Paperwing', 'Masque']) test(name+' restores a solo journey link once, including after login', async () => {
  const route = name.toLowerCase();
  for (const path of ['/' + route, 'gamehub://' + route, 'exp://host/--/' + route]) {
    const entry = {};
    runInNewContext(code, { exports: entry, URL, require: name => name === 'react-native'
      ? { Platform: { OS: 'android' } } : { getInitialURL: async () => path } });
    const target = await entry.takePendingRoute();
    assert.equal(target.screen, name);
    assert.equal(entry.destinationAlreadyOpen(target, { name }), true);
    assert.equal(entry.destinationAlreadyOpen(target, { name: 'Room' }), false);
    assert.equal(await entry.takePendingRoute(), null);
  }
});

test('harvest room links keep the code across sign in and avoid a nested duplicate', async () => {
  const entry = {};
  runInNewContext(code, { exports: entry, URL, require: name => name === 'react-native'
    ? { Platform: { OS: 'android' } } : { getInitialURL: async () => 'gamehub://harvest/abc123' } });
  const target = await entry.takePendingRoute();
  assert.equal(target.screen, 'Harvest');
  assert.equal(target.params.code, 'ABC123');
  assert.equal(entry.destinationAlreadyOpen(target, {name: 'Harvest', params: target.params}), true);
  assert.equal(await entry.takePendingRoute(), null);
});

test('ridge-party links resume the correct party and leave the solo route distinct', async () => {
  const entry = {};
  runInNewContext(code, { exports: entry, URL, require: name => name === 'react-native'
    ? { Platform: { OS: 'android' } } : { getInitialURL: async () => 'gamehub://ridge-party/abc123' } });
  const target = await entry.takePendingRoute();
  assert.equal(target.screen, 'RidgeParty');
  assert.equal(target.params.code, 'ABC123');
  assert.equal(entry.destinationAlreadyOpen(target, {name: 'Ridge'}), false);
  const current = { name: 'RidgeParty', params: target.params };
  assert.equal(entry.destinationAlreadyOpen(target,current), true);
  assert.equal(entry.destinationAlreadyOpen({screen:'Room',params:target.params},current),true);
  assert.equal(await entry.takePendingRoute(), null);
});
