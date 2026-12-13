import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, G, Line, Mask, Path, Polyline, Rect } from 'react-native-svg';
import { ConduitRing, ZoneMap } from './StarfallConduit';
import { guardian, portraits, sprites, terrain, type Aim, type Battle, type Point, type Unit } from './starfall';
import { CombatEffect, Telegraph } from './StarfallEffects';
import { starfallColors as c } from './theme';

const spriteIndex = { minion: 5, camp: 6, tower: 7, core: 8, boss: 6 };
const red = { minion: 9, camp: 6, tower: 10, core: 11, boss: 6 };
const diameter = { hero: 60, camp: 60, core: 108, tower: 86, minion: 34, boss: 104 };
const faction = (team: number) => c.teams[team] ?? c.gold;
const native = Platform.OS !== 'web';

// Camera, effects and actors share world coordinates and the same interpolation.
function usePosition(x: number, y: number, snap = false) {
  const [position] = useState(() => new Animated.ValueXY({ x, y }));
  const last = useRef({ x, y });
  useLayoutEffect(() => {
    const jump = Math.hypot(last.current.x - x, last.current.y - y) > 235;
    last.current = { x, y };
    if (jump || snap) position.setValue({ x, y });
    else Animated.timing(position, { toValue: { x, y }, duration: 97,
      useNativeDriver: native, easing: Easing.linear }).start();
    return () => position.stopAnimation();
  }, [position, x, y, snap]);
  return position.getTranslateTransform();
}

function useAction(unit: Unit, strike: number, motion: boolean) {
  const [, kind, team, x, y, hp] = unit;
  const [lift] = useState(() => new Animated.Value(0));
  const [swing] = useState(() => new Animated.Value(0));
  const [hit] = useState(() => new Animated.Value(0));
  const [face] = useState(() => new Animated.Value(team === 1 ? -1 : 1));
  const previous = useRef({x,y,hp});
  const walking = useRef<Animated.CompositeAnimation | null>(null);
  useLayoutEffect(() => {
    const last = previous.current;
    if (x !== last.x && (kind === 'hero' || kind === 'minion')) face.setValue(x > last.x ? 1 : -1);
    if (motion && hp < last.hp) {
      hit.setValue(1);
      Animated.timing(hit,{toValue:0,duration:172,useNativeDriver:native}).start();
    }
    previous.current = { x, y, hp };
  }, [x,y,hp,kind,face,hit,motion]);
  useEffect(() => {
    if (!motion || (kind !== 'hero' && kind !== 'minion' && kind !== 'boss')) return;
    if (!walking.current) {
      const cycle = Animated.loop(Animated.sequence([1,0].map(toValue =>
        Animated.timing(lift, {toValue, duration:174, useNativeDriver:native, isInteraction:false,
          easing:Easing.inOut(Easing.sin)}))));
      walking.current = cycle;
      cycle.start();
    }
    if (kind === 'boss') return;
    const timer = setTimeout(() => { walking.current?.stop(); walking.current = null; lift.setValue(0); }, 155);
    return () => clearTimeout(timer);
  }, [x,y,kind,lift,motion]);
  useEffect(() => () => {
    walking.current?.stop();
    walking.current = null;
    lift.setValue(0);
  }, [lift,motion]);
  useEffect(() => {
    if (!strike || !motion) return;
    swing.setValue(0);
    Animated.sequence([Animated.timing(swing,{toValue:1,duration:75,useNativeDriver:native}),
      Animated.timing(swing,{toValue:0,duration:163,useNativeDriver:native})]).start();
    return () => swing.stopAnimation();
  }, [strike, swing, motion]);
  return { lift, swing, hit, face };
}

function actorSize(unit: Unit, scale: number) {
  const creep = unit[1] === 'minion';
  return diameter[unit[1]] * Math.min(1.44, Math.max(.88, scale*.94)) *
    (creep && unit[11] === 2 ? 1.36 : creep && unit[11] === 1 ? .86 : 1);
}

function Actor({ unit, scale, own, name, motion, strike, targeted, enhanced, recalling }: {
  unit: Unit; scale: number; own: boolean; name?: string; motion: boolean;
  strike: number; targeted: boolean; enhanced: boolean; recalling: boolean;
}) {
  const [, kind, team, x, y, hp, max, hero, shield, stunned, locked, rank] = unit;
  const creep = kind === 'minion';
  const boss = kind === 'boss';
  const size = actorSize(unit,scale);
  const transform = usePosition(x*scale, y*scale);
  const tint = own ? c.mint : boss ? c.violet : faction(team);
  const figure = kind === 'hero' ? hero : team === 1 ? red[kind] : spriteIndex[kind];
  const bar = creep ? 24 : Math.max(52,size*.97);
  const { lift, swing, hit, face } = useAction(unit, strike, motion);
  const hpPct = hp/max;
  const title = stunned ? '眩晕' : unit[12] ? '减速' : locked ? (kind==='core' ? '核心保护' : '内塔保护') :
    boss ? '河道星兽' : kind === 'tower' ? (rank ? '内塔' : '外塔') : name;
  return <Animated.View style={{ position:'absolute',transform,left:-size/2,top:-size*.81,width:size,height:size }}>
    <View style={[s.shadow,{ borderColor:enhanced ? c.gold : tint,borderWidth:own ? 3 : 1.5 }]}/>
    {(targeted || recalling || boss) && <View style={[s.focus, {borderColor:targeted ? c.gold : recalling ? c.mint : c.violet}]}>
      <Svg width="100%" height="100%" viewBox="0 0 100 100">
        <Path d="M45 1H55L50 12ZM45 99H55L50 88ZM1 45V55L12 50ZM99 45V55L88 50Z" fill={targeted ? c.gold : c.mint}/>
      </Svg>
    </View>}
    {enhanced && <View style={[s.aura,{borderColor:c.gold}]}/>}
    <Animated.Image source={boss ? guardian : kind === 'hero' ? portraits[hero] : sprites[figure]} resizeMode="contain" style={{width:size,height:size,transform:[
      {scaleX:face}, {translateY:lift.interpolate({inputRange:[0,1],outputRange:[0,creep ? -2 : -4]})},
      {translateX:swing.interpolate({inputRange:[0,1],outputRange:[0,creep ? 3 : 7]})},
      {rotate:swing.interpolate({inputRange:[0,1],outputRange:['0deg','9deg']})},
      {scale:hit.interpolate({inputRange:[0,1],outputRange:[1,.90]})},
    ]}}/>
    {!!shield && <View style={[StyleSheet.absoluteFill,{borderWidth:2,borderColor:c.gold,borderRadius:size,backgroundColor:c.halo}]}/>}
    <View style={{position:'absolute',bottom:'100%',width:bar,alignSelf:'center',alignItems:'center'}}>
      {!!title && <View style={s.nameRow}>
        {kind === 'hero' && !!rank && <Text style={[s.rank,{backgroundColor:tint}]}>{rank}</Text>}
        <Text numberOfLines={1} style={[s.name,{color:stunned || locked ? c.gold : own ? c.mint : c.pearl}]}>{title}</Text>
      </View>}
      <View style={{width:bar,height:creep ? 4 : 7,borderRadius:3,overflow:'hidden',backgroundColor:c.ink,padding:1}}>
        <View style={{width:`${hpPct*100}%`,backgroundColor:tint,flex:1}}/>
        {!!shield && <View style={{position:'absolute',bottom:1,left:1,width:`${Math.min(1,shield/max)*100}%`,height:2,backgroundColor:c.gold}}/>}
      </View>
    </View>
  </Animated.View>;
}

function Radar({ game, me, size, camera, peek }: {
  game: Battle; me: Unit; size: number; camera: number[]; peek: (p: Point|null) => void;
}) {
  const world = game.world;
  const k = size/(world?.size ?? 1000);
  const [x,y,w,h] = camera.map(n => n*k);
  const aim = (px: number, py: number) => peek([Math.max(0,Math.min(px,size))/k,Math.max(0,Math.min(py,size))/k]);
  return <View testID="starfall-minimap" accessibilityLabel="按住小地图查看战场" style={[s.mini,{width:size+4,height:size+4}]}
    onStartShouldSetResponder={() => true}
    onResponderGrant={e => aim(e.nativeEvent.locationX,e.nativeEvent.locationY)}
    onResponderMove={e => aim(e.nativeEvent.locationX,e.nativeEvent.locationY)}
    onResponderRelease={() => peek(null)} onResponderTerminate={() => peek(null)}>
    <View pointerEvents="none">
      <Image source={terrain} style={{width:size,height:size,opacity:.6}}/>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        {world?.lanes.map((route,i) => <Polyline key={i} points={route.map(([a,b]) => a*k+','+b*k).join(' ')}
          fill="none" stroke={c.pearl} strokeWidth={2.5} opacity={.64}/>)}
        {world && <G>
          <Defs><Mask id="sight" x="0" y="0" width="100%" height="100%" maskUnits="userSpaceOnUse">
            <Rect width={size} height={size} fill="white"/>
            {game.units.filter(u => u[2] === me[2] && u[5]).map(u =>
              <Circle key={u[0]} cx={u[3]*k} cy={u[4]*k} r={world.sight[u[1]]*k} fill="black"/>)}
          </Mask></Defs>
          <Rect width={size} height={size} fill={c.shade} mask="url(#sight)"/>
          {world.camps.map(([a,b],i) => <Circle key={i} cx={a*k} cy={b*k} r={1.3} fill={c.gold}/>)}
          {game.boss===0 && <Circle cx={world.river[game.pit!][0]*k} cy={world.river[game.pit!][1]*k}
            r={4} fill={c.violet} stroke={c.ink}/>}
        </G>}
        {game.zone && <ZoneMap zone={game.zone} scale={k}/>}
        {game.units.filter(u => u[5] && u[2]>=0).sort((a,b) => +(a[1]==='hero')-+(b[1]==='hero')).map(u => {
          const X=u[3]*k, Y=u[4]*k;
          const tint = u===me ? c.mint : faction(u[2]);
          return u[1]==='tower' || u[1]==='core' ?
            <Rect key={u[0]} x={X-2.4} y={Y-2.4} width={5} height={5} fill={tint} stroke={c.ink} rotation={45} origin={X+','+Y}/> :
            <Circle key={u[0]} cx={X} cy={Y} r={u===me ? 4.4 : u[1]==='hero' ? 3.1 : 1.25}
              fill={tint} stroke={u===me ? c.pearl : c.ink} strokeWidth={u[1]==='minion'?.2:1}/>;
        })}
        <Rect x={x} y={y} width={w} height={h} fill="none" stroke={c.pearl} strokeWidth={1} opacity={.84}/>
      </Svg>
    </View>
  </View>;
}

export function StarfallField({ game, width, height, me, aim, motion, lock }: {
  game: Battle; width: number; height: number; me: Unit; aim: Aim|null; motion: boolean;
  lock: (key: string|null) => void;
}) {
  const [peek, setPeek] = useState<Point|null>(null);
  const world = game.world;
  const extent = world?.size ?? 1000;
  const scale = Math.max(width/1040,height/900,Math.min(width,height)/428);
  const size = scale*extent;
  const margin = Math.min(178,height*.43);
  const hero = game.heroes[me[7]];
  const cast = aim && hero.casts?.[aim.skill];
  // Keep the reticle visible even when the aim radius exceeds half the short edge.
  const [cx,cy] = peek ?? [me[3]+(cast && aim ? aim.dx*cast.reach*.54 : 0),
    me[4]+(cast && aim ? aim.dy*cast.reach*.54 : 0)];
  const ox = Math.min(cx*scale-Math.min(width*.38,188),Math.max(cx*scale-width+Math.min(width*.38,188),
    Math.min(size-width,Math.max(0,cx*scale-width*.5))));
  const oy = Math.max(cy*scale-height+margin,Math.min(cy*scale-margin,Math.min(size-height,Math.max(0,cy*scale-height*.52))));
  const transform = usePosition(-ox,-oy,!!peek || !!aim);
  const visible = (x: number,y: number,r=150) => x*scale >= ox-r && x*scale < ox+width+r && y*scale >= oy-r && y*scale < oy+height+r;
  const mini = Math.min(148,Math.max(85,Math.min(width,height)*.257));
  const names = new Map(game.roster.map(p => ['h'+p.id,p.name]));
  const state = game.players.find(p => p.id===game.you)!;
  const reach = (cast ? cast.reach || cast.radius : hero.reach)*scale;
  const px = me[3]*scale, py=me[4]*scale;
  const tx = Math.max(0,Math.min(size,px+(cast && aim ? cast.reach*scale*aim.dx : 0)));
  const ty = Math.max(0,Math.min(size,py+(cast && aim ? cast.reach*scale*aim.dy : 0)));
  const tint = aim?.cancel ? c.teams[1] : c.mint;
  const units = game.units.filter(u => u[5] && visible(u[3],u[4])).sort((a,b) => a===me ? 1 : b===me ? -1 : a[4]-b[4]);
  const strikes = new Map(game.effects.filter(e => e[10]).map(e => [e[10],e[9]]));
  const effects = game.effects.filter(e => visible(e[5],e[6],Math.max(125,e[8]*scale))
    && (e[8] || e[10] === me[0] || e[11] === me[0] || e[1] !== 'spell'));
  const tower = world && game.units.find(u => u[2]!==me[2] && (u[1]==='core'||u[1]==='tower') &&
    Math.hypot(u[3]-me[3],u[4]-me[4]) < (u[1]==='core'?world.coreRange:world.towerRange)+85);
  const towerR = (tower?.[1]==='core'?world?.coreRange:world?.towerRange) ?? 0;
  return <View style={StyleSheet.absoluteFill} testID="starfall-field">
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Image source={terrain} blurRadius={14} style={{ position:'absolute',width,height,opacity:.4 }}/>
      <Animated.View style={{width:size,height:size,transform}}>
        <Image source={terrain} style={{width:size,height:size}}/>
        <View style={[StyleSheet.absoluteFill,{backgroundColor:c.veil}]}/>
        {world?.rocks.map(([x,y,r],i) => visible(x,y,r*scale) && <View key={i} style={{position:'absolute',left:(x-r)*scale,top:(y-r)*scale,
          width:2*r*scale,height:2*r*scale,borderRadius:r*scale,borderWidth:1,borderColor:c.halo,backgroundColor:c.veil}}/>)}
        {world?.bases.map(([x,y],i) => visible(x,y,world.fountain*scale) && <View key={'b'+i} style={{
          position:'absolute',left:(x-world.fountain)*scale,top:(y-world.fountain)*scale,width:2*world.fountain*scale,
          height:2*world.fountain*scale,borderRadius:world.fountain*scale,borderColor:faction(i),borderWidth:2,opacity:.59}}/>)}
        {game.zone && visible(game.zone.x,game.zone.y,game.zone.radius*scale) &&
          <ConduitRing zone={game.zone} scale={scale}/>}
        {tower && <View style={{position:'absolute',left:(tower[3]-towerR)*scale,top:(tower[4]-towerR)*scale,width:2*towerR*scale,
          height:2*towerR*scale,borderRadius:towerR*scale,borderWidth:2,borderColor:c.teams[1],
          backgroundColor:Math.hypot(tower[3]-me[3],tower[4]-me[4]) <= towerR ? c.warning : c.veil}}/>}
        {!!me[5] && <View style={{position:'absolute',width:reach*2,height:reach*2,borderRadius:reach,
          borderColor:tint,opacity:aim ? 1 : .52,borderWidth:aim ? 2 : 1,left:px-reach,top:py-reach}}/>}
        {game.warnings?.map(q => visible(q.x,q.y,q.r*scale) && <Telegraph key={q.id} cue={q} scale={scale}
          ownTeam={me[2]} frame={game.frame} motion={motion}/>)}
        {units.map(u => <Actor key={u[0]} unit={u} own={u===me} scale={scale} motion={motion} strike={strikes.get(u[0])??0}
          targeted={state.lock===u[0]} recalling={u===me && !!state.recall}
          enhanced={u===me ? !!(state.boost || state.wild || state.rush) : u[1]==='minion' && !!game.bonus?.[u[2]]}
          name={u===me ? '我' : names.get(u[0])?.slice(0,5)}/>)}
        {effects.map((fx,i) => <CombatEffect key={fx[9] ?? fx[0]+'-'+i} fx={fx} scale={scale} motion={motion} frame={game.frame}/>)}
      </Animated.View>
    </View>
    <Pressable style={StyleSheet.absoluteFill} disabled={!world || !me[5]} accessibilityLabel="点选锁定目标"
      onPress={e => {
        // RN Web Pressable dispatches a browser click on release.
        const click = e.nativeEvent as unknown as MouseEvent;
        const locationX = e.nativeEvent.locationX ?? click.offsetX;
        const locationY = e.nativeEvent.locationY ?? click.offsetY;
        let key: string|null = null, best = 1;
        for (const u of units) {
          if (u[2]===me[2] || u[10]) continue;
          const diameter = actorSize(u,scale);
          const d = Math.hypot(u[3]*scale-ox-locationX,u[4]*scale-oy-locationY-diameter*.31)/Math.max(30,diameter*.57);
          if (d<best) { key=u[0]; best=d; }
        }
        if (key || state.lock) lock(state.lock===key ? null : key);
      }}/>
    {cast && <View pointerEvents="none" testID="starfall-aim" style={StyleSheet.absoluteFill}>
      <Svg width={width} height={height}>
        <Line x1={px-ox} y1={py-oy} x2={tx-ox} y2={ty-oy} stroke={tint} strokeWidth={3} strokeDasharray="8 4"/>
        <Circle cx={tx-ox} cy={ty-oy} r={Math.max(22,cast.radius*scale)} stroke={tint} strokeWidth={2} fill={tint} fillOpacity={.19}/>
        <Circle cx={tx-ox} cy={ty-oy} r={7} fill={c.pearl}/>
      </Svg>
    </View>}
    <Radar game={game} me={me} size={mini} camera={[ox/scale,oy/scale,width/scale,height/scale]} peek={setPeek}/>
    {peek && <Text testID="starfall-peek" style={s.peek} pointerEvents="none">松开回到英雄</Text>}
  </View>;
}
const s = StyleSheet.create({
  shadow:{position:'absolute',left:'8%',bottom:'1%',width:'84%',height:'32%',borderRadius:100,backgroundColor:c.shadow},
  nameRow:{flexDirection:'row',alignItems:'center',backgroundColor:c.glass,borderRadius:5,marginBottom:1},
  name:{fontSize:11,fontWeight:'bold',paddingHorizontal:3},
  rank:{fontSize:10,fontWeight:'900',paddingHorizontal:3,borderRadius:4,color:c.ink},
  focus:{position:'absolute',left:'-12%',top:'-6%',width:'124%',height:'124%',borderWidth:2,borderRadius:110},
  aura:{position:'absolute',left:'-9%',top:'63%',width:'118%',height:'41%',borderWidth:1,borderRadius:100,backgroundColor:c.halo},
  mini:{position:'absolute',left:8,top:8,borderWidth:2,borderColor:c.brass,backgroundColor:c.ink,borderRadius:11,overflow:'hidden',
    ...(Platform.OS==='web'?{touchAction:'none'}:{})},
  peek:{position:'absolute',alignSelf:'center',bottom:44,backgroundColor:c.panel,padding:6,color:c.pearl,borderRadius:12},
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
  ['M1 21L10 14L16 19L23 8L35 20L24 16L18 26L10 20Z M16 2H23L21 12L17 15Z',
   'M4 8L14 3L18 8L23 3L34 8L30 23L18 30L8 23Z M11 11L14 21L18 24L24 21L27 11Z',
   'M0 0L14 9L10 13Z M38 0L24 9L28 13Z M0 32L14 23L10 19Z M38 32L24 23L28 19Z M12 16L19 9L26 16L19 23Z'],
  ['M5 15Q19 2 33 15Q19 10 5 15 M1 24Q19 11 37 24Q19 20 1 24 M16 9L19 1L22 9Z',
   'M11 2L33 16L11 30L20 16Z M1 4L13 16L1 28L7 16Z',
   'M15 5L31 1V21Q22 31 21 23Q21 18 27 18V8L18 11V25Q6 34 6 26Q6 21 15 22Z'],
];
export const SkillSigil = React.memo(function SkillSigil({ hero, index }: { hero: number; index: number }) {
  const tint = [c.teams[0], c.mint, c.violet, c.teams[1], c.gold, c.mint, c.teams[0]][hero];
  return <Svg width={32} height={25} viewBox="0 0 38 32">
    <Path d={sigils[hero][index]} fill={tint} stroke={c.pearl} strokeWidth={.85} fillRule="evenodd"/>
  </Svg>;
});
