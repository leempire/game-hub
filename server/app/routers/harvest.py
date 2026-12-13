"""一次载入静态农场数据。各房间的田地状态和经济都只经房间 WS 同步。"""
from functools import lru_cache
import json

from fastapi import APIRouter, Depends, Response

from app.game import harvest
from app.harvest_map import prairie
from app.security import get_current_user_id

router = APIRouter(prefix="/api/harvest", tags=["harvest"])


@lru_cache(maxsize=1)
def payload():
    return json.dumps({**prairie().data, **harvest.catalog()}, separators=(",", ":"), ensure_ascii=False).encode()


@router.get("")
def load(_: int = Depends(get_current_user_id)):
    return Response(payload(), media_type="application/json")
