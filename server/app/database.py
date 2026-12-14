"""SQLite database initialization and helper functions."""

import json
import hashlib
import logging
import sqlite3
import os
import threading
from uuid import uuid4
from datetime import datetime, timezone, timedelta

from app.ai_pricing import CREDIT_UNITS
from app.game import color_duel, isle_pack
from app import isle_logbook, turtle_soup_schema, ai_credit_schema, participants, competition_records, social_schema, talent_schema


_db_path: str = "data/gamehub.db"

# 线程本地连接（见 get_conn 注释）。每个线程复用自己的一条连接，
# 热路径上不再频繁 open/close —— 这是后端假死的根因。
_local = threading.local()


def init_db(db_path: str):
    """Initialize database path and create tables + seed admin."""
    global _db_path
    _db_path = db_path
    os.makedirs(os.path.dirname(db_path) or ".", exist_ok=True)
    conn = get_conn()
    try:
        # WAL 是数据库级持久属性：建库时设一次即可，之后每条连接自动沿用。
        # 不要在 get_conn() 里每条连接都执行 —— 它会拿排它锁，是旧死锁的一环。
        conn.execute("PRAGMA journal_mode=WAL")
        _create_tables(conn)
        conn.commit()
    finally:
        conn.close()


class _ThreadLocalConn:
    """get_conn() 返回的连接代理：`close()` 只回滚未提交事务，不真正关闭。

    踩过的坑（v1.19.0 发布前）：每次请求都 `sqlite3.connect()` / `close()`，
    而连接可能分别在事件循环线程（WS 鉴权、房间落盘）和 AnyIO 线程池线程
    （HTTP 的 `_verify`）里创建/关闭。两个线程同时 open/close 时，
    CPython sqlite3 + SQLite 会卡在 GIL/全局锁上互等：主线程停在
    `sqlite3.connect`、线程池线程停在 `conn.close()`，事件循环从此冻结——
    HTTP 全部超时，浏览器只看到 `Failed to fetch`，进程 CPU 却接近 0。
    改成线程本地复用连接后，没有跨线程的 open/close，问题消失，
    顺带省掉每次连接都要执行一遍的 `PRAGMA journal_mode=WAL`。
    """

    __slots__ = ("_conn", "_closed")

    def __init__(self, conn: sqlite3.Connection):
        self._conn = conn
        self._closed = False

    def __getattr__(self, name):
        return getattr(self._conn, name)

    def close(self):
        if self._closed:
            return
        self._closed = True
        try:
            if self._conn.in_transaction:
                self._conn.rollback()
        except Exception:
            # 连接已坏：丢掉线程本地缓存，下次重建
            try:
                self._conn.close()
            except Exception:
                pass
            _local.conn = None


def get_conn() -> sqlite3.Connection:
    """Get this thread's reused SQLite connection (row_factory set).

    返回的是代理：`close()` 只回滚并归还，不真正关闭连接。
    `journal_mode=WAL` 是**数据库级持久属性**，只在 init_db() 建库时设置一次；
    `foreign_keys` 是连接级设置，每条新连接仍需打开。
    """
    conn = getattr(_local, "conn", None)
    if conn is None or getattr(_local, "path", None) != _db_path:
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass
        conn = sqlite3.connect(_db_path, timeout=15)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys=ON")
        _local.conn = conn
        _local.path = _db_path
    elif conn.in_transaction:
        # 上一次调用异常退出可能留下未提交事务，复用前先回滚
        conn.rollback()
    return _ThreadLocalConn(conn)


def _create_tables(conn: sqlite3.Connection):
    """Create users and game_records tables if not exist."""
    conn.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            salt TEXT NOT NULL,
            nickname TEXT,
            role TEXT NOT NULL DEFAULT 'user',
            banned INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS game_records (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            game TEXT NOT NULL,
            room_code TEXT NOT NULL,
            players_json TEXT NOT NULL,
            results_json TEXT NOT NULL,
            snapshot_json TEXT NOT NULL,
            started_at TEXT NOT NULL,
            ended_at TEXT NOT NULL
        )
    """)
    columns = {row[1] for row in conn.execute("PRAGMA table_info(users)")}
    if "ai_credit_units" not in columns:
        conn.execute("ALTER TABLE users ADD COLUMN ai_credit_units INTEGER NOT NULL DEFAULT 0")
    if "temporary_test" not in columns:
        conn.execute("ALTER TABLE users ADD COLUMN temporary_test INTEGER NOT NULL DEFAULT 0")
    if "test_batch" not in columns:
        conn.execute("ALTER TABLE users ADD COLUMN test_batch TEXT")
    ai_credit_schema.create_schema(conn)
    turtle_soup_schema.create_schema(conn)
    participants.create_schema(conn)
    competition_records.create_schema(conn)
    social_schema.create_schema(conn)
    talent_schema.create_schema(conn)
    isle_logbook.init_schema(conn)
    conn.execute("""CREATE TABLE IF NOT EXISTS paperwing_flights (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        revision INTEGER NOT NULL,
        run_json TEXT NOT NULL,
        records_json TEXT NOT NULL,
        receipt TEXT NOT NULL
    )""")
    conn.execute("""CREATE TABLE IF NOT EXISTS masque_trials (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        scene TEXT NOT NULL,
        points INTEGER NOT NULL,
        move_json TEXT NOT NULL,
        PRIMARY KEY(user_id, scene)
    )""")
    conn.execute("""CREATE TABLE IF NOT EXISTS masque_runs (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        revision INTEGER NOT NULL,
        state_json TEXT NOT NULL,
        receipt TEXT NOT NULL
    )""")
    conn.execute("""CREATE TABLE IF NOT EXISTS wild_habitats (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        animal TEXT NOT NULL,
        revision INTEGER NOT NULL,
        state_json TEXT NOT NULL,
        receipt TEXT NOT NULL,
        PRIMARY KEY(user_id, animal)
    )""")
    conn.execute("""CREATE TABLE IF NOT EXISTS wild_tracks (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        revision INTEGER NOT NULL,
        state_json TEXT NOT NULL,
        receipt TEXT NOT NULL
    )""")
    conn.execute("""CREATE TABLE IF NOT EXISTS ridge_trips (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        revision INTEGER NOT NULL,
        trip_json TEXT NOT NULL,
        receipt TEXT NOT NULL
    )""")
    conn.execute("""CREATE TABLE IF NOT EXISTS ridge_routes (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        area TEXT NOT NULL,
        revision INTEGER NOT NULL,
        trip_json TEXT NOT NULL,
        receipt TEXT NOT NULL,
        PRIMARY KEY(user_id, area)
    )""")
    conn.execute("""CREATE TABLE IF NOT EXISTS cape_voyages (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        revision INTEGER NOT NULL,
        voyage_json TEXT NOT NULL,
        records_json TEXT NOT NULL,
        receipt TEXT NOT NULL
    )""")
    conn.execute("""
        CREATE TABLE IF NOT EXISTS revolution_saves (
            user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            state TEXT NOT NULL,
            saved_at INTEGER NOT NULL,
            revision INTEGER NOT NULL,
            backup_state TEXT,
            backup_at INTEGER,
            tier INTEGER NOT NULL,
            magnitude INTEGER NOT NULL,
            digits TEXT NOT NULL
        )
    """)
    conn.execute("""
        CREATE INDEX IF NOT EXISTS revolution_progress ON revolution_saves(
            tier DESC, magnitude DESC, digits DESC, user_id ASC
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS revolution_actions (
            user_id INTEGER NOT NULL REFERENCES revolution_saves(user_id) ON DELETE CASCADE,
            operation_id TEXT NOT NULL,
            revision INTEGER NOT NULL,
            command TEXT NOT NULL,
            PRIMARY KEY (user_id, operation_id)
        )
    """)
    conn.execute("CREATE INDEX IF NOT EXISTS revolution_revision ON revolution_actions(user_id, revision)")
    conn.execute("""
        CREATE TABLE IF NOT EXISTS lighthouse_saves (
            user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            state TEXT NOT NULL
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS lighthouse_actions (
            user_id INTEGER NOT NULL REFERENCES lighthouse_saves(user_id) ON DELETE CASCADE,
            operation_id TEXT NOT NULL,
            action TEXT NOT NULL,
            PRIMARY KEY (user_id, operation_id)
        )
    """)


def seed_admin(username: str, password_hash: str, salt: str):
    """Create admin user if not exists."""
    conn = get_conn()
    try:
        existing = conn.execute(
            "SELECT id FROM users WHERE username = ?", (username,)
        ).fetchone()
        if not existing:
            now = datetime.now(timezone.utc).isoformat()
            conn.execute(
                """INSERT INTO users (username, password_hash, salt, role, created_at)
                   VALUES (?, ?, ?, 'admin', ?)""",
                (username, password_hash, salt, now),
            )
            conn.commit()
    finally:
        conn.close()


def set_password(username: str, password_hash: str, salt: str) -> bool:
    """按用户名直接改密码（不校验旧密码），返回该用户是否存在。

    只给启动时的 `ADMIN_PASSWORD` 用：种子逻辑是「不存在才建」，于是线上那个用
    默认口令建出来的 admin 永远改不掉 —— 显式给了环境变量就说明意图是「以它为准」。
    """
    conn = get_conn()
    try:
        cur = conn.execute(
            "UPDATE users SET password_hash = ?, salt = ? WHERE username = ?",
            (password_hash, salt, username),
        )
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


def row_to_user(row: sqlite3.Row) -> dict:
    """Convert a database row to a user dict."""
    return {
        "id": row["id"],
        "username": row["username"],
        "nickname": row["nickname"],
        "role": row["role"],
        "banned": bool(row["banned"]),
        "ai_credits": row["ai_credit_units"] / CREDIT_UNITS,
        "created_at": row["created_at"],
    }


def save_game_record(room: dict):
    """Persist a finished game to the game_records table.

    A stable key stored in the game state makes duplicate callbacks and hot
    restarts idempotent. A fresh game state gets a fresh key for the next round.
    Participants are written in the same transaction as the final snapshot.
    """
    # 房间状态只有 waiting/playing，对局结束后回到 waiting，所以不能再用
    # 房间状态判断「是否打完了一局」——改看对局态本身：五子棋/翻转棋/点格棋/
    # 海战棋/2048 落 winner，扫雷/飞行棋落 finished。两者都没有说明还在进行中。
    gs = room.get("game_state")
    if not gs or not (gs.get("winner") or gs.get("finished") or gs.get("phase") == "finished" and room["game"] == "guandan"):
        return
    if room["game"] == "doudizhu" and gs.get("winner") is None:
        return  # A cancelled deal has no result to record.
    players = _build_players_record(room)
    results = _build_results_record(room)
    snapshot = _build_snapshot(room)
    started_at = room.get("game_started_at", room.get("created_at", _now_iso()))
    ended_at = _now_iso()
    # The final room snapshot can be persisted before this callback. Derive
    # the key from the already persisted round start, rather than relying on
    # a newly injected field surviving a crash immediately after the INSERT.
    round_start = room.get("game_started_at")
    stable_key = (hashlib.sha256(json.dumps(
        [room["code"], room["game"], round_start], separators=(",", ":"),
    ).encode()).hexdigest() if round_start else uuid4().hex)
    record_key = gs.setdefault("_record_key", stable_key)
    conn = get_conn()
    try:
        cursor = conn.execute(
            """INSERT OR IGNORE INTO game_records
               (game, room_code, players_json, results_json,
                snapshot_json, started_at, ended_at, record_key,
                practice, challenge_date)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                room["game"],
                room["code"],
                json.dumps(players, ensure_ascii=False),
                json.dumps(results, ensure_ascii=False),
                json.dumps(snapshot, ensure_ascii=False),
                started_at,
                ended_at,
                record_key,
                int(bool(room.get("practice"))),
                room.get("challenge_date"),
            ),
        )
        earnings = None
        if cursor.rowcount:
            has_bots = participants.write_participants(
                conn, cursor.lastrowid, players, results, snapshot, room["code"],
            )
            conn.execute("""UPDATE game_records SET has_bots = ?, participants_indexed = 1
                            WHERE id = ?""", (int(has_bots), cursor.lastrowid))
            competition_records.enrich_record(conn, cursor.lastrowid, room, players, snapshot)
            if room["game"] == "isle_pack" and not room.get("practice"):
                earnings = isle_logbook.settle(conn, gs)
        conn.commit()
        if earnings:
            gs["earnings"] = earnings
    finally:
        conn.close()


def get_user_history(user_id: int, page: int = 1, size: int = 20) -> dict:
    """Read exact user IDs through the participant index (practice excluded)."""
    conn = get_conn()
    try:
        total = conn.execute(
            """SELECT COUNT(*) FROM game_participants p
               JOIN game_records r ON r.id = p.record_id
               JOIN users u ON u.id = p.user_id
               WHERE p.user_id = ? AND r.practice = 0""", (user_id,),
        ).fetchone()[0]
        rows = conn.execute(
            """SELECT r.* FROM game_participants p
               JOIN game_records r ON r.id = p.record_id
               JOIN users u ON u.id = p.user_id
               WHERE p.user_id = ? AND r.practice = 0
               ORDER BY r.id DESC LIMIT ? OFFSET ?""",
            (user_id, size, (page - 1) * size),
        ).fetchall()
        return {"items": [_row_to_record(row, user_id) for row in rows], "total": total,
                "page": page, "size": size}
    finally:
        conn.close()


def record_snapshot(snapshot_json: str, user_id: int) -> dict:
    """Project private final boards to the history viewer or the share owner."""
    snapshot = json.loads(snapshot_json)
    if isinstance(snapshot, dict) and snapshot.get("game") == "spider" and "boards" in snapshot:
        board = (snapshot.get("boards") or {}).get(str(user_id))
        if isinstance(board, dict):
            return board
        # 旧记录/迁移数据缺本人牌桌时，宁可给一张空终局也不能把整房所有牌桌
        # 返回给单个查看者（分享链接同样走这里）。
        logging.warning("spider snapshot has no board for user %s", user_id)
        return {"game": "spider", "columns": [], "total_runs": 8, "completed": 0,
                "stock_count": 0, "move_count": 0, "revision": 0, "can_undo": False,
                "can_deal": False, "legal_moves": [], "finished": True,
                "winner": "end", "reason": None, "departed": []}
    return snapshot


def _row_to_record(row: sqlite3.Row, user_id: int) -> dict:
    return {
        "id": row["id"],
        "game": row["game"],
        "room_code": row["room_code"],
        "players": json.loads(row["players_json"]),
        "results": json.loads(row["results_json"]),
        "snapshot": record_snapshot(row["snapshot_json"], user_id),
        "started_at": row["started_at"],
        "ended_at": row["ended_at"],
    }


def get_user_stats(user_id: int) -> dict:
    """Aggregate a player's record without shipping every row to the client.

    战绩里 `result` 的语义由 `_build_results_record` 决定：
    `win` / `lose` / `draw` / `end`。**胜率只按 `win + lose` 算**——
    2048 的 `end`（没合出 2048）和有胜负但打平都不该稀释胜率；
    连胜在平局、认输等非胜场中断。雾岭行记是纯协作相册，不计连胜也不打断连胜。
    """
    conn = get_conn()
    try:
        rows = conn.execute(
            """SELECT r.game, p.result, p.metrics_json, r.ended_at
               FROM game_participants p
               JOIN game_records r ON r.id = p.record_id
               JOIN users u ON u.id = p.user_id
               WHERE p.user_id = ? AND r.practice = 0 ORDER BY r.id ASC""",
            (user_id,),
        ).fetchall()
    finally:
        conn.close()

    total = wins = losses = draws = recent_7d = 0
    current_streak = best_streak = 0
    game_counts: dict[str, int] = {}
    game_wins: dict[str, int] = {}
    last_played: dict[str, str] = {}
    best_scores: dict[str, int] = {}
    best_times: dict[str, int] = {}   # 扫雷各难度最佳用时（毫秒，越小越好）
    cutoff = datetime.now(timezone.utc) - timedelta(days=7)

    for row in rows:
        mine = json.loads(row["metrics_json"])
        game = row["game"]
        result = row["result"]
        total += 1
        game_counts[game] = game_counts.get(game, 0) + 1
        if result == "win":
            wins += 1
            game_wins[game] = game_wins.get(game, 0) + 1
            current_streak += 1
            best_streak = max(best_streak, current_streak)
        else:
            if game != "ridge":
                current_streak = 0
            if result == "lose":
                losses += 1
            else:
                # draw / end / 未知值：算「非胜负局」，不进入胜率分母
                draws += 1
        # 跑分竞速的个人最佳分：老记录没有 score 键，跳过即可（从新记录开始累积）
        score = mine.get("score")
        if isinstance(score, int) and score > best_scores.get(game, -1):
            best_scores[game] = score
        # 扫雷最佳用时按难度分开；老记录没有 elapsed_ms/difficulty，跳过
        elapsed = mine.get("elapsed_ms")
        difficulty = mine.get("difficulty")
        if isinstance(elapsed, int) and elapsed >= 0 and isinstance(difficulty, str):
            if elapsed < best_times.get(difficulty, 1 << 62):
                best_times[difficulty] = elapsed
        ended_at = row["ended_at"] or ""
        if game not in last_played or ended_at > last_played[game]:
            last_played[game] = ended_at
        try:
            if datetime.fromisoformat(ended_at) >= cutoff:
                recent_7d += 1
        except (TypeError, ValueError):
            pass

    decided = wins + losses
    top_games = [
        {"game": g, "count": c, "wins": game_wins.get(g, 0)}
        for g, c in sorted(game_counts.items(), key=lambda kv: (-kv[1], kv[0]))[:3]
    ]
    recent_games = [
        {"game": g, "last_played_at": t}
        for g, t in sorted(last_played.items(), key=lambda kv: kv[1], reverse=True)[:4]
    ]
    return {
        "total": total,
        "wins": wins,
        "losses": losses,
        "draws": draws,
        "win_rate": round(wins / decided, 4) if decided else None,
        "current_streak": current_streak,
        "best_streak": best_streak,
        "recent_7d": recent_7d,
        "top_games": top_games,
        "recent_games": recent_games,
        "best_scores": best_scores,
        "best_times": best_times,
    }


def _build_players_record(room: dict) -> list[dict]:
    """Build the players list stored with each record."""
    gs = room.get("game_state") or {}
    colors = gs.get("player_colors", {})
    players = []
    roster = room.get(f"_{room['game']}_roster", room["players"])
    for idx, p in enumerate(roster):
        entry: dict = {
            "user_id": p["id"],
            "username": p["username"],
            "nickname": p.get("nickname"),
            "seat": idx,
            "is_bot": bool(p.get("is_bot") or p["id"] < 0),
        }
        color = colors.get(p["id"])
        if color:
            entry["color"] = color
        if p.get("ai_difficulty"):
            entry["ai_difficulty"] = p["ai_difficulty"]
        players.append(entry)
    return players


def _build_results_record(room: dict) -> list[dict]:
    """Build the per-player result list."""
    gs = room.get("game_state") or {}
    if room["game"] == "fruit_bell":
        scores = {row["id"]: row for row in _build_snapshot(room)["scores"]}
        metric = "score" if gs["mode"] == "simple" else "card_count"
        results = []
        for player in room["_fruit_bell_roster"]:
            row = scores[player["id"]]
            result = "lose"
            if row["rank"] == 1 and not row["forfeited"]:
                result = "draw" if gs["winner"] == "draw" else "win"
            results.append({"username": player["username"], "result": result,
                            "rank": row["rank"], "score": row[metric]})
        return results
    if room["game"] == "starfall":
        results = []
        for player in room["_starfall_roster"]:
            hero = gs["players"][player["id"]]
            result = "draw" if gs["winner"] is None else "win" if gs["winner"] == hero["team"] else "lose"
            results.append(dict(username=player["username"], result="lose" if hero["departed"] else result))
        return results
    if room["game"] == "gold_miner":
        standings = _build_snapshot(room)["standings"]
        tied_first = sum(row["rank"] == 1 for row in standings) > 1
        results = []
        for row in sorted(standings, key=lambda row: row["seat"]):
            if row["finish_reason"]:
                result = "lose"
            elif gs["reason"] == "aborted":
                result = "end"
            elif gs["reason"] in ("cleared", "target_missed"):
                result = "win" if gs["reason"] == "cleared" else "lose"
            elif row["rank"] == 1:
                result = "draw" if tied_first else "win"
            else:
                result = "lose"
            entry = {"username": row["username"], "result": result, "score": row["score"]}
            if row["rank"] is not None:
                entry["rank"] = row["rank"]
            results.append(entry)
        return results
    if room["game"] == "concentration":
        from app.game.concentration import score_rows
        scores = {row["id"]: row for row in score_rows(gs)}
        tied = sum(row["rank"] == 1 for row in scores.values()) > 1
        results = []
        for p in room["_concentration_roster"]:
            row = scores[p["id"]]
            result = "lose" if row["rank"] != 1 else ("draw" if tied else "win")
            results.append({"username": p["username"], "result": result,
                            "rank": row["rank"], "score": row["pairs"]})
        return results
    if room["game"] == "guandan":
        return [{"username": p["username"], "result": "win" if seat % 2 == gs["winner"] else "lose"}
                for seat, p in enumerate(room["_guandan_roster"])]
    if room["game"] == "doudizhu":
        from app.game.doudizhu import snapshot
        result = snapshot(gs)
        scores = result["scores"]
        return [{"username": p["username"],
                 "result": "win" if (p["id"] == result["landlord_id"]) == (result["winner"] == "landlord") else "lose",
                 **({"score": scores[p["id"]]} if scores is not None else {})}
                for p in room["_doudizhu_roster"]]
    if room['game'] == 'turtle_soup':
        summary = gs['summary']
        outcome = 'win' if summary['reason'] == 'solved' else (
            'end' if summary['reason'] == 'payer_left' else 'lose')
        return [{'username': p['username'],
                 'result': 'lose' if p['id'] in summary['forfeited'] else outcome}
                for p in room['_turtle_soup_roster']]
    if room["game"] == "undercover":
        summary = gs["summary"]
        roles = {entry["user_id"]: entry["role"] for entry in summary["roles"]}
        forfeited = summary["forfeited"]
        results = []
        for p in room["_undercover_roster"]:
            if p["id"] in forfeited:
                result = "lose"
            elif summary["winner"] == "draw":
                result = "draw"
            elif summary["winner"] == "aborted":
                result = "end"
            else:
                role = roles[p["id"]]
                team = "undercover" if role == "whiteboard" else role
                result = "win" if team == summary["winner"] else "lose"
            results.append({"username": p["username"], "result": result})
        return results
    if room["game"] == "ridge":
        return [{"username": p["username"], "result": "end"} for p in room["players"]]
    if room["game"] == "harvest":
        return [{"username": p["username"], "score": gs["players"][p["id"]]["stock"],
                 "result": "win" if gs["reason"] == "restored" and not gs["players"][p["id"]]["departed"]
                 else "lose"} for p in room["players"]]
    if room["game"] == "fish":
        from app.game.fish import ranking
        rows = {row["id"]: row for row in ranking(gs)}
        return [{"username": p["username"], "score": rows[p["id"]]["score"],
                 "rank": rows[p["id"]]["rank"],
                 "result": "win" if rows[p["id"]]["rank"] == 1 else "lose"}
                for p in room["players"]]
    if room["game"] == "abyss":
        return [{"username": p["username"], "score": gs["players"][p["id"]]["kills"],
                 "result": "win" if gs["result"] == "won" and not gs["players"][p["id"]]["departed"] else "lose"}
                for p in room["players"]]
    if room["game"] == "spider":
        boards = gs.get("boards") or {}
        return [{"username": p["username"],
                 "result": "win" if (boards.get(p["id"]) or {}).get("reason") == "completed" else "end"}
                for p in room["players"]]
    winner = gs.get("winner")
    reason = gs.get("reason")
    colors = gs.get("player_colors", {})
    results = []
    if room["game"] == "minesweeper":
        ranking = room.get("_mine_ranking", [])
        if not ranking:
            # Fallback: compute ranking if not cached
            from app.game.minesweeper import compute_ranking
            players_info = [
                {"seat": idx, "username": p["username"],
                 "nickname": p.get("nickname")}
                for idx, p in enumerate(room["players"])
            ]
            ranking = compute_ranking(gs, players_info)
        # Rank 1 = "win", others = "lose"; ties at rank 1 all "win"
        rank_map = {e["username"]: e["rank"] for e in ranking}
        # 各难度的最佳用时从这里聚合（/api/history/stats 的 best_times）
        time_map = {e["username"]: e.get("elapsed_ms") for e in ranking}
        for p in room["players"]:
            r = "win" if rank_map.get(p["username"], 999) == 1 else "lose"
            results.append({
                "username": p["username"],
                "result": r,
                "elapsed_ms": time_map.get(p["username"]),
                "difficulty": room.get("difficulty"),
            })
        return results
    if room["game"] == "ludo":
        ranking = room.get("_ludo_ranking", [])
        if not ranking:
            from app.game.ludo import compute_ranking
            players_info = [
                {"seat": idx, "username": p["username"],
                 "nickname": p.get("nickname")}
                for idx, p in enumerate(room["players"])
            ]
            ranking = compute_ranking(gs, players_info)
        rank_map = {e["username"]: e["rank"] for e in ranking}
        for p in room["players"]:
            r = "win" if rank_map.get(p["username"], 999) == 1 else "lose"
            results.append({"username": p["username"], "result": r})
        return results
    if room["game"] == "uno":
        series = gs.get("series")
        team_mode = gs.get("rules", {}).get("teams") == "2v2"
        for seat, player in enumerate(room["players"]):
            round_win = (seat % 2 == gs.get("winner_team")) if team_mode else seat == winner
            round_result = "win" if round_win else "lose"
            entry = {"username": player["username"], "result": round_result}
            if series:
                entry.update(round_result=round_result,
                             series_score=series["scores"].get(str(player["id"]), 0),
                             series_finished=bool(series["finished"]))
                entry["result"] = ("win" if player["id"] in series["winners"] else "lose") if series["finished"] else "end"
            results.append(entry)
        return results
    if room["game"] == "2048":
        # 2048 是「各玩各的」跑分竞速，不是胜负对抗：**只有真的合出 2048 才算胜**，
        # 其余（分数最高但没合出来 / 卡死 / 认输）一律记「游戏结束」。
        # 不能沿用下面的 winner==color 判断——2048 的 gs["winner"] 记的是排名第一的
        # 颜色（见 _maybe_finish_2048），直接套会把「分高者」误标成胜方。
        from app.game.game2048 import WIN_TILE, max_tile
        for p in room["players"]:
            board = gs.get("boards", {}).get(p["id"], [])
            reached = max_tile(board) >= WIN_TILE
            results.append({
                "username": p["username"],
                "result": "win" if reached else "end",
                # 分数随战绩落库：个人最佳分（/api/history/stats 的 best_scores）
                # 直接从战绩聚合，不必再建一张表。老记录没有这个键，聚合时跳过。
                "score": gs.get("scores", {}).get(p["id"], 0),
            })
        return results
    # gomoku / reversi
    for p in room["players"]:
        color = colors.get(p["id"], "")
        if winner == "draw":
            r = "draw"
        elif winner == color:
            r = "win"
        else:
            r = "lose"
        results.append({"username": p["username"], "result": r})
    return results


def _build_snapshot(room: dict) -> dict:
    """Build the final-position snapshot stored with each record."""
    gs = room.get("game_state") or {}
    if room["game"] in ("undercover", "turtle_soup"):
        return gs["summary"]
    game = room["game"]
    if game == "fruit_bell":
        from app.room_manager import fruit_bell_rules
        return fruit_bell_rules(gs["mode"]).snapshot(gs)
    if game == "starfall":
        from app.game.starfall import standings
        return dict(game=game, roster=standings(gs), winner=gs["winner"], kills=gs["kills"],
                    reason=gs["reason"], mode=gs["mode"], scores=gs["scores"])
    if game == "gold_miner":
        from app.game.gold_miner import snapshot
        return snapshot(gs)
    if game == "concentration":
        from app.game.concentration import snapshot
        return snapshot(gs)
    if game == "guandan":
        from app.game.guandan import snapshot
        return {**snapshot(gs), "game": game}
    if game == "doudizhu":
        from app.game.doudizhu import snapshot
        return {**snapshot(gs), "game": game}
    if game == "ridge":
        from app.game.ridge_party import summary
        return summary(gs)
    if game == "harvest":
        from app.game.harvest import summary
        return summary(gs)
    if game == "fish":
        from app.game.fish import ranking
        return {"game": game, "ranking": ranking(gs), "reason": gs["reason"]}
    if game == "abyss":
        from app.game.abyss import record_summary
        return record_summary(gs)
    if game == "spider":
        from app.game.spider import snapshot
        return {"game": game, "boards": {str(pid): snapshot(board) for pid, board in (gs.get("boards") or {}).items()}}
    if game == "color_duel":
        return color_duel.snapshot(gs)
    if game == "isle_pack":
        return isle_pack.snapshot(gs)
    if game == "uttt":
        from app.game.uttt import snapshot
        return snapshot(gs)
    if game == "gomoku":
        return {
            "game": "gomoku",
            "board_size": len(gs.get("board") or []) or 15,
            "forbidden": bool(gs.get("forbidden")),
            "board": gs.get("board", []),
            "moves": gs.get("moves", []),
            "winner": gs.get("winner"),
            "reason": gs.get("reason"),
        }
    if game == "reversi":
        return {
            "game": "reversi",
            "board_size": len(gs.get("board") or []) or 8,
            "board": gs.get("board", []),
            "moves": gs.get("moves", []),
            "winner": gs.get("winner"),
            "reason": gs.get("reason"),
        }
    if game == "minesweeper":
        from app.game.minesweeper import (
            get_revealed_list,
            get_flagged_list,
            compute_ranking,
        )
        ranking = room.get("_mine_ranking")
        if not ranking:
            players_info = [
                {"seat": idx, "username": p["username"],
                 "nickname": p.get("nickname")}
                for idx, p in enumerate(room["players"])
            ]
            ranking = compute_ranking(gs, players_info)
        return {
            "game": "minesweeper",
            "width": gs.get("width", 0),
            "height": gs.get("height", 0),
            "mines": gs.get("mines", 0),
            "revealed": get_revealed_list(gs),
            "flagged": get_flagged_list(gs),
            "ranking": ranking,
            "reason": gs.get("reason"),
        }
    if game == "battleship":
        from app.game.battleship import snapshot as bs_snapshot
        return bs_snapshot(gs)
    if game == "dots":
        from app.game.dots import snapshot as dots_snapshot
        return dots_snapshot(gs)
    if game == "xiangqi":
        from app.game.xiangqi import snapshot as xiangqi_snapshot
        return xiangqi_snapshot(gs)
    if game == "luzhanqi":
        # 快照是**全量真相**（含暗棋下被扣着的棋子）—— 对局已经结束，全量更有复盘价值。
        # 漏了这个分支不会报错，只会让战绩页点开一片空白（深空休眠踩过）。
        from app.game.luzhanqi import snapshot as luzhanqi_snapshot
        return luzhanqi_snapshot(gs)
    if game == "tetris":
        from app.game.tetris import snapshot as tetris_snapshot
        snap = tetris_snapshot(gs)
        # 与 2048 同理：跑分类游戏的快照要带 uid→身份，战绩页才能显示用户名
        snap["players"] = {
            str(p["id"]): {
                "username": p["username"],
                "nickname": p.get("nickname"),
                "is_bot": p.get("is_bot", False),
                "color": gs.get("player_colors", {}).get(p["id"], ""),
            }
            for p in room["players"]
        }
        return snap
    if game == "connect4":
        from app.game.connect4 import COLS, ROWS
        return {
            "game": "connect4",
            "popout": bool(gs.get("popout")),
            "cols": COLS,
            "rows": ROWS,
            "board": gs.get("board", []),
            "moves": gs.get("moves", []),
            "winner": gs.get("winner"),
            "reason": gs.get("reason"),
        }
    if game == "ludo":
        from app.game.ludo import compute_ranking
        ranking = room.get("_ludo_ranking")
        if not ranking:
            players_info = [
                {"seat": idx, "username": p["username"],
                 "nickname": p.get("nickname")}
                for idx, p in enumerate(room["players"])
            ]
            ranking = compute_ranking(gs, players_info)
        players_snap = {}
        for seat, p in gs["players"].items():
            players_snap[str(seat)] = {
                "pieces": list(p["pieces"]),
                "color": p["color"],
                "finished_count": p["finished_count"],
                "finished": p["finished"],
            }
        return {
            "game": "ludo",
            "num_players": gs.get("num_players", 0),
            "rules": dict(gs.get("rules") or {}),
            "winner_team": gs.get("winner_team"),
            "seat_teams": [seat % 2 if gs.get("rules", {}).get("teams") == "2v2" else None
                           for seat in range(gs.get("num_players", 0))],
            "animation_speed": gs.get("animation_speed", "normal"),
            "players": players_snap,
            "ranking": ranking,
            "reason": gs.get("reason"),
        }
    if game == "uno":
        from app.game.uno import snapshot as uno_snapshot, compute_ranking as uno_rank
        snap = uno_snapshot(gs)
        ranking = room.get("_uno_ranking")
        if not ranking:
            players_info = [
                {"seat": idx, "username": p["username"],
                 "nickname": p.get("nickname")}
                for idx, p in enumerate(room["players"])
            ]
            ranking = uno_rank(gs, players_info)
        # 排名里已经带了用户名/点数/剩余张数，战绩页照着渲染即可
        snap["ranking"] = ranking
        return snap
    if game == "2048":
        from app.game.game2048 import snapshot as g2048_snapshot
        snap = g2048_snapshot(gs)
        # 战绩页要显示用户名：2048 是多人跑分，颜色既不是身份也不是名次，
        # 光有 uid→盘面 的映射没法渲染「谁是谁」。这里把身份一起存进快照。
        snap["players"] = {
            str(p["id"]): {
                "username": p["username"],
                "nickname": p.get("nickname"),
                "is_bot": p.get("is_bot", False),
                "color": gs.get("player_colors", {}).get(p["id"], ""),
            }
            for p in room["players"]
        }
        return snap
    if game == "stasis":
        from app.game.stasis import snapshot as stasis_snapshot
        snap = stasis_snapshot(gs)
        # 排名（含用户名）由结算时算好存在房间上；没有就现算一份，保证快照自洽。
        ranking = room.get("_stasis_ranking")
        if not ranking:
            from app.game.stasis import compute_ranking as stasis_rank
            players_info = [
                {"seat": idx, "uid": p["id"], "username": p["username"],
                 "nickname": p.get("nickname")}
                for idx, p in enumerate(room["players"])
            ]
            ranking = stasis_rank(gs, players_info)
        snap["ranking"] = ranking
        return snap
    return {"game": game}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()
