"""WebSocket handler for room connections."""

import json
import asyncio
import logging
import random
from copy import deepcopy

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.security import decode_token_ws
from app.database import get_conn, row_to_user
from app import turtle_soup_host, turtle_soup_views, undercover_bots, abyss_stream, room_manager as rm, spectating
from app import gold_miner_timing
from app.game.minesweeper import game_to_sync as mine_game_to_sync
from app.game.reversi import game_to_sync as reversi_game_to_sync
from app.game.battleship import game_to_sync as bs_game_to_sync
from app.game.battleship import random_placement as bs_random_placement
from app.game.battleship import ship_afloat as bs_ship_afloat
from app.game.dots import game_to_sync as dots_game_to_sync
from app.game.dots import PLAYER1 as DOTS_P1, PLAYER2 as DOTS_P2
from app.game.ludo import game_to_sync as ludo_game_to_sync
from app.game.game2048 import game_to_sync as g2048_game_to_sync
from app.game.game2048 import leaderboard as g2048_leaderboard
from app.game.xiangqi import game_to_sync as xiangqi_game_to_sync
from app.game import luzhanqi as lzq
from app.game import isle_pack, isle_pack_ai
from app.game import color_duel, color_duel_ai, uttt, uttt_ai, gomoku as gomoku_engine, connect4 as connect4_engine
from app.game.ai_difficulty import normalize_difficulty
from app.game.luzhanqi import view_for as luzhanqi_view_for
from app.game.luzhanqi import mask_battle as luzhanqi_mask_battle
from app.game.tetris import (
    game_to_sync as tetris_game_to_sync,
    leaderboard as tetris_leaderboard,
)
from app.game.uno import (
    game_to_sync as uno_game_to_sync,
    snapshot as uno_snapshot,
    can_call_uno as uno_can_call_uno,
    jumpable_cards as uno_jumpable_cards,
)
from app.game.connect4 import (
    COLS as C4_COLS, ROWS as C4_ROWS,
    BLACK as C4_BLACK, WHITE as C4_WHITE,
)
from app.harvest_map import region_world
from app.game import ridge_party
from app.game import harvest, abyss, concentration, doudizhu, doudizhu_ai, fish, guandan, guandan_ai, starfall, undercover
from app.game import stasis as stasis_engine
from app.game import (battleship_ai, gomoku_ai, reversi_ai, dots_ai, ludo_ai, xiangqi_ai,
                 connect4_ai, uno_ai, luzhanqi_ai)
from app.game.gomoku import BLACK as GOMOKU_BLACK, WHITE as GOMOKU_WHITE
from app.game.reversi import BLACK as REVERSI_BLACK, WHITE as REVERSI_WHITE

router = APIRouter()

_PRIVATE_DUELS = {"color_duel": color_duel, "isle_pack": isle_pack}

# room_code -> {user_id: WebSocket}
_connections: dict[str, dict[int, WebSocket]] = {}


def _register_dc_timeout_callback():
    """Register the callback for disconnect timeout events."""

    async def _on_timeout(code: str, winner: str | int, timeout_event: dict | None = None):
        room = rm.get_room(code)
        if timeout_event and timeout_event.get("game") == "gold_miner":
            if room and room.get("game_state") is timeout_event["game_state"]:
                if timeout_event["action"] == "game_over" or room["status"] == "playing":
                    send_gold_miner_update(room, lobby=True)
                else:
                    await _broadcast(code, {"type": "lobby", "room": rm.room_to_dict(room)})
            elif room is None:
                await _broadcast(code, {"type": "room_closed"})
            return
        if timeout_event and timeout_event.get("game") == "fruit_bell":
            if room and room.get("game_state") is timeout_event["game_state"]:
                if timeout_event["lobby_only"]:
                    await _broadcast(code, {"type": "lobby", "room": rm.room_to_dict(room)})
                elif room["game_state"]["revision"] == timeout_event["revision"]:
                    _send_fruit_bell_update(room, lobby=True)
                elif room["status"] == "playing":
                    await _broadcast(code, {"type": "lobby", "room": rm.room_to_dict(room)})
            return
        if timeout_event and timeout_event.get('game') == 'turtle_soup':
            if room and room.get('game_state') is timeout_event['game_state']:
                _send_turtle_soup_update(room)
            return
        if timeout_event and timeout_event.get("game") == "concentration":
            if room and room["game_state"] is timeout_event["game_state"]:
                if room["game_state"]["revision"] == timeout_event["revision"]:
                    _send_concentration_update(room, lobby=True)
                else:
                    await _broadcast(code, {"type": "lobby", "room": rm.room_to_dict(room)})
            return
        if room and room["game"] in _PRIVATE_DUELS:
            if timeout_event and room["game_state"] is timeout_event["game_state"]:
                _send_private_duel(room)
            return
        if room and room["game"] == "undercover":
            gs = room["game_state"]
            if timeout_event and gs is timeout_event["game_state"] and gs.get("revision") == timeout_event["revision"]:
                _send_undercover_update(room, lobby=True)
            return
        if room and room["game"] == "doudizhu":
            if timeout_event and room["game_state"] is timeout_event["game_state"]:
                _send_doudizhu_update(room)
            return
        if room and room["game"] == "guandan":
            if timeout_event and room["game_state"] is timeout_event["game_state"]:
                _send_guandan_update(room)
            return
        if room and room["game"] == "2048":
            if timeout_event is None:
                return
            # 使用超时发生时捕获的公开事件，防同轮多个超时重复终局；
            # 每次发送前核对本局身份，慢连接或延迟任务不能污染续开的新局。
            messages = [timeout_event["move"]]
            if timeout_event["game_over"]:
                messages.append({"type": "game_over", **timeout_event["game_over"]})
            for message in messages:
                for connection in list(_connections.get(code, {}).values()):
                    if rm.get_room(code) is not room or room["game_state"] is not timeout_event["game_state"]:
                        return
                    try:
                        await _send_ordered(connection, message)
                    except Exception:
                        pass
            return
        if room and room["game"] == "uno":
            # UNO 是回合制多人：一个人掉线判负之后**牌局常常还在跑**，不能发一条
            # 空洞的 game_over 了事——先同步权威状态（出局名单、当前回合），
            # 真终局了再补一条带排名的结算。
            await _send_uno_state(code, room)
            if room["game_state"].get("finished"):
                await _broadcast_uno_game_over(code, room)
            else:
                await _maybe_autopass_uno(code, room)
            return
        if room and room["game"] == "ludo":
            await _broadcast(code, {"type": "game_over",
                "reason": room["game_state"].get("reason", "disconnect"),
                "winner_team": room["game_state"].get("winner_team"),
                "ranking": room.get("_ludo_ranking", [])})
            return
        await _broadcast(code, {
            "type": "game_over",
            "winner": winner,
            "reason": "disconnect",
        })

    rm.set_dc_timeout_callback(_on_timeout)


@router.websocket("/ws/room/{code}")
async def ws_room(websocket: WebSocket, code: str):
    token = websocket.query_params.get("token", "")
    # 鉴权要查库：放线程池，别在事件循环上做同步 SQLite 读（v1.19.0 假死复盘）
    user_id = await asyncio.to_thread(decode_token_ws, token)
    if not user_id:
        await websocket.close(code=4001, reason="未授权")
        return
    room = rm.get_room(code)
    if not room:
        await websocket.close(code=4004, reason="房间不存在")
        return
    # Check user is a player in the room
    player_ids = {p["id"] for p in room["players"]}
    if user_id not in player_ids or (room["game"] in ("abyss", "fish", "starfall", "harvest", "ridge") and room["status"] == "playing"
                                     and not rm.user_in_game(room, user_id)):
        await websocket.close(code=4003, reason="你不在房间中")
        return
    await websocket.accept()
    is_undercover = room["game"] == "undercover"
    is_fruit_bell = room["game"] == "fruit_bell"
    is_gold_miner = room["game"] == "gold_miner"
    if room["game"] in (*_PRIVATE_DUELS, "fruit_bell", "gold_miner", "undercover", "starfall", "harvest", "ridge"):
        from app.routers.rooms import room_update_required
        if message := room_update_required(room, websocket.query_params.get("game_capability", "")):
            await _send_ws(websocket, {"type": "error", "message": message})
            await websocket.close(code=4003, reason=message)
            return
    private_round = is_undercover or room["game"] in (*_PRIVATE_DUELS, "starfall", "harvest", "ridge", "turtle_soup", "doudizhu", "guandan", "concentration", "fruit_bell", "gold_miner")
    if private_round and (rm.get_room(code) is not room
                          or not any(p["id"] == user_id for p in room["players"])):
        await websocket.close(code=4003, reason="你不在房间中")
        return
    if room["game"] == "concentration":
        await _time_guard(code)
    # Register connection
    if code not in _connections:
        _connections[code] = {}
    _connections[code][user_id] = websocket
    try:
        was_paused = (is_undercover and room["status"] == "playing"
                      and not rm.room_timing.undercover_online(room))
        fruit_was_playing = is_fruit_bell and room["status"] == "playing"
        miner_was_playing = is_gold_miner and room["status"] == "playing"
        reconnected = rm.handle_player_reconnect(code, user_id)
        if is_undercover:
            if not reconnected:
                await websocket.close(code=4003, reason="你不在房间中")
                return
            _stasis_enqueue(websocket, _build_sync(room, user_id))
            if was_paused and (rm.room_timing.undercover_online(room) or room["status"] == "waiting"):
                _send_undercover_update(room, exclude={user_id})
        elif room["game"] in (*_PRIVATE_DUELS, "starfall", "harvest", "ridge", "turtle_soup", "guandan", "concentration", "fruit_bell", "gold_miner"):
            if not reconnected:
                await websocket.close(code=4003, reason="你不在房间中")
                return
            _stasis_enqueue(websocket, _build_sync(room, user_id))
            if fruit_was_playing:
                _send_fruit_bell_update(room, exclude={user_id})
            if miner_was_playing:
                send_gold_miner_update(room, exclude={user_id})
            if room["game"] in ("guandan", *_PRIVATE_DUELS) and room["status"] == "playing":
                _maybe_schedule_bot_turn(code, room, room["game_state"])
        else:
            await websocket.send_json(_build_sync(room, user_id))
            if room["game"] == "doudizhu" and room["status"] == "playing":
                _maybe_schedule_bot_turn(code, room, room["game_state"])
        # Broadcast lobby so every client sees the fresh connected flag
        await _broadcast(code, {
            "type": "lobby", "room": rm.room_to_dict(room)
        }, exclude={user_id})
        # Broadcast player_reconnected if game is playing
        if room["status"] == "playing":
            await _broadcast(code, {
                "type": "player_reconnected", "user_id": user_id
            }, exclude={user_id})
        while True:
            data = await websocket.receive_json()
            # 僵尸连接自愈：本页连接被同用户新连接替换后又被弹出（如对局结束返回房间页），
            # 旧连接再发消息时若表位空缺则重新注册；表位有新连接时不抢占（防旧连接 ping 夺位）
            conns = _connections.setdefault(code, {})
            if private_round and (rm.get_room(code) is not room or conns.get(user_id) is not websocket):
                break
            if room["game"] in ("abyss", "fish", "starfall", "harvest", "ridge") and conns.get(user_id) is not websocket:
                break
            if user_id not in conns:
                conns[user_id] = websocket
            # 处理器自己的异常只作废这一条消息：不隔离的话它冒到下面的 except，
            # 一声不吭地走掉线流程（玩家被判断线、对局里还会起 120s 判负计时）。
            try:
                await _handle_message(code, user_id, data)
            except Exception:
                logging.exception("处理消息异常 code=%s user=%s type=%s",
                                  code, user_id, data.get("type")
                                  if isinstance(data, dict) else None)
    except (WebSocketDisconnect, Exception):
        pass
    finally:
        # Remove connection — only if it's still THIS websocket instance
        # (a newer connection from the same user may have replaced it)
        conns = _connections.get(code, {})
        current = conns.get(user_id)
        owns_slot = current is websocket
        superseded = current is not None and current is not websocket
        if owns_slot:
            conns.pop(user_id, None)
        if not conns:
            _connections.pop(code, None)
        # 被新连接顶替的旧连接关闭时**不能**走掉线流程：它的关闭事件往往在新连接
        # 注册之后才到达，无条件标记会把刚置上的在线态覆盖回掉线。症状就是「对局
        # 结束点返回房间后概率性显示『断线』」（房间里还会误启 120s 判负计时）。
        current_room = rm.get_room(code)
        should_disconnect = (owns_slot and current_room is room) if private_round else not superseded
        room = current_room if should_disconnect else None
        if room:
            status_before = room["status"]
            state = room.get("game_state") or {}
            revision_before = state.get("revision")
            had_active = is_undercover and rm.room_timing.undercover_online(room)
            loop = asyncio.get_event_loop()
            rm.handle_player_disconnect(code, user_id, loop)
            if is_fruit_bell and status_before == "playing":
                _send_fruit_bell_update(room)
            if is_gold_miner and status_before == "playing":
                send_gold_miner_update(room)
            if is_undercover and status_before == "playing" and (
                state.get("revision") != revision_before or (had_active and not rm.room_timing.undercover_online(room))
            ):
                _send_undercover_update(room)
            if status_before == "playing" and (not (is_undercover or is_fruit_bell or is_gold_miner) or room["status"] == "playing"):
                await _broadcast(code, {
                    "type": "player_disconnected", "user_id": user_id,
                    # 重连倒计时的起点（测试会把超时调小，客户端别写死 120）
                    "timeout": None if room["game"] == "spider" else rm.get_disconnect_timeout(),
                })
            else:
                # 等待中：玩家可能已被移出房间，广播最新大厅
                room = rm.get_room(code)
                if room:
                    await _broadcast(code, {
                        "type": "lobby", "room": rm.room_to_dict(room)
                    })


_dispatch_tasks: set = set()


async def _handle_message(code: str, user_id: int, data: dict):
    task = asyncio.current_task()
    room = rm.get_room(code)
    _dispatch_tasks.add(task)
    try:
        await _dispatch_message(code, user_id, data)
    finally:
        _dispatch_tasks.discard(task)
        if room is not None:
            await _flush_pending_lobby(room)


async def _dispatch_message(code: str, user_id: int, data: dict):
    """Route a client message to the appropriate handler."""
    msg_type = data.get("type")
    room = rm.get_room(code)
    if not room:
        return
    if room["game"] in _PRIVATE_DUELS:
        if msg_type == room["game"] + "_action":
            _duel_action(room, user_id, data)
            return
        if msg_type not in ("ping", "ready", "unready", "start", "add_bot", "remove_bot", "room_setting",
                            "swap_request", "swap_respond", "surrender", "leave"):
            return
    if room["game"] == "ridge":
        if msg_type in ("ridge_input", "ridge_action"):
            if not rm.user_in_game(room, user_id):
                return
            try:
                gs = room["game_state"]
                op = ridge_party.command(gs, rm.ridge_world(gs["area"]), user_id, data)
                if op == "finish":
                    rm._settle_arena(room)
                    send_arena_end(room)
                elif op:
                    if op in ("photo", "travel", "meet"):
                        rm._touch_activity(room)
                    send_ridge_state(room, full=op == "photo" and not data.get("timer"))
            except ValueError as exc:
                await _send_error(code, user_id, str(exc))
            return
        if msg_type not in ("ping", "ready", "unready", "start", "room_setting",
                            "swap_request", "swap_respond", "surrender", "leave", "add_bot", "remove_bot"):
            return
    if room["game"] == "harvest":
        if msg_type == "harvest_ack":
            if rm.user_in_game(room, user_id):
                _harvest_ack(room["game_state"], _connections.get(code, {}).get(user_id), data)
            return
        if msg_type in ("harvest_drive", "harvest_action"):
            if not rm.user_in_game(room, user_id):
                return
            try:
                _harvest_action(room, user_id, data)
            except ValueError as exc:
                await _send_error(code, user_id, str(exc))
            return
        if msg_type not in ("ping", "ready", "unready", "start", "add_bot", "remove_bot", "room_setting",
                            "swap_request", "swap_respond", "surrender", "leave"):
            return
    if room["game"] == "starfall":
        if msg_type in ("starfall_pick", "starfall_action"):
            try:
                if msg_type == "starfall_pick":
                    rm.starfall_lobby(room, user_id, data)
                    send_arena_lobby(room)
                elif rm.user_in_game(room, user_id):
                    starfall.action(room["game_state"], user_id, data)
                    if data.get("op") in ("buy", "forge", "skill", "recall", "auto", "talent"):
                        rm._touch_activity(room)
            except ValueError as exc:
                await _send_error(code, user_id, str(exc))
            return
        if msg_type not in ("ping", "ready", "unready", "start", "add_bot", "remove_bot", "room_setting",
                            "swap_request", "swap_respond", "surrender", "leave"):
            return
    if msg_type in ('soup_submit', 'soup_reveal'):
        error = turtle_soup_host.submit(room, user_id, data)
        connection = _connections.get(code, {}).get(user_id)
        if connection:
            if error:
                _stasis_enqueue(connection, {'type': 'error', 'message': error,
                                             'request_id': data.get('request_id')})
            _stasis_enqueue(connection, _build_sync(room, user_id))
        return
    if room['game'] == 'turtle_soup' and msg_type not in (
        'ping', 'ready', 'unready', 'start', 'add_bot', 'remove_bot', 'room_setting',
        'swap_request', 'swap_respond', 'surrender', 'leave',
    ):
        return
    if msg_type == "doudizhu_action":
        await _handle_doudizhu_action(code, room, user_id, data)
        return
    if msg_type == "guandan_action":
        await _handle_guandan_action(code, room, user_id, data)
        return
    if msg_type == "concentration_flip":
        await _handle_concentration_flip(code, room, user_id, data)
        return
    if msg_type in ("fruit_bell_flip", "fruit_bell_ring"):
        if room["game"] == "fruit_bell":
            _apply_fruit_bell_action(room, user_id, data)
        else:
            await _send_error(code, user_id, "当前房间未开启果篮抢铃")
        return
    if msg_type in ("gold_miner_cast", "gold_miner_release"):
        if room["game"] == "gold_miner":
            _apply_gold_miner_action(room, user_id, data)
        else:
            await _send_error(code, user_id, "当前房间未开启矿脉竞速")
        return
    if room["game"] in ("concentration", "fruit_bell", "gold_miner") and msg_type not in (
        "ping", "ready", "unready", "start", "add_bot", "remove_bot", "room_setting",
        "swap_request", "swap_respond", "surrender", "leave",
    ):
        return
    if room["game"] == "guandan" and msg_type not in (
        "ping", "ready", "unready", "start", "add_bot", "remove_bot", "swap_request", "swap_respond", "surrender", "leave",
    ):
        return
    if room["game"] == "doudizhu" and msg_type not in (
        "ping", "ready", "unready", "start", "add_bot", "remove_bot", "room_setting",
        "swap_request", "swap_respond", "surrender", "leave",
    ):
        return
    if msg_type in ("undercover_clue", "undercover_vote"):
        if room["game"] != "undercover":
            await _send_error(code, user_id, "当前房间未开启「谁是卧底」")
            return
        error, changed = rm.undercover_action(room, user_id, data)
        ws = _connections.get(code, {}).get(user_id)
        if error:
            if ws:
                _stasis_enqueue(ws, {"type": "error", "message": error})
        if changed or room["status"] == "playing":
            _send_undercover_update(room, only=None if changed else user_id)
        elif ws and (result := _undercover_result(room, user_id)) and data.get("match_id") == result["match_id"]:
            _stasis_enqueue(ws, _build_sync(room, user_id))
        return
    if room["game"] == "undercover":
        if msg_type not in ("ping", "ready", "unready", "start", "add_bot", "remove_bot", "room_setting",
                            "swap_request", "swap_respond", "surrender", "leave"):
            return
    elif not await _time_guard(code):
        return
    if msg_type == "ping":
        conns = _connections.get(code, {})
        ws = conns.get(user_id)
        if ws:
            payload = {"type": "pong"}
            if room["game"] == "gold_miner" and (state := room.get("game_state")):
                if gold_miner_timing.settle(room):
                    send_gold_miner_update(room)
                probe = data.get("gold_miner_probe")
                if type(probe) in (int, float) and 0 <= probe <= 2**53 - 1:
                    payload.update(gold_miner_probe=probe, match_id=state["match_id"],
                                   elapsed_ms=state["elapsed_ms"], paused=state.get("paused", False))
            await _send_ws(ws, payload)
    elif msg_type == "ready":
        await _handle_ready(code, user_id)
    elif msg_type == "unready":
        await _handle_unready(code, user_id)
    elif msg_type == "start":
        await _handle_start(code, user_id)
    elif msg_type == "spider_action":
        await _handle_spider_action(code, user_id, room, data)
    elif msg_type == "move":
        await _handle_move(code, user_id, data)
    elif msg_type == "uttt_move":
        await _handle_uttt_move(code, user_id, data)
    elif msg_type == "xiangqi_move":
        await _handle_xiangqi_move(code, user_id, data)
    elif msg_type == "xiangqi_undo":
        await _handle_xiangqi_undo(code, user_id)
    elif msg_type == "placement":
        await _handle_placement(code, user_id, data)
    elif msg_type == "fire":
        await _handle_fire(code, user_id, data)
    elif msg_type == "use_weapon":
        await _handle_use_weapon(code, user_id, data)
    elif msg_type == "reveal":
        await _handle_reveal(code, user_id, data)
    elif msg_type == "flag":
        await _handle_flag(code, user_id, data)
    elif msg_type == "chord":
        await _handle_chord(code, user_id, data)
    elif msg_type == "roll":
        await _handle_roll(code, user_id)
    elif msg_type == "move_piece":
        await _handle_move_piece(code, user_id, data)
    elif msg_type == "add_bot":
        await _handle_add_bot(code, user_id, data)
    elif msg_type == "remove_bot":
        await _handle_remove_bot(code, user_id, data)
    elif msg_type == "swap_request":
        await _handle_swap_request(code, user_id, data)
    elif msg_type == "swap_respond":
        await _handle_swap_respond(code, user_id, data)
    elif msg_type == "move2048":
        await _handle_move2048(code, user_id, data)
    elif msg_type == "undo2048":
        await _handle_undo2048(code, user_id, data)
    elif msg_type == "tetris_actions":
        await _handle_tetris_actions(code, user_id, data)
    elif msg_type == "uno_play":
        await _handle_uno_play(code, user_id, data)
    elif msg_type == "uno_draw":
        await _handle_uno_draw(code, user_id)
    elif msg_type == "uno_pass":
        await _handle_uno_pass(code, user_id)
    elif msg_type == "uno_challenge_wild4":
        await _handle_uno_arbitration(code, user_id, "challenge_wild4")
    elif msg_type == "uno_catch":
        await _handle_uno_arbitration(code, user_id, "catch_uno", data.get("target"))
    elif msg_type == "uno_call":
        await _handle_uno_call(code, user_id, data)
    elif msg_type == "uno_roulette":
        await _handle_uno_roulette(code, user_id, data)
    elif msg_type == "room_setting":
        await _handle_room_setting(code, user_id, data)
    elif msg_type in RETIRED_SETTING_MSGS:
        # v1.15 起房间级设置统一走 `room_setting`。**老客户端不会被自动拦下**
        # （应用内更新是用户手动点的），静默丢弃在界面上就是「点了没反应」——
        # 那正是本项目最忌讳的失败模式，所以这里回一句能看懂的话。
        # 这一支不解析载荷、不写状态，下一版连常量一起删。
        await _send_error(code, user_id, "客户端版本过旧，请更新后再改玩法设置")
    elif msg_type == "fish_move":
        if room["game"] == "fish" and rm.user_in_game(room, user_id):
            fish.move(room["game_state"], user_id, data.get("dx"), data.get("dy"))
    elif msg_type == "fish_dash":
        if room["game"] == "fish" and rm.user_in_game(room, user_id):
            fish.dash(room["game_state"], user_id, data.get("dx"), data.get("dy"))
    elif msg_type == "abyss_stream":
        if room["game"] == "abyss" and data.get("version") == 1:
            connection = _connections.get(code, {}).get(user_id)
            if connection is not None:
                connection._abyss_stream = {"previous": None, "source": None, "keyframe": 0}
                if room["status"] == "playing":
                    send_abyss_tick(room)
    elif msg_type in ("abyss_move", "abyss_pick"):
        if room["game"] == "abyss" and rm.user_in_game(room, user_id):
            gs = room["game_state"]
            if msg_type == "abyss_move":
                try:
                    abyss.move(gs, user_id, data.get("dx"), data.get("dy"), preserve_tap=data.get("tap") is True)
                except ValueError as e:
                    await _send_error(code, user_id, str(e))
            elif abyss.pick(gs, user_id, data.get("level"), data.get("choice")):
                send_abyss_tick(room)
    elif msg_type == "stasis_build":
        await _handle_stasis_build(code, user_id, data)
    elif msg_type == "stasis_lie":
        await _stasis_do(code, user_id, lambda: rm.stasis_lie(code, user_id))
    elif msg_type == "stasis_upgrade":
        await _handle_stasis_upgrade(code, user_id, data)
    elif msg_type == "stasis_demolish":
        await _handle_stasis_demolish(code, user_id, data)
    elif msg_type == "stasis_patch":
        await _handle_stasis_patch(code, user_id, data)
    elif msg_type == "stasis_move":
        await _handle_stasis_move(code, user_id, data)
    elif msg_type == "luzhanqi_setup":
        await _handle_luzhanqi_setup(code, user_id, data)
    elif msg_type == "luzhanqi_move":
        await _handle_luzhanqi_move(code, user_id, data)
    elif msg_type == "surrender":
        await _handle_surrender(code, user_id)
    elif msg_type == "leave":
        await _handle_leave(code, user_id)


async def _handle_ready(code: str, user_id: int):
    room = rm.get_room(code)
    if not room or room["status"] == "playing":
        return
    for p in room["players"]:
        if p["id"] == user_id:
            p["ready"] = True
            break
    rm._touch_activity(room)
    await _broadcast(code, {"type": "lobby", "room": rm.room_to_dict(room)})


async def _handle_unready(code: str, user_id: int):
    room = rm.get_room(code)
    if not room or room["status"] == "playing":
        return
    for p in room["players"]:
        if p["id"] == user_id:
            p["ready"] = False
            break
    rm._touch_activity(room)
    await _broadcast(code, {"type": "lobby", "room": rm.room_to_dict(room)})


async def _handle_start(code: str, user_id: int):
    room = rm.get_room(code)
    if not room:
        return
    try:
        prepared = None
        if room["game"] == "ridge" and room["status"] == "waiting" and room["host_id"] == user_id:
            # 解压和建立空间索引只在第一次开图发生，不能拦住其他房间的消息。
            area = room.get("ridge_area", "songhu")
            round_number = room.get("round", 0)
            await asyncio.to_thread(rm.ridge_world, area)
            if (rm.get_room(code) is not room or room.get("round", 0) != round_number
                    or area != room.get("ridge_area", "songhu")):
                await _send_error(code, user_id, "行程已变化，请重新开始")
                return
        if (room["game"] == "harvest"
                and (room.get("harvest_region") in ("terrace","rail") or room.get("harvest_mode") == "rush")
                and room["status"] == "waiting" and room["host_id"] == user_id):
            from app.routers.rooms import room_update_required
            if any(room_update_required(room, sock.query_params.get("game_capability", ""))
                   for sock in _connections.get(code, {}).values()):
                feature = ("丰收冲刺" if room.get("harvest_mode") == "rush" else
                           "赤岩高原地图" if room.get("harvest_region") == "rail" else "梯田地图")
                await _send_error(code, user_id, f"有人还不支持{feature}，请更新客户端或调整目标和地区")
                return
        if (room["game"] == "spider" and room["status"] == "waiting"
                and room["host_id"] == user_id
                and all(p["ready"] for p in room["players"] if p["id"] != user_id)):
            players = [p["id"] for p in room["players"]]
            round_number = room.get("round", 0)
            prepared = await asyncio.to_thread(rm.prepare_spider_game, room)
            if rm.get_room(code) is not room or players != [p["id"] for p in room["players"]]:
                await _send_error(code, user_id, "房间人数已变化，请重新开始")
                return
            if room.get("round", 0) != round_number:
                await _send_error(code, user_id, "房间已进入下一局，请重新开始")
                return
        gs = (rm.start_game(code, user_id, prepared_spider=prepared) if prepared is not None
              else rm.start_game(code, user_id))
    except ValueError as e:
        # 引擎级的前置校验（如 UNO 组队档「需要恰好 4 名玩家」）。**必须把原话发出去**：
        # 只说「无法开始游戏」等于让房主自己猜哪儿不对，而这条恰恰是「人数不够」
        # 这种看一眼界面就能自己解决的问题。
        await _send_error(code, user_id, str(e))
        return
    if not gs:
        conns = _connections.get(code, {})
        ws = conns.get(user_id)
        if ws:
            await _send_ws(ws, {"type": "error", "message": "无法开始游戏"})
        return
    if room["game"] == "spider":
        challenge = rm.challenge_info(room)
        for pid, board in gs["boards"].items():
            if rm.get_room(code) is not room or room["game_state"] is not gs or room["status"] != "playing":
                return
            view = rm.spider.game_to_sync(board)
            if challenge is not None:
                view["challenge"] = challenge
            await _send_to(code, pid, {"type": "game_start", "room": rm.room_to_dict(room),
                                      "game": view})
        return
    if room["game"] == "minesweeper":
        players_info = rm._get_players_info(room)
        sync_game = mine_game_to_sync(gs, players_info)
        if room.get("challenge_date"):
            sync_game["challenge"] = rm.challenge_info(room)
        await _broadcast(code, {
            "type": "game_start",
            "game": sync_game,
        })
        return
    if room["game"] == "ludo":
        await _send_ludo_start(code, room, gs)
        return
    if room["game"] == "battleship":
        await _broadcast_battleship_start(code, room, gs)
        _schedule_battleship_bots(code, room, gs)
        return
    if room["game"] == "2048":
        await _broadcast_2048_start(code, room, gs)
        return
    if room["game"] == "tetris":
        await _broadcast_tetris_start(code, room, gs)
        return
    if room["game"] == "uno":
        await _broadcast_uno_start(code, room, gs)
        return
    if room["game"] == "doudizhu":
        _send_doudizhu_update(room, kind="game_start")
        return
    if room["game"] == "guandan":
        _send_guandan_update(room, kind="game_start")
        return
    if room["game"] == "turtle_soup":
        _send_turtle_soup_update(room, kind="game_start")
        return
    if room["game"] == "undercover":
        _send_undercover_update(room, kind="game_start")
        return
    if room["game"] in _PRIVATE_DUELS:
        _send_private_duel(room, kind="game_start")
        return
    if room["game"] == "concentration":
        _send_concentration_update(room, kind="game_start")
        return
    if room["game"] == "fruit_bell":
        _send_fruit_bell_update(room, kind="game_start")
        return
    if room["game"] == "gold_miner":
        send_gold_miner_update(room, kind="game_start")
        return
    if room["game"] == "starfall":
        for uid, connection in list(_connections.get(code, {}).items()):
            if rm.user_in_game(room, uid):
                _stasis_enqueue(connection, {"type": "game_start", "game": starfall.snapshot(gs, uid)})
        return
    if room["game"] == "ridge":
        send_ridge_state(room, full=True, kind="game_start")
        return
    if room["game"] == "harvest":
        _stasis_send_all(code, {"type": "game_start", "game": harvest.snapshot(gs)})
        return
    if room["game"] == "fish":
        view = fish.snapshot(gs)
        if challenge := rm.challenge_info(room):
            view["challenge"] = challenge
        _stasis_send_all(code, {"type": "game_start", "game": view})
        return
    if room["game"] == "abyss":
        _stasis_send_all(code, {"type": "game_start", "game": abyss.snapshot(gs)})
        return
    if room["game"] == "stasis":
        await _broadcast_stasis_start(code, room, gs)
        return
    if room["game"] == "luzhanqi":
        # 军棋先进**布阵阶段**：逐人下发（暗棋下对手半场必须是扣着的）。
        # 人机由服务端直接确认自己的默认阵型，真人摆完点「确认布阵」。
        for pid, color in gs["player_colors"].items():
            if _is_bot(room, pid):
                rm.luzhanqi_setup(code, pid, "confirm")
        await _luzhanqi_send_view(code, room, gs, "game_start")
        await _broadcast(code, {
            "type": "luzhanqi_ready",
            "ready": {c: bool(v) for c, v in gs.get("ready", {}).items()},
            "phase": gs.get("phase"),
        })
        if gs.get("phase") == "playing":
            await _luzhanqi_broadcast_begin(code, room, gs)
        return
    # Gomoku, reversi, dots, xiangqi: send individual game_start with correct your_color
    first_color = "red" if room["game"] == "xiangqi" else "black"
    for pid in gs["player_colors"]:
        conns = _connections.get(code, {})
        ws = conns.get(pid)
        if ws:
            if room["game"] == "reversi":
                sync_game = reversi_game_to_sync(gs, pid)
            elif room["game"] == "dots":
                sync_game = dots_game_to_sync(gs, pid)
            elif room["game"] == "xiangqi":
                sync_game = xiangqi_game_to_sync(gs, pid)
            elif room["game"] == "connect4":
                sync_game = _connect4_state_for_sync(gs, pid)
            elif room["game"] == "uttt":
                sync_game = uttt.game_to_sync(gs, pid)
            else:
                sync_game = _game_state_for_sync(gs, pid)
            await _send_ws(ws, {
                "type": "game_start",
                "game": _timed_view(room, pid, sync_game),
                "first": first_color,
            })
    # Schedule bot first move if needed
    _maybe_schedule_bot_turn(code, room, gs)


async def _handle_move(code: str, user_id: int, data: dict):
    x = data.get("x")
    if type(x) is not int:
        await _send_error(code, user_id, "请提供整数棋盘坐标")
        return
    room = rm.get_room(code)
    # 重力四子棋只发列号（落点行由服务端按重力算），所以放在 y 校验之前
    if room and room["game"] == "connect4":
        await _handle_connect4_move(code, user_id, x, data.get("action", "drop"))
        return
    y = data.get("y")
    if type(y) is not int:
        await _send_error(code, user_id, "请提供整数棋盘坐标")
        return
    if room and room["game"] == "minesweeper":
        await _handle_reveal(code, user_id, data)
        return
    if room and room["game"] == "reversi":
        await _handle_reversi_move(code, user_id, int(x), int(y))
        return
    if room and room["game"] == "dots":
        orient = data.get("orient", "h")
        await _handle_dots_move(code, user_id, orient, int(y), int(x))
        return
    result = rm.make_move(code, user_id, int(x), int(y))
    if not result["ok"]:
        conns = _connections.get(code, {})
        ws = conns.get(user_id)
        if ws:
            await _send_ws(ws, {"type": "error", "message": result["error"]})
        return
    await _broadcast(code, {"type": "move", **result["move"]})
    if result["game_over"]:
        await _broadcast(code, {"type": "game_over", **result["game_over"]})
    else:
        _maybe_schedule_bot_turn(code, room, room["game_state"])


async def _send_uttt_state(code: str, room: dict, actor_id: int):
    gs = room["game_state"]
    for pid in gs["player_colors"]:
        await _send_to(code, pid, {"type": "uttt_state", "actor_id": actor_id,
                                  "game": uttt.game_to_sync(gs, pid)})


async def _handle_uttt_move(code: str, user_id: int, data: dict):
    result = rm.uttt_make_move(code, user_id, data.get("board"), data.get("cell"), data.get("revision"))
    room = rm.get_room(code)
    if not result["ok"]:
        await _send_error(code, user_id, result["error"])
        if room and room["game"] == "uttt" and room.get("game_state"):
            await _send_to(code, user_id, {"type": "uttt_state", "actor_id": user_id,
                "game": uttt.game_to_sync(room["game_state"], user_id)})
        return
    await _send_uttt_state(code, room, user_id)
    if result["game_over"]:
        await _broadcast(code, {"type": "game_over", **result["game_over"]})
    else:
        _maybe_schedule_bot_turn(code, room, room["game_state"])


async def _handle_connect4_move(code: str, user_id: int, col: int, action: str = "drop"):
    """Handle a Connect Four drop: broadcast the authoritative landing row."""
    result = rm.connect4_make_move(code, user_id, col, action)
    if not result["ok"]:
        conns = _connections.get(code, {})
        ws = conns.get(user_id)
        if ws:
            await _send_ws(ws, {"type": "error", "message": result["error"]})
        return
    await _broadcast(code, {"type": "move", **result["move"]})
    if result["game_over"]:
        await _broadcast(code, {"type": "game_over", **result["game_over"]})
    else:
        room = rm.get_room(code)
        _maybe_schedule_bot_turn(code, room, room["game_state"])


async def _handle_reversi_move(code: str, user_id: int, x: int, y: int):
    """Handle a reversi move: broadcast move with flips, pass, and game_over."""
    result = rm.reversi_make_move(code, user_id, x, y)
    if not result["ok"]:
        conns = _connections.get(code, {})
        ws = conns.get(user_id)
        if ws:
            await _send_ws(ws, {"type": "error", "message": result["error"]})
        return
    room = rm.get_room(code)
    # Broadcast the move to all players (includes flipped positions)
    await _broadcast(code, {"type": "move", **result["move"]})
    # Broadcast pass if opponent was auto-passed
    if result.get("pass"):
        await _broadcast(code, {"type": "pass", **result["pass"]})
    # Broadcast game_over if neither player can move
    if result["game_over"]:
        await _broadcast(code, {"type": "game_over", **result["game_over"]})
    elif room:
        _maybe_schedule_bot_turn(code, room, room["game_state"])


async def _handle_xiangqi_move(code: str, user_id: int, data: dict):
    """Handle a xiangqi move（起点 → 终点四个坐标）。

    走子消息里带 `legal`（新的合法着法列表），客户端据此更新「可动子/可落点」
    高亮——**客户端不实现象棋规则**，规则只在服务端有一份。
    """
    from_x = data.get("from_x")
    from_y = data.get("from_y")
    to_x = data.get("to_x")
    to_y = data.get("to_y")
    if from_x is None or from_y is None or to_x is None or to_y is None:
        return
    result = rm.xiangqi_make_move(
        code, user_id,
        (int(from_y), int(from_x)),      # 引擎按 (行, 列)，客户端按 (x=列, y=行)
        (int(to_y), int(to_x)),
    )
    if not result["ok"]:
        conns = _connections.get(code, {})
        ws = conns.get(user_id)
        if ws:
            await _send_ws(ws, {"type": "error", "message": result["error"]})
        return
    room = rm.get_room(code)
    await _broadcast(code, {"type": "move", **result["move"]})
    if result["game_over"]:
        await _broadcast(code, {"type": "game_over", **result["game_over"]})
    elif room:
        _maybe_schedule_bot_turn(code, room, room["game_state"])


async def _handle_dots_move(
    code: str, user_id: int, orient: str, y: int, x: int,
):
    """Handle a dots and boxes move: broadcast edge, completions, game_over."""
    result = rm.dots_make_move(code, user_id, orient, y, x)
    if not result["ok"]:
        conns = _connections.get(code, {})
        ws = conns.get(user_id)
        if ws:
            await _send_ws(ws, {"type": "error", "message": result["error"]})
        return
    room = rm.get_room(code)
    await _broadcast(code, {"type": "move", **result["move"]})
    if result["game_over"]:
        await _broadcast(code, {"type": "game_over", **result["game_over"]})
    elif room:
        _maybe_schedule_bot_turn(code, room, room["game_state"])


async def _broadcast_mine_reveal(
    code: str, seat: int, player: dict | None, result: dict, chord: bool = False,
):
    """Broadcast a minesweeper reveal/chord outcome + elimination + game_over.

    Shared by `_handle_reveal` and `_handle_chord` so both paths stay in sync
    (same message shape, `chord: true` marks a multi-cell chord opening).
    """
    payload = {
        "type": "revealed",
        "seat": seat,
        "username": player["username"] if player else "",
        "cells": result["cells"],
        "hit_mine": result["hit_mine"],
        "lost_life": result.get("lost_life", False),
        "lives_left": result.get("lives_left", 1),
        "eliminated": result["eliminated"],
        "revealed_count": result["revealed_count"],
    }
    if chord:
        payload["chord"] = True
    await _broadcast(code, payload)
    # 踩雷：命没扣完是「掉一条命」，扣完才是淘汰——两种事件分开播，
    # 否则客户端只能把「踩雷」一律当成淘汰（多命下界面就错了）。
    if result["eliminated"]:
        nickname = player.get("nickname") or player["username"] if player else ""
        await _broadcast(code, {
            "type": "player_eliminated",
            "seat": seat,
            "username": player["username"] if player else "",
            "message": f"{nickname} 踩雷，生命耗尽淘汰",
        })
    elif result.get("lost_life"):
        nickname = player.get("nickname") or player["username"] if player else ""
        await _broadcast(code, {
            "type": "life_lost",
            "seat": seat,
            "username": player["username"] if player else "",
            "lives_left": result.get("lives_left", 0),
            "message": f"{nickname} 踩雷，还剩 {result.get('lives_left', 0)} 条命",
        })
    if result["game_over"]:
        await _broadcast(code, {
            "type": "game_over",
            "reason": result["game_over"]["reason"],
            "ranking": result["game_over"]["ranking"],
        })


async def _handle_reveal(code: str, user_id: int, data: dict):
    """Handle minesweeper reveal action."""
    x = data.get("x")
    y = data.get("y")
    if x is None or y is None:
        return
    room = rm.get_room(code)
    if not room:
        return
    seat = rm._get_player_seat(room, user_id)
    player = room["players"][seat] if seat is not None else None
    result = rm.mine_reveal_action(code, user_id, int(x), int(y))
    if not result["ok"]:
        conns = _connections.get(code, {})
        ws = conns.get(user_id)
        if ws:
            await _send_ws(ws, {"type": "error", "message": result["error"]})
        return
    await _broadcast_mine_reveal(code, seat, player, result)


async def _handle_chord(code: str, user_id: int, data: dict):
    """Handle minesweeper chord (tap a revealed number to open its neighbors).

    Precondition unmet (cell not revealed / flag count mismatch / nothing to
    open) is a normal no-op — stay silent, no error popup.
    """
    x = data.get("x")
    y = data.get("y")
    if x is None or y is None:
        return
    room = rm.get_room(code)
    if not room:
        return
    seat = rm._get_player_seat(room, user_id)
    player = room["players"][seat] if seat is not None else None
    result = rm.mine_chord_action(code, user_id, int(x), int(y))
    if not result["ok"]:
        return
    await _broadcast_mine_reveal(code, seat, player, result, chord=True)


async def _handle_flag(code: str, user_id: int, data: dict):
    """Handle minesweeper flag toggle action."""
    x = data.get("x")
    y = data.get("y")
    if x is None or y is None:
        return
    room = rm.get_room(code)
    if not room:
        return
    seat = rm._get_player_seat(room, user_id)
    result = rm.mine_flag_action(code, user_id, int(x), int(y))
    if not result["ok"]:
        conns = _connections.get(code, {})
        ws = conns.get(user_id)
        if ws:
            await _send_ws(ws, {"type": "error", "message": result["error"]})
        return
    await _broadcast(code, {
        "type": "flagged",
        "x": result["x"],
        "y": result["y"],
        "flagged": result["flagged"],
        # 三态：flag / question / none（问号是纯笔记，不参与裁决）
        "questioned": result.get("questioned", False),
        "state": result.get("state", "flag" if result["flagged"] else "none"),
        "seat": result["seat"],
    })


async def _send_ludo_start(code: str, room: dict, gs: dict):
    """飞行棋开局：逐人下发 game_start，附各自座位号（seat = room.players 索引）。"""
    players_info = rm._get_players_info(room)
    base_sync = ludo_game_to_sync(gs, players_info)
    conns = _connections.get(code, {})
    for p in room["players"]:
        ws = conns.get(p["id"])
        if ws:
            await _send_ws(ws, {
                "type": "game_start",
                "game": {**base_sync, "your_seat": rm._get_player_seat(room, p["id"])},
            })


async def _handle_roll(code: str, user_id: int):
    """Handle ludo dice roll."""
    room = rm.get_room(code)
    if not room or room["game"] != "ludo":
        return
    seat = rm._get_player_seat(room, user_id)
    result = rm.ludo_roll_action(code, user_id)
    if not result["ok"]:
        conns = _connections.get(code, {})
        ws = conns.get(user_id)
        if ws:
            await _send_ws(ws, {"type": "error", "message": result["error"]})
        return
    payload = {
        "type": "dice_rolled",
        "seat": seat,
        "dice": result["dice"],
        "movable": result["movable"],
        "extra_turn": result["extra_turn"],
        "penalty": result["penalty"],
        # 掷到无可动飞机时回合会自动移交，客户端必须知道轮到谁
        "current_seat": room["game_state"]["current_seat"],
    }
    if result["penalty"]:
        # 三连六惩罚已把该玩家所有飞机打回基地，必须带上最新位置，
        # 否则客户端棋盘上飞机还留在原地，跟服务端彻底脱节
        payload["pieces"] = list(room["game_state"]["players"][seat]["pieces"])
    await _broadcast(code, payload)
    if result.get("game_over"):
        await _broadcast(code, {
            "type": "game_over",
            "reason": result["game_over"]["reason"],
            "ranking": result["game_over"].get("ranking", []),
            "winner_team": result["game_over"].get("winner_team"),
        })
    else:
        _maybe_schedule_bot_turn(code, room, room["game_state"])


async def _handle_move_piece(code: str, user_id: int, data: dict):
    """Handle ludo piece move."""
    piece_id = data.get("piece_id")
    if piece_id is None:
        return
    room = rm.get_room(code)
    if not room or room["game"] != "ludo":
        return
    seat = rm._get_player_seat(room, user_id)
    result = rm.ludo_move_action(code, user_id, int(piece_id))
    if not result["ok"]:
        conns = _connections.get(code, {})
        ws = conns.get(user_id)
        if ws:
            await _send_ws(ws, {"type": "error", "message": result["error"]})
        return
    await _broadcast(code, {
        "type": "piece_moved",
        "seat": result["seat"],
        "piece_id": result["piece_id"],
        "old_progress": result["old_progress"],
        "new_progress": result["new_progress"],
        "dice": result["dice"],
        # 逐格动画的完整路径 + 分段（走/跳/飞）。跳格与虚线飞行的形状只有
        # 服务端知道，客户端不能按 old+dice 自己推
        "path": result["path"],
        "segments": result["segments"],
        "captures": result["captures"],
        "finished": result["finished"],
        "extra_turn": result["extra_turn"],
        "current_seat": room["game_state"]["current_seat"],
    })
    if result.get("game_over"):
        await _broadcast(code, {
            "type": "game_over",
            "reason": result["game_over"]["reason"],
            "ranking": result["game_over"].get("ranking", []),
            "winner_team": result["game_over"].get("winner_team"),
        })
    else:
        _maybe_schedule_bot_turn(code, room, room["game_state"])


async def _handle_surrender(code: str, user_id: int):
    room = rm.get_room(code)
    if not room:
        return
    if room["game"] == "doudizhu":
        if rm.user_in_game(room, user_id):
            rm.finish_doudizhu(room, user_id, "surrender")
            _send_doudizhu_update(room)
        return
    if room["game"] == "guandan":
        if rm.user_in_game(room, user_id):
            rm.finish_guandan(room, user_id, "surrender")
            _send_guandan_update(room)
        return
    if room["game"] == "turtle_soup":
        if room["status"] == "playing":
            await _handle_leave(code, user_id)
        return
    if room["game"] == "undercover":
        if room["status"] == "playing":
            await _handle_leave(code, user_id)
        return
    if room["game"] in _PRIVATE_DUELS:
        if rm.surrender(code, user_id):
            _send_private_duel(room)
        return
    if room["game"] == "concentration":
        if rm.concentration_forfeit(room, user_id, "surrender"):
            _send_concentration_update(room)
        return
    if room["game"] == "fruit_bell":
        if rm.fruit_bell_forfeit(room, user_id, "surrender"):
            _send_fruit_bell_update(room)
        return
    if room["game"] == "gold_miner":
        if rm.user_in_game(room, user_id) and rm.forfeit_gold_miner(room, user_id, "surrender"):
            send_gold_miner_update(room, forfeiter=user_id)
        return
    if room["game"] in ("abyss", "fish", "starfall", "harvest", "ridge"):
        await _handle_leave(code, user_id)
        return
    if room["game"] == "stasis":
        # 合作塔防：弃守只是本人舱室失压、遗产平分给队友，**队友继续守**。
        # 通用的 rm.surrender 是「对手获胜」的 2 人对战语义，用在这里会把
        # 整局直接判给静默体。
        await _stasis_do(code, user_id, lambda: rm.stasis_surrender(code, user_id))
        return
    go = rm.surrender(code, user_id)
    if room["game"] == "2048":
        # 认输只是本人结束，局可能继续——两种情况都要广播
        gs = room["game_state"]
        await _broadcast(code, {
            "type": "move2048",
            "user_id": user_id,
            "color": gs["player_colors"].get(user_id, ""),
            "score": gs["scores"].get(user_id, 0),
            "score_gained": 0,
            "leaderboard": g2048_leaderboard(gs),
            "player_finished": gs["finish_reasons"].get(user_id),
        })
        if go:
            await _broadcast(code, {"type": "game_over", **go})
        return
    if room["game"] == "tetris":
        # 认输只结束本人（其他人继续玩自己的盘），所以 go 常常是 None——
        # 但**本人必须收到自己已结束的权威状态**，否则客户端还在本地跑，
        # 下一个动作才被服务端一句「你已结束本局」顶回来（界面像卡死）。
        gs = room["game_state"]
        leaderboard = tetris_leaderboard(gs)
        conns = _connections.get(code, {})
        ws = conns.get(user_id)
        if ws:
            await _send_ws(ws, {
                "type": "tetris_state",
                **tetris_game_to_sync(gs, user_id),
                "user_id": user_id,
                "leaderboard": leaderboard,
                "last_action": "surrender",
                "player_finished": gs["finish_reasons"].get(user_id),
            })
        for pid in gs["player_colors"]:
            if pid == user_id:
                continue
            other = conns.get(pid)
            if other:
                await _send_ws(other, {
                    "type": "tetris_leaderboard",
                    "leaderboard": leaderboard,
                })
        if go:
            await _broadcast(code, {"type": "game_over", **go})
        return
    if room["game"] == "ludo":
        # 飞行棋认输只是弃权，局可能继续（go 为 None）——两种情况都要广播，
        # 并把回合交给下家（可能是人机）
        seat = rm._get_player_seat(room, user_id)
        player = room["players"][seat] if seat is not None else None
        nickname = (player.get("nickname") or player["username"]) if player else ""
        await _broadcast(code, {
            "type": "player_surrendered",
            "seat": seat,
            "username": player["username"] if player else "",
            "message": f"{nickname} 主动弃权",
            # 弃权已把该座位飞机清回基地，带上位置让客户端同步清掉棋盘上的残留
            "pieces": (
                list(room["game_state"]["players"][seat]["pieces"])
                if seat is not None and room.get("game_state") else None
            ),
        })
        if go and go.get("reason"):
            await _broadcast(code, {
                "type": "game_over",
                "reason": go["reason"],
                "ranking": go.get("ranking", []),
                "winner_team": go.get("winner_team"),
            })
        else:
            _maybe_schedule_bot_turn(code, room, room["game_state"])
        return
    if room["game"] == "uno":
        # 认输只是出局，牌局常常继续（go 为 None）——两种情况都要广播：
        # 一条公开事件（给提示条/动效）+ 逐人权威状态；只有真终局才再发 game_over。
        seat = rm._get_player_seat(room, user_id)
        await _uno_event(code, "surrender", seat)
        await _send_uno_state(code, room)
        if go:
            await _broadcast_uno_game_over(code, room)
        else:
            await _maybe_autopass_uno(code, room)
            _maybe_schedule_bot_turn(code, room, room["game_state"])
        return
    if not go:
        return
    if room["game"] == "minesweeper":
        # Minesweeper surrender = self-elimination
        seat = go.get("eliminated_seat")
        player = None
        if seat is not None and seat < len(room["players"]):
            player = room["players"][seat]
        nickname = player.get("nickname") or player["username"] if player else ""
        await _broadcast(code, {
            "type": "player_eliminated",
            "seat": seat,
            "username": player["username"] if player else "",
            "message": f"{nickname} 主动弃权淘汰",
        })
        if go.get("reason") == "eliminated":
            await _broadcast(code, {
                "type": "game_over",
                "reason": go["reason"],
                "ranking": go["ranking"],
            })
    else:
        await _broadcast(code, {"type": "game_over", **go})




async def _handle_leave(code: str, user_id: int):
    room = rm.get_room(code)
    if not room:
        return
    ws = _connections.get(code, {}).get(user_id)
    action, updated_room = rm.leave_room(code, user_id)
    await _broadcast_leave(code, user_id, action, updated_room, room.get("game_state"))
    conns = _connections.get(code, {})
    if ws is not None and conns.get(user_id) is ws:
        conns.pop(user_id)
        try:
            if room["game"] in (*_PRIVATE_DUELS, "harvest", "ridge", "turtle_soup", "undercover", "doudizhu", "guandan", "concentration", "fruit_bell", "gold_miner") and (tail := _pending_send(ws)) is not None:
                await tail
            await ws.close()
        except Exception:
            pass


async def _broadcast_leave(code: str, user_id: int, action: str,
                           updated_room: dict | None, game_state: dict | None):
    if action == "game_over" and updated_room and updated_room["game"] in _PRIVATE_DUELS:
        _send_private_duel(updated_room)
        return
    if action == "game_over" and updated_room and updated_room["game"] == "doudizhu":
        _send_doudizhu_update(updated_room)
        return
    if action == "game_over" and updated_room and updated_room["game"] == "guandan":
        _send_guandan_update(updated_room)
        return
    if updated_room and updated_room['game'] == 'turtle_soup':
        _send_turtle_soup_update(updated_room)
        return
    if updated_room and updated_room["game"] == "undercover":
        if action == "game_over" or updated_room["status"] == "playing":
            _send_undercover_update(updated_room, lobby=True)
        else:
            await _broadcast(code, {"type": "lobby", "room": rm.room_to_dict(updated_room)})
        return
    if updated_room and updated_room["game"] == "concentration":
        if action == "game_over" or updated_room["status"] == "playing":
            _send_concentration_update(updated_room, lobby=True)
        else:
            await _broadcast(code, {"type": "lobby", "room": rm.room_to_dict(updated_room)})
        return
    if updated_room and updated_room["game"] == "fruit_bell":
        if action == "game_over" or updated_room["status"] == "playing":
            _send_fruit_bell_update(updated_room, lobby=True)
        else:
            await _broadcast(code, {"type": "lobby", "room": rm.room_to_dict(updated_room)})
        return
    if updated_room and updated_room["game"] == "gold_miner":
        if action == "game_over" or updated_room["status"] == "playing":
            send_gold_miner_update(updated_room, lobby=True)
        else:
            await _broadcast(code, {"type": "lobby", "room": rm.room_to_dict(updated_room)})
        return
    if (updated_room and updated_room["game"] == "spider"
            and (rm.get_room(code) is not updated_room or updated_room["game_state"] is not game_state)):
        return
    if action == "closed":
        # Room was destroyed (waiting room with no humans left)
        await _broadcast(code, {"type": "room_closed"})
    elif action == "game_over" and updated_room:
        if updated_room["game"] == "minesweeper":
            ranking = updated_room.get("_mine_ranking", [])
            await _broadcast(code, {
                "type": "game_over",
                "reason": updated_room["game_state"].get("reason", "eliminated"),
                "ranking": ranking,
            })
        elif updated_room["game"] == "ludo":
            ranking = updated_room.get("_ludo_ranking", [])
            await _broadcast(code, {
                "type": "game_over",
                "reason": updated_room["game_state"].get("reason", "all_finished"),
                "ranking": ranking,
                "winner_team": updated_room["game_state"].get("winner_team"),
            })
        elif updated_room["game"] == "2048":
            gs = updated_room["game_state"]
            await _broadcast(code, {
                "type": "game_over",
                "winner": gs.get("winner"),
                "reason": gs.get("reason", "ranking"),
                "ranking": gs.get("ranking", []),
            })
        elif updated_room["game"] == "uno":
            seat = rm._get_player_seat(updated_room, user_id)
            await _uno_event(code, "leave", seat)
            await _send_uno_state(code, updated_room)
            await _broadcast_uno_game_over(code, updated_room)
        elif updated_room["game"] in ("fish", "starfall", "harvest", "ridge"):
            send_arena_end(updated_room)
        elif updated_room["game"] == "abyss":
            send_abyss_end(updated_room)
        elif updated_room["game"] == "stasis":
            await broadcast_stasis_game_over(
                updated_room, updated_room.get("_stasis_ranking", []))
        else:
            gs = updated_room["game_state"]
            winner = gs["winner"]
            reason = gs.get("reason", "surrender")
            await _broadcast(code, {
                "type": "game_over", "winner": winner, "reason": reason,
            })
        # Also broadcast updated lobby (host may have transferred)
        if updated_room["game"] not in ("abyss", "fish", "starfall", "harvest", "ridge"):
            await _broadcast(code, {"type": "lobby", "room": rm.room_to_dict(updated_room)})
    elif action == "removed" and updated_room:
        if updated_room["game"] in ("minesweeper", "ludo", "uno", "stasis"):
            seat = rm._get_player_seat(updated_room, user_id)
            await _broadcast(code, {
                "type": "player_eliminated",
                "seat": seat,
                "username": "",
                "message": "玩家离开游戏",
            })
            if updated_room["game"] == "uno":
                # 牌局还在跑：把新的回合/出局名单同步给留下的人
                await _send_uno_state(code, updated_room)
                await _maybe_autopass_uno(code, updated_room)
        await _broadcast(code, {
            "type": "lobby", "room": rm.room_to_dict(updated_room),
        })


async def kick_user(user_id: int, reason: str):
    """断开某个用户在所有房间里的连接（封号用）。

    关闭码 4001 = 未授权：客户端 `RoomSocket` 见到它不再重连。断开后照常走
    `ws_room` 的掉线流程（对局中的会起判负计时），和他自己掉线一样处理。"""
    await spectating.kick_user(user_id, reason)
    for code, conns in list(_connections.items()):
        ws = conns.get(user_id)
        if ws is None:
            continue
        try:
            await ws.close(code=4001, reason=reason)
        except Exception:
            pass


async def _broadcast(code: str, message: dict, exclude: set[int] | None = None):
    """Send a message to all connected players in a room."""
    conns = _connections.get(code, {})
    room = rm.get_room(code)
    exclude = exclude or set()
    if room and room["game"] in (*_PRIVATE_DUELS, "turtle_soup", "undercover", "guandan", "concentration", "fruit_bell"):
        for p in room["players"]:
            uid = p["id"]
            if uid not in exclude and uid in conns:
                _stasis_enqueue(conns[uid], message)
        return
    for uid, ws in list(conns.items()):
        if uid in exclude:
            continue
        try:
            payload = message
            if room and room["game"] == "xiangqi" and message.get("type") in ("move", "clock_update"):
                payload = _timed_view(room, uid, dict(message))
            elif room and room["game"] == "spider" and message.get("type") == "lobby":
                if rm.get_room(code) is not room:
                    return
                # 独立牌桌可同时更新。逐人读取当前进度，慢连接不会让旧大厅状态盖过结算。
                payload = {**message, "room": rm.room_to_dict(room)}
            await _send_ordered(ws, payload)
        except Exception:
            pass
    if room and message.get("type") == "game_over":
        if room["game"] == "luzhanqi" and room.get("game_state"):
            await _luzhanqi_send_view(code, room, room["game_state"], "luzhanqi_state")
        await _flush_pending_lobby(room)


def _build_sync(room: dict, user_id: int) -> dict:
    """Build the sync message for a user joining/reconnecting."""
    room_dict = rm.room_to_dict(room)
    game_info = None
    # 只有游戏中才下发对局数据：房间回到等待态后若继续下发 game，
    # 玩家点「返回房间」会被 sync 立刻弹回对局页（v1.5.0 点格棋踩过）。
    if room["status"] == "playing" and room.get("game_state"):
        if room["game"] == "spider":
            game_info = _spider_view(room["game_state"], user_id)
        elif room["game"] == "minesweeper":
            players_info = rm._get_players_info(room)
            game_info = mine_game_to_sync(room["game_state"], players_info)
        elif room["game"] == "ludo":
            players_info = rm._get_players_info(room)
            game_info = {
                **ludo_game_to_sync(room["game_state"], players_info),
                "your_seat": rm._get_player_seat(room, user_id),
            }
        elif room["game"] == "reversi":
            game_info = reversi_game_to_sync(room["game_state"], user_id)
        elif room["game"] == "battleship":
            game_info = bs_game_to_sync(room["game_state"], user_id)
        elif room["game"] == "dots":
            game_info = dots_game_to_sync(room["game_state"], user_id)
        elif room["game"] == "2048":
            game_info = g2048_game_to_sync(room["game_state"], user_id)
        elif room["game"] == "xiangqi":
            game_info = xiangqi_game_to_sync(room["game_state"], user_id)
        elif room["game"] == "connect4":
            game_info = _connect4_state_for_sync(room["game_state"], user_id)
        elif room["game"] in _PRIVATE_DUELS:
            game_info = _PRIVATE_DUELS[room["game"]].view(room["game_state"], user_id)
        elif room["game"] == "uttt":
            game_info = uttt.game_to_sync(room["game_state"], user_id)
        elif room["game"] == "tetris":
            game_info = tetris_game_to_sync(room["game_state"], user_id)
        elif room["game"] == "uno":
            game_info = uno_game_to_sync(room["game_state"], user_id)
        elif room["game"] == "doudizhu":
            game_info = doudizhu.view_for(room["game_state"], user_id)
        elif room["game"] == "guandan":
            game_info = guandan.view_for(room["game_state"], user_id)
        elif room["game"] == "turtle_soup":
            game_info = turtle_soup_views.playing_view(room, user_id)
        elif room["game"] == "undercover":
            game_info = _undercover_view(room, user_id)
        elif room["game"] == "concentration":
            if user_id in room["game_state"]["scores"]:
                game_info = concentration.view(room["game_state"])
        elif room["game"] == "fruit_bell":
            if user_id in room["game_state"]["player_ids"]:
                game_info = rm.fruit_bell_view(room, user_id)
        elif room["game"] == "gold_miner":
            if user_id in room["game_state"]["players"]:
                game_info = gold_miner_timing.view(room, user_id)
        elif room["game"] == "starfall":
            game_info = starfall.snapshot(room["game_state"], user_id)
        elif room["game"] == "ridge":
            game_info = ridge_party.snapshot(room["game_state"], user_id)
        elif room["game"] == "harvest":
            game_info = harvest.snapshot(room["game_state"])
        elif room["game"] == "fish":
            game_info = fish.snapshot(room["game_state"])
        elif room["game"] == "abyss":
            game_info = abyss.snapshot(room["game_state"])
        elif room["game"] == "stasis":
            game_info = stasis_engine.game_to_sync(room["game_state"], user_id)
        elif room["game"] == "luzhanqi":
            # 逐人裁剪：`phase` 一起下发，客户端据此决定渲染布阵界面还是对局界面
            # （布阵阶段重连回来不能直接跳到对局界面）。
            game_info = lzq.game_to_sync(room["game_state"], user_id)
        else:
            game_info = _game_state_for_sync(room["game_state"], user_id)
    if game_info is not None and room["game"] not in ("turtle_soup", "undercover", "guandan", "concentration", "fruit_bell", "gold_miner"):
        game_info = _timed_view(room, user_id, game_info)
    if game_info is not None and room.get("challenge_date"):
        game_info["challenge"] = rm.challenge_info(room)
    # in_game：这个人在本局里还算不算「在局玩家」。房间页只对在局玩家自动跳对局页——
    # 扫雷/飞行棋/2048 的玩家出局后仍留在房间里，不加这个判断他们一点「退出」
    # 就会被 sync 弹回对局页（点了没反应、页面闪一下还在原处）。
    return {
        "type": "sync", "room": room_dict, "game": game_info,
        "in_game": rm.user_in_game(room, user_id),
        **({room["game"]+"_result": _PRIVATE_DUELS[room["game"]].view(room["game_state"], user_id)}
           if room["game"] in _PRIVATE_DUELS and room["status"] == "waiting"
           and (room.get("game_state") or {}).get("winner")
           and user_id in room["game_state"]["player_colors"] else {}),
        **({"starfall_result": starfall.snapshot(room["game_state"], user_id)}
           if room["game"] == "starfall" and room["status"] == "waiting"
           and (room.get("game_state") or {}).get("finished") and user_id in room["game_state"]["players"] else {}),
        **({"ridge_result": ridge_party.snapshot(room["game_state"], user_id)}
           if room["game"] == "ridge" and room["status"] == "waiting"
           and (room.get("game_state") or {}).get("finished")
           and user_id in room["game_state"]["players"] and not room["game_state"]["players"][user_id]["departed"] else {}),
        **({"harvest_result": harvest.snapshot(room["game_state"])}
           if room["game"] == "harvest" and room["status"] == "waiting"
           and (room.get("game_state") or {}).get("finished") and user_id in room["game_state"]["players"] else {}),
        **({"fish_result": fish.snapshot(room["game_state"])}
           if room["game"] == "fish" and room["status"] == "waiting"
           and (room.get("game_state") or {}).get("finished") else {}),
        **({"abyss_result": abyss.snapshot(room["game_state"])}
           if room["game"] == "abyss" and room["status"] == "waiting"
           and (room.get("game_state") or {}).get("finished") else {}),
        **({'soup_result': result} if room['game'] == 'turtle_soup'
           and (result := turtle_soup_views.result_for(room, user_id)) is not None else {}),
        **({"undercover_result": result} if room["game"] == "undercover"
           and (result := _undercover_result(room, user_id)) is not None else {}),
        **({"concentration_result": result} if room["game"] == "concentration"
           and (result := _concentration_result(room, user_id)) is not None else {}),
        **({"fruit_bell_result": rm.fruit_bell_view(room, user_id)} if room["game"] == "fruit_bell"
           and room["status"] == "waiting" and (state := room.get("game_state")) and state["finished"]
           and user_id in state["player_ids"] else {}),
        **({"gold_miner_result": gold_miner_timing.view(room, user_id)} if room["game"] == "gold_miner"
           and room["status"] == "waiting" and (state := room.get("game_state")) and state["finished"]
           and user_id in state["players"] else {}),
        **({"doudizhu_result": result} if room["game"] == "doudizhu"
           and (result := _doudizhu_result(room.get("game_state"), user_id)) is not None else {}),
        **({"guandan_result": result} if room["game"] == "guandan"
           and (result := _guandan_result(room.get("game_state"), user_id)) is not None else {}),
    }


def _concentration_result(room: dict, user_id: int) -> dict | None:
    gs = room.get("game_state")
    if room["status"] == "waiting" and gs and gs.get("finished") and user_id in gs["scores"]:
        return concentration.view(gs)
    return None


def _send_private_duel(room, *, kind=None, only=None, battle=False):
    """沿连接有序逐人发送。浮岛的图鉴和上一战不随每次集市操作重复发送。"""
    game = room["game"]
    gs = room["game_state"]
    connections = _connections.get(room["code"], {})
    for player in room["players"]:
        uid = player["id"]
        ws = connections.get(uid)
        if ws is None or uid not in gs["player_colors"] or (only is not None and only != uid):
            continue
        if game == "isle_pack":
            state = isle_pack.view(gs, uid, book=kind == "game_start",
                                   report=battle or kind == "game_start" or bool(gs["winner"]))
        else:
            state = color_duel.view(gs, uid)
        _stasis_enqueue(ws, dict(type=kind or game+"_state", game=state, room=rm.room_to_dict(room)))
        if gs["winner"]:
            _stasis_enqueue(ws, dict(type="game_over", game=game, match_id=gs["match_id"],
                                     winner=gs["winner"], reason=gs["reason"]))
            _stasis_enqueue(ws, dict(type="lobby", room=rm.room_to_dict(room)))
    if only is None and not gs["winner"] and (game == "color_duel" or kind == "game_start" or battle):
        _maybe_schedule_bot_turn(room["code"], room, gs)


def _duel_action(room, uid, data):
    try:
        battle = False
        if room["game"] == "isle_pack":
            result = rm.isle_pack_action(room, uid, data)
            private, battle = result == "private", result == "battle"
        else:
            private = rm.color_duel_action(room, uid, data)
    except ValueError as exc:
        ws = _connections.get(room["code"], {}).get(uid)
        if ws is not None:
            _stasis_enqueue(ws, dict(type="error", message=str(exc)))
            _stasis_enqueue(ws, _build_sync(room, uid))
        return
    _send_private_duel(room, only=uid if private else None, battle=battle)


def _send_concentration_update(room: dict, *, only=None, kind="concentration_state", lobby=False):
    code = room["code"]
    if rm.get_room(code) is not room:
        return
    gs = room["game_state"]
    view = concentration.view(gs)
    state = {"type": kind, "game": view}
    if kind == "game_start":
        state["room"] = rm.room_to_dict(room)
    over = None
    if gs.get("finished"):
        winners = [score["id"] for score in view["scores"] if score["rank"] == 1]
        over = {"type": "game_over", "game": "concentration", "match_id": gs["match_id"],
                "winner": winners[0] if len(winners) == 1 else "draw", "reason": gs["reason"]}
        lobby = True
    lobby_state = {"type": "lobby", "room": rm.room_to_dict(room)} if lobby else None
    connections = _connections.get(code, {})
    for player in room["players"]:
        uid = player["id"]
        ws = connections.get(uid)
        if ws is None or (only is not None and only != uid):
            continue
        if uid in gs["scores"]:
            _stasis_enqueue(ws, state)
            if over is not None:
                _stasis_enqueue(ws, over)
        if lobby_state is not None:
            _stasis_enqueue(ws, lobby_state)


async def _handle_concentration_flip(code: str, room: dict, user_id: int, data: dict):
    if room["game"] != "concentration":
        await _send_error(code, user_id, "当前房间未开启「精神衰弱」")
        return
    error, changed = rm.concentration_flip(room, user_id, data)
    ws = _connections.get(code, {}).get(user_id)
    if error and ws is not None:
        _stasis_enqueue(ws, {"type": "error", "message": error})
    if changed or room["status"] == "playing":
        _send_concentration_update(room, only=None if changed else user_id)
    elif ws is not None and (result := _concentration_result(room, user_id)) and result["match_id"] == data.get("match_id"):
        _stasis_enqueue(ws, _build_sync(room, user_id))


def _send_fruit_bell_update(room: dict, *, kind="fruit_bell_state", lobby=False, exclude=frozenset()):
    from app import fruit_bell_bots

    code = room["code"]
    if rm.get_room(code) is not room:
        fruit_bell_bots.cancel(code)
        return
    state = room["game_state"]
    connections = _connections.get(code, {})
    room_view = rm.room_to_dict(room) if kind == "game_start" or lobby or state["finished"] else None
    over = {"type": "game_over", "game": "fruit_bell", "mode": state["mode"],
            "match_id": state["match_id"], "winner": state["winner"], "reason": state["reason"]}
    for player in room["players"]:
        user_id = player["id"]
        connection = connections.get(user_id)
        if connection is None or user_id in exclude:
            continue
        if user_id in state["player_ids"]:
            payload = {"type": kind, "game": rm.fruit_bell_view(room, user_id)}
            if kind == "game_start":
                payload["room"] = room_view
            _stasis_enqueue(connection, payload)
            if state["finished"]:
                _stasis_enqueue(connection, over)
        if lobby or state["finished"]:
            _stasis_enqueue(connection, {"type": "lobby", "room": room_view})
    fruit_bell_bots.schedule(room, _apply_fruit_bell_action)


def _apply_fruit_bell_action(room: dict, user_id: int, data: dict):
    status, error, changed = rm.fruit_bell_action(room, user_id, data)
    ws = _connections.get(room["code"], {}).get(user_id)
    if ws is not None:
        cursor = "turn_id" if data["type"] == "fruit_bell_flip" else "reveal_id"
        _stasis_enqueue(ws, {"type": "fruit_bell_ack", "match_id": data.get("match_id"),
                             cursor: data.get(cursor), "status": status, "message": error})
        if error and not changed:
            _stasis_enqueue(ws, _build_sync(room, user_id))
    if changed:
        _send_fruit_bell_update(room)


def send_gold_miner_update(room: dict, *, kind="gold_miner_state", lobby=False,
                           exclude=frozenset(), ack=None, only=None, forfeiter=None):
    code = room["code"]
    if rm.get_room(code) is not room:
        return
    state = room["game_state"]
    lobby_view = rm.room_to_dict(room) if kind == "game_start" or lobby or state["finished"] else None
    connections = _connections.get(code, {})
    for player in room["players"]:
        uid = player["id"]
        connection = connections.get(uid)
        if connection is None or uid in exclude or (only is not None and uid != only):
            continue
        if uid in state["players"]:
            message_type = "game_over" if state["finished"] or uid == forfeiter else kind
            view = gold_miner_timing.view(room, uid)
            message = {"type": message_type, "game": view}
            if message_type == "game_over":
                message.update(match_id=state["match_id"], reason=state["reason"] or "surrender")
            elif kind == "game_start":
                message["room"] = lobby_view
            if ack is not None and uid == ack[0]:
                message["action_id"] = ack[1]
            _stasis_enqueue(connection, message)
        if lobby or state["finished"]:
            _stasis_enqueue(connection, {"type": "lobby", "room": lobby_view})


def _apply_gold_miner_action(room: dict, user_id: int, data: dict):
    from app.game import gold_miner

    advanced = gold_miner_timing.settle(room)
    state = room.get("game_state")
    action_id = data.get("action_id")
    valid_id = isinstance(action_id, str) and 1 <= len(action_id) <= 64
    try:
        if state is None or state["match_id"] != data.get("match_id"):
            raise ValueError("对局已更新")
        if room["status"] != "playing":
            raise ValueError("本局已结束")
        if not rm.user_in_game(room, user_id):
            raise ValueError("当前席位不能操作")
        if not valid_id or type(data.get("stage")) is not int:
            raise ValueError("采矿操作参数无效")
        action = "cast" if data["type"] == "gold_miner_cast" else "release"
        applied = gold_miner.apply_action(state, user_id, action, data["stage"], action_id)
    except ValueError as error:
        if advanced:
            send_gold_miner_update(room)
        connection = _connections.get(room["code"], {}).get(user_id)
        if connection is not None:
            _stasis_enqueue(connection, {"type": "error", "message": str(error),
                                         "action_id": action_id if valid_id else None})
        return
    if applied:
        gold_miner_timing.record_change(room)
    send_gold_miner_update(room, ack=(user_id, action_id), only=None if applied or advanced else user_id)


def _doudizhu_result(gs: dict | None, user_id: int) -> dict | None:
    if not gs or not gs["finished"] or user_id not in gs["seat_uids"]:
        return None
    return {"type": "game_over", "game": "doudizhu", "match_id": gs["match_id"],
            "summary": doudizhu.snapshot(gs)}


def _send_doudizhu_update(room: dict, kind: str = "doudizhu_state"):
    gs = room["game_state"]
    lobby = rm.room_to_dict(room) if gs["finished"] or kind == "game_start" else None
    # Take all private projections before yielding so updates stay ordered by revision.
    for uid, ws in list(_connections.get(room["code"], {}).items()):
        if gs["finished"]:
            if result := _doudizhu_result(gs, uid):
                _stasis_enqueue(ws, result)
            _stasis_enqueue(ws, {"type": "lobby", "room": lobby})
        elif uid in gs["seat_uids"]:
            payload = {"type": kind, "game": doudizhu.view_for(gs, uid)}
            if lobby is not None:
                payload["room"] = lobby
            _stasis_enqueue(ws, payload)
    if room["status"] == "playing":
        _maybe_schedule_bot_turn(room["code"], room, gs)


async def _handle_doudizhu_action(code: str, room: dict, user_id: int, data: dict):
    if room["game"] != "doudizhu":
        await _send_error(code, user_id, "当前房间不是斗地主")
        return
    try:
        reply = rm.doudizhu_action(room, user_id, data)
    except ValueError as error:
        if data.get("action") != "preview":
            await _send_error(code, user_id, str(error))
        return
    if isinstance(reply, dict):
        cards = data.get("cards")
        if isinstance(cards, list) and len(cards) <= 20 and all(isinstance(card, str) and len(card) <= 3 for card in cards):
            await _send_to(code, user_id, {"type": "doudizhu_preview", "cards": cards,
                                          "match_id": data["match_id"], "revision": data["revision"], **reply})
    elif reply is not None:
        await _send_to(code, user_id, {"type": "doudizhu_hint", "cards": reply,
                                      "match_id": data["match_id"], "revision": data["revision"]})
    else:
        _send_doudizhu_update(room)


def _guandan_result(gs: dict | None, user_id: int) -> dict | None:
    if not gs or gs["phase"] != "finished" or user_id not in gs["players"]:
        return None
    return {"type": "game_over", "game": "guandan", "match_id": gs["match_id"],
            "summary": guandan.snapshot(gs)}


def _send_guandan_update(room: dict, kind: str = "guandan_state"):
    gs = room["game_state"]
    finished = gs["phase"] == "finished"
    lobby = rm.room_to_dict(room) if finished or kind == "game_start" else None
    for uid, connection in list(_connections.get(room["code"], {}).items()):
        if finished:
            if result := _guandan_result(gs, uid):
                _stasis_enqueue(connection, result)
            _stasis_enqueue(connection, {"type": "lobby", "room": lobby})
        elif uid in gs["players"]:
            message = {"type": kind, "game": guandan.view_for(gs, uid)}
            if lobby is not None:
                message["room"] = lobby
            _stasis_enqueue(connection, message)
    if room["status"] == "playing":
        _maybe_schedule_bot_turn(room["code"], room, gs)


async def _handle_guandan_action(code: str, room: dict, user_id: int, data: dict):
    if room["game"] != "guandan":
        await _send_error(code, user_id, "当前房间不是掼蛋")
        return
    action = data.get("action")
    version = {key: data.get(key) for key in ("match_id", "revision", "deal")}
    reading = action in ("hint", "preview")
    try:
        combo = rm.guandan_action(room, user_id, data)
    except ValueError as error:
        if not reading:
            await _send_to(code, user_id, {"type": "error", "game": "guandan", **version, "message": str(error)})
            return
        message = {"combo": None, "message": str(error)}
    else:
        if not reading:
            _send_guandan_update(room)
            return
        message = {"combo": combo}
    await _send_to(code, user_id, {"type": f"guandan_{action}", **version,
                                  "request_id": data.get("request_id"), **message})


def _send_turtle_soup_update(room, *, kind='soup_state'):
    members = {p['id'] for p in room['players']}
    playing = room['status'] == 'playing'
    for uid, connection in list(_connections.get(room['code'], {}).items()):
        if playing and uid in members:
            payload = {'type': kind, 'game': turtle_soup_views.playing_view(room, uid)}
            if kind == 'game_start':
                payload['room'] = rm.room_to_dict(room)
            _stasis_enqueue(connection, payload)
        elif not playing and (result := turtle_soup_views.result_for(room, uid)):
            _stasis_enqueue(connection, result)
        if uid in members:
            _stasis_enqueue(connection, {'type': 'lobby', 'room': rm.room_to_dict(room)})


def _undercover_view(room: dict, user_id: int) -> dict:
    return rm.room_timing.decorate(room, {"game": "undercover", **undercover.view_for(room["game_state"], user_id)})


def _undercover_result(room: dict, user_id: int) -> dict | None:
    gs = room.get("game_state") or {}
    summary = gs.get("summary")
    if not summary or not any(p["id"] == user_id for p in room["_undercover_roster"]):
        return None
    return {"type": "game_over", "game": "undercover", "match_id": gs["match_id"],
            "winner": summary["winner"], "reason": summary["reason"], "summary": deepcopy(summary),
            "forfeited": list(summary["forfeited"])}


def _send_undercover_update(room: dict, *, only=None, exclude=(), kind="undercover_state", lobby=False):
    undercover_bots.schedule(
        room, _send_undercover_update,
        lambda uid, message: _report_undercover_ai(room, uid, message))
    # Enqueue every projection in the same turn of the event loop as the committed revision.
    conns = _connections.get(room["code"], {})
    members = {p["id"] for p in room["players"]}
    playing = room["status"] == "playing"
    room_view = rm.room_to_dict(room) if lobby or not playing or kind == "game_start" else None
    for uid, ws in list(conns.items()):
        if uid in exclude or (only is not None and uid != only):
            continue
        if playing and uid in members:
            payload = {"type": kind, "game": _undercover_view(room, uid)}
            if kind == "game_start":
                payload["room"] = room_view
            _stasis_enqueue(ws, payload)
        elif not playing and (result := _undercover_result(room, uid)) is not None:
            _stasis_enqueue(ws, result)
        if (lobby or not playing) and uid in members:
            _stasis_enqueue(ws, {"type": "lobby", "room": room_view})


def _report_undercover_ai(room, uid, message):
    connection = _connections.get(room['code'], {}).get(uid)
    if connection:
        _stasis_enqueue(connection, {'type': 'error', 'message': message})


def _game_state_for_sync(gs: dict, user_id: int) -> dict:
    """Build the game state portion of a sync message (gomoku)."""
    return {
        "board_size": len(gs["board"]),
        "forbidden": bool(gs.get("forbidden")),
        "legal": ([] if gs.get("winner") else gomoku_engine.legal_moves(
            gs["board"], GOMOKU_BLACK if gs["next"] == "black" else GOMOKU_WHITE,
            gs.get("forbidden", False))),
        "board": gs["board"],
        "moves": gs["moves"],
        "next": gs["next"],
        "your_color": gs["player_colors"].get(user_id, ""),
        "winner": gs["winner"],
        "reason": gs["reason"],
    }


def _connect4_state_for_sync(gs: dict, user_id: int) -> dict:
    """重力四子棋的 sync / game_start 载荷。

    board 是 6×7 的 `board[row][col]`（row 0 在最上面）；带 cols/rows 让客户端
    不必写死尺寸——五子棋那套写死 `board_size: 15` 的载荷不能复用。
    """
    return {
        "popout": bool(gs.get("popout")),
        "legal_actions": ([] if gs.get("winner") else connect4_engine.legal_actions(
            gs["board"], C4_BLACK if gs["next"] == "black" else C4_WHITE, gs.get("popout", False))),
        "cols": C4_COLS,
        "rows": C4_ROWS,
        "board": gs["board"],
        "moves": gs["moves"],
        "next": gs["next"],
        "your_color": gs["player_colors"].get(user_id, ""),
        "winner": gs["winner"],
        "reason": gs["reason"],
    }


# ── Battleship handlers ───────────────────────────────────────


async def _handle_placement(code: str, user_id: int, data: dict):
    """Handle battleship ship placement."""
    ships = data.get("ships", [])
    if not isinstance(ships, list):
        await _send_error(code, user_id, "布阵格式错误")
        return
    # weapons 可选：旧客户端不发，服务端用默认分配兜底
    weapons = data.get("weapons")
    result = rm.battleship_set_placement(code, user_id, ships, weapons)
    if not result["ok"]:
        await _send_error(code, user_id, result["error"])
        return
    room = rm.get_room(code)
    if not room:
        return
    gs = room["game_state"]
    # Broadcast placement_ready
    await _broadcast(code, {
        "type": "placement_ready",
        "user_id": user_id,
    })
    if result.get("battle_start"):
        await _broadcast_battleship_start(code, room, gs)
        _schedule_battleship_bots(code, room, gs)


async def _handle_fire(code: str, user_id: int, data: dict):
    """Handle battleship fire shot."""
    x = data.get("x")
    y = data.get("y")
    if x is None or y is None:
        return
    result = rm.battleship_fire(code, user_id, int(x), int(y))
    if not result["ok"]:
        await _send_error(code, user_id, result["error"])
        return
    room = rm.get_room(code)
    if not room:
        return
    await _broadcast_battleship_action(code, room, user_id, result)


async def _send_error(code: str, user_id: int, message: str):
    """Send an error back to just the acting player."""
    ws = _connections.get(code, {}).get(user_id)
    if ws:
        await _send_ordered(ws, {"type": "error", "message": message})


async def _send_to(code: str, user_id: int, message: dict):
    """给房里某一个人单独发一条（他没在线就算了）。

    逐人下发在换位这条路上是必需的：请求只该给被请求的那个人看，
    `swap_result` 也只该回给发起人。
    """
    ws = _connections.get(code, {}).get(user_id)
    if ws:
        try:
            await _send_ordered(ws, message)
        except Exception:
            pass


def _spider_view(gs: dict | None, user_id: int) -> dict | None:
    board = (gs or {}).get("boards", {}).get(user_id)
    return rm.spider.game_to_sync(board) if board is not None else None


async def _handle_spider_action(code: str, user_id: int, room: dict, data: dict):
    gs = room.get("game_state")
    result = rm.spider_action(code, user_id, data)
    if result.get("error"):
        await _send_error(code, user_id, result["error"])
        if room["game"] != "spider" or room["game_state"] is not gs:
            return
        view = _spider_view(gs, user_id)
    elif result.get("all_boards"):
        # 房主结束本局会同时结算所有人的牌桌，必须逐人下发各自的终局视图；
        # 只回房主会让其他人停在未 finished 的本地状态，无法弹出结算。
        view = None
        if rm.get_room(code) is room and room["game_state"] is gs:
            for pid, board in gs["boards"].items():
                await _send_to(code, pid, {"type": "spider_state", "actor_id": user_id,
                                           "game": rm.spider.game_to_sync(board)})
    else:
        view = result["game"]
    if view is not None:
        await _send_to(code, user_id, {"type": "spider_state", "actor_id": user_id, "game": view})

    if rm.get_room(code) is not room or room["game_state"] is not gs:
        return
    if result.get("game_over"):
        await _broadcast(code, {"type": "game_over", "winner": gs["winner"], "reason": gs["reason"]})
    elif result.get("progress_changed") and room["status"] == "playing":
        await _broadcast(code, {"type": "lobby", "room": rm.room_to_dict(room)})


async def _send_battleship_to_all(code: str, gs: dict, msg: dict):
    """Send a battleship message to every player, each with their own game sync.

    海战棋的盘面是私有的（对手未沉舰的位置不下发），所以不能整条广播。
    """
    for pid in gs["player_colors"]:
        ws = _connections.get(code, {}).get(pid)
        if ws:
            await _send_ws(ws, {**msg, "game": bs_game_to_sync(gs, pid)})


def _public_weapon_shots(shots: list, hide_type: bool) -> list:
    """击沉不报舰种时，连**协议里的 ship_id** 也一并抹掉。

    只让客户端「不显示」是假隐藏——消息线路上仍带着舰种，等于没做这条房规。
    位置（x/y/cells）与是否击沉保留，这些是公开信息。
    """
    if not hide_type:
        return shots
    return [
        {k: v for k, v in shot.items() if k != "ship_id"} if isinstance(shot, dict) else shot
        for shot in shots
    ]


async def _broadcast_battleship_action(
    code: str, room: dict, user_id: int, result: dict,
):
    """Broadcast the outcome of a battleship action (开炮 or 武器) and advance.

    三条路径（真人开炮 / 真人用武器 / 人机）共用一份广播，
    避免三处各写一遍导致协议漂移。
    """
    gs = room["game_state"]
    hide_type = bool(gs.get("hide_sunk_ship_type"))
    if result.get("weapon"):
        await _send_battleship_to_all(code, gs, {
            "type": "weapon_used",
            "weapon": result["weapon"],
            "user_id": user_id,
            "shooter_color": gs["player_colors"].get(user_id, ""),
            "x": result["x"],
            "y": result["y"],
            "cells": result["cells"],
            "shots": _public_weapon_shots(result["shots"], hide_type),
        })
        # 雷达结果只回给使用者——对手只看到他放了一次雷达，看不到探测结果
        if result.get("radar") is not None:
            ws = _connections.get(code, {}).get(user_id)
            if ws:
                await _send_ws(ws, {
                    "type": "radar_result",
                    "x": result["x"],
                    "y": result["y"],
                    "has_ship": result["radar"]["has_ship"],
                })
    else:
        shot = result["shot"]
        await _send_battleship_to_all(code, gs, {
            "type": "shot",
            "x": shot["x"],
            "y": shot["y"],
            "result": shot["result"],
            "ship_id": None if hide_type else shot.get("ship_id"),
            "sunk_cells": shot.get("sunk_cells"),
            "shooter_color": gs["player_colors"].get(user_id, ""),
            # 命中续射：连着打时客户端要保持「轮到你」的高亮
            "keeps_turn": result.get("keeps_turn", False),
        })
    if result["game_over"]:
        await _broadcast(code, {"type": "game_over", **result["game_over"]})
    else:
        _maybe_schedule_bot_turn(code, room, gs)


async def _handle_use_weapon(code: str, user_id: int, data: dict):
    """Handle a battleship special-weapon use (雷达 / 齐射 / 空袭)."""
    weapon = data.get("weapon")
    if not isinstance(weapon, str):
        return
    cells = data.get("cells")
    x = data.get("x")
    y = data.get("y")
    result = rm.battleship_use_weapon(
        code, user_id, weapon,
        int(x) if x is not None else None,
        int(y) if y is not None else None,
        cells,
    )
    if not result["ok"]:
        await _send_error(code, user_id, result["error"])
        return
    room = rm.get_room(code)
    if not room:
        return
    await _broadcast_battleship_action(code, room, user_id, result)


async def _handle_move2048(code: str, user_id: int, data: dict):
    """Handle a 2048 move (direction: up/down/left/right)."""
    direction = data.get("direction")
    if direction not in ("up", "down", "left", "right"):
        return
    result = rm.game2048_make_move(code, user_id, direction)
    if not result["ok"]:
        # silent 的失败（往走不动的方向滑）是正常操作，不回错误
        if result.get("silent"):
            return
        conns = _connections.get(code, {})
        ws = conns.get(user_id)
        if ws:
            await _send_ws(ws, {"type": "error", "message": result["error"]})
        return
    room = rm.get_room(code)
    if not room:
        return
    gs = room["game_state"]
    color = gs["player_colors"].get(user_id, "")
    # 盘面是私有的：只把走子者自己的盘面发给本人，其余人只收到排行榜
    base_msg = {
        "type": "move2048",
        "user_id": user_id,
        "color": color,
        "direction": direction,
        "score": result["score"],
        "score_gained": result["score_gained"],
        "leaderboard": g2048_leaderboard(gs),
    }
    if result.get("player_finished"):
        base_msg["player_finished"] = result["player_finished"]
    conns = _connections.get(code, {})
    for pid in gs["player_colors"]:
        ws = conns.get(pid)
        if not ws:
            continue
        payload = dict(base_msg)
        if pid == user_id:
            payload["board"] = result["board"]
            payload["spawned"] = result["spawned"]
            payload["trace"] = result["trace"]
        await _send_ws(ws, payload)
    if result["game_over"]:
        await _broadcast(code, {"type": "game_over", **result["game_over"]})


async def _handle_undo2048(code: str, user_id: int, data: dict):
    """单人 2048 撤销：只回给本人（盘面私有；多人局由服务端拒绝）。"""
    result = rm.game2048_undo(code, user_id)
    conns = _connections.get(code, {})
    ws = conns.get(user_id)
    if not result["ok"]:
        if result.get("silent"):
            return
        if ws:
            await _send_ws(ws, {"type": "error", "message": result["error"]})
        return
    if ws:
        await _send_ws(ws, {
            "type": "undo2048",
            "user_id": user_id,
            "board": result["board"],
            "score": result["score"],
            "move_count": result["move_count"],
            "undo_available": result["undo_available"],
            "leaderboard": result["leaderboard"],
        })


async def _handle_tetris_actions(code: str, user_id: int, data: dict):
    """俄罗斯方块：重放客户端攒下的一段动作序列，然后**逐人下发**新状态。

    盘面是私有的（各玩各的），所以不能 `_broadcast` 一份了事：
    - 走子者本人：拿到自己的新盘面 + 新方块 + 分数
    - **收到攻击行的对手**：他们的盘也被顶了，同样要推一份新状态
    - 其余人：只更新排行榜
    """
    actions = data.get("actions")
    if not isinstance(actions, list):
        return
    result = rm.tetris_apply_actions(code, user_id, actions)
    if not result["ok"]:
        if result.get("silent"):
            return
        conns = _connections.get(code, {})
        ws = conns.get(user_id)
        if ws:
            await _send_ws(ws, {"type": "error", "message": result["error"]})
        return
    room = rm.get_room(code)
    if not room:
        return
    gs = room["game_state"]
    leaderboard = tetris_leaderboard(gs)
    conns = _connections.get(code, {})

    # ① 本人：完整新状态（锁定 / 暂存换块 / 兜底重同步三种情况都要推）
    if result["locked"]:
        ws = conns.get(user_id)
        if ws:
            await _send_ws(ws, {
                "type": "tetris_state",
                **tetris_game_to_sync(gs, user_id),
                "user_id": user_id,
                "cleared": result["cleared"],
                "score_gained": result["score_gained"],
                "garbage_sent": result["garbage_sent"],
                "garbage_killed": [
                    v for v in result["garbage_victims"]
                    if gs["game_over_flags"].get(v)
                ],
                "player_finished": result.get("player_finished"),
                "leaderboard": leaderboard,
                "last_action": "lock",
            })
    elif result.get("held"):
        # 暂存换了当前块（没有锁定）：盘面不变，但 current / next / held 都变了
        ws = conns.get(user_id)
        if ws:
            await _send_ws(ws, {
                "type": "tetris_state",
                **tetris_game_to_sync(gs, user_id),
                "user_id": user_id,
                "leaderboard": leaderboard,
                "last_action": "hold",
                "player_finished": result.get("player_finished"),
            })
    else:
        # **分叉兜底**：客户端只在「方块下不动了」时才把动作序列发上来（或点了硬降），
        # 所以服务端重放却**没锁定**只有一种解释——两边盘面已经不一样了（漏收过一条
        # 广播、本地预演跑偏等）。这时**必须回一份权威盘面**：不回的话客户端
        # 的 `awaiting` 永远等不到回包，重力与按键会全部失效——表现就是
        # 「盘面冻住、再也不出新的方块」。正常对局走不到这里。
        ws = conns.get(user_id)
        if ws:
            await _send_ws(ws, {
                "type": "tetris_state",
                **tetris_game_to_sync(gs, user_id),
                "user_id": user_id,
                "leaderboard": leaderboard,
                "last_action": "resync",
            })

    # ② 被攻击的对手：盘面被顶上去了，必须同步（不是他们自己动的）
    for vid in result["garbage_victims"]:
        ws = conns.get(vid)
        if not ws:
            continue
        await _send_ws(ws, {
            "type": "tetris_state",
            **tetris_game_to_sync(gs, vid),
            "user_id": vid,
            "garbage_from": user_id,
            # 这次被顶了几行（garbage_received 是本局累计值，弹提示要用单次增量）
            "garbage_count": result.get("garbage_count", 0),
            "leaderboard": leaderboard,
            "last_action": "garbage",
            "player_finished": (
                gs["finish_reasons"].get(vid)
                if gs["game_over_flags"].get(vid) else None
            ),
        })

    # ③ 其余人：只更新排行榜（分数/行数变了）
    touched = {user_id, *result["garbage_victims"]}
    for pid in gs["player_colors"]:
        if pid in touched:
            continue
        ws = conns.get(pid)
        if ws:
            await _send_ws(ws, {
                "type": "tetris_leaderboard",
                "leaderboard": leaderboard,
            })

    if result["game_over"]:
        await _broadcast(code, {"type": "game_over", **result["game_over"]})


async def _broadcast_tetris_start(code: str, room: dict, gs: dict):
    """逐人下发开局状态（各玩各的盘，只给自己的盘面与方块）。"""
    conns = _connections.get(code, {})
    for pid in gs["player_colors"]:
        ws = conns.get(pid)
        if ws:
            await _send_ws(ws, {
                "type": "game_start",
                "game": {**tetris_game_to_sync(gs, pid),
                         **({"challenge": rm.challenge_info(room)} if room.get("challenge_date") else {})},
            })


async def _broadcast_2048_start(code: str, room: dict, gs: dict):
    """Send individual game_start for 2048 (each player sees own board)."""
    for pid in gs["player_colors"]:
        conns = _connections.get(code, {})
        ws = conns.get(pid)
        if ws:
            sync_game = g2048_game_to_sync(gs, pid)
            if room.get("challenge_date"):
                sync_game["challenge"] = rm.challenge_info(room)
            await _send_ws(ws, {
                "type": "game_start",
                "game": sync_game,
            })


#: v1.15 之前那五条「选设置」的消息。留着只为给老客户端回一句人话，下一版删除。
RETIRED_SETTING_MSGS = frozenset({
    "mine_pick", "stasis_pick_map", "battleship_pick_size",
    "luzhanqi_pick", "uno_pick",
})


async def _handle_room_setting(code: str, user_id: int, data: dict):
    """**房主在等待大厅里改一条房间级设置**（v1.15 统一入口）。

    在这之前是五个 handler，每个都重复「类型预检 → try/except → 广播 lobby」三段式。
    现在校验全在 `rm.set_room_setting` 里（房间在不在、是不是房主、是不是等待中、
    这个房间有没有这项设置、取值合不合法），这里只把 `ValueError` 变成一条 error。

    改完**必须广播一次 `lobby` 给全房** —— 房间级设置只回给房主的话，别人看到的
    还是旧值。

    `value` **刻意不做类型预检**：`None` / 字符串 / 布尔冒充数字，都会在
    `room_settings.coerce` 里变成一句能看懂的中文错误，不会静默写成默认值。
    """
    key = data.get("key")
    if not isinstance(key, str):
        await _send_error(code, user_id, "缺少设置项名称")
        return
    try:
        rm.set_room_setting(code, user_id, key, data.get("value"))
    except ValueError as e:
        await _send_error(code, user_id, str(e))
        return
    room = rm.get_room(code)
    if room:
        await _broadcast(code, {"type": "lobby", "room": rm.room_to_dict(room)})


async def _luzhanqi_send_view(code: str, room: dict, gs: dict,
                              msg_type: str, only_user: int | None = None):
    """把（逐人裁剪过的）对局视图发给房里的真人。

    **布阵阶段对手的棋子身份也不能下发** —— 暗棋自不必说，明棋也是「各自摆好、
    摆完同时亮出」，边摆边被人看着反而怪。

    `msg_type` 必须区分：进对局屏那一次是 `game_start`（客户端**靠它导航到对局页**，
    发成别的消息，加入方根本不会跳过去），之后改阵型才是 `luzhanqi_setup`。
    """
    for pid, color in gs["player_colors"].items():
        if only_user is not None and pid != only_user:
            continue
        ws = _connections.get(code, {}).get(pid)
        if not ws:
            continue
        await _send_ws(ws, {"type": msg_type, "game": _timed_view(room, pid, luzhanqi_view_for(gs, color))})


async def _luzhanqi_broadcast_begin(code: str, room: dict, gs: dict):
    """双方都确认布阵 → 开打。**逐人下发**：暗棋下两份视图不一样。"""
    for pid, color in gs["player_colors"].items():
        ws = _connections.get(code, {}).get(pid)
        if not ws:
            continue
        await _send_ws(ws, {"type": "luzhanqi_begin", "game": _timed_view(room, pid, luzhanqi_view_for(gs, color))})
    _maybe_schedule_bot_turn(code, room, gs)


async def _handle_luzhanqi_setup(code: str, user_id: int, data: dict):
    """布阵阶段的四个动作：swap / random / preset / confirm（校验全在 room_manager 里）。"""
    result = rm.luzhanqi_setup(code, user_id, str(data.get("action") or ""),
                               data.get("a"), data.get("b"), data.get("name"))
    if not result["ok"]:
        await _send_error(code, user_id, result["error"])
        return
    room = rm.get_room(code)
    if not room or not room.get("game_state"):
        return
    gs = room["game_state"]
    # 布局只回给本人（对手看不到你摆了什么）
    await _luzhanqi_send_view(code, room, gs, "luzhanqi_setup", only_user=user_id)
    # 「我已确认」要让对手看见（双方都确认才开打）
    await _broadcast(code, {
        "type": "luzhanqi_ready",
        "ready": {c: bool(v) for c, v in gs.get("ready", {}).items()},
        "phase": gs.get("phase"),
    })
    if gs.get("phase") == "playing":
        await _luzhanqi_broadcast_begin(code, room, gs)


async def _broadcast_luzhanqi_move(code: str, room: dict, move: dict):
    """走子广播 —— **必须逐人下发**：暗棋下战报里的身份按收件人裁剪，
    合法着法也只算收件人自己的（「某位置有子可动」本身就是情报）。"""
    gs = room["game_state"]
    for pid, color in gs["player_colors"].items():
        ws = _connections.get(code, {}).get(pid)
        if not ws:
            continue
        await _send_ws(ws, {
            "type": "move",
            "from": move["from"],
            "to": move["to"],
            "by": move["by"],
            "next": move["next"],
            "flag_revealed": move["flag_revealed"],
            "newly_revealed": move.get("newly_revealed") or [],
            "battle": luzhanqi_mask_battle(move["battle"], color,
                                           gs.get("mode", "open"), gs.get("reveal", True)),
            "legal": lzq.legal_payload(gs, color),
        })


async def _handle_luzhanqi_move(code: str, user_id: int, data: dict):
    from_x, from_y = data.get("from_x"), data.get("from_y")
    to_x, to_y = data.get("to_x"), data.get("to_y")
    if None in (from_x, from_y, to_x, to_y):
        return                                  # 缺字段：静默丢弃（同象棋）
    result = rm.luzhanqi_make_move(code, user_id,
                                   (int(from_y), int(from_x)), (int(to_y), int(to_x)))
    if not result["ok"]:
        await _send_error(code, user_id, result["error"])
        return
    room = rm.get_room(code)
    if not room:
        return
    await _broadcast_luzhanqi_move(code, room, result["move"])
    if result["game_over"]:
        await _broadcast(code, {"type": "game_over", **result["game_over"]})
    else:
        _maybe_schedule_bot_turn(code, room, room["game_state"])


async def _handle_add_bot(code: str, user_id: int, data: dict | None = None):
    """Handle add_bot request from host.

    data.difficulty 对全部支持人机的游戏生效，缺省为普通。
    """
    difficulty = (data or {}).get("difficulty")
    try:
        rm.add_bot(code, user_id, difficulty, team=(data or {}).get("team"))
    except ValueError as e:
        conns = _connections.get(code, {})
        ws = conns.get(user_id)
        if ws:
            await _send_ws(ws, {"type": "error", "message": str(e)})
        return
    room = rm.get_room(code)
    if room:
        await _broadcast(code, {"type": "lobby", "room": rm.room_to_dict(room)})


async def _handle_remove_bot(code: str, user_id: int, data: dict):
    """Handle remove_bot request from host."""
    try:
        rm.remove_bot(code, user_id, data.get("bot_id"))
    except ValueError as e:
        conns = _connections.get(code, {})
        ws = conns.get(user_id)
        if ws:
            await _send_ws(ws, {"type": "error", "message": str(e)})
        return
    room = rm.get_room(code)
    if room:
        await _broadcast(code, {"type": "lobby", "room": rm.room_to_dict(room)})


# ── 等待大厅里互换座位（v1.16）────────────────────────────────


async def _handle_swap_request(code: str, user_id: int, data: dict):
    """`swap_request {target_id}`：请求与某人换座位。

    人机直接同意 → 立刻换好并广播 `lobby`，同时回一句 `swap_result`（`auto=True`）；
    真人 → 把 `swap_request` 转给对方（带发起人名字，界面据此弹窗），发起人收到
    一句「已发出请求」。**两条路都要回话** —— 不回的话界面上就是「点了没反应」。
    """
    target_id = data.get("target_id")
    if not isinstance(target_id, int):
        await _send_error(code, user_id, "换位请求缺少目标")
        return
    try:
        result = rm.request_swap(code, user_id, target_id)
    except ValueError as e:
        await _send_error(code, user_id, str(e))
        return
    if result["auto"]:
        room = rm.get_room(code)
        if room:
            await _broadcast(code, {"type": "lobby", "room": rm.room_to_dict(room)})
        await _send_to(code, user_id, {
            "type": "swap_result", "ok": True, "accepted": True, "auto": True,
            "message": f"已和人机「{result['target']}」交换位置",
        })
        return
    room = rm.get_room(code)
    name = next((rm.player_name(p) for p in (room or {}).get("players", [])
                 if p["id"] == user_id), "")
    await _send_to(code, target_id, {
        "type": "swap_request", "from_id": user_id, "from_name": name,
    })
    await _send_to(code, user_id, {
        "type": "swap_result", "ok": True, "accepted": None, "auto": False,
        "message": f"已向「{result['target']}」发出换位请求，等对方同意",
    })


async def _handle_swap_respond(code: str, user_id: int, data: dict):
    """`swap_respond {from_id, accept}`：被请求方答复。"""
    from_id = data.get("from_id")
    if not isinstance(from_id, int):
        await _send_error(code, user_id, "换位答复缺少对象")
        return
    accept = bool(data.get("accept"))
    try:
        rm.respond_swap(code, user_id, from_id, accept)
    except ValueError as e:
        await _send_error(code, user_id, str(e))
        return
    room = rm.get_room(code)
    if accept and room:
        await _broadcast(code, {"type": "lobby", "room": rm.room_to_dict(room)})
    # 答复只回给发起人：他自己那边要看到「同意/拒绝」的结果（同意的话 `lobby`
    # 已经把新座位顺序带过去了，这句是给人看的确认）
    await _send_to(code, from_id, {
        "type": "swap_result", "ok": True, "accepted": accept, "auto": False,
        "message": "对方同意了换位，位置已经调换" if accept else "对方拒绝了换位请求",
    })


# ── Bot helpers ───────────────────────────────────────────────


def _is_bot(room: dict, user_id: int) -> bool:
    """Check if a player is a bot."""
    for p in room["players"]:
        if p["id"] == user_id:
            return p.get("is_bot", False)
    return False


def _find_bot_in_room(room: dict) -> dict | None:
    """Find the bot player in a room, if any."""
    for p in room["players"]:
        if p.get("is_bot"):
            return p
    return None


async def _broadcast_battleship_start(code: str, room: dict, gs: dict):
    """Send individual game_start for battleship (each player sees own view)."""
    for pid in gs["player_colors"]:
        conns = _connections.get(code, {})
        ws = conns.get(pid)
        if ws:
            sync_game = bs_game_to_sync(gs, pid)
            await _send_ws(ws, {
                "type": "game_start",
                "game": sync_game,
            })


# ── UNO ──────────────────────────────────────────────────────


async def _broadcast_uno_start(code: str, room: dict, gs: dict):
    """开局：逐人下发（**本人拿到自己的手牌**，别人的一张都不给）。"""
    conns = _connections.get(code, {})
    for pid in gs["player_colors"]:
        ws = conns.get(pid)
        if ws:
            await _send_ws(ws, {
                "type": "game_start",
                "game": uno_game_to_sync(gs, pid),
            })
    _maybe_schedule_bot_turn(code, room, gs)


async def _send_uno_state(code: str, room: dict):
    """逐人下发权威状态。

    **手牌私有是这局的核心不变量**：`uno_game_to_sync` 只把本人的手牌发出来，
    其余人只有张数（真实牌局里你也只看得到对手手里几张牌）。客户端渲染一律以
    这份状态为准——本地不做任何规则推算。
    """
    gs = room["game_state"]
    conns = _connections.get(code, {})
    for pid in gs["player_colors"]:
        ws = conns.get(pid)
        if ws:
            await _send_ws(ws, {
                "type": "uno_state",
                **uno_game_to_sync(gs, pid),
            })


async def _uno_event(code: str, kind: str, seat: int | None = None, **fields):
    """公开事件广播：谁做了什么。

    拆成「公开事件 + 逐人状态」两条消息，是因为客户端需要两样东西：动效/提示条
    要知道**刚刚发生了什么**（出的是哪张牌、罚了几张、谁被跳过），而手牌只有本人
    能看。事件里一律不含别人的手牌。
    """
    await _broadcast(code, {"type": "uno_event", "kind": kind, "seat": seat, **fields})


async def _broadcast_uno_game_over(code: str, room: dict):
    """终局广播：带排名与每人剩余手牌点数（结算弹窗要用点数解释名次）。"""
    gs = room["game_state"]
    snap = uno_snapshot(gs)
    await _broadcast(code, {
        "type": "game_over",
        "game": "uno",
        "reason": snap["reason"],
        "winner": snap["winner"],
        # 组队档的胜负是**队伍**：结算文案要说「你和 XX 赢了」，只给一个座位号
        # 会让队友看起来像输家（同 `compute_ranking` 那条）
        "winner_team": snap.get("winner_team"),
        "seat_teams": snap.get("seat_teams"),
        "emptied": snap.get("emptied"),
        "ranking": room.get("_uno_ranking", []),
        "points": snap["points"],
        "series": gs.get("series"),
        "seat_uids": snap["seat_uids"],
    })


async def _maybe_autopass_uno(code: str, room: dict) -> bool:
    """轮到已断线的玩家时，替他自动摸牌过牌。

    不这么做的话，回合制牌局会被一个掉线的人卡满 120s 保座超时。
    `rm.uno_should_autopass` 里带着**全员断线就停手**的护栏——否则回合会在几个
    断线座位之间无限自转（每圈自动摸牌过牌 → 忙循环，还会把牌堆摸空）。
    """
    gs = room.get("game_state") or {}
    acted: list[int] = []
    # 最多转一圈：每个座位至多被代打一次
    for _ in range(len(room["players"])):
        if gs.get("finished") or not rm.uno_should_autopass(room):
            break
        seat = gs["turn"]
        uid = gs["seat_uids"][seat]
        result = rm.uno_autopass_action(code, uid)
        if not result.get("ok"):
            break
        acted.append(seat)
        await _uno_event(code, "autopass", seat,
                         drawn=len(result.get("drawn") or []),
                         penalty=result.get("penalty"),
                         takeover=result.get("takeover"))
        if result.get("game_over"):
            break
    if not acted:
        return False
    await _send_uno_state(code, room)
    if gs.get("finished"):
        await _broadcast_uno_game_over(code, room)
    return True


async def _send_uno_error(code: str, user_id: int, message: str | None):
    """只回给动作发起者（非法出牌不该打扰整桌）。"""
    if not message:
        return
    ws = _connections.get(code, {}).get(user_id)
    if ws:
        await _send_ws(ws, {"type": "error", "message": message})


async def _handle_uno_play(code: str, user_id: int, data: dict):
    """出牌。`jump` 是抢出、`target` 是 7 换手的对象 —— 校验全在引擎里。

    **抢输的人必须收到一条能看懂的 error**（`_send_uno_error`），不能静默：
    抢出是竞态的，同一张牌可能好几个人都有，先到先得。
    """
    card = data.get("card")
    if not isinstance(card, str):
        return
    color = data.get("color")
    result = rm.uno_play_action(code, user_id, card, color,
                                jump=bool(data.get("jump")),
                                target=data.get("target"))
    if not result.get("ok"):
        await _send_uno_error(code, user_id, result.get("error"))
        return
    room = rm.get_room(code)
    await _uno_event(code, "play", result["seat"],
                     card=result["card"], color=result["color"],
                     effect=result["effect"], skipped=result["skipped"],
                     pending_draw=result["pending_draw"],
                     target=result.get("target"), jump=result.get("jump"),
                     takeover=result.get("takeover"))
    await _send_uno_state(code, room)
    if result.get("game_over"):
        await _broadcast_uno_game_over(code, room)
        return
    await _after_uno_turn(code, room)


async def _handle_uno_draw(code: str, user_id: int):
    result = rm.uno_draw_action(code, user_id)
    if not result.get("ok"):
        await _send_uno_error(code, user_id, result.get("error"))
        return
    room = rm.get_room(code)
    seat = rm._get_player_seat(room, user_id)
    await _uno_event(code, "draw", seat,
                     drawn=len(result.get("drawn") or []),
                     penalty=result.get("penalty"),
                     kept_turn=result.get("kept_turn"),
                     # 摸牌是 TAGGING BACK IN 最常触发的时机（「队友只要摸到牌就
                     # 分他一半」）—— 不带上它，界面上就会看到张数莫名跳变
                     takeover=result.get("takeover"))
    await _send_uno_state(code, room)
    if result.get("game_over"):
        await _broadcast_uno_game_over(code, room)
        return
    # 摸到能出的牌时本人还握着回合，等他自己出或过牌——不能替他推进
    if result.get("kept_turn"):
        return
    await _after_uno_turn(code, room)


async def _handle_uno_pass(code: str, user_id: int):
    result = rm.uno_pass_action(code, user_id)
    if not result.get("ok"):
        await _send_uno_error(code, user_id, result.get("error"))
        return
    room = rm.get_room(code)
    await _uno_event(code, "pass", rm._get_player_seat(room, user_id))
    await _send_uno_state(code, room)
    await _after_uno_turn(code, room)


async def _handle_uno_roulette(code: str, user_id: int, data: dict):
    """颜色轮盘点名。校验（是不是该你点、颜色合不合法）全在引擎里。"""
    color = data.get("color")
    if not isinstance(color, str):
        return
    result = rm.uno_roulette_action(code, user_id, color)
    if not result.get("ok"):
        await _send_uno_error(code, user_id, result.get("error"))
        return
    room = rm.get_room(code)
    await _uno_event(code, "roulette", result["seat"], color=result["color"],
                     drawn=len(result.get("drawn") or []))
    await _send_uno_state(code, room)
    if result.get("game_over"):
        await _broadcast_uno_game_over(code, room)
        return
    await _after_uno_turn(code, room)


async def _handle_uno_arbitration(code: str, user_id: int, kind: str, target=None):
    result = rm.uno_arbitration_action(code, user_id, kind, target)
    if not result.get("ok"):
        await _send_uno_error(code, user_id, result.get("error"))
        return
    room = rm.get_room(code)
    fields = {key: result[key] for key in ("success", "offender", "penalty_seat", "penalty", "target")
              if key in result}
    await _uno_event(code, kind, rm._get_player_seat(room, user_id), **fields)
    await _send_uno_state(code, room)
    if result.get("game_over"):
        await _broadcast_uno_game_over(code, room)
    else:
        await _after_uno_turn(code, room)


async def _handle_uno_call(code: str, user_id: int, data: dict):
    """`target` 可选：组队档里替队友喊 UNO（不传则由引擎决定替谁喊）。"""
    target = data.get("target")
    result = rm.uno_call_action(code, user_id, None if target is None else int(target))
    if not result.get("ok"):
        await _send_uno_error(code, user_id, result.get("error"))
        return
    room = rm.get_room(code)
    # 事件里带的是**被喊的那个座位**（可能是队友），不是发起人
    await _uno_event(code, "uno", result.get("seat"))
    await _send_uno_state(code, room)


async def _after_uno_turn(code: str, room: dict):
    """一次回合结束后的公共收尾：替断线的人过牌、轮到人机就调度。

    **顺序不能反**：先补掉断线的座位，再看新回合是不是人机的——反过来的话，
    断线座位后刚好跟着一个人机，人机那一手会被漏掉。（v1.14 修：原来这里在
    代打成功时直接 `return`，把后面的人机调度整个跳过了，与上面那句注释正好相反。
    代打之后回合往往正落在一个**人机**身上，那一步就一直没人走。）
    """
    await _maybe_autopass_uno(code, room)
    gs = room.get("game_state") or {}
    if gs.get("finished"):
        return
    _maybe_schedule_bot_turn(code, room, gs)
    # 抢出房规：不轮到他的人机也可能能抢一手，单独排（见函数注释）
    _maybe_schedule_bot_jump_uno(code, room, gs)
    for seat, player in enumerate(room["players"]):
        if player.get("is_bot") and gs.get("uno_vulnerable"):
            if rm.uno_engine.uno_official.catch_targets(gs, seat):
                rm.schedule_bot_turn(code, player["id"])


def _maybe_schedule_bot_jump_uno(code: str, room: dict, gs: dict):
    """抢出房规下，给「手里有与牌堆顶完全相同的牌」的人机排一手抢出。

    **人机走和真人同一条延迟通道（0.8~1.2 秒）**：真人看着屏幕、需要一个反应窗口，
    人机要是零延迟地抢，这条房规就变成「只有人机在玩」。延迟一到，`_bot_uno_jump`
    会**重新校验**一次 —— 这中间牌堆顶可能已经被别人抢掉了。

    一次把**所有**够格的人机都排上：各自的 task key 是 `(code, bot_id)`，互不干扰，
    先到的抢到，后到的在 `can_jump` 上落空、自己退出。
    """
    if not (gs.get("rules") or {}).get("jump_in"):
        return
    players = room["players"]
    turn = gs.get("turn")
    for seat, uid in enumerate(gs.get("seat_uids", [])):
        if seat == turn or not (0 <= seat < len(players)):
            continue
        if not players[seat].get("is_bot"):
            continue
        if uno_jumpable_cards(gs, seat):
            rm.schedule_bot_turn(code, uid)


async def _bot_uno_turn(code: str, bot_id: int, room: dict, gs: dict):
    """UNO 人机一个回合：出牌（黑牌自己选色）/ 摸牌 / 过牌，然后喊 UNO。

    AI 只负责决策，裁决仍在引擎里（走 `rm.uno_*_action`），与象棋/飞行棋一致。
    UNO 的 AI 是贪心、无搜索，所以**不需要 `asyncio.to_thread`**。

    **不是他的回合**也照样进来（`_maybe_schedule_bot_jump_uno` 走的是同一条延迟
    通道）—— 那时只可能是抢出。
    """
    seat = rm._get_player_seat(room, bot_id)
    if seat is None or gs.get("finished"):
        return
    arbitration = uno_ai.best_arbitration(gs, seat, _bot_difficulty(room, bot_id))
    if arbitration:
        await _handle_uno_arbitration(code, bot_id, arbitration["action"], arbitration.get("target"))
        return
    if gs.get("turn") != seat:
        await _bot_uno_jump(code, bot_id, room, gs, seat)
        return
    act = uno_ai.best_action(gs, seat, _bot_difficulty(room, bot_id))
    if not act:
        return
    if act["action"] == "play":
        result = rm.uno_play_action(code, bot_id, act["card"], act.get("color"),
                                    target=act.get("target"))
    elif act["action"] == "roulette":
        result = rm.uno_roulette_action(code, bot_id, act["color"])
    elif act["action"] == "draw":
        result = rm.uno_draw_action(code, bot_id)
    else:
        result = rm.uno_pass_action(code, bot_id)
    if not result.get("ok"):
        return
    await _uno_event(code, act["action"], seat,
                     card=result.get("card"), color=result.get("color"),
                     effect=result.get("effect"), skipped=result.get("skipped"),
                     drawn=len(result.get("drawn") or []),
                     penalty=result.get("penalty"),
                     target=result.get("target"))
    await _uno_bot_maybe_call(code, room, gs, bot_id, seat)
    await _send_uno_state(code, room)
    if result.get("game_over"):
        await _broadcast_uno_game_over(code, room)
        return
    await _after_uno_turn(code, room)


async def _bot_uno_jump(code: str, bot_id: int, room: dict, gs: dict, seat: int):
    """人机抢出一张（`jump_in` 房规）。

    **必须在落地的这一刻重新校验** —— 从「排一手抢出」到「真的抢」之间隔着
    0.8~1.2 秒，牌堆顶可能已经被别人抢掉了。`uno_ai.best_jump` 只回答「想不想抢」，
    「抢不抢得到」由引擎的 `can_jump` 说了算（AI 不给裁决，同其它游戏）。
    """
    act = uno_ai.best_jump(gs, seat, _bot_difficulty(room, bot_id))
    if not act:
        return
    result = rm.uno_play_action(code, bot_id, act["card"], act.get("color"),
                                jump=True, target=act.get("target"))
    if not result.get("ok"):
        return
    await _uno_event(code, "play", seat,
                     card=result.get("card"), color=result.get("color"),
                     effect=result.get("effect"), skipped=result.get("skipped"),
                     pending_draw=result.get("pending_draw"),
                     target=result.get("target"), jump=True)
    await _uno_bot_maybe_call(code, room, gs, bot_id, seat)
    await _send_uno_state(code, room)
    if result.get("game_over"):
        await _broadcast_uno_game_over(code, room)
        return
    await _after_uno_turn(code, room)


async def _uno_bot_maybe_call(code: str, room: dict, gs: dict,
                              bot_id: int, seat: int):
    """人机只剩一张时自动喊 UNO（真人是自己点按钮）。"""
    if gs.get("finished") or not uno_can_call_uno(gs, seat):
        return
    if rm.uno_call_action(code, bot_id).get("ok"):
        await _uno_event(code, "uno", seat)


def _schedule_battleship_bots(code: str, room: dict, gs: dict):
    """Auto-place ships for any bot in a battleship game."""
    for pid, color in gs["player_colors"].items():
        if _is_bot(room, pid):
            rm.schedule_bot_placement(code, pid)


def _guandan_bot_actor(room: dict, gs: dict) -> int | None:
    if not rm._has_human_online(room):
        return None
    if gs["phase"] == "playing" and _is_bot(room, gs["current_id"]):
        return gs["current_id"]
    if gs["phase"] == "returning":
        return next((pair["to_id"] for pair in gs["exchange"]["pairs"]
                     if not pair["submitted"] and _is_bot(room, pair["to_id"])), None)
    return None


def _maybe_schedule_bot_turn(code: str, room: dict, gs: dict):
    """If it's a bot's turn, schedule the AI move."""
    if room["game"] == "battleship":
        next_color = gs["next"]
        for pid, color in gs["player_colors"].items():
            if color == next_color and _is_bot(room, pid):
                rm.schedule_bot_turn(code, pid)
                return
    elif room["game"] == "isle_pack":
        if rm._has_human_online(room):
            for pid, side in gs["player_colors"].items():
                if _is_bot(room, pid) and not gs["captains"][side]["ready"]:
                    rm.schedule_bot_turn(code, pid)
                    return
    elif room["game"] in ("gomoku", "reversi", "xiangqi", "connect4", "luzhanqi", "uttt", "color_duel"):
        next_color = gs["next"]
        for pid, color in gs["player_colors"].items():
            if color == next_color and _is_bot(room, pid):
                rm.schedule_bot_turn(code, pid)
                return
    elif room["game"] == "dots":
        next_player = gs["next"]
        next_color = "black" if next_player == DOTS_P1 else "white"
        for pid, color in gs["player_colors"].items():
            if color == next_color and _is_bot(room, pid):
                rm.schedule_bot_turn(code, pid)
                return
    elif room["game"] == "ludo":
        # 飞行棋座位号即 room.players 下标，与 gs["current_seat"] 同源
        seat = gs["current_seat"]
        players = room["players"]
        if 0 <= seat < len(players) and players[seat].get("is_bot"):
            rm.schedule_bot_turn(code, players[seat]["id"])
    elif room["game"] == "uno":
        # UNO 同理：座位号 = room.players 下标 = gs["turn"]
        seat = gs.get("turn")
        players = room["players"]
        if seat is not None and 0 <= seat < len(players) and players[seat].get("is_bot"):
            rm.schedule_bot_turn(code, players[seat]["id"])
    elif room["game"] == "doudizhu":
        uid = gs["current_id"]
        if uid is not None and _is_bot(room, uid) and rm._has_human_online(room):
            rm.schedule_bot_turn(code, uid)
    elif room["game"] == "guandan" and (uid := _guandan_bot_actor(room, gs)) is not None:
        rm.schedule_bot_turn(code, uid)


# ── Bot AI callbacks ─────────────────────────────────────────


async def _isle_pack_bot(room, bot_id, gs):
    """只给 AI 本座视图。每次离开线程池都须再次核对房间、局次和版本。"""
    code, number = room["code"], gs["number"]
    side = gs["player_colors"].get(bot_id)
    if side is None or not _is_bot(room, bot_id):
        return
    difficulty = _bot_difficulty(room, bot_id)
    rng = random.SystemRandom()

    def active():
        return (rm.get_room(code) is room and room.get("game_state") is gs and room["status"] == "playing"
                and gs["number"] == number and not gs["winner"] and not gs["captains"][side]["ready"]
                and rm._has_human_online(room))

    # 正常一轮只需数次。即使以后新增的评估策略循环，也不会让房间空等。
    for turn in range(49):
        if not active():
            return
        view = isle_pack.view(gs, bot_id, book=False)
        action = await asyncio.to_thread(isle_pack_ai.choose, view, difficulty, rng)
        if not active() or view["revision"] != gs["captains"][side]["revision"]:
            return
        if not action or turn >= 47:
            action = next(m for m in view["legal"] if m["op"] in ("ready", "recruit"))
        result = rm.isle_pack_action(room, bot_id, dict(action, revision=view["revision"], match_id=view["match_id"]))
        if result != "private":
            _send_private_duel(room, battle=result == "battle")
            return


async def _bot_do_turn(code: str, bot_id: int):
    """AI callback: compute and execute a bot move."""
    room = rm.get_room(code)
    if not room or room["status"] != "playing":
        return
    gs = room["game_state"]
    if gs.get("winner") or gs.get("finished"):
        return
    if room["game"] == "gomoku":
        await _bot_gomoku_move(code, bot_id, room, gs)
    elif room["game"] == "reversi":
        await _bot_reversi_move(code, bot_id, room, gs)
    elif room["game"] == "battleship":
        await _bot_battleship_fire(code, bot_id, room, gs)
    elif room["game"] == "dots":
        await _bot_dots_move(code, bot_id, room, gs)
    elif room["game"] == "ludo":
        await _bot_ludo_turn(code, bot_id, room, gs)
    elif room["game"] == "xiangqi":
        await _bot_xiangqi_move(code, bot_id, room, gs)
    elif room["game"] == "connect4":
        await _bot_connect4_move(code, bot_id, room, gs)
    elif room["game"] == "isle_pack":
        await _isle_pack_bot(room, bot_id, gs)
    elif room["game"] == "color_duel":
        view = color_duel.view(gs, bot_id)
        if not view["legal"]:
            return
        choice = await asyncio.to_thread(color_duel_ai.choose, view, _bot_difficulty(room, bot_id), random.SystemRandom())
        if rm.get_room(code) is room and room["game_state"] is gs and not gs["winner"]:
            _duel_action(room, bot_id, dict(op="call", color=choice, match_id=view["match_id"],
                                            revision=view["revision"]))
    elif room["game"] == "uttt":
        await _bot_uttt_move(code, bot_id, room, gs)
    elif room["game"] == "luzhanqi":
        await _bot_luzhanqi_move(code, bot_id, room, gs)
    elif room["game"] == "uno":
        await _bot_uno_turn(code, bot_id, room, gs)
    elif room["game"] == "doudizhu" and gs["current_id"] == bot_id and rm._has_human_online(room):
        view = doudizhu.view_for(gs, bot_id)
        action = doudizhu_ai.decide(view, bot_id, _bot_difficulty(room, bot_id))
        await _handle_doudizhu_action(code, room, bot_id, {
            **action, "match_id": view["match_id"], "revision": view["revision"],
        })
    elif room["game"] == "guandan" and bot_id == _guandan_bot_actor(room, gs):
        view = guandan.view_for(gs, bot_id)
        action = guandan_ai.decide(view, bot_id, _bot_difficulty(room, bot_id))
        if action is not None:
            await _handle_guandan_action(code, room, bot_id, {
                **action, "match_id": view["match_id"], "revision": view["revision"], "deal": view["deal"],
            })


def _bot_search_current(code: str, room: dict, gs: dict, next_player, ply: int) -> bool:
    """A threaded search must never apply to a replaced, finished or advanced game."""
    return (rm.get_room(code) is room and room["status"] == "playing"
            and room.get("game_state") is gs and not gs.get("winner")
            and not gs.get("finished") and gs.get("next") == next_player
            and len(gs["moves"]) == ply)


async def _bot_gomoku_move(code: str, bot_id: int, room: dict, gs: dict):
    """Execute a gomoku AI move for the bot."""
    color = gs["player_colors"].get(bot_id)
    if not color or gs["next"] != color:
        return
    stone = GOMOKU_BLACK if color == "black" else GOMOKU_WHITE
    ply = len(gs["moves"])
    move = await asyncio.to_thread(gomoku_ai.best_move, deepcopy(gs["board"]), stone,
                                   _bot_difficulty(room, bot_id), forbidden=gs.get("forbidden", False))
    if not await _time_guard(code):
        return
    if move is None or not _bot_search_current(code, room, gs, color, ply):
        return
    x, y = move
    result = rm.make_move(code, bot_id, x, y)
    if not result["ok"]:
        return
    await _broadcast(code, {"type": "move", **result["move"]})
    if result["game_over"]:
        await _broadcast(code, {"type": "game_over", **result["game_over"]})
    else:
        _maybe_schedule_bot_turn(code, room, gs)


async def _bot_reversi_move(code: str, bot_id: int, room: dict, gs: dict):
    """Execute a reversi AI move for the bot."""
    color = gs["player_colors"].get(bot_id)
    if not color or gs["next"] != color:
        return
    stone = REVERSI_BLACK if color == "black" else REVERSI_WHITE
    ply = len(gs["moves"])
    move = await asyncio.to_thread(reversi_ai.best_move, deepcopy(gs["board"]), stone,
                                   _bot_difficulty(room, bot_id))
    if not await _time_guard(code):
        return
    if not _bot_search_current(code, room, gs, color, ply):
        return
    if move is None:
        # No legal moves: auto-pass (handled by reversi_make_move)
        # Just advance turn to opponent
        from app.game.reversi import get_legal_moves
        legal = get_legal_moves(gs["board"], stone)
        if not legal:
            gs["pass_count"] = gs.get("pass_count", 0) + 1
            opp_color = "white" if color == "black" else "black"
            gs["next"] = opp_color
            rm._touch_activity(room)
            await _broadcast(code, {"type": "pass", "color": color})
            _maybe_schedule_bot_turn(code, room, gs)
        return
    x, y = move
    result = rm.reversi_make_move(code, bot_id, x, y)
    if not result["ok"]:
        return
    await _broadcast(code, {"type": "move", **result["move"]})
    if result.get("pass"):
        await _broadcast(code, {"type": "pass", **result["pass"]})
    if result["game_over"]:
        await _broadcast(code, {"type": "game_over", **result["game_over"]})
    else:
        _maybe_schedule_bot_turn(code, room, gs)


async def _bot_xiangqi_move(code: str, bot_id: int, room: dict, gs: dict):
    """Execute a xiangqi AI move for the bot.

    搜索要跑 0.5~1 秒，**必须丢进线程池**——直接 await 会把整个事件循环（这个进程
    里所有房间的 WS）卡住。盘面也复制一份再进去：AI 搜索途中会临时改写棋盘
    （走子 → 评估 → 撤销），和事件循环里正在读同一份 board 的其它协程会打架。
    """
    color = gs["player_colors"].get(bot_id)
    if not color or gs["next"] != color:
        return
    game_copy = deepcopy(gs)
    board_copy = game_copy["board"]
    ply = len(gs["moves"])
    revision = gs.get("revision", 0)
    move = await asyncio.to_thread(xiangqi_ai.best_move, board_copy, color,
                                   difficulty=_bot_difficulty(room, bot_id), game=game_copy)
    if not await _time_guard(code):
        return
    if (move is None or gs.get("revision", 0) != revision
            or not _bot_search_current(code, room, gs, color, ply)):
        return
    frm, to = move
    result = rm.xiangqi_make_move(code, bot_id, frm, to)
    if not result["ok"]:
        return
    await _broadcast(code, {"type": "move", **result["move"]})
    if result["game_over"]:
        await _broadcast(code, {"type": "game_over", **result["game_over"]})
    else:
        _maybe_schedule_bot_turn(code, room, gs)


async def _bot_luzhanqi_move(code: str, bot_id: int, room: dict, gs: dict):
    """军棋人机走子。

    与象棋同一条纪律：**必须丢进线程池**（评估 + 威胁检查是同步计算，直接 await
    会卡住整个事件循环），而且**只把逐人裁剪过的视图交给 AI** —— 暗棋下它同样
    看不见对手的棋子身份，和真人拿到的信息一模一样。
    """
    color = gs["player_colors"].get(bot_id)
    if not color or gs["next"] != color or gs.get("phase") != "playing":
        return
    view = luzhanqi_view_for(gs, color)
    ply = len(gs["moves"])
    move = await asyncio.to_thread(luzhanqi_ai.best_move, deepcopy(view),
                                   difficulty=_bot_difficulty(room, bot_id))
    if move is None or not _bot_search_current(code, room, gs, color, ply):
        return
    result = rm.luzhanqi_make_move(code, bot_id, move[0], move[1])
    if not result["ok"]:
        return
    await _broadcast_luzhanqi_move(code, room, result["move"])
    if result["game_over"]:
        await _broadcast(code, {"type": "game_over", **result["game_over"]})
    else:
        _maybe_schedule_bot_turn(code, room, gs)


async def _bot_uttt_move(code: str, bot_id: int, room: dict, gs: dict):
    color = gs["player_colors"].get(bot_id)
    if not color or gs["next"] != color or gs.get("winner"):
        return
    revision = gs["revision"]
    difficulty = next((p.get("ai_difficulty") for p in room["players"] if p["id"] == bot_id), "normal")
    view = deepcopy(uttt.game_to_sync(gs, bot_id))
    move = await asyncio.to_thread(uttt_ai.best_move, view, difficulty)
    current = rm.get_room(code)
    if (move is None or current is not room or room["status"] != "playing"
            or room.get("game_state") is not gs or gs["revision"] != revision or gs["next"] != color):
        return
    await _handle_uttt_move(code, bot_id, {"board": move[0], "cell": move[1], "revision": revision})


async def _bot_connect4_move(code: str, bot_id: int, room: dict, gs: dict):
    """Execute a Connect Four AI move for the bot.

    和象棋 AI 同理：搜索最长 0.5 秒，**必须丢进线程池**——直接 await 会把这个
    进程里所有房间的事件循环卡住。盘面复制一份再进去（搜索途中会原地落子/撤销）。
    """
    color = gs["player_colors"].get(bot_id)
    if not color or gs["next"] != color:
        return
    stone = C4_BLACK if color == "black" else C4_WHITE
    board_copy = [row[:] for row in gs["board"]]
    ply = len(gs["moves"])
    if gs.get("popout"):
        action = await asyncio.to_thread(connect4_ai.best_action, board_copy, stone, True,
                                         difficulty=_bot_difficulty(room, bot_id))
    else:
        col = await asyncio.to_thread(connect4_ai.best_move, board_copy, stone,
                                      difficulty=_bot_difficulty(room, bot_id))
        action = None if col is None else {"action": "drop", "col": col}
    if action is None or not _bot_search_current(code, room, gs, color, ply):
        return
    result = rm.connect4_make_move(code, bot_id, action["col"], action["action"])
    if not result["ok"]:
        return
    await _broadcast(code, {"type": "move", **result["move"]})
    if result["game_over"]:
        await _broadcast(code, {"type": "game_over", **result["game_over"]})
    else:
        _maybe_schedule_bot_turn(code, room, gs)


async def _bot_dots_move(code: str, bot_id: int, room: dict, gs: dict):
    """Execute a dots AI move for the bot."""
    color = gs["player_colors"].get(bot_id)
    if not color:
        return
    player_num = DOTS_P1 if color == "black" else DOTS_P2
    if gs["next"] != player_num:
        return
    ply = len(gs["moves"])
    move = await asyncio.to_thread(dots_ai.best_move, deepcopy(gs),
                                   _bot_difficulty(room, bot_id))
    if move is None or not _bot_search_current(code, room, gs, player_num, ply):
        return
    orient, y, x = move
    result = rm.dots_make_move(code, bot_id, orient, y, x)
    if not result["ok"]:
        return
    await _broadcast(code, {"type": "move", **result["move"]})
    if result["game_over"]:
        await _broadcast(code, {"type": "game_over", **result["game_over"]})
    else:
        _maybe_schedule_bot_turn(code, room, gs)


async def _bot_ludo_turn(code: str, bot_id: int, room: dict, gs: dict):
    """飞行棋人机一个完整回合：掷骰 → 选子走 → （掷 6 加手则继续）。"""
    seat = rm._get_player_seat(room, bot_id)
    if seat is None or gs["current_seat"] != seat:
        return
    if gs["phase"] == "roll":
        result = rm.ludo_roll_action(code, bot_id)
        if not result["ok"]:
            return
        bot_roll = {
            "type": "dice_rolled",
            "seat": seat,
            "dice": result["dice"],
            "movable": result["movable"],
            "extra_turn": result["extra_turn"],
            "penalty": result["penalty"],
            "current_seat": gs["current_seat"],
        }
        if result["penalty"]:
            # 与真人路径一致：惩罚把飞机清回基地，要带上最新位置
            bot_roll["pieces"] = list(gs["players"][seat]["pieces"])
        await _broadcast(code, bot_roll)
        if result.get("game_over"):
            await _broadcast(code, {
                "type": "game_over",
                "reason": result["game_over"]["reason"],
                "ranking": result["game_over"].get("ranking", []),
            "winner_team": result["game_over"].get("winner_team"),
            })
            return
        if gs["phase"] != "move":
            # 无可动飞机 / 三连六惩罚 → 回合已移交（或仍在自己手里但只能重掷）
            _maybe_schedule_bot_turn(code, room, gs)
            return
    piece_id = ludo_ai.best_move(gs, _bot_difficulty(room, bot_id))
    if piece_id is None:
        return
    result = rm.ludo_move_action(code, bot_id, piece_id)
    if not result["ok"]:
        return
    await _broadcast(code, {
        "type": "piece_moved",
        "seat": result["seat"],
        "piece_id": result["piece_id"],
        "old_progress": result["old_progress"],
        "new_progress": result["new_progress"],
        "dice": result["dice"],
        # 与真人路径保持同一份载荷（人机走子要让所有人看到同样的跳/飞动画）
        "path": result["path"],
        "segments": result["segments"],
        "captures": result["captures"],
        "finished": result["finished"],
        "extra_turn": result["extra_turn"],
        "current_seat": gs["current_seat"],
    })
    if result.get("game_over"):
        await _broadcast(code, {
            "type": "game_over",
            "reason": result["game_over"]["reason"],
            "ranking": result["game_over"].get("ranking", []),
            "winner_team": result["game_over"].get("winner_team"),
        })
    else:
        # 掷 6 加手时 current_seat 未变，会再次调度到自己
        _maybe_schedule_bot_turn(code, room, gs)


def _bot_difficulty(room: dict, bot_id: int) -> str:
    """Bot's AI tier, stored per-player so a room can host bots of mixed skill."""
    for p in room["players"]:
        if p["id"] == bot_id:
            return normalize_difficulty(p.get("ai_difficulty"))
    return "normal"


async def _bot_battleship_fire(code: str, bot_id: int, room: dict, gs: dict):
    """Execute a battleship AI action for the bot (先看要不要用武器，否则开炮)."""
    color = gs["player_colors"].get(bot_id)
    if not color or gs["next"] != color or gs["phase"] != "battle":
        return
    opp_id = next((p["id"] for p in room["players"] if p["id"] != bot_id), None)
    if opp_id is None:
        return
    attack_board = gs["attack_boards"][opp_id]
    opp_board = gs["boards"][opp_id]
    # 自己还有哪些武器可用（未用过 + 携带舰还在水面）
    used = gs["weapons_used"].get(bot_id, [])
    own_board = gs["boards"][bot_id]
    own_attack = gs["attack_boards"][bot_id]
    available = {
        w: bool(sid) and w not in used
        and bs_ship_afloat(own_board, own_attack, sid)
        for w, sid in (gs["weapons"].get(bot_id) or {}).items()
    }
    plan = battleship_ai.weapon_plan(
        attack_board, opp_board, available, len(gs["shots"].get(bot_id, [])),
    )
    if plan:
        weapon, kwargs = plan
        result = rm.battleship_use_weapon(
            code, bot_id, weapon,
            kwargs.get("x"), kwargs.get("y"), kwargs.get("cells"),
        )
    else:
        x, y = battleship_ai.best_move(
            attack_board, opp_board, gs["placements"][opp_id],
            _bot_difficulty(room, bot_id),
        )
        result = rm.battleship_fire(code, bot_id, x, y)
    if not result["ok"]:
        return
    await _broadcast_battleship_action(code, room, bot_id, result)


async def _bot_do_placement(code: str, bot_id: int):
    """Bot auto-placement callback for battleship."""
    room = rm.get_room(code)
    if not room or room["status"] != "playing":
        return
    gs = room["game_state"]
    if gs["phase"] != "placing":
        return
    if gs["placement_ready"].get(bot_id):
        return  # 已布阵（热重启重复调度时幂等）
    # 人机布阵按**这一局那张棋盘**的舰队与尺寸（v13：尺寸是房间级设置）
    ships = bs_random_placement(
        size=gs.get("size"), no_touch=bool(gs.get("adjacent_placement")),
    )
    result = rm.battleship_set_placement(code, bot_id, ships)
    if not result["ok"]:
        return
    # Broadcast placement_ready
    await _broadcast(code, {
        "type": "placement_ready",
        "user_id": bot_id,
    })
    if result.get("battle_start"):
        await _broadcast_battleship_start(code, room, gs)


# ── 深空休眠（stasis）────────────────────────────────────────
#
# 广播分三层（频率不同，见 docs/游戏设计/深空休眠/协议.md）：
#   stasis_tick   5 Hz   会动的东西（时钟/静默体/门血/资源）—— 由 tick 循环调
#   stasis_state  离散   全量（含建筑布局），只在建造/升级/选舱室后发
#   stasis_events 立即   门破/撤退/进化/EMP 等离散事件
#
# `game_start` 与 `stasis_state` 都逐人下发：`game_to_sync` 带 your_seat/your_uid，
# 全员同一份会让客户端认不出自己（同飞行棋 your_seat、2048 your_color 的教训）。


# ── 深空休眠的逐连接发送链 ────────────────────────────────────
#
# 原来 tick 循环 `await _broadcast(...)` 逐个连接发：**只要有一个连接卡住**
# （手机切后台 / 弱网，对端不读 → 发送缓冲涨到 64KB 高水位 → `send` 卡在
# drain 上），整个房间的 tick 循环就停在那一行，所有人一起冻住，直到那条 TCP
# 超时。5 Hz × 1.5~3KB 的 tick 大约 10~40 秒就能把缓冲填满。
#
# 现在每个连接一条**发送链**（后一条等前一条发完再发），tick 循环只负责往链上
# 挂，不等任何人：
#   - 状态 / 事件 / 终局 **必达、保序**，一律排队；
#   - tick 是快照，**链上还有没发完的就丢掉这一帧**（下一帧会覆盖它）——
#     卡住的连接不再越积越多，恢复后直接拿到最新一帧。
# 链按 websocket 对象记（不按 uid）：同一个人重连换了新连接，旧链不该挡新连接。
# 正常情况下链尾早已发完，`await` 一个已完成的 task 不让出，顺序与原来逐条
# `await` 完全一致。
_send_tails: dict[int, asyncio.Task] = {}


def _pending_send(ws):
    tail = _send_tails.get(id(ws))
    return tail if tail is not None and not tail.done() else None


def _stasis_enqueue(ws, message: dict | str, droppable: bool = False) -> bool:
    """把一条消息挂到这个连接的发送链上。返回是否真的挂上了（tick 可能被丢）。"""
    key = id(ws)
    prev = _pending_send(ws)
    if droppable and prev is not None:
        return False

    async def _send():
        if prev is not None:
            try:
                await prev
            except BaseException:
                pass
        try:
            if isinstance(message, str):
                await ws.send_text(message)
            else:
                await ws.send_json(message)
        except Exception:
            pass

    task = asyncio.get_running_loop().create_task(_send())
    _send_tails[key] = task

    def _cleanup(t, key=key):
        if _send_tails.get(key) is t:
            _send_tails.pop(key, None)
    task.add_done_callback(_cleanup)
    return True


async def _send_ordered(ws, message: dict):
    """通用的单条发送：这个连接的发送链上还有没发完的（深空休眠和深渊回声会用），就
    **排到链尾**，否则照旧直接发。不这样的话「终局挂上链 → 紧接着直接发 lobby」
    会让 lobby 抢在 game_over 前面到。其余游戏从不建链，行为与原来逐字相同。"""
    if _pending_send(ws) is not None:
        _stasis_enqueue(ws, message)
        return
    await ws.send_json(message)


async def _send_ws(ws, message: dict):
    """处理器里给**某一个连接**发消息一律走这里：发失败就算了。

    对方的连接可能刚断、他那边的接收循环还没注销（`_connections` 里还挂着），
    这时 `send_json` 会抛。不吞掉的话异常顺着 `_handle_message` 冒到**正在操作
    的这个人**的接收循环里，把他踢下线 —— 而他自己的连接毫无问题。"""
    try:
        await _send_ordered(ws, message)
    except Exception:
        pass


def _stasis_send_all(code: str, message: dict, droppable: bool = False):
    for ws in list(_connections.get(code, {}).values()):
        _stasis_enqueue(ws, message, droppable)


def _harvest_action(room: dict, uid: int, data: dict):
    """移动只更新瞬时输入，设备、研究、回仓和蓄风立即确认。旧一季的操作永不跨局。"""
    gs = room["game_state"]
    if type(data.get("seed")) is not int or data["seed"] != gs["seed"]:
        raise ValueError("收获季已变化，请重新载入")
    if data["type"] == "harvest_drive":
        harvest.drive(gs, uid, data.get("dx"), data.get("dz"), data.get("seq"))
        return
    op = data.get("op")
    if op == "wind":
        harvest.activate(gs, uid)
    elif op == "buy":
        harvest.buy(gs, uid, data.get("index"), data.get("level"))
    elif op == "draft":
        harvest.draft(gs, uid, data.get("index"), data.get("revision"))
    elif op == "cook":
        harvest.cook(gs,uid,data.get("index"),data.get("revision"))
    elif op == "modify":
        harvest.modify(gs, uid, data.get("index"), data.get("level"))
    elif op == "assign":
        harvest.assign(gs, uid, data.get("index"), data.get("revision"))
    elif op == "research":
        harvest.research(gs, uid, data.get("index"), data.get("level"))
    elif op in ("invest", "seal"):
        index = data.get("index") if op == "invest" else None
        if op == "invest" and type(index) is not int:
            raise ValueError("请选择一条印记路线")
        harvest.invest(gs, uid, index, data.get("level"))
    elif op == "navigator":
        harvest.tune(gs, uid, data.get("level"))
    elif op in ("work", "dispatch"):
        land = region_world(gs.get("region", "prairie"))
        harvest.navigate(gs, uid, land, data.get("index"), follow=op == "dispatch")
    elif op == "brake":
        harvest.stop(gs, uid)
    elif op == "home":
        harvest.home(gs, uid)
    elif op != "sync":
        raise ValueError("未找到这项农场操作")
    if op != "sync":
        rm._touch_activity(room)
    connection = _connections.get(room["code"], {}).get(uid)
    if connection:
        _harvest_send(gs, connection, {}, op)


def _harvest_ack(gs, connection, data):
    """每条连接只确认已经收到的帧，旧版本不发送此包，仍按原频率接收。"""
    seed, frame = data.get("seed"), data.get("frame")
    if connection is None or type(seed) is not int or seed != gs["seed"]:
        return
    if type(frame) is not int or not 0 <= frame <= gs["frame"]:
        return
    prior, ack = getattr(connection, "_harvest_ack", (None, -1))
    if prior != seed or frame > ack:
        connection._harvest_ack = (seed, frame)


def _harvest_send(gs: dict, connection, cache: dict, op=None):
    # 每条连接的游标只在成功入队后移动。慢连接恢复时取缺失区间，超出窗口自动补全。
    if op is None and _pending_send(connection) is not None:
        return
    season, cursor = getattr(connection, "_harvest_at", (None, None))
    if season != gs["seed"] or op == "sync":
        cursor = None
    if op is None and cursor is not None:
        last, ack = getattr(connection, "_harvest_ack", (None, -1))
        # 先留出半秒以容纳传输延迟。客户端尚未刷新时最多每两秒再发一次状态。
        # 低于四秒增量保留窗，兼顾慢端恢复和连接保活。
        if last == season and cursor - ack >= harvest.HZ // 2 and gs["frame"] - cursor < 2 * harvest.HZ:
            return
    if cursor not in cache:
        message = {"type": "harvest_state", "game": harvest.snapshot(gs, cursor)}
        if op:
            message["action"] = op
        cache[cursor] = json.dumps(message, separators=(",", ":"), ensure_ascii=False)
    if _stasis_enqueue(connection, cache[cursor], droppable=op is None):
        connection._harvest_at = (gs["seed"], gs["frame"])


def send_ridge_state(room: dict, *, full=False, kind="ridge_state", droppable=False):
    gs = room["game_state"]
    view = None
    for uid, connection in list(_connections.get(room["code"], {}).items()):
        if not rm.user_in_game(room, uid) or (droppable and _pending_send(connection) is not None):
            continue
        if view is None:
            view = ridge_party.snapshot(gs, full=full)
        _stasis_enqueue(connection, {"type": kind, "game": dict(view, you=uid)}, droppable=droppable)


def send_arena_tick(room: dict):
    if room["game"] == "ridge":
        send_ridge_state(room, droppable=True)
        return
    if room["game"] == "harvest":
        cache = {}
        for uid, connection in list(_connections.get(room["code"], {}).items()):
            if rm.user_in_game(room, uid):
                _harvest_send(room["game_state"], connection, cache)
        return
    if room["game"] == "starfall":
        gs, frames = room["game_state"], {}
        for uid, ws in list(_connections.get(room["code"], {}).items()):
            if _pending_send(ws) is not None or not rm.user_in_game(room, uid):
                continue
            team = gs["players"][uid]["team"]
            if team not in frames:
                payload = {"type": "starfall_state", "game": starfall.snapshot(gs, team=team)}
                frames[team] = json.dumps(payload, separators=(",", ":"), ensure_ascii=False)
            _stasis_enqueue(ws, frames[team], droppable=True)
        return
    ready = [ws for ws in _connections.get(room["code"], {}).values() if _pending_send(ws) is None]
    if ready:
        payload = {"type": room["game"] + "_state", "game": rm.arena_engine(room).snapshot(room["game_state"])}
        encoded = json.dumps(payload, separators=(",", ":"), ensure_ascii=False)
        for ws in ready:
            _stasis_enqueue(ws, encoded, droppable=True)


def send_arena_lobby(room: dict):
    _stasis_send_all(room["code"], {"type": "lobby", "room": rm.room_to_dict(room)})


def send_arena_end(room: dict):
    gs = room["game_state"]
    if room["game"] == "ridge":
        for uid, connection in list(_connections.get(room["code"], {}).items()):
            if uid in gs["players"] and not gs["players"][uid]["departed"]:
                _stasis_enqueue(connection, {"type": "game_over", "reason": gs["reason"],
                                             "game": ridge_party.snapshot(gs, uid)})
    else:
        _stasis_send_all(room["code"], {"type": "game_over", "reason": gs["reason"], "game": rm.arena_engine(room).snapshot(gs)})
    room.pop("_lobby_after_game_over", None)
    send_arena_lobby(room)


def send_abyss_tick(room: dict):
    ready = [ws for ws in _connections.get(room["code"], {}).values() if _pending_send(ws) is None]
    if not ready:
        return
    gs = room["game_state"]
    current = abyss.snapshot(gs)
    full = json.dumps({"type": "abyss_state", "game": current}, separators=(",", ":"), ensure_ascii=False)
    # Clients explicitly opt in. Old APKs keep receiving complete states.
    encoded_deltas = {}
    for connection in ready:
        stream = getattr(connection, "_abyss_stream", None)
        previous = stream["previous"] if stream else None
        keyframe = (not previous or stream["source"] is not gs
                    or gs["frame"] - stream["keyframe"] >= 100)
        encoded = full
        if not keyframe:
            # Connections sharing a baseline reuse the same diff and JSON encoding.
            baseline = id(previous)
            if baseline not in encoded_deltas:
                delta = abyss_stream.encode(previous, current)
                encoded_deltas[baseline] = json.dumps(delta, separators=(",", ":"), ensure_ascii=False)
            if len(encoded_deltas[baseline]) < len(full):
                encoded = encoded_deltas[baseline]
        if stream is not None:
            stream.update(previous=current, source=gs)
            if encoded is full:
                stream["keyframe"] = gs["frame"]
        _stasis_enqueue(connection, encoded, droppable=True)


def send_abyss_end(room: dict):
    code = room["code"]
    gs = room["game_state"]
    _stasis_send_all(code, {"type": "game_over", "reason": gs["result"], "game": abyss.snapshot(gs)})
    room.pop("_lobby_after_game_over", None)
    _stasis_send_all(code, {"type": "lobby", "room": rm.room_to_dict(room)})


async def _broadcast_stasis_start(code: str, room: dict, gs: dict):
    conns = _connections.get(code, {})
    for pid in gs["players"]:
        ws = conns.get(pid)
        if ws:
            _stasis_enqueue(ws, {
                "type": "game_start",
                "game": stasis_engine.game_to_sync(gs, pid),
            })


async def _broadcast_stasis_state(code: str, room: dict):
    """全量状态逐人下发。**布局（建筑列表与等级）走这一层，不进 5 Hz 的 tick**。

    载荷**扁平展开**（不套 `game` 键）—— 与 `stasis_tick` 一致；只有 `game_start`
    沿用了全项目的 `msg.game` 惯例（客户端两条路都认，见协议文档）。
    """
    gs = room.get("game_state")
    if not gs:
        return
    conns = _connections.get(code, {})
    for pid in gs["players"]:
        ws = conns.get(pid)
        if ws:
            _stasis_enqueue(ws, {
                "type": "stasis_state",
                **stasis_engine.game_to_sync(gs, pid),
            })


async def broadcast_stasis_tick(code: str, room: dict):
    """每 tick 广播动态快照（5 Hz）。由 room_manager 的 tick 循环调用。"""
    gs = room.get("game_state")
    if not gs:
        return
    _stasis_send_all(code, {
        "type": "stasis_tick",
        **stasis_engine.dynamic_snapshot(gs),
    }, droppable=True)


async def broadcast_stasis_events(code: str, events: list[dict]):
    """离散事件立即广播。由 tick 循环调用。"""
    if not events:
        return
    _stasis_send_all(code, {"type": "stasis_events", "events": events})


async def broadcast_stasis_game_over(room: dict, ranking: list[dict]):
    """终局广播（tick 路径与动作/离开路径共用）。"""
    gs = room.get("game_state") or {}
    _stasis_send_all(room["code"], {
        "type": "game_over",
        "winner": gs.get("winner"),
        "reason": gs.get("reason"),
        "ranking": ranking,
    })


async def _stasis_do(code: str, user_id: int, fn) -> bool:
    """动作统一收尾：失败回 error，成功推一份全量状态（布局变了）。"""
    room = rm.get_room(code)
    if not room or room["game"] != "stasis":
        return False
    result = fn()
    if not result.get("ok"):
        await _send_error(code, user_id, result.get("error", "操作失败"))
        return False
    # 这个动作可能直接终局（最后一个人弃守 → 全灭）。终局时由 `_finish_stasis`
    # 统一广播 `game_over`（它自己幂等），否则推一份全量状态。
    if room["game_state"].get("finished"):
        await rm._finish_stasis(room)
    else:
        await _broadcast_stasis_state(code, room)
    return True


async def _handle_stasis_move(code: str, user_id: int, data: dict):
    """移动输入（5 Hz）。**回包静默**：位置真值走 `stasis_tick` 广播，
    逐条回 ack 只会把上行带宽翻倍，而客户端本来就做本地预演、不等 ack。"""
    dx, dy = data.get("dx", 0.0), data.get("dy", 0.0)
    try:
        dx, dy = float(dx), float(dy)
    except (TypeError, ValueError):
        return
    rm.stasis_move(code, user_id, dx, dy)


async def _handle_stasis_build(code: str, user_id: int, data: dict):
    # `cell` 是 **`"x,y"` 字符串**（v2 把格子从抽象下标改成坐标，见 stasis_map.py）。
    # 这里曾漏改成字符串、仍校验 `isinstance(cell, int)`，于是每一次建造都被静默
    # 拒掉、只回一条 error toast —— 界面上「点了没反应」（E2E 抓到）。
    kind, cell = data.get("kind"), data.get("cell")
    if not isinstance(kind, str) or not isinstance(cell, str):
        await _send_error(code, user_id, "建造参数不对")
        return
    await _stasis_do(code, user_id,
                     lambda: rm.stasis_build(code, user_id, kind, cell))


async def _handle_stasis_upgrade(code: str, user_id: int, data: dict):
    # `"bed"` / `"door"` / `"x,y"` —— 三种都是字符串
    target = data.get("target")
    if not isinstance(target, str):
        await _send_error(code, user_id, "升级参数不对")
        return
    await _stasis_do(code, user_id,
                     lambda: rm.stasis_upgrade(code, user_id, target))


async def _handle_stasis_demolish(code: str, user_id: int, data: dict):
    cell = data.get("cell")
    if not isinstance(cell, str):
        await _send_error(code, user_id, "拆除参数不对")
        return
    await _stasis_do(code, user_id,
                     lambda: rm.stasis_demolish(code, user_id, cell))


async def _handle_stasis_patch(code: str, user_id: int, data: dict):
    # 两种目标二选一：`target_uid`（房间门，含自己）或 `gate`（**共用闸门**，v9）。
    # 两个都给的话以 `gate` 为准 —— 客户端不会这么发，但校验得有个确定的答案。
    gate = data.get("gate")
    if gate is not None:
        if not isinstance(gate, str):
            await _send_error(code, user_id, "修补参数不对")
            return
        await _stasis_do(code, user_id,
                         lambda: rm.stasis_patch(code, user_id, None, gate))
        return
    target = data.get("target_uid")
    if target is not None and (not isinstance(target, int) or isinstance(target, bool)):
        await _send_error(code, user_id, "修补参数不对")
        return
    await _stasis_do(code, user_id,
                     lambda: rm.stasis_patch(code, user_id, target))


# ── 热重启支持 ────────────────────────────────────────────────


async def reschedule_after_restore():
    """startup 恢复房间后调用（在事件循环内跑）。

    - playing 房：轮到 bot 时重新调度 AI（海战棋按布阵进度补调度）
    - waiting 房：60s 宽限期后移除仍未重连的真人玩家（与「等待中断线即
      移出」语义一致；宽限期留给客户端 WS 自动重连），并广播大厅刷新
    """
    for room in rm.all_rooms():
        if room["status"] != "playing" or not room.get("game_state"):
            continue
        gs = room["game_state"]
        if gs.get("winner") or gs.get("finished"):
            continue
        try:
            rm.room_timing.schedule(room)
            if room["game"] == "stasis":
                # 深空休眠：tick 状态全在 game_state 里（引擎是纯函数 + 显式 dt），
                # 恢复只需要重起任务。因为用的是**游戏内时钟**而不是墙钟，
                # 恢复后时间从最后一次关键帧继续，不会跳变（最多丢 5 秒游戏时间）。
                rm._ensure_stasis_tick(room["code"])
            elif room["game"] in ("fish", "starfall", "harvest", "ridge"):
                for p in room["players"]:
                    rm.arena_engine(room).stop(gs, p["id"])
                    if p.get("is_bot"):
                        continue
                    if rm.user_in_game(room, p["id"]):
                        rm._start_dc_timer(room["code"], p["id"], asyncio.get_running_loop())
                rm._ensure_arena_tick(room)
            elif room["game"] == "abyss":
                for p in room["players"]:
                    abyss.stop(gs, p["id"])
                    if rm.user_in_game(room, p["id"]):
                        rm._start_dc_timer(room["code"], p["id"], asyncio.get_running_loop())
                rm._ensure_abyss_tick(room)
            elif room["game"] == "turtle_soup":
                turtle_soup_host.recover(room)
            elif room["game"] == "undercover":
                for p in room["players"]:
                    if not p["connected"] and rm.user_in_game(room, p["id"]):
                        rm._start_dc_timer(room["code"], p["id"], asyncio.get_running_loop())
            elif room["game"] in ("doudizhu", "guandan", "concentration", "gold_miner"):
                continue  # The first reconnect resumes disconnect grace for the other seats.
            elif room["game"] == "battleship" and gs.get("phase") == "placing":
                for pid in gs["player_colors"]:
                    if _is_bot(room, pid) and not gs["placement_ready"].get(pid):
                        rm.schedule_bot_placement(room["code"], pid)
            else:
                _maybe_schedule_bot_turn(room["code"], room, gs)
        except Exception:
            pass
    await asyncio.sleep(60)
    for room in rm.all_rooms():
        if room["status"] != "waiting":
            continue
        code = room["code"]
        stale = [
            p["id"] for p in room["players"]
            if not p.get("is_bot") and not p.get("connected")
        ]
        for pid in stale:
            rm.remove_player(code, pid)
        if stale and rm.get_room(code):
            await _broadcast(code, {
                "type": "lobby", "room": rm.room_to_dict(rm.get_room(code))
            })


# ── Register callbacks ────────────────────────────────────────


async def _flush_pending_lobby(room: dict):
    if room.pop("_lobby_after_game_over", False) and rm.get_room(room["code"]) is room:
        await _broadcast(room["code"], {"type": "lobby", "room": rm.room_to_dict(room)})


def _broadcast_lobby_after_game_end(room: dict):
    """Flush after game_over/dispatch, or after an out-of-band caller completes.

    HTTP/background/direct-rm callers may not emit game_over. Their task's done
    callback preserves the old lobby-only notification while reading the final
    membership, rather than capturing stale room_to_dict data during the save.
    """
    if room["game"] in (*_PRIVATE_DUELS, "turtle_soup", "undercover", "doudizhu", "guandan", "concentration", "fruit_bell", "gold_miner"):
        return  # The result and lobby are enqueued together for each recipient.
    room["_lobby_after_game_over"] = True
    try:
        loop = asyncio.get_running_loop()
        task = asyncio.current_task()
    except RuntimeError:
        return
    if task is not None and task not in _dispatch_tasks:
        def after_caller(_):
            if room.get("_lobby_after_game_over") and not loop.is_closed():
                loop.create_task(_flush_pending_lobby(room))
        task.add_done_callback(after_caller)


def _timed_view(room: dict, user_id: int, view: dict) -> dict:
    rm.room_timing.decorate(room, view)
    if room["game"] == "xiangqi":
        allowed, reason = rm.xiangqi_undo_permission(room, user_id)
        view.update(can_undo=allowed, undo_reason=reason)
    return view


async def _time_guard(code: str) -> bool:
    room = rm.get_room(code)
    if room is None:
        return False
    event = rm.room_timing.settle(room)
    if event:
        await _on_room_deadline(code, room, event)
    return event != "clock"


async def _on_room_deadline(code: str, room: dict, event: str):
    if rm.get_room(code) is not room:
        return
    gs = room.get("game_state") or {}
    if room["game"] == "undercover":
        undercover_bots.schedule(room, _send_undercover_update,
                                 lambda uid, message: _report_undercover_ai(room, uid, message))
    if event == "clock":
        if room["status"] != "playing":
            return
        expired = gs["clock"]["expired"]
        winner = rm._opponent_color(expired, room["game"])
        rm._set_game_over(room, winner, "timeout")
        await _broadcast(code, {"type": "game_over", "winner": winner, "reason": "timeout"})
    elif event == "setup":
        rm._touch_activity(room)
        await _broadcast(code, {"type": "setup_left", "remaining_ms": 0})
        await _luzhanqi_broadcast_begin(code, room, gs)
    elif event == "undercover":
        if rm.expire_undercover(room):
            _send_undercover_update(room)
    elif event == "concentration":
        if rm.expire_concentration(room):
            _send_concentration_update(room)
    elif event == "fruit_bell":
        if rm.expire_fruit_bell(room):
            _send_fruit_bell_update(room)
    elif event == "checkpoint" and room["status"] == "playing":
        if gs.get("clock"):
            await _broadcast(code, {"type": "clock_update", "clock": rm.room_timing.decorate(room, {})["clock"]})
        elif gs.get("phase") == "setup":
            await _broadcast(code, {"type": "setup_left", "remaining_ms": gs.get("setup_remaining_ms")})


async def _handle_xiangqi_undo(code: str, user_id: int):
    result = rm.xiangqi_undo_action(code, user_id)
    if not result["ok"]:
        await _send_error(code, user_id, result["error"])
        return
    room = rm.get_room(code)
    if room is not None:
        for pid in room["game_state"]["player_colors"]:
            await _send_to(code, pid, {"type": "xiangqi_state",
                "game": _timed_view(room, pid, xiangqi_game_to_sync(room["game_state"], pid))})


rm.room_timing.configure(rm.get_room, _on_room_deadline)


rm.set_bot_turn_callback(_bot_do_turn)
rm.set_bot_placement_callback(_bot_do_placement)
rm.add_game_end_listener(_broadcast_lobby_after_game_end)


turtle_soup_host.configure(_send_turtle_soup_update)
