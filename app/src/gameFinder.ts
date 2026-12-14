import type { HomeGameEntry, GameCategoryKey } from './games';

type Key = HomeGameEntry['key'];
export type Category = GameCategoryKey | 'all';
export type Shelf = 'all' | 'stars' | 'recent';

/** Produce both display text and search metadata from the same directory entry. */
export function playerBadge(min: number, max: number | null, label: string) {
  const range = max === null ? min + ' 人起' : (min === max ? min : min + '–' + max) + ' 人';
  return { players: [min, max] as const, badge: range + ' · ' + label };
}

// Explicit syllables avoid guessing readings such as 藏、行、重. Initials are generated below.
const aliases: Record<Key, readonly [string, ...string[]]> = {
  gomoku: ['wu zi qi', '五连棋', '连珠', '五子连珠', 'gobang', 'fiveinarow'],
  xiangqi: ['zhong guo xiang qi', '象棋', '象棋对战', 'xq', 'chinesechess'],
  luzhanqi: ['jun qi', '军旗', '陆战棋', 'luzhanqi', 'lzq', '翻棋'],
  reversi: ['fan zhuan qi', '黑白棋', '翻棋', 'heibaiqi', 'hbq', 'othello'],
  connect4: ['zhong li si zi qi', '四子棋', '四连棋', '四子连珠', '四连珠', '四连', '重力棋', 'szq', 'connectfour'],
  isle_pack: [
    'fu dao shou tuan', '自走棋', '宠物自走棋', '动物自走棋', '萌宠', '兽团', '浮岛', '自动战斗', '五宠', '连携', '召唤', 'combo',
    '宠物', '动物', '养成', '排阵', '阵容', 'auto battler', 'auto chess', 'zizouqi', 'zzq',
  ],
  color_duel: [
    'cang se dui jue',
    '藏色',
    '报色',
    '猜色',
    '彩棋',
    '颜色棋',
    '猜颜色',
    '色棋',
    '藏颜色',
    '藏色棋',
    '猜色棋',
    '彩色棋',
    'zsdj',
  ],
  uttt: ['zhong ji jing zi qi', '井字棋', '三连棋', 'jjq', 'tic tac toe', '九宫格'],
  dots: ['dian ge qi', '画格子', '点格', '点线棋', '圈地', 'dotsandboxes'],
  battleship: ['hai zhan qi', '海战', '舰队', '战舰', '猜船'],
  uno: ['uno ka pai', '优诺', '乌诺', '变色牌', 'uno牌'],
  doudizhu: ['dou di zhu', '扑克', '三人扑克', '打牌'],
  guandan: ['guan dan', '惯蛋', '贯蛋', '扑克', '打牌', '升级'],
  concentration: ['jing shen shuai ruo', '记忆翻牌', '记忆力', '翻牌', '配对', 'memory'],
  fruit_bell: ['guo lan qiang ling', '水果铃', '抢铃', '抢铃铛', '德国心脏病', '反应力'],
  ludo: ['fei xing qi', '飞行', '飞机棋', '骰子'],
  turtle_soup: ['hai gui tang', '海龟', '汤面', '猜谜', '猜故事', '推理'],
  undercover: ['shui shi wo di', 'shei shi wo di', '卧底', '聚会', '猜词', '推理', '白板'],
  '2048': ['2048 jing su', '数字合成', '合成数字', '二零四八'],
  tetris: ['e luo si fang kuai dui zhan', 'elsfk', '俄罗斯', '消方块', '消行'],
  minesweeper: ['sao lei', '踩雷', '扫地雷', '挖雷', '排雷'],
  spider: ['zhi zhu zhi pai', '蜘蛛牌', '纸牌接龙', '扑克', 'solitaire'],
  harvest: ['feng sui yuan ye', '丰收冲刺', '改装', '三分钟', 'chi yan gao yuan', '赤岩高原', '高粱', '列车', '货运', '火车', '工坊', '配方', '磨粉', '谷物加工', '四季宴', 'yun xi ti tian', '云溪梯田', '寻宝', '风仪', '铜齿', '水车', '收稻谷', '增量', '联机', '3D', '开放世界', '种田', '割麦子', '农场', '丰收', '科技树', '麦田', '订单', '收割机', '风车'],
  fish: ['chao xi yu qun', '大鱼吃小鱼', '吃鱼', '吞噬', '海底'],
  gold_miner: [
    'kuang mai jing su',
    '黄金矿工',
    '矿工',
    '挖矿',
    '抓金子',
    'hjkg',
    'huangjinkuangong',
    'huangjinkuang-gong',
  ],
  starfall: ['xing yun xia gu', '峡谷', 'moba', '推塔', '团战', '灵脉', '5v5', '对线', '多人对战'],
  abyss: ['shen yuan hui sheng', '深海', '生存', '打怪', '怪潮'],
  stasis: ['shen kong xiu mian', '太空', '塔防', '守门', '防守', '守舱'],
  paperwing: ['hu shang zhi yi', '纸飞机', '飞机', '飞行', '滑翔', '穿环', '上海', '黄浦江', '外滩', '陆家嘴', '东方明珠', 'zhi fei ji', 'paper plane', 'paperwing', '3d', '取景', '明信片'],
  masque: ['qi mian ju chang', '扑克', '卡牌', '小丑牌', '小丑', '丑角', '肉鸽', '构筑', '戏面', '筹码', 'poker', 'roguelike', 'masque'],
  wild: ['ye jing zhui zong', '风雪', '天气', '洋流', '雨雪', '幼伴', '喂养', '同行', '育幼', '觅食', '游隼', 'you sun', 'falcon', '追风列岛', '回旋', '空中追逐', '归途', '试炼', '计时', '奖章', '野境', '虎鲸', 'hu jing', 'orca', '鲸湾', '海洋', '围猎', '雪豹', '雪岭', 'leopard', '灰狼', '金雕', '水獭', '潜水', '捕鱼', '游泳', 'otter', '飞行', '鹰', 'eagle', '动物', '捕猎', '狩猎', '追猎', '开放世界', '3d', '模拟器', 'wolf', 'wild'],
  ridge: ['wu ling xing ji', '合影', '旅伴', '结伴', '联机', '单机', '拍照', '雾岭', '喀纳斯', '新疆', '羊卓雍措', '羊湖', '西藏', '漓江', '桂林', '张家界', '武陵源', '敦煌', '月牙泉', '鸣沙山', '爬山', '徒步', '摄影', '动物', '相机', '开放世界', '3d', '徒步模拟器', 'hike', 'wildlife'],
  cape: ['jia wan hang xian', '航海', '海湾', '船', '开船', '驾驶', '船艇', '3d', '模拟器', '快艇', '搜救', '靠泊', 'boat'],
  revolution: ['shu yan', '数演', '数研', '增量', '进化', '奇点', '挂机', '经营', '放置'],
  lighthouse: ['chao xi deng ta', '灯塔', '海岛', '航海', '挂机', '经营', '放置'],
};

const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[·._\s\-–]+/g, '');

export function indexGames(games: HomeGameEntry[], groups: { key: GameCategoryKey; name: string }[]) {
  return games.map(game => {
    const [spelling, ...other] = aliases[game.key];
    const initials = spelling
      .split(' ')
      .map(s => s[0])
      .join('');
    return {
      game,
      names: [game.title, game.short, game.key, spelling, initials, ...other].map(normalize),
      tags: [game.desc, game.badge, groups.find(c => c.key === game.category)?.name ?? ''].map(normalize),
    };
  });
}

export function supportsParty(g: HomeGameEntry, size: number) {
  const [low, high] = g.players;
  return !size || (size >= low && (high == null || size <= high));
}

// Search is local. A two-person query also includes larger rooms that can start with two.
export function findGames(
  index: ReturnType<typeof indexGames>,
  query: string,
  category: Category,
  party: number,
  shelf?: readonly Key[],
) {
  const words = query.normalize('NFKC').trim().split(/\s+/).map(normalize).filter(Boolean);
  const results: { game: HomeGameEntry; rank: number; order: number }[] = [];
  for (const [i, { game, names, tags }] of index.entries()) {
    if (category !== 'all' && category !== game.category && !(category === 'single' && game.key === 'ridge')) continue;
    if (category === 'single' && party > 1) continue;
    if (!supportsParty(game, party)) continue;
    const order = shelf ? shelf.indexOf(game.key) : i;
    if (order < 0) continue;
    let rank = 0;
    for (const word of words) {
      const count = /^(\d+|[一二两双三四五六七八九十单])人$/.exec(word)?.[1];
      if (count) {
        const n =
          Number(count) || '零一二三四五六七八九十'.indexOf(count.replace(/[两双]/, '二').replace('单', '一'));
        if (n < 1 || (category === 'single' && n > 1) || !supportsParty(game, n)) {
          rank = Infinity;
          break;
        }
        if (game.players[0] !== game.players[1]) rank += 1;
      } else if (names.includes(word)) {
        continue;
      } else if (names.some(s => s.startsWith(word))) rank += 1;
      else if (names.some(s => s.includes(word))) rank += 2;
      else if (tags.some(s => s.includes(word))) rank += 3;
      else {
        rank = Infinity;
        break;
      }
    }
    if (Number.isFinite(rank)) results.push({ game, rank, order });
  }
  return results.sort((a, b) => a.rank - b.rank || a.order - b.order).map(r => r.game);
}
