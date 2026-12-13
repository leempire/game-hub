"""浮岛兽团的航海日志。与正式战绩同一事务，所有成长只来自服务端。"""
import json

from app.game.isle_pack_catalog import PETS, STARTERS


# 键、名称、外观、考核指标、目标、可选的起航搭档。起航偏好只用于人机对战。
BADGES = (
    ("deck", "见习船长", "sky", "games", 0, None),
    ("sprout", "初航者", "leaf", "games", 1, ("frog", "pup")),
    ("link", "连携指挥", "sun", "chain", 3, ("ram", "hare")),
    ("tide", "守潮人", "tide", "breaks", 8, ("turtle", "otter")),
    ("dew", "露灵使", "leaf", "summons", 10, ("finch", "frog")),
    ("medic", "风之医师", "rose", "heals", 10, ("turtle", "fox")),
    ("scout", "逐岛探险家", "violet", "species", 12, ("finch", "ram")),
    ("star", "驯星师", "sun", "mastered", 5, None),
    ("chief", "浮岛领航员", "tide", "level", 5, None),
    ("ace", "云海无双", "rose", "wins", 10, None),
    ("keeper", "万灵守望者", "violet", "species", len(PETS), None),
)
LABELS = dict(games="完成航程", wins="获胜", chain="单次交锋连携", summons="召唤伙伴",
              heals="治疗伙伴", breaks="己方破盾", species="收集种类", mastered="养成三星", level="船长等级")


def init_schema(conn):
    conn.execute("""CREATE TABLE IF NOT EXISTS isle_logbooks (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        xp INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0,
        wins INTEGER NOT NULL DEFAULT 0, summons INTEGER NOT NULL DEFAULT 0,
        heals INTEGER NOT NULL DEFAULT 0, breaks INTEGER NOT NULL DEFAULT 0,
        chain INTEGER NOT NULL DEFAULT 0, pets_json TEXT NOT NULL DEFAULT '{}',
        badge TEXT NOT NULL DEFAULT 'deck', starter TEXT NOT NULL DEFAULT 'random'
    )""")


def _load(conn, uid):
    row = conn.execute("SELECT * FROM isle_logbooks WHERE user_id=?", (uid,)).fetchone()
    if not row:
        return dict(xp=0, games=0, wins=0, summons=0, heals=0, breaks=0, chain=0, pets={},
                    badge="deck", starter="random")
    data = dict(row)
    data.pop("user_id")
    data["pets"] = json.loads(data.pop("pets_json"))
    return data


def _floor(level):
    return (level-1)*(30 + level*10)


def _profile(book):
    pets = book["pets"]
    level = 1
    while book["xp"] >= _floor(level+1):
        level += 1
    progress = dict(book, level=level, species=len(pets),
                    mastered=sum(p["stars"] == 3 for p in pets.values()))
    badges = [dict(key=k, title=name, theme=theme, label=LABELS[stat], count=progress[stat],
                   goal=goal, unlocked=progress[stat] >= goal, pair=pair)
              for k, name, theme, stat, goal, pair in BADGES]
    return dict(progress, badges=badges, floor=_floor(level), next=_floor(level+1),
                names={key: info["name"] for key, info in PETS.items()})


def logbook(conn, uid):
    return _profile(_load(conn, uid))


def preferences(conn, players):
    """只公开已佩戴的称号。真人双排强制随机，机器人与玩家看到相同首批候选。"""
    badges, opening = {}, None
    solo = any(p.get("is_bot") for p in players)
    for p in players:
        if p.get("is_bot"):
            continue
        book = logbook(conn, p["id"])
        for entry in book["badges"]:
            if not entry["unlocked"]:
                continue
            if entry["key"] == book["badge"]:
                badges[p["id"]] = dict(title=entry["title"], theme=entry["theme"])
            if solo and entry["key"] == book["starter"] and entry["pair"] in STARTERS:
                opening = entry["pair"]
    return badges, opening


def choose(conn, uid, kind, key):
    book = logbook(conn, uid)
    ok = any(e["key"] == key and e["unlocked"] and (kind == "badge" or e["pair"])
             for e in book["badges"])
    if not ok and (kind, key) != ("starter", "random"):
        raise ValueError("尚未解锁这项奖励")
    if kind not in ("badge", "starter"):
        raise ValueError("请选择称号或起航搭档")
    conn.execute("INSERT OR IGNORE INTO isle_logbooks (user_id) VALUES (?)", (uid,))
    if kind == "badge":
        conn.execute("UPDATE isle_logbooks SET badge=? WHERE user_id=?", (key, uid))
    else:
        conn.execute("UPDATE isle_logbooks SET starter=? WHERE user_id=?", (key, uid))
    return logbook(conn, uid)


def settle(conn, gs):
    """仅从成功插入的新战绩调用。奖励摘要只发给船长本人。"""
    if gs.get("reason") not in ("victories", "round_limit") or not gs.get("rounds"):
        return {}
    earned = {}
    for uid, side in gs["player_colors"].items():
        voyage = gs["captains"][side].get("voyage")
        if (uid <= 0 or not voyage or not voyage["pets"]
                or not conn.execute("SELECT 1 FROM users WHERE id=?", (uid,)).fetchone()):
            continue
        book = _load(conn, uid)
        before = _profile(book)
        win = int(gs["winner"] == side)
        new = []
        for key, pet in voyage["pets"].items():
            if key not in book["pets"]:
                new.append(key)
                book["pets"][key] = dict(games=0, wins=0, stars=0)
            record = book["pets"][key]
            record.update(games=record["games"]+1, wins=record["wins"]+win,
                          stars=max(pet["stars"], record["stars"]))
        xp = 20 + len(gs["rounds"])*4 + win*15 + len(new)*6
        book.update(xp=book["xp"] + xp, games=book["games"] + 1, wins=book["wins"] + win,
                    chain=max(book["chain"], voyage["chain"]))
        for stat in ("heals", "breaks", "summons"):
            book[stat] += voyage[stat]
        conn.execute("INSERT OR IGNORE INTO isle_logbooks (user_id) VALUES (?)", (uid,))
        conn.execute("""UPDATE isle_logbooks SET xp=?, games=?, wins=?, summons=?, heals=?,
                        breaks=?, chain=?, pets_json=? WHERE user_id=?""",
                     (book["xp"], book["games"], book["wins"], book["summons"], book["heals"],
                      book["breaks"], book["chain"], json.dumps(book["pets"], separators=(",", ":")), uid))
        after = _profile(book)
        earned[side] = dict(xp=xp, level=after["level"], upgraded=after["level"] > before["level"],
                            new=new, unlocked=[b["title"] for a, b in zip(before["badges"], after["badges"])
                                               if b["unlocked"] and not a["unlocked"]])
    return earned
