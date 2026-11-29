"""Shared paid AI gateway. All games use this entry for JSON model calls.

Owner limits span games and rooms. Votes may opt into bounded concurrency.
One logical operation gets at most one request; usage is settled even if the
answer is invalid or the game has moved on.
"""

import asyncio
import json
import os
from weakref import WeakValueDictionary

import httpx

from app import ai_credits
from app.ai_pricing import MIN_START_CREDITS

BASE_URL = 'https://ark.cn-beijing.volces.com/api/plan/v3'
MODEL = 'deepseek-v4.1-flash-economy'
REASONING_EFFORT = 'low'
PAID_BOT_GAMES = frozenset({'undercover'})
ALWAYS_AI_GAMES = frozenset({'turtle_soup'})
_HOST_LOCKS = WeakValueDictionary()
_HOST_SLOTS = WeakValueDictionary()
MAX_PARALLEL_CALLS = 7


class AIResponseError(ValueError):
    """Safe diagnostic code; never contains provider content or private words."""


def uses_paid_ai(room):
    return (room['game'] in ALWAYS_AI_GAMES
            or room['game'] in PAID_BOT_GAMES and any(p.get('is_bot') for p in room['players']))


def require_game_start(room):
    if not uses_paid_ai(room):
        return
    if not configured():
        raise ValueError('AI 服务未配置 ARK_AGENT_API_KEY')
    if ai_credits.balance_units(room['host_id']) < MIN_START_CREDITS * ai_credits.UNITS:
        label = 'AI 主持对局' if room['game'] in ALWAYS_AI_GAMES else '有 AI 人机的对局'
        raise ValueError(f'{label}需要房主 AI 积分至少为 {MIN_START_CREDITS}')


def require_bot_add(room):
    if (room['game'] in PAID_BOT_GAMES
            and ai_credits.balance_units(room['host_id']) < MIN_START_CREDITS * ai_credits.UNITS):
        raise ValueError('AI积分不足')


def configured():
    return bool(os.environ.get('ARK_AGENT_API_KEY'))


def _host_lock(user_id):
    key = (asyncio.get_running_loop(), user_id)
    lock = _HOST_LOCKS.get(key)
    if lock is None:
        lock = asyncio.Lock()
        _HOST_LOCKS[key] = lock
    return lock


def _host_slots(user_id):
    key = (asyncio.get_running_loop(), user_id)
    slots = _HOST_SLOTS.get(key)
    if slots is None:
        slots = asyncio.Semaphore(MAX_PARALLEL_CALLS)
        _HOST_SLOTS[key] = slots
    return slots


async def call_json(messages, user_id, operation_id, is_current=lambda: True,
                    *, parallel=False, max_tokens=1024):
    if parallel:
        return await _call_json(messages, user_id, operation_id, is_current, max_tokens)
    async with _host_lock(user_id):
        return await _call_json(messages, user_id, operation_id, is_current, max_tokens)


async def _call_json(messages, user_id, operation_id, is_current, max_tokens):
    """Never retry a potentially billable request. Charge even if the phase expired."""
    async with _host_slots(user_id):
        if not is_current():
            return None
        key = os.environ.get('ARK_AGENT_API_KEY')
        if not key:
            raise ValueError('AI 服务未配置 ARK_AGENT_API_KEY')
        if not ai_credits.begin_call(operation_id, user_id, MODEL):
            return None
        payload = {
            'model': MODEL, 'reasoning_effort': REASONING_EFFORT, 'max_tokens': max_tokens,
            'messages': messages,
            'response_format': {'type': 'json_object'}, 'stream': False,
        }
        try:
            async with httpx.AsyncClient(timeout=20, follow_redirects=False) as client:
                response = await client.post(BASE_URL + '/chat/completions', json=payload,
                                             headers={'Authorization': 'Bearer ' + key})
                response.raise_for_status()
                result = response.json()
            # Settle before parsing: malformed and stale answers still used tokens.
            ai_credits.settle_call(operation_id, result['usage'])
        except (httpx.HTTPError, ValueError, KeyError, TypeError, asyncio.CancelledError):
            ai_credits.mark_unknown(operation_id)
            raise
        choice = result['choices'][0]
        if choice.get('finish_reason') == 'length':
            raise AIResponseError('output_truncated')
        if choice.get('finish_reason') == 'content_filter':
            raise AIResponseError('content_filtered')
        content = choice['message']['content']
        if not content:
            raise AIResponseError('empty_content')
        try:
            action = json.loads(content)
        except (ValueError, TypeError) as exc:
            raise AIResponseError('invalid_json') from exc
        if not isinstance(action, dict):
            raise AIResponseError('invalid_action_object')
        return action
