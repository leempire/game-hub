// 品牌与游戏入口矢量图标（react-native-svg，三端一致渲染）。
// 几何参数与 tmp/icon_drafts.html 评审稿一致：六芒星=两个等边三角形叠成，顶点共外接圆。
import React from 'react';
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, Polygon, Rect, Stop, Text } from 'react-native-svg';
// UNO 的牌色直接取 theme（「颜色只有 theme.ts 一个来源」是硬规则——本文件其余
// 图标用的是各自的局部常量，UNO 不再复制一份 hex）
import { unoColors, unoWild, unoInk, unoOnWild, colors, spiderTable, abyssColors, fishColors, fruitBellColors,
  starfallColors, goldMinerColors, duelColors, revolutionColors, isleColors, capeColors, ridgeColors, wildColors, harvestColors, masqueColors, wingColors } from './theme';
// 深空休眠的整套令牌也一律从 theme 取（同上：不在图标里写死 hex）
// **v5 起只剩这一组**：各单位的贴图搬到 `stasisArt.tsx` 了（那边的贴图是
// 「整格 44px 的俯视 sprite」，与这里 64px 的「正面图标」不是一套画法）。
import { stasisSpace, stasisPod, stasisAlert, stasisDoorAlloy, stasisDoorEdge, stasisTurret } from './theme';

const INDIGO = '#4F46E5';
const BOARD = '#DEB887';
const BOARD_LIGHT = '#F0DDBE';
const BOARD_LINE = '#8B6914';
const STONE_BLACK = '#1A1A1A';
const STONE_WHITE = '#F5F5F5';
const STONE_EDGE = '#D4D4D4';
const TILE = '#C7CDD6';
const TILE_LIGHT = '#EDF1F5';
const TILE_DARK = '#98A2B3';

export function HarvestIcon({ size = 56 }: { size?: number }) {
  const c = harvestColors;
  return <Svg width={size} height={size} viewBox="0 0 64 64">
    <Rect x="2" y="2" width="60" height="60" rx="19" fill={c.ink} />
    <Circle cx="31" cy="31" r="25" fill={c.sky}/>
    <Circle cx="44" cy="17" r="7" fill={c.paper}/>
    <Path d="M6 33Q25 25 56 39L51 47 12 48Z" fill={c.leaf}/>
    <Path d="M8 41Q32 28 58 37Q55 59 32 59Q16 59 8 41Z" fill={c.gold}/>
    <Path d="M22 43 26 24 39 24 44 43Z" fill={c.paper} stroke={c.ink} strokeWidth="2"/>
    <Path d="M23 24 32 14 42 24ZM29 43V35Q32 32 35 35V43Z" fill={c.rust} stroke={c.ink} strokeWidth="1.5"/>
    <G rotation="27" origin="32,24">
      {[0,90,180,270].map(r=><Path key={r} d="M32 24V6H26L27 17H32" rotation={r} origin="32,24" stroke={c.ink} strokeWidth="2.2" strokeLinejoin="round" fill={c.gold}/>)}
    </G>
    <Circle cx="32" cy="24" r="3" fill={c.rust} stroke={c.ink} strokeWidth="2"/>
    <Path d="M12 48Q31 39 55 45M19 55Q36 45 52 49M32 59Q38 53 46 54" stroke={c.ochre} strokeWidth="3" fill="none" />
  </Svg>;
}

export function PaperwingIcon({ size = 56 }: { size?: number }) {
  const p = wingColors;
  return <Svg width={size} height={size} viewBox="0 0 64 64">
    <Rect x="2" y="2" width="60" height="60" rx="18" fill={p.navy}/>
    <Circle cx="25" cy="24" r="16" fill={p.coral}/>
    <Path d="M12 46V35H17V46H22V40H30V45H38V37L43 32V45H46V28H51V45H55" fill={p.blue}/>
    <Path d="M8 49Q20 45 32 49T55 49M12 54Q21 51 29 54T48 55" fill="none" stroke={p.mint} strokeWidth={1.8}/>
    <Path d="M8 25L55 11 35 47 27 34 17 38 19 30Z" fill={p.paper} stroke={p.ink} strokeLinejoin="round" strokeWidth={2}/>
    <Path d="M55 11 19 30 17 38 26 31 35 47Z" fill={p.fold}/>
    <Path d="M17 38 55 11 26 31 27 34Z" fill={p.blue}/>
    <Path d="M26 31 55 11 35 47Z" fill={p.white}/>
    <Path d="M32 42 41 36 35 47Z" fill={p.seal}/>
  </Svg>;
}

export function MasqueIcon({ size = 56 }: { size?: number }) {
  const c = masqueColors;
  return <Svg width={size} height={size} viewBox="0 0 64 64">
    <G rotation={-14} origin="26,32">
      <Rect x={7} y={8} width={36} height={48} rx={6} fill={c.berry} stroke={c.ink} strokeWidth={2}/>
      <Rect x={10} y={11} width={30} height={42} rx={4} stroke={c.gold} fill="none"/>
    </G>
    <G rotation={10} origin="37,32">
      <Rect x={16} y={4} width={41} height={54} rx={6} fill={c.felt} stroke={c.ink} strokeWidth={2}/>
      <Rect x={19} y={7} width={35} height={48} rx={4} fill="none" stroke={c.gold} strokeWidth={1.5}/>
      <Path d="M22 22Q31 17 36.5 25Q43 17 51 22Q51 36 36.5 44Q22 36 22 22Z" fill={c.gold}/>
      <Path d="M36.5 25Q43 17 51 22Q51 36 36.5 44Z" fill={c.ivory}/>
      <Path d="M25 25Q32 25 34 31Q27 31 25 25M47 25Q40 25 39 31Q45 31 47 25" fill={c.ink}/>
      <Path d="M36 9L38 14L43 16L38 17L36 22L34 17L29 16L34 14Z" fill={c.gold}/>
      <Path d="M32 35Q36 37 41 35Q36 41 32 35" fill={c.berry}/>
      <Circle cx={36.5} cy={49} r={2} fill={c.gold}/>
    </G>
  </Svg>;
}

export function WildIcon({ size=56 }: {size?:number}){
  const c=wildColors;
  return <Svg width={size} height={size} viewBox="0 0 64 64">
    <Circle cx="32" cy="32" r="30" fill={c.ink}/>
    <Circle cx="32" cy="32" r="27" fill={c.honey}/>
    <Path d="M7 41 22 24 33 38 44 29 58 41A27 27 0 0 1 7 41Z" fill={c.copper}/>
    <Path d="M9 10 24 18Q32 15 40 18L55 10 52 30 57 40 47 40 32 57 17 40 7 40 12 30Z" fill={c.deep}/>
    <Path d="M14 17 21 22 16 28ZM50 17 43 22 48 28Z" fill={c.clay}/>
    <Path d="M32 20 18 28 26 36 32 48 38 36 46 28Z" fill={c.ash}/>
    <Path d="M11 37 19 29 26 38 32 48 38 38 45 29 53 37 46 37 32 53 18 37Z" fill={c.bone}/>
    <Path d="M20 30 29 32 28 37 24 34ZM44 30 35 32 36 37 40 34ZM26 43Q32 41 38 43L32 49Z" fill={c.black}/>
    <Path d="M24 32 28 33 27 35ZM40 32 36 33 37 35Z" fill={c.honey}/>
  </Svg>;
}

export function RidgeIcon({ size = 56 }: { size?: number }) {
  const c = ridgeColors;
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Path d="M32 2 58 16v31L32 62 6 47V16Z" fill={c.ink} />
      <Path d="M32 6 54 18v26L32 57 10 44V18Z" fill={c.blue} />
      <Circle cx="41" cy="20" r="7" fill={c.gold} />
      <Path d="M10 36 28 12 39 27 45 23 54 36V44L32 56 10 44Z" fill={c.pine} />
      <Path d="M15 30 28 12 38 26 30 22 27 28 23 24Z" fill={c.frost} />
      <Path d="M9 42 17 27 24 41 31 33 38 38 48 26 55 42 32 56Z" fill={c.moss} />
      <Path d="M22 45h20l-10 9Z" fill={c.lake} />
      <Rect x="21" y="34" width="25" height="15" rx="4" fill={c.deep} />
      <Path d="M28 35 30 31H37L40 35" fill={c.deep} />
      <Circle cx="33.5" cy="41" r="5.5" fill={c.ink} stroke={c.gold} strokeWidth="2" />
      <Circle cx="35" cy="39.5" r="1.6" fill={c.frost} />
    </Svg>
  );
}

export function CapeIcon({ size = 56 }: { size?: number }) {
  const c = capeColors;
  return <Svg width={size} height={size} viewBox="0 0 64 64">
    <Rect x="1" y="1" width="62" height="62" rx="17" fill={c.night}/>
    <Circle cx="46" cy="17" r="9" fill={c.sun}/>
    <Path d="M3 35L16 21L22 26L32 14L61 38V43H3Z" fill={c.teal}/>
    <Path d="M18 33L22 20H41L46 32Z" fill={c.white}/>
    <Path d="M22 30L24 23H31V29ZM33 29V23H39L42 30Z" fill={c.slate}/>
    <Path d="M14 20H47L41 16H20Z" fill={c.paper}/>
    <Path d="M8 37L32 26L56 37L45 51H19Z" fill={c.white} stroke={c.deep} strokeWidth="2"/>
    <Path d="M32 27L56 37L45 51H32Z" fill={c.silver}/>
    <Path d="M13 41L32 35L51 41" fill="none" stroke={c.orange} strokeWidth="3"/>
    <Path d="M6 48Q12 43 19 47T32 47T45 47T58 48L53 56L46 60H17L9 55Z" fill={c.sky}/>
    <Path d="M6 48Q12 43 19 47T32 47T45 47T58 48" fill="none" stroke={c.mint} strokeWidth="3"/>
  </Svg>;
}

export function RevolutionIcon({ size = 56 }: { size?: number }) {
  const c = revolutionColors;
  return <Svg width={size} height={size} viewBox="0 0 64 64">
    <Rect x={2} y={2} width={60} height={60} rx={14} fill={c.deep} />
    <Circle cx={32} cy={32} r={22} fill={c.active} />
    <G stroke={c.gold} strokeWidth={2.4} fill="none">
      <Ellipse cx={32} cy={32} rx={27} ry={10} rotation={32} origin="32,32" />
      <Ellipse cx={32} cy={32} rx={27} ry={10} rotation={-32} origin="32,32" />
    </G>
    <Path d="M32 7L48 33L32 57L16 33Z" fill={c.cyan} stroke={c.ink} strokeWidth={1.5} />
    <Path d="M32 8V33H47ZM17 33H32V56Z" fill={c.blue} />
    <Path d="M32 33L47 33L32 56Z" fill={c.active} />
    <Path d="M32 8V56M17 33L32 28L47 33L32 37Z" stroke={c.ink} strokeWidth={1.3} fill={c.ink} />
    <Path d="M9 18Q6 31 37 46Q55 55 55 46M55 18Q58 31 27 46Q9 55 9 46"
      stroke={c.gold} strokeWidth={2.4} fill="none" />
    <Circle cx={17} cy={33} r={3.4} fill={c.deep} stroke={c.gold} strokeWidth={2} />
    <Circle cx={43} cy={49} r={2.5} fill={c.ink} />
  </Svg>;
}

export function IslePackIcon({ size = 56 }: { size?: number }) {
  const c = isleColors;
  return <Svg width={size} height={size} viewBox="0 0 64 64">
    <Rect x="2" y="2" width="60" height="60" rx="14" fill={c.sky} />
    <Circle cx="16" cy="16" r="9" fill={c.pearl} />
    <Path d="M5 41Q10 35 14 39Q18 32 26 40L43 37Q48 29 53 36Q58 35 62 41V45H4Z" fill={c.cloud} />
    <Path d="M11 46L20 56L26 55L34 62L44 54L49 54L54 45Z" fill={c.earth} />
    <Ellipse cx="32" cy="45" rx="22" ry="5" fill={c.lime} stroke={c.moss} strokeWidth="2" />
    <Path d="M12 34Q16 30 15 26Q11 18 15 9L26 17Q33 15 39 17L51 9Q53 22 49 27L54 34Q47 43 32 45Q17 44 12 34Z"
      fill={c.amber} stroke={c.bark} strokeWidth="2.2" strokeLinejoin="round" />
    <Path d="M17 15L23 20L18 24ZM48 15L42 20L47 24Z" fill={c.coral} />
    <Path d="M15 34Q21 30 26 34L32 36L38 34Q44 30 51 34Q42 43 32 44Q22 43 15 34Z" fill={c.cloud} />
    {[24, 41].map(x => <G key={x}><Ellipse cx={x} cy="29" rx="2.8" ry="3.8" fill={c.bark} />
      <Circle cx={x+1} cy="28" r="1.2" fill={c.light} /></G>)}
    <Path d="M28 34Q32 32 36 34Q33 40 28 34Z" fill={c.bark} />
    <Path d="M32 15L34 20L38 21L34 23L32 27L30 23L26 21L30 20Z" fill={c.light} />
    <Path d="M18 41Q32 47 46 41L41 47Q32 51 23 47Z" fill={c.teal} />
    <Circle cx="33" cy="48" r="3.5" fill={c.gold} stroke={c.brass} strokeWidth="1.5" />
  </Svg>;
}

export function ColorDuelIcon({ size = 56 }: { size?: number }) {
  const c = duelColors;
  return <Svg width={size} height={size} viewBox="0 0 64 64">
    <Rect x="2" y="2" width="60" height="60" rx="14" fill={c.board} />
    <Rect x="9" y="6" width="22" height="52" rx="9" fill={c.rail} stroke={c.rim} />
    {[15, 32, 49].map((y, i) => <Circle key={y} cx="20" cy={y} r="7"
      fill={c.faces[i]} stroke={c.edges[i]} strokeWidth="1.6" />)}
    <Path d="M20 11L24 18H16ZM20 28L24 32L20 36L16 32Z" fill={colors.white} />
    <Circle cx="20" cy="49" r="3" fill="none" stroke={colors.white} strokeWidth="2" />
    <Rect x="36" y="6" width="19" height="52" rx="9" fill={c.inner} stroke={c.rim} />
    <Path d="M45.5 10L50 15L45.5 20L41 15ZM45.5 44L50 49L45.5 54L41 49Z" fill={c.rim} />
    <Path d="M41 31V28a4.5 4.5 0 0 1 9 0V31" stroke={c.gold} strokeWidth="2.5" fill="none" />
    <Rect x="39" y="30" width="13" height="10" rx="2" fill={c.gold} />
    <Circle cx="45.5" cy="35" r="2" fill={c.rail} />
  </Svg>;
}

export function SpiderIcon({ size = 56 }: { size?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 64 64">
    <Rect x="3" y="3" width="58" height="58" rx="14" fill={spiderTable} />
    <G transform="rotate(-15 24 32)"><Rect x="10" y="13" width="28" height="39" rx="4" fill={colors.primary} stroke={colors.white} strokeWidth="2" /></G>
    <G transform="rotate(10 38 32)"><Rect x="25" y="12" width="28" height="40" rx="4" fill={colors.white} />
      <Path d="M39 21C36 26 30 28 30 33a5 5 0 0 0 8 4c0 3-1 4-3 5h8c-2-1-3-2-3-5a5 5 0 0 0 8-4c0-5-6-7-9-12Z" fill={colors.text} />
    </G>
  </Svg>;
}

export function UltimateTicTacToeIcon({ size = 56 }: { size?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 64 64">
    <Rect x="3" y="3" width="58" height="58" rx="12" fill={colors.card} stroke={colors.primary} strokeWidth="2" />
    {[22, 42].map(p => <G key={p} stroke={colors.primary} strokeWidth="2"><Line x1={p} y1="7" x2={p} y2="57" /><Line x1="7" y1={p} x2="57" y2={p} /></G>)}
    {[12, 32, 52].flatMap((x, row) => [12, 32, 52].map((y, col) => <G key={`${row}-${col}`} stroke={colors.borderStrong} strokeWidth="1">
      <Line x1={x-3} y1={y-6} x2={x-3} y2={y+6} /><Line x1={x+3} y1={y-6} x2={x+3} y2={y+6} />
      <Line x1={x-6} y1={y-3} x2={x+6} y2={y-3} /><Line x1={x-6} y1={y+3} x2={x+6} y2={y+3} />
    </G>))}
    <G stroke={colors.primary} strokeWidth="2.5"><Line x1="7" y1="7" x2="17" y2="17" /><Line x1="17" y1="7" x2="7" y2="17" /></G>
    <Circle cx="52" cy="52" r="5" fill={colors.card} stroke={colors.danger} strokeWidth="2.5" />
  </Svg>;
}

// 应用 Logo（方案C）：圆角方形渐变底 + 白色六芒星与外接圆
export function AppLogo({ size = 56 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 96 96">
      <Defs>
        <LinearGradient id="gh-logo-grad" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#6366F1" />
          <Stop offset="1" stopColor="#4338CA" />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="96" height="96" rx="21" fill="url(#gh-logo-grad)" />
      <Circle cx="48" cy="48" r="30" fill="none" stroke="#FFFFFF" strokeWidth="2.6" opacity="0.92" />
      <Polygon points="48,18 22,63 74,63" fill="#FFFFFF" fillOpacity="0.14" stroke="#FFFFFF" strokeWidth="2.6" strokeLinejoin="round" />
      <Polygon points="48,78 74,33 22,33" fill="#FFFFFF" fillOpacity="0.14" stroke="#FFFFFF" strokeWidth="2.6" strokeLinejoin="round" />
    </Svg>
  );
}

// 五子棋入口图标（方案A）：木色棋盘 + 黑三连斜线 + 两端白子封堵
export function GomokuIcon({ size = 40 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Rect x="4" y="4" width="56" height="56" rx="12" fill={BOARD} />
      <G stroke={BOARD_LINE} strokeWidth="1.6" opacity="0.7">
        <Line x1="18" y1="14" x2="18" y2="50" />
        <Line x1="32" y1="14" x2="32" y2="50" />
        <Line x1="46" y1="14" x2="46" y2="50" />
        <Line x1="14" y1="18" x2="50" y2="18" />
        <Line x1="14" y1="32" x2="50" y2="32" />
        <Line x1="14" y1="46" x2="50" y2="46" />
      </G>
      <Circle cx="18" cy="18" r="7" fill={STONE_WHITE} stroke={STONE_EDGE} strokeWidth="1.2" />
      <Circle cx="46" cy="46" r="7" fill={STONE_WHITE} stroke={STONE_EDGE} strokeWidth="1.2" />
      <Circle cx="18" cy="46" r="7" fill={STONE_BLACK} />
      <Circle cx="32" cy="32" r="7" fill={STONE_BLACK} />
      <Circle cx="46" cy="18" r="7" fill={STONE_BLACK} />
    </Svg>
  );
}

// 扫雷入口图标（方案C）：立体斜面砖格 + 藏雷
export function MineIcon({ size = 40 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Rect x="6" y="6" width="52" height="52" rx="6" fill={TILE} />
      <Line x1="8" y1="56" x2="8" y2="8" stroke={TILE_LIGHT} strokeWidth="3.2" />
      <Line x1="8" y1="8" x2="56" y2="8" stroke={TILE_LIGHT} strokeWidth="3.2" />
      <Line x1="56" y1="8" x2="56" y2="56" stroke={TILE_DARK} strokeWidth="3.2" />
      <Line x1="56" y1="56" x2="8" y2="56" stroke={TILE_DARK} strokeWidth="3.2" />
      <G stroke={STONE_BLACK} strokeWidth="2.8" strokeLinecap="round">
        <Line x1="32" y1="17" x2="32" y2="47" />
        <Line x1="32" y1="17" x2="32" y2="47" transform="rotate(45 32 32)" />
        <Line x1="32" y1="17" x2="32" y2="47" transform="rotate(90 32 32)" />
        <Line x1="32" y1="17" x2="32" y2="47" transform="rotate(135 32 32)" />
      </G>
      <Circle cx="32" cy="32" r="8.5" fill={STONE_BLACK} />
      <Circle cx="29" cy="29" r="2.4" fill="#FFFFFF" opacity="0.9" />
    </Svg>
  );
}

// 黑白棋入口图标（方案A）：绿棋盘 + 半黑半白翻转中的棋子
export function ReversiIcon({ size = 44 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Rect x="4" y="4" width="56" height="56" rx="12" fill="#157A46" />
      <G stroke="#FFFFFF" strokeWidth="1.4" opacity="0.22">
        <Line x1="18" y1="12" x2="18" y2="52" />
        <Line x1="32" y1="12" x2="32" y2="52" />
        <Line x1="46" y1="12" x2="46" y2="52" />
        <Line x1="12" y1="18" x2="52" y2="18" />
        <Line x1="12" y1="32" x2="52" y2="32" />
        <Line x1="12" y1="46" x2="52" y2="46" />
      </G>
      <Path d="M 32 19 A 13 13 0 0 0 32 45 Z" fill={STONE_BLACK} />
      <Path d="M 32 19 A 13 13 0 0 1 32 45 Z" fill={STONE_WHITE} />
      <Circle cx="32" cy="32" r="13" fill="none" stroke="#0B4A2A" strokeWidth="1.2" opacity="0.5" />
    </Svg>
  );
}

// 备用：五子棋方案C（黑白对峙）与极简棋盘底，供后续换肤/深色场景
export function BoardBackdrop({ light = false }: { light?: boolean }) {
  return <Rect x="4" y="4" width="56" height="56" rx="12" fill={light ? BOARD_LIGHT : BOARD} />;
}

// 海战棋入口图标：军舰侧影 + 雷达波纹，深蓝海域
const SEA_DARK = '#1E3A5F';
const SEA_MID = '#2563EB';
const SHIP_HULL = '#94A3B8';
const SHIP_DECK = '#CBD5E1';
const RADAR = '#38BDF8';

export function BattleshipIcon({ size = 40 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Rect x="4" y="4" width="56" height="56" rx="12" fill={SEA_DARK} />
      {/* Waves */}
      <Path d="M 6 42 Q 16 38 26 42 Q 36 46 46 42 Q 56 38 58 40" fill="none" stroke={SEA_MID} strokeWidth="2" opacity="0.5" />
      <Path d="M 6 48 Q 16 44 26 48 Q 36 52 46 48 Q 56 44 58 46" fill="none" stroke={SEA_MID} strokeWidth="1.5" opacity="0.35" />
      {/* Ship hull */}
      <Path d="M 10 36 L 14 40 L 50 40 L 54 36 L 52 34 L 12 34 Z" fill={SHIP_HULL} />
      {/* Deck / superstructure */}
      <Rect x="18" y="26" width="28" height="8" rx="2" fill={SHIP_DECK} />
      <Rect x="24" y="20" width="16" height="6" rx="1.5" fill={SHIP_DECK} />
      {/* Mast */}
      <Line x1="32" y1="12" x2="32" y2="20" stroke={SHIP_HULL} strokeWidth="2" strokeLinecap="round" />
      <Line x1="28" y1="15" x2="36" y2="15" stroke={SHIP_HULL} strokeWidth="1.5" strokeLinecap="round" />
      {/* Radar ripples */}
      <Circle cx="32" cy="12" r="4" fill="none" stroke={RADAR} strokeWidth="1.2" opacity="0.7" />
      <Circle cx="32" cy="12" r="7" fill="none" stroke={RADAR} strokeWidth="0.8" opacity="0.4" />
      <Circle cx="32" cy="12" r="10" fill="none" stroke={RADAR} strokeWidth="0.6" opacity="0.2" />
      {/* Gun turrets */}
      <Circle cx="22" cy="25" r="2" fill={SHIP_HULL} />
      <Circle cx="42" cy="25" r="2" fill={SHIP_HULL} />
    </Svg>
  );
}

// 点格棋入口图标：点阵 + 已画边 + 已封格子着色
const DOTS_BG = '#F9FAFB';
const DOTS_GRID = '#374151';
const DOTS_EDGE1 = '#4F46E5';
const DOTS_EDGE2 = '#EF4444';

export function DotsIcon({ size = 40 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Rect x="4" y="4" width="56" height="56" rx="12" fill={DOTS_BG} />
      {/* Grid dots (4×4 = 16 dots shown as 3×3 visible in icon) */}
      {[14, 28, 42, 56].map((cx) =>
        [14, 28, 42].map((cy) => (
          <Circle key={`d${cx}-${cy}`} cx={cx - 6} cy={cy - 6} r="2.8" fill={DOTS_GRID} />
        ))
      )}
      {/* Some edges drawn */}
      <Line x1="8" y1="8" x2="22" y2="8" stroke={DOTS_EDGE1} strokeWidth="3" strokeLinecap="round" />
      <Line x1="22" y1="8" x2="36" y2="8" stroke={DOTS_EDGE2} strokeWidth="3" strokeLinecap="round" />
      <Line x1="8" y1="8" x2="8" y2="22" stroke={DOTS_EDGE1} strokeWidth="3" strokeLinecap="round" />
      <Line x1="8" y1="22" x2="22" y2="22" stroke={DOTS_EDGE1} strokeWidth="3" strokeLinecap="round" />
      <Line x1="22" y1="8" x2="22" y2="22" stroke={DOTS_EDGE1} strokeWidth="3" strokeLinecap="round" />
      <Line x1="36" y1="22" x2="50" y2="22" stroke={DOTS_EDGE2} strokeWidth="3" strokeLinecap="round" />
      <Line x1="36" y1="8" x2="36" y2="22" stroke={DOTS_EDGE2} strokeWidth="3" strokeLinecap="round" />
      <Line x1="50" y1="8" x2="50" y2="22" stroke={DOTS_EDGE2} strokeWidth="3" strokeLinecap="round" />
      <Line x1="36" y1="8" x2="50" y2="8" stroke={DOTS_EDGE2} strokeWidth="3" strokeLinecap="round" />
      {/* Filled boxes */}
      <Rect x="9" y="9" width="12" height="12" rx="1" fill={DOTS_EDGE1} fillOpacity="0.2" />
      <Rect x="37" y="9" width="12" height="12" rx="1" fill={DOTS_EDGE2} fillOpacity="0.2" />
      {/* Bottom row edges */}
      <Line x1="8" y1="36" x2="22" y2="36" stroke={DOTS_EDGE1} strokeWidth="3" strokeLinecap="round" />
      <Line x1="8" y1="22" x2="8" y2="36" stroke={DOTS_EDGE1} strokeWidth="3" strokeLinecap="round" />
    </Svg>
  );
}

// 飞行棋图标：十字轨道 + 四色飞机 + 骰子
const LUDO_GREEN = '#2D6A4F';
const LUDO_TRACK = '#E8F5E9';
const LUDO_RED = '#E53935';
const LUDO_YELLOW = '#FDD835';
const LUDO_BLUE = '#1E88E5';
const LUDO_PLANE_GREEN = '#43A047';

export function LudoIcon({ size = 40 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Rect x="4" y="4" width="56" height="56" rx="12" fill={LUDO_GREEN} />
      <Rect x="22" y="7" width="20" height="50" rx="3" fill={LUDO_TRACK} opacity={0.9} />
      <Rect x="7" y="22" width="50" height="20" rx="3" fill={LUDO_TRACK} opacity={0.9} />
      <Circle cx="32" cy="32" r="7" fill="#FFF" stroke={LUDO_GREEN} strokeWidth={0.8} />
      {/* 四色飞机 */}
      <Path d="M32,13 L36,19 L32,17 L28,19 Z" fill={LUDO_RED} />
      <Path d="M51,32 L45,36 L47,32 L45,28 Z" fill={LUDO_YELLOW} />
      <Path d="M32,51 L28,45 L32,47 L36,45 Z" fill={LUDO_BLUE} />
      <Path d="M13,32 L19,28 L17,32 L19,36 Z" fill={LUDO_PLANE_GREEN} />
      {/* 骰子 */}
      <Rect x="28" y="28" width="8" height="8" rx="1.5" fill="#FFF" stroke="#333" strokeWidth={0.5} />
      <Circle cx="30.5" cy="30.5" r="0.8" fill="#333" />
      <Circle cx="33.5" cy="30.5" r="0.8" fill="#333" />
      <Circle cx="30.5" cy="33.5" r="0.8" fill="#333" />
      <Circle cx="33.5" cy="33.5" r="0.8" fill="#333" />
    </Svg>
  );
}

// 飞行棋棋子图案：俯视客机剪影（机身 + 后掠主翼 + 尾翼）。
// 白色填充 + 深墨描边：圆片本身是座位色，深浅底上都能成形——黄子尤其需要，
// 单靠颜色它和棋盘底色几乎分不开（WCAG 1.4.11）。颜色不是唯一信息通道，
// 图案 + 描边是第二通道。
const PLANE_D =
  'M12 1.6 C12.9 3.2 13.3 5.4 13.3 7.6 L22.2 13.6 L22.2 15.6 L13.3 13 ' +
  'L13.3 18 L16.4 20.8 L16.4 22.2 L12 20.6 L7.6 22.2 L7.6 20.8 L10.7 18 ' +
  'L10.7 13 L1.8 15.6 L1.8 13.6 L10.7 7.6 C10.7 5.4 11.1 3.2 12 1.6 Z';

export function PlaneGlyph({
  size = 20,
  fill = '#FFFFFF',
  stroke = 'rgba(0,0,0,0.55)',
}: {
  size?: number;
  fill?: string;
  stroke?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={PLANE_D} fill={fill} stroke={stroke} strokeWidth={1.6} strokeLinejoin="round" />
    </Svg>
  );
}

// 骰子面：1-6 的点数布局（矢量画点，不用 emoji）。value 为 null 时画空白骰面。
const DIE_PIPS: Record<number, ReadonlyArray<readonly [number, number]>> = {
  1: [[12, 12]],
  2: [[7, 7], [17, 17]],
  3: [[7, 7], [12, 12], [17, 17]],
  4: [[7, 7], [17, 7], [7, 17], [17, 17]],
  5: [[7, 7], [17, 7], [12, 12], [7, 17], [17, 17]],
  6: [[7, 7], [7, 12], [7, 17], [17, 7], [17, 12], [17, 17]],
};

export function DiceFace({
  value,
  size = 30,
  fill = '#FFFFFF',
  pip = '#111827',
  border = '#111827',
}: {
  value: number | null;
  size?: number;
  fill?: string;
  pip?: string;
  border?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Rect x={1.4} y={1.4} width={21.2} height={21.2} rx={4.6}
        fill={fill} stroke={border} strokeWidth={1.8} />
      {(value ? DIE_PIPS[value] || [] : []).map(([cx, cy], i) => (
        <Circle key={i} cx={cx} cy={cy} r={2.3} fill={pip} />
      ))}
    </Svg>
  );
}

// 2048 竞速入口图标：数字方块 + 合并箭头
const TILE_BG = '#bbada0';
const TILE_2 = '#eee4da';
const TILE_4 = '#ede0c8';
const TILE_8 = '#f2b179';
const TILE_2048 = '#edc22e';

export function Game2048Icon({ size = 40 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Rect x="4" y="4" width="56" height="56" rx="12" fill={TILE_BG} />
      {/* Tile 2 */}
      <Rect x="10" y="10" width="20" height="20" rx="4" fill={TILE_2} />
      <Text x="20" y="24" textAnchor="middle" fontSize="14" fontWeight="800" fill="#776e65">2</Text>
      {/* Tile 4 */}
      <Rect x="34" y="10" width="20" height="20" rx="4" fill={TILE_4} />
      <Text x="44" y="24" textAnchor="middle" fontSize="14" fontWeight="800" fill="#776e65">4</Text>
      {/* Tile 8 */}
      <Rect x="10" y="34" width="20" height="20" rx="4" fill={TILE_8} />
      <Text x="20" y="48" textAnchor="middle" fontSize="14" fontWeight="800" fill="#f9f6f2">8</Text>
      {/* Tile 2048 */}
      <Rect x="34" y="34" width="20" height="20" rx="4" fill={TILE_2048} />
      <Text x="44" y="47" textAnchor="middle" fontSize="9" fontWeight="800" fill="#f9f6f2">2048</Text>
    </Svg>
  );
}

// 中国象棋入口图标：木色棋盘（中间留河界）+ 红「帅」黑「将」两枚棋子。
// 棋子用汉字而不是图形——象棋的辨识度就在字上，且 SVG 内的 <Text> 属矢量美术。
const XQ_BOARD = '#EBD3A0';
const XQ_LINE = '#6B4F0C';
const XQ_FACE = '#FDF6E3';
const XQ_RED = '#B3261E';
const XQ_BLACK = '#1F1F1F';

export function XiangqiIcon({ size = 44 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Rect x="4" y="4" width="56" height="56" rx="12" fill={XQ_BOARD} />
      <G stroke={XQ_LINE} strokeWidth="1.4" opacity="0.5">
        <Line x1="18" y1="10" x2="18" y2="54" />
        <Line x1="32" y1="10" x2="32" y2="54" />
        <Line x1="46" y1="10" x2="46" y2="54" />
        <Line x1="10" y1="18" x2="54" y2="18" />
        <Line x1="10" y1="26" x2="54" y2="26" />
        <Line x1="10" y1="38" x2="54" y2="38" />
        <Line x1="10" y1="46" x2="54" y2="46" />
      </G>
      <Circle cx="25" cy="22" r="10.5" fill={XQ_FACE} stroke={XQ_BLACK} strokeWidth="2" />
      <Text x="25" y="27" textAnchor="middle" fontSize="12" fontWeight="700" fill={XQ_BLACK}>将</Text>
      <Circle cx="39" cy="42" r="10.5" fill={XQ_FACE} stroke={XQ_RED} strokeWidth="2" />
      <Text x="39" y="47" textAnchor="middle" fontSize="12" fontWeight="700" fill={XQ_RED}>帅</Text>
    </Svg>
  );
}

// 重力四子棋：立起来的 7×6 棋盘，底部两行黑白交错 + 顶部落入中的一枚红盘。
// 棋子用圆环成形——亮色盘压在亮色底上只有 1.3:1，光靠填色认不出边界。
const C4_FRAME = '#1F3A93';
const C4_SLOT = '#0E1F52';

export function ConnectFourIcon({ size = 40 }: { size?: number }) {
  const slots = [];
  for (let r = 0; r < 6; r += 1) {
    for (let c = 0; c < 7; c += 1) {
      slots.push({ r, c });
    }
  }
  const cx = (c: number) => 9.6 + c * 7.4;
  const cy = (r: number) => 10.4 + r * 7.4;
  const colorOf = (r: number, c: number) => {
    if (r === 4) return c % 2 === 0 ? STONE_BLACK : STONE_WHITE;
    if (r === 5) return c % 2 === 0 ? STONE_WHITE : STONE_BLACK;
    return null;
  };
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Rect x="4" y="4" width="56" height="56" rx="12" fill={C4_FRAME} />
      <G>
        {slots.map(({ r, c }) => {
          const fill = colorOf(r, c);
          return (
            <Circle
              key={`${r}-${c}`}
              cx={cx(c)}
              cy={cy(r)}
              r="3.1"
              fill={fill ?? C4_SLOT}
              stroke={fill ? '#0B1533' : '#33539E'}
              strokeWidth="0.9"
            />
          );
        })}
      </G>
      {/* 正在落入的一枚：画在顶行上方，示意"从上面掉下来" */}
      <Circle cx={cx(3)} cy={cy(0)} r="3.4" fill="#D8332B" stroke="#0B1533" strokeWidth="1.1" />
    </Svg>
  );
}

// 俄罗斯方块入口图标：深色井字棋盘 + 一摞彩色方块（S/Z/L/I 四个形状拼成）。
// 每格描深墨边：同色相邻（I 的四连）不描边会糊成一条，看不出是「一格一格」——
// 与对局屏同一条理由（见 theme.ts 的 TETRIS_EDGE 注释）。
const TT_BOARD = '#111827';
const TT_EDGE = '#0B1220';

export function TetrisIcon({ size = 40 }: { size?: number }) {
  const cell = 7;
  const originX = 12;
  const originY = 10;
  // [列, 行, 颜色]，行 0 在最上面
  const blocks: [number, number, string][] = [
    [0, 1, '#3B82F6'], [1, 1, '#3B82F6'], [2, 1, '#3B82F6'], [3, 1, '#3B82F6'],
    [0, 0, '#22D3EE'],
    [1, 0, '#A855F7'], [2, 0, '#A855F7'], [3, 0, '#EF4444'],
    [2, 2, '#22C55E'], [3, 2, '#22C55E'], [1, 2, '#EF4444'],
    [0, 2, '#22C55E'], [0, 3, '#FACC15'], [1, 3, '#FACC15'],
    [2, 3, '#F97316'], [3, 3, '#F97316'],
  ];
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Rect x="4" y="4" width="56" height="56" rx="12" fill={TT_BOARD} />
      <Rect x="9" y="7" width="46" height="46" rx="3" fill="#1F2937" />
      <G>
        {blocks.map(([c, r, fill]) => (
          <Rect
            key={`${c}-${r}`}
            x={originX + c * cell}
            y={originY + r * cell}
            width={cell}
            height={cell}
            fill={fill}
            stroke={TT_EDGE}
            strokeWidth="1"
          />
        ))}
      </G>
    </Svg>
  );
}

// ── UNO ──────────────────────────────────────────────────────


export function DoudizhuIcon({ size = 44 }: { size?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
    <Rect x={6} y={9} width={23} height={32} rx={4} fill={colors.success} stroke={colors.text} strokeWidth={2}
      transform="rotate(-15 17.5 25)" />
    <Rect x={19} y={6} width={23} height={32} rx={4} fill={colors.card} stroke={colors.text} strokeWidth={2}
      transform="rotate(11 30.5 22)" />
    <Path d="M31 13 C28 17 23 19 23 23 C23 27 27 29 30 26 L28 31 L34 31 L32 26 C36 29 40 27 39 23 C38 19 34 17 31 13 Z"
      fill={colors.text} transform="rotate(11 30.5 22)" />
  </Svg>;
}

export function GuandanIcon({ size = 44 }: { size?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
    <Rect x={5} y={8} width={23} height={32} rx={4} fill={colors.card} stroke={colors.text} strokeWidth={2}
      transform="rotate(-13 16.5 24)" />
    <Path d="M14 15 L19 21 L14 27 L9 21 Z" fill={colors.text} transform="rotate(-13 16.5 24)" />
    <G transform="rotate(11 30.5 24)">
      <Rect x={19} y={8} width={23} height={32} rx={4} fill={colors.card} stroke={colors.text} strokeWidth={2} />
      <Path d="M31 31 C26 27 23 24 23 21 C23 16 29 15 31 19 C34 15 39 16 39 21 C39 24 36 27 31 31 Z"
        fill={colors.danger} />
    </G>
  </Svg>;
}

export function FruitBellIcon({ size = 44 }: { size?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
    <Circle cx={24} cy={24} r={23} fill={fruitBellColors.felt} />
    <Path d="M22 13 V9 H26 V13 M10 34 H38" stroke={fruitBellColors.gold} strokeWidth={3} strokeLinecap="round" />
    <Path d="M12 30 C15 28 16 25 16 22 A8 8 0 0 1 32 22 C32 25 33 28 36 30 Z" fill={fruitBellColors.gold} />
    <Path d="M21 37 Q24 42 27 37 M9 17 L6 15 M39 17 L42 15" stroke={fruitBellColors.gold}
      strokeWidth={2} strokeLinecap="round" fill="none" />
    <Path d="M20 23 Q20 19 23 18" stroke={colors.white} strokeWidth={2} strokeLinecap="round" fill="none" />
  </Svg>;
}

export function GoldMinerIcon({ size = 44 }: { size?: number }) {
  const c = goldMinerColors;
  return <Svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
    <Rect x={1} y={1} width={46} height={46} rx={12} fill={c.face} />
    <Path d="M2 25 L12 21 21 23 34 18 46 20 V45 H2Z" fill={c.deep} opacity={.62} />
    <Path d="M8 10 H40 M17 14 H31" stroke={c.brass} strokeWidth={3} strokeLinecap="round" />
    <Path d="M24 10 V21 M21 22 L17 25 18 31 21 34 M27 22 L31 25 30 31 27 34" fill="none"
      stroke={c.cable} strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round" />
    <Path d="M18 33 L22 27 28 29 32 35 28 41 H21 L16 38Z" fill={c.gold} />
    <Path d="M18 36 L22 37 29 34 32 35 28 41 H21 L16 38Z" fill={c.goldFacet} />
    <Path d="M38 24 L42 31 38 36 35 31Z" fill={c.crystal} />
    <Circle cx={24} cy={20} r={2.5} fill={c.gold} />
  </Svg>;
}

export function ConcentrationIcon({ size = 44 }: { size?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
    <Rect x={3} y={11} width={19} height={26} rx={4} fill={colors.primary} />
    <Rect x={7} y={15} width={11} height={18} rx={2} fill="none" stroke={colors.white} strokeWidth={1.5} />
    <Rect x={26} y={11} width={19} height={26} rx={4} fill={colors.card} stroke={colors.text} strokeWidth={2} />
    <Path d="M32 19 H39 L34 29" fill="none" stroke={colors.text} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>;
}

/** 游戏入口图标：三张扇形摊开的牌压在深色底上。 */
export function UnoIcon({ size = 40 }: { size?: number }) {
  // [水平偏移, 牌面颜色]；中间的牌正对、两侧各偏一点并轻微旋转
  const cards: [number, string][] = [
    [-11, unoColors.G], [0, unoColors.B], [11, unoColors.R],
  ];
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Rect x="4" y="4" width="56" height="56" rx="12" fill={unoWild} />
      {cards.map(([dx, fill]) => (
        <G key={fill} transform={`rotate(${dx * 0.55} 32 36)`}>
          <Rect
            x={32 + dx - 8}
            y="15"
            width="16"
            height="42"
            rx="3.5"
            fill={fill}
            stroke={unoInk}
            strokeWidth="1.2"
          />
        </G>
      ))}
      {/* 中央的奶油色椭圆——UNO 牌的招牌 */}
      <Ellipse cx="32" cy="36" rx="8.5" ry="5.5" fill={unoOnWild} />
    </Svg>
  );
}

/**
 * 颜色徽标 —— 「颜色不能单独承载信息」（WCAG 1.4.1）的第二通道。
 *
 * UNO 里颜色**就是**游戏数据（红牌只能跟红牌），对色觉障碍玩家来说，纯色块
 * 分不出红与绿。所以每种颜色配一个专属形状，画在牌角，选色弹窗里也用
 * 「色块 + 徽标 + 颜色名」三条通道：
 * 红=圆 / 蓝=方 / 绿=三角 / 黄=星 / 黑（未定色）=菱形。
 */
export function UnoColorBadge({
  color, size = 13, fill,
}: { color: string; size?: number; fill?: string }) {
  const c = fill || unoInk;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {color === 'R' && <Circle cx="12" cy="12" r="9" fill={c} />}
      {color === 'B' && <Rect x="3" y="3" width="18" height="18" rx="2.5" fill={c} />}
      {color === 'G' && <Polygon points="12,2 22,21.5 2,21.5" fill={c} />}
      {color === 'Y' && (
        <Polygon
          points="12,1 15.1,8.6 23,9 16.9,14.1 19,22 12,17.4 5,22 7.1,14.1 1,9 8.9,8.6"
          fill={c}
        />
      )}
      {color === 'W' && <Polygon points="12,2 22,12 12,22 2,12" fill={c} />}
    </Svg>
  );
}

/**
 * 牌面符号：跳过 ⊘ / 反转 ⇄ / +2 / +4。
 *
 * 形状本身就是第二通道（不靠颜色区分是哪种功能牌）。字形默认深墨——实测四色
 * 牌面上深墨字全部达标（红 3.74 / 绿 5.14 / 蓝 4.33 / 黄 11.68），而**白字在
 * 黄牌上只有 1.52**；黑牌上调用方要传 `fill={unoOnWild}`（深墨压黑牌 1.21）。
 */
export function UnoSymbolGlyph({
  kind, size = 40, fill = unoInk,
}: { kind: string; size?: number; fill?: string }) {
  const w = 3.2;
  if (kind === 'S') {
    // 跳过：一个圆加一道斜杠
    return (
      <Svg width={size} height={size} viewBox="0 0 32 32">
        <Circle cx="16" cy="16" r="11" stroke={fill} strokeWidth={w} fill="none" />
        <Line x1="8.5" y1="23.5" x2="23.5" y2="8.5"
              stroke={fill} strokeWidth={w} strokeLinecap="round" />
      </Svg>
    );
  }
  if (kind === 'R') {
    // 反转：两支反向箭头
    return (
      <Svg width={size} height={size} viewBox="0 0 32 32">
        <Path d="M9,9 L23,9 L23,5.5 L28,10.5 L23,15.5 L23,12 L9,12 Z" fill={fill} />
        <Path d="M23,20 L9,20 L9,16.5 L4,21.5 L9,26.5 L9,23 L23,23 Z" fill={fill} />
      </Svg>
    );
  }
  if (kind === 'SE') {
    // 跳过所有人：圆 + **两道交叉斜杠**。普通跳过牌只有一道 —— 在小到 5px 的
    // 角标上，「一道 / 两道」是唯一还分得出来的差别（细节越多越是噪点）。
    return (
      <Svg width={size} height={size} viewBox="0 0 32 32">
        <Circle cx="16" cy="16" r="11" stroke={fill} strokeWidth={w} fill="none" />
        <Line x1="8.5" y1="23.5" x2="23.5" y2="8.5"
              stroke={fill} strokeWidth={w} strokeLinecap="round" />
        <Line x1="8.5" y1="8.5" x2="23.5" y2="23.5"
              stroke={fill} strokeWidth={w} strokeLinecap="round" />
      </Svg>
    );
  }
  if (kind === 'DA') {
    // 弃同色：两张错开的牌 + 一枚向下的箭头（牌往下走 = 丢进弃牌堆）
    return (
      <Svg width={size} height={size} viewBox="0 0 32 32">
        <Rect x="10" y="4" width="14" height="15" rx="2"
              fill="none" stroke={fill} strokeWidth={2} opacity={0.55} />
        <Rect x="5" y="8" width="14" height="15" rx="2"
              fill="none" stroke={fill} strokeWidth={2.4} />
        <Path d="M12,25 L12,29 M8.5,26 L12,29.5 L15.5,26" stroke={fill}
              strokeWidth={2.6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    );
  }
  if (kind === 'TP') {
    // 传给队友（Wild Team Play）：一个圆点 → 箭头 → 另一个圆点。
    // **两个点**是这张牌的辨识特征 —— 小到 5px 的角标上只剩「数得出几个东西」。
    return (
      <Svg width={size} height={size} viewBox="0 0 32 32">
        <Circle cx="6" cy="16" r="4" fill={fill} />
        <Circle cx="26" cy="16" r="4" fill={fill} />
        <Path d="M11,16 L20,16 M16.5,11.5 L21,16 L16.5,20.5" stroke={fill}
              strokeWidth={w} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    );
  }
  if (kind === 'TD4') {
    // 全队罚四（Wild Team Draw Four）：**两支向下的箭头**（对手一整队都要摸牌）。
    // 与「弃同色」的区分是「没有牌形、只有两支箭头」—— 同上，数量才是认得出的差别。
    return (
      <Svg width={size} height={size} viewBox="0 0 32 32">
        <Path d="M10,4 L10,21 M5.5,16.5 L10,22 L14.5,16.5" stroke={fill}
              strokeWidth={w} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <Path d="M22,4 L22,21 M17.5,16.5 L22,22 L26.5,16.5" stroke={fill}
              strokeWidth={w} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    );
  }
  if (kind === '+RO') {
    // 颜色轮盘：一个**四格转盘**（交替实心/空心 + 中心轴孔）——「四个颜色转一转」
    // 正是这条规则。圆形轮廓与纯变色牌那个方形风车一眼分得开。
    return (
      <Svg width={size} height={size} viewBox="0 0 32 32">
        <Path d="M16,16 L16,3 A13,13 0 0,1 29,16 Z" fill={fill} />
        <Path d="M16,16 L29,16 A13,13 0 0,1 16,29 Z" fill={fill} opacity={0.5} />
        <Path d="M16,16 L16,29 A13,13 0 0,1 3,16 Z" fill={fill} />
        <Path d="M16,16 L3,16 A13,13 0 0,1 16,3 Z" fill={fill} opacity={0.5} />
        <Circle cx="16" cy="16" r="3.2" fill="none" stroke={fill} strokeWidth="2.4" />
      </Svg>
    );
  }
  if (kind === '+RD4') {
    // 变色反转 +4：上面两支反向箭头（沿用反转牌那对），下面一个 +4
    return (
      <Svg width={size} height={size} viewBox="0 0 32 32">
        <Path d="M7,7 L21,7 L21,4.5 L25,8.5 L21,12.5 L21,10 L7,10 Z" fill={fill} />
        <Path d="M25,15 L11,15 L11,12.5 L7,16.5 L11,20.5 L11,18 L25,18 Z" fill={fill} />
        <Text x="16" y="29" fontSize="11" fontWeight="bold" fill={fill} textAnchor="middle">
          +4
        </Text>
      </Svg>
    );
  }
  // +2 / +4 / +6 / +10：一张小牌 + 数字（真实 UNO 是叠起来的牌堆，这里抽象成单张更好认）
  const label = kind.startsWith('+') ? kind : '+2';
  const labelSize = label.length > 2 ? 11 : 15;   // "+10" 得压一档才塞得下
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      <Rect x="4" y="6" width="16" height="20" rx="2.5"
            fill="none" stroke={fill} strokeWidth={2} />
      <Text x="23" y="24" fontSize={labelSize} fontWeight="bold" fill={fill} textAnchor="middle">
        {label}
      </Text>
    </Svg>
  );
}

// ── 深空休眠（stasis） ────────────────────────────────────────
//
// 全部手写矢量，颜色一律取 theme.ts 的 stasis* 令牌（本组图标不写死 hex）。
// 三条约束贯穿这一组：
// ① **亮传信息、暗做装饰**（设计文档 §4.1）——承载信息的门/静默体/建筑/舱体一律提亮，
//    深空黑只当底。「暗色调下深色元素压深色底」永远是对比度更低，不是更高。
// ② **颜色不能单独承载信息**（WCAG 1.4.1）——门等级靠材质纹理（铆钉/加强筋/发光镶边）、
//    静默体状态靠体型与轮廓（团块/内收触须/放射尖刺），颜色只是氛围。
// ③ 图标会渲染到 28-44px：**轮廓要粗、细节要少**，密集装饰在这个尺寸下只是噪点。

/**
 * 游戏入口图标：圆形气密门。
 *
 * 构图照概念参考稿（`docs/design/深空休眠/2026-10-12/seedream_1791789509_1.jpg`）——
 * 圆形门体 + 八根辐射加强筋 + 中央观察窗 + 青蓝霓虹外环 + 一侧橙色警戒光。
 * 参考稿的门体是暗的，这里反过来用**亮门体**（`stasisDoorAlloy`）压深空黑：
 * 门体暗、底也暗，28px 下会整块糊掉；亮盘 + 深墨辐条才是这个尺寸读得出来的对比。
 */
export function StasisIcon({ size = 44 }: { size?: number }) {
  // 一组「十」字辐条（竖 + 横 = 四根臂）带端部卡扣；整组再转 45° 得到另外四根
  const arms = (
    <G>
      <Line x1="32" y1="17" x2="32" y2="47" stroke={stasisDoorEdge} strokeWidth="3" strokeLinecap="round" />
      <Line x1="17" y1="32" x2="47" y2="32" stroke={stasisDoorEdge} strokeWidth="3" strokeLinecap="round" />
      <Rect x="28.6" y="13" width="6.8" height="4.4" rx="1.2" fill={stasisDoorEdge} />
      <Rect x="28.6" y="46.6" width="6.8" height="4.4" rx="1.2" fill={stasisDoorEdge} />
      <Rect x="13" y="28.6" width="4.4" height="6.8" rx="1.2" fill={stasisDoorEdge} />
      <Rect x="46.6" y="28.6" width="4.4" height="6.8" rx="1.2" fill={stasisDoorEdge} />
    </G>
  );
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Rect x="4" y="4" width="56" height="56" rx="12" fill={stasisSpace} />
      <Circle cx="32" cy="32" r="24" fill={stasisDoorAlloy} stroke={stasisTurret} strokeWidth="2.6" />
      {/* 一侧的橙色警戒光：与霓虹环同半径，把青环截成一段 C（参考稿的构图） */}
      <Path d="M 52.2 19 A 24 24 0 0 1 52.2 45" fill="none" stroke={stasisAlert}
            strokeWidth="2.6" strokeLinecap="round" />
      <G transform="rotate(45 32 32)">{arms}</G>
      {arms}
      {/* 中央观察窗：深墨环 + 霓虹玻璃 + 高光核心 */}
      <Circle cx="32" cy="32" r="9" fill={stasisDoorEdge} />
      <Circle cx="32" cy="32" r="6.6" fill={stasisTurret} />
      <Circle cx="32" cy="32" r="3.2" fill={stasisPod} />
    </Svg>
  );
}

// 军棋入口图标：木色棋盘 + 铁路网（外框 + 两条横线 + 中路短竖）+ 两枚棋子。
// 棋子用「奶油面 + 本方色描边」成形（亮面压在木色底上只有 1.3:1，同象棋）。
const LZQ_BOARD = '#E3D3AE';
const LZQ_RAIL = '#6B5B3E';
const LZQ_FACE = '#FDF6E3';
const LZQ_RED = '#B3261E';
const LZQ_BLACK = '#1F1F1F';

export function LuzhanqiIcon({ size = 44 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Rect x="4" y="4" width="56" height="56" rx="12" fill={LZQ_BOARD} />
      <G stroke={LZQ_RAIL} strokeWidth="2.6" fill="none">
        <Rect x="16" y="9" width="32" height="46" rx="2.5" />
        <Line x1="16" y1="25" x2="48" y2="25" />
        <Line x1="16" y1="39" x2="48" y2="39" />
        <Line x1="32" y1="25" x2="32" y2="39" />
      </G>
      <G strokeWidth="1.5">
        <Rect x="19.5" y="13.5" width="12" height="9" rx="2" fill={LZQ_FACE} stroke={LZQ_BLACK} />
        <Rect x="33" y="41" width="12" height="9" rx="2" fill={LZQ_FACE} stroke={LZQ_RED} />
      </G>
      <Text x="25.5" y="20.4" textAnchor="middle" fontSize="7" fontWeight="700" fill={LZQ_BLACK}>司</Text>
      <Text x="39" y="47.9" textAnchor="middle" fontSize="7" fontWeight="700" fill={LZQ_RED}>旗</Text>
    </Svg>
  );
}

// 保持 INDIGO 常量导出，供未来图标配色引用
export const ICON_COLORS = {
  INDIGO, BOARD, BOARD_LIGHT, BOARD_LINE, STONE_BLACK, STONE_WHITE,
  XQ_BOARD, XQ_LINE, XQ_FACE, XQ_RED, XQ_BLACK,
  C4_FRAME, C4_SLOT,
  LZQ_BOARD, LZQ_RAIL, LZQ_FACE, LZQ_RED, LZQ_BLACK,
};


export function AbyssIcon({ size = 56 }: { size?: number }) {
  const c = abyssColors;
  return <Svg width={size} height={size} viewBox="0 0 64 64">
    <Rect x="3" y="3" width="58" height="58" rx="14" fill={c.panel} />
    <Circle cx="32" cy="32" r="24" fill="none" stroke={c.edge} strokeDasharray="3 5" />
    <Path d="M21 46V26a11 11 0 0 1 22 0v20L32 51Z" fill={c.brass} stroke={c.deep} strokeWidth="2" />
    <Circle cx="32" cy="29" r="10" fill={c.visor} stroke={c.signal} strokeWidth="2" />
    <Path d="M28 25q4-4 8 0" fill="none" stroke={c.text} strokeWidth="2" strokeLinecap="round" />
  </Svg>;
}

export function TurtleSoupIcon({ size = 56 }: { size?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 64 64">
    <Rect x="3" y="3" width="58" height="58" rx="14" fill={colors.primaryDark} />
    <Path d="M12 33h40c-1 13-9 21-20 21S13 46 12 33Z" fill={colors.white} />
    <Path d="M20 27c-5-6 5-7 0-13m12 13c-5-6 5-7 0-13m12 13c-5-6 5-7 0-13"
      stroke={colors.white} strokeWidth="3" strokeLinecap="round" fill="none" />
    <Path d="M27 40a5 5 0 0 1 10 0c0 4-5 3-5 7" stroke={colors.primaryDark}
      strokeWidth="3" strokeLinecap="round" fill="none" />
    <Circle cx="32" cy="50" r="1.5" fill={colors.primaryDark} />
  </Svg>;
}

export function UndercoverIcon({ size = 56 }: { size?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 64 64">
    <Rect x="3" y="3" width="58" height="58" rx="14" fill={colors.primaryDark} />
    <Path d="M16 15h26a5 5 0 0 1 5 5v16a5 5 0 0 1-5 5H26l-10 8v-8a5 5 0 0 1-5-5V20a5 5 0 0 1 5-5Z"
      fill={colors.white} />
    <Path d="M19 24h20m-20 7h11" stroke={colors.primaryDark} strokeWidth="3" strokeLinecap="round" />
    <Circle cx="43" cy="39" r="8" fill={colors.primaryDark} stroke={colors.white} strokeWidth="3" />
    <Path d="m49 45 6 6" stroke={colors.white} strokeWidth="4" strokeLinecap="round" />
  </Svg>;
}

export function FishIcon({ size = 44 }: { size?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 56 56">
    <Circle cx="28" cy="28" r="26" fill={fishColors.deep} />
    <Path d="M19 28 L7 18 L10 28 L7 38 Z" fill={fishColors.peer} />
    <Path d="M16 28 C24 11 44 14 49 28 C43 43 24 44 16 28 Z" fill={fishColors.cyan} />
    <Path d="M30 29 Q25 38 35 33 L39 29" fill={fishColors.peer} />
    <Circle cx="41" cy="26" r="2.9" fill={fishColors.deep} />
    <Circle cx="18" cy="14" r="2" fill={fishColors.green} />
    <Circle cx="10" cy="11" r="1.4" fill={fishColors.green} />
  </Svg>;
}

export function StarfallIcon({ size = 44 }: { size?: number }) {
  const c = starfallColors;
  return <Svg width={size} height={size} viewBox="0 0 56 56">
    <Circle cx="28" cy="28" r="26" fill={c.ink} stroke={c.brass} strokeWidth="2"/>
    <Path d="M5 18L21 26L28 46L12 35L16 35Z M51 18L35 26L28 46L44 35L40 35Z" fill={c.gold}/>
    <Path d="M28 6L38 21L28 41L18 21Z" fill={c.teams[0]} stroke={c.pearl} strokeWidth="2"/>
    <Path d="M28 8V40L37 21Z" fill={c.steel}/>
    <Path d="M19 21L28 8V18Z" fill={c.pearl}/>
  </Svg>;
}
