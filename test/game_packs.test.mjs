import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { runInNewContext } from 'node:vm';
import generator from '../app/pack-assets.cjs';

const ts = createRequire(new URL('../app/package.json', import.meta.url))('typescript');
const code = ts.transpileModule(readFileSync(new URL('../app/src/packTransfer.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const api = {};
runInNewContext(code, { exports: api });
const { makeTransfer, packSize, packError, packInventory, inspectPacks } = api;
const { compile, digest } = generator;

test('按内容发布，旧资源仍可用。图片有尺寸，音频和共享地形从正确入口可达', () => {
  const directory = mkdtempSync(join(tmpdir(), 'gamehub-test-packs-'));
  try {
    const { files, packs, relief, vistas } = compile({ publish: true, directory });
    assert.deepEqual(Object.keys(relief), ['dunhuang','guilin','kanas','songhu','wuling','yamdrok']);
    assert.deepEqual(Object.keys(vistas), Object.keys(relief));
    const maps = Object.values(relief).concat(Object.values(vistas));
    assert.equal(new Set(maps).size, 12);
    for (const f of maps) {
      assert.ok(packs.ridge[f] && !packs.harvest[f] && !packs.wild[f]);
      assert.match(f, /\.land$/);
    }
    assert(files.size > 170);
    assert.equal(readdirSync(directory).length, new Set([...files.values()].map(v => v.name)).size);
    let total = 0;
    for (const { name, key, games, size } of files.values()) {
      const data = readFileSync(join(directory, name));
      total += data.length;
      assert.match(name, /^[a-f0-9]{64}\.(wav|mp3|png|webp|jpg|land)$/);
      assert.equal(digest(data), name.slice(0, 64));
      for (const game of games) assert.equal(packs[game][name], data.length);
      if (!/\.(wav|mp3|land)$/.test(key)) assert(size.width > 0 && size.height > 0);
      if (key.startsWith('ridge_trips/')) assert.deepEqual(games, ['ridge']);
      if (key.startsWith('paperwing/') || key === 'cape/clouds.jpg') {
        assert.equal(packs.paperwing[name], data.length);
      }
      if (key.startsWith('ridge/') && !key.endsWith('.wav') || key === 'cape/clouds.jpg') {
        for (const game of ['wild', 'ridge', 'harvest']) assert.equal(packs[game][name], data.length);
      }
    }
    assert(total > 50 * 1024 * 1024);
    assert.deepEqual(compile({ publish: true, directory }).packs, packs);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

function device() {
  const disk = new Set();
  const log = [];
  const listeners = new Set();
  const known = new Set();
  const storage = {
    remember: async game => { known.add(game); },
    installed: async () => [...known],
    remove: async (game, keys) => { known.delete(game); for (const key of keys) disk.delete(key); },
    prune: async keep => { for (const k of disk) if (!keep.includes(k)) disk.delete(k); },
    missing: async keys => keys.filter(k => !disk.has(k)),
    addListener: (_, fn) => {
      listeners.add(fn);
      return { remove: () => listeners.delete(fn) };
    },
    fetch: async (base, key, bytes) => {
      log.push(key);
      for (const listener of listeners) listener({ file: key, bytes: bytes / 2 });
      if (storage.fail === key) throw Error('offline');
      disk.add(key);
    },
  };
  return { disk, log, listeners, storage };
}

const packs = { forest: { pine: 5000, mist: 100 }, lake: { pine: 5000, water: 23 } };
const ignore = () => {};
const open = () => false;
test('首次只拉所选游戏，重开、更新安装包、跨游戏共用、仅一张改图', async () => {
  const { storage, log, disk } = device();
  const transfer = makeTransfer(storage, '', packs);
  const progress = [];
  await transfer('forest', p => progress.push(p.done), open);
  assert.deepEqual(progress, [0, 2500, 5000, 5000, 5050, 5100]);
  await transfer('forest', ignore, open);
  await makeTransfer(storage, '', packs)('forest', ignore, open);
  assert.deepEqual(log, ['pine', 'mist']);
  await transfer('lake', ignore, open);
  const upgrade = makeTransfer(storage, '', { ...packs, lake: { pine: 5000, waves: 32 } });
  await upgrade('forest', ignore, open);
  assert.deepEqual(log, ['pine', 'mist', 'water']);
  await upgrade('lake', ignore, open);
  assert.deepEqual(log, ['pine', 'mist', 'water', 'waves']);
  assert.deepEqual([...disk], ['pine', 'mist', 'waves']);
});

test('断线重试、返回取消未开始的下载、同一文件并发只取一次、清除进度订阅', async () => {
  const { storage, log, listeners, disk } = device();
  const transfer = makeTransfer(storage, '', packs, async () => {});
  storage.fail = 'mist';
  await assert.rejects(() => transfer('forest', ignore, open), /offline/);
  assert.equal(listeners.size, 0);
  storage.fail = null;
  await transfer('forest', ignore, open);
  assert.deepEqual(log, ['pine', 'mist', 'mist', 'mist', 'mist']);
  disk.clear();
  log.length = 0;
  await transfer('lake', ignore, () => log.length > 0);
  assert.deepEqual(log, ['pine']);
  disk.clear();
  log.length = 0;
  await Promise.all([transfer('lake', ignore, open), transfer('forest', ignore, open)]);
  assert.equal(log.filter(n => n === 'pine').length, 1);
  assert.equal(listeners.size, 0);
  assert.equal(packSize(2600000), '2.5 MB');
  assert.match(packError('PACK_SPACE'), /空间/);
  assert.match(packError('PACK_DIGEST'), /校验/);
});

test('Android 精简字体入口涵盖所有使用的图标族', () => {
  const root = new URL('../app/src/', import.meta.url);
  for (const file of readdirSync(root, { recursive: true }).filter(f => /\.tsx?$/.test(f))) {
    const code = readFileSync(new URL(file, root), 'utf8');
    for (const line of code.split('\n')) {
      if (/['"]@expo\/vector-icons['"]/.test(line)) {
        assert.match(line, /import \{ Ionicons \} from/, file + ' 需要在 packedIcons.ts 导出对应字体');
      }
    }
  }
});

test('总容量去重，只能删除已安装的独占文件，共用文件保留', () => {
  const { installed, rows } = packInventory(packs, ['water']);
  assert.equal(installed, 5100);
  assert.equal(rows[0].needed, 0);
  assert.equal(rows[0].reclaim, 100);
  assert.deepEqual([...rows[0].exclusive], ['mist']);
  assert.equal(rows[1].needed, 23);
  assert.equal(rows[1].reclaim, 0);
  assert.equal(packInventory(packs, []).installed, 5123);
});

test('短暂故障自动续试，确定失败和中途返回不继续', async () => {
  const { storage, log } = device();
  const pause = [];
  storage.fail = 'mist';
  await makeTransfer(storage, '', packs, async ms => { pause.push(ms); storage.fail = null; })('forest', ignore, open);
  assert.deepEqual(log, ['pine', 'mist', 'mist']);
  assert.deepEqual(pause, [650]);
  storage.fetch = async () => { throw Error('PACK_HTTP_404'); };
  await assert.rejects(makeTransfer(storage, '', packs, async () => assert.fail())('lake', ignore, open), /404/);
  let stop = false, attempts = 0;
  storage.fetch = async () => { attempts++; throw Error('PACK_HTTP_503'); };
  await makeTransfer(storage, '', packs, async () => { stop = true; })('lake', ignore, () => stop);
  assert.equal(attempts, 1);
});

test('只更新已下载的游戏，变动的共用文件按一次计量，同一份清单覆盖安装不发请求', async () => {
  const { storage, log, disk } = device();
  const source = { ...packs, cabin: { pine: 5000, door: 6 } };
  const play = makeTransfer(storage, '', source);
  await play('forest', ignore, open);
  await play('lake', ignore, open);
  const before = await inspectPacks(storage, source);
  assert.equal(before.patchBytes, 0);
  await makeTransfer(storage, '', source)(before.updates, ignore, open);
  assert.deepEqual(log, ['pine', 'mist', 'water']);
  const upgrade = {
    cabin: { oak: 5100, door: 6 },
    forest: { oak: 5100, mist: 100 },
    lake: { oak: 5100, fish: 52 },
  };
  const todo = await inspectPacks(storage, upgrade);
  assert.equal(todo.patchBytes, 5152);
  assert.deepEqual([...todo.updates], ['forest', 'lake']);
  assert.equal(todo.rows[0].tracked, false);
  const progress = [];
  log.length = 0;
  await makeTransfer(storage, '', upgrade)(todo.updates, p => progress.push(p), open);
  assert.deepEqual(log, ['oak', 'fish']);
  assert.deepEqual([...disk], ['mist', 'oak', 'fish']);
  assert.equal(progress.at(-1).done, 5152);
  assert(progress.every(p => p.total === 5152 && p.count === 2));
  const after = await inspectPacks(storage, upgrade);
  assert.equal(after.patchBytes, 0);
  assert.equal(after.rows[0].needed, 6);
  assert.deepEqual(await storage.installed(), ['forest', 'lake']);
});

test('旧版完整资源可以补登记，取消、共享命中、清理后的游戏均不进入更新', async () => {
  const { storage, log, disk } = device();
  disk.add('pine');
  disk.add('mist');
  const before = await inspectPacks(storage, packs);
  assert.deepEqual(log, []);
  assert.deepEqual(await storage.installed(), ['forest']);
  await storage.remove('forest', before.rows[0].exclusive);
  assert.deepEqual([...disk], ['pine']);
  assert.equal((await inspectPacks(storage, packs)).updates.length, 0);
  disk.clear();
  await makeTransfer(storage, '', packs)('lake', ignore, () => log.length > 0);
  assert.deepEqual(await storage.installed(), []);
  assert.equal((await inspectPacks(storage, packs)).updates.length, 0);
  assert.deepEqual(log, ['pine']);
});

test('批量补丁中途退出只续余下的文件，校验之前进度不提前到达百分百', async () => {
  const { storage, log, listeners } = device();
  for (const game of Object.keys(packs)) await storage.remember(game);
  const transfer = makeTransfer(storage, '', packs);
  const before = await inspectPacks(storage, packs);
  assert.equal(before.patchBytes, 5123);
  await transfer(before.updates, ignore, () => log.length === 1);
  const todo = await inspectPacks(storage, packs);
  assert.equal(todo.patchBytes, 123);
  const report = [];
  const fetch = storage.fetch;
  storage.fetch = async (...args) => {
    for (const cb of listeners) cb({ file: args[1], bytes: args[2] });
    assert(report.at(-1) < 123);
    await fetch(...args);
  };
  await transfer(todo.updates, p => report.push(p.done), open);
  assert.equal(report.at(-1), 123);
  assert.deepEqual(log, ['pine', 'mist', 'water']);
  assert.equal(listeners.size, 0);
});

test('安装记录失败不会阻断已校验的资源，已取消的请求不会留下记录', async () => {
  const { storage, log } = device();
  storage.remember = async () => { throw Error('PACK_SPACE'); };
  await makeTransfer(storage, '', packs)('forest', ignore, open);
  await makeTransfer(storage, '', packs)('forest', ignore, () => true);
  assert.deepEqual(log, ['pine', 'mist']);
  assert.equal((await inspectPacks(storage, packs)).rows[0].needed, 0);
  assert.deepEqual(await storage.installed(), []);
});


test('覆盖更新使用已安装程序的版本，开发宿主与浏览器使用各自的来源', () => {
  const js = ts.transpileModule(readFileSync(new URL('../app/src/appUpdate.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const out = {};
  const platform = { OS: 'android' };
  const native = { applicationId: 'com.gamehub.app', nativeBuildVersion: '45', nativeApplicationVersion: '1.2.3' };
  const constants = { __esModule: true, default: { expoConfig: { android: { versionCode: 41 }, version: '1.2.0' } } };
  runInNewContext(js, { exports: out, require: name => ({
    'expo-application': native,
    'expo-constants': constants,
    'react-native': { Platform: platform },
  })[name] ?? {} });
  const read = () => ({ ...out.getCurrentVersion() });
  assert.deepEqual(read(), { versionName: '1.2.3', versionCode: 45 });
  native.applicationId = 'dev.host';
  assert.deepEqual(read(), { versionName: '1.2.0', versionCode: 41 });
  platform.OS = 'web';
  assert.deepEqual(read(), { versionName: 'web', versionCode: 0 });
});

test('Android 只把已下载的 WebP 解码到 GPU，校验像素数并保留 JPEG 文件路径', async () => {
  const root = 'file:///no_backup/game-packs';
  const native = [];
  const rgba = new Uint8Array([20, 80, 185, 255, 32, 113, 45, 210]);
  const width = 2,
    height = 1;
  const packStorage = {
    root,
    async glTexture(...args) {
      native.push(args);
      return rgba;
    },
  };
  const asset = { uri: root + '/abc.webp', width, height };
  const api = {};
  const script = ts.transpileModule(
    readFileSync(new URL('../app/src/sceneGL.ts', import.meta.url), 'utf8'),
    {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    },
  ).outputText;
  runInNewContext(script, {
    exports: api,
    Uint8Array,
    require: (id) =>
      ({
        'expo-asset': { Asset: { fromModule: () => asset } },
        'react-native': { Platform: { OS: 'android' } },
        './packSource': { packStorage },
      })[id],
  });
  const pixels = await api.loadTexture(1);
  assert.deepEqual(native, [['abc.webp', width, height]]);
  assert.deepEqual({ ...pixels }, { width, height, rgba });
  packStorage.glTexture = async () => rgba.subarray(4);
  await assert.rejects(api.loadTexture(1), /尺寸/);
  asset.uri = root + '/abc.jpg';
  assert.equal((await api.loadTexture(1)).localUri, asset.uri);
  asset.uri = 'file:///another/folder.webp';
  assert.equal((await api.loadTexture(1)).localUri, asset.uri);
  assert.equal(native.length, 1);
});
