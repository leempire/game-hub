import type { Habitat, Wolf } from './sim';

export interface Race {
  name: string;
  gold: number;
  silver: number;
  legs: { site: number; need: number }[];
}
export interface Itinerary {
  energy: number;
  xp: number;
  supply: number;
  radius: number;
  home: number;
  races: Race[];
}
export interface Trail {
  best: number[];
  run: { id: number; leg: number; since: number; base: number } | null;
  last: { id: number; ticks: number; medal: number; earned: number; record: boolean } | null;
}
export function copyTrail(t: Trail): Trail {
  return { best: t.best.slice(), run: t.run && { ...t.run }, last: t.last && { ...t.last } };
}
export function grade(r: Race, ticks: number, rate: number) {
  return !ticks ? 0 : ticks <= r.gold * rate ? 3 : ticks <= r.silver * rate ? 2 : 1;
}
export const medals = ['未完成', '铜章', '银章', '金章'];
export function duration(ticks: number, rate: number, precise = false) {
  const sec = Math.floor(ticks / rate);
  const m = Math.floor(sec / 60);
  return (
    (m > 999 ? '999+' : String(m).padStart(2, '0')) +
    ':' +
    String(sec % 60).padStart(2, '0') +
    (precise ? '.' + String(Math.floor((100 * (ticks % rate)) / rate)).padStart(2, '0') : '')
  );
}
function caught(s: Wolf) {
  let count = 0;
  for (const n of s.kills) count += n;
  return count;
}
/** -2 无试炼，-1 捕猎中，非负为下一站。 */
export function destination(w: Habitat, s: Wolf) {
  const run = s.trail?.run;
  if (!run) return -2;
  const stop = w.data.cycle.trails.races[run.id].legs[run.leg];
  return stop.need && caught(s) - run.base < stop.need ? -1 : stop.site;
}
export function advanceTrail(w: Habitat, s: Wolf) {
  const t = s.trail,
    run = t?.run;
  if (!t || !run) return false;
  const config = w.data.cycle.trails;
  const r = config.races[run.id];
  const stop = r.legs[run.leg];
  const count = caught(s);
  if (count - run.base < stop.need) return false;
  const site = w.data.places[stop.site];
  const dx = site.x - s.x,
    dz = site.z - s.z;
  const radius = run.id ? config.radius : config.home;
  if (Math.abs(dx) > radius || Math.abs(dz) > radius) return false;
  const dy = s.air ? s.y - w.ground(site.x, site.z) : s.water ? s.y : 0;
  if (dx * dx + dz * dz + dy * dy > radius * radius) return false;
  s.energy = Math.min(100, s.energy + config.energy);
  run.leg += 1;
  run.base = count;
  if (run.leg < r.legs.length) return false;
  const best = t.best[run.id],
    ticks = s.tick - run.since;
  const medal = grade(r, ticks, w.rules.rate);
  const earned = Math.max(0, medal - grade(r, best, w.rules.rate));
  s.xp += earned * config.xp;
  s.stock += earned * config.supply;
  t.best[run.id] = best ? Math.min(best, ticks) : ticks;
  t.run = null;
  t.last = { id: run.id, ticks, medal, earned, record: !best || ticks < best };
  return true;
}
