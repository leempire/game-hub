import type { HomeGameEntry } from './games';

type Key = HomeGameEntry['key'];
export type Layout = 'grid' | 'list';
export type Played = { key: Key; at: number };
type Preferences = { stars: Key[]; played: Played[]; layout: Layout };
type State = Preferences & { temporary: boolean };
type Change = (prev: Preferences) => Preferences;
type Storage = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
};
type RecentRow = { game: string; last_played_at: string };
const limit = 8;

export function recentKeys(known: Set<Key>, played: Played[], server: RecentRow[]) {
  const entries = played.concat(server.map(s => ({ key: s.game as Key, at: Date.parse(s.last_played_at) })));
  const ordered = entries.filter(p => known.has(p.key) && Number.isFinite(p.at)).sort((a, b) => b.at - a.at);
  return Array.from(new Set(ordered.map(p => p.key))).slice(0, limit);
}

function parse(known: Set<Key>, raw: string | null): Preferences {
  let stored;
  try {
    stored = raw ? JSON.parse(raw) : null;
  } catch {
    stored = null;
  }
  const stars: Key[] = Array.isArray(stored?.stars) ? stored.stars.filter((k: Key) => known.has(k)) : [];
  const played: Played[] = Array.isArray(stored?.played)
    ? stored.played.filter((p: Played) => p && known.has(p.key) && Number.isFinite(p.at)).slice(0, limit)
    : [];
  return { stars: Array.from(new Set(stars)), played, layout: stored?.layout === 'list' ? 'list' : 'grid' };
}

/** Each account has its own queue. Early taps are replayed over the saved copy on first read. */
export function createLibrary(storage: Storage, account: number, known: Set<Key>) {
  const name = 'gamehub:library:v1:' + account;
  const subscribers = new Set<() => void>();
  const pending: Change[] = [];
  let snapshot: State = { ...parse(known, null), temporary: false };
  let started = false,
    ready = false,
    readable = true;
  let writes = Promise.resolve();
  function publish(next: State) {
    snapshot = next;
    subscribers.forEach(fn => fn());
  }
  function save() {
    if (!readable) return;
    const { stars, played, layout } = snapshot;
    writes = writes.then(async () => {
      try {
        await storage.setItem(name, JSON.stringify({ stars, played, layout }));
        if (snapshot.temporary) publish({ ...snapshot, temporary: false });
      } catch {
        publish({ ...snapshot, temporary: true });
      }
    });
  }
  async function open() {
    if (started) return;
    started = true;
    let initial: Preferences;
    try {
      initial = parse(known, await storage.getItem(name));
    } catch {
      // Do not overwrite a saved library when reading it failed.
      readable = false;
      ready = true;
      publish({ ...snapshot, temporary: true });
      pending.length = 0;
      return;
    }
    const queued = pending.splice(0);
    ready = true;
    publish({ ...queued.reduce((state, change) => change(state), initial), temporary: false });
    if (queued.length) save();
  }
  function apply(change: Change) {
    publish({ ...change(snapshot), temporary: snapshot.temporary });
    if (ready) save();
    else {
      pending.push(change);
      void open();
    }
  }
  return {
    subscribe(fn: () => void) {
      subscribers.add(fn);
      void open();
      return () => {
        subscribers.delete(fn);
      };
    },
    getSnapshot: () => snapshot,
    toggle(key: Key) {
      if (!known.has(key)) return;
      // Apply the visible intent even if the disk read later reveals an older star.
      const add = !snapshot.stars.includes(key);
      apply(p => {
        const others = p.stars.filter(k => k !== key);
        return { ...p, stars: add ? [key, ...others] : others };
      });
    },
    setLayout(layout: Layout) {
      apply(p => ({ ...p, layout }));
    },
    visit(game: string, at = Date.now()) {
      const key = game as Key;
      if (known.has(key))
        apply(p => ({ ...p, played: [{ key, at }, ...p.played.filter(v => v.key !== key)].slice(0, limit) }));
    },
  };
}
