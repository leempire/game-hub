import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';

const ts = createRequire(new URL('../app/package.json', import.meta.url))('typescript');
const code = ts.transpileModule(
  readFileSync(new URL('../app/src/sceneAudio.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;

function mixer(mode) {
  const log = [];
  const echo = (key) => (...args) => log.push([key, ...args]);
  const player = { pause: echo('pause'), play: echo('play'), release: echo('release') };
  const bank = {
    load(uri) {
      echo('load')(uri);
      return mode === 'asset' ? 3 : 0;
    },
    change: echo('change'), stop: echo('stop'), play: echo('start'), free: echo('free'),
  };
  const require = (name) => ({
    'expo': { requireOptionalNativeModule: () => mode === 'missing' ? null : bank },
    'react-native': { Platform: { OS: 'android' } },
    'expo-audio': { createAudioPlayer: () => player },
    'expo-asset': { Asset: { fromModule: () => ({ uri: 'assets_ridge_step' }) } },
  })[name];
  const api = {};
  runInNewContext(code, { exports: api, require });
  return { audio: api.mixer({ wind: 1 }), log };
}

test('安卓场景混音复用内嵌音频，静音和离场停止所有播放', () => {
  const { audio, log } = mixer('asset');
  audio.resume();
  audio.layer('wind', 0, 1);
  assert.equal(log.length, 0);
  audio.layer('wind', 0.21, 1);
  audio.layer('wind', 0.211, 1.001);
  audio.layer('wind', 0.25, 1.08);
  audio.silence();
  audio.resume();
  audio.layer('wind', 0.33);
  audio.dispose();
  assert.deepEqual(log, [
    ['load', 'assets_ridge_step'], ['change', 3, 0.21, 1], ['start', 3, true],
    ['change', 3, 0.25, 1.08], ['stop', 3], ['change', 3, 0.33, 1],
    ['start', 3, true], ['free', 3],
  ]);
});
test('开发环境缺少原生扩展或内嵌素材仍能通过 Expo 播放', () => {
  for (const mode of ['missing', 'remote']) {
    const { audio, log } = mixer(mode);
    audio.start('wind', false, 0.4);
    audio.silence();
    audio.dispose();
    assert.deepEqual(log.slice(-3), [['play'], ['pause'], ['release']]);
  }
});
