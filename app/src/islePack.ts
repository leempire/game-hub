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
  levels: (Stats & { detail: string })[];
};
export type Supply = { name: string; kind: string; detail: string };
export type Guide = {
  pets: Record<string, Trait>;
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
export type Frame = [attack: number, health: number, shield: number];
export type Step = {
  kind: 'start' | 'flag' | 'buff' | 'clash' | 'heal' | 'out' | 'spark';
  text: string;
  sources: number[];
  targets: number[];
  state: (Frame | null)[];
};
export type Recap = { number: number; flag: string; flag_name: string; winner: Outcome; remaining: number[] };
export type Report = Recap & { lanes: number[]; lineup: (Pet | null)[]; damage: number[]; steps: Step[] };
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
  lane: number;
  first_lane: number;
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
  return { ...patch, guide, last: patch.last === undefined ? (old?.last ?? null) : patch.last };
}

export function newBattle(old: PackView | null, view: PackView) {
  if (!view.last || (view.winner && !['victories', 'round_limit'].includes(view.reason ?? ''))) return false;
  return old?.match_id !== view.match_id || old.last?.number !== view.last.number;
}
export const opposite = (side: Side): Side => (side === 'black' ? 'white' : 'black');
export const offset = (side: Side) => (side === 'black' ? 0 : 4);
export const laneLabel = (index: number) => (index === 0 ? '上路' : '下路');
export const roleLabel = (slot: number) => (slot % 2 ? '后援' : '先锋');
export const position = (slot: number) => laneLabel(Math.floor(slot / 2)) + roleLabel(slot);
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
  flag: '换路',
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

/** 队员在同一屏幕上始终朝向对方。排序只影响显示，槽号仍取服务端数组下标。 */
export function rowSlots(side: Side, lane: number) {
  const left = offset(side) + lane * 2,
    right = offset(opposite(side)) + lane * 2;
  return [left + 1, left, right, right + 1];
}

/** 交锋事件可能同时含援击和溅射，只有两名主攻者前移。 */
export function opponentSlot(step: Step, slot: number) {
  if (step.kind !== 'clash') return undefined;
  const a = step.sources.find(s => s < 4),
    b = step.sources.find(s => s >= 4);
  return slot === a ? b : slot === b ? a : undefined;
}

export function stepTime(step: Step) {
  if (step.kind === 'clash' || step.kind === 'spark') return 940;
  if (step.kind === 'start') return 720;
  if (step.kind === 'out') return 430;
  return 620;
}
