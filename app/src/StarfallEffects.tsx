import React, { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Stop } from 'react-native-svg';
import type { Effect, Warning } from './starfall';
import { starfallColors as c } from './theme';

const native = Platform.OS !== 'web';

function usePulse(ms: number, motion: boolean, initial = 0) {
  const [v] = useState(() => new Animated.Value(motion ? initial : .66));
  useEffect(() => {
    if (!motion) return;
    const anim = Animated.timing(v, { toValue: 1, useNativeDriver: native,
      duration: ms*(1-initial), easing: Easing.linear });
    anim.start();
    return () => anim.stop();
  }, [ms, v, motion, initial]);
  return v;
}

function useInitialAge(frame: number, start: number, length: number) {
  return useState(() => Math.min(.95, Math.max(0, (frame-start)/length)))[0];
}

const radial = (x: number, y: number, r: number) => ({
  position: 'absolute' as const, left: x-r, top: y-r, width: r*2, height: r*2, borderRadius: r,
});

export function Telegraph({ cue, scale, ownTeam, frame, motion }: {
  cue: Warning; scale: number; ownTeam: number; frame: number; motion: boolean;
}) {
  const ticks = cue.end-cue.start;
  const age = useInitialAge(frame, cue.start, ticks);
  const progress = usePulse(ticks*100, motion, age);
  const r = cue.r*scale;
  const danger = cue.team !== ownTeam;
  const color = danger ? c.teams[1] : c.mint;
  return <View testID="starfall-telegraph" style={[radial(cue.x*scale, cue.y*scale,r), {
    borderWidth: 2, borderColor: color, backgroundColor: danger ? c.warning : c.veil,
  }]}>
    <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: r, borderWidth: 5, borderColor: color,
      opacity: .64, transform: [{ scale: progress }] }]}/>
    <Svg width="100%" height="100%" viewBox="0 0 100 100">
      <Circle cx={50} cy={50} r={44} stroke={c.pearl} opacity={.7} strokeWidth={1} strokeDasharray="6 5" fill="none"/>
      {[0,90,180,270].map(a => <Path key={a} rotation={a} origin="50,50"
        d="M45 3L50 14L55 3L50 6Z" fill={color} stroke={c.ink} strokeWidth={.7}/>)}
      {danger && <Path d="M47 36H53L52 53H48ZM48 56H52V60H48Z" fill={c.pearl} stroke={c.ink} strokeWidth={1}/>}
    </Svg>
  </View>;
}

function Ripple({ tint, kind }: { tint: string; kind: string }) {
  const healing = ['heal','shield','return','level','speed'].includes(kind);
  return <Svg width="100%" height="100%" viewBox="0 0 100 100">
    <Circle cx={50} cy={50} r={46} fill={tint} fillOpacity={.12} stroke={tint} strokeWidth={4}/>
    <Circle cx={50} cy={50} r={41} stroke={c.pearl} strokeWidth={.95} fill="none" strokeDasharray="32 4"/>
    {Array.from({ length: 8 }, (_, j) => <G key={j} rotation={45*j} origin="50,50">
      {healing ? <Path d="M50 10 Q32 28 50 47 Q68 28 50 10" fill={tint} fillOpacity={.12} stroke={tint} strokeWidth={1.3}/> :
        <Path d="M49 6L45 23L53 18L50 41L60 14L51 18Z" fill={j%2 ? c.pearl : tint} opacity={.83}/>}
    </G>)}
    {kind === 'tide' && <Path d="M8 54 Q29 28 51 52 T92 52 M12 69 Q30 46 50 65 T87 64" stroke={c.pearl} strokeWidth={4} fill="none"/>}
    {kind === 'gravity' && [0,90,180,270].map(turn=><Path key={turn} d="M38 23L50 41L62 23L50 29Z" rotation={turn} origin="50,50" fill={c.gold}/>)}
    {kind === 'heal' && <Path d="M45 32H55V45H68V55H55V68H45V55H32V45H45Z" fill={c.pearl}/>}
  </Svg>;
}

export const CombatEffect = React.memo(function CombatEffect({ fx, scale, motion, frame }: {
  fx: Effect; scale: number; motion: boolean; frame: number;
}) {
  const [start,kind,team,x,y,tx,ty,value,radius,id,source] = fx;
  const initial = useInitialAge(frame, start, 6);
  const pulse = usePulse(540, motion, initial);
  const projectile = ['arrow','frost','flower','bolt','dash','hit'].includes(kind);
  const dx = (tx-x)*scale, dy = (ty-y)*scale;
  const angle = Math.atan2(dy,dx)*180/Math.PI;
  const tint = ['heal','return','speed','flower','tide'].includes(kind) ? c.mint
    : ['shield','level','meteor','break','defeat','gravity'].includes(kind) ? c.gold
      : ['burst','frost','spell'].includes(kind) ? c.violet : c.teams[team] ?? c.gold;
  const X = tx*scale, Y = ty*scale;
  const opacity = pulse.interpolate({ inputRange: [0,.38,1], outputRange: [1,1,0] });
  const travel = (d: number) => pulse.interpolate({ inputRange: [0,.33,1], outputRange: [-d,0,0] });
  const impact = pulse.interpolate({ inputRange: [0,.22,.48,1], outputRange: [projectile ? 0 : .5,.97,1,0] });
  const size = radius*scale || (kind === 'break' ? 85 : kind === 'defeat' ? 54 : 0);
  const large = !!size || kind === 'slash';
  const small = source?.startsWith('m');
  const trail = kind === 'rain' || kind === 'meteor';
  const length = small ? 14 : kind === 'dash' ? 78 : 38;
  return <>
    {motion && projectile && <Animated.View style={{ position:'absolute', left:X-length/2, top:Y-21, width:length, height:12,
      opacity: pulse.interpolate({inputRange:[0,.29,.38,1],outputRange:[1,1,0,0]}),
      transform: [{translateX:travel(dx)}, {translateY:travel(dy)}, {rotate:angle+'deg'}] }}>
      <Svg width="100%" height="100%" viewBox="0 0 40 12">
        <Defs><LinearGradient id={'tail'+id} x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={tint} stopOpacity={0}/><Stop offset="1" stopColor={tint}/>
        </LinearGradient></Defs>
        <Path d="M0 6L31 1L40 6L31 11Z" fill={'url(#tail'+id+')'}/>
        <Path d="M7 6L32 4L39 6L32 8Z" fill={c.pearl}/>
      </Svg>
    </Animated.View>}
    {size > 0 && <Animated.View style={[radial(X,Y,size), { opacity, transform: [
      { scale: pulse.interpolate({inputRange:[0,.46,1],outputRange:[.26,1,1.04]}) },
      { rotate: pulse.interpolate({inputRange:[0,1],outputRange:['-15deg','18deg']}) },
    ] }]}>
      <Ripple tint={tint} kind={kind}/>
    </Animated.View>}
    {trail && motion && <Animated.View style={[radial(X,Y,size),{opacity,
      transform:[{translateY:travel(155)}, {translateX:travel(-58)}]}]}>
      <Svg width="100%" height="100%" viewBox="0 0 100 100">
        {Array.from({length:kind==='rain'?7:1},(_,j) => <Path key={j}
          d={kind === 'rain' ? "M61 20L50 51L46 53L47 49Z" : "M70 0L54 50L43 61L44 48Z"} fill={tint} stroke={c.pearl} strokeWidth={1.4}
          transform={j ? 'translate('+(j%3-1)*22+' '+(j%2 ? 16 : -11)+')' : undefined}/>)}
      </Svg>
    </Animated.View>}
    {kind === 'slash' && <Animated.View style={[radial(X,Y-15,43),{opacity, transform:[
      {rotate:pulse.interpolate({inputRange:[0,1],outputRange:[(angle-115)+'deg',(angle+45)+'deg']})}]}]}>
      <Svg width="100%" height="100%" viewBox="0 0 80 80">
        <Path d="M6 65 Q85 52 64 5 Q71 67 6 65M25 69Q62 64 71 38Q60 70 25 69Z" fill={tint} stroke={c.pearl}/>
      </Svg>
    </Animated.View>}
    {!radius && <Animated.View style={[radial(X,Y-14,small ? 6 : large ? 23 : 16),{
      opacity:impact,transform:[{scale:pulse.interpolate({inputRange:[0,.35,1],outputRange:[.1,1,1.35]})}],
    }]}>
      <Svg width="100%" height="100%" viewBox="0 0 32 32">
        <Path fill={c.pearl} stroke={tint} strokeWidth={1.7} d="M16 0L19 12L31 8L21 17L30 27L18 21L16 32L13 20L2 26L11 16L2 6L14 13Z"/>
      </Svg>
    </Animated.View>}
    {!!value && !small && <Animated.View style={{position:'absolute',left:X-27+((id??0)%3-1)*20,top:Y-51,
      opacity:impact,transform:[{translateY:pulse.interpolate({inputRange:[0,1],outputRange:[0,-38]})}]}}>
      <Text style={[styles.pop,{color:kind === 'level' ? c.mint : c.gold,fontSize:value>=300?20:15}]}>
        {kind === 'level' ? '升级 '+value : '−'+value}
      </Text>
    </Animated.View>}
  </>;
}, (a,b) => a.scale === b.scale && a.motion === b.motion && a.fx[9] === b.fx[9] && a.fx[0] === b.fx[0]);

const styles = StyleSheet.create({
  pop:{fontWeight:'900',textShadowColor:c.ink,textShadowRadius:3,textShadowOffset:{width:0,height:1},minWidth:54,textAlign:'center'},
});
