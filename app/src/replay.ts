/**
 * 棋类终局快照的**逐步回放**（只做客户端重建，不新增接口）。
 *
 * 服务端在 v1.18.1 起把 `moves` 写进快照（五子棋 / 翻转棋 / 点格棋 / 四子棋；
 * 象棋与军棋本来就有）。这里用「空盘 + 前 N 手」重建第 N 手的局面，
 * 渲染仍复用 HistoryScreen 里现成的棋盘组件。
 *
 * 象棋和军棋在终局盘面上按记录逆序还原起点、落点和被吃的棋子。
 */

import type { LuzhanqiSnapshot, UtttSnapshot, XiangqiSnapshot } from './api';

export const REPLAYABLE_GAMES = new Set(['gomoku', 'reversi', 'dots', 'connect4', 'xiangqi', 'uttt', 'luzhanqi']);

function validSquare<T>(board: T[][], square: number[]) {
  return Array.isArray(square) && square.length === 2 && board?.[square[0]]?.[square[1]] !== undefined;
}

function xiangqiMoves(snap: XiangqiSnapshot) {
  const moves = snap.moves;
  return Array.isArray(moves) && moves.every(move => move && typeof move.piece === 'string' &&
    validSquare(snap.board, move.from) && validSquare(snap.board, move.to)) ? moves : [];
}

function luzhanqiMoves(snap: LuzhanqiSnapshot) {
  const moves = snap.moves;
  if (!Array.isArray(moves)) return [];
  return moves.every(move => move && typeof move.piece === 'string' &&
    validSquare(snap.board, move.from) && validSquare(snap.board, move.to) &&
    (move.captured == null ? move.outcome == null : typeof move.captured === 'string' &&
      (move.outcome === 'attacker_dies' || move.outcome === 'defender_dies' || move.outcome === 'both_die')))
    ? moves : [];
}

function utttMoves(snap: UtttSnapshot) {
  const { boards, local_results: results, moves } = snap;
  // 旧记录可以只有最终盘面。着法不齐时保留该盘面，避免显示虚假的开局。
  if (!Array.isArray(moves) || moves.length === 0 || boards?.length !== 9 || results?.length !== 9 ||
    boards.flat().filter(Boolean).length !== moves.length) return [];
  const occupied = new Set<number>();
  for (const move of moves) {
    if (!move) return [];
    const { board, cell, color } = move;
    const stone = color === 'black' ? 1 : color === 'white' ? 2 : 0;
    if (!stone || boards[board]?.[cell] !== stone) return [];
    const index = board * 9 + cell;
    if (occupied.has(index)) return [];
    occupied.add(index);
  }
  return moves;
}

export function replayStepCount(snap: any): number {
  if (!snap || !REPLAYABLE_GAMES.has(snap.game)) return 0;
  if (snap.game === 'xiangqi') return xiangqiMoves(snap).length;
  if (snap.game === 'luzhanqi') return luzhanqiMoves(snap).length;
  if (snap.game === 'uttt') return utttMoves(snap).length;
  return Array.isArray(snap.moves) ? snap.moves.length : 0;
}

function emptyBoard(rows: number, cols: number): number[][] {
  return Array.from({ length: rows }, () => Array(cols).fill(0));
}

/** 第 `step` 手结束后的完整快照（step=0 是开局）。 */
export function snapshotAtStep(snap: any, step: number): any {
  const moves = Array.isArray(snap?.moves) ? snap.moves : [];
  const n = Math.max(0, Math.min(step, moves.length));
  const atEnd = n >= moves.length;
  const finish = (view: any) => ({
    ...view,
    winner: atEnd ? view.winner : null,
    reason: atEnd ? view.reason : null,
  });

  if (snap?.game === 'xiangqi') {
    const history = xiangqiMoves(snap);
    if (atEnd || !history.length) return snap;
    const board = (snap as XiangqiSnapshot).board.map(row => [...row]);
    for (let index = history.length - 1; index >= n; index--) {
      const { from: [fr, fc], to: [tr, tc], piece, captured } = history[index];
      board[fr][fc] = piece;
      board[tr][tc] = captured ?? null;
    }
    return finish({ ...snap, board, moves: history.slice(0, n) });
  }

  if (snap?.game === 'luzhanqi') {
    const history = luzhanqiMoves(snap);
    if (atEnd || !history.length) return snap;
    const board = (snap as LuzhanqiSnapshot).board.map(row => [...row]);
    // 军棋由红方先手，双方严格轮流。碰子胜负直接读战绩中的权威记录。
    for (let index = history.length - 1; index >= n; index--) {
      const { from: [fr, fc], to: [tr, tc], piece, captured } = history[index];
      const red = index % 2 === 0;
      board[fr][fc] = { c: red ? 'red' : 'black', p: piece };
      board[tr][tc] = captured == null ? null : { c: red ? 'black' : 'red', p: captured };
    }
    return finish({ ...snap, board, moves: history.slice(0, n) });
  }

  if (snap?.game === 'uttt') {
    const history = utttMoves(snap);
    if (atEnd || !history.length) return snap;
    const boards = emptyBoard(9, 9);
    const lastPlyByBoard = Array<number>(9).fill(0);
    history.forEach(({ board, cell, color }, index) => {
      lastPlyByBoard[board] = index + 1;
      if (index < n) boards[board][cell] = color === 'black' ? 1 : 2;
    });
    // 封盘后不能再落子。有终局归属的小盘，最后一手就是封盘手。
    const local_results = lastPlyByBoard.map((ply, board) => ply > 0 && ply <= n ? snap.local_results[board] : 0);
    const lastMove = history[n - 1];
    const active_board = lastMove && local_results[lastMove.cell] === 0 ? lastMove.cell : null;
    return finish({ ...snap, boards, local_results, active_board, moves: history.slice(0, n), last_move: lastMove ?? null });
  }

  if (snap?.game === 'gomoku') {
    const size = snap.board_size || 15;
    const board = emptyBoard(size, size);
    for (const m of moves.slice(0, n)) {
      const stone = m.color === 'black' ? 1 : 2;
      if (board[m.y]?.[m.x] !== undefined) board[m.y][m.x] = stone;
    }
    return finish({ ...snap, board });
  }

  if (snap?.game === 'reversi') {
    const size = snap.board_size || 8;
    const board = emptyBoard(size, size);
    // 初始四子（与 server/app/game/reversi.py 的 INITIAL_STONES 一致）
    const middle = Math.floor(size / 2);
    board[middle - 1][middle - 1] = 2; board[middle][middle] = 2;
    board[middle][middle - 1] = 1; board[middle - 1][middle] = 1;
    for (const m of moves.slice(0, n)) {
      const stone = m.color === 'black' ? 1 : 2;
      if (board[m.y]?.[m.x] === undefined) continue;
      board[m.y][m.x] = stone;
      for (const [fx, fy] of (m.flipped || [])) {
        if (board[fy]?.[fx] !== undefined) board[fy][fx] = stone;
      }
    }
    return finish({ ...snap, board });
  }

  if (snap?.game === 'connect4') {
    const rows = snap.rows || 6;
    const cols = snap.cols || 7;
    const board = emptyBoard(rows, cols);
    for (const m of moves.slice(0, n)) {
      if (m.action === 'pop' && board[rows - 1]?.[m.x] !== undefined) {
        for (let row = rows - 1; row > 0; row--) board[row][m.x] = board[row - 1][m.x];
        board[0][m.x] = 0;
      } else if (board[m.y]?.[m.x] !== undefined) {
        board[m.y][m.x] = m.color === 'black' ? 1 : 2;
      }
    }
    return finish({ ...snap, board });
  }

  if (snap?.game === 'dots') {
    const dots = snap.dots || 5;
    const rows = dots - 1;
    const cols = dots - 1;
    const h = Array.from({ length: rows + 1 }, () => Array(cols).fill(0));
    const v = Array.from({ length: rows }, () => Array(cols + 1).fill(0));
    const boxes = emptyBoard(rows, cols);
    const scores: Record<number, number> = { 1: 0, 2: 0 };
    for (const m of moves.slice(0, n)) {
      const player = m.player === 2 ? 2 : 1;
      if (m.orient === 'h') {
        if (h[m.y]?.[m.x] !== undefined) h[m.y][m.x] = player;
      } else if (v[m.y]?.[m.x] !== undefined) {
        v[m.y][m.x] = player;
      }
      for (const [by, bx] of (m.completed || [])) {
        if (boxes[by]?.[bx] !== undefined) {
          boxes[by][bx] = player;
          scores[player] += 1;
        }
      }
    }
    return finish({ ...snap, h, v, boxes, scores });
  }

  return snap;
}
