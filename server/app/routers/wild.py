"""野境追踪的账号存档。只接收输入、已发现的巢穴编号与天赋编号。"""
import hashlib
import json
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, StrictInt, model_validator

from app.database import get_conn
from app.game import wild, wild_sky, wild_lake, wild_pack, wild_cycle
from app.game import wild_frost, wild_ocean, wild_trails, wild_young, wild_weather
from app.game.wild_falcon_world import Isles
from app.game.wild_ocean_world import Ocean
from app.game.wild_frost_world import Massif
from app.game.wild_lake_world import Lake
from app.game.wild_sky_world import Plateau
from app.game.wild_world import DENS, HUNT, Range
from app.security import get_current_user_id

router = APIRouter(prefix='/api/wild', tags=['wild'])
Axis = Annotated[StrictInt, Field(ge=-100, le=100)]
Frames = Annotated[StrictInt, Field(ge=1, le=200)]
Flags = Annotated[StrictInt, Field(ge=0, le=15)]


@lru_cache(maxsize=1)
def region():
    return Range(Path(wild.__file__).with_name('wild_land.bin').read_bytes())


@lru_cache(maxsize=1)
def plateau():
    return Plateau(Path(wild.__file__).with_name('wild_sky_land.bin').read_bytes())


@lru_cache(maxsize=1)
def lake():
    return Lake(Path(wild.__file__).with_name('wild_lake_land.bin').read_bytes())


@lru_cache(maxsize=1)
def massif():
    return Massif(Path(wild.__file__).with_name('wild_frost_land.bin').read_bytes())


@lru_cache(maxsize=1)
def ocean():
    return Ocean(Path(wild.__file__).with_name('wild_ocean_land.bin').read_bytes())


@lru_cache(maxsize=1)
def isles():
    return Isles(Path(wild.__file__).with_name('wild_falcon_land.bin').read_bytes())


Animal = Literal['falcon', 'eagle', 'otter', 'leopard', 'orca']
ENGINES = {None: (wild, region), 'falcon':(wild_sky,isles), 'eagle': (wild_sky, plateau), 'otter': (wild_lake, lake), 'leopard': (wild_frost, massif),
           'orca': (wild_ocean, ocean)}


class Command(BaseModel):
    model_config = ConfigDict(extra='forbid')
    revision: StrictInt = Field(ge=0, le=2**53-1)
    orders: list[tuple[Frames, Axis, Axis, Flags]] = Field(default_factory=list, max_length=200)
    travel: StrictInt | None = Field(None, ge=0, lt=len(DENS))
    learn: StrictInt | None = Field(None, ge=0, lt=len(HUNT['talents']))
    trial: StrictInt | None = Field(None, ge=-1, lt=wild_trails.COUNT)
    nurture: StrictInt | None = Field(None, ge=-1, le=2)
    forecast: StrictInt | None = Field(None, ge=-1, lt=wild_weather.COUNT)
    rest: StrictInt | None = Field(None, ge=0, lt=len(wild_cycle.PHASES))

    @model_validator(mode='after')
    def validate_batch(self):
        if self.rest is not None and self.travel is None:
            raise ValueError('选时需要回到已发现的巢穴')
        choices = (self.travel, self.learn, self.trial, self.nurture, self.forecast)
        count = sum(x is not None for x in choices)
        if count > 1:
            raise ValueError('请分开执行')
        if not self.orders and not count:
            raise ValueError('缺少操作')
        if sum(order[0] for order in self.orders) > 200:
            raise ValueError('单次最多提交 200 帧')
        return self


def _load(conn, uid, animal):
    if animal is None:
        row = conn.execute('SELECT * FROM wild_tracks WHERE user_id=?', (uid,)).fetchone()
    else:
        row = conn.execute('SELECT * FROM wild_habitats WHERE user_id=? AND animal=?', (uid, animal)).fetchone()
    if not row:
        engine, world = ENGINES[animal]
        return dict(revision=0, state=engine.start(world())), ''
    state = json.loads(row['state_json'])
    if 'weather' not in state:
        state['weather'] = wild_weather.start()
    if 'pup' not in state:
        state['pup'] = wild_young.start(state['meters'])
    if 'trail' not in state:
        state['trail'] = wild_trails.start()
    if 'cycle' not in state:
        state['cycle'] = wild_cycle.start(state['tick'])
    if animal is None and 'pack' not in state:
        state['pack'] = wild_pack.start()
    return dict(revision=row['revision'], state=state), row['receipt']


@router.get('')
def load(uid: int = Depends(get_current_user_id)):
    return _read(uid, None)


@router.get('/{animal}')
def habitat(animal: Animal, uid: int = Depends(get_current_user_id)):
    return _read(uid, animal)


def _read(uid, animal):
    conn = get_conn()
    try:
        return dict(_load(conn, uid, animal)[0], world=ENGINES[animal][1]().data)
    finally:
        conn.close()


@router.post('')
def command(action: Command, uid: int = Depends(get_current_user_id)):
    return _apply(action, uid, None)


@router.post('/{animal}')
def act(action: Command, animal: Animal, uid: int = Depends(get_current_user_id)):
    return _apply(action, uid, animal)


def _apply(action, uid, animal):
    engine, world = ENGINES[animal]
    if animal in ("eagle", "otter") and any(flags & 8 for _, _, _, flags in action.orders):
        raise HTTPException(422, '这种动物不能使用这个动作')
    # 没有选时的旧请求沿用原来的摘要，升级前丢失的回执仍能重试。
    optional = ('rest', 'trial', 'nurture', 'forecast')
    payload = action.model_dump_json(exclude={k for k in optional if getattr(action, k) is None})
    digest = hashlib.sha256(payload.encode()).hexdigest()
    conn = get_conn()
    try:
        data, last = _load(conn, uid, animal)
        if action.revision != data['revision']:
            if last == digest:
                return data
            raise HTTPException(409, '另一处已更新足迹，请重新载入')
        state = data['state']
        engine.advance(world(), state, action.orders)
        try:
            if action.forecast is not None:
                wild_weather.begin(state, action.forecast)
            if action.travel is not None or (action.trial is not None and action.trial >= 0):
                wild_weather.begin(state, -1)
            if action.nurture is not None:
                wild_young.train(world(), state, action.nurture)
            if action.trial is not None:
                if action.trial >= 0:
                    engine.travel(world(), state, 0)
                wild_trails.begin(state, action.trial)
            if action.learn is not None:
                engine.learn(state, action.learn)
            if action.travel is not None:
                engine.travel(world(), state, action.travel)
                if action.rest is not None:
                    wild_cycle.rest(world(), state, action.rest)
        except ValueError as e:
            raise HTTPException(422, str(e)) from e

        # 确认操作时再获取写锁。两个设备同时恢复相同的存档也只能写入一次。
        values = (uid, action.revision + 1, json.dumps(state, separators=(',', ':')), digest, action.revision)
        if animal is None:
            cur = conn.execute("""
                INSERT INTO wild_tracks (user_id, revision, state_json, receipt)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(user_id) DO UPDATE SET revision=excluded.revision,
                    state_json=excluded.state_json, receipt=excluded.receipt WHERE wild_tracks.revision=?
            """, values)
        else:
            cur = conn.execute("""
                INSERT INTO wild_habitats (animal, user_id, revision, state_json, receipt)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(user_id, animal) DO UPDATE SET revision=excluded.revision,
                    state_json=excluded.state_json, receipt=excluded.receipt WHERE wild_habitats.revision=?
            """, (animal, *values))
        if cur.rowcount != 1:
            saved, receipt = _load(conn, uid, animal)
            if receipt == digest:
                return saved
            raise HTTPException(409, '另一处已更新足迹，请重新载入')
        conn.commit()
        data['revision'] += 1
        return data
    finally:
        conn.close()
