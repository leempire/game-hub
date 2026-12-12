import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, Platform, Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { leaveRoom } from '../api';
import { useAuth } from '../auth';
import { onConfirmLeave, useWebHeldKeys } from '../backGuard';
import { GameResult } from '../GameShell';
import type { RootStackParamList } from '../navigation';
import { RoomSocket } from '../socket';
import { equipment, type Battle } from '../starfall';
import { SkillSigil, StarfallField } from '../StarfallField';
import { StarfallStandings, teams } from '../StarfallLobby';
import { colors, starfallColors as c } from '../theme';
import { AppModal } from '../ui';
import { notify } from '../utils';

const keys: Record<string, number[]> = {
  w: [0,-1], a: [-1,0], s: [0,1], d: [1,0], arrowup: [0,-1], arrowdown: [0,1], arrowleft: [-1,0], arrowright: [1,0],
};
type Send = (op: string, index?: number) => void;
function Controls({ game, enabled, move, act }: {
  game: Battle; enabled: boolean; move: (x: number, y: number) => void; act: Send;
}) {
  const me = game.players.find(p => p.id === game.you)!;
  const heroId = game.units.find(u => u[0] === 'h'+game.you)![7];
  const hero = game.heroes[heroId];
  const held = useRef(new Set<string>());
  const point = useRef<{ x: number; y: number; id: string } | null>(null);
  const direction = useRef([0,0]);
  const [knob, setKnob] = useState([0,0]);
  const update = useCallback((x: number, y: number) => {
    const length = Math.max(1, Math.hypot(x,y));
    direction.current = [x/length, y/length];
    setKnob(direction.current);
    move(x/length, y/length);
  }, [move]);
  const stop = useCallback(() => {
    held.current.clear();
    point.current = null;
    update(0,0);
  }, [update]);
  useEffect(() => {
    if (!enabled) { stop(); return; }
    const timer = setInterval(() => {
      const [x,y] = direction.current;
      if (x || y) move(x,y);
    }, 180);
    const sub = AppState.addEventListener('change', state => { if (state !== 'active') stop(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [enabled, move, stop]);
  function keyboard() {
    let x = 0, y = 0;
    for (const key of held.current) { x += keys[key][0]; y += keys[key][1]; }
    update(x,y);
  }
  useWebHeldKeys((key, repeat) => {
    if (Object.hasOwn(keys, key)) {
      if (!repeat) { held.current.add(key); keyboard(); }
      return true;
    }
    const skill = ['j','k','l'].indexOf(key);
    if (skill < 0) return false;
    if (!repeat) act('skill', skill);
    return true;
  }, key => { if (held.current.delete(key)) keyboard(); }, stop, enabled);
  // React Native Web has one gesture responder. Each finger needs its own pointer.
  const lastPointer = useRef({ skill: -1, time: 0 });
  function cast(index: number, time: number, pointer = false) {
    if (!enabled || me.cd[index]) return;
    if (pointer) lastPointer.current = { skill: index, time };
    else if (lastPointer.current.skill === index && time - lastPointer.current.time < 600) return;
    act('skill', index);
  }
  function start(e: GestureResponderEvent) {
    if (!enabled) return;
    const { pageX, pageY, identifier } = e.nativeEvent;
    point.current = { x: pageX, y: pageY, id: identifier };
  }
  function drag(e: GestureResponderEvent) {
    const p = point.current;
    if (!p || !enabled) return;
    const touch = Array.from(e.nativeEvent.touches ?? []).find(t => t.identifier === p.id) ?? e.nativeEvent;
    update((touch.pageX-p.x)/32, (touch.pageY-p.y)/32);
  }
  return <>
    <View testID="starfall-stick" style={s.stick} accessibilityLabel="拖动移动"
      {...(Platform.OS === 'web' ? {
        onPointerDown: e => {
          if (!enabled || point.current) return;
          const { pointerId, pageX, pageY } = e.nativeEvent;
          (e.currentTarget as unknown as HTMLElement).setPointerCapture(pointerId);
          point.current = { x: pageX, y: pageY, id: String(pointerId) };
        },
        onPointerMove: e => {
          const p = point.current;
          if (p && p.id === String(e.nativeEvent.pointerId)) {
            update((e.nativeEvent.pageX-p.x)/32, (e.nativeEvent.pageY-p.y)/32);
          }
        },
        onPointerUp: stop, onPointerCancel: stop,
      } : { onTouchStart: start, onTouchMove: drag, onTouchEnd: stop, onTouchCancel: stop })}>
      <View pointerEvents="none" style={[s.knob, { transform: [{ translateX: knob[0]*31 }, { translateY: knob[1]*31 }] }]}>
        <Ionicons name="move" color={c.pearl} size={26}/>
      </View>
    </View>
    <View style={s.skills} pointerEvents="box-none">
      {hero.skills.map((skill,i) => <Pressable key={skill} accessibilityRole="button" testID={'skill-'+i}
        disabled={!enabled || !!me.cd[i]} onPress={e => cast(i, e.timeStamp)}
        onPointerDown={Platform.OS === 'web' ? e => cast(i, e.timeStamp, true) : undefined}
        style={({ pressed }) => [s.skill, { right: [113,79,9][i], bottom: [3,62,86][i],
          borderColor: [c.steel,c.mint,c.gold][i], opacity: pressed ? .65 : 1 }]}>
        <SkillSigil hero={heroId} index={i}/>
        <Text style={s.text}>{me.cd[i] ? (me.cd[i]/10).toFixed(1) : skill}</Text>
      </Pressable>)}
      <Pressable style={[s.skill, s.attack]} disabled={!enabled} onPress={() => act('auto')}>
        <Ionicons name="locate" size={29} color={me.auto ? c.gold : c.steel}/>
        <Text style={s.text}>{me.auto ? '自动普攻' : '普攻已关'}</Text>
      </Pressable>
    </View>
  </>;
}

export default function StarfallScreen({ code }: { code: string }) {
  const { token } = useAuth();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const focused = useIsFocused();
  const safe = useSafeAreaInsets();
  const socket = useRef<RoomSocket | null>(null);
  const leaving = useRef(false);
  const [game, setGame] = useState<Battle>();
  const [online, setOnline] = useState(false);
  const [closed, setClosed] = useState(false);
  const [panel, setPanel] = useState('');
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const move = useCallback((dx: number, dy: number) => {
    socket.current?.send({ type: 'starfall_action', op: 'move', dx, dy });
  }, []);
  const act: Send = (op, index) => {
    if (online) socket.current?.send({ type: 'starfall_action', op, index });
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
  const status = !online ? '重新连接中…' : me.respawn ? `${Math.ceil(me.respawn/10)} 秒后复活`
    : me.recall ? `回城中 · ${Math.ceil(me.recall/10)}` : error || game.notice || (me.boost ? '移速提升' : '');
  return <View style={[s.root, { paddingTop: safe.top, paddingBottom: safe.bottom, paddingLeft: safe.left, paddingRight: safe.right }]}>
    <View style={s.root} onLayout={e => setSize(e.nativeEvent.layout)}>
      {!!size.width && <View style={[StyleSheet.absoluteFill, { overflow: 'hidden', bottom: portrait ? 147 : 0 }]}>
        <StarfallField game={game} width={size.width} height={size.height-(portrait ? 147 : 0)} me={unit}/>
      </View>}
      {Platform.OS === 'web' && size.width >= 950 &&
        <Text style={s.keys} pointerEvents="none">WASD 移动　J · K · L 施法</Text>}
      <View style={s.top} pointerEvents="box-none">
        <Pressable onPress={() => setPanel('score')} style={s.score}>
          <Text style={s.text}><Text style={{color:c.teams[0]}}>{game.kills[0]}</Text>　{time}　<Text style={{color:c.teams[1]}}>{game.kills[1]}</Text></Text>
          <Text style={s.sub}>{teams[unit[2]]} · {hero.name}　{me.kills}/{me.deaths}</Text>
        </Pressable>
        <Pressable style={s.menu} onPress={() => setPanel('leave')} accessibilityLabel="退出对局">
          <Ionicons name="exit-outline" size={22} color={c.pearl}/>
        </Pressable>
      </View>
      <Pressable style={[s.menu, { position: 'absolute', right: 9, top: 64, width: 78 }]} onPress={() => setPanel('shop')}>
        <Text style={s.gold}>商店 {me.gold}</Text>
      </Pressable>
      {!!status && <Text pointerEvents="none" style={s.notice}>{status}</Text>}
      <View style={[s.foot, { bottom: portrait ? 152 : 7 }]} pointerEvents="none">
        <Text style={s.text}>{unit[5]} / {unit[6]}{unit[8] ? '  +'+unit[8] : ''}</Text>
      </View>
      {portrait && <View style={s.loadout} pointerEvents="none">
        {me.items.map(i => <Image key={i} source={equipment[i]} style={{ width: 24, height: 24 }} />)}
      </View>}
      <Controls game={game} move={move} act={act} enabled={focused && online && !panel && !me.respawn && !game.finished}/>
      <Pressable disabled={!!me.respawn} style={[s.menu, { position: 'absolute', left: 12, bottom: portrait ? 142 : 132 }]}
        onPress={() => act('recall')}><Text style={s.text}>回城</Text></Pressable>
      <AppModal visible={panel === 'shop'} onClose={close} cardStyle={s.shop}>
        <Text style={[s.heading, { color: c.gold }]}>装备商店 · {me.gold} 金币</Text>
        {game.shop.map((item,i) => {
          const owned = me.items.includes(i);
          return <Pressable key={item.name} style={[s.row, s.item]} disabled={owned || item.cost > me.gold}
            onPress={() => act('buy', i)}>
            <Image source={equipment[i]} style={{ width: 45, height: 45, marginRight: 8 }} />
            <View style={{flex: 1}}><Text style={s.text}>{item.name}</Text>
              <Text style={{color: c.steel, fontSize: 12}}>{item.text}</Text></View>
            <Text style={{color: owned ? c.mint : item.cost > me.gold ? c.steel : c.gold}}>
              {owned ? '已装备' : item.cost + ' 金币'}</Text>
          </Pressable>;
        })}
        <Pressable style={s.row} onPress={close}><Text style={s.gold}>返回战场</Text></Pressable>
      </AppModal>
      <AppModal visible={panel === 'score'} onClose={close}>
        <Text style={s.heading}>战况 · {time}</Text>
        <Text style={{color: colors.text}}>{hero.skills.join(' / ')}　{hero.text}</Text>
        <StarfallStandings data={{ ...game, roster: game.roster.map(p => ({ ...p, ...game.players.find(v => v.id === p.id) })) }} />
        <Pressable style={s.row} onPress={close}><Text style={s.link}>返回战场</Text></Pressable>
      </AppModal>
      {leave}
      <GameResult visible={game.finished} result={game.winner === null ? '平局' : game.winner === unit[2] ? '胜利' : '战败'}
        reason={game.reason === 'time' ? '时间到，按建筑总血量、击败数结算' : '核心被摧毁'}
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
  foot: { position: 'absolute', alignSelf: 'center', backgroundColor: c.panel, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4 },
  notice: { position: 'absolute', alignSelf: 'center', top: '32%', backgroundColor: c.panel, color: c.gold, padding: 8, borderRadius: 10 },
  text: { color: c.pearl, fontSize: 13, fontWeight: '700' },
  gold: { color: c.gold, fontWeight: '700', fontSize: 13 },
  shop: { backgroundColor: c.ink, borderWidth: 1, borderColor: c.brass },
  item: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.glass },
  heading: { color: colors.text, fontSize: 19, fontWeight: 'bold', marginBottom: 12 },
  link: { color: colors.primary, fontWeight: '700', fontSize: 16 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 52, paddingVertical: 7 },
  loadout: { position: 'absolute', bottom: 10, left: 125, width: 48, flexDirection: 'row', flexWrap: 'wrap' },
  stick: { position: 'absolute', bottom: 12, left: 12, width: 112, height: 112, borderRadius: 56, backgroundColor: c.glass,
    borderColor: c.steel, borderWidth: 2, alignItems: 'center', justifyContent: 'center', ...(Platform.OS === 'web' ? { touchAction: 'none' } : {}) },
  knob: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderColor: c.steel, borderWidth: 2,
    borderRadius: 24, backgroundColor: c.glass },
  skills: { position: 'absolute', bottom: 6, right: 5, width: 176, height: 150 },
  skill: { position: 'absolute', width: 56, height: 56, borderRadius: 28, backgroundColor: c.panel, borderWidth: 2,
    alignItems: 'center', justifyContent: 'center' },
  attack: { right: 4, bottom: 2, borderColor: c.gold, width: 78, height: 78, borderRadius: 39 },
});
