export type Manifest = Record<string, Record<string, number>>;
export type Progress = { total: number; done: number; index: number; count: number };
export type PackStorage = {
  missing: (files: string[]) => Promise<string[]>;
  prune: (files: string[]) => Promise<void>;
  installed: () => Promise<string[]>;
  remember: (game: string) => Promise<void>;
  remove: (game: string, files: string[]) => Promise<void>;
  fetch: (base: string, name: string, size: number) => Promise<void>;
  addListener: (name: 'progress', callback: (data: { file: string; bytes: number }) => void) => { remove(): void };
};

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export function makeTransfer(store: PackStorage, base: string, packs: Manifest, pause = wait) {
  const active = new Map<string, Promise<void>>();
  let cleaned = false;
  return async (selection: string | string[], update: (value: Progress) => void, stopped: () => boolean) => {
    const games = [...new Set(typeof selection === 'string' ? [selection] : selection)]
      .filter(key => Object.prototype.hasOwnProperty.call(packs, key));
    if (!games.length || stopped()) return;
    // 一次合并再查本地，多个游戏共用的变化只进入一次下载队列和总进度。
    const files: Record<string, number> = {};
    for (const game of games) Object.assign(files, packs[game]);
    if (!cleaned) {
      cleaned = true;
      const keep = new Set(Object.values(packs).flatMap(group => Object.keys(group)));
      void store.prune([...keep]).catch(() => { cleaned = false; });
    }
    const names = await store.missing(Object.keys(files));
    const total = names.reduce((n, key) => files[key] + n, 0);
    let done = 0;
    for (const [i, key] of names.entries()) {
      if (stopped()) return;
      const report = (bytes: number) => {
        // 校验通过后才把最后一个文件计为完成。
        const verified = Math.min(files[key], Math.max(0, bytes));
        if (!stopped()) update({ total, done: done + verified, index: i + 1, count: names.length });
      };
      report(0);
      const sub = store.addListener('progress', value => {
        if (value.file === key) report(Math.min(value.bytes, files[key] - 1));
      });
      try {
        for (let attempt = 0; ; attempt++) {
          let job = active.get(key);
          if (!job) {
            job = store.fetch(base, key, files[key]).finally(() => { active.delete(key); });
            active.set(key, job);
          }
          try {
            await job;
            break;
          } catch (err) {
            // 短暂断网只重试当前文件。空间、权限和校验异常应立即说明原因。
            if (attempt >= 2 || /PACK_(?:RANGE|SPACE|STORAGE|DIGEST|HTTP_4(?!08|29))|ENOSPC|EACCES/i.test(String(err))) throw err;
            if (stopped()) return;
            await pause(attempt ? 1750 : 650);
            if (stopped()) return;
          }
        }
        report(files[key]);
        done += files[key];
      } finally {
        sub.remove();
      }
    }
    // 即使存储空间不足以写标记，已通过完整校验的资源仍可使用。
    for (const game of games) await store.remember(game).catch(() => {});
  };
}

export function packError(error: unknown) {
  const message = String(error);
  if (/PACK_SPACE|ENOSPC|not enough space/i.test(message)) return '可用空间不足，请先清理设备存储';
  if (/PACK_STORAGE|EACCES/.test(message)) return '无法保存资源，请检查设备存储';
  if (/PACK_DIGEST|PACK_RANGE/.test(message)) return '文件校验失败，请重试';
  if (/PACK_HTTP_404/.test(message)) return '服务器暂时缺少这项资源，请稍后重试';
  return '资源下载中断，请检查网络后重试';
}

export function packSize(n: number) {
  return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.ceil(n / 1024) + ' KB';
}

/** 同一文件可能属于数款游戏。按文件计总容量，清理只选本游戏独占且已保存的文件。 */
export function packInventory(packs: Manifest, missing: string[], installedGames: string[] = []) {
  const selected = new Set(installedGames);
  const updates: string[] = [];
  const pending = new Set<string>();
  let patchBytes = 0;
  const refs = new Map<string, number>();
  const absent = new Set(missing);
  let installed = 0;
  for (const group of Object.values(packs)) {
    for (const [key, bytes] of Object.entries(group)) {
      if (!refs.has(key) && !absent.has(key)) installed += bytes;
      refs.set(key, (refs.get(key) || 0) + 1);
    }
  }
  const rows = Object.entries(packs).map(([game, group]) => {
    let total = 0, needed = 0, reclaim = 0;
    const exclusive: string[] = [];
    const tracked = selected.has(game);
    for (const [key, bytes] of Object.entries(group)) {
      total += bytes;
      if (refs.get(key) === 1) {
        exclusive.push(key);
        if (!absent.has(key)) reclaim += bytes;
      }
      if (absent.has(key)) {
        needed += bytes;
        if (tracked && !pending.has(key)) {
          pending.add(key);
          patchBytes += bytes;
        }
      }
    }
    if (tracked && needed) updates.push(game);
    return { game, total, needed, reclaim, exclusive, tracked };
  });
  return { installed, rows, updates, patchBytes };
}

/** 只查询本机。旧版本完整下载过的游戏可以补登记，几张共享贴图或中断的下载不算。 */
export async function inspectPacks(store: PackStorage, packs: Manifest) {
  const files = [...new Set(Object.values(packs).flatMap(items => Object.keys(items)))];
  const [missing, known] = await Promise.all([store.missing(files), store.installed()]);
  const info = packInventory(packs, missing, known);
  for (const row of info.rows) {
    if (!row.tracked && !row.needed && row.reclaim > 0) {
      await store.remember(row.game).then(() => { row.tracked = true; }).catch(() => {});
    }
  }
  return info;
}
