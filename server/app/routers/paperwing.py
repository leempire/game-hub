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
Waterfront = Annotated[int, Query(ge=1, le=2)]


class Command(BaseModel):
    model_config = ConfigDict(extra='forbid')
    revision: StrictInt = Field(ge=0, le=2**53 - 1)
    route: str | None = Field(None, max_length=20)
    orders: list[tuple[Frames, Axis, Axis, Wind]] | None = Field(None, min_length=1, max_length=300)
    recover: bool = Field(False, strict=True)

    @model_validator(mode='after')
    def valid(self):
        if sum((self.route is not None, self.orders is not None, self.recover)) != 1:
            raise ValueError('一次只处理一项飞行操作')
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


def _view(data, path=False):
    """轨迹仅随读档或新开航线下发，每秒的控制回执里只带分段用时。"""
    def public(row):
        return {k: v for k, v in row.items() if k != '_path'}

    run, records = data['run'], data['records']
    result = dict(revision=data['revision'], run=public(run) if run else None,
                  records={k: public(v) for k, v in records.items()})
    if path and run and not run['result']:
        result['ghost'] = records.get(run['route'], {}).get('_path')
    return result


@router.get('')
def load(uid: int = Depends(get_current_user_id), waterfront: Waterfront = 1):
    conn = get_conn()
    try:
        return dict(_view(_load(conn, uid)[0], True), chart=wing.chart(legacy=waterfront == 1))
    finally:
        conn.close()


@router.post('')
def command(action: Command, uid: int = Depends(get_current_user_id), waterfront: Waterfront = 1):
    payload = action.model_dump_json()
    digest = hashlib.sha256((payload if waterfront == 1 else '2:' + payload).encode()).hexdigest()
    conn = get_conn()
    try:
        data, last = _load(conn, uid)
        if action.revision != data['revision']:
            if last == digest:
                return _view(data, action.route is not None)
            raise HTTPException(409, '航线已在别处更新，请重新载入')
        if action.route:
            data['run'] = wing.new_run(action.route)
            wing.trail.begin(data['run'], wing.FPS)
        else:
            run = data['run']
            if run is None or run['result']:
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
                return _view(data, action.route is not None)
            raise HTTPException(409, '航线已在别处更新，请重新载入')
        conn.commit()
        data['revision'] += 1
        return _view(data, action.route is not None)
    finally:
        conn.close()
