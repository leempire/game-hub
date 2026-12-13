"""浮岛兽团的伙伴、补给、航标和对局长度。技能数值与图鉴从同一处读取。"""

from functools import lru_cache

SIDES = ("black", "white")
ROUTES = ("上路", "下路")
PRESETS = {
    "short": (2, 5, "轻航 · 先胜 2 轮"),
    "standard": (3, 7, "巡航 · 先胜 3 轮"),
    "long": (4, 9, "远航 · 先胜 4 轮"),
}
PET_COST, GOODS_COST, ROLL_COST = 3, 2, 1
CARRY_LIMIT = 2
MAX_STAR = 3


def _pet(name, unlock, atk, hp, role, ability, detail, amounts, *, power=1, life=2):
    return dict(name=name, unlock=unlock, atk=atk, hp=hp, role=role, ability=ability,
                detail=detail, amounts=amounts, power=power, life=life)


# 技能按进场 / 交锋 / 退场触发，均只在本轮战斗生效。
PETS = {
    "fox": _pet("灯狐", 1, 3, 3, "联携", "引灯",
                "开战时，同路队友攻击 +{}。", (2, 3, 5)),
    "turtle": _pet("舟龟", 1, 2, 5, "先锋", "扬帆",
                   "开战时，自己获得 {} 点护盾。", (2, 4, 6)),
    "hare": _pet("芽兔", 1, 2, 4, "后援", "草药",
                 "同路队友受伤存活时，为它恢复 {} 生命。每战最多两次。", (2, 3, 5)),
    "finch": _pet("铃雀", 1, 4, 2, "先锋", "回铃",
                  "退场时，给同路队友 +{} 攻击和等量生命。", (2, 3, 5)),
    "otter": _pet("泡獭", 1, 2, 4, "联携", "浮泡",
                  "开战时，同路队友获得 {} 点护盾。", (3, 5, 7)),
    "ram": _pet("岩羊", 1, 2, 5, "先锋", "冲劲",
                "自己受伤存活时，攻击 +{}。每战最多两次。", (2, 3, 4)),
    "raccoon": _pet("墨狸", 2, 3, 4, "突袭", "飞墨",
                    "出击时，对目标的同路队友造成 {} 伤害。每战最多两次。", (2, 3, 4)),
    "ferret": _pet("焰貂", 2, 4, 3, "先锋", "余烬",
                   "退场时，对同路最靠前的敌人造成 {} 伤害。该路已空则转向另一路。", (3, 5, 7)),
    "tapir": _pet("眠貘", 2, 3, 5, "联携", "梦雾",
                  "开战时，同路最靠前的敌人攻击降低 {}，最低为 1。", (2, 3, 5)),
    "bear": _pet("蜜熊", 2, 3, 4, "后援", "加餐",
                 "开战时，另一路的每名队友增加 {} 生命。", (2, 3, 4)),
    "deer": _pet("苔鹿", 2, 2, 5, "后援", "森歌",
                 "有队友退场时，给其余存活队友各 {} 护盾。每战最多两次。", (2, 3, 4)),
    "owl": _pet("星鸮", 2, 3, 3, "后援", "星引",
                "同路队友出击时，额外对其目标造成 {} 伤害。每战最多两次。", (2, 3, 5)),
    "ray": _pet("镜鳐", 3, 3, 6, "联携", "映潮",
                "开战时，场上每名有护盾的己方伙伴攻击 +{}，包括自己。", (2, 3, 4)),
    "lion": _pet("曜狮", 3, 4, 6, "先锋", "昂首",
                 "自己第一次出击时，若同路有队友，本次伤害增加 {}。", (4, 6, 8)),
    "leopard": _pet("雪豹", 3, 5, 4, "突袭", "追风",
                    "击退交锋目标并存活时，自己获得 {} 点护盾。", (4, 6, 8)),
    "whale": _pet("霞鲸", 3, 3, 6, "先锋", "云潮",
                  "退场时，所有存活队友各增加 {} 攻击和等量生命。", (1, 2, 3)),
    "moth": _pet("琉蝶", 3, 3, 5, "联携", "百花",
                 "开战时，若己方四个位置都有不同伙伴，全队攻击 +{}。", (1, 2, 3)),
    "kirin": _pet("青麟", 3, 3, 5, "后援", "乘风",
                  "另一路队友出击时，自己各增加 {} 攻击和生命。每战最多三次。", (1, 2, 3)),
}


def _goods(name, kind, desc, atk=0, hp=0, amount=0):
    return dict(name=name, kind=kind, detail=desc.format(amount), atk=atk, hp=hp, amount=amount)


GOODS = {
    "maple": _goods("枫糖饼", "点心", "永久增加 2 攻击。", atk=2),
    "pudding": _goods("杏酪", "点心", "永久增加 3 生命。", hp=3),
    "berries": _goods("双莓串", "点心", "永久增加 1 攻击和 1 生命。", atk=1, hp=1),
    "shell": _goods("珍珠扣", "挂饰", "每次开战获得 {} 点护盾。", amount=4),
    "feather": _goods("赤羽", "挂饰", "每场第一次出击，额外造成 {} 伤害。", amount=5),
    "seed": _goods("新芽", "挂饰", "每战首次受到致命伤害时，以 {} 生命留在场上。", amount=2),
}

FLAGS = {
    "sun": dict(name="日照", detail="所选路线每名伙伴攻击 +1。", atk=1),
    "cloud": dict(name="云帆", detail="所选路线每名伙伴获得 2 护盾。", shield=2),
    "moon": dict(name="月华", detail="所选路线最靠前的伙伴 +2 攻击和 1 生命。", atk=2, hp=1),
}


def stats(pet):
    info = PETS[pet["key"]]
    return (info["atk"] + info["power"] * (pet["stars"] - 1) + pet["atk"],
            info["hp"] + info["life"] * (pet["stars"] - 1) + pet["hp"])


def trait(key, stars):
    info = PETS[key]
    return info["detail"].format(info["amounts"][stars-1])


@lru_cache(maxsize=1)
def guide():
    """Static data goes on game_start and sync, never on each shopping message."""
    pets = {}
    for key, info in PETS.items():
        levels = []
        for n in range(1, MAX_STAR+1):
            atk, hp = stats(dict(key=key, stars=n, atk=0, hp=0))
            levels.append(dict(attack=atk, health=hp, detail=trait(key, n)))
        pets[key] = dict(name=info["name"], unlock=info["unlock"], role=info["role"],
                         ability=info["ability"], levels=levels)
    return dict(pets=pets, supplies=GOODS, flags=FLAGS, carry=CARRY_LIMIT, price=PET_COST,
                supply_price=GOODS_COST, refresh=ROLL_COST)
