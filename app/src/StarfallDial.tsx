import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';
import { starfallColors as c } from './theme';

const accents = [c.teams[0],c.mint,c.violet,c.teams[1],c.gold,c.mint,c.teams[0]];

export const Dial = React.memo(function Dial({ id, hero, ultimate, cooldown=0, stick=false }: {
  id: string; hero: number; ultimate?: boolean; cooldown?: number; stick?: boolean;
}) {
  const tint = stick ? c.steel : accents[hero];
  const rim = ultimate ? c.gold : c.steel;
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    <Svg viewBox="0 0 100 100" width="100%" height="100%">
      <Defs>
        <RadialGradient id={'core'+id} cx="48%" cy="38%" rx="66%" ry="66%">
          <Stop offset="0" stopColor={tint} stopOpacity={.58}/>
          <Stop offset=".58" stopColor={c.lake}/>
          <Stop offset="1" stopColor={c.ink}/>
        </RadialGradient>
        <LinearGradient id={'rim'+id} x1="0%" y1="0%" x2="18%" y2="100%">
          <Stop offset="0" stopColor={c.pearl}/><Stop offset=".39" stopColor={rim}/>
          <Stop offset=".61" stopColor={ultimate ? c.brass : c.track}/><Stop offset="1" stopColor={rim}/>
        </LinearGradient>
      </Defs>
      <Circle cx={50} cy={50} r={48} stroke={'url(#rim'+id+')'} strokeWidth={stick?1.3:4}
        fill={'url(#core'+id+')'} fillOpacity={stick?.38:1}/>
      <Circle cx={50} cy={50} r={stick?35:42} stroke={tint} strokeWidth={1} fill="none" opacity={.56}/>
      {stick ? [0,90,180,270].map(a => <G key={a} rotation={a} origin="50,50">
        <Path d="M42 12L50 5L58 12L50 10Z" fill={c.pearl} opacity={.82}/>
        <Path d="M23 19L17 25M77 19L83 25" stroke={tint} strokeWidth={2}/>
      </G>) : <>
        <Path d="M14 32Q43 -14 86 32Q51 12 14 32" fill={c.pearl} opacity={.14}/>
        <Path d="M8 49L15 55L8 61M92 49L85 55L92 61" stroke={rim} strokeWidth={2} fill="none"/>
        <Path d="M20 71Q50 96 80 71L68 86Q50 94 32 86Z" fill={tint} opacity={.4}/>
      </>}
      {cooldown>0 && <>
        <Circle cx={50} cy={50} r={44} fill={c.shade}/>
        <Circle cx={50} cy={50} r={46} fill="none" stroke={c.gold} strokeWidth={5} rotation={-90} origin="50,50"
          strokeDasharray={[289*cooldown,290]}/>
      </>}
    </Svg>
  </View>;
});
