"""雾岭行记。地图只随首次载入下发，写请求只接收操作，不接收进度或图片。"""
import base64
import gzip
import hashlib
import json
from functools import lru_cache
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, StrictInt, model_validator

from app.database import get_conn
from app.game import ridge
from app.game.ridge_scenery import AREAS
from app.game.ridge_world import PLACES, RULES, World
from app.security import get_current_user_id

router = APIRouter(prefix='/api/ridge', tags=['ridge'])
Axis = Annotated[StrictInt, Field(ge=-100, le=100)]
Frames = Annotated[StrictInt, Field(ge=1, le=300)]
Flags = Annotated[StrictInt, Field(ge=0, le=3)]


@lru_cache(maxsize=len(AREAS))
def world(area='songhu'):
    if area not in AREAS:
        raise HTTPException(422, '没有这个目的地')
    # 地形、步道和固定物件来自同一份压缩文件。地名、物种与镜头仍由服务端决定。
    blob = (Path(ridge.__file__).parent / 'ridge_maps' / (area + '.land')).read_bytes()
    packed = json.loads(gzip.decompress(blob))
    config = AREAS[area]
    valley = World(base64.b64decode(packed['land']), area=None if area == 'songhu' else config,
                   objects=packed['objects'])
    valley.data.update(area=area, pitch=config['pitch'], raft=config.get('raft'),
                       relief=hashlib.sha256(blob).hexdigest()+'.land', name=config['name'])
    return valley


def landscape(area: str, relief: str | None):
    data = world(area).data
    if relief == data['relief']:
        return {key: value for key, value in data.items() if key not in ('land', 'objects')}
    return data.copy()


def _summaries(conn, uid):
    # 原松湖单独存放。只读当前账号的计数，不向其他账号提供地点或相册。
    rows = conn.execute("""
        SELECT 'songhu' AS area, trip_json FROM ridge_trips WHERE user_id=?
        UNION ALL SELECT area, trip_json FROM ridge_routes WHERE user_id=?
    """, (uid, uid))
    trips = {row['area']: json.loads(row['trip_json']) for row in rows}
    return [dict(key=key, name=meta['name'], region=meta['region'], note=meta['note'],
                 sites=len(meta.get('places', PLACES)),
                 found=len(trips.get(key, {}).get('found', [])), shots=trips.get(key, {}).get('shots', 0))
            for key, meta in AREAS.items()]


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


def _load(conn, uid, area='songhu'):
    if area == 'songhu':
        row = conn.execute('SELECT * FROM ridge_trips WHERE user_id=?', (uid,)).fetchone()
    else:
        row = conn.execute('SELECT * FROM ridge_routes WHERE user_id=? AND area=?', (uid, area)).fetchone()
    if not row:
        return dict(revision=0, trip=ridge.start(world(area))), ''
    return dict(revision=row['revision'], trip=json.loads(row['trip_json'])), row['receipt']


@router.get('')
def load(uid: int = Depends(get_current_user_id), area: str = 'songhu', relief: str | None = None):
    data = landscape(area, relief)
    conn = get_conn()
    try:
        data['areas'] = _summaries(conn, uid)
        return dict(_load(conn, uid, area)[0], world=data)
    finally:
        conn.close()


@router.post('')
def command(action: Command, uid: int = Depends(get_current_user_id), area: str = 'songhu'):
    terrain = world(area)
    digest = hashlib.sha256(action.model_dump_json().encode()).hexdigest()
    conn = get_conn()
    try:
        data, last = _load(conn, uid, area)
        if action.revision != data['revision']:
            if last == digest:
                return data
            raise HTTPException(409, '行程已在另一处更新，请重新载入')
        trip = data['trip']
        ridge.advance(terrain, trip, action.orders)
        if action.lens:
            ridge.expose(terrain, trip, action.lens.model_dump())
        if action.travel is not None:
            try:
                ridge.travel(terrain, trip, action.travel)
            except ValueError as e:
                raise HTTPException(409, str(e)) from e

        # 重放期间不持有写锁，写入时用 revision 防止两个设备同时前进。
        args = (action.revision + 1, json.dumps(trip, separators=(',', ':')), digest, action.revision)
        if area == 'songhu':
            cur = conn.execute("""
                INSERT INTO ridge_trips (user_id, revision, trip_json, receipt)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(user_id) DO UPDATE SET revision=excluded.revision,
                    trip_json=excluded.trip_json, receipt=excluded.receipt WHERE ridge_trips.revision=?
            """, (uid, *args))
        else:
            cur = conn.execute("""
                INSERT INTO ridge_routes (user_id, area, revision, trip_json, receipt)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(user_id, area) DO UPDATE SET revision=excluded.revision,
                    trip_json=excluded.trip_json, receipt=excluded.receipt WHERE ridge_routes.revision=?
            """, (uid, area, *args))
        if cur.rowcount != 1:
            saved, receipt = _load(conn, uid, area)
            if receipt == digest:
                return saved
            raise HTTPException(409, '行程已在另一处更新，请重新载入')
        conn.commit()
        data['revision'] += 1
        return data
    finally:
        conn.close()
