"""数衍存档。登录账号拥有唯一进度，操作、备份和离线结算在同一事务内完成。"""
import json
import random
from decimal import Decimal
from time import time

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

from app.database import get_conn
from app.game import revolution as game, revolution_view as ui
from app.game.revolution_config import PROGRAMS
from app.security import get_current_user_id

router = APIRouter(prefix="/api/revolution", tags=["revolution"])
CHECKPOINT = 20
BACKUP_OPS = ("backup", "restore")


class Action(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")
    operation_id: str = Field(min_length=8, max_length=80, pattern=r"^[A-Za-z0-9_-]+$")
    revision: int = Field(ge=0, le=2**53-1)
    action: str = Field(min_length=1, max_length=40, pattern=r"^[a-z0-9_:]+$")
    confirm: bool = False
    count: str | None = Field(None, min_length=1, max_length=47)


def _read(conn, uid):
    return conn.execute("SELECT * FROM revolution_saves WHERE user_id=?", (uid,)).fetchone()


def _serialize(state):
    return json.dumps(state, default=str, separators=(",", ":"))


def _save(conn, uid, gs, now, revision, backup, backup_at):
    # A fixed-width significand and an integer exponent give SQLite exact numeric ordering.
    tier, amount = game.rank_item(gs)
    digits = "".join(map(str, amount.as_tuple().digits)).ljust(game.PRECISION.prec, "0")
    conn.execute("""
        INSERT INTO revolution_saves(user_id,state,saved_at,revision,backup_state,backup_at,tier,magnitude,digits)
        VALUES (?,?,?,?,?,?,?,?,?)
        ON CONFLICT(user_id) DO UPDATE SET state=excluded.state, saved_at=excluded.saved_at,
            revision=excluded.revision, backup_state=excluded.backup_state, backup_at=excluded.backup_at,
            tier=excluded.tier, magnitude=excluded.magnitude, digits=excluded.digits
    """, (uid, _serialize(gs), now, revision, backup, backup_at, tier, amount.adjusted(), digits))


def _transact(conn, uid, panel, batch, command):
    now = int(time())
    row = None if command else _read(conn, uid)
    # Pure production is deterministic. Between checkpoints serve a projection without acquiring
    # SQLite's writer lock. A returning player or automatic upgrade always settles under the lock.
    write = bool(command or not row or now-row["saved_at"] >= CHECKPOINT
                 or (now > row["saved_at"] and json.loads(row["state"])["automatic"]))
    if write:
        conn.execute("BEGIN IMMEDIATE")
        row = _read(conn, uid)
        now = int(time())
    revision = row["revision"] if row else 0
    backup = row["backup_state"] if row else None
    backup_at = row["backup_at"] if row else None
    data = row["state"] if row else None
    saved_at = row["saved_at"] if row else now
    now = max(saved_at, now)
    duplicate = False
    if command:
        signature = f"{panel}/{batch}/{command.action}/{command.confirm}"
        if command.count is not None:
            if command.action in BACKUP_OPS or batch != "one":
                raise HTTPException(422, "该操作不能指定次数")
            signature += "/" + command.count
        previous = conn.execute("SELECT revision, command FROM revolution_actions WHERE user_id=? AND operation_id=?",
                                (uid, command.operation_id)).fetchone()
        if previous:
            if previous["command"] != signature or previous["revision"] != command.revision:
                raise HTTPException(409, "操作编号已使用，请刷新进度")
            duplicate = True
        elif command.revision != revision:
            raise HTTPException(409, "进度已在其他设备更新，已请求最新存档")
        elif command.action in BACKUP_OPS:
            if not command.confirm:
                raise HTTPException(409, "备份或恢复前请先确认")
            if command.action == "restore":
                if backup is None:
                    raise HTTPException(409, "还没有备份")
                data, saved_at = backup, backup_at

    gs = game.decode(json.loads(data)) if data else game.new_save()
    seconds = max(0, now-saved_at)
    gains = game.advance(gs, min(seconds, game.OFFLINE_CAP))
    rng = random.SystemRandom()
    if command and not duplicate:
        if command.action == "backup":
            backup, backup_at = _serialize(gs), now
        elif command.action != "restore":
            try:
                game.apply(gs, panel, command.action, batch, command.confirm, rng, command.count)
            except ValueError as exc:
                raise HTTPException(409, str(exc)) from exc
        revision += 1
    elif seconds and gs["automatic"] and game.auto_upgrade(gs, rng):
        revision += 1
    if write:
        _save(conn, uid, gs, now, revision, backup, backup_at)
        if command and not duplicate:
            conn.execute("INSERT INTO revolution_actions(user_id,operation_id,revision,command) VALUES (?,?,?,?)",
                         (uid, command.operation_id, command.revision, signature))
            # Older revisions are barred from executing again even after trimming the retry cache.
            conn.execute("DELETE FROM revolution_actions WHERE user_id=? AND revision<?", (uid, revision-128))
        conn.commit()
    return gs, revision, backup_at, ui.offline_report(seconds, gains)


def transact(uid, panel, batch, command=None):
    if panel not in game.TABS or batch not in game.BATCHES:
        raise HTTPException(422, "无效的页面或数量")
    conn = get_conn()
    try:
        gs, revision, backup_at, offline = _transact(conn, uid, panel, batch, command)
    finally:
        conn.close()
    return dict(ui.view(gs, panel, batch), revision=revision, backup_at=backup_at, offline=offline)


@router.get("")
def read_save(panel: str = "items", batch: str = "one", user_id: int = Depends(get_current_user_id)):
    return transact(user_id, panel, batch)


@router.get("/quote")
def preview(panel: str, action: str = Query(min_length=1, max_length=40),
            step: int | None = Query(None, ge=0, le=1000),
            count: str | None = Query(None, min_length=1, max_length=47),
            user_id: int = Depends(get_current_user_id)):
    if panel not in game.TABS:
        raise HTTPException(422, "无效的页面")
    conn = get_conn()
    try:
        row = _read(conn, user_id)
    finally:
        conn.close()
    # No checkpoints, random rolls or automatic upgrades while the slider is moving.
    gs = game.decode(json.loads(row["state"])) if row else game.new_save()
    if row:
        game.advance(gs, min(game.OFFLINE_CAP, max(0, int(time())-row["saved_at"])))
    try:
        return dict(ui.selection(gs, panel, action, step, count), revision=row["revision"] if row else 0)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@router.post("/actions")
def act(command: Action, panel: str = "items", batch: str = "one", user_id: int = Depends(get_current_user_id)):
    return transact(user_id, panel, batch, command)


@router.get("/rank")
def rank(user_id: int = Depends(get_current_user_id)):
    conn = get_conn()
    try:
        rows = conn.execute("""
            WITH ranked AS (
                SELECT ROW_NUMBER() OVER (ORDER BY s.tier DESC, s.magnitude DESC, s.digits DESC, s.user_id) AS place,
                    s.user_id, COALESCE(NULLIF(u.nickname, ''), u.username) AS nickname, s.tier, s.magnitude, s.digits
                FROM revolution_saves s JOIN users u ON u.id=s.user_id
                WHERE s.tier>0 AND u.banned=0
            )
            SELECT * FROM ranked WHERE place<=50 OR user_id=? ORDER BY place
        """, (user_id,)).fetchall()
    finally:
        conn.close()
    return {"items": [dict(place=row["place"], name=row["nickname"], me=row["user_id"] == user_id,
                           title=PROGRAMS[row["tier"]-1][0], tier=row["tier"],
                           count=ui.fmt(Decimal(f"{row['digits'][0]}.{row['digits'][1:]}E{row['magnitude']}")))
                      for row in rows]}
