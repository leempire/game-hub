import type { Beast, Habitat, Wolf } from './sim';

export interface Calendar {
  weather?: import('./weather').Forecast;
  pup?: import('./young').PupBook;
  trails: import('./trails').Itinerary;
  duration: number;
  xp: number;
  supply: number;
  extra: number;
  phases: { name: string; place: number; title: string; target: number }[];
}
export type Cycle = { offset: number; marks: number[] };

export function timeOfDay(w: Habitat, s: Wolf) {
  const c = w.data.cycle;
  return ((s.tick + s.cycle.offset) / c.duration) % c.phases.length;
}

export function marked(w: Habitat, s: Wolf) {
  const phase = Math.floor(timeOfDay(w, s));
  return s.cycle.marks.includes(phase) ? -1 : w.data.cycle.phases[phase].target;
}

export function claim(w: Habitat, s: Wolf, prey: Beast) {
  const calendar = w.data.cycle;
  const known = s.cycle.marks;
  if (known.length === calendar.phases.length) {
    s.carry += calendar.extra;
    return;
  }
  if (s.beasts[marked(w, s)] === prey) {
    known.push(Math.floor(timeOfDay(w, s)));
    s.xp += calendar.xp;
    s.carry += calendar.supply;
  }
}
