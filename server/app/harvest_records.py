"""按开局用户读取跨季穗星。历史记录已用 record_key 去重，结算无需额外双写。"""

import json
from app.game import harvest_career as career


def medals(conn, users):
    result = {}
    for uid in users:
        if uid <= 0:
            continue
        rows = conn.execute(
            """SELECT r.snapshot_json FROM game_participants p
               JOIN game_records r ON r.id=p.record_id
               WHERE p.user_id=? AND p.result='win' AND r.game='harvest' AND r.practice=0
               ORDER BY p.record_id DESC""",
            (uid,),
        )
        score = 0
        for (raw,) in rows:
            try:
                record = json.loads(raw)
                if record.get("reason") != "restored":
                    continue
                player = next((p for p in record["players"] if p["id"] == uid), None)
                if player:
                    score += career.earned(record["mode"], player)
            except (KeyError, AttributeError, TypeError, ValueError):
                # 旧格式缺少个人统计时仅跳过这一局，不能阻止开局。
                continue
            if score >= career.STEPS[-1]:
                break
        result[uid] = min(score, career.STEPS[-1])
    return result
