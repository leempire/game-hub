"""Pure rules and player-specific views for the word deduction game."""

from collections import Counter
from copy import deepcopy
import unicodedata


MIN_PLAYERS = 4
MAX_PLAYERS = 9
MAX_UNDERCOVER = 3
MAX_WHITEBOARDS = 2
MAX_ROUNDS = 8
CLUE_MS = 45_000
VOTE_MS = 30_000
MAX_CLUE_LENGTH = 60

WORD_CATEGORIES = {
    "food": ("饮食", (
        ("汉堡包", "肉夹馍"), ("牛奶", "豆浆"), ("包子", "饺子"), ("油条", "麻花"),
        ("面包", "蛋糕"), ("饼干", "薯片"), ("鸡蛋", "鸭蛋"), ("西瓜", "哈密瓜"),
        ("白菜", "生菜"), ("菠萝蜜", "榴莲"), ("酸菜鱼", "水煮鱼"), ("鸭脖子", "鸡翅膀"),
        ("皮蛋", "卤蛋"), ("豆腐乳", "豆腐脑"), ("麻辣烫", "火锅"), ("烤肉", "涮肉"),
        ("泡泡糖", "棒棒糖"), ("牛肉干", "猪肉脯"), ("大白兔奶糖", "金丝猴奶糖"),
        ("辣椒", "芥末"), ("铁观音", "碧螺春"), ("土豆粉", "酸辣粉"), ("麻婆豆腐", "皮蛋豆腐"),
    )),
    "everyday_items": ("生活用品", (
        ("玻璃", "镜子"), ("风扇", "空调"), ("被子", "床单"), ("纸巾", "手帕"),
        ("枕头", "抱枕"), ("手机", "座机"), ("钢笔", "中性笔"), ("近视眼镜", "隐形眼镜"),
        ("洗发露", "护发素"), ("脸盆", "水桶"), ("增高鞋", "高跟鞋"), ("热水袋", "暖宝宝"),
        ("面膜", "面具"), ("打底裤", "丝袜"), ("鸭舌帽", "遮阳帽"), ("壁纸", "贴画"),
        ("沐浴露", "沐浴盐"), ("麦克风", "扩音器"), ("洗衣粉", "皂角粉"), ("盒子", "箱子"),
        ("纸巾", "湿巾"), ("婚纱", "喜服"),
    )),
    "travel_leisure": ("出行与文娱", (
        ("公交", "地铁"), ("自行车", "电动车"), ("楼梯", "电梯"), ("过山车", "碰碰车"),
        ("吉他", "琵琶"), ("小品", "话剧"), ("电动车", "摩托车"),
        ("反弹琵琶", "乱弹棉花"), ("情歌", "情书"),
    )),
    "nature_body": ("自然与身体", (
        ("麻雀", "乌鸦"), ("眉毛", "胡须"), ("蝴蝶", "蜜蜂"), ("海豚", "海狮"),
        ("玫瑰", "月季"), ("鹅毛", "鸡毛"), ("脚趾", "手指"),
    )),
    "people_stories": ("人物与作品", (
        ("魔术师", "魔法师"), ("王菲", "那英"), ("展昭", "元芳"), ("蜘蛛侠", "蜘蛛精"),
        ("葫芦娃", "小矮人"), ("唐伯虎", "韦小宝"), ("唐老鸭", "小黄鸭"), ("童话", "神话"),
        ("丑小鸭", "灰姑娘"), ("蜘蛛侠", "蝙蝠侠"), ("金庸", "古龙"), ("包青天", "狄仁杰"),
        ("福尔摩斯", "工藤新一"),
    )),
    "life_language": ("生活与表达", (
        ("冠军", "状元"), ("端午节", "中秋节"), ("作家", "编剧"), ("保安", "保镖"),
        ("针灸", "打针"), ("年终奖", "私房钱"), ("毛绒绒", "软绵绵"), ("挠痒", "按摩"),
        ("鸡肉", "肌肉"), ("拖延症", "强迫症"), ("结婚", "订婚"), ("班主任", "辅导员"),
    )),
}


def choose_word_pair(rng, previous=None, *, categories=None):
    selected = WORD_CATEGORIES if categories is None else categories
    excluded = frozenset(previous) if previous is not None else None
    pool = [pair for key in selected for pair in WORD_CATEGORIES[key][1]
            if frozenset(pair) != excluded]
    return rng.choice(pool)


def role_counts(player_count, undercover_count="auto", whiteboard_count=0):
    if not MIN_PLAYERS <= player_count <= MAX_PLAYERS:
        raise ValueError(f"「谁是卧底」需要 {MIN_PLAYERS}–{MAX_PLAYERS} 名玩家")
    spies = (2 if player_count >= 7 else 1) if undercover_count == "auto" else undercover_count
    if type(spies) is not int or not 0 <= spies <= MAX_UNDERCOVER:
        raise ValueError(f"卧底人数必须是 0–{MAX_UNDERCOVER} 的整数")
    if type(whiteboard_count) is not int or not 0 <= whiteboard_count <= MAX_WHITEBOARDS:
        raise ValueError(f"白板人数必须是 0–{MAX_WHITEBOARDS} 的整数")
    if not spies and not whiteboard_count:
        raise ValueError("至少安排 1 名卧底或白板")
    civilians = player_count - spies - whiteboard_count
    if civilians < 2:
        raise ValueError("开局至少需要 2 名平民，请减少卧底或白板")
    if not whiteboard_count and spies >= civilians:
        raise ValueError("没有白板时，开局平民必须比卧底多")
    return spies, whiteboard_count


def create_game(player_ids, word_pair, match_id, rng, *, undercover_count="auto", whiteboard_count=0):
    players = list(player_ids)
    spies, blanks = role_counts(len(players), undercover_count, whiteboard_count)
    if len(set(players)) != len(players):
        raise ValueError("「谁是卧底」的玩家不能重复")
    words = list(word_pair)
    rng.shuffle(words)
    shuffled_players = players.copy()
    rng.shuffle(shuffled_players)
    roles = ["undercover"] * spies + ["whiteboard"] * blanks + ["civilian"] * (len(players) - spies - blanks)
    gs = {
        "match_id": match_id,
        "revision": 0,
        "phase_id": 0,
        "round": 1,
        "start_index": rng.randrange(len(players)),
        "player_ids": players,
        "alive": players.copy(),
        "departed": [],
        "roles": dict(zip(shuffled_players, roles)),
        "word_pair": {"civilian": words[0], "undercover": words[1]},
        "clues": [],
        "votes": {},
        "tallies": [],
        "eliminations": [],
        "winner": None,
        "reason": None,
    }
    _begin_clues(gs)
    return gs


def _open_phase(gs, phase, duration):
    gs["phase"] = phase
    gs["phase_id"] += 1
    gs["remaining_ms"] = duration


def _begin_clues(gs):
    players = gs["player_ids"]
    start = gs["start_index"]
    order = [uid for uid in players[start:] + players[:start] if uid in gs["alive"]]
    gs["start_index"] = players.index(order[0])
    gs["turn_order"] = order
    gs["pending_speakers"] = order.copy()
    _open_phase(gs, "clue", CLUE_MS)


def _begin_vote(gs, candidates, *, runoff=False):
    gs["vote_targets"] = list(candidates)
    gs["votes"] = {}
    _open_phase(gs, "runoff" if runoff else "vote", VOTE_MS)


def _finish(gs, winner, reason):
    gs["winner"] = winner
    gs["reason"] = reason
    gs["clues"].clear()
    gs["votes"].clear()
    _open_phase(gs, "finished", 0)


def _check_win(gs):
    alive = gs["alive"]
    roles = gs["roles"]
    civilians = sum(roles[uid] == "civilian" for uid in alive)
    has_whiteboards = "whiteboard" in roles.values()
    if not alive:
        _finish(gs, "aborted", "abandoned")
    elif civilians == len(alive):
        _finish(gs, "civilian", "no_infiltrators" if has_whiteboards else "no_undercover")
    elif has_whiteboards and civilians <= 1:
        _finish(gs, "undercover", "last_civilian")
    elif not has_whiteboards and len(alive) - civilians >= civilians:
        _finish(gs, "undercover", "parity")
    return gs["winner"] is not None


def _record_elimination(gs, uid, reason):
    gs["alive"].remove(uid)
    gs["eliminations"].append({"round": gs["round"], "user_id": uid, "role": gs["roles"][uid], "reason": reason})


def _next_clue(gs, text):
    uid = gs["pending_speakers"].pop(0)
    gs["clues"].append({"round": gs["round"], "user_id": uid, "text": text})
    if gs["pending_speakers"]:
        _open_phase(gs, "clue", CLUE_MS)
    else:
        _begin_vote(gs, gs["alive"])


def _valid_stage(gs, phase_id, phases):
    return type(phase_id) is int and phase_id == gs["phase_id"] and gs["phase"] in phases


def _normalize_text(text):
    return unicodedata.normalize("NFKC", text).casefold()


def apply_clue(gs, uid, text, phase_id):
    if not _valid_stage(gs, phase_id, ("clue",)):
        return "这次发言已结束，请查看最新回合"
    if gs["pending_speakers"][:1] != [uid]:
        return "还没轮到你发言"
    if not isinstance(text, str) or len(text) > MAX_CLUE_LENGTH or not text.strip() or any(
        unicodedata.category(char) in {"Cc", "Cf", "Cs", "Zl", "Zp"} for char in text
    ):
        return "请输入一行 1–60 字的线索"
    text = text.strip()
    word = gs["word_pair"].get(gs["roles"][uid])
    if word is not None and _normalize_text(word) in _normalize_text(text):
        return "线索不能直接写出你的词语"
    gs["revision"] += 1
    _next_clue(gs, text)
    return None


def _candidates(gs, uid):
    if gs["phase"] not in ("vote", "runoff") or uid not in gs["alive"]:
        return []
    return [target for target in gs["vote_targets"] if target != uid]


def _all_voted(gs):
    return all(uid in gs["votes"] or not _candidates(gs, uid) for uid in gs["alive"])


def _close_vote(gs):
    runoff = gs["phase"] == "runoff"
    counts = Counter(gs["votes"].values())
    votes = [{"user_id": uid, "count": counts[uid]} for uid in gs["vote_targets"]]
    gs["tallies"].append({"round": gs["round"], "runoff": runoff, "votes": votes})
    highest = max(counts.values(), default=0)
    leaders = [uid for uid in gs["vote_targets"] if highest and counts[uid] == highest]
    if len(leaders) > 1 and not runoff:
        _begin_vote(gs, leaders, runoff=True)
        return
    gs["votes"].clear()
    if len(leaders) == 1:
        _record_elimination(gs, leaders[0], "vote")
    if _check_win(gs):
        return
    if gs["round"] == MAX_ROUNDS:
        _finish(gs, "draw", "round_limit")
        return
    gs["round"] += 1
    gs["start_index"] = (gs["start_index"] + 1) % len(gs["player_ids"])
    _begin_clues(gs)


def apply_vote(gs, uid, target_id, phase_id):
    if not _valid_stage(gs, phase_id, ("vote", "runoff")):
        return "这次投票已结束，请查看最新回合"
    if type(target_id) is not int or target_id not in _candidates(gs, uid):
        return "请选择一名可投票的其他玩家"
    if uid in gs["votes"]:
        return None if gs["votes"][uid] == target_id else "你已确认本次投票"
    gs["votes"][uid] = target_id
    gs["revision"] += 1
    if _all_voted(gs):
        _close_vote(gs)
    return None


def expire(gs):
    if gs["winner"]:
        return False
    gs["revision"] += 1
    if gs["phase"] == "clue":
        if gs["pending_speakers"]:
            _next_clue(gs, None)
        else:
            _resolve_departures(gs)
    else:
        _close_vote(gs)
    return True


def _resolve_departures(gs):
    if _check_win(gs):
        return
    if gs["phase"] == "clue":
        if not gs["pending_speakers"]:
            _begin_vote(gs, gs["alive"])
    elif _all_voted(gs):
        _close_vote(gs)


def depart(gs, uid, reason, *, settle=True):
    if gs["winner"] or uid not in gs["alive"]:
        return False
    _record_elimination(gs, uid, reason)
    gs["departed"].append(uid)
    gs["revision"] += 1
    if gs["phase"] == "clue":
        pending = gs["pending_speakers"]
        was_speaker = pending[:1] == [uid]
        if uid in pending:
            pending.remove(uid)
        if was_speaker and pending:
            _open_phase(gs, "clue", CLUE_MS)
    else:
        if uid in gs["vote_targets"]:
            gs["vote_targets"].remove(uid)
        gs["votes"] = {voter: target for voter, target in gs["votes"].items() if uid not in (voter, target)}
    if settle:
        _resolve_departures(gs)
    return True


def resolve_departures(gs):
    if gs["winner"]:
        return False
    phase = gs["phase_id"]
    _resolve_departures(gs)
    if gs["phase_id"] == phase:
        return False
    gs["revision"] += 1
    return True


def view_for(gs, uid):
    playing_clues = gs["phase"] == "clue" and gs["pending_speakers"]
    speaker = gs["pending_speakers"][0] if playing_clues else None
    published = {clue["user_id"] for clue in gs["clues"] if clue["round"] == gs["round"]}
    role = gs["roles"].get(uid)
    return {
        "match_id": gs["match_id"],
        "revision": gs["revision"],
        "phase_id": gs["phase_id"],
        "phase": gs["phase"],
        "round": gs["round"],
        "remaining_ms": gs["remaining_ms"],
        "speaker_id": speaker,
        "player_ids": gs["player_ids"].copy(),
        "alive": gs["alive"].copy(),
        "turn_order": [player for player in gs["turn_order"] if player in gs["alive"] or player in published],
        "clues": deepcopy(gs["clues"]),
        "eliminations": deepcopy(gs["eliminations"]),
        "tallies": deepcopy(gs["tallies"]),
        "candidate_ids": _candidates(gs, uid),
        "votes_cast": len(gs["votes"]),
        "your_vote": gs["votes"].get(uid),
        "your_word": gs["word_pair"].get(role),
        "your_is_whiteboard": role == "whiteboard",
        "can_clue": speaker is not None and speaker == uid,
    }


def snapshot(gs):
    if not gs["winner"]:
        return None
    return {
        "game": "undercover",
        "round": gs["round"],
        "winner": gs["winner"],
        "reason": gs["reason"],
        "roles": [{"user_id": uid, "role": gs["roles"][uid]} for uid in gs["player_ids"]],
        "word_pair": gs["word_pair"].copy(),
        "eliminations": deepcopy(gs["eliminations"]),
        "tallies": deepcopy(gs["tallies"]),
        "forfeited": gs["departed"].copy(),
    }
