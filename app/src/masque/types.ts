export type Value = number | string;
type Entries<T> = Record<string, T>;
export type Ability = {
  name: string; text: string; kind: string; rarity: number; art: string;
  cell: number; lead: boolean; timing: string; price: number; reverse?: Ability;
};
export type Mask = { key: string; night?: boolean; flip?: boolean; price: number; foil: string; lead: boolean; grow: [number, number, number] | null };
export type Face = { id: number; suit: number; rank: number; mark: string };
export type Offer = {
  key: string; kind: 'mask' | 'tool' | 'level' | 'prop' | 'pack' | 'finish';
  price: number; levels?: number; foil?: string; target: 'card' | 'mask' | ''; targets: (string | number)[]; blocked: string;
};
export type Step = {
  subtotal?: Value;
  label: string; change: string; card: number; key: string; chips: Value; mult: Value;
};
export type Receipt = {
  progress?: number; gap?: Value; flips?: Entries<{ points: Value; passes: boolean }>;
  hand: string; level: number; base: number; rate: number; cards: number[]; events: Step[]; points: Value;
  mult: Value; chips: Value; income: number; charge: number; lead: string; leadHit: boolean;
  lights: number; passes: boolean; shown?: Face[];
};
export type Summary = {
  seed: string; troupe: string; difficulty: string; stage: number; best: Value;
  total: Value; won: boolean;
};
export type Run = Summary & {
  phase: 'poster' | 'show' | 'store' | 'clear' | 'end'; mode: string; city: string;
  levels: Entries<number>; counts: Entries<number>; bases: Entries<[number, number]>;
  clears: number; skips: number; money: number; props: string[]; charge: number; lamp: number;
  last: Receipt | null; payout: Entries<number> | null; high: boolean; station: number;
  scene: string; boss: string; finale: string; target: Value; prize: number; invite: Value; road: number;
  score: Value; plays: number; discards: number; hsize: number; seats: number;
  hand: Face[]; deck: Face[]; masks: Mask[]; remaining: number[]; sealed: number[]; sort: string;
  maxPlay: number; maxDiscard: number; discardStep: number; cost: number;
  offers: (Offer | null)[]; pack: { key: string; items: Offer[] } | null;
};
export type Saved = {
  run: Run | null; revision: number; allowed: string[];
  book: { games: number; wins: number; plays: number; best: Value; farthest: number;
    found: string[]; tours: (Summary & { masks: string[]; night?: string[]; endless: boolean })[] };
};
export type Catalog = {
  suits: string[]; ranks: string[]; hands: Entries<[string, number, number, number, number, string]>;
  marks: Entries<[string, string]>; finishes: Entries<[string, string]>; bosses: Entries<[string, string]>;
  packs: Entries<[string, string, number]>; tools: Entries<[string, string, number]>;
  props: Entries<[string, string, number]>; troupes: Entries<[string, string, string, number]>;
  masks: Entries<Ability>; difficulty: Entries<[string, string, number]>; rarity: string[];
  rules: { seats: number; lamp: number; charge: number; select: number; main: number; cardPoints: number[] };
};
export type Load = Saved & { catalog: Catalog };
export type Start = {
  op: 'start'; difficulty: string; troupe: string; mode: 'daily' | 'fresh' | 'seed'; seed?: string;
};
export type Move = Start
  | { op: 'play'; cards: number[]; lead?: string }
  | { op: 'discard'; cards: number[] }
  | { op: 'reorder'; kind: 'mask' | 'card'; order: (number | string)[] }
  | { op: 'arrange'; kind: 'rank' | 'suit' }
  | { op: 'enter'; choice: 'normal' | 'high' | 'road' }
  | { op: 'buy'; index: number; target?: string | number }
  | { op: 'sell' | 'flip'; key: string }
  | { op: 'refresh' | 'pass' | 'next' | 'encore' };
export type Panel =
  | 'trials' | 'exercise' | 'trialHelp' | 'trialLog' | 'trialGuide' | 'albumFilter' | { trialMask: string }
  | 'menu' | 'rules' | 'setup' | 'hands' | 'album' | 'stats' | 'light' | 'deck' | 'details'
  | 'leave' | 'pass' | 'route' | 'inspect' | 'props'
  | { mask: string; album?: boolean }
  | { card: number } | { sell: string } | { restart: Start } | { offer: number };
export type Settings = { keys: boolean; sound: boolean; speed: 0 | 1 | 2 };
