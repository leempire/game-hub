import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const ts = createRequire(new URL('../app/package.json', import.meta.url))('typescript');
const js = ts.transpileModule(readFileSync(new URL('../app/src/appUpdate.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const base = '/media/app-release/gamehub-';
const digest = '1'.repeat(64);
const dir = 'file:///cache/';

function setup() {
  const out = {},
    entries = new Map(),
    calls = [],
    removals = [],
    progress = [];
  const native = { applicationId: 'com.gamehub.app', nativeBuildVersion: '105' };
  const platform = { OS: 'android' };
  const packStorage = {
    deviceAbi: 'arm64-v8a',
    async verifyApk(name, value) {
      return entries.get(dir + name)?.digest === value;
    },
  };
  const info = {
    version_code: 106,
    version_name: '1.0.1',
    has_update: true,
    download_url: base + 'latest.apk?v=106',
    packages: {},
  };
  for (const [abi, size] of [
    ['universal', 200],
    ['arm64-v8a', 153],
    ['armeabi-v7a', 138],
  ]) {
    const download_url = abi === 'universal' ? info.download_url : base + '106-' + abi + '.apk?v=106';
    info.packages[abi] = { download_url, size, sha256: digest };
  }
  const responses = [];
  const fs = {
    cacheDirectory: dir,
    readDirectoryAsync: async () => [...entries.keys()].map((k) => k.slice(dir.length)),
    getInfoAsync: async (uri) => ({ exists: entries.has(uri), ...entries.get(uri) }),
    deleteAsync: async (uri) => {
      removals.push(uri);
      entries.delete(uri);
    },
    createDownloadResumable(url, uri, _opts, callback, offset) {
      const run = async () => {
        calls.push({ url, uri, offset });
        const def = Object.values(info.packages).find((k) => k.download_url === url);
        const reply = responses.shift() ?? {};
        const size = reply.size ?? def.size;
        entries.set(uri, { size, digest: reply.digest ?? digest });
        callback({ totalBytesWritten: size, totalBytesExpectedToWrite: def.size });
        if (reply.error) throw Error(reply.error);
        return { status: reply.status ?? (offset ? 206 : 200), uri };
      };
      return { resumeAsync: run, downloadAsync: run, pauseAsync: async () => {} };
    },
  };
  const fetch = async () => ({ ok: true, json: async () => info, headers: { get: () => '200' } });
  const modules = {
    'expo-application': native,
    'expo-file-system/legacy': fs,
    'react-native': { Platform: platform },
    './packSource': { packStorage },
    './config': { API_BASE: '' },
  };
  runInNewContext(js, {
    exports: out,
    fetch,
    setInterval,
    clearInterval,
    require: (key) => modules[key] ?? {},
  });
  const download = async () => {
    const selected = await out.checkLatestVersion();
    return out.downloadApk(
      info.download_url,
      info.version_code,
      (n) => progress.push(n),
      selected.installer,
    ).promise;
  };
  return {
    out,
    native,
    info,
    platform,
    packStorage,
    calls,
    responses,
    progress,
    entries,
    removals,
    download,
  };
}

test('更新时只选择匹配架构且属于当前版本的安装包，旧客户端接口可回退', async () => {
  const { out, info, packStorage, download, calls } = setup();
  for (const abi of ['arm64-v8a', 'armeabi-v7a']) {
    packStorage.deviceAbi = abi;
    assert.equal((await out.checkLatestVersion()).installer.abi, abi);
    assert.equal(await download(), dir + 'gamehub-update-106-' + abi + '.apk');
    assert.equal(calls.at(-1).url, info.packages[abi].download_url);
  }
  assert.equal(out.chooseInstaller(info, 'x86_64').abi, 'universal');
  info.packages['arm64-v8a'].download_url = base + '105-arm64-v8a.apk?v=105';
  assert.equal(out.chooseInstaller(info, 'arm64-v8a').abi, 'universal');
  info.packages['armeabi-v7a'].sha256 = '';
  assert.equal(out.chooseInstaller(info, 'armeabi-v7a').abi, 'universal');
  info.packages.universal.size = -1;
  assert.equal(out.chooseInstaller(info), undefined);
  delete info.packages;
  assert.equal((await out.checkLatestVersion()).installer, undefined);
});

test('分架构包中断续传、完成后复用与同长损坏缓存重取', async () => {
  const { download, calls, responses, entries, removals, progress } = setup();
  responses.push({ size: 59, error: 'interrupted' });
  const file = await download();
  assert.deepEqual(
    calls.map((c) => c.offset),
    [undefined, '59'],
  );
  assert.equal(progress.at(-1).percent, 100);
  assert.equal(await download(), file);
  assert.equal(calls.length, 2);
  entries.get(file).digest = '0'.repeat(64);
  await download();
  assert.equal(calls.length, 3);
  assert.deepEqual(removals, [file]);
  entries.set(file, { size: 73 });
  responses.push({ status: 200, size: 226 });
  await download();
  assert.deepEqual(
    calls.slice(-2).map((c) => c.offset),
    ['73', undefined],
  );
});

test('取消校验后不安装，多次校验失败不返回损坏包', async () => {
  const { out, info, download, calls, entries, packStorage } = setup();
  const file = await download();
  const handle = out.downloadApk(
    info.download_url,
    106,
    undefined,
    out.chooseInstaller(info, 'arm64-v8a'),
  );
  handle.cancel();
  await assert.rejects(handle.promise, out.DownloadCancelledError);
  assert.ok(entries.has(file));
  packStorage.verifyApk = async () => false;
  await assert.rejects(download(), /校验失败/);
  assert.equal(entries.has(file), false);
  assert.equal(calls.length, 4);
});

test('仅移除本应用已安装版本及以下的下载文件，保留游戏资源与新版断点', async () => {
  const { out, entries, native, platform, removals } = setup();
  const stale = [
    'gamehub-update-5.apk',
    'gamehub-update-105-arm64-v8a.apk',
    'gamehub-update-104-universal.apk',
  ];
  for (const k of [
    ...stale,
    'gamehub-update-106-arm64-v8a.apk',
    'gamehub-update-106.apk',
    'personal.apk',
    'gamehub-update-1.apk.bak',
    'game-packs',
    'gamehub-update-8-other.apk',
    'not-gamehub-update-2.apk',
  ])
    entries.set(dir + k, { size: 200 });
  entries.set(dir + 'gamehub-update-1.apk', { isDirectory: true });
  platform.OS = 'web';
  await out.clearInstalledApks();
  platform.OS = 'android';
  native.applicationId = 'expo.go';
  await out.clearInstalledApks();
  assert.equal(removals.length, 0);
  native.applicationId = 'com.gamehub.app';
  await out.clearInstalledApks();
  assert.deepEqual(
    removals,
    stale.map((n) => dir + n),
  );
});
