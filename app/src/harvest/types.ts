import type { Region } from '../ridge/world';
import type { Frame, Quality } from '../ridge/view';

export type Upgrade = {
  name: string;
  unit: string;
  note: string;
  icon: string;
  levels: number[];
  prices: number[];
};
export type Field = {
  zone?: number;
  name: string;
  x: number;
  z: number;
  rows: number;
  cols: number;
  crop: number;
  start: number;
};
export type Research = {
  tracks: { name: string; icon: string; nodes: [string, string][] }[];
  costs: number[];
  awards: number[];
  priority: number;
  duration: number;
  festival: number;
};
export type License = {
  stars: number;
  rank: number;
  job: number;
  revision: number;
  ready: number;
  gain: number;
  after: number;
};
export type Career = {
  ranks: { title: string; need: number }[];
  jobs: { name: string; icon: string; need: number; hint: string; effects: string[] }[];
  season: Record<string, number>;
  required: number;
  manual: number;
  rare: number;
  switch: number;
};
export type Years = {
  stages: { name: string; verb: string; crop: number; orders: number; bonus: number[] }[];
  tracks: Research['tracks'];
  costs: number[];
  duration: number;
  rotation: number;
  premium: number;
};
export type Progress = {
  index: number;
  base: number;
  marks: number[];
  earned: number;
  remaining: number;
  crop: number;
  rotation: number;
  varieties: number[];
};
export type Order = { batch: number; crop: number; goal: number; current: number; until: number };
export type Pilot = {
  unlock: string;
  stages: { name: string; speed: number; price: number; note: string }[];
  follow: number;
  gust: number;
};
export type Flow = { progress: number[]; goal: number; opened: number; bonus: number };
export type Salvage = {
  names: string[];
  radius: number;
  reveal: number;
  milestones: [number, number][];
  tracks: { name: string; hint: string; icon: string; rates: number[] }[];
};
export type Piece = { field: number; x?: number; z?: number; by?: number };
export type Relics = { count: number; bonus: number; pieces: Piece[] };
export type Recipe = {
  name: string;
  icon: string;
  needs: number[][];
  duration: number;
  field: number[];
  helper: number[];
};
export type Millhouse = { dose: number; raw: number[]; until: number[]; bags: number[] };
export type Kitchen = {
  stock: number[];
  made: number[];
  next: number;
  active: number;
  until: number;
  field: number;
  helper: number;
  revision: number;
};
export type Freight = {
  no: number;
  due: number;
  bins: number[];
  wanted: number;
  last: number[];
  trips: number;
  wagons: number;
  full: number;
  need: number;
  permanent: number;
  extra: number;
  until: number;
};
export type Draft = {
  levels: number[];
  branches: number[];
  offer: number[];
  available: number;
  rerolls: number;
  revision: number;
};
export type Rush = {
  seconds: number;
  tracks: { name: string; perk: string }[];
  combo: number;
  grades: string[];
  cards: { name: string; note: string }[];
  orders: number[];
  maxLevel: number;
};
export type Farm = Region & {
  rush?: Rush;
  rail?: {
    interval: number;
    price: number[];
    step: number;
    cap: number;
    express: number[];
    premium: number;
    seconds: number;
    height: number;
    piers: number[][];
  };
  kitchen?: { recipes: Recipe[]; mastery: number[]; seconds: number };
  relics?: Salvage;
  region?: string;
  flow?: { wheels: { name: string; x: number; z: number }[]; step: number; connected: number };
  pilot?: Pilot;
  years?: Years;
  career?: Career;
  research?: Research;
  fields: Field[];
  cell: number;
  size: number;
  barns: number[][];
  crops: { name: string; value: number; seconds: number; color: string }[];
  upgrades: Upgrade[];
  power: { cooldown: number; value: number; speed: number; width: number };
  multipliers: number[];
  rare: number;
  colors: string[];
};
export type Totals = {
  draft?: Pick<Draft, 'levels' | 'branches'>;
  id: number;
  name: string;
  seat: number;
  area: number;
  stock: number;
  assisted: number;
  rare: number;
  levels: number[];
  departed: boolean;
  tech?: number[];
  fulfilled?: number;
  navigator?: number;
  guided?: number;
  seals?: number[];
  extra_seals?: number;
  mods?: number[];
  made?: number[];
};
export type Recap = Totals & { career?: { name: string; title: string; gain: number } };
export type Driver = Totals & {
  draft?: Draft;
  kitchen?: Kitchen;
  gears?: number;
  career?: License;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  online: boolean;
  coins: number;
  power: number;
  ready: number;
  seq: number;
  width: number;
  max_speed: number;
  rate: number;
  helper: number;
  output?: number;
  papers?: number;
  available?: number;
  cooldown?: number;
  pilot?: { field: number; follow: boolean; working: boolean } | null;
  overtime?: number;
  fertile?: number;
};
export type Season = {
  rush?: { limit: number; thresholds: number[]; grade: number; name: string };
  millhouse?: Millhouse;
  relics?: Relics;
  region?: string;
  flow?: Flow;
  train?: Freight;
  years?: Progress;
  deliveries?: number;
  mode: string;
  stock: number;
  mills: number;
  reason: string;
};
export type Summary = Season & { game: 'harvest'; goal: number; seconds: number; players: Totals[] };
export type Match = Season & {
  order?: Order;
  pilot_ready?: boolean;
  yields?: number[];
  frame: number;
  seed: number;
  bonus: number;
  targets: number[];
  finished: boolean;
  players: Driver[];
  full: boolean;
  cuts: [number, number][];
  rare?: number[];
  base?: number;
};
export type Position = { x: number; z: number; yaw: number; speed: number; meters: number };
export type Truck = Position & { driver: Driver };
export type FarmFrame = Frame & {
  railTime?: number;
  millhouse?: Millhouse;
  relics?: Relics;
  flow?: Flow;
  train?: Freight;
  trucks: Truck[];
  uid: number;
  mills: number;
  millAngle: number[];
};
export type Options = { adaptive: boolean; quality: Quality; sound: boolean; counter: boolean };
export type Panel =
  | 'pause'
  | 'garage'
  | 'map'
  | 'help'
  | 'exit'
  | 'score'
  | 'lab'
  | 'hunt'
  | 'kitchen'
  | 'rush'
  | null;
export type Action =
  | 'sync'
  | 'buy'
  | 'home'
  | 'wind'
  | 'research'
  | 'assign'
  | 'navigator'
  | 'work'
  | 'dispatch'
  | 'invest'
  | 'cook'
  | 'draft'
  | 'modify'
  | 'seal'
  | 'brake';
export type Request =
  | { type: 'harvest_drive'; seed: number; dx: number; dz: number; seq: number }
  | { type: 'harvest_action'; seed: number; op: Action; index?: number; level?: number; revision?: number };
export type Status = 'connecting' | 'connected' | 'disconnected';
export type UI = {
  ready: boolean;
  active: boolean;
  panel: Panel;
  percent: number;
  revision: number;
  connected: boolean;
  me: Driver;
  match: Match;
  stick: [number, number];
  fps: number;
  view: number;
  cruise: boolean;
  heading: number;
  options: Options;
  mark: number;
  seek: number;
  notice: string;
  gain: number;
  rate: number;
  field: number;
  pending: number;
  windReady: boolean;
};
