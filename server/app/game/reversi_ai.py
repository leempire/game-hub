"""Reversi AI — positional weights + mobility + minimax with alpha-beta.

Interface: best_move(board, player) -> (x, y) | None
Board: list[list[int]] (8×8), board[y][x], EMPTY=0 / BLACK=1 / WHITE=2.
"""

import random
import time
from app.game.ai_difficulty import normalize_difficulty
from app.game.reversi import (
    BOARD_SIZE, EMPTY, BLACK, WHITE,
    get_legal_moves, apply_move, opponent, count_stones,
)

_TIME_BUDGET = 0.15

# Position weight table: corners highly valued, X/C squares penalised.
_WEIGHTS = [
    [ 100, -20,  10,   5,   5,  10, -20,  100],
    [ -20, -50,  -2,  -2,  -2,  -2, -50,  -20],
    [  10,  -2,   1,   1,   1,   1,  -2,   10],
    [   5,  -2,   1,   0,   0,   1,  -2,    5],
    [   5,  -2,   1,   0,   0,   1,  -2,    5],
    [  10,  -2,   1,   1,   1,   1,  -2,   10],
    [ -20, -50,  -2,  -2,  -2,  -2, -50,  -20],
    [ 100, -20,  10,   5,   5,  10, -20,  100],
]


def _weight(x, y, size):
    if size == BOARD_SIZE:
        return _WEIGHTS[y][x]
    if x in (0, size - 1) and y in (0, size - 1):
        return 100
    if x in (0, 1, size - 2, size - 1) and y in (0, 1, size - 2, size - 1):
        return -50 if x not in (0, size - 1) and y not in (0, size - 1) else -20
    return 10 if x in (0, size - 1) or y in (0, size - 1) else 1


# ── evaluation ─────────────────────────────────────────────────────

def _pos_score(board, player):
    """Sum of position weights for *player*'s stones minus opponent's."""
    opp = opponent(player)
    score = 0
    for y in range(len(board)):
        for x in range(len(board)):
            if board[y][x] == player:
                score += _weight(x, y, len(board))
            elif board[y][x] == opp:
                score -= _weight(x, y, len(board))
    return score


def _stone_score(board, player):
    """Stone count difference (important in endgame)."""
    stones = count_stones(board)
    my_count = stones["black"] if player == BLACK else stones["white"]
    opp_count = stones["white"] if player == BLACK else stones["black"]
    return my_count - opp_count


def _evaluate(board, player, move_count):
    """Combined evaluation for *player*."""
    pos = _pos_score(board, player)
    mob = (move_count - len(get_legal_moves(board, opponent(player)))) * 5
    empty = sum(row.count(EMPTY) for row in board)
    stn = _stone_score(board, player) * (2 if empty < 12 else 0)
    return pos + mob + stn


# ── minimax (NegaMax) ─────────────────────────────────────────────

def _minimax(board, player, depth, alpha, beta, deadline):
    """NegaMax from *player*'s perspective; depth counts actual placements."""
    if time.monotonic() > deadline:
        raise _Timeout

    moves = get_legal_moves(board, player)
    opp = opponent(player)
    if not moves:
        if get_legal_moves(board, opp):
            # 轮空只交回行棋权，不占剩余空位，也不消耗搜索深度。
            score, _ = _minimax(board, opp, depth, -beta, -alpha, deadline)
            return -score, None
        # 双方均无着法，按实际棋子数结算，棋盘可以尚未下满。
        diff = _stone_score(board, player)
        if diff > 0:
            return 10000 + diff, None
        if diff < 0:
            return -10000 + diff, None
        return 0, None

    if depth == 0:
        return _evaluate(board, player, len(moves)), None

    # move ordering: corners first for better pruning
    moves.sort(key=lambda m: _weight(m[0], m[1], len(board)), reverse=True)

    best_score, best_move = -100001, None
    for mx, my in moves:
        nb = [row[:] for row in board]
        apply_move(nb, mx, my, player)
        sc, _ = _minimax(nb, opp, depth - 1, -beta, -alpha, deadline)
        sc = -sc
        if sc > best_score:
            best_score = sc
            best_move = (mx, my)
        alpha = max(alpha, sc)
        if alpha >= beta:
            break
    return best_score, best_move


class _Timeout(Exception):
    """Discard incomplete iterative-deepening layers."""


# ── public API ────────────────────────────────────────────────────

def best_move(board, player, difficulty="normal", rng=None):
    """Choose best move for *player*.

    Args:
        board: list[list[int]] 8×8, board[y][x], EMPTY/BLACK/WHITE.
        player: BLACK (1) or WHITE (2).
    Returns:
        (x, y) or None (no legal moves → must pass).
    """
    moves = get_legal_moves(board, player)
    if not moves:
        return None
    if len(moves) == 1:
        return moves[0]

    level = normalize_difficulty(difficulty)
    if level == "easy":
        return (rng or random).choice(moves)
    empty = sum(row.count(EMPTY) for row in board)
    # adaptive depth: deeper in endgame (fewer moves per position)
    if empty <= 10:
        max_depth = 8
    elif empty <= 16:
        max_depth = 6
    else:
        max_depth = 4

    deadline = time.monotonic() + (_TIME_BUDGET if level == "normal" else 0.5)
    if level == "hard":
        max_depth += 2
    result = moves[0]
    for depth in range(1, min(max_depth, empty) + 1):
        try:
            _, m = _minimax(board, player, depth,
                            -100001, 100001, deadline)
        except _Timeout:
            break
        if m is not None:
            result = m
        if time.monotonic() > deadline:
            break
    return result
