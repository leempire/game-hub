export type GoldMinerKind = 'small_gold' | 'medium_gold' | 'large_gold' | 'crystal' | 'rock' | 'mouse' | 'barrel';
export type GoldMinerPhase = 'countdown' | 'mining' | 'intermission' | 'finished';
export type GoldMinerReason = 'cleared' | 'target_missed' | 'ranking' | 'aborted';
export type GoldMinerActionKind = 'cast' | 'release';

export interface GoldMinerObject {
  id: number;
  kind: GoldMinerKind;
  x: number;
  y: number;
  radius: number;
  value: number;
  return_speed: number;
  patrol_span?: number;
  patrol_turn_ms?: number;
  motion_started_ms?: number;
}

export interface GoldMinerBlast { x: number; y: number; radius: number; at_ms: number; seat?: number }

export function goldMinerObjectX(object: GoldMinerObject, elapsed: number): number {
  const { patrol_span: span, patrol_turn_ms: turn, motion_started_ms: start } = object;
  if (!span || !turn || start == null) return object.x;
  const phase = (1 + Math.max(0, elapsed - start) / turn) % 4;
  return object.x + span * (1 - Math.abs(2 - phase));
}

export interface GoldMinerHook {
  phase: 'swing' | 'extend' | 'empty' | 'loaded';
  angle: number;
  direction: -1 | 1;
  started_ms: number;
  ends_ms: number | null;
  from_length: number;
  to_length: number;
  cargo: GoldMinerObject | null;
}

export interface GoldMinerSeatHook {
  seat: number;
  pivot: [number, number];
  hook: GoldMinerHook;
}

export interface GoldMinerStanding {
  user_id: number;
  seat: number;
  username: string;
  nickname: string | null;
  is_bot: boolean;
  ai_difficulty: 'easy' | 'normal' | 'hard' | null;
  score: number;
  stage_score: number;
  stage_scores: number[];
  rank: number | null;
  finish_reason: string | null;
  connected?: boolean;
}

export interface GoldMinerSnapshot {
  game: 'gold_miner';
  match_id: string;
  solo: boolean;
  stage: number;
  stage_count?: number;
  stage_targets?: number[];
  standings: GoldMinerStanding[];
  reason: GoldMinerReason | null;
  mineral_counts?: Record<string, Partial<Record<GoldMinerKind, number>>>;
}

export interface GoldMinerView {
  match_id: string;
  revision: number;
  stage: number;
  stage_count: number;
  stage_targets?: number[];
  phase: GoldMinerPhase;
  elapsed_ms: number;
  phase_end_ms: number | null;
  width: number;
  height: number;
  pivot: [number, number];
  sweep_degrees: number;
  sweep_period_ms: number;
  your_seat: number;
  solo: boolean;
  target: number | null;
  objects: GoldMinerObject[];
  hook: GoldMinerHook;
  hooks?: GoldMinerSeatHook[];
  stage_score: number;
  score: number;
  stage_scores: number[];
  releases_left: number;
  can_cast: boolean;
  can_release: boolean;
  last_blast?: GoldMinerBlast | null;
  standings: GoldMinerStanding[];
  last_gain: { revision: number; value: number; kind: GoldMinerKind } | null;
  reason: GoldMinerReason | null;
  finished: boolean;
  paused: boolean;
}

export const goldMinerKindLabels: Record<GoldMinerKind, string> = {
  small_gold: '小金块', medium_gold: '中金块', large_gold: '大金块', crystal: '晶石', rock: '岩石',
  mouse: '洞鼠', barrel: '炸药桶',
};

export const goldMinerReasonLabels: Record<GoldMinerReason, string> = {
  cleared: '闯关成功', target_missed: '未达到本层目标', ranking: '竞速结束', aborted: '对局中止',
};

export function goldMinerFinishLabel(reason: string): string {
  if (reason === 'disconnect' || reason === 'timeout' || reason === 'disconnect_timeout') return '断线超时';
  if (reason === 'left' || reason === 'leave') return '离开房间';
  if (reason === 'surrender') return '认输';
  return '退赛';
}

export type GoldMinerAction = {
  type: `gold_miner_${GoldMinerActionKind}`;
  match_id: string;
  stage: number;
  action_id: string;
};

export interface GoldMinerPending {
  action: GoldMinerAction;
  preview: { angle: number; startedAt: number } | null;
}

export function isGoldMinerView(value: unknown): value is GoldMinerView {
  const game = value as Partial<GoldMinerView> | null;
  return !!game && typeof game.match_id === 'string' && typeof game.revision === 'number'
    && typeof game.elapsed_ms === 'number' && typeof game.stage === 'number'
    && typeof game.width === 'number' && game.width > 0 && typeof game.height === 'number' && game.height > 0
    && typeof game.sweep_degrees === 'number' && game.sweep_degrees > 0
    && typeof game.sweep_period_ms === 'number' && game.sweep_period_ms > 0
    && Array.isArray(game.pivot) && game.pivot.length === 2 && Array.isArray(game.standings)
    && Array.isArray(game.objects) && !!game.hook
    && ['countdown', 'mining', 'intermission', 'finished'].includes(game.phase ?? '')
    && ['swing', 'extend', 'empty', 'loaded'].includes(game.hook.phase);
}

export function acceptsGoldMinerView(previous: GoldMinerView | null, next: GoldMinerView, source: string): boolean {
  if (previous?.match_id !== next.match_id) return source === 'sync' || source === 'game_start';
  return next.revision >= previous.revision && !(previous.finished && !next.finished);
}

export function goldMinerAction(game: GoldMinerView | null, kind: GoldMinerActionKind,
  actionId: string, elapsed: number): GoldMinerAction | null {
  if (!game || game.phase !== 'mining' || game.finished || game.paused
    || (game.phase_end_ms != null && elapsed >= game.phase_end_ms)) return null;
  if (kind === 'cast' ? !game.can_cast : !game.can_release) return null;
  return { type: `gold_miner_${kind}`, match_id: game.match_id, stage: game.stage, action_id: actionId };
}

export function goldMinerPendingAfterView(pending: GoldMinerPending | null, next: GoldMinerView,
  source: string, ack?: unknown): GoldMinerPending | null {
  if (!pending || source === 'sync' || source === 'game_over' || next.paused || next.finished
    || next.phase !== 'mining' || pending.action.action_id === ack
    || next.match_id !== pending.action.match_id || next.stage !== pending.action.stage) return null;
  return pending;
}

export function goldMinerHookPose(game: GoldMinerView, elapsed: number, hook = game.hook): { angle: number; length: number } {
  const { sweep_degrees: sweep, sweep_period_ms: period } = game;
  const time = Math.min(elapsed, game.phase_end_ms ?? elapsed);
  const age = Math.max(0, time - hook.started_ms);
  if (hook.phase !== 'swing') {
    const duration = (hook.ends_ms ?? hook.started_ms) - hook.started_ms;
    const t = duration > 0 ? Math.min(1, age / duration) : 1;
    return { angle: hook.angle, length: hook.from_length + t * (hook.to_length - hook.from_length) };
  }
  if (game.phase !== 'mining') return { angle: hook.angle, length: hook.from_length };
  const cycle = 4 * sweep;
  const origin = hook.direction === 1 ? hook.angle + sweep : 3 * sweep - hook.angle;
  const position = (origin + age / period * cycle) % cycle;
  const angle = position <= 2 * sweep ? position - sweep : 3 * sweep - position;
  return { angle, length: hook.from_length };
}

type ClockSample = { at: number; rtt: number; offset: number };
const SAMPLE_AGE_MS = 15000;

/** Align server logical time to the local monotonic clock. The cast lead only affects the preview. */
export class GoldMinerClock {
  private anchor = { elapsed: 0, at: 0, paused: true };
  private samples: ClockSample[] = [];

  reset(): void {
    this.anchor = { ...this.anchor, paused: true };
    this.samples = [];
  }

  observe(elapsed: number, paused: boolean, at: number): void {
    if (paused !== this.anchor.paused) this.samples = [];
    this.anchor = { elapsed, at, paused };
  }

  sample(elapsed: number, paused: boolean, sentAt: number, receivedAt: number): void {
    const rtt = receivedAt - sentAt;
    if (paused || this.anchor.paused || rtt < 0 || rtt > 2000 || !Number.isFinite(elapsed)) return;
    this.samples = [...this.samples.slice(-7), { at: receivedAt, rtt, offset: elapsed - sentAt - rtt / 2 }];
  }

  read(now: number): number {
    const { elapsed, at, paused } = this.anchor;
    if (paused) return elapsed;
    const sample = this.best(now);
    return Math.max(elapsed, sample ? now + sample.offset : elapsed + now - at);
  }

  castLead(now: number): number {
    return Math.min(120, (this.best(now)?.rtt ?? 0) / 2);
  }

  private best(now: number): ClockSample | undefined {
    let best: ClockSample | undefined;
    for (const sample of this.samples) {
      if (now - sample.at <= SAMPLE_AGE_MS && (!best || sample.rtt <= best.rtt)) best = sample;
    }
    return best;
  }
}
