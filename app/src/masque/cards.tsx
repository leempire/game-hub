import React, { memo } from 'react';
import { Image, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { masqueColors as p } from '../theme';
import type { Ability, Face } from './types';
import { Line, Star, ui } from './ui';

export const backdrop = require('../../assets/masque/stage.webp');
const sheets: Record<string, ImageSourcePropType> = {
  dawn: require('../../assets/masque/dawn.webp'), dusk: require('../../assets/masque/dusk.webp'),
  velvet: require('../../assets/masque/velvet.webp'), court: require('../../assets/masque/court.webp'),
  ensemble: require('../../assets/masque/ensemble.webp'), wings: require('../../assets/masque/wings.webp'),
  seasons: require('../../assets/masque/seasons.webp'), magic: require('../../assets/masque/magic.webp'),
  market: require('../../assets/masque/market.webp'), encore: require('../../assets/masque/encore.webp'),
};

const suits = [
  'M12 22C10 18 1 14 1 7.5C1 .5 9 .4 12 5C15 .4 23 .5 23 7.5C23 14 14 18 12 22Z',
  'M12 1C15 6 23 9 23 14C23 20 16 21 13 16Q13 20 17 23H7Q11 20 11 16C8 21 1 20 1 14C1 9 9 6 12 1Z',
  'M12 0L22 12L12 24L2 12Z',
  'M12 1C18 1 20 7 16 11C24 6 27 19 19 19Q15 19 13 16Q13 21 17 23H7Q11 21 11 16Q9 19 5 19C-3 19 0 6 8 11C4 7 6 1 12 1Z',
];
const suitsInk = [p.red, p.ink, p.sun, p.clover];
const suitsLight = [p.pink, p.blue, p.gold, p.mint];
export const rarity = [p.pale, p.mint, p.lilac, p.gold];

export function Suit({ suit, size, dark }: { suit: number; size: number; dark?: boolean }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d={suits[suit]} fill={dark ? suitsInk[suit] : suitsLight[suit]} />
  </Svg>;
}

const pips: Record<number, number[][]> = {
  2: [[1,0],[1,6]], 3: [[1,0],[1,3],[1,6]],
  4: [[0,0],[2,0],[0,6],[2,6]], 5: [[0,0],[2,0],[1,3],[0,6],[2,6]],
  6: [[0,0],[2,0],[0,3],[2,3],[0,6],[2,6]],
  7: [[0,0],[2,0],[1,1.5],[0,3],[2,3],[0,6],[2,6]],
  8: [[0,0],[2,0],[1,1.5],[0,3],[2,3],[1,4.5],[0,6],[2,6]],
  9: [[0,0],[2,0],[0,2],[2,2],[1,3],[0,4],[2,4],[0,6],[2,6]],
  10: [[0,0],[2,0],[1,1],[0,2],[2,2],[0,4],[2,4],[1,5],[0,6],[2,6]],
};

function Court({ rank, ink }: { rank: number; ink: string }) {
  return <G>
    <Rect x={29} y={17} width={42} height={108} fill={ink} rx={4} />
    <Rect x={31} y={20} width={38} height={102} stroke={p.gold} fill="none" />
    {[0,180].map(angle => <G key={angle} rotation={angle} origin="50,71">
      <Path d="M27 70L44 53H54L73 70L65 74L33 74Z" fill={p.brass} stroke={p.ink} />
      <Path d="M36 43Q36 26 50 27Q65 25 65 49L70 63L56 58L51 68L44 55L32 60Z" fill={p.ink} />
      <Path d="M41 37L59 36L58 48L53 56L48 57L41 50Z" fill={p.ivory} />
      <Path d="M42 41L48 42L45 44M58 41L52 42L55 44M46 50H54Q50 54 46 50" fill={ink} />
      {rank === 13 && <Path d="M40 46L50 51L59 46L56 57L50 64L43 57Z" fill={p.gold} />}
      {rank === 12 && <><Circle cx={39} cy={46} r={3} fill={p.gold}/><Circle cx={61} cy={46} r={3} fill={p.gold}/></>}
      <Path d={rank === 11 ? 'M32 37L43 23L51 30L68 20L61 37Z' :
        rank === 12 ? 'M35 37Q34 23 43 29L50 19L57 29Q66 23 65 37Z' :
          'M37 37L33 22L43 29L50 19L57 29L67 22L63 37Z'} fill={p.gold} stroke={p.ink} />
      <Path d="M50 25L54 31L50 36L46 31Z" fill={ink}/>
      <Path d="M32 68L42 60M68 68L58 60" stroke={p.paper} strokeWidth={2}/>
    </G>)}
  </G>;
}

// 牌角一律按 16 × 22 的矢量字格绘制，避免 10、Q 的宽度或基线随系统字体变化。
const glyphs: Record<string, string> = {
  '0': 'M8 0C-2 0 -2 22 8 22C18 22 18 0 8 0ZM8 3C12 3 12 19 8 19C4 19 4 3 8 3Z',
  '1': 'M1 4L9 0H11V19H15V22H1V19H6V6L1 7Z',
  '2': 'M1 6C2 -3 16 -2 15 6Q15 10 10 14L5 18H13L14 15H16L15 22H1V19C6 14 11 10 11 6C11 2 6 1 4 5L6 6C6 10 0 10 1 6Z',
  '3': 'M1 5C1 -2 15 -2 15 5Q15 9 11 10C20 13 15 23 7 22Q0 22 0 17C0 13 7 13 5 18Q8 21 11 17Q14 12 5 12V9Q13 9 10 4Q8 1 5 4C7 9 0 9 1 5Z',
  '4': 'M9 0H13V13H16V16H13V19H15V22H5V19H9V16H0V13ZM9 5L3 13H9Z',
  '5': 'M2 0H15L14 4H5L4 9C12 4 20 13 14 19C10 24 0 22 0 17C0 13 6 14 5 18C11 23 15 9 7 11Q5 11 3 13L1 12Z',
  '6': 'M14 3C7 -3 0 4 0 13C0 26 16 24 16 15C16 9 10 5 5 10Q6 0 13 6ZM8 11C13 11 13 19 8 19C3 19 3 11 8 11Z',
  '7': 'M0 0H16V3Q8 13 8 22H3Q4 14 12 4H4L2 8H0Z',
  '8': 'M4 10C-6 -3 22 -3 12 10C26 25 -10 26 4 10ZM8 3C13 3 13 9 8 9C3 9 3 3 8 3ZM8 12C13 12 13 19 8 19C3 19 3 12 8 12Z',
  '9': 'M2 19C9 25 16 18 16 9C16 -4 0 -2 0 7C0 13 6 17 11 12Q10 22 3 16ZM8 11C3 11 3 3 8 3C13 3 13 11 8 11Z',
  J: 'M4 0H16V3H13V14Q13 22 6 22Q0 22 0 16C0 11 7 12 5 17Q6 21 9 17V3H4Z',
  Q: 'M8 0C-3 0 -3 20 8 20H9Q12 23 17 22L15 19L12 18C19 13 17 0 8 0ZM8 3C13 3 12 13 10 15L7 12L5 14C3 10 4 3 8 3Z',
  K: 'M0 0H8V3H6V10L12 3H10V0H17V3H15L9 10L15 19H17V22H9V19H11L6 12V19H8V22H0V19H2V3H0Z',
  A: 'M7 0H10L16 19H18V22H9V19H12L11 15H5L4 19H7V22H-1V19H1ZM8 5L6 12H10Z',
};

function Corner({ label, suit, ink }: { label: string; suit: number; ink: string }) {
  return <G>
    {label === '10' ? <>
      <Path d={glyphs['1']} transform="translate(1 4) scale(.65 1)" fill={ink} />
      <Path d={glyphs['0']} transform="translate(11 4) scale(.86 1)" fillRule="evenodd" fill={ink} />
    </> : <Path d={glyphs[label]} transform="translate(4.5 4) scale(1.1 1)" fillRule="evenodd" fill={ink} />}
    <Path d={suits[suit]} transform="translate(4 28) scale(.78)" fill={ink} />
  </G>;
}

const FaceArt = memo(function FaceArt({ card: { suit, rank }, label, w, h }: {
  card: Face; label: string; w: number; h: number;
}) {
  const ink = suitsInk[suit];
  return <Svg width={w} height={h} viewBox="0 0 100 142" preserveAspectRatio="none">
    {pips[rank]?.map(([x,y], i) =>
      <G key={i} transform={`translate(${35 + x * 15} ${27 + y * 14.65}) rotate(${y > 3 ? 180 : 0}) scale(${rank <= 3 ? .92 : .65}) translate(-12 -12)`}>
        <Path d={suits[suit]} fill={ink}/>
      </G>)}
    {rank === 14 && <G>
      <Path d="M50 25L80 71L50 117L20 71Z" stroke={p.brass} strokeWidth={1.2} fill={p.ivory}/>
      <Path d="M50 34L72 71L50 108L28 71Z" stroke={ink} fill="none" strokeWidth={1.3}/>
      <G transform="translate(25 46) scale(2.08)"><Path d={suits[suit]} fill={ink}/></G>
    </G>}
    {rank >= 11 && rank <= 13 && <Court rank={rank} ink={ink}/>}
    <Corner label={label} suit={suit} ink={ink} />
    <G transform="rotate(180 50 71)"><Corner label={label} suit={suit} ink={ink} /></G>
  </Svg>;
});

type FaceProps = {
  card: Face; rank: string; h: number; mark?: string;
  chosen?: boolean; counts?: boolean; sealed?: boolean; active?: boolean;
};

export const PlayingCard = memo(function PlayingCard({ card, rank, h, chosen, counts, sealed, active, mark }: FaceProps) {
  const w = Math.floor(h * .704);
  const edge = active ? p.paper : chosen ? p.gold : mark ? p.lilac : p.brass;
  return <View style={{ width: w, height: h }}>
    <View style={[s.card, { top: 4, backgroundColor: p.shadow, borderRadius: w * .098 }]} />
    <View style={[s.card, { backgroundColor: sealed ? p.pale : p.paper,
      borderColor: edge, borderWidth: chosen || active ? 3 : 1, borderRadius: w * .098 }]}>
      <View style={[StyleSheet.absoluteFill, ui.center]}>
        <FaceArt card={card} label={rank} w={w - 6} h={h - 6}/>
      </View>
      {mark ? <View style={[s.mark, { bottom: h * .024 }]}>
        <Line size={Math.max(9, w * .15)} color={p.ivory}>{mark}</Line>
      </View> : null}
      {sealed && <View style={[StyleSheet.absoluteFill, ui.center, { backgroundColor: p.shade }]}>
        <Line style={[s.seal, { transform: [{ rotate: '-14deg' }] }]}>封印</Line>
      </View>}
    </View>
    {chosen && <View style={[s.tick, { backgroundColor: counts ? p.gold : p.night }]}>
      {counts ? <Star size={13} color={p.ink} /> : <View style={s.check} />}
    </View>}
  </View>;
});

export const Portrait = memo(function Portrait({ a, size }: { a: Ability; size: number }) {
  const step = size * 1.055, over = (step - size) / 2;
  return <View style={{ width: size, height: size, overflow: 'hidden', backgroundColor: p.felt, borderRadius: size * .064 }}>
    <Image source={sheets[a.art]} fadeDuration={0} resizeMode="stretch" style={{ position: 'absolute',
      width: step * 4, height: step * 4, top: -Math.floor(a.cell / 4) * step - over, left: -(a.cell % 4) * step - over }} />
  </View>;
});

export function faceUp(a: Ability, night?: boolean) {
  return night && a.reverse ? a.reverse : a;
}

function SunMoon({ night, size }: { night: boolean; size: number }) {
  return <View style={{ position: 'absolute', top: 2, left: 2, borderRadius: size, padding: 2, backgroundColor: p.ink }}>
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {night ? <Path fill={p.lilac} d="M20.7 14.5A9.6 9.6 0 0 1 9.4 3 9.7 9.7 0 1 0 20.7 14.5Z" /> :
        <G><Circle cx={12} cy={12} r={5.6} fill={p.gold} /><Path stroke={p.gold} strokeWidth={2}
          strokeLinecap="round" d="M12 1V3M12 21V23M1 12H3M21 12H23M4 4L6 6M18 18L20 20M4 20L6 18M18 6L20 4" /></G>}
    </Svg>
  </View>;
}

type MaskProps = { wing?: boolean; a: Ability; h: number; foil?: string; chosen?: boolean; active?: boolean };

export const MaskCard = memo(function MaskCard({ a, h, foil, chosen, active, wing }: MaskProps) {
  const width = Math.round(h * .76), art = width - 7;
  const edge = chosen || active ? p.gold : rarity[a.rarity];
  return <View style={{ width, height: h }}>
    <View style={[s.card, { backgroundColor: p.shadow, top: 4, borderRadius: width * .1 }]} />
    <View style={{ width, height: h, alignItems: 'center', borderRadius: width * .1, borderColor: edge,
      paddingTop: 2, borderWidth: chosen || active ? 2.5 : 1.5, backgroundColor: chosen ? p.gold : p.ink }}>
      <Portrait a={a} size={art} />
      <View style={[ui.fill, ui.center, { width: width - 4 }]}>
        {wing ? <View style={[ui.row, { gap: width * .05 }]}>{[0, 1, 2, 3, 4].map(k =>
          <Star key={k} size={width * (k % 2 ? .08 : .12)} color={p.gold} />)}</View> :
          <Line size={Math.max(9, Math.floor(width * .19))} color={chosen ? p.ink : p.ivory}>{a.name}</Line>}
      </View>
      {(a.art === 'dusk' || a.reverse) && <SunMoon night={a.art === 'dusk'} size={Math.round(width * .22)} />}
      {!!foil && <View style={s.foil}><Star size={Math.round(width * .24)}
        color={foil === 'gold' ? p.gold : foil === 'red' ? p.pink : p.lilac} /></View>}
      {chosen && <View style={s.lead}><Line size={Math.max(9, width * .145)} color={p.ink}>领演</Line></View>}
    </View>
  </View>;
});

export const DeckBack = memo(function DeckBack({ h }: { h: number }) {
  return <Svg height={h} width={h * .72} viewBox="0 0 72 100">
    {[4, 2, 0].map(n => <Rect key={n} x={n+1} y={n+1} width={65} height={94} rx={6} fill={n ? p.ivory : p.berry}
      stroke={n ? p.copper : p.gold} strokeWidth={1.5} />)}
    <Rect x={5} y={5} width={57} height={86} rx={4} stroke={p.brass} fill="none" />
    <Path d="M8 16H59L33.5 85ZM8 80H59L33.5 11ZM8 48L33.5 7L59 48L33.5 89Z" fill="none" stroke={p.brass}/>
    <Circle cx={33.5} cy={48} r={19} stroke={p.gold} fill={p.berry}/>
    <Path d="M33.5 28L36 42L44 37L39 45L53 48L39 51L44 59L36 54L33.5 68L31 54L23 59L28 51L14 48L28 45L23 37L31 42Z"
      fill={p.gold} />
  </Svg>;
});

const s = StyleSheet.create({
  card: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  mark: { position: 'absolute', left: '12%', backgroundColor: p.violet, borderRadius: 4, paddingHorizontal: 4 },
  seal: { backgroundColor: p.berry, paddingHorizontal: 4, borderRadius: 4 },
  tick: { position: 'absolute', top: -4, right: -2, width: 21, height: 21, borderColor: p.gold,
    borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  check: { width: 6, height: 10, borderColor: p.ivory, transform: [{ rotate: '45deg' }], borderRightWidth: 2, borderBottomWidth: 2 },
  foil: { position: 'absolute', top: 2, right: 2, padding: 2, backgroundColor: p.ink, borderRadius: 20 },
  lead: { position: 'absolute', bottom: '26%', backgroundColor: p.gold, borderRadius: 4, paddingHorizontal: 4 },
});
