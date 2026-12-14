"""剧本、数值和商店条目。顺序只影响图鉴，存档使用稳定的字符串键。"""

SUITS = ('红桃', '黑桃', '方块', '梅花')
RANKS = ('', '', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A')
# 名称，基础底分、倍率，每级增加的底分、倍率，示例
HANDS = {
    'high': ('高牌', 7, 1, 13, 2, '最大点数的单张'),
    'pair': ('对子', 14, 2, 15, 2, '两张同点，如 77'),
    'double': ('两对', 22, 3, 19, 2, '两组对子，如 KK88'),
    'trips': ('三条', 32, 4, 24, 3, '三张同点，如 888'),
    'straight': ('顺子', 38, 5, 32, 4, '五个连续点数，A 可接 2 或 K'),
    'flush': ('同花', 43, 5, 21, 3, '五张相同花色'),
    'house': ('葫芦', 50, 6, 28, 3, '三条加一对，如 99922'),
    'four': ('四条', 78, 8, 37, 4, '四张同点，如 5555'),
    'run': ('同花顺', 112, 10, 43, 5, '同花色的顺子'),
    'five': ('五条', 136, 12, 45, 5, '五张同点，需改牌'),
    'palace': ('同花葫芦', 158, 14, 50, 5, '同花色的葫芦，需改牌'),
    'crown': ('同花五条', 188, 18, 55, 6, '五张同点同花色，需改牌'),
}

MARKS = {
    'ink': ('金墨', '计分时底分 +26'),
    'silk': ('绯绸', '计分时倍率 +5'),
    'glass': ('琉璃', '计分时倍率 ×1.6，演出结束后印记消失'),
    'moon': ('月银', '留在手中时倍率 ×1.25'),
    'wild': ('万彩', '可代替任意花色，点数不变'),
    'echo': ('双印', '计分时额外触发一次'),
    'coin': ('铜章', '计分时获得 2 金币'),
}
# 对戏面的加饰在其自身触发后执行，不随领演和复制重复。
FINISHES = {
    'gold': ('描金', '底分 +38'),
    'red': ('朱漆', '倍率 +7'),
    'prism': ('虹彩', '倍率 ×1.35'),
}
TOOLS = {
    **{k: (name, text + '。覆盖旧印记', 3 if k in ('ink', 'silk', 'coin') else 4)
       for k, (name, text) in MARKS.items()},
    'copy': ('复写', '复制一张牌，保留印记', 4),
    'cut': ('剪影', '永久移除一张牌', 3),
    'rise': ('高音', '点数升一级，A 回到 2', 2),
    **{f'dye{i}': (f'染{n}', f'改为{n}，保留印记', 2) for i, n in enumerate(SUITS)},
}
PROPS = {
    'fan': ('羽扇', '手牌上限 +1', 8),
    'ticket': ('续场券', '每场出牌 +1', 10),
    'key': ('更衣钥匙', '每场弃牌 +1', 7),
    'box': ('包厢', '戏面席位 +1', 12),
    'lens': ('聚光镜', '亮灯牌计分时再加 6 底分', 6),
    'echojar': ('共鸣瓶', '每场开演时补 1 回声', 8),
    'pass': ('通行证', '每间商店首次刷新免费', 7),
    'cash': ('钱匣', '结算时每 4 金币生息，利息上限变为 8', 8),
    'case': ('漆盒', '商店买戏面少花 2 金币，最低 1', 9),
    'pen': ('双簧笔', '买曲谱一次升两级', 10),
}
PACKS = {
    'gallery': ('面具匣', '从三张戏面中选一张，至少一张珍奇或更高', 6),
    'suite': ('组曲集', '从四份曲谱中选一份，指定牌型升两级', 4),
    'atelier': ('工坊箱', '从四件工具中选一件改牌', 3),
    'gilt': ('彩绘箱', '任选一张戏面，换上抽到的加饰', 5),
}
TROUPES = {
    'light': ('灯火班', 'lantern', '擅长跟随脚灯换花色。开演就有 2 回声', 6),
    'twins': ('双生班', 'duet', '擅长对子、两对。对子起始等级 2', 5),
    'silk': ('水袖班', 'river', '擅长同花。开局 4 张 2 都带万彩', 3),
    'coin': ('金铃班', 'chime', '擅长攒钱。多带 7 金币，靠利息慢慢成型', 13),
    'star': ('星轨班', 'bridge', '顺子起始等级 2，每场多一次弃牌', 5),
    'dual': ('昼夜班', 'daybreak', '每场可翻面一次。夜市和面具匣首位必出双面戏面', 5),
    'solo': ('独幕班', 'monolog', '每场多一次出牌，少一次弃牌，手牌少一张', 5),
}
DIFFICULTY = {
    'tour': ('巡演', '常规目标，推荐初次游玩', 100),
    'rehearse': ('排练', '目标降低三成，开局多 4 金币', 70),
    'gala': ('盛典', '目标提升五成，每场少一次弃牌', 150),
}

CITIES = ('雾港', '琥珀城', '风车镇', '银湾', '玫瑰宫', '星落歌剧院')
TARGETS = (
    (280, 480, 780), (1250, 1900, 3000), (4600, 7000, 11000),
    (16000, 23000, 34000), (51000, 73000, 104000), (145000, 200000, 280000),
)
SCENES = ('彩排', '夜场', '首演')
BOSSES = {
    'quiet': ('无声剧', '人头牌 J、Q、K 可以组牌，计分与留手效果失效'),
    'mist': ('迷雾', '手牌上限减少 2 张'),
    'bell': ('终钟', '本场少一次出牌'),
    'letter': ('短笺', '每次最多出 4 张牌，弃牌仍可选 5 张'),
    'dark': ('停电', '本场脚灯熄灭，不产生亮灯奖励'),
    'cold': ('冰场', '本场只有 1 次弃牌'),
    'tax': ('过路费', '每次出牌先扣 2 金币，扣到 0 为止'),
    'solo': ('独白', '本场不能使用领演'),
    'repeat': ('旧戏', '重复本场上一次出过的牌型，最终得分减半'),
    'paper': ('白纸', '本场普通牌的印记失效'),
    'curfew': ('宵禁', '第一手的底分在汇总时减半'),
    'giant': ('巨幕', '本场目标额外提高 35%'),
    **{f'suit{i}': ('封印' + s, s + '可以组牌，计分与留手效果失效')
       for i, s in enumerate(SUITS)},
}

RULES = dict(seats=5, lamp=4, charge=3, select=5, deckMin=24, deckMax=80, main=len(TARGETS),
             cardPoints=[0, 0, *range(2, 11), 10, 10, 10, 11])


def hand_base(key, level):
    _, chips, mult, dc, dm, _ = HANDS[key]
    return chips + dc * (level - 1), mult + dm * (level - 1)


def catalog(faces=1, legacy=None):
    from .masks import DUALS, MASKS, active
    masks, troupes = MASKS, TROUPES
    if faces != 2:
        # 旧客户端没有昼夜图集和翻面按钮。跨设备续局保留当前生效的说明和座位。
        masks = {k: v for k, v in MASKS.items() if k not in DUALS}
        troupes = {k: v for k, v in TROUPES.items() if k != 'dual'}
        if legacy and any(k in DUALS for k in legacy['book']['found']):
            troupes = TROUPES
            night = (legacy['run'] or {}).get('night', [])
            for key in sorted(DUALS):
                face = active(key, night)
                masks[key] = dict(face, art='velvet', text=face['text'] + '。升级应用可翻面')
    return dict(suits=SUITS, ranks=RANKS, hands=HANDS, marks=MARKS, finishes=FINISHES,
                tools=TOOLS, props=PROPS, packs=PACKS, troupes=troupes, masks=masks,
                bosses=BOSSES, difficulty=DIFFICULTY, rules=RULES,
                rarity=['常见', '珍奇', '稀有', '传奇'])
