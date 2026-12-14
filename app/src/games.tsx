import React from 'react';
import { playerBadge } from './gameFinder';
import { Ionicons } from '@expo/vector-icons';
import {
  GomokuIcon, MineIcon, ReversiIcon, BattleshipIcon, DotsIcon, LudoIcon,
  Game2048Icon, XiangqiIcon, ConnectFourIcon, TetrisIcon, UnoIcon, StasisIcon,
  LuzhanqiIcon, SpiderIcon, UltimateTicTacToeIcon, AbyssIcon, TurtleSoupIcon, UndercoverIcon, DoudizhuIcon, GuandanIcon, FishIcon, ConcentrationIcon, FruitBellIcon, GoldMinerIcon, StarfallIcon, ColorDuelIcon, IslePackIcon, RevolutionIcon, CapeIcon, RidgeIcon, WildIcon, HarvestIcon, MasqueIcon, PaperwingIcon,
} from './icons';

/**
 * 游戏目录 —— **游戏名的唯一来源**。
 *
 * 在这之前，同一个游戏的名字散在**七处**：`GamesTab`（卡片标题）、`RoomsTab`
 * （建房芯片 + 房间卡片徽标）、`navigation.tsx`（对局页标题）、`RoomScreen`
 * （游戏类型行）、`HistoryScreen.GAME_LABELS`（战绩列表）、`docs/使用指南.md`、
 * `docs/接口协议.md`。**漏一处就是同一个游戏两个名字** —— 2048 当初正是这样：
 * 卡片 / 导航 / 战绩叫「2048 对战」，帮助标题与文档叫「2048 竞速」。
 *
 * 现在客户端这一侧只剩这一份（两份文档仍要手工同步，但那是给人看的说明，
 * 不在其他页面重复维护）。加游戏还要在 gameFinder.ts 填准确的拼音和别名，
 * 以及更新图标、帮助和服务端白名单等接线。
 */

/** 服务端的 `game` 值。帮助系统 `GAME_HELP` 也拿它当键（少一个游戏会编译不过）。 */
export type GameKey =
  | 'gomoku' | 'minesweeper' | 'reversi' | 'battleship' | 'dots' | 'ludo'
  | '2048' | 'xiangqi' | 'connect4' | 'tetris' | 'uno' | 'stasis' | 'luzhanqi' | 'spider' | 'uttt' | 'abyss'
  | 'turtle_soup' | 'undercover' | 'doudizhu' | 'guandan' | 'fish' | 'ridge' | 'harvest' | 'concentration' | 'fruit_bell' | 'gold_miner' | 'starfall' | 'color_duel' | 'isle_pack';

export type GameCategoryKey = 'board' | 'table' | 'solo' | 'coop' | 'single' | 'arena';

export interface GameEntry {
  key: GameKey;
  /** **全名**。主页卡片、对局页标题、房间页顶栏、战绩列表都用它。 */
  title: string;
  /**
   * **短名**。只给「一行排不下、必须压到两三个字」的地方用：建房芯片、
   * 房间列表的徽标胶囊。与 `title` 相同的游戏就不必另起一个名字。
   */
  short: string;
  /** 一句话说明「这游戏是什么」，**不写「这版改了什么」**（见 CLAUDE.md）。 */
  desc: string;
  /** 徽标只放人数 + 玩法，**不写「可人机」**（十个游戏都支持，标了反而不一致）。 */
  badge: string;
  players: readonly [minimum: number, maximum: number | null];
  category: GameCategoryKey;
  /** 建房芯片与房间徽标上的 Ionicons 图标名（`icons.tsx` 那套矢量图是给主页大卡片用的）。
   *  类型直接借 Ionicons 自己的联合类型 —— 写错一个图标名当场编译不过。 */
  ionicon: React.ComponentProps<typeof Ionicons>['name'];
  Icon: ({ size }: { size?: number }) => React.ReactElement;
}

/** 分类顺序与说明（v1.16）。按**玩法形态**分，不按题材分 —— 找游戏时想的是
 *  「我要一局棋」/「想拉几个人围一桌」，而不是「我想玩个海上的」。 */
export const GAME_CATEGORIES: { key: GameCategoryKey; name: string; blurb: string }[] = [
  { key: 'board', name: '棋类对战', blurb: '两人轮流落子，一局定胜负' },
  { key: 'table', name: '多人桌游', blurb: '出牌、排阵、掷骰或推理' },
  { key: 'solo', name: '各玩各的', blurb: '同时开打，各自算成绩' },
  { key: 'arena', name: '团队竞技', blurb: '分队对抗，协同推塔' },
  { key: 'coop', name: '合作', blurb: '一起扛同一局，输赢同担' },
];

export const GAMES: GameEntry[] = [
  { key: 'gomoku', title: '五子棋', short: '五子棋', desc: '经典对战，先连五子者胜',
    ...playerBadge(2, 2, '对战'), category: 'board', ionicon: 'ellipse', Icon: GomokuIcon },
  { key: 'xiangqi', title: '中国象棋', short: '中国象棋', desc: '车马炮相仕帅，将死对方主帅',
    ...playerBadge(2, 2, '对战'), category: 'board', ionicon: 'shield-half', Icon: XiangqiIcon },
  { key: 'luzhanqi', title: '军棋', short: '军棋', desc: '司令军长工兵地雷，明棋或暗棋夺军旗',
    ...playerBadge(2, 2, '对战'), category: 'board', ionicon: 'flag', Icon: LuzhanqiIcon },
  { key: 'reversi', title: '翻转棋', short: '翻转棋', desc: '经典奥赛罗，夹住翻转对方棋子',
    ...playerBadge(2, 2, '对战'), category: 'board', ionicon: 'disc', Icon: ReversiIcon },
  { key: 'connect4', title: '重力四子棋', short: '重力四子棋', desc: '选列落子，先连四子者胜',
    ...playerBadge(2, 2, '对战'), category: 'board', ionicon: 'apps', Icon: ConnectFourIcon },
  { key: 'color_duel', title: '藏色对决', short: '藏色对决', desc: '暗排一列彩棋，轮流报色清空对手棋列',
    ...playerBadge(2, 2, '暗棋推理'), category: 'board', ionicon: 'color-palette-outline', Icon: ColorDuelIcon },
  { key: 'uttt', title: '终极井字棋', short: '终极井字棋', desc: '落子指定对手战场，赢下三盘连成一线',
    ...playerBadge(2, 2, '对战'), category: 'board', ionicon: 'apps-outline', Icon: UltimateTicTacToeIcon },
  { key: 'dots', title: '点格棋', short: '点格棋', desc: '画边封格，格子多者胜',
    ...playerBadge(2, 2, '对战'), category: 'board', ionicon: 'git-network-outline', Icon: DotsIcon },
  { key: 'battleship', title: '海战棋', short: '海战棋', desc: '布阵炮击，击沉对方全部舰船',
    ...playerBadge(2, 2, '对战'), category: 'board', ionicon: 'boat', Icon: BattleshipIcon },

  { key: 'isle_pack', title: '浮岛兽团', short: '浮岛兽团', desc: '五宠排队，召唤、追击、破盾连携',
    ...playerBadge(2, 2, '宠物自走棋'), category: 'table', ionicon: 'paw-outline', Icon: IslePackIcon },
  { key: 'uno', title: 'UNO 卡牌', short: 'UNO', desc: '经典卡牌对战，先出完手牌者胜',
    ...playerBadge(2, 4, '轮流行动'), category: 'table', ionicon: 'albums', Icon: UnoIcon },
  { key: 'doudizhu', title: '斗地主', short: '斗地主', desc: '叫分定地主，两名农民联手争先出完手牌',
    ...playerBadge(3, 3, '轮流出牌'), category: 'table', ionicon: 'layers-outline', Icon: DoudizhuIcon },
  { key: 'guandan', title: '掼蛋', short: '掼蛋', desc: '四人两副牌，和对家配合升级过 A',
    ...playerBadge(4, 4, '组队出牌'), category: 'table', ionicon: 'copy-outline', Icon: GuandanIcon },
  { key: 'concentration', title: '精神衰弱', short: '精神衰弱', desc: '记住牌的位置，翻出相同点数的扑克牌',
    ...playerBadge(2, 4, '记忆配对'), category: 'table', ionicon: 'grid-outline', Icon: ConcentrationIcon },
  { key: 'fruit_bell', title: '果篮抢铃', short: '果篮抢铃', desc: '看清桌上的水果，数到刚刚好就抢铃',
    ...playerBadge(2, 6, '反应对战'), category: 'table', ionicon: 'notifications-outline', Icon: FruitBellIcon },
  { key: 'ludo', title: '飞行棋', short: '飞行棋', desc: '掷骰起飞，撞敌回基地抢先终点',
    ...playerBadge(2, 4, '对战'), category: 'table', ionicon: 'airplane', Icon: LudoIcon },
  { key: 'turtle_soup', title: '海龟汤', short: '海龟汤', desc: 'AI 主持答疑，和朋友一起还原隐藏真相',
    ...playerBadge(1, 8, 'AI 主持'), category: 'coop', ionicon: 'help-circle-outline', Icon: TurtleSoupIcon },
  { key: 'undercover', title: '谁是卧底', short: '谁是卧底', desc: '偷偷看词，轮流给线索，投票找卧底',
    ...playerBadge(4, 9, 'AI 人机'), category: 'table', ionicon: 'search-outline', Icon: UndercoverIcon },

  { key: '2048', title: '2048 竞速', short: '2048', desc: '同序列公平竞速，比谁先合成 2048',
    ...playerBadge(1, 4, '竞速'), category: 'solo', ionicon: 'calculator-outline', Icon: Game2048Icon },
  { key: 'tetris', title: '俄罗斯方块对战', short: '俄罗斯方块',
    desc: '同序列公平竞速，消多行给对手顶攻击行',
    ...playerBadge(1, 4, '竞速'), category: 'solo', ionicon: 'cube', Icon: TetrisIcon },
  { key: 'minesweeper', title: '扫雷', short: '扫雷', desc: '同盘竞速排雷，比谁挖得多',
    ...playerBadge(1, 4, '竞速'), category: 'solo', ionicon: 'warning-outline', Icon: MineIcon },
  { key: 'spider', title: '蜘蛛纸牌', short: '蜘蛛纸牌', desc: '各自整理黑桃顺牌，收齐八组 K 到 A',
    ...playerBadge(1, 4, '独立牌桌'), category: 'solo', ionicon: 'layers', Icon: SpiderIcon },

  { key: 'fish', title: '潮汐鱼群', short: '潮汐鱼群', desc: '同游一片海，吞小鱼、躲大鱼，比谁长得快',
    ...playerBadge(1, 4, '同图竞速'), category: 'solo', ionicon: 'fish-outline', Icon: FishIcon },
  { key: 'gold_miner', title: '矿脉竞速', short: '矿脉竞速', desc: '看准角度出钩，在计时结束前收回高分矿物',
    ...playerBadge(1, 3, '同井抢矿'), category: 'solo', ionicon: 'hammer-outline', Icon: GoldMinerIcon },
  { key: 'starfall', title: '星陨峡谷', short: '星陨峡谷', desc: '七位英雄，两档天赋，推塔或争夺灵脉',
    ...playerBadge(1, null, '自由组队'), category: 'arena', ionicon: 'diamond', Icon: StarfallIcon },
  { key: 'ridge', title: '雾岭行记', short: '雾岭行记', desc: '独行或结伴走访六处山水，在雪峰与河湾前合影',
    ...playerBadge(1, 6, '3D 徒步'), category: 'coop', ionicon: 'trail-sign-outline', Icon: RidgeIcon },
  { key: 'harvest', title: '风穗原野', short: '风穗原野', desc: '开收获车穿过麦浪，和伙伴一起修复五座磨坊',
    ...playerBadge(1, 6, '增量经营'), category: 'coop', ionicon: 'leaf', Icon: HarvestIcon },
  { key: 'abyss', title: '深渊回声', short: '深渊回声', desc: '潜入沉没回收站，合力打退深海怪潮',
    ...playerBadge(1, 4, '合作'), category: 'coop', ionicon: 'water-outline', Icon: AbyssIcon },
  { key: 'stasis', title: '深空休眠', short: '深空休眠', desc: '实时合作守舱，打死静默体',
    ...playerBadge(2, 6, '合作'), category: 'coop', ionicon: 'planet', Icon: StasisIcon },
];

const BY_KEY: Record<string, GameEntry> = Object.fromEntries(GAMES.map((g) => [g.key, g]));

/** 全名。未知 key 原样返回 —— 服务端加了新游戏而客户端还没更新时，
 *  显示原始 key 总好过显示「五子棋」（旧代码的兜底正是这样，会张冠李戴）。 */
export function gameTitle(key: string): string {
  return BY_KEY[key]?.title ?? key;
}

/** 短名。同上，未知 key 退回全名。 */
export function gameShort(key: string): string {
  return BY_KEY[key]?.short ?? key;
}

/** 建房芯片与房间徽标上的 Ionicons 图标名。 */
export function gameIonicon(key: string): React.ComponentProps<typeof Ionicons>['name'] {
  return BY_KEY[key]?.ionicon ?? 'ellipse';
}

export const HOME_GAME_CATEGORIES: typeof GAME_CATEGORIES = [
  ...GAME_CATEGORIES,
  { key: 'single', name: '单机游戏', blurb: '一个人玩，随时续玩' },
];

export type HomeGameEntry = Omit<GameEntry, 'key'> & { key: GameKey | 'lighthouse' | 'revolution' | 'cape' | 'wild' | 'masque' | 'paperwing' };

export const HOME_GAMES: HomeGameEntry[] = [
  ...GAMES,
  { key: 'paperwing', title: '沪上纸翼', short: '沪上纸翼', desc: '驾驶纸飞机穿越浦江，借风绕行陆家嘴',
    ...playerBadge(1, 1, '3D 飞行'), category: 'single', ionicon: 'paper-plane-outline', Icon: PaperwingIcon },
  { key: 'masque', title: '奇面剧场', short: '奇面剧场', desc: '用扑克搭配百变戏面，叠加倍率，巡演六站',
    ...playerBadge(1, 1, '扑克构筑'), category: 'single', ionicon: 'layers-outline', Icon: MasqueIcon },
  { key: 'cape', title: '岬湾航线', short: '岬湾航线', desc: '驾驶巡航艇出港、接客与搜救',
    ...playerBadge(1, 1, '3D 驾驶'), category: 'single', ionicon: 'boat-outline', Icon: CapeIcon },
  { key: 'wild', title: '野境追踪', short: '野境追踪', desc: '化身六种动物，俯冲追逐或潜海围猎',
    ...playerBadge(1, 1, '3D 追猎'), category: 'single', ionicon: 'paw-outline', Icon: WildIcon },
  { key: 'revolution', title: '数衍', short: '数衍', desc: '从比特走向奇点，离线也能积累资源',
    ...playerBadge(1, 1, '放置进化'), category: 'single', ionicon: 'hardware-chip-outline', Icon: RevolutionIcon },
  {
    key: 'lighthouse', title: '潮汐灯塔', short: '潮汐灯塔',
    desc: '修复海岛灯塔，经营群岛航线', ...playerBadge(1, 1, '放置经营'),
    category: 'single', ionicon: 'boat-outline',
    Icon: ({ size = 44 }) => <Ionicons name="boat-outline" size={size} color="#b17b35" />,
  },
];
