export type Manifest = Record<string, Record<string, number>>;
export type Progress = { total: number; done: number; index: number; count: number };
export type PackStorage = {
  missing: (files: string[]) => Promise<string[]>;
  prune: (files: string[]) => Promise<void>;
  remove: (files: string[]) => Promise<void>;
  fetch: (base: string, name: string, size: number) => Promise<void>;
  addListener: (name: 'progress', callback: (data: { file: string; bytes: number }) => void) => { remove(): void };
};

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export function makeTransfer(store: PackStorage, base: string, packs: Manifest, pause = wait) {
  const active = new Map<string, Promise<void>>();
  let cleaned = false;
  return async (game: string, update: (value: Progress) => void, stopped: () => boolean) => {
    const files = packs[game];
    if (!files) return;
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
        if (!stopped()) update({ total, done: done + bytes, index: i + 1, count: names.length });
      };
      report(0);
      const sub = store.addListener('progress', value => {
        if (value.file === key) report(value.bytes);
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
export function packInventory(packs: Manifest, missing: string[]) {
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
    for (const [key, bytes] of Object.entries(group)) {
      total += bytes;
      if (absent.has(key)) needed += bytes;
      else if (refs.get(key) === 1) { exclusive.push(key); reclaim += bytes; }
    }
    return { game, total, needed, reclaim, exclusive };
  });
  return { installed, rows };
}
