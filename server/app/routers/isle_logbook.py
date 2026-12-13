"""浮岛兽团的账号成长与外观。"""
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from app import isle_logbook
from app.database import get_conn
from app.security import get_current_user_id

router = APIRouter(prefix="/api/isle-pack", tags=["isle_pack"])


class Selection(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")
    kind: Literal["badge", "starter"]
    key: str = Field(min_length=1, max_length=20, pattern="^[a-z]+$")


@router.get("/logbook")
def logbook(uid: int = Depends(get_current_user_id)):
    conn = get_conn()
    try:
        return isle_logbook.logbook(conn, uid)
    finally:
        conn.close()


@router.post("/logbook")
def select(selection: Selection, uid: int = Depends(get_current_user_id)):
    conn = get_conn()
    try:
        conn.execute("BEGIN IMMEDIATE")
        result = isle_logbook.choose(conn, uid, selection.kind, selection.key)
        conn.commit()
        return result
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from exc
    finally:
        conn.close()
