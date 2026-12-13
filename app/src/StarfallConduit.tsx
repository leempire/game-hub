import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, G, Path } from 'react-native-svg';
import type { Battle, Unit, Zone } from './starfall';
import { starfallColors as c } from './theme';
import { AppModal } from './ui';

function zoneTint(z: Zone) {
  return z.contested ? c.violet : z.owner === null ? c.gold : c.teams[z.owner];
}

export function ZoneMap({zone,scale}:{zone:Zone;scale:number}) {
  const x = zone.x*scale, y = zone.y*scale, r = Math.max(6,zone.radius*scale);
  return <G>
    <Circle cx={x} cy={y} r={r+2} stroke={c.ink} strokeWidth={4} fill={zoneTint(zone)} fillOpacity={.45}/>
    <Circle cx={x} cy={y} r={r+2} stroke={zoneTint(zone)} strokeWidth={2.3} fill="none"/>
    <Path d={`M${x} ${y-4}l4 4-4 4-4-4Z`} fill={c.pearl}/>
  </G>;
}

export function ConduitRing({zone,scale}:{zone:Zone;scale:number}) {
  const r=zone.radius*scale, tint=zoneTint(zone);
  return <View testID="starfall-zone" style={{position:'absolute',left:zone.x*scale-r,top:zone.y*scale-r,
    width:r*2,height:r*2,opacity:zone.open?1:.64}}>
    <Svg width="100%" height="100%" viewBox="0 0 200 200">
      <Circle cx={100} cy={100} r={98} stroke={c.ink} strokeWidth={4} fill={tint} fillOpacity={.13}/>
      <Circle cx={100} cy={100} r={98} stroke={tint} strokeWidth={2.5} fill="none"/>
      <Circle cx={100} cy={100} r={92} stroke={c.pearl} strokeWidth={1} strokeDasharray="9 5" fill="none" opacity={.7}/>
      {[0,45,90,135,180,225,270,315].map(a=><Path key={a} d="M89 6L100 20L111 6L100 10Z"
        rotation={a} origin="100,100" fill={tint} stroke={c.ink} strokeWidth={1.2}/>)}
      <Path d="M100 71L112 90L129 100L112 110L100 129L88 110L71 100L88 90Z M100 87L113 100L100 113L87 100Z"
        fillRule="evenodd" fill={tint} stroke={c.ink} strokeWidth={1}/>
    </Svg>
  </View>;
}

export function ConduitGuide({zone,me,top,short}:{zone:Zone;me:Unit;top:number;short:boolean}) {
  const x=zone.x-me[3], y=zone.y-me[4];
  const status = !zone.open ? '即将开启' : zone.contested ? '争夺中' : zone.owner===null ? '未占领' :
    zone.owner===me[2] ? '我方占领' : '敌方占领';
  return <View testID="conduit-guide" pointerEvents="none" style={[s.guide,short ? {left:top+5,top:8} : {top}]}>
    <View style={{flexDirection:'row',alignItems:'center',gap:3}}>
      {Math.hypot(x,y) > zone.radius && <Ionicons name="arrow-forward" size={15} color={c.gold}
        style={{transform:[{rotate:Math.atan2(y,x)+'rad'}]}}/>}
      <Text style={s.gold}>{zone.name} · {Math.ceil(zone.remaining/10)}s</Text>
    </View>
    <Text style={[s.label,{color:zoneTint(zone)}]}>{status}{zone.rate>1?' ×2':''}</Text>
  </View>;
}

const talentIcons = [['flash','shield','footsteps'],['hourglass','heart','leaf']] as const;
export function TalentPanel({game,visible,close,learn}: {
  game:Battle; visible:boolean; close:()=>void; learn:(tier:number,index:number)=>void;
}) {
  const me = game.players.find(p=>p.id===game.you)!;
  return <AppModal visible={visible} onClose={close} cardStyle={s.dark}>
    <Text style={[s.gold,{fontSize:19}]}>战场天赋　Lv.{me.level}</Text>
    <Text style={[s.label,{marginTop:6}]}>每档选择一次，本局生效。选择后无法更换。</Text>
    {game.talents?.map((row,tier)=><View key={row.name} style={{gap:6,marginTop:14}}>
      <Text style={s.gold}>{row.level} 级 · {row.name}{me.available===tier?'　可选择':''}</Text>
      {row.options.map((opt,i)=>{
        const selected = me.talents?.[tier]===i;
        const available = me.available===tier;
        return <Pressable accessibilityRole="button" key={opt.name} testID={'talent-'+tier+'-'+i}
          accessibilityState={{selected,disabled:!available}} disabled={!available}
          onPress={()=>learn(tier,i)}
          style={({pressed})=>[s.option,{borderColor:available?c.gold:selected?c.mint:c.track,opacity:pressed?.6:1}]}>
          <Ionicons name={talentIcons[tier][i]} size={21} color={selected ? c.mint : c.gold}/>
          <View style={{flex:1,gap:3}}>
            <Text style={[s.gold,selected&&{color:c.mint}]}>{opt.name}{selected ? ' · 已选择' : ''}</Text>
            <Text style={s.label}>{opt.text}</Text>
          </View>
          {available&&<Ionicons name="add-circle-outline" size={25} color={c.gold}/>}
        </Pressable>;
      })}
    </View>)}
    <Pressable onPress={close} style={s.close}><Text style={s.gold}>返回战场</Text></Pressable>
  </AppModal>;
}

const s=StyleSheet.create({
  guide:{position:'absolute',left:8,backgroundColor:c.panel,borderRadius:8,paddingHorizontal:7,paddingVertical:4,gap:2},
  dark:{backgroundColor:c.ink,borderColor:c.brass,borderWidth:1},
  option:{flexDirection:'row',gap:10,padding:9,alignItems:'center',minHeight:54,borderWidth:1,borderRadius:11,backgroundColor:c.glass},
  label:{color:c.pearl,fontSize:12,lineHeight:17},
  gold:{color:c.gold,fontSize:13,fontWeight:'bold'},
  close:{minHeight:48,justifyContent:'center',alignItems:'center',marginTop:6},
});
