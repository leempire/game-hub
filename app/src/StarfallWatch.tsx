import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Polygon, Rect } from 'react-native-svg';
import { portraits, terrain, type Summary, type Unit } from './starfall';
import { teams } from './StarfallLobby';
import { starfallColors as c } from './theme';

type Mark = [string,Unit[1],number,number,number,number,number,number];
export type PublicStarfall = Summary & { size: number; seconds: number; units: Mark[]; finished: boolean };

function SymbolMark({unit}: {unit: Mark}) {
  const [,kind,team,x,y,hp,max] = unit;
  const color = c.teams[team] ?? c.gold;
  const structure = kind === 'core' || kind === 'tower';
  const r = kind === 'core' ? 72 : kind === 'tower' ? 45 : kind === 'boss' ? 40 : 21;
  return <>
    {team === 1 ? <Polygon fill={color} stroke={c.ink} strokeWidth={10}
      points={[[x-r,y],[x,y-r],[x+r,y],[x,y+r]].map(pair=>pair.join(',')).join(' ')}/>
      : <Circle cx={x} cy={y} r={r} fill={color} stroke={c.ink} strokeWidth={10}/>}
    {structure && <>
      <Rect x={x-r} y={y-r-30} width={r*2} height={19} fill={c.ink}/>
      <Rect x={x-r} y={y-r-30} width={r*2*hp/max} height={16} fill={c.pearl}/>
    </>}
  </>;
}

/** No seat or camera target. Only draw markers included in the server's public snapshot. */
export default function StarfallWatch({game:g}: {game: PublicStarfall}) {
  const time = Math.floor(g.seconds/60)+':'+String(g.seconds%60).padStart(2,'0');
  const {zone:z} = g;
  const status = g.finished ? g.winner == null ? '本局结束' : teams[g.winner]+'胜利' :
    !z ? '经典推塔' : z.name+' · '+(!z.open ? '即将开启' : z.contested ? '争夺中' :
      z.owner == null ? '未占领' : teams[z.owner]+'占领');
  return <View style={s.panel} testID="watch-starfall">
    <View style={s.line}>
      {teams.map((team,i) => <React.Fragment key={team}>
        {i === 1 && <Text style={s.time}>{time}</Text>}
        <View style={s.team}>
          <Text style={[s.score,{color:c.teams[i]}]}>{team} {z ? z.scores[i] : g.kills[i]}</Text>
          <Text style={s.muted}>{z ? '击败 '+g.kills[i]+' · ' : ''}余塔 {g.units.filter(u=>u[1]==='tower' && u[2]===i).length}</Text>
        </View>
      </React.Fragment>)}
    </View>
    <Text style={s.status}>{status}</Text>
    <View style={s.map} testID="watch-starfall-map">
      <Image source={terrain} resizeMode="stretch" style={s.terrain}/>
      <Svg style={StyleSheet.absoluteFill} viewBox={'0 0 '+g.size+' '+g.size} width="100%" height="100%">
        {!!z && <Circle cx={z.x} cy={z.y} r={z.radius} fill={c.halo}
          stroke={z.owner==null ? c.gold : c.teams[z.owner]} strokeWidth={18}/>}
        {g.units.map(u => u[1] !== 'hero' && <SymbolMark key={u[0]} unit={u}/>)}
      </Svg>
      {g.units.map(([key,kind,team,x,y,,,hero]) => kind !== 'hero' ? null :
        <View key={key} style={[s.portrait,{left:`${100*x/g.size}%`,top:`${100*y/g.size}%`,
          borderColor:c.teams[team]}]}>
          <Image style={s.image} source={portraits[hero]}/>
        </View>)}
    </View>
    <Text style={s.muted}>蓝圆、红菱区分两队。动态单位仅显示共同视野。</Text>
    {teams.map((team,i) => <View key={team} style={s.list}>
      <View style={s.line}>
        <Text style={[s.label,{color:c.teams[i]}]}>{team}</Text>
        <Text style={s.muted}>击败 / 阵亡 / 助攻</Text>
      </View>
      {g.roster.filter(p=>p.team===i).map(p=><View style={s.line} key={p.id}>
        <Text style={s.label} numberOfLines={1}>{p.name}</Text>
        <Text style={s.muted}>{p.hero} · {p.level} 级</Text>
        <Text style={s.stat}>{p.kills} / {p.deaths} / {p.assists}</Text>
      </View>)}
      {!g.roster.some(p=>p.team===i) && <Text style={s.muted}>仅兵线和建筑</Text>}
    </View>)}
  </View>;
}

const s = StyleSheet.create({
  panel:{alignSelf:'center',width:'100%',maxWidth:540,padding:12,borderRadius:18,backgroundColor:c.ink,gap:9},
  line:{flexDirection:'row',alignItems:'center',gap:8},
  time:{color:c.pearl,fontSize:22,fontWeight:'900',fontVariant:['tabular-nums']},
  team:{flex:1,alignItems:'center'},
  score:{fontSize:17,color:c.gold,fontWeight:'900'},
  muted:{fontSize:12,color:c.steel,lineHeight:18,textAlign:'center'},
  status:{textAlign:'center',color:c.gold,fontWeight:'700'},
  map:{width:'100%',aspectRatio:1,overflow:'hidden',borderRadius:12,borderWidth:1,borderColor:c.brass},
  terrain:{width:'100%',height:'100%',position:'absolute',opacity:.72},
  portrait:{width:26,height:26,marginLeft:-13,marginTop:-13,backgroundColor:c.ink,
    position:'absolute',borderRadius:13,borderWidth:2,overflow:'hidden'},
  image:{width:'100%',height:'100%'},
  list:{paddingTop:8,borderTopColor:c.track,borderTopWidth:1,gap:5},
  label:{flex:1,fontSize:13,color:c.pearl,fontWeight:'700'},
  stat:{fontSize:13,color:c.pearl,minWidth:66,textAlign:'right',fontVariant:['tabular-nums']},
});
