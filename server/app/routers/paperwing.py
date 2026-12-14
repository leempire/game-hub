"""沪上纸翼账号进度。只接收操纵帧，不接受客户端坐标、事件或计分。"""
import hashlib
import json
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, StrictInt, model_validator

from app.database import get_conn
from app.game import paperwing as wing
from app.security import get_current_user_id


router = APIRouter(prefix="/api/paperwing", tags=["paperwing"])
Axis = Annotated[StrictInt, Field(ge=-100, le=100)]
Frames = Annotated[StrictInt, Field(ge=1, le=300)]
Wind = Annotated[StrictInt, Field(ge=0, le=1)]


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


@router.get('')
def load(uid: int = Depends(get_current_user_id)):
    conn = get_conn()
    try:
        return dict(_load(conn, uid)[0], chart=wing.chart())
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
            raise HTTPException(409, '航线已在别处更新，请重新载入')
        if action.route:
            data['run'] = wing.new_run(action.route)
        else:
            run = data['run']
            if run is None or run['result']:
                raise HTTPException(409, '当前没有正在进行的飞行')
            if action.recover:
                wing.recover(run)
            else:
                wing.advance(run, action.orders)
            if run['result']:
                wing.record(data['records'], run)

        cur = conn.execute("""
            INSERT INTO paperwing_flights (user_id, revision, run_json, records_json, receipt)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET revision=excluded.revision,
                run_json=excluded.run_json, records_json=excluded.records_json,
                receipt=excluded.receipt WHERE paperwing_flights.revision=?
        """, (uid, action.revision + 1, json.dumps(data['run']), json.dumps(data['records']),
              digest, action.revision))
        if cur.rowcount != 1:
            conn.rollback()
            data, last = _load(conn, uid)
            if last == digest:
                return data
            raise HTTPException(409, '航线已在别处更新，请重新载入')
        conn.commit()
        data['revision'] += 1
        return data
    finally:
        conn.close()
