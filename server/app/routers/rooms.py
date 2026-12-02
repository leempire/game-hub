"""Room REST routes: create, list, get, join, leave."""

import asyncio

from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException

from app.database import get_conn, row_to_user
from app.security import get_current_user_id
from app.schemas import CreateRoomRequest, JoinRoomRequest
from app import room_manager as rm

router = APIRouter(prefix="/api/rooms", tags=["rooms"])
ROOM_NAME_MAX = 20
ROOM_PASSWORD_MAX = 32
FRUIT_BELL_UPDATE = "请更新 GameHub 后加入果篮抢铃"


def _supports_fruit_bell(capability: str = Header("", alias="X-GameHub-Game-Capability")) -> bool:
    return capability == "fruit_bell"


def _require_supported_game(game: str, supports_fruit_bell: bool) -> None:
    if game == "fruit_bell" and not supports_fruit_bell:
        raise HTTPException(409, FRUIT_BELL_UPDATE)


def _get_user(user_id: int) -> dict:
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        if not row:
            raise HTTPException(404, "用户不存在")
        return row_to_user(row)
    finally:
        conn.close()


@router.post("")
def create_room(req: CreateRoomRequest, user_id: int = Depends(get_current_user_id),
                supports_fruit_bell: bool = Depends(_supports_fruit_bell)):
    _require_supported_game(req.game, supports_fruit_bell)
    # 房名随房间列表广播给所有人：限长，空白当作没填（用默认房名）
    name = (req.name or "").strip() or None
    if name is not None and len(name) > ROOM_NAME_MAX:
        raise HTTPException(400, f"房间名最多{ROOM_NAME_MAX}个字")
    if req.password is not None and len(req.password) > ROOM_PASSWORD_MAX:
        raise HTTPException(400, f"房间密码最多{ROOM_PASSWORD_MAX}位")
    user = _get_user(user_id)
    try:
        room = rm.create_room(
            user, name, req.password or None,
            game=req.game,
        )
    except ValueError as e:
        raise HTTPException(409, str(e))
    return rm.room_to_dict(room)


@router.get("")
def list_rooms(
    game: str = "", user_id: int = Depends(get_current_user_id),
    supports_fruit_bell: bool = Depends(_supports_fruit_bell),
):
    rooms = rm.get_all_rooms()
    if not supports_fruit_bell:
        rooms = [r for r in rooms if r["game"] != "fruit_bell"]
    if game:
        rooms = [r for r in rooms if r["game"] == game]
    return {"items": [rm.room_to_dict(r) for r in rooms]}


@router.get("/{code}")
def get_room(code: str, user_id: int = Depends(get_current_user_id),
             supports_fruit_bell: bool = Depends(_supports_fruit_bell)):
    room = rm.get_room(code)
    if not room:
        raise HTTPException(404, "房间不存在")
    _require_supported_game(room["game"], supports_fruit_bell)
    # in_game：请求者还算不算这局的在局玩家。房间页拿它做**自愈**——万一漏收了
    # game_start 广播（僵尸连接），主动查一次就能自己进对局页，不会永远卡在房间页。
    return {**rm.room_to_dict(room), "in_game": rm.user_in_game(room, user_id)}


@router.post("/{code}/join")
async def join_room(
    code: str, req: JoinRoomRequest, user_id: int = Depends(get_current_user_id),
    supports_fruit_bell: bool = Depends(_supports_fruit_bell),
):
    user = await asyncio.to_thread(_get_user, user_id)
    existing = rm.get_room(code)
    if existing:
        _require_supported_game(existing["game"], supports_fruit_bell)
    try:
        room = rm.join_room(code, user, req.password)
    except ValueError as e:
        msg = str(e)
        if msg == "__NOT_FOUND__":
            raise HTTPException(404, "房间不存在")
        if msg == "房间密码错误":
            raise HTTPException(403, "房间密码错误")
        if msg in ("房间已满", "你已在房间中"):
            raise HTTPException(409, msg)
        raise HTTPException(409, msg)
    # Mark player connected if reconnecting
    if room["game"] not in ("turtle_soup", "undercover", "guandan", "concentration", "fruit_bell"):
        rm.handle_player_reconnect(code, user["id"])
    return rm.room_to_dict(room)


@router.post("/{code}/leave")
async def leave_room(code: str, background_tasks: BackgroundTasks, user_id: int = Depends(get_current_user_id)):
    room = rm.get_room(code)
    if not room:
        return {"ok": True}
    if not any(p["id"] == user_id for p in room["players"]):
        raise HTTPException(403, "你不在房间中")
    if room["game"] in ("turtle_soup", "uttt", "abyss", "undercover", "doudizhu", "guandan", "fish", "concentration", "fruit_bell"):
        from app.ws import _handle_leave
        await _handle_leave(code, user_id)
        return {"ok": True}
    action, updated = rm.leave_room(code, user_id)
    if room["game"] == "spider":
        from app.ws import _broadcast_leave
        background_tasks.add_task(_broadcast_leave, code, user_id, action, updated, room.get("game_state"))
    return {"ok": True}
