"""一次载入静态农场数据。各房间的田地状态和经济都只经房间 WS 同步。"""

from functools import lru_cache
import json

from fastapi import APIRouter, Depends, Response

from app.game import harvest
from app.harvest_map import region_world
from typing import Literal
from app.security import get_current_user_id

router = APIRouter(prefix="/api/harvest", tags=["harvest"])


@lru_cache(maxsize=3)
def payload(region="prairie"):
    return json.dumps(
        {**region_world(region).data, **harvest.catalog()}, separators=(",", ":"), ensure_ascii=False
    ).encode()


@router.get("")
def load(_: int = Depends(get_current_user_id), region: Literal["prairie", "terrace", "rail"] = "prairie"):
    return Response(payload(region), media_type="application/json")
