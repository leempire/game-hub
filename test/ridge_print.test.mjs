import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const ts = createRequire(new URL('../app/package.json', import.meta.url))('typescript');
function load(file, deps) {
  const src = readFileSync(new URL('../app/src/ridge/' + file + '.ts', import.meta.url), 'utf8');
  const js = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  runInNewContext(js, { exports, require: (name) => deps[name] });
  return exports;
}

const shot = { x: 1, y: 8, z: -9, yaw: 2, pitch: -0.08, zoom: 1, tick: 480, aspect: 2.4, no: 31 };

test('成片按拍摄画幅定边长，取快门时的机位、光照和时刻', () => {
  const { printSize, still } = load('photo', { './photoFile': {} });
  for (const aspect of [0.2, 0.54, 1, 1.9, 2.3, 5]) {
    const { width, height } = printSize(aspect, 1920);
    assert.equal(Math.max(width, height), 1920);
    assert.ok(Math.abs(width / height - aspect) < 0.007);
  }
  for (const ratio of [NaN, Infinity, 0, 0.19, 5.1]) assert.throws(() => printSize(ratio, 800));
  const frame = still(shot, 30, 1.6);
  assert.equal(frame.trip.y, 6.4);
  assert.equal(frame.shot, shot);
  assert.equal(frame.clock, 16);
});

test('离屏显存不足时降档，保留 24 位深度，导出只处理一张，完成后回收', async () => {
  let resolve,
    release = 0;
  const files = [];
  const { attachPrinter, savePhoto } = load('photo', {
    './photoFile': {
      writePhoto: (_, target, name) =>
        new Promise((done) => {
          files.push([target.width, target.height, name]);
          resolve = done;
        }),
    },
  });
  const pool = {
    release() {
      release++;
    },
    target(width, height, sharp, depth) {
      if (width > 1280) throw Error('out of memory');
      return { width, height, depth };
    },
  };
  const device = {
    gl: {
      getError() {
        return 0;
      },
    },
    temporary: () => pool,
    targetView() {},
  };
  const game = {};
  const detach = attachPrinter(
    game,
    device,
    (f, level, target) => {
      assert.equal(f.shot, shot);
      assert.equal(target.depth, 24);
      assert.equal(level, 0);
    },
    'high',
    30,
    1.6,
  );
  const first = savePhoto(game, shot);
  await assert.rejects(savePhoto(game, { ...shot, no: 32 }), /上一张/);
  assert.equal(files.length, 1);
  assert.deepEqual(files[0].slice(0, 2), [1280, 533]);
  assert.match(files[0][2], /^Wuling-\d+-31\.jpg$/);
  assert.equal(release, 1);
  resolve('saved');
  assert.equal(await first, 'saved');
  assert.equal(release, 2);
  detach();
  await assert.rejects(savePhoto(game, shot), /加载/);
});

function native(version, publish, choice) {
  const events = [];
  const file = 'file:///cache/GLView/frame.jpeg';
  const { writePhoto } = load('photoFile', {
    'react-native': { Platform: { Version: version } },
    'expo-file-system/legacy': {
      StorageAccessFramework: {
        getUriForDirectoryInRoot: () => 'Pictures',
        requestDirectoryPermissionsAsync: async () => choice,
        createFileAsync: async () => 'content://chosen/picture.jpg',
        writeAsStringAsync: async (path, bytes) => events.push([path, bytes]),
      },
      EncodingType: { Base64: 'base64' },
      readAsStringAsync: async () => 'encoded',
      deleteAsync: async (path) => events.push(['delete', path]),
    },
    'expo-gl': {
      GLView: {
        takeSnapshotAsync: async (_, options) => {
          events.push([options.framebuffer, options.format, options.rect.width, options.rect.height]);
          return { uri: file };
        },
      },
    },
    '../packSource': {
      packStorage: {
        savePhoto: async (uri, name) => {
          events.push(['publish', uri, name]);
          if (!publish) throw Error('disk full');
        },
      },
    },
  });
  const run = () =>
    writePhoto(
      {
        flushEXP() {
          events.push('flush');
        },
      },
      { fb: 'photo', width: 1080, height: 1920 },
      '1.jpg',
    );
  return { run, events, file };
}

test('安卓照片只写新条目，媒体库成功或失败都清理 GL 临时文件', async () => {
  for (const ok of [true, false]) {
    const { run, events, file } = native(29, ok);
    if (ok) assert.equal(await run(), '已存相册');
    else await assert.rejects(run(), /disk full/);
    assert.deepEqual(events, [
      'flush',
      ['photo', 'jpeg', 1080, 1920],
      ['publish', file, '1.jpg'],
      ['delete', file],
    ]);
  }
});

test('旧安卓取消选目录时不留下文件，授权后只写用户选中的目录', async () => {
  for (const granted of [false, true]) {
    const { run, events, file } = native(28, false, { granted, directoryUri: 'content://chosen' });
    assert.equal(await run(), granted ? '已保存' : '已取消');
    assert.deepEqual(events.slice(2), [
      ...(granted ? [['content://chosen/picture.jpg', 'encoded']] : []),
      ['delete', file],
    ]);
  }
});
