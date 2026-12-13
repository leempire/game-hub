import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { leaveRoom } from '../api';
import { useAuth } from '../auth';
import { onConfirmLeave } from '../backGuard';
import { GameResult } from '../GameShell';
import type { RootStackParamList } from '../navigation';
import { RoomSocket } from '../socket';
import { useBattleAudio, type Preferences } from '../starfallAudio';
import { equipment, type Aim, type Battle } from '../starfall';
import { Controls, type Send } from '../StarfallControls';
import { ConduitGuide, TalentPanel } from '../StarfallConduit';
import { StarfallField } from '../StarfallField';
import { StarfallStandings, teams } from '../StarfallLobby';
import { colors, starfallColors as c } from '../theme';
import { AppModal } from '../ui';
import { notify } from '../utils';

const preferences: [keyof Preferences, string][] = [
  ['music','背景音乐'], ['effects','战斗音效'], ['motion','动态特效'], ['vibration','关键事件振动'],
];

export default function StarfallScreen({ code }: { code: string }) {
  const { token } = useAuth();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const focused = useIsFocused();
  const safe = useSafeAreaInsets();
  const socket = useRef<RoomSocket | null>(null);
  const leaving = useRef(false);
  const [game, setGame] = useState<Battle>();
  const [aim, setAim] = useState<Aim|null>(null);
  const [online, setOnline] = useState(false);
  const [closed, setClosed] = useState(false);
  const [panel, setPanel] = useState('');
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const move = useCallback((dx: number, dy: number) => {
    socket.current?.send({ type: 'starfall_action', op: 'move', dx, dy });
  }, []);
  const { prefs, toggle } = useBattleAudio(game, focused && online && !closed);
  const act: Send = (op, index, data) => {
    if (online) socket.current?.send({ type: 'starfall_action', op, index, ...data });
  };
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(''), 1700);
    return () => clearTimeout(t);
  }, [error]);
  useEffect(() => {
    if (!token) return;
    const ws = new RoomSocket(code, token);
    socket.current = ws;
    let last = performance.now();
    let finished = false;
    ws.onAny(msg => {
      if (msg.type === 'error') setError(String(msg.message));
      if (msg.type === 'room_closed') setClosed(true);
      const view = (msg.game ?? msg.starfall_result) as Battle | undefined;
      if (msg.type === 'sync' && view?.game !== 'starfall') setClosed(true);
      if (view?.game !== 'starfall' || finished) return;
      last = performance.now();
      finished = view.finished;
      if (finished) setPanel('');
      setOnline(true);
      setGame(prev => view.heroes ? view : prev && { ...prev, ...view });
    });
    ws.connect(undefined, reason => {
      setOnline(false);
      if ([4001,4003,4004].includes(reason)) setClosed(true);
    });
    const timer = setInterval(() => {
      if (!finished && performance.now()-last > 5000 && AppState.currentState === 'active') {
        last = performance.now();
        ws.reconnect();
      }
    }, 1500);
    return () => { clearInterval(timer); socket.current = null; ws.close(); };
  }, [token, code]);
  useEffect(() => {
    const request = () => setPanel('leave');
    const native = nav.addListener('beforeRemove', e => {
      if (Platform.OS === 'web' || leaving.current) return;
      e.preventDefault();
      request();
    });
    const web = onConfirmLeave(request);
    return () => { native(); web(); };
  }, [nav]);
  function back(history = false) {
    leaving.current = true;
    nav.popTo('Room', { code });
    socket.current?.close();
    if (history) requestAnimationFrame(() => nav.navigate('History'));
  }
  async function exit() {
    if (!token || busy) return;
    setBusy(true);
    try {
      if (!closed) await leaveRoom(token, code);
      leaving.current = true;
      nav.popTo('MainTabs');
    } catch (e) { setBusy(false); notify('离开失败', (e as Error).message); }
  }
  const me = game?.players.find(p => p.id === game.you);
  const unit = game?.units.find(u => u[0] === 'h'+game.you);
  const close = () => setPanel('');
  const leave = <AppModal visible={panel === 'leave' && !game?.finished} onClose={close}>
    <Text style={s.heading}>退出星陨峡谷？</Text>
    <Text style={{ color: colors.text }}>退出按负场记录，人机会接手你的英雄。最后一名真人退出时结束对局。</Text>
    <Pressable style={s.row} onPress={close}><Text style={s.link}>继续战斗</Text></Pressable>
    <Pressable style={s.row} disabled={busy} onPress={exit}><Text style={{ color: colors.danger }}>确认退出</Text></Pressable>
  </AppModal>;
  if (!game || !me || !unit || closed) return <View style={[s.root, { justifyContent: 'center', alignItems: 'center' }]}>
    <Text style={s.text}>{closed ? '对局已关闭或席位已失效' : '正在同步战场…'}</Text>
    <Pressable style={s.row} onPress={() => closed ? exit() : setPanel('leave')}><Text style={s.text}>退出</Text></Pressable>
    {leave}
  </View>;
  const hero = game.heroes[unit[7]];
  const time = Math.floor(game.seconds/60) + ':' + String(game.seconds%60).padStart(2,'0');
  const portrait = size.height > size.width;
  const status = aim && hero.casts ? (aim.cancel ? '松开取消施法' : hero.skills[aim.skill]+' · 松开施放，远拖取消') :
    !online ? '重新连接中…' : me.respawn ? `${Math.ceil(me.respawn/10)} 秒后复活`
    : me.recall ? `回城中 · ${Math.ceil(me.recall/10)}` : error || game.notice || (unit[9] ? '眩晕' : unit[12] ? '减速中' : me.boost ? '移速提升' : me.lock ? '已锁定 · 点空地取消' : '');
  const miniBottom = 14+Math.min(148,Math.max(85,Math.min(size.width,size.height-(portrait?147:0))*.257));
  const counts = game.zone?.scores ?? game.kills;
  const buff = game.bonus?.[unit[2]] || 0;
  const objective = buff ? '推进强化 '+Math.ceil(buff/10)+'s' :
    me.wild ? '石灵祝福 '+Math.ceil(me.wild/10)+'s' :
    game.boss === 0 ? '星兽 · '+(game.pit ? '右下河道' : '左上河道') :
    game.siege ? '决战阶段' : '星兽 '+Math.ceil((game.boss??0)/10)+'s';
  const full = game.slots !== undefined && me.items.length >= game.slots;
  const recommended = full ? me.items.find(i => !me.forged?.includes(i)) :
    hero.build?.find(index => !me.items.includes(index));
  const quick = recommended == null ? undefined : full ? game.shop[recommended].forge : game.shop[recommended];
  return <View style={[s.root, { paddingTop: safe.top, paddingBottom: safe.bottom, paddingLeft: safe.left, paddingRight: safe.right }]}>
    <View style={s.root} onLayout={e => setSize(e.nativeEvent.layout)}>
      {portrait && <View style={s.deck} pointerEvents="none">
        <View style={{ height:1, backgroundColor:c.brass }}/>
        <View style={s.crest}/>
      </View>}
      {!!size.width && <View style={[StyleSheet.absoluteFill, { overflow: 'hidden', bottom: portrait ? 147 : 0 }]}>
        <StarfallField game={game} width={size.width} height={size.height-(portrait ? 147 : 0)} me={unit} aim={aim}
          motion={prefs.motion} lock={target => act('lock',undefined,{target})}/>
      </View>}
      {Platform.OS === 'web' && size.width >= 950 &&
        <Text style={s.keys} pointerEvents="none">WASD 移动　J · K · L 施法　点选锁敌</Text>}
      <View style={[s.top,size.width<360 && {gap:3,right:4}]} pointerEvents="box-none">
        <Pressable testID="starfall-preferences" accessibilityLabel="音效与显示设置" style={s.menu}
          onPress={() => setPanel('settings')}>
          <Ionicons name={prefs.effects || prefs.music ? 'volume-high-outline' : 'volume-mute-outline'} color={c.pearl} size={21}/>
        </Pressable>
        <Pressable testID="starfall-score" onPress={() => setPanel('score')} style={[s.score,size.width<360 && {paddingHorizontal:5}]}>
          <Text style={s.text}><Text style={{color:c.teams[0]}}>{counts[0]}</Text>　{time}　<Text style={{color:c.teams[1]}}>{counts[1]}</Text></Text>
          <Text style={s.sub}>{size.width>=360 ? teams[unit[2]]+' · ' : ''}{hero.name}　{me.kills}/{me.deaths}/{me.assists??0}</Text>
        </Pressable>
        <Pressable style={s.menu} onPress={() => setPanel('leave')} accessibilityLabel="退出对局">
          <Ionicons name="exit-outline" size={22} color={c.pearl}/>
        </Pressable>
      </View>
      <Pressable style={[s.menu, { position: 'absolute', right: 9, top: 64, width: 78 }]} onPress={() => setPanel('shop')}>
        <Text style={s.gold}>商店 {me.gold}</Text>
      </Pressable>
      {quick && recommended!=null && quick.cost <= me.gold && (portrait || size.height > 354) &&
        <Pressable accessibilityLabel={(full?'锻造':'购买')+game.shop[recommended].name} testID="starfall-quick"
          style={s.quick} onPress={() => act(full?'forge':'buy',recommended)}>
          <Image source={equipment[recommended]} style={{width:30,height:30}}/>
          <Text style={s.sub}>{full?'锻造':'购买'}{quick.cost}</Text>
        </Pressable>}
      {game.zone && <ConduitGuide zone={game.zone} me={unit} top={miniBottom} short={!portrait && size.height<335}/>}
      {game.world && (!game.zone || portrait || size.height>450) && <Text pointerEvents="none" style={[s.objective,{top:miniBottom+(game.zone?48:0)}]}>
        {objective}
      </Text>}
      {!!status && <Text pointerEvents="none" style={[s.notice,portrait && {top:64,maxWidth:size.width-192},aim?.cancel && {color:c.teams[1]}]}>{status}</Text>}
      <View testID="starfall-vitals" style={[s.foot, { bottom: portrait ? 152 : 7 }]} pointerEvents="none">
        <View style={s.vital}><View style={{backgroundColor:c.mint,height:4,width:`${100*unit[5]/unit[6]}%`}}/></View>
        <Text style={s.text}>{me.level ? 'Lv.'+me.level+'  ' : ''}{unit[5]} / {unit[6]}{unit[8] ? '  +'+unit[8] : ''}</Text>
      </View>
      {portrait && size.width >= 368 && <View style={s.loadout} pointerEvents="none">
        {me.items.map(i => <Image key={i} source={equipment[i]} style={{ width: 24, height: 24 }} />)}
      </View>}
      <Controls game={game} move={move} act={act} feedback={setError} aim={aim} setAim={setAim} enabled={focused && online && !panel && !me.respawn && !game.finished}/>
      <Pressable testID="starfall-recall" disabled={!!me.respawn} style={[s.menu, { position: 'absolute', left: 12, bottom: portrait ? 142 : 132 }]}
        onPress={() => act('recall')}><Text style={s.text}>回城</Text></Pressable>
      {me.available!=null && <Pressable testID="talent-ready" onPress={()=>setPanel('talents')}
        accessibilityRole="button" accessibilityLabel="选择战场天赋"
        style={[s.menu,{position:'absolute',borderColor:c.gold,minWidth:57},
          portrait ? {right:9,bottom:163} : {left:67,bottom:132}]}>
        <Ionicons size={20} color={c.gold} name="sparkles"/>
        <Text style={s.gold}>选天赋</Text>
      </Pressable>}
      {panel==='talents' && <TalentPanel game={game} visible close={close} learn={(tier,index)=>{
        act('talent',index,{tier});
        close();
      }}/>}
      <AppModal visible={panel === 'settings'} onClose={close} cardStyle={s.shop}>
        <Text style={[s.heading,{color:c.gold}]}>音效与显示</Text>
        {preferences.filter(([k]) => k !== 'vibration' || Platform.OS !== 'web').map(([key,label]) =>
          <Pressable key={key} testID={'starfall-'+key} accessibilityRole="switch" aria-checked={prefs[key]} accessibilityState={{checked:prefs[key]}}
            style={[s.row,s.item]} onPress={() => toggle(key)}>
            <Text style={[s.text,{flex:1}]}>{label}</Text>
            <Ionicons name={prefs[key] ? 'checkmark-circle' : 'ellipse-outline'} color={prefs[key]?c.mint:c.steel} size={21}/>
            <Text style={s.text}>{prefs[key]?' 开启':' 关闭'}</Text>
          </Pressable>)}
        <Text style={[s.sub,{lineHeight:19}]}>左手拖摇杆时，右手可同时点按或拖动技能，远拖取消。点选敌人锁定，按住小地图查看战场。红圈内的大招可以走位避开。</Text>
        <Pressable style={s.row} onPress={close}><Text style={s.gold}>返回战场</Text></Pressable>
      </AppModal>
      <AppModal visible={panel === 'shop'} onClose={close} cardStyle={s.shop}>
        <Text style={[s.heading, { color: c.gold }]}>装备商店 · {me.gold} 金币</Text>
        <Text style={s.sub}>{game.slots ? '已装备 '+me.items.length+'/'+game.slots : ''}　{full ? '装备已满，可继续锻造' : hero.role+' · 推荐出装已标记'}</Text>
        {game.shop.map((item,i) => {
          const owned = me.items.includes(i);
          const forged = !!me.forged?.includes(i);
          const upgrade = owned && !forged ? item.forge : undefined;
          const cost = upgrade?.cost ?? item.cost;
          const disabled = (!upgrade && (full || owned)) || cost > me.gold;
          return <Pressable key={item.name} style={[s.row, s.item]} disabled={disabled}
            onPress={() => act(upgrade ? 'forge' : 'buy', i)}>
            <Image source={equipment[i]} style={{ width: 45, height: 45, marginRight: 8 }} />
            <View style={{flex: 1}}><Text style={s.text}>{item.name}</Text>
              <Text style={{color:c.steel,fontSize:12}}>{item.text}</Text>
              {owned && item.forge && <Text style={{color:c.mint,fontSize:12}}>
                {forged ? '已强化' : '锻造追加'} · {item.forge.text}</Text>}
            </View>
            <View style={{alignItems:'flex-end'}}>
              {owned && <Text style={{color:c.mint,fontSize:12}}>已装备</Text>}
              {(!owned || upgrade) && <Text style={{color:disabled ? c.steel : c.gold}}>
                {upgrade ? '锻造 ' : i===recommended ? '推荐 · ' : ''}{cost} 金币</Text>}
            </View>
          </Pressable>;
        })}
        <Pressable style={s.row} onPress={close}><Text style={s.gold}>返回战场</Text></Pressable>
      </AppModal>
      <AppModal visible={panel === 'score'} onClose={close}>
        <Text style={s.heading}>战况 · {time}</Text>
        <Text style={{color: colors.text}}>{hero.skills.join(' / ')}　{hero.text}</Text>
        {hero.casts && <Text style={{color:colors.textSecondary}}>等级 {me.level} · 攻击 {me.power} · 普攻距离 {hero.reach}{'\n'}
          {hero.casts.map((a,i) => hero.skills[i]+' '+a.cd/10+'秒').join('　')}</Text>}
        {game.zone && <Text style={{color:colors.text}}>独占灵脉每秒得 {game.zone.rate} 分。率先获得 {game.zone.goal} 分或摧毁核心获胜。</Text>}
        {game.talents && <Pressable style={s.row} onPress={()=>setPanel('talents')}>
          <Text style={s.link}>天赋 · {me.talents?.map((choice,i)=>game.talents![i].options[choice].name).join(' / ')||'查看与选择'}</Text>
        </Pressable>}
        <StarfallStandings data={{ ...game, roster: game.roster.map(p => ({ ...p, ...game.players.find(v => v.id === p.id) })) }} />
        <Pressable style={s.row} onPress={close}><Text style={s.link}>返回战场</Text></Pressable>
      </AppModal>
      {leave}
      <GameResult visible={game.finished} result={game.winner === null ? '平局' : game.winner === unit[2] ? '胜利' : '战败'}
        reason={game.reason === 'time' ? (game.zone ? '时间到，按灵能、建筑总血量、击败数结算' : '时间到，按建筑总血量、击败数结算')
          : game.reason==='conduit' ? '率先集满灵能' : game.reason==='aborted' ? '所有玩家已离场' : '核心被摧毁'}
        onBackToRoom={() => back()} onViewHistory={() => back(true)}>
        <StarfallStandings data={game}/>
      </GameResult>
    </View>
  </View>;
}
const s = StyleSheet.create({
  root: { flex: 1, overflow: 'hidden', backgroundColor: c.ink },
  keys: { position: 'absolute', top: 12, alignSelf: 'center', backgroundColor: c.glass, color: c.pearl,
    fontSize: 13, paddingVertical: 6, paddingHorizontal: 12, borderRadius: 12 },
  top: { position: 'absolute', top: 8, right: 8, flexDirection: 'row', alignItems: 'center', gap: 6 },
  score: { backgroundColor: c.panel, borderColor: c.brass, borderWidth: 1, paddingHorizontal: 12,
    minHeight: 48, justifyContent: 'center', alignItems: 'center', borderRadius: 12 },
  sub: { color: c.steel, fontSize: 11, marginTop: 2 },
  menu: { backgroundColor: c.panel, borderWidth: 1, borderColor: c.brass, borderRadius: 14, minWidth: 48,
    minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  quick: {position:'absolute',top:116,right:9,width:78,height:54,alignItems:'center',justifyContent:'center',
    backgroundColor:c.panel,borderColor:c.gold,borderWidth:1,borderRadius:12},
  objective: {position:'absolute',left:8,fontSize:11,fontWeight:'bold',color:c.gold,paddingHorizontal:6,paddingVertical:3,
    backgroundColor:c.panel,borderRadius:6},
  vital: {backgroundColor:c.track,borderRadius:3,overflow:'hidden',marginBottom:2},
  foot: { position: 'absolute', alignSelf: 'center', backgroundColor: c.panel, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4 },
  notice: { position: 'absolute', alignSelf: 'center', top: '15%', backgroundColor: c.panel, color: c.gold, padding: 8, borderRadius: 10 },
  text: { color: c.pearl, fontSize: 13, fontWeight: '700' },
  gold: { color: c.gold, fontWeight: '700', fontSize: 13 },
  shop: { backgroundColor: c.ink, borderWidth: 1, borderColor: c.brass },
  item: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.glass },
  heading: { color: colors.text, fontSize: 19, fontWeight: 'bold', marginBottom: 12 },
  link: { color: colors.primary, fontWeight: '700', fontSize: 16 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 52, paddingVertical: 7 },
  loadout: { position: 'absolute', bottom: 10, left: '36%', width: 48, flexDirection: 'row', flexWrap: 'wrap' },
  deck:{position:'absolute',height:147,left:0,right:0,bottom:0,backgroundColor:c.ink,overflow:'hidden'},
  crest:{position:'absolute',width:330,height:330,borderRadius:165,backgroundColor:c.panel,borderWidth:2,
    borderColor:c.track,alignSelf:'center',top:25},
});
