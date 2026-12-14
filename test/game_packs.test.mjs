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
const { makeTransfer, packSize, packError, packInventory } = api;
const { compile, digest } = generator;

test('按内容发布，旧资源仍可用。图片有尺寸，音频和共享地形从正确入口可达', () => {
  const directory = mkdtempSync(join(tmpdir(), 'gamehub-test-packs-'));
  try {
    const { files, packs } = compile({ publish: true, directory });
    assert(files.size > 170);
    assert.equal(readdirSync(directory).length, new Set([...files.values()].map(v => v.name)).size);
    let total = 0;
    for (const { name, key, games, size } of files.values()) {
      const data = readFileSync(join(directory, name));
      total += data.length;
      assert.match(name, /^[a-f0-9]{64}\.(wav|mp3|png|webp|jpg)$/);
      assert.equal(digest(data), name.slice(0, 64));
      for (const game of games) assert.equal(packs[game][name], data.length);
      if (!/\.(wav|mp3)$/.test(key)) assert(size.width > 0 && size.height > 0);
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
  const storage = {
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
