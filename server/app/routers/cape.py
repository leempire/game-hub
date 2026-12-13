"""岬湾航线。按账号保存一条中途航次和各航线的个人纪录。"""
import hashlib
import json
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, StrictInt, model_validator

from app.database import get_conn
from app.game import cape
from app.security import get_current_user_id

router = APIRouter(prefix="/api/cape", tags=["cape"])
Axis = Annotated[StrictInt, Field(ge=-100, le=100)]
Frames = Annotated[StrictInt, Field(ge=1, le=300)]
Brake = Annotated[StrictInt, Field(ge=0, le=1)]


class Command(BaseModel):
    model_config = ConfigDict(extra='forbid')
    revision: StrictInt = Field(ge=0, le=2**53-1)
    # 客户端只发送意图，不可修改坐标、碰撞、航标或分数。
    route: str | None = Field(None, max_length=20)
    orders: list[tuple[Frames, Axis, Axis, Axis, Brake]] | None = Field(None, min_length=1, max_length=300)
    recover: bool = Field(False, strict=True)

    @model_validator(mode='after')
    def valid(self):
        if sum((self.route is not None, self.orders is not None, self.recover)) != 1:
            raise ValueError('每次只能发送一种指令')
        if self.route is not None and self.route not in cape.ROUTES:
            raise ValueError('航线不存在')
        if self.orders and sum(order[0] for order in self.orders) > 300:
            raise ValueError('单次最多提交 300 帧')
        return self


def _load(conn, uid):
    row = conn.execute("SELECT * FROM cape_voyages WHERE user_id=?", (uid,)).fetchone()
    if not row:
        return dict(revision=0, voyage=None, records={}), ''
    return dict(revision=row['revision'], voyage=json.loads(row['voyage_json']),
                records=json.loads(row['records_json'])), row['receipt']


@router.get('')
def load(uid: int = Depends(get_current_user_id)):
    conn = get_conn()
    try:
        return dict(_load(conn, uid)[0], chart=cape.chart())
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
            raise HTTPException(409, '航次已在另一处更新，请重新载入')
        if action.route:
            data['voyage'] = cape.new_voyage(action.route)
        else:
            voyage = data['voyage']
            if voyage is None or voyage['result']:
                raise HTTPException(409, '请先开始新的航次')
            if action.recover:
                cape.recover(voyage)
            else:
                cape.advance(voyage, action.orders)
            outcome = voyage['result']
            if outcome and outcome['success']:
                best = data['records'].setdefault(voyage['route'], dict(count=0, score=0))
                best['count'] += 1
                if (outcome['score'], -outcome['ticks']) > (best['score'], -best.get('ticks', 0)):
                    best.update(score=outcome['score'], ticks=outcome['ticks'], stars=outcome['stars'])

        # 在申请写锁前重放输入，写入时检查版本，重复请求仅返回第一次的结果。
        cur = conn.execute("""
            INSERT INTO cape_voyages (user_id, revision, voyage_json, records_json, receipt)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET revision=excluded.revision,
                voyage_json=excluded.voyage_json, records_json=excluded.records_json,
                receipt=excluded.receipt WHERE cape_voyages.revision=?
        """, (uid, action.revision + 1, json.dumps(data['voyage']), json.dumps(data['records']),
              digest, action.revision))
        if cur.rowcount != 1:
            saved, receipt = _load(conn, uid)
            if receipt == digest:
                return saved
            raise HTTPException(409, '航次已在另一处更新，请重新载入')
        conn.commit()
        data['revision'] += 1
        return data
    finally:
        conn.close()
