/** 仅整理浮岛兽团的公开战报和本座可选操作。胜负、数值和消费均由服务端决定。 */
export type Side = 'black' | 'white';
export type Outcome = Side | 'draw';
export type Sides<T> = Record<Side, T>;
export type Stats = { attack: number; health: number };
export type Pet = Stats & { name: string; key: string; stars: number; charm: string | null };
export type Crew = Pet & { refund: number; replace_cost: number };
export type Offer = { key: string; cost: number; frozen: boolean };
export type Trait = {
  name: string;
  role: string;
  unlock: number;
  ability: string;
  links: { other: string; name: string; detail: string }[];
  levels: (Stats & { detail: string })[];
};
export type Supply = { name: string; kind: string; detail: string };
export type Guide = {
  pets: Record<string, Trait>;
  summons: Record<string, { name: string; detail: string }>;
  size: number;
  supplies: Record<string, Supply>;
  flags: Record<string, { name: string; detail: string }>;
  carry: number;
  price: number;
  supply_price: number;
  refresh: number;
};
export type Action =
  | { op: 'ready' | 'cancel' | 'roll' }
  | { op: 'sell' | 'freeze'; source: number }
  | { op: 'flag'; target: number }
  | { op: 'upgrade' | 'recruit' | 'feed' | 'wear' | 'swap' | 'merge' | 'replace'; source: number; target: number };
export type Focus = { from: 'market' | 'team' | 'rival'; index: number };
export type Frame = [attack: number, health: number, shield: number, spirit?: string];
export type Step = {
  kind: 'start' | 'flag' | 'buff' | 'clash' | 'heal' | 'out' | 'spark' | 'summon';
  beat: number;
  chain: number[];
  text: string;
  sources: number[];
  targets: number[];
  state: (Frame | null)[];
};
export type Recap = { number: number; flag: string; flag_name: string; winner: Outcome; remaining: number[] };
export type Feats = { summons: number; heals: number; chain: number; breaks: number };
export type Badge = { title: string; theme: string };
export type Link = { keys: string[]; name: string; detail: string; ready: boolean };
export type Earned = { xp: number; level: number; upgraded: boolean; new: string[]; unlocked: string[] };
export type Report = Recap & {
  anchors: number[];
  lineup: (Pet | null)[];
  damage: number[];
  steps: Step[];
  legacy?: boolean;
  summons?: Record<string, string>;
  feats?: Feats[];
};
export const size = 5;

/** v1.44 历史战报保持原伤害、顺序及位置，给每一边末尾各补一格。 */
export function normalizeReport(report: Report): Report {
  if (report.lineup?.length !== 8) return report;
  const pad = <T>(side: T[], blank: T) => [...side.slice(0, 4), blank, ...side.slice(4), blank];
  const slot = (n: number) => (n < 4 ? n : n + 1);
  return {
    ...report,
    legacy: true,
    anchors: [-1, -1],
    lineup: pad(report.lineup, null),
    damage: pad(report.damage, 0),
    steps: report.steps.map(step => ({
      ...step,
      state: pad(step.state, null),
      sources: step.sources.map(slot),
      targets: step.targets.map(slot),
      beat: 0,
      chain: [0, 0],
    })),
  };
}
export type PackSnapshot = {
  game: 'isle_pack';
  winner: Outcome | null;
  reason: string | null;
  target: number;
  limit: number;
  scores: Sides<number>;
  rounds: Recap[];
  last: Report | null;
};
export type PackView = PackSnapshot & {
  match_id: string;
  number: number;
  revision: number;
  flag: string;
  anchor: number;
  notice: string;
  links: Link[];
  badges: Partial<Sides<Badge | null>>;
  earned?: Earned;
  uses: Record<string, number>;
  next_income: number | null;
  members: Sides<number>;
  ready: Sides<boolean>;
  gold: number;
  side: Side;
  team: (Crew | null)[];
  market: (Offer | null)[];
  legal: Action[];
  guide: Guide;
};
type Update = Omit<PackView, 'guide' | 'last'> & Partial<Pick<PackView, 'guide' | 'last'>>;

export function nextView(current: PackView | null, patch: Update, sync: boolean): PackView | null {
  const old = current?.match_id === patch.match_id ? current : null;
  if (!old && !sync) return current;
  if (old && (patch.revision < old.revision || (old.winner && !patch.winner))) return current;
  const guide = patch.guide ?? old?.guide;
  if (!guide) return current;
  // 对方先就绪时，本人的 revision 不递增，仍需接收 ready。小消息沿用上一战。
  return {
    ...patch,
    guide,
    last: patch.last === undefined ? (old?.last ?? null) : patch.last ? normalizeReport(patch.last) : null,
  };
}

export function newBattle(old: PackView | null, view: PackView) {
  if (!view.last || (view.winner && !['victories', 'round_limit'].includes(view.reason ?? ''))) return false;
  return old?.match_id !== view.match_id || old.last?.number !== view.last.number;
}
export const opposite = (side: Side): Side => (side === 'black' ? 'white' : 'black');
export const offset = (side: Side) => (side === 'black' ? 0 : size);
export const position = (slot: number) => '第 ' + (slot + 1) + ' 位';
export const resultName = (winner: Outcome, side: Side) =>
  winner === 'draw' ? '平局' : side === winner ? '胜利' : '失利';

export function targets(legal: Action[], focus: Focus | null, slot: number) {
  if (!focus || focus.from === 'rival') return [];
  return legal.filter(
    m =>
      'source' in m &&
      'target' in m &&
      m.source === focus.index &&
      m.target === slot &&
      (focus.from === 'team' ? m.op === 'swap' || m.op === 'merge' : m.op !== 'swap' && m.op !== 'merge'),
  );
}

export function promptFor(game: PackView, action: Action) {
  if (!('source' in action)) return '';
  const src = game.team[action.source];
  if (action.op === 'sell' && src)
    return '送别' + src.name + '，收回 ' + src.refund + ' 金币。它吃过的点心和挂饰会一起失去。';
  if (!('target' in action)) return '';
  const dst = game.team[action.target];
  if (!dst) return '';
  const next = game.market[action.source];
  if (action.op === 'replace' && next)
    return (
      '用一星' +
      game.guide.pets[next.key].name +
      '替换' +
      position(action.target) +
      '的' +
      dst.name +
      '，抵扣后花费 ' +
      dst.replace_cost +
      ' 金币。新伙伴保留点心加成和挂饰。'
    );
  if (action.op === 'wear' && dst.charm && next)
    return (
      '给' +
      dst.name +
      '戴上' +
      game.guide.supplies[next.key].name +
      '，会失去原先的' +
      game.guide.supplies[dst.charm].name +
      '。'
    );
  if (action.op === 'merge' && src)
    return '两只' + src.name + '合并到' + position(action.target) + '，星数和点心加成相加，保留已有挂饰。';
  return '';
}

export const opLabel: Record<Action['op'], string> = {
  roll: '刷新',
  ready: '确认出战',
  cancel: '撤回',
  flag: '授旗',
  freeze: '锁货',
  sell: '送别',
  recruit: '招募',
  upgrade: '升星',
  feed: '喂食',
  wear: '佩戴',
  swap: '换位',
  merge: '合并',
  replace: '换将',
};

/** 回放动态换位，死亡交锋最后一帧仍显示倒下的伙伴。 */
export function queue(side: Side, step: Step, previous?: Step) {
  const start = offset(side);
  return Array.from({ length: size }, (_, i) => start + i).filter(
    i => step.state[i]?.[1] || (step.state[i] && ['clash', 'spark'].includes(step.kind) && previous?.state[i]?.[1]),
  );
}

/** 交锋事件可能同时含援击和溅射，只有两名主攻者前移。 */
export function opponentSlot(step: Step, slot: number) {
  if (step.kind !== 'clash') return undefined;
  const a = step.sources.find(s => s < size),
    b = step.sources.find(s => s >= size);
  return slot === a ? b : slot === b ? a : undefined;
}

export function stepTime(step: Step) {
  if (step.kind === 'clash' || step.kind === 'spark') return 940;
  if (step.kind === 'start') return 720;
  if (step.kind === 'out') return 430;
  return 620;
}
