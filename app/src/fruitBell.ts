export type FruitBellMode = 'classic' | 'simple';
type FruitBellPace = 'standard' | 'relaxed';
export type FruitBellFruit = 'lemon' | 'pear' | 'peach' | 'pineapple' | 'cherry';

export const fruitBellModeLabels: Record<FruitBellMode, string> = { classic: '经典版', simple: '简化版' };
export const fruitBellPaceLabels: Record<FruitBellPace, string> = { standard: '标准', relaxed: '舒缓' };
export const fruitBellFruitLabels: Record<FruitBellFruit, string> = {
  lemon: '柠檬', pear: '梨', peach: '桃', pineapple: '菠萝', cherry: '樱桃',
};
export const fruitBellFinishReasons: Record<string, string> = {
  completed: '三张果单共 30 拍已完成', finale: '两人尾盘已结束', exhausted: '最后一次抢铃已结束', last_player: '场上只剩一席',
  leave: '玩家离开房间，提前结算', surrender: '玩家认输，提前结算', disconnect: '玩家断线超时，提前结算',
};

export interface FruitBellCard {
  fruit: FruitBellFruit;
  count: number;
}

interface FruitBellPlayer {
  id: number;
  nickname: string;
  is_bot: boolean;
  ai_difficulty?: string | null;
  connected: boolean;
}

interface Score {
  id: number;
  rank: number | null;
  correct: number;
  wrong: number;
  forfeited: boolean;
}

interface ClassicSnapshot {
  mode: 'classic';
  scores: (Score & { card_count: number; eliminated: boolean })[];
  pot_count: number;
}

interface SimpleSnapshot {
  mode: 'simple';
  scores: (Score & { score: number })[];
}

export type FruitBellSnapshot = (ClassicSnapshot | SimpleSnapshot) & {
  game: 'fruit_bell';
  pace: FruitBellPace;
  winner: number | string | null;
  reason: string | null;
};

interface LiveView {
  match_id: string;
  revision: number;
  players: FruitBellPlayer[];
  your_uid: number;
  reveal_id: number;
  remaining_ms: number | null;
  paused: boolean;
  can_ring: boolean;
  finished: boolean;
}

export type ClassicFruitBellView = Extract<FruitBellSnapshot, { mode: 'classic' }> & LiveView & {
  phase: 'waiting_flip' | 'open' | 'review' | 'finished';
  turn_id: number;
  next_flipper: number | null;
  seats: { id: number; dark_count: number; open_count: number; top: FruitBellCard | null;
    eliminated: boolean; forfeited: boolean }[];
  last_revealed: number | null;
  last_flip_reason: 'offline' | 'timeout' | null;
  finale_rings_left: number | null;
  can_flip: boolean;
  flip_in_ms: number | null;
  last_result: { reveal_id: number; kind: 'correct' | 'wrong'; actor_id: number; cards_won: number;
    matching_fruits: FruitBellFruit[]; fruit_counts?: Partial<Record<FruitBellFruit, number>>;
    penalized_to: number[]; eliminated: boolean } | null;
};

export type SimpleFruitBellView = Extract<FruitBellSnapshot, { mode: 'simple' }> & LiveView & {
  phase: 'preview' | 'open' | 'review' | 'finished';
  order: { index: number; fruit: FruitBellFruit; target: number };
  beat_index: number;
  slots: (FruitBellCard | null)[];
  changed_slot: number | null;
  submitted: boolean;
  last_result: { reveal_id: number; kind: 'scored' | 'void'; actual_count: number | null;
    winners: number[]; wrong: number[] } | null;
};

export type FruitBellView = ClassicFruitBellView | SimpleFruitBellView;
export type FruitBellActionKind = 'ring' | 'flip';
export type FruitBellAction =
  | { type: 'fruit_bell_ring'; match_id: string; reveal_id: number }
  | { type: 'fruit_bell_flip'; match_id: string; turn_id: number };

export function fruitBellAction(game: FruitBellView | null, kind: FruitBellActionKind): FruitBellAction | null {
  if (!game || game.finished || game.paused) return null;
  if (kind === 'flip') {
    return game.mode === 'classic' && game.can_flip
      ? { type: 'fruit_bell_flip', match_id: game.match_id, turn_id: game.turn_id } : null;
  }
  return game.can_ring && !(game.mode === 'simple' && game.submitted)
    ? { type: 'fruit_bell_ring', match_id: game.match_id, reveal_id: game.reveal_id } : null;
}

export function sameFruitBellAction(a: FruitBellAction | null, b: FruitBellAction | null): boolean {
  if (!a || !b || a.match_id !== b.match_id) return false;
  if (a.type === 'fruit_bell_flip') return b.type === a.type && a.turn_id === b.turn_id;
  return b.type === a.type && a.reveal_id === b.reveal_id;
}

export function isFruitBellView(value: unknown): value is FruitBellView {
  if (!value || typeof value !== 'object') return false;
  const view = value as Partial<FruitBellView>;
  return view.game === 'fruit_bell' && (view.mode === 'classic' || view.mode === 'simple')
    && typeof view.match_id === 'string' && typeof view.revision === 'number';
}

export function acceptsFruitBellView(previous: FruitBellView | null, next: FruitBellView,
  source: string): boolean {
  if (previous?.match_id !== next.match_id) return source === 'sync' || source === 'game_start';
  if (previous.mode !== next.mode || next.revision < previous.revision || (previous.finished && !next.finished)) return false;
  if (next.revision > previous.revision || source === 'sync') return true;
  return source === 'fruit_bell_state' && next.players.some((player, index) =>
    player.connected !== previous.players[index]?.connected);
}
