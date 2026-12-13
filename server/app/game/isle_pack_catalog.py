"""浮岛兽团的伙伴、补给、航标和对局长度。技能数值与图鉴从同一处读取。"""

from functools import lru_cache

SIDES = ("black", "white")
SIZE = 5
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


# 只有养成类技能留到下一轮，其余技能只作用于战斗副本。
PETS = {
    "fox": _pet("灯狐", 1, 3, 3, "联携", "引灯",
                "开战时，紧挨自己的前一名队友攻击 +{}。", (2, 3, 5)),
    "turtle": _pet("舟龟", 1, 2, 5, "先锋", "扬帆",
                   "开战时，自己获得 {} 点护盾。", (2, 4, 6)),
    "hare": _pet("芽兔", 1, 2, 4, "后援", "草药",
                 "紧挨自己的前一名队友受伤存活时，为它恢复 {} 生命。每战最多两次。", (2, 3, 5)),
    "finch": _pet("铃雀", 1, 4, 2, "先锋", "回铃",
                  "退场时，给身后最近的存活队友 +{} 攻击和等量生命。", (2, 3, 5)),
    "otter": _pet("泡獭", 1, 2, 4, "联携", "浮泡",
                  "开战时，紧挨自己的前一名队友获得 {} 点护盾。", (3, 5, 7)),
    "ram": _pet("岩羊", 1, 2, 5, "先锋", "冲劲",
                "自己受伤存活时，攻击 +{}。每战最多两次。", (2, 3, 4)),
    "raccoon": _pet("墨狸", 2, 3, 4, "突袭", "飞墨",
                    "出击时，对目标身后最近的伙伴造成 {} 伤害。每战最多两次。", (2, 3, 4)),
    "ferret": _pet("焰貂", 2, 4, 3, "先锋", "余烬",
                   "退场时，对敌方队首造成 {} 伤害。", (3, 5, 7)),
    "tapir": _pet("眠貘", 2, 3, 5, "联携", "梦雾",
                  "开战时，敌方队首攻击降低 {}，最低为 1。", (2, 3, 5)),
    "bear": _pet("蜜熊", 2, 3, 4, "后援", "加餐",
                 "开战时，其余队友中最靠前的两名各增加 {} 生命。", (2, 3, 4)),
    "deer": _pet("苔鹿", 2, 2, 5, "后援", "森歌",
                 "有队友退场时，给最靠前的两名存活伙伴各 {} 护盾。每战最多两次。", (2, 3, 4)),
    "owl": _pet("星鸮", 2, 3, 3, "后援", "星引",
                "紧挨自己的前一名队友出击时，额外对其目标造成 {} 伤害。每战最多两次。", (2, 3, 5)),
    "ray": _pet("镜鳐", 3, 3, 6, "联携", "映潮",
                "开战时，场上每名有护盾的己方伙伴攻击 +{}，包括自己。", (2, 3, 4)),
    "lion": _pet("曜狮", 3, 4, 6, "先锋", "昂首",
                 "自己第一次出击时，若还有队友，本次伤害增加 {}。", (4, 6, 8)),
    "leopard": _pet("雪豹", 3, 5, 4, "突袭", "追风",
                    "击退交锋目标并存活时，自己获得 {} 点护盾。", (4, 6, 8)),
    "whale": _pet("霞鲸", 3, 3, 6, "先锋", "云潮",
                  "退场时，所有存活队友各增加 {} 攻击和等量生命。", (1, 2, 3)),
    "moth": _pet("琉蝶", 3, 3, 5, "联携", "百花",
                 "开战时，若己方五个位置都有不同伙伴，全队攻击 +{}。", (1, 2, 3)),
    "kirin": _pet("青麟", 3, 3, 5, "后援", "乘风",
                  "身前任一队友出击时，自己各增加 {} 攻击和生命。每战最多三次。", (1, 2, 3)),
    "frog": _pet("荷蛙", 1, 2, 2, "召唤", "叶上露",
                 "退场时，在原位召唤一只攻击与生命均为 {} 的露灵。", (2, 3, 5)),
    "squirrel": _pet("栗鼠", 1, 3, 3, "养成", "藏栗",
                     "在集市送别时，剩余伙伴里最前面的一只永久增加 {} 生命。", (2, 4, 6)),
    "pup": _pet("巡犬", 1, 2, 4, "后援", "接力",
                "每次召唤，自己获得 {} 攻击和等量生命。每战最多三次。", (1, 2, 3)),
    "panda": _pet("茶熊猫", 1, 2, 4, "养成", "分茶",
                  "队友吃点心时，吃点心的队友永久增加 {} 攻击。每轮最多两次。", (1, 2, 3)),
    "penguin": _pet("冰企鹅", 2, 3, 4, "后援", "冰冠",
                    "新召唤的伙伴获得 {} 护盾。每战最多三次。", (2, 3, 4)),
    "bat": _pet("夜蝠", 2, 4, 3, "突袭", "逐月",
                "开战时，对敌人队尾造成 {} 伤害。", (2, 4, 6)),
    "crab": _pet("潮蟹", 2, 3, 4, "后援", "回潮",
                 "己方任意护盾耗尽时，对敌方队首造成 {} 伤害。每战最多三次。", (2, 3, 4)),
    "bee": _pet("金蜂", 2, 3, 2, "召唤", "蜜巢",
                "退场时，原位召唤攻击为 {}、生命为 2 的蜜灵。蜜灵退场时为队首增加 2 生命。", (3, 5, 7)),
    "alpaca": _pet("织驼", 2, 3, 4, "养成", "织锦",
                   "刷新集市时，自己永久增加 {} 生命。每轮最多两次。", (1, 2, 3)),
    "chameleon": _pet("霓蜥", 3, 3, 5, "联携", "借彩",
                      "身前队友退场时，模仿其退场技能，按 {} 星结算。每战一次，召唤时另需空位。", (1, 2, 3)),
    "heron": _pet("风鹭", 3, 3, 5, "后援", "听泉",
                  "己方受到治疗时，对敌方队尾造成 {} 伤害。每战最多三次。", (2, 3, 5)),
    "jelly": _pet("霞母", 3, 3, 4, "召唤", "星伞",
                  "退场时，在原位召唤 {} 攻击、1 生命的焰灵。焰灵退场时对敌方队首造成 3 伤害。", (4, 6, 8)),
    "octopus": _pet("星章", 3, 3, 4, "突袭", "观星",
                    "每逢己方第 2、第 4 和第 6 次出击，同时对敌方队尾造成 {} 伤害。", (2, 3, 5)),
    "dragon": _pet("曦龙", 3, 4, 5, "养成", "朝晖",
                   "队友升星或合并时，全队永久增加 {} 生命。每轮一次。", (1, 2, 3)),
    "seal": _pet("帆豹", 3, 4, 5, "养成", "顺风",
                 "每轮首次招募新队友时，新伙伴永久获得 {} 攻击和等量生命。换将也能触发。", (2, 3, 4)),
}

SUMMONS = {
    "dew": ("露灵", "荷蛙召唤的伙伴，接替荷蛙的位置。"),
    "nectar": ("蜜灵", "金蜂召唤的伙伴，退场时让己方队首增加 2 生命。"),
    "ember": ("焰灵", "霞母召唤的伙伴，退场时对敌方队首造成 3 伤害。"),
}
SUMMON_BY = {"frog": "dew", "bee": "nectar", "jelly": "ember"}

# 两端都能招到的首轮组合。界面提示出场顺序，实际连携由战斗中的触发条件决定。
STARTERS = (("ram", "hare"), ("turtle", "fox"), ("frog", "pup"),
            ("finch", "ram"), ("turtle", "otter"), ("finch", "frog"))

LINKS = (
    ("ram", "hare", "冲劲续航", "岩羊受伤加攻，身后的芽兔为它治疗。"),
    ("turtle", "fox", "提灯护航", "舟龟自带护盾，灯狐站在身后补足攻击。"),
    ("finch", "ram", "铃声冲锋", "铃雀先上，退场后把攻防交给岩羊。"),
    ("turtle", "otter", "双层甲", "让泡獭紧跟舟龟，开战时叠加护盾。"),
    ("finch", "frog", "铃声唤露", "铃雀强化身后的荷蛙，荷蛙退场再召唤露灵。"),
    ("hare", "heron", "听泉", "芽兔治疗身前队友，风鹭借机攻击敌方队尾。"),
    ("fox", "leopard", "追风", "把灯狐放在雪豹身后，提高击退后叠盾的机会。"),
    ("owl", "lion", "星引", "星鸮站在曜狮身后合力首击。"),
    ("fox", "raccoon", "流墨", "灯狐站在墨狸身后，同步提高正面输出。"),
    ("otter", "leopard", "护航", "泡獭站在雪豹身后保护它完成首次击退。"),
    ("alpaca", "squirrel", "织锦", "织驼站在最前，送别栗鼠加生命，再刷新养成。"),
    ("panda", "ram", "分茶", "喂岩羊点心，茶熊猫让它额外增加攻击。"),
    ("dragon", "seal", "迎新", "先招募新队友，再升星，一次获得两份成长。"),
    ("bat", "octopus", "追星", "夜蝠开战突袭敌后，星章每隔一次出击追击队尾。"),
    ("moth", "bear", "花宴", "五种不同伙伴触发琉蝶，蜜熊补足前两只的生命。"),
    ("lion", "tapir", "入梦", "眠貘削弱敌方队首，曜狮领队打出首击。"),
    ("deer", "crab", "潮汐", "苔鹿送盾，潮蟹等盾破反击。"),
    ("kirin", "owl", "乘风", "让星鸮支援首位，青麟在后方积攒攻防。"),
) + tuple((key, "pup", "接力", "召唤物顶在前面，巡犬在后方增长攻防。") for key in SUMMON_BY) + tuple(
    (key, "penguin", "冰冠", "冰企鹅在后方为新召唤的伙伴加盾。") for key in SUMMON_BY
) + tuple((key, "deer", "森歌", "伙伴和召唤物退场都能触发苔鹿。") for key in SUMMON_BY) + tuple(
    (key, "chameleon", "借彩", "让霓蜥紧跟退场伙伴，多触发一次技能。")
    for key in ("whale", "ferret", "finch", *SUMMON_BY)
) + tuple((key, "crab", "回潮", "己方护盾破裂时，潮蟹追击敌方队首。") for key in ("otter", "turtle", "penguin")) + tuple(
    (key, "ray", "映潮", "开战获得护盾，镜鳐为带盾伙伴加攻。") for key in ("turtle", "otter")
)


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
    "sun": dict(name="日照", detail="指定伙伴攻击 +2。", atk=2),
    "cloud": dict(name="云帆", detail="指定伙伴获得 3 点护盾。", shield=3),
    "moon": dict(name="月华", detail="指定伙伴获得 1 攻击和 2 生命。", atk=1, hp=2),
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
                         ability=info["ability"], levels=levels, links=[
                             dict(other=b if key == a else a, name=name, detail=detail)
                             for a, b, name, detail in LINKS if key in (a, b)
                         ])
    return dict(pets=pets, supplies=GOODS, flags=FLAGS, carry=CARRY_LIMIT, price=PET_COST,
                supply_price=GOODS_COST, refresh=ROLL_COST, size=SIZE,
                summons={k: dict(name=name, detail=detail) for k, (name, detail) in SUMMONS.items()})
