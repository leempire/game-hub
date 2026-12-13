import type { Habitat, Wolf } from './sim';

export type Stage = {
  title: string;
  cost: number;
  hunts: number;
  kinds: number;
  distance: number;
  sites: number;
  every: number;
  food: number;
  stride: number;
  energy: number;
};
export type PupBook = { name: string; note: string; xp: number; stages: Stage[] };
export type Pup = {
  stage: number;
  mode: number;
  fed: number;
  observed: number[];
  distance: number;
  last: number;
  meals: number;
  steps: number;
  extra: number;
  restores: number;
};
export const copyPup = (q: Pup): Pup => ({ ...q, observed: q.observed.slice() });

export function observe(w: Habitat, s: Wolf, kind: number) {
  const q = s.pup;
  if (!q?.mode) return;
  q.observed[kind]++;
  if (q.mode !== 1) return;
  const stage = w.data.cycle.pup!.stages[q.stage - 1];
  if (++q.meals >= stage.every) {
    q.meals -= stage.every;
    q.extra += stage.food;
    s.carry += stage.food;
  }
}

export function grow(w: Habitat, s: Wolf) {
  const q = s.pup;
  if (!q) return;
  const delta = Math.max(0, s.meters - q.last);
  q.last = s.meters;
  if (!q.mode || !delta) return;
  q.distance += delta;
  if (q.mode === 2) {
    q.steps += delta;
    const stage = w.data.cycle.pup!.stages[q.stage - 1];
    if (q.steps + 1e-7 >= stage.stride) {
      q.steps = Math.max(0, q.steps - stage.stride);
      q.restores++;
      s.energy = Math.min(100, s.energy + stage.energy);
    }
  }
}

export function tasks(s: Wolf, next: Stage) {
  const q = s.pup!;
  return [
    ['可用口粮', s.stock - q.fed, next.cost],
    ['示范捕猎', q.observed.reduce((a, b) => a + b, 0), next.hunts],
    ['猎物种类', q.observed.filter((n) => n > 0).length, next.kinds],
    ['同行米数', Math.floor(q.distance), next.distance],
    ['发现地点', s.found.length, next.sites],
  ] as const;
}
