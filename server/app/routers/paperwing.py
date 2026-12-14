"""沪上纸翼账号进度。只接收操纵帧，不接受客户端坐标、事件或计分。"""
import hashlib
import json
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, StrictInt, model_validator

from app.database import get_conn
from app.game import paperwing as wing
from app.security import get_current_user_id


router = APIRouter(prefix="/api/paperwing", tags=["paperwing"])
Axis = Annotated[StrictInt, Field(ge=-100, le=100)]
Frames = Annotated[StrictInt, Field(ge=1, le=300)]
Wind = Annotated[StrictInt, Field(ge=0, le=1)]
# 旧包在苏州河口仍绘制原版街区。加载城市和重放控制帧必须使用同一代几何。
Waterfront = Annotated[int, Query(ge=1, le=3)]


class Command(BaseModel):
    model_config = ConfigDict(extra='forbid')
    revision: StrictInt = Field(ge=0, le=2**53 - 1)
    route: str | None = Field(None, max_length=20)
    resume: bool = Field(False, strict=True)
    orders: list[tuple[Frames, Axis, Axis, Wind]] | None = Field(None, min_length=1, max_length=300)
    recover: bool = Field(False, strict=True)

    @model_validator(mode='after')
    def valid(self):
        if sum((self.route is not None, self.orders is not None, self.recover)) != 1:
            raise ValueError('一次只处理一项飞行操作')
        if self.resume and self.route is None:
            raise ValueError('请选择要继续的航线')
        if self.route is not None and self.route not in wing.ROUTES:
            raise ValueError('没有这条航线')
        if self.orders and sum(order[0] for order in self.orders) > 300:
            raise ValueError('单次最多提交 300 帧')
        return self


def _load(conn, uid):
    row = conn.execute("SELECT * FROM paperwing_flights WHERE user_id=?", (uid,)).fetchone()
    if not row:
        return dict(revision=0, run=None, records={}), ''
    return dict(revision=row['revision'], run=json.loads(row['run_json']),
                records=json.loads(row['records_json'])), row['receipt']


def _select(data, route, resume, version):
    """未完成的其他航线留在同一账号的记录中。最多每条一份，完成后只保留成绩。"""
    if version < 3 and (route not in wing.BASIC_ROUTES or resume):
        raise HTTPException(422, '请更新应用后再选择这条航线')
    run, records = data['run'], data['records']
    current = run and not run['result']
    parked = records.get('_parked', {})
    if current and run['route'] != route and (version == 3 or run['route'] not in wing.BASIC_ROUTES):
        parked[run['route']] = run
    saved = parked.pop(route, None)
    if resume:
        if current and run['route'] == route:
            saved = run
        if not saved:
            raise HTTPException(409, '这条航线没有可恢复的进度')
        data['run'] = saved
    elif version < 3 and saved:
        # 老客户端没有分线选择。它点到新版已暂停的航线时，先给它原进度。
        data['run'] = saved
    else:
        data['run'] = wing.new_run(route)
        wing.trail.begin(data['run'], wing.FPS)
    if parked:
        records['_parked'] = parked
    else:
        records.pop('_parked', None)


def _view(data, version, path=False):
    """轨迹仅随读档或新开航线下发，每秒的控制回执里只带分段用时。"""
    def public(row):
        return {k: v for k, v in row.items() if k != '_path'}

    run, records = data['run'], data['records']
    visible = wing.ROUTES if version == 3 else wing.BASIC_ROUTES
    if run and run['route'] not in visible:
        run = None
    result = dict(revision=data['revision'], run=public(run) if run else None,
                  records={k: public(v) for k, v in records.items() if k in visible})
    if version == 3:
        result['parked'] = {k: dict(leg=v['leg'], ticks=v['ticks'])
                            for k, v in records.get('_parked', {}).items() if k in visible}
    if path and run and not run['result']:
        result['ghost'] = records.get(run['route'], {}).get('_path')
    return result


@router.get('')
def load(uid: int = Depends(get_current_user_id), waterfront: Waterfront = 1):
    conn = get_conn()
    try:
        return dict(_view(_load(conn, uid)[0], waterfront, True),
                    chart=wing.chart(legacy=waterfront == 1, expanded=waterfront == 3))
    finally:
        conn.close()


@router.post('')
def command(action: Command, uid: int = Depends(get_current_user_id), waterfront: Waterfront = 1):
    # 沿用前两版动作序列化，升级时可重试上次已成功但未收到回执的操作。
    payload = action.model_dump_json(exclude=None if action.resume else {'resume'})
    digest = hashlib.sha256((payload if waterfront == 1 else f'{waterfront}:' + payload).encode()).hexdigest()
    conn = get_conn()
    try:
        data, last = _load(conn, uid)
        if action.revision != data['revision']:
            if last == digest:
                return _view(data, waterfront, action.route is not None)
            raise HTTPException(409, '航线已在别处更新，请重新载入')
        if action.route:
            _select(data, action.route, action.resume, waterfront)
        else:
            run = data['run']
            if run is None or run['result'] or (waterfront < 3 and run['route'] not in wing.BASIC_ROUTES):
                raise HTTPException(409, '当前没有正在进行的飞行')
            if action.recover:
                wing.recover(run)
            else:
                wing.advance(run, action.orders, legacy=waterfront == 1)
            if run['result']:
                wing.record(data['records'], run)

        cur = conn.execute("""
            INSERT INTO paperwing_flights (user_id, revision, run_json, records_json, receipt)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET revision=excluded.revision,
                run_json=excluded.run_json, records_json=excluded.records_json,
                receipt=excluded.receipt WHERE paperwing_flights.revision=?
        """, (uid, action.revision + 1, json.dumps(data['run'], separators=(',', ':')),
              json.dumps(data['records'], separators=(',', ':')),
              digest, action.revision))
        if cur.rowcount != 1:
            conn.rollback()
            data, last = _load(conn, uid)
            if last == digest:
                return _view(data, waterfront, action.route is not None)
            raise HTTPException(409, '航线已在别处更新，请重新载入')
        conn.commit()
        data['revision'] += 1
        return _view(data, waterfront, action.route is not None)
    finally:
        conn.close()
