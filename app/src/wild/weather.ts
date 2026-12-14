import type { Habitat, Wolf } from './sim';

export type Forecast = {
  xp: number;
  speed_xp: number;
  stock: number;
  energy: number;
  step: number;
  supply: number;
  bonus: number;
  fronts: { title: string; goal: number; limit: number; sprint: number; task: string }[];
};
export type Weather = {
  best: number[];
  run: {
    id: number;
    since: number;
    course: number;
    x: number;
    z: number;
    progress: number;
    kinds: number;
    restores: number;
  } | null;
  last: { id: number; ticks: number; win: boolean; first: boolean; record: boolean; fast: boolean } | null;
};
export const copyWeather = (q: Weather): Weather => ({
  best: q.best.slice(),
  run: q.run && { ...q.run },
  last: q.last && { ...q.last },
});

export function weatherCatch(w: Habitat, s: Wolf, kind: number) {
  const q = s.weather,
    book = w.data.cycle.weather;
  if (!q || !book) return;
  if (q.best.every(Boolean)) s.xp += book.bonus;
  const run = q.run;
  if (!run?.id) return;
  s.carry += book.supply;
  const bit = 1 << kind;
  if (run.id === 1 || !(run.kinds & bit)) run.progress++;
  run.kinds |= bit;
}
export function advanceWeather(w: Habitat, s: Wolf) {
  const q = s.weather,
    book = w.data.cycle.weather;
  if (!book || !q?.run) return false;
  const run = q.run,
    i = run.id,
    target = book.fronts[i];
  const ticks = s.tick - run.since;
  if (!i) {
    const along = (s.x - run.x) * Math.sin(run.course) - (s.z - run.z) * Math.cos(run.course);
    run.progress += Math.max(0, along);
    run.x = s.x;
    run.z = s.z;
    if (run.progress + 1e-7 >= (run.restores + 1) * book.step) {
      run.restores++;
      s.energy = Math.min(100, s.energy + book.energy);
    }
  }
  const win = run.progress + 1e-7 >= target.goal;
  if (!win && ticks < target.limit) return false;
  const before = q.best[i],
    record = win && (!before || ticks < before);
  if (record) q.best[i] = ticks;
  const first = win && !before;
  if (first) {
    s.xp += book.xp;
    s.stock += book.stock;
  }
  const fast = record && ticks <= target.sprint && (!before || before > target.sprint);
  if (fast) s.xp += book.speed_xp;
  q.last = { id: i, ticks, win, first, record, fast };
  q.run = null;
  return first || fast;
}
export function progressText(w: Habitat, s: Wolf) {
  const run = s.weather?.run;
  if (!run) return '';
  const config = w.data.cycle.weather!.fronts[run.id];
  const left = Math.max(0, Math.ceil((config.limit + s.weather!.run!.since - s.tick) / w.rules.rate));
  return config.title + ' ' + Math.floor(run.progress) + '/' + config.goal + ' ' + left + 's';
}
