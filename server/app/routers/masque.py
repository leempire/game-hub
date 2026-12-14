"""奇面剧场 · 个人巡演、只读预演以及带修订号的操作。"""
import hashlib
import json
import secrets
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, StrictInt, StrictStr, model_validator

from app.database import get_conn
from app.game import masque
from app.game.masque import trials
from app.security import get_current_user_id

router = APIRouter(prefix='/api/masque', tags=['masque'])
Revision = Annotated[StrictInt, Field(ge=0, le=2**53-1)]
Name = Annotated[StrictStr, Field(min_length=1, max_length=28)]
Card = Annotated[StrictInt, Field(ge=1, le=2**31-1)]
Cards = Annotated[list[Card], Field(min_length=1, max_length=5)]


class Preview(BaseModel):
    model_config = ConfigDict(extra='forbid')
    revision: Revision
    cards: Cards
    lead: Name | None = None


class Action(BaseModel):
    model_config = ConfigDict(extra='forbid')
    revision: Revision
    op: Literal['start', 'play', 'discard', 'arrange', 'reorder', 'enter', 'buy', 'sell',
                'refresh', 'pass', 'next', 'encore', 'flip']
    mode: Literal['fresh', 'daily', 'seed'] | None = None
    seed: Annotated[StrictStr, Field(pattern=r'^[a-zA-Z0-9]{1,12}$')] | None = None
    difficulty: Name | None = None
    troupe: Name | None = None
    cards: Cards | None = None
    lead: Name | None = None
    kind: Name | None = None
    order: list[Card | Name] | None = Field(None, min_length=1, max_length=16)
    choice: Literal['normal', 'high', 'road'] | None = None
    index: StrictInt | None = Field(None, ge=0, le=6)
    key: Name | None = None
    target: Card | Name | None = None

    @model_validator(mode='after')
    def check_op(self):
        required = {
            'start': {'mode', 'troupe', 'difficulty'}, 'play': {'cards'}, 'discard': {'cards'},
            'arrange': {'kind'}, 'reorder': {'kind', 'order'}, 'enter': {'choice'},
            'buy': {'index'}, 'sell': {'key'}, 'flip': {'key'},
        }.get(self.op, set())
        if self.mode == 'seed':
            required = required | {'seed'}
        optional = {'play': {'lead'}, 'buy': {'target'}}.get(self.op, set())
        explicit = self.model_fields_set - {'revision', 'op'}
        if not required <= explicit <= required | optional or any(getattr(self, k) is None for k in explicit):
            raise ValueError('操作参数不完整或多余')
        if self.order:
            kind = int if self.kind == 'card' else str
            if not all(isinstance(v, kind) for v in self.order):
                raise ValueError('次序不正确')
        return self


def _read(conn, uid):
    row = conn.execute("SELECT * FROM masque_runs WHERE user_id=?", (uid,)).fetchone()
    if not row:
        return dict(revision=0, run=None, book=masque.empty_book()), ''
    return dict(json.loads(row['state_json']), revision=row['revision']), row['receipt']


def _safe(value):
    # 反复重奏可能使得分超出前端安全整数位数。跨过界限时发送十进制字符串。
    if isinstance(value, dict):
        return {k: _safe(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_safe(item) for item in value]
    if isinstance(value, int) and value > 2**53-1:
        return str(value)
    return value


@router.get('')
def load(uid: int = Depends(get_current_user_id), faces: int = 1):
    conn = get_conn()
    try:
        data = _read(conn, uid)[0]
        return dict(_safe(masque.public(data)), catalog=masque.catalog(faces, data))
    finally:
        conn.close()


class Trial(BaseModel):
    model_config = ConfigDict(extra='forbid')
    key: Name
    cards: Cards
    masks: Annotated[list[Name], Field(min_length=1, max_length=5)]
    lead: Name | None = None


def _best(row):
    score = row['points']
    return dict(points=score, stars=trials.grade(row['scene'], score), **json.loads(row['move_json']))


@router.get('/trials')
def repertoire(uid: int = Depends(get_current_user_id)):
    conn = get_conn()
    try:
        rows = conn.execute('SELECT * FROM masque_trials WHERE user_id=?', (uid,))
        best = {r['scene']: _best(r) for r in rows if r['scene'] in trials.PLAYS}
        return _safe(dict(items=trials.questions(), best=best))
    finally:
        conn.close()


@router.post('/trials')
def perform(move: Trial, uid: int = Depends(get_current_user_id)):
    try:
        score = trials.perform(move.key, move.cards, move.masks, move.lead or '')
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    # 与巡演修订号独立。重试同一解法和并发提交较低分均不会降低记录。
    points = score['points']
    stars = trials.grade(move.key, points)
    goals = trials.PLAYS[move.key]['stars']
    conn = get_conn()
    try:
        conn.execute("""
            INSERT INTO masque_trials(user_id, scene, points, move_json) VALUES(?, ?, ?, ?)
            ON CONFLICT(user_id, scene) DO UPDATE SET points=excluded.points, move_json=excluded.move_json
            WHERE excluded.points > masque_trials.points
        """, (uid, move.key, points, move.model_dump_json(exclude={'key'}, exclude_none=True)))
        row = conn.execute('SELECT * FROM masque_trials WHERE user_id=? AND scene=?', (uid, move.key)).fetchone()
        conn.commit()
        gap = goals[stars] - points if stars < len(goals) else 0
        return _safe(dict(result=score, stars=stars, nextGap=gap, best=_best(row)))
    finally:
        conn.close()


@router.post('/preview')
def preview(selection: Preview, uid: int = Depends(get_current_user_id)):
    conn = get_conn()
    try:
        data, _ = _read(conn, uid)
        if selection.revision != data['revision'] or not data['run']:
            raise HTTPException(409, '请重新读取巡演进度')
        result = masque.tour.compare(data['run'], selection.cards, selection.lead or '')
        return dict(revision=data['revision'], result=_safe(result))
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    finally:
        conn.close()


@router.post('')
def command(action: Action, uid: int = Depends(get_current_user_id)):
    digest = hashlib.sha256(action.model_dump_json(exclude_none=True).encode()).hexdigest()
    conn = get_conn()
    try:
        data, receipt = _read(conn, uid)
        if action.revision != data['revision']:
            if receipt == digest:
                return _safe(masque.public(data))
            raise HTTPException(409, '另一台设备已更新巡演，请刷新')
        args = action.model_dump(exclude_none=True)
        if action.op == 'start':
            if action.mode == 'daily':
                args['seed'] = datetime.now(timezone(timedelta(hours=8))).strftime('D%Y%m%d')
            elif action.mode == 'fresh':
                args['seed'] = secrets.token_hex(4).upper()
            else:
                args['seed'] = action.seed.upper()
        masque.apply(data, action.op, args)
        payload = json.dumps(dict(run=data['run'], book=data['book']), separators=(',', ':'), ensure_ascii=False)
        data['revision'] += 1
        cur = conn.execute("""
            INSERT INTO masque_runs(user_id, revision, state_json, receipt) VALUES(?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET revision=excluded.revision, state_json=excluded.state_json,
              receipt=excluded.receipt WHERE masque_runs.revision=?
        """, (uid, data['revision'], payload, digest, action.revision))
        if cur.rowcount != 1:
            latest, last = _read(conn, uid)
            if last == digest:
                return _safe(masque.public(latest))
            raise HTTPException(409, '另一台设备已更新巡演，请刷新')
        conn.commit()
        return _safe(masque.public(data))
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    finally:
        conn.close()
