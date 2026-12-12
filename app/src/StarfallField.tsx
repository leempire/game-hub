import React, { useLayoutEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as Label } from 'react-native-svg';
import { sprites, terrain, type Battle, type Unit } from './starfall';
import { starfallColors as c } from './theme';

const spriteIndex = { minion: 5, camp: 6, tower: 7, core: 8 };
const red = { minion: 9, camp: 6, tower: 10, core: 11 };
const diameter = { hero: 58, camp: 58, core: 94, tower: 76, minion: 30 };
const faction = (team: number) => c.teams[team] ?? c.gold;

// Interpolate both the camera and actors over the same server frame.
function usePosition(x: number, y: number) {
  const [position] = useState(() => new Animated.ValueXY({ x, y }));
  const last = useRef({ x, y });
  useLayoutEffect(() => {
    const jump = Math.hypot(last.current.x - x, last.current.y - y) > 85;
    last.current = { x, y };
    if (jump) position.setValue({ x, y });
    else Animated.timing(position, { toValue: { x, y }, duration: 98,
      useNativeDriver: Platform.OS !== 'web', easing: Easing.linear }).start();
    return () => position.stopAnimation();
  }, [position, x, y]);
  return position.getTranslateTransform();
}

function Actor({ unit, scale, own, name }: { unit: Unit; scale: number; own: boolean; name?: string }) {
  const [, kind, team, x, y, hp, max, hero, shield, stunned, locked] = unit;
  const size = diameter[kind] * Math.min(1.35, Math.max(.85, scale * .78));
  const transform = usePosition(x * scale, y * scale);
  const tint = own ? c.mint : faction(team);
  const figure = kind === 'hero' ? hero : team === 1 ? red[kind] : spriteIndex[kind];
  const bar = kind === 'minion' ? 23 : Math.max(45, size * .9);
  return <Animated.View style={{ position: 'absolute', transform, left: -size/2, top: -size*.8, width: size, height: size }}>
    <View style={[s.shadow, { borderColor: tint, borderWidth: own ? 3 : 1.5 }]} />
    <Image source={sprites[figure]} resizeMode="contain"
      style={{ width: size, height: size, transform: [{ scaleX: kind === 'hero' && team === 1 ? -1 : 1 }] }} />
    {!!shield && <View style={[StyleSheet.absoluteFill, { borderWidth: 2, borderColor: c.gold, borderRadius: size, backgroundColor: c.halo }]} />}
    <View style={{ position: 'absolute', bottom: '101%', width: bar, alignSelf: 'center', alignItems: 'center' }}>
      {(name || locked) && <Text numberOfLines={1} style={[s.name, { color: own ? c.mint : c.pearl }]}>
        {stunned ? '眩晕' : locked ? '核心 · 保护' : name}
      </Text>}
      <View style={{ width: bar, height: kind === 'minion' ? 4 : 7, borderRadius: 3, overflow: 'hidden',
        backgroundColor: c.ink, padding: 1 }}>
        <View style={{ width: `${hp/max*100}%`, backgroundColor: tint, flex: 1 }} />
      </View>
    </View>
  </Animated.View>;
}

export function StarfallField({ game, width, height, me }: {
  game: Battle; width: number; height: number; me: Unit;
}) {
  const scale = Math.max(width / 870, height / 900, Math.min(width, height) / 395);
  const size = scale * 1000;
  // Keep the local hero away from both thumb zones, even near a fountain.
  const margin = Math.min(166, height * .38);
  const ox = Math.max(0, Math.min(size - width, me[3]*scale - width/2));
  const oy = Math.max(me[4]*scale-height+margin,
    Math.min(me[4]*scale-margin, Math.min(size-height, Math.max(0, me[4]*scale-height*.52))));
  const transform = usePosition(-ox, -oy);
  const visible = (x: number, y: number) => x*scale >= ox-120 && x*scale < ox+width+120
    && y*scale >= oy-120 && y*scale < oy+height+120;
  const mini = Math.min(128, Math.max(75, Math.min(width, height) * .22));
  const names = new Map(game.roster.map(p => ['h'+p.id, p.name]));
  const reach = game.heroes[me[7]].reach * scale;
  return <View style={StyleSheet.absoluteFill} pointerEvents="none" testID="starfall-field">
    <Image source={terrain} blurRadius={18} style={{ position: 'absolute', width, height, opacity: .45 }} />
    <Animated.View style={{ width: size, height: size, transform }}>
      <Image source={terrain} style={{ width: size, height: size }} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: c.veil }]} />
      {!!me[5] && <View style={{ position: 'absolute', width: reach*2, height: reach*2, borderRadius: reach,
        borderColor: c.mint, opacity: .6, borderWidth: 1, left: me[3]*scale-reach, top: me[4]*scale-reach }} />}
      {game.units.filter(u => u[5] && visible(u[3], u[4])).sort((a,b) =>
        a === me ? 1 : b === me ? -1 : a[4]-b[4]).map(u =>
        <Actor key={u[0]} unit={u} own={u === me} scale={scale} name={u === me ? '我' : names.get(u[0])?.slice(0, 5)} />)}
    </Animated.View>
    <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
      {game.effects.map(([start, kind, team, x, y, tx, ty, damage, r], i) => {
        if (!visible(tx, ty)) return null;
        const age = game.frame-start;
        const tint = kind === 'heal' ? c.mint : kind === 'spell' ? c.gold : faction(team);
        const X = tx*scale-ox, Y = ty*scale-oy;
        return <React.Fragment key={i}>
          {r ? <Circle cx={X} cy={Y} r={r*scale*(.55+.15*age)} stroke={tint} strokeWidth={4-age}
            fill={tint} fillOpacity={.21-age*.04} /> :
            <Line x1={x*scale-ox} y1={y*scale-oy-14} x2={X} y2={Y-14} stroke={tint}
              strokeWidth={kind === 'hit' ? 2 : 5} opacity={1-age*.27} />}
          <Circle cx={X} cy={Y-14} r={8-age*2} fill={c.pearl} opacity={.85-age*.2}/>
          {!!damage && <Label x={X+10} y={Y-35-age*9} fill={c.gold} stroke={c.ink} strokeWidth={.45}
            fontWeight="bold" fontSize={15}>−{damage}</Label>}
        </React.Fragment>;
      })}
    </Svg>
    <View style={[s.mini, { width: mini+4, height: mini+4 }]}>
      <Image source={terrain} style={{ width: mini, height: mini, opacity: .65 }} />
      <Svg width={mini} height={mini} style={StyleSheet.absoluteFill}>
        {game.units.filter(u => u[5] && u[1] !== 'minion').map(u => <Circle key={u[0]}
          cx={u[3]*mini/1000} cy={u[4]*mini/1000} r={u===me ? 5 : u[1]==='hero' ? 3.6 : u[1]==='camp' ? 2 : 3}
          fill={u === me ? c.mint : faction(u[2])} stroke={u===me ? c.pearl : c.ink} strokeWidth={1.1}/>)}
      </Svg>
    </View>
  </View>;
}
const s = StyleSheet.create({
  shadow: { position: 'absolute', left: '8%', bottom: '1%', width: '84%', height: '32%', borderRadius: 100, backgroundColor: c.shadow },
  name: { backgroundColor: c.glass, fontSize: 11, fontWeight: 'bold', paddingHorizontal: 3, borderRadius: 4 },
  mini: { position: 'absolute', left: 8, top: 8, borderWidth: 2, borderColor: c.brass, backgroundColor: c.ink, borderRadius: 8, overflow: 'hidden' },
});

// Each skill has a distinct silhouette, even when the colour is hard to see.
const sigils = [
  ['M3 21Q25 17 34 3Q29 23 3 21M9 26Q28 24 35 10Q32 28 9 26',
   'M19 2L33 7L30 21L19 30L8 21L5 7Z M19 6V25L26 19L29 10Z',
   'M2 9L16 16L19 1L22 16L36 9L24 21L31 29L19 24L7 29L14 21Z'],
  ['M1 18L19 4L15 11L24 6L4 22L8 16Z M12 28L31 8L26 9L36 2L32 14L31 11L16 29Z M23 28L36 16L32 24Z',
   'M1 5Q22 10 36 4L27 13L9 12Z M6 15L28 15L21 21L12 20Z M12 23L23 23L17 29Z',
   'M4 2L14 11L10 11L17 22L6 13L8 12Z M15 2L29 17L25 16L32 30L18 17L21 17Z M26 2L36 13L29 10Z'],
  ['M19 1L23 11L36 14L23 18L19 30L15 18L2 14L15 11Z',
   'M19 0L24 11L34 7L25 16L34 25L22 21L19 31L16 21L4 25L13 16L4 7L14 11Z',
   'M4 22L9 12L36 0L21 14L35 9L20 26L12 30Z M10 20L14 25L18 20L14 16Z'],
  ['M1 13L36 2L19 16L23 11Z M5 22L34 13L14 29L21 21Z',
   'M2 26L16 3L23 3L9 26Z M14 26L28 3L35 3L21 26Z',
   'M16 1Q18 13 5 14Q0 25 18 30Q11 21 21 15Q20 24 25 28Q37 20 29 7L27 14Q24 4 16 1'],
  ['M1 7Q18 8 19 26Q2 24 1 7M37 7Q20 8 19 26Q36 24 37 7M19 0L25 8L19 17L13 8Z',
   'M14 1H24V11H34V21H24V31H14V21H4V11H14Z',
   'M0 15Q12 14 18 28Q2 28 0 15M38 15Q26 14 20 28Q36 28 38 15M19 1Q8 12 19 25Q30 12 19 1'],
];
export const SkillSigil = React.memo(function SkillSigil({ hero, index }: { hero: number; index: number }) {
  const tint = [c.teams[0], c.mint, c.violet, c.teams[1], c.gold][hero];
  return <Svg width={32} height={25} viewBox="0 0 38 32">
    <Path d={sigils[hero][index]} fill={tint} stroke={c.pearl} strokeWidth={.85} fillRule="evenodd"/>
  </Svg>;
});
