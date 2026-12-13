/** 服务端权威视图；客户端不推演蜘蛛纸牌规则。 */
export interface SpiderMove { source: number; index: number; target: number; }
export interface SpiderState {
  columns: (number | null)[][];
  stock_count: number;
  completed: number;
  total_runs: number;
  move_count: number;
  revision: number;
  can_undo: boolean;
  can_deal: boolean;
  legal_moves: SpiderMove[];
  finished: boolean;
  winner: string | null;
  reason: string | null;
}
export interface SpiderSnapshot extends SpiderState { game: 'spider'; }

const HINT_EFFECTS = ['移到空列', '接长顺牌', '腾出一列空位', '翻开一张暗牌', '收齐一组 K 到 A'];

/** 只从服务器给出的合法着法中推荐，并且只读取已经翻开的牌。 */
export function spiderHint(game: Pick<SpiderState, 'columns' | 'legal_moves'>) {
  let best: { move: SpiderMove; effect: string; priority: number } | null = null;
  for (const move of game.legal_moves) {
    const source = game.columns[move.source];
    const target = game.columns[move.target];
    if (!target.length && move.index === 0) continue; // 整列挪到空位只会交换列的位置。
    const tail = [...target, ...source.slice(move.index)].slice(-13);
    const completes = tail.length === 13 && tail.every((rank, i) => rank === 13 - i);
    const reveals = source[move.index - 1] === null;
    const priority = completes ? 4 : reveals ? 3 : move.index === 0 ? 2 : target.length ? 1 : 0;
    if (best && priority <= best.priority) continue;
    best = { move, effect: HINT_EFFECTS[priority], priority };
  }
  return best;
}

export interface SpiderProgress {
  completed: number;
  total_runs: number;
  reason: 'completed' | 'abandoned' | null;
}

export function spiderProgressLabel({ completed, total_runs, reason }: SpiderProgress): string {
  const count = `${completed}/${total_runs}`;
  if (reason === 'completed') return `通关 ${count}`;
  if (reason === 'abandoned') return `结束 ${count}`;
  return `${count} 组`;
}

export const spiderRank = (rank: number) => ({ 1: 'A', 11: 'J', 12: 'Q', 13: 'K' }[rank] ?? String(rank));
