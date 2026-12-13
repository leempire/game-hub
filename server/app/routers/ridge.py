"""雾岭行记。地图只随首次载入下发，写请求只接收操作，不接收进度或图片。"""
import hashlib
import json
from functools import lru_cache
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, StrictInt, model_validator

from app.database import get_conn
from app.game import ridge
from app.game.ridge_world import PLACES, RULES, World
from app.security import get_current_user_id

router = APIRouter(prefix='/api/ridge', tags=['ridge'])
Axis = Annotated[StrictInt, Field(ge=-100, le=100)]
Frames = Annotated[StrictInt, Field(ge=1, le=300)]
Flags = Annotated[StrictInt, Field(ge=0, le=3)]


@lru_cache(maxsize=1)
def world():
    return World(Path(ridge.__file__).with_name('ridge_land.bin').read_bytes())


class Lens(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True, allow_inf_nan=False)
    yaw: float = Field(ge=-3.142, le=3.142)
    pitch: float = Field(ge=-1.49, le=1.49)
    zoom: int
    aspect: float = Field(ge=.2, le=5)


class Command(BaseModel):
    model_config = ConfigDict(extra='forbid')
    revision: StrictInt = Field(ge=0, le=2**53-1)
    orders: list[tuple[Frames, Axis, Axis, Flags]] = Field(default_factory=list, max_length=300)
    lens: Lens | None = None
    travel: StrictInt | None = Field(None, ge=0, lt=len(PLACES))

    @model_validator(mode='after')
    def validate_batch(self):
        if self.lens and (self.travel is not None or self.lens.zoom not in RULES['lens']):
            raise ValueError('快门参数无效')
        if not self.orders and not self.lens and self.travel is None:
            raise ValueError('缺少操作')
        if sum(order[0] for order in self.orders) > 300:
            raise ValueError('单次最多提交 300 帧')
        return self


def _load(conn, uid):
    row = conn.execute('SELECT * FROM ridge_trips WHERE user_id=?', (uid,)).fetchone()
    if not row:
        return dict(revision=0, trip=ridge.start(world())), ''
    return dict(revision=row['revision'], trip=json.loads(row['trip_json'])), row['receipt']


@router.get('')
def load(uid: int = Depends(get_current_user_id)):
    conn = get_conn()
    try:
        return dict(_load(conn, uid)[0], world=world().data)
    finally:
        conn.close()


@router.post('')
def command(action: Command, uid: int = Depends(get_current_user_id)):
    digest = hashlib.sha256(action.model_dump_json().encode()).hexdigest()
    conn = get_conn()
    try:
        data, last = _load(conn, uid)
        if action.revision != data['revision']:
            if last == digest:
                return data
            raise HTTPException(409, '行程已在另一处更新，请重新载入')
        trip = data['trip']
        ridge.advance(world(), trip, action.orders)
        if action.lens:
            ridge.expose(world(), trip, action.lens.model_dump())
        if action.travel is not None:
            try:
                ridge.travel(world(), trip, action.travel)
            except ValueError as e:
                raise HTTPException(409, str(e)) from e

        # 重放期间不持有写锁，写入时用 revision 防止两个设备同时前进。
        cur = conn.execute("""
            INSERT INTO ridge_trips (user_id, revision, trip_json, receipt)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET revision=excluded.revision,
                trip_json=excluded.trip_json, receipt=excluded.receipt WHERE ridge_trips.revision=?
        """, (uid, action.revision + 1, json.dumps(trip, separators=(',', ':')), digest, action.revision))
        if cur.rowcount != 1:
            saved, receipt = _load(conn, uid)
            if receipt == digest:
                return saved
            raise HTTPException(409, '行程已在另一处更新，请重新载入')
        conn.commit()
        data['revision'] += 1
        return data
    finally:
        conn.close()
