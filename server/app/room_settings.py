"""房间级设置的**唯一注册表**（v1.15）—— 「这个房间能调什么」的唯一契约。

## 为什么要有这个模块

在这之前，五处房间级设置（扫雷难度 / 军棋玩法 / 深空休眠地图 / 海战棋棋盘 / UNO 房规）
只是「约定俗成地同构」：五个命名不一致的 setter、五条 ws 消息、五段几乎一样的 handler、
`room_to_dict` 里五个 `if room["game"] == …` 分支，而且**可选项列表的形状还有四种**。
更糟的是扫雷与军棋的档位表**压根不下发**，客户端各抄了一份（军棋直接写死在 JSX 里）——
这正好违反本项目一直守的那条纪律：**档位表由服务端下发，客户端不自己抄一份**
（同象棋的 `legal`、飞行棋的 `path`、俄罗斯方块的 `shapes`、UNO 的 `playable`）。

现在只有这一张表。客户端按 `kind` 通用渲染，不认识任何 `key` 的语义 ——
**加一条房规，客户端零改动**（UNO 那 7 条就是遍历 `uno_rules.RULE_META` 生成的）。

## 两条设计约束

- **`store` 指向的房间键一律不动**（`room["difficulty"]` / `room["uno_rules"]` …）。
  统一的是**对外协议**，不是把引擎也翻一遍：`create_room` 与五个 `_start_*` 的读取
  路径一行都不用改，回归风险因此小得多。
- **不 import `room_manager`**（只被它 import），否则循环依赖。与 `uno_rules.py` 同层：
  纯数据 + 纯函数，没有 IO。

## 下发形状

`room.settings` 是一个**扁平数组**，每项：

    {key, label, kind, value, value_label, blurb, choices?, visible_when?, in_summary?}

`value_label` 与 `blurb` 都由服务端翻译好 —— 客户端不必为了显示「中级 / 自定义」
去抄一份表，也不会有 UNO 的 `custom` 那种「不在 choices 里所以查不到名字」的落空。
"""

from dataclasses import dataclass
from typing import Callable

from app.game.ridge_scenery import AREAS as RIDGE_AREAS
from app.game import abyss, battleship, color_duel, isle_pack, concentration, doudizhu, minesweeper, starfall_rules, stasis as stasis_engine, stasis_map, undercover, uno_rules

KIND_CHOICE = "choice"
KIND_TOGGLE = "toggle"
KIND_MULTI_CHOICE = "multi_choice"

# toggle 的默认中文（开 / 关）。个别设置有自己更贴切的说法，见军棋的「阵亡公开身份」。
DEFAULT_TOGGLE_LABELS = ("开", "关")


@dataclass(frozen=True)
class Setting:
    """一条房间级设置。

    `store` 是它在房间字典里真正存值的键（`None` = 由 `read` / `apply` 处理）；
    `read` / `apply` 缺省就是「读 / 写 `room[store]`」，只有派生值才需要自己给。
    """

    key: str
    label: str
    kind: str
    store: str | None = None
    default: object = None
    blurb: str = ""
    choices: tuple = ()
    #: 当前值**不在** `choices` 里时显示什么（UNO 的 `custom` → 「自定义」）。
    fallback_label: str = ""
    toggle_labels: tuple = DEFAULT_TOGGLE_LABELS
    #: 只在另一项取某个值时才显示。**由客户端求值**（见下面的 `visible_when` 说明）。
    visible_when: dict | None = None
    in_summary: bool = False
    read: Callable[[dict], object] | None = None
    apply: Callable[[dict, object], None] | None = None
    value_label: Callable[[dict, object], str] | None = None


# ── 各游戏的设置 ────────────────────────────────────────────


def _mine_settings() -> list[Setting]:
    return [
        Setting(
            key="difficulty", label="难度", kind=KIND_CHOICE,
            store="difficulty", default="intermediate", in_summary=True,
            choices=tuple(
                {"value": d, "label": minesweeper.DIFFICULTY_LABELS[d],
                 "blurb": minesweeper.difficulty_blurb(d)}
                for d in minesweeper.DIFFICULTIES
            ),
        ),
        Setting(
            key="daily", label="每日固定盘", kind=KIND_TOGGLE,
            store="mine_daily", default=False, in_summary=True,
            toggle_labels=("今日盘", "随机盘"),
            blurb="开启后雷盘按 UTC 日期定种子：同一天同一难度，所有人拿到同一份盘，"
                  "适合比最佳用时。第一下翻开的 3×3 安全区仍随落点移动。",
        ),
    ]


def _stasis_settings() -> list[Setting]:
    return [
        Setting(
            key="map", label="地图", kind=KIND_CHOICE,
            store="stasis_map_id", default=stasis_map.DEFAULT_MAP_ID, in_summary=True,
            choices=tuple(
                {"value": mid, "label": spec.name, "blurb": spec.blurb}
                for mid, spec in stasis_map.SPECS.items()
            ),
        ),
        Setting(
            key="difficulty", label="难度", kind=KIND_CHOICE,
            store="stasis_difficulty", default=stasis_engine.DEFAULT_DIFFICULTY,
            in_summary=True,
            choices=tuple(
                {"value": key, "label": spec["label"], "blurb": spec["blurb"]}
                for key, spec in stasis_engine.DIFFICULTY_SPECS.items()
            ),
        ),
    ]


TETRIS_START_LEVEL = 1


def _tetris_settings() -> list[Setting]:
    """起始速度档：只给三档，不做自由滑条。

    档位同时抬高分倍率与重力速度（引擎 `level_of(lines, start_level)`），
    同一房间里所有人同档，所以排名公平。三档就是引擎 `gravityMs` 表的
    第 1 / 5 / 10 行，客户端不需要为「起始速度」再写一套映射。
    """
    return [Setting(
        key="start_level", label="起始速度", kind=KIND_CHOICE,
        store="tetris_start_level", default=TETRIS_START_LEVEL, in_summary=True,
        choices=(
            {"value": 1, "label": "慢", "blurb": "从 1 级起步，方块下落最慢，适合熟悉操作。"},
            {"value": 5, "label": "标准", "blurb": "从 5 级起步，下落明显更快，分数倍率也高。"},
            {"value": 10, "label": "快", "blurb": "从 10 级起步，方块几乎贴地掉；高手档。"},
        ),
        value_label=lambda room, value: f"{value} 级",
    )]


def _bs_label(size: int) -> str:
    """「标准 · 10×10」—— 尺寸写出来比只写「标准」有用（大厅里看得见盘多大）。"""
    preset = battleship.SIZE_PRESETS.get(size)
    return f"{preset['name']} · {size}×{size}" if preset else f"{size}×{size}"


def _battleship_settings() -> list[Setting]:
    return [
        Setting(
            key="board_size", label="棋盘", kind=KIND_CHOICE,
            store="bs_size", default=battleship.DEFAULT_SIZE, in_summary=True,
            choices=tuple(
                {"value": n, "label": p["name"], "blurb": p["blurb"]}
                for n, p in battleship.SIZE_PRESETS.items()
            ),
            value_label=lambda room, value: _bs_label(value),
        ),
        Setting(
            key="adjacent_placement", label="舰船不可相邻", kind=KIND_TOGGLE,
            store="bs_adjacent", default=False, in_summary=True,
            blurb="开启后舰船之间必须留出一圈水（含斜角），布阵更讲究掩护与走位；"
                  "人机的随机布阵也会遵守。",
        ),
        Setting(
            key="hide_sunk_ship_type", label="击沉不报舰种", kind=KIND_TOGGLE,
            store="bs_hide_sunk_type", default=False, in_summary=True,
            blurb="开启后击沉只公开船体位置，不告诉你沉的是哪一艘——"
                  "得靠剩余舰种与武器挂靠自己推。",
        ),
    ]


def _luzhanqi_settings() -> list[Setting]:
    return [
        Setting(
            key="mode", label="玩法", kind=KIND_CHOICE,
            store="luzhanqi_mode", default="open", in_summary=True,
            choices=(
                {"value": "open", "label": "明棋",
                 "blurb": "双方棋子全部公开，纯拼算路与子力交换。"},
                {"value": "hidden", "label": "暗棋",
                 "blurb": "只看得到自己的棋子，对方的扣着。碰子只告诉你「谁出局」，"
                          "靠交战结果反推对方阵型。"},
            ),
        ),
        Setting(
            key="reveal", label="阵亡公开身份", kind=KIND_TOGGLE,
            store="luzhanqi_reveal", default=True, in_summary=True,
            toggle_labels=("公开", "不公开"),
            blurb="暗棋下，棋子阵亡时把它的身份公开给对手；关掉的话裁判只宣布「谁出局」。",
            # **只在暗棋下显示**。常显方案被否掉：明棋下点它界面上什么都不会变
            # （`luzhanqi_reveal` 只在 `hidden` 下被 `create_game` 读），正是本项目
            # 反复栽的「点了没反应」；要补救就得置灰，而禁用态在本项目被明文禁止
            # （RNW 下 `disabled` = `pointer-events:none`，点了连提示都没有）。
            #
            # **过滤放在客户端**：`mode` 的值就在同一个数组里，一次遍历就能算；
            # 服务端若先过滤，房间页那行摘要还得再过滤一遍，两边口径容易漂。
            visible_when={"key": "mode", "value": "hidden"},
        ),
    ]


def _apply_uno_preset(room: dict, value) -> None:
    """写 `preset` = **整份重置房规**（这是它与其他设置唯一不同的地方）。"""
    room["uno_rules"] = uno_rules.rules_of_preset(value)


def _apply_uno_rule(key: str):
    """写某一条房规 = 只改这一个键，其余原样（「只合并给出的键」是结构自带的）。"""
    def _apply(room: dict, value) -> None:
        rules = uno_rules.normalize(room.get("uno_rules"))
        rules[key] = value
        room["uno_rules"] = rules
    return _apply


def _uno_preset_setting() -> Setting:
    return Setting(
        key="preset", label="玩法档位", kind=KIND_CHOICE, in_summary=True,
        # `custom` 不是档位、是「当前这套不完全是任何一个预设」这个状态，所以它
        # **不在 choices 里**（放一个点了什么都不会发生的芯片是本项目明确反对的），
        # 只在 `fallback_label` 里露个面。
        fallback_label="自定义",
        blurb="逐条挑过房规，当前这套不完全是任何一个预设。",
        choices=tuple(
            {"value": p["id"], "label": p["name"], "blurb": p["blurb"]}
            for p in uno_rules.preset_choices()
        ),
        read=lambda room: uno_rules.preset_of(
            uno_rules.normalize(room.get("uno_rules"))),
        apply=_apply_uno_preset,
    )


def _uno_rule_settings() -> list[Setting]:
    """7 条房规由 `RULE_META` **生成** —— 以后加一条房规，客户端零改动。"""
    out = []
    for meta in uno_rules.RULE_META:
        out.append(Setting(
            key=meta["key"], label=meta["label"], kind=meta["kind"],
            blurb=meta["blurb"], choices=tuple(meta.get("choices") or ()),
            read=(lambda room, k=meta["key"]: uno_rules.normalize(
                room.get("uno_rules"))[k]),
            apply=_apply_uno_rule(meta["key"]),
        ))
    return out


def _doudizhu_settings() -> list[Setting]:
    def rules(room):
        return doudizhu.normalize_rules(room.get("doudizhu_rules"))

    def set_preset(room, value):
        room["doudizhu_rules"] = doudizhu.PRESETS[value]["rules"].copy()

    def rule(key, label, kind, **details):
        def apply_rule(room, value):
            room["doudizhu_rules"] = {**rules(room), key: value}

        return Setting(key=key, label=label, kind=kind, read=lambda room: rules(room)[key],
                       apply=apply_rule, **details)

    return [
        Setting(
            key="preset", label="玩法档位", kind=KIND_CHOICE, in_summary=True,
            fallback_label="自定义", blurb="逐条调整房规后，档位随完整配置变化。",
            choices=tuple({"value": key, "label": preset["name"], "blurb": preset["blurb"]}
                          for key, preset in doudizhu.PRESETS.items()),
            read=lambda room: doudizhu.preset_of(rules(room)), apply=set_preset,
        ),
        rule("all_pass", "三人都不叫", KIND_CHOICE,
             blurb="决定三人都不叫分时怎么继续。", choices=(
                 {"value": "redeal", "label": "重发", "blurb": "重新洗牌发牌，下一座位先叫。"},
                 {"value": "first_bidder", "label": "首叫者当地主", "blurb": "首叫者按 1 分当地主。"},
             )),
        rule("airplane_pair_as_singles", "飞机单翼可拆对", KIND_TOGGLE,
             toggle_labels=("允许拆对", "点数各异"),
             blurb="开启后，同点的两张牌可作两个单翼，例如 333444 带 77。"),
        rule("four_pair_as_singles", "四带两单可带一对", KIND_TOGGLE,
             toggle_labels=("允许带一对", "点数各异"),
             blurb="开启后，两张同点牌可作两张单牌，例如 6666 带 77。"),
    ]


def _board_sizes(key, store, default, sizes, name="棋盘"):
    return Setting(key=key, label=name, kind=KIND_CHOICE, store=store, default=default,
                   in_summary=True, choices=tuple(
                       {"value": n, "label": f"{n}×{n}", "blurb": f"使用{n}×{n}棋盘；小盘节奏快，大盘布局空间更大。"}
                       for n in sizes))


def _gomoku_settings():
    return [
        _board_sizes("board_size", "gomoku_size", 15, (9, 13, 15, 19)),
        Setting(key="forbidden", label="黑棋禁手", kind=KIND_TOGGLE,
                store="gomoku_forbidden", default=False, in_summary=True,
                blurb="黑棋禁长连、四四、真三三，恰好五连优先；白棋无禁手。非法位置不可落，不使用比赛开局交换规则。"),
    ]


def _abyss_settings():
    """深渊回声：对局时长、经验节奏和地图大小。"""
    return [
        Setting(
            key="duration", label="对局时长", kind=KIND_CHOICE,
            store="abyss_duration", default=720, in_summary=True,
            choices=(
                {"value": 720, "label": "12 分钟",
                 "blurb": "守卫在战斗进行到 11:00 时出现。短局升级门槛降为 75%，更容易成型；升级选卡暂停战斗计时。"},
                {"value": 1200, "label": "20 分钟",
                 "blurb": "守卫在战斗进行到 18:20 时出现。升级门槛约降 14%；升级选卡暂停战斗计时。"},
                {"value": 1800, "label": "30 分钟",
                 "blurb": "守卫在战斗进行到 27:30 时出现。使用完整升级门槛；升级选卡暂停战斗计时。"},
            ),
        ),
        Setting(
            key="xp_pace", label="经验节奏", kind=KIND_CHOICE,
            store="abyss_xp_pace", default="standard", in_summary=True,
            choices=(
                {"value": "standard", "label": "标准",
                 "blurb": "使用默认的升级经验门槛。"},
                {"value": "fast", "label": "快速",
                 "blurb": "升级门槛降低 20%，更快成型。"},
                {"value": "slow", "label": "慢速",
                 "blurb": "升级门槛提高 20%，更考验搭配与走位。"},
            ),
        ),
        Setting(
            key="map_size", label="地图大小", kind=KIND_CHOICE,
            store="abyss_map_size", default="medium", in_summary=True,
            choices=tuple(
                {"value": size, "label": label,
                 "blurb": f"{abyss.MAP_SIZES[size][0]} × {abyss.MAP_SIZES[size][1]}，{detail}"}
                for size, label, detail in (
                    ("small", "小", "紧凑走位。"),
                    ("medium", "中", "兼顾汇合与探索。"),
                    ("large", "大", "留出更多探索空间。"),
                )
            ) + (
                {"value": "endless", "label": "无尽", "blurb": "地图没有边界，墙壁反弹不会触发，对局时长仍按房规。"},
            ),
        ),
    ]


def _ludo_settings():
    return [
        Setting(key="teams", label="组队", kind=KIND_CHOICE, store="ludo_teams",
                default="off", in_summary=True, blurb="各自控制4架飞机，选择单人竞速或对家组队。", choices=(
                    {"value": "off", "label": "各自为战"},
                    {"value": "2v2", "label": "2v2", "blurb": "恰好4人，对家同队；全队8架到达获胜，队友互不撞机或阻挡；队员认输则整队弃权。"})),
        Setting(key="capture", label="撞机", kind=KIND_TOGGLE,
                store="ludo_capture", default=True,
                blurb="关闭后飞机可共用赛道格，不撞回基地，也不受敌方叠机阻挡。"),
        Setting(key="color_jump", label="同色跳格", kind=KIND_TOGGLE,
                store="ludo_color_jump", default=True,
                blurb="控制落在己方颜色后的额外跳4格；虚线飞行保持原规则。"),
        Setting(key="exact_finish", label="精确到达", kind=KIND_TOGGLE,
                store="ludo_exact_finish", default=True,
                blurb="开启时超过终点按多余步数折返；关闭时到达或超过终点均完成。"),
        Setting(key="animation_speed", label="动画速度", kind=KIND_CHOICE,
                store="ludo_animation_speed", default="normal", choices=(
                    {"value": "slow", "label": "慢"}, {"value": "normal", "label": "标准"},
                    {"value": "fast", "label": "快"}),
                blurb="只调整逐格移动动画时长，不改变骰子、路径或规则裁决。"),
    ]


def _apply_clock(room, value):
    room["chess_clock_seconds"] = value
    if room.get("game") == "xiangqi" and value == 0:
        room["xiangqi_byoyomi_seconds"] = 0


def _apply_byoyomi(room, value):
    if value and not room.get("chess_clock_seconds"):
        raise ValueError("请先选择棋钟主时再设置读秒")
    room["xiangqi_byoyomi_seconds"] = value


def _clock_setting():
    return Setting(key="clock_seconds", label="棋钟", kind=KIND_CHOICE,
                   store="chess_clock_seconds", default=0, in_summary=True, apply=_apply_clock, choices=(
                       {"value": 0, "label": "不限时"}, {"value": 300, "label": "5分钟"},
                       {"value": 600, "label": "10分钟"}, {"value": 1800, "label": "30分钟"}),
                   blurb="双方各自拥有整局用时，轮到行动时扣时；归零判负。")


def _allow_spectators(room, value):
    if room.get("practice") and value:
        raise ValueError("私人练习不开放观战")
    # Epochs revoke old grants even if spectators miss a fast off/on change.
    if room.get("allow_spectators", False) != value:
        room["watch_generation"] = room.get("watch_generation", 0) + 1
    room["allow_spectators"] = value


def _spectator_setting(blurb="房主可在开局前开放只读观战。观战不占座，密码房仍需密码。"):
    return Setting(key="allow_spectators", label="允许观战", kind=KIND_TOGGLE,
                   store="allow_spectators", default=False, apply=_allow_spectators,
                   blurb=blurb)


def _apply_concentration_cards(room, value):
    if type(value) is not int:
        raise ValueError("牌数只能选择 16 或 24 张")
    room["concentration_cards"] = value


_GAMES: dict[str, list[Setting]] = {
    "isle_pack": [Setting(
        key="voyage", label="航程长度", kind=KIND_CHOICE, store="voyage",
        default="standard", in_summary=True,
        choices=tuple(dict(value=value, label=label) for value, (_, _, label) in isle_pack.PRESETS.items()),
        blurb="轻航最多 5 轮，巡航 7 轮，远航 9 轮。先达到目标就获胜，打满后比较胜轮数。")],
    "color_duel": [Setting(
        key="stack_size", label="棋子数量", kind=KIND_CHOICE, store="stack_size",
        default="standard", in_summary=True,
        choices=tuple(dict(value=value, label=label) for value, (_, _, label) in color_duel.PRESETS.items()),
        blurb="两人的棋子数量相同。棋列越长，越需要留意公开的报色记录。")],
    "starfall": [Setting(
        key="battle_mode", label="战场模式", kind=KIND_CHOICE, store="battle_mode",
        default="classic", in_summary=True, choices=starfall_rules.MODES,
        blurb="经典推塔以敌方核心为目标。灵脉争夺可通过独占河道据点获胜。"),
        _spectator_setting("不限参赛人数。观众不占座，可看比分、建筑和双方都能看到的单位。密码房仍需密码。")],
    "minesweeper": _mine_settings(),
    "luzhanqi": [*_luzhanqi_settings(), Setting(
        key="setup_timeout", label="布阵时限", kind=KIND_CHOICE,
        store="luzhanqi_setup_timeout", default=0, in_summary=True,
        choices=({"value": 0, "label": "不限时"}, {"value": 30, "label": "30秒"}, {"value": 60, "label": "60秒"},
                 {"value": 120, "label": "120秒"}),
        blurb="时间到后自动确认当前合法阵型，保留已经完成的布阵。")],
    "stasis": [*_stasis_settings(), _spectator_setting()],
    "battleship": _battleship_settings(),
    "tetris": _tetris_settings(),
    "uno": [_uno_preset_setting(), *_uno_rule_settings(), _spectator_setting()],
    "doudizhu": _doudizhu_settings(),
    "undercover": [
        Setting(
            key="undercover_word_categories", label="词语类别", kind=KIND_MULTI_CHOICE,
            store="undercover_word_categories", default=tuple(undercover.WORD_CATEGORIES), in_summary=True,
            choices=tuple({"value": key, "label": label} for key, (label, _) in undercover.WORD_CATEGORIES.items()),
            blurb="至少选择一类。开局从所选类别的所有词对中随机抽取一对。",
        ),
        Setting(
            key="undercover_count", label="卧底人数", kind=KIND_CHOICE,
            store="undercover_count", default="auto", in_summary=True,
            choices=({"value": "auto", "label": "卧底自动"}, *(
                {"value": n, "label": f"卧底 {n} 人"} for n in range(undercover.MAX_UNDERCOVER + 1)
            )),
            blurb="自动档下 4–6 人有 1 名卧底，7–9 人有 2 名。选择 0 人时，至少需要 1 名白板。",
        ),
        Setting(
            key="undercover_whiteboard_count", label="白板人数", kind=KIND_CHOICE,
            store="undercover_whiteboard_count", default=0, in_summary=True,
            choices=tuple({"value": n, "label": f"白板 {n} 人"} for n in range(undercover.MAX_WHITEBOARDS + 1)),
            blurb="白板没有词，仍要发言和投票，与卧底同阵营。开局至少需要 2 名平民。",
        ),
    ],
    "fruit_bell": [
        Setting(
            key="fruit_bell_mode", label="玩法", kind=KIND_CHOICE, store="fruit_bell_mode",
            default="classic", in_summary=True,
            choices=(
                {"value": "classic", "label": "经典版", "blurb": "轮流翻牌，恰好五个抢铃，以持牌数结算。"},
                {"value": "simple", "label": "简化版", "blurb": "自动亮牌，按果单抢铃，30 拍后按积分结算。"},
            ),
        ),
        Setting(
            key="fruit_bell_pace", label="节奏", kind=KIND_CHOICE, store="fruit_bell_pace",
            default="standard", in_summary=True,
            choices=(
                {"value": "standard", "label": "标准", "blurb": "经典版观察期 1.1 秒，简化版抢铃窗最长 2 秒。"},
                {"value": "relaxed", "label": "舒缓", "blurb": "经典版观察期 1.8 秒，简化版抢铃窗最长 3.2 秒。"},
            ),
        ),
    ],
    "concentration": [
        Setting(
            key="concentration_cards", label="牌数", kind=KIND_CHOICE,
            store="concentration_cards", default=concentration.DEFAULT_CARD_COUNT,
            in_summary=True, apply=_apply_concentration_cards,
            choices=(
                {"value": 16, "label": "快局 · 16 张", "blurb": "4 列 × 4 行，共 8 对。"},
                {"value": 24, "label": "标准局 · 24 张", "blurb": "4 列 × 6 行，共 12 对。"},
            ),
        ),
        Setting(
            key="concentration_reveal_pace", label="亮牌节奏", kind=KIND_CHOICE,
            store="concentration_reveal_pace", default=concentration.DEFAULT_REVEAL_PACE, in_summary=True,
            choices=(
                {"value": "standard", "label": "标准", "blurb": "配中亮牌约 0.7 秒，失配亮牌 1.5 秒。"},
                {"value": "relaxed", "label": "舒缓", "blurb": "配中亮牌 2 秒，失配亮牌 5 秒，方便全桌看清牌面。"},
            ),
        ),
    ],
    "gomoku": [*_gomoku_settings(), _clock_setting()],
    "reversi": [_board_sizes("board_size", "reversi_size", 8, (6, 8, 10)), _clock_setting()],
    "dots": [_board_sizes("dots", "dots_count", 5, (4, 5, 6), "点阵")],
    "connect4": [Setting(key="popout", label="PopOut弹出", kind=KIND_TOGGLE,
                         store="connect4_popout", default=False, in_summary=True,
                         blurb="可选择落子或弹出自己最底下一枚；全盘重判四连，双方同时四连时行动方胜，相同局面及行动方第三次出现和棋。")],
    "ludo": _ludo_settings(),
    "abyss": _abyss_settings(),
    "ridge": [
        Setting(key="area", label="徒步目的地", kind=KIND_CHOICE, store="ridge_area",
                default="songhu", in_summary=True,
                choices=tuple({"value": key, "label": info["name"],
                               "blurb": info["region"] + " · " + info["note"]}
                              for key, info in RIDGE_AREAS.items())),
    ],
    "harvest": [
        Setting(key="season", label="收获季目标", kind=KIND_CHOICE, store="harvest_mode",
                default="standard", in_summary=True, choices=(
                    {"value": "short", "label": "短季", "blurb": "产量目标较低，适合快速体验五座磨坊。"},
                    {"value": "standard", "label": "标准季", "blurb": "一起规划路线和分工，充分利用设备改良和助手。"},
                    {"value": "long", "label": "丰收长季", "blurb": "更高的累计产量目标，适合长期经营和探索远处麦田。"},
                    {"value": "rush", "label": "丰收冲刺", "blurb": "三分钟内恢复五座磨坊，三选一改装，团队继续冲击高分。需使用 1.51.20 或更新客户端。"},
                    {"value": "years", "label": "三年丰收", "blurb": "三年接力修复、扩建和联营。保留设备与科技，可投入丰收印，轮换丰产麦。"},
                )),
        Setting(key="region", label="农场地区", kind=KIND_CHOICE, store="harvest_region",
                default="prairie", in_summary=True, choices=(
                    {"value":"prairie", "label":"风穗原野","blurb":"开阔麦田、起伏缓坡和五座风车。"},
                    {"value":"rail", "label":"赤岩高原","blurb":"在高架列车发车前备好四种高粱，车厢装得越多加成越高。需使用 1.51.18 或更新客户端。"},
                    {"value":"terrace", "label":"云溪梯田","blurb":"沿四级稻田开通水车，分区收割可提高全队产量。需使用 1.51.11 或更新客户端。"},
                )),
    ],
    "fish": [
        Setting(key="map_size", label="海域大小", kind=KIND_CHOICE, store="fish_map_size",
                default="medium", in_summary=True,
                choices=tuple({"value": key, "label": label} for key, label in
                              (("small", "小海域"), ("medium", "中海域"), ("large", "大海域")))),
        Setting(key="items", label="游戏道具", kind=KIND_TOGGLE, store="fish_items",
                default=True, in_summary=True, blurb="海流珠加速，护盾珠抵挡一次吞食。"),
        Setting(key="events", label="海域事件", kind=KIND_TOGGLE, store="fish_events",
                default=True, in_summary=True, blurb="鱼群迁徙带来小鱼，急流加快野生鱼游速。"),
    ],
    "xiangqi": [_clock_setting(), Setting(
        key="byoyomi_seconds", label="读秒", kind=KIND_CHOICE,
        store="xiangqi_byoyomi_seconds", default=0, apply=_apply_byoyomi,
        choices=({"value": 0, "label": "无读秒"}, {"value": 10, "label": "10秒"},
                 {"value": 30, "label": "30秒"}),
        blurb="仅开启棋钟后可设：主时耗尽后每回合使用一段读秒；读秒归零判负。"), Setting(
        key="allow_undo", label="人机局悔棋", kind=KIND_TOGGLE,
        store="xiangqi_allow_undo", default=False,
        blurb="仅人机练习对局中房主可悔棋，每次回退双方各一步。")],
}


# ── 对外 API ────────────────────────────────────────────────


def specs_for(game: str) -> list[Setting]:
    """某个游戏的全部设置（没有就是空表 —— 调用方据此决定要不要显示入口）。"""
    return _GAMES.get(game, [])


def spec_for(game: str, key: str) -> Setting | None:
    """按游戏 + 线上键查一条设置。

    **「游戏匹配」这条校验由它结构性保证**：在 UNO 房里查 `difficulty` 必然查不到，
    于是回到「这个房间没有这项设置」。老代码里 `set_battleship_size` 恰恰漏了这道
    校验（在 UNO 房里也能改海战棋尺寸）。
    """
    for spec in specs_for(game):
        if spec.key == key:
            return spec
    return None


def value_of(spec: Setting, room: dict):
    """这一项当前生效的值。

    **`None` 一律当成「还没设过」退回默认值** —— 深空休眠的地图就是这样：`create_room`
    刻意写的是 `room["stasis_map_id"] = None`（默认图由引擎自己兜底），
    `room.get(store, default)` 那种写法在这里取不到默认值，会让大厅显示成空的。
    """
    if spec.read is not None:
        return spec.read(room)
    value = room.get(spec.store)
    return spec.default if value is None else value


def coerce(spec: Setting, value):
    """把客户端传来的值校验成合法取值，非法一律**抛中文错误**。

    静默忽略是不行的：房主点了芯片、界面上却什么也没变，在本项目就是「点了没反应」。
    """
    if spec.kind == KIND_TOGGLE:
        if not isinstance(value, bool):
            raise ValueError(f"「{spec.label}」只能是开或关")
        return value
    if spec.kind == KIND_MULTI_CHOICE:
        if isinstance(value, dict) and value.keys() == {"option"}:
            option = value.get("option")
            if type(option) in (str, int) and any(choice["value"] == option for choice in spec.choices):
                return option
        raise ValueError(f"「{spec.label}」没有这个取值")
    # `True == 1` 在 Python 里成立，得先把它挡掉，否则开关能冒充数字档位。
    if isinstance(value, bool):
        raise ValueError(f"「{spec.label}」没有这个取值")
    for choice in spec.choices:
        if type(choice["value"]) is type(value) and choice["value"] == value:
            return value
    raise ValueError(f"「{spec.label}」没有这个取值")


def apply(room: dict, spec: Setting, value) -> None:
    """写进房间（调用方负责先 `coerce`）。"""
    if spec.apply is not None:
        spec.apply(room, value)
    elif spec.kind == KIND_MULTI_CHOICE:
        # Apply the tap to the latest server state, even if the client has not received the last lobby update.
        current = set(value_of(spec, room)).symmetric_difference({value})
        if not current:
            raise ValueError(f"「{spec.label}」至少保留一项")
        room[spec.store] = [choice["value"] for choice in spec.choices if choice["value"] in current]
    else:
        room[spec.store] = value


def label_of(spec: Setting, room: dict, value) -> str:
    """当前值的中文名（摘要与只读视图都用它）。"""
    if spec.value_label is not None:
        return spec.value_label(room, value)
    if spec.kind == KIND_TOGGLE:
        return spec.toggle_labels[0] if value else spec.toggle_labels[1]
    if spec.kind == KIND_MULTI_CHOICE:
        if len(value) == len(spec.choices):
            return "全部类别"
        return "、".join(choice["label"] for choice in spec.choices if choice["value"] in value)
    for choice in spec.choices:
        if choice["value"] == value:
            return choice["label"]
    return spec.fallback_label or str(value)


def items_for(game: str, room: dict) -> list[dict]:
    """`room.settings` 的完整载荷（客户端直接渲染，不认识任何 key 的语义）。"""
    return [_item_json(spec, room) for spec in specs_for(game)]


def _item_json(spec: Setting, room: dict) -> dict:
    value = value_of(spec, room)
    item = {
        "key": spec.key,
        "label": spec.label,
        "kind": spec.kind,
        "value": value,
        "value_label": label_of(spec, room, value),
        "blurb": spec.blurb,
    }
    if spec.choices:
        item["choices"] = [{"value": c["value"], "label": c["label"],
                            "blurb": c.get("blurb", spec.blurb)} for c in spec.choices]
    if spec.kind == KIND_TOGGLE:
        # 开关也按「一排芯片」渲染（两个状态各一枚），所以两个状态的中文名都要给 ——
        # 否则客户端只能写死「开 / 关」，而军棋那条叫「公开 / 不公开」。
        item["toggle_labels"] = list(spec.toggle_labels)
    if spec.visible_when:
        item["visible_when"] = dict(spec.visible_when)
    if spec.in_summary:
        item["in_summary"] = True
    return item
