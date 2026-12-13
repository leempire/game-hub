// Use the real Metro registry and the real mixer, replacing only native playback and file imports.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const require = createRequire(new URL('../app/package.json', import.meta.url));
const ts = require('typescript');
const folder = new URL('../app/assets/revolution/', import.meta.url);
function load(name, resolve, extra = '', mock = {}) {
  const source = readFileSync(new URL(`../app/src/${name}.ts`, import.meta.url), 'utf8');
  const code = ts.transpileModule(source + extra, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  runInNewContext(code, { exports, require: resolve, ...mock });
  return exports;
}

const assets = load('revolutionArt', path => path.replace('../assets/revolution/', ''));
const { art, background, clips } = assets;
const sequence = (name, count) => Array.from({ length: count }, (_, i) => name+i);

test('every resource, card and navigation illustration has its own WebP cell', () => {
  const expected = ['particle', 'thunder', 'dirt', 'brain', 'dark', 'chaos', 'material', 'secret', 'storage',
    'thinking', 'neutral', 'science', 'explode', 'darkEnergy', 'album', 'trophy',
    ...sequence('item', 22), ...sequence('dirt', 11), ...sequence('tech', 5), ...sequence('dark', 10)];
  assert.deepEqual(Object.keys(art).sort(), expected.sort());
  const slots = new Set(), sheets = new Set();
  for (const { source, row, column } of Object.values(art)) {
    assert.ok(row >= 0 && row <= 3 && column >= 0 && column <= 3);
    slots.add([source, row, Math.floor(column)].join(':'));
    sheets.add(source);
  }
  assert.equal(slots.size, expected.length);
  assert.equal(sheets.size, 4);
  for (const image of [...sheets, background]) {
    const bytes = readFileSync(new URL(image, folder));
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    assert.equal(bytes.readUInt32LE(4)+8, bytes.length);
  }
  assert.deepEqual(readdirSync(folder).sort(), [...sheets, background, ...Object.values(clips)].sort());
});

test('short sounds are unique, non-silent PCM with a safe peak and no hard cuts', () => {
  const sounds = new Set();
  for (const [name, path] of Object.entries(clips)) {
    if (name === 'music') continue;
    const bytes = readFileSync(new URL(path, folder));
    assert.equal(bytes.toString('ascii', 8, 12), 'WAVE');
    assert.equal(bytes.readUInt32LE(40), bytes.length - 44);
    assert.equal(bytes.readUInt16LE(34), 16);
    const samples = new Int16Array(bytes.buffer, bytes.byteOffset+44, (bytes.length-44)/2);
    let peak = 0;
    for (const value of samples) peak = Math.max(peak, Math.abs(value));
    assert.ok(peak > 1000 && peak < 30000, name);
    assert.equal(samples[0], 0, name);
    assert.equal(samples.at(-1), 0, name);
    sounds.add(bytes.toString('base64'));
  }
  assert.equal(sounds.size, 12);
});

function phone() {
  let clock = 0;
  const players = [], played = [];
  const modules = {
    'react-native': { Platform: { OS: 'android' } },
    './revolutionArt': assets,
    'expo-audio': {
      createAudioPlayer(path) {
        const player = {
          path, playing: false, released: false,
          play() { assert.ok(!this.released); this.playing = true; played.push(path); },
          seekTo: () => Promise.resolve(),
          pause() { this.playing = false; },
          release() { assert.ok(!this.released); this.released = true; this.playing = false; },
        };
        players.push(player);
        return player;
      },
    },
  };
  const { mixer, readSettings } = load('revolutionSound', name => modules[name],
    '\nexport { mixer, readSettings };', { Date: { now: () => clock } });
  return { audio: mixer(), readSettings, players, played, advance() { clock += 100; } };
}

test('old toggles survive migration and invalid volumes fall back to the default mix', () => {
  const { readSettings } = phone();
  assert.deepEqual({ ...readSettings('{"music":true,"effects":false}') },
    { music: true, effects: false, musicVolume: 40, effectsVolume: 60 });
  assert.deepEqual({ ...readSettings('{"music":"no","musicVolume":8800,"effectsVolume":20}') },
    { music: false, effects: true, musicVolume: 40, effectsVolume: 20 });
});

test('rapid taps rotate cues, pause pending seeks on blur and release native audio', async () => {
  const { audio, players, played, advance } = phone();
  const mix = { music: true, effects: true, musicVolume: 40, effectsVolume: 60 };
  audio.update(true, mix);
  const track = players[0];
  assert.ok(track.loop && track.volume > 0);
  const initial = track.volume;
  audio.update(true, { ...mix, musicVolume: 20 });
  assert.equal(track.volume, initial / 2);
  for (const key of ['compile','compile','compile','build','build']) {
    audio.play(key);
    audio.play(key);
    advance();
  }
  assert.deepEqual(played, [clips.music, clips.compile1, clips.compile2, clips.compile3, clips.build1, clips.build2]);
  audio.play('build');
  audio.update(false, mix);
  await Promise.resolve();
  assert.equal(played.length, 6);
  assert.ok(players.every(p => !p.playing));
  audio.update(true, { ...mix, music: false });
  for (const key of ['tech','error','upgrade','restart','unlock','click']) audio.play(key);
  assert.ok(players.filter(p => !p.released).length <= 6);
  assert.ok(players.filter(p => p.playing).length <= 3);
  audio.dispose();
  assert.ok(players.every(p => p.released));
});

test('starting music after six effects evicts an idle player', () => {
  const { audio, players } = phone();
  const mix = { music: false, effects: true, musicVolume: 40, effectsVolume: 60 };
  audio.update(true, mix);
  for (const key of ['tech','error','upgrade','restart','unlock','click']) audio.play(key);
  audio.update(true, { ...mix, music: true });
  assert.equal(players.filter(p => !p.released).length, 6);
  assert.equal(players.filter(p => p.playing && p.loop).length, 1);
  audio.dispose();
});
