import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiFetch, leaveRoom, type Room } from '../api';
import { useAuth } from '../auth';
import { onConfirmLeave } from '../backGuard';
import { GameResult } from '../GameShell';
import type { RootStackParamList } from '../navigation';
import { RoomSocket } from '../socket';
import { colors, ridgeColors as c } from '../theme';
import { AppModal } from '../ui';
import { pushToast } from '../toast';
import { Expedition } from '../ridge/expedition';
import { loadLandscape } from '../ridge/land';
import { Party, here, type Outing, type Summary, type Update } from '../ridge/party';
import { soundscape } from '../ridge/sound';
import { Key, Loading, s } from '../ridge/ui';
import { Valley } from '../ridge/world';
import { Hike, parseRidgeOptions } from './RidgeScreen';

const prefs = 'ridge.options.v1';

export default function RidgePartyScreen({ code }: { code: string }) {
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { token, user } = useAuth();
  const uid = user?.id;
  const leaving = useRef(false);
  const socket = useRef<RoomSocket | null>(null);
  const [game, setGame] = useState<Expedition>();
  const [failure, setFailure] = useState('');
  const [result, setResult] = useState<Summary>();
  const [closed, setClosed] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lost, setLost] = useState(false);
  const [attempt, retry] = useState(0);
  const reload = useCallback(() => {
    setFailure('');
    setLost(false);
    setGame(undefined);
    retry((n) => n + 1);
  }, []);
  const back = useCallback(
    (history = false) => {
      if (leaving.current) return;
      leaving.current = true;
      socket.current?.close();
      nav.popTo('Room', { code });
      if (history) requestAnimationFrame(() => nav.navigate('History'));
    },
    [code, nav],
  );
  const exit = useCallback(async () => {
    if (!token || leaving.current || busy) return;
    setBusy(true);
    try {
      if (!closed) await leaveRoom(token, code);
      leaving.current = true;
      socket.current?.close();
      nav.popTo('MainTabs');
    } catch (e) {
      setBusy(false);
      pushToast('离开失败', e instanceof Error ? e.message : '请重试');
    }
  }, [token, busy, closed, code, nav]);
  const request = useCallback(() => {
    if (leaving.current) return;
    if (result) return back();
    if (closed) return void exit();
    const state = game?.get();
    if (!game || !state?.ready || failure) return setConfirm(true);
    if (state.panel) game.close();
    else if (state.photo && !state.busy) game.camera();
    else game.open('leave');
  }, [back, closed, exit, failure, game, result]);

  useEffect(() => {
    const native = nav.addListener('beforeRemove', (e) => {
      if (Platform.OS === 'web' || leaving.current) return;
      e.preventDefault();
      request();
    });
    const web = onConfirmLeave(request);
    return () => {
      native();
      web();
    };
  }, [nav, request]);

  useEffect(() => {
    if (!token || !uid) return;
    const scope = new AbortController();
    let done = false,
      stopped = false,
      connected = false,
      last = Date.now();
    let active: Expedition | undefined;
    let audio: ReturnType<typeof soundscape> | undefined;
    let current: Outing | undefined;
    let loading: AbortController | undefined;
    let link: RoomSocket | undefined;
    const stale = () => stopped || done || leaving.current;
    const release = () => {
      loading?.abort();
      loading = undefined;
      active?.dispose();
      active = undefined;
      audio?.dispose();
      audio = undefined;
    };
    function close() {
      if (stale()) return;
      done = true;
      link?.close();
      release();
      setGame(undefined);
      setLost(false);
      setClosed(true);
      setConfirm(false);
    }
    const timer = setInterval(() => {
      if (!link || stale() || Date.now() - last < 6200) return;
      last = Date.now();
      connected = false;
      setLost(true);
      active?.connectionLost();
      link.reconnect();
    }, 1600);
    const raw = AsyncStorage.getItem(prefs).catch(() => null);
    const timeout = setTimeout(() => scope.abort(), 20000);
    // 先接上房间。地形异步装载时只保留最新的合并快照，换局和离开都会取消旧请求。
    const prepare = async (view: Outing, ws: RoomSocket) => {
      release();
      setGame(undefined);
      const load = (loading = new AbortController());
      const limit = setTimeout(() => load.abort(), 24000);
      try {
        const [world, opts] = await Promise.all([loadLandscape(view.area, token, load.signal), raw]);
        if (stale() || loading !== load || current?.match !== view.match) return;
        const party = new Party(current, (m) => ws.send(m));
        audio = soundscape(world.area);
        active = new Expedition(
          new Valley(world),
          { revision: 0, trip: here(current) },
          parseRidgeOptions(opts),
          () => Promise.reject(new Error('结伴徒步由房间同步')),
          audio,
          (o) => void AsyncStorage.setItem(prefs, JSON.stringify(o)).catch(() => {}),
          party,
        );
        if (!connected) active.connectionLost();
        setGame(active);
      } catch (e) {
        if (!stale() && loading === load) {
          done = true;
          ws.close();
          setLost(false);
          setFailure(
            load.signal.aborted ? '载入目的地超时' : e instanceof Error ? e.message : '地图载入失败',
          );
        }
      } finally {
        clearTimeout(limit);
      }
    };
    void apiFetch<Room>('/api/rooms/' + encodeURIComponent(code), { signal: scope.signal }, token)
      .then((room) => {
        if (stale()) return;
        if (room.game !== 'ridge' || !room.players.some((p) => p.id === uid)) return back();
        const ws = new RoomSocket(code, token);
        socket.current = link = ws;
        last = Date.now();
        ws.onAny((msg) => {
          if (stale()) return;
          if (msg.type === 'room_closed') return close();
          if (msg.type === 'error') {
            const message = String(msg.message || '暂时无法完成操作');
            if (active) active.warn(message);
            if (!active || active.get().panel) pushToast('结伴徒步', message);
            return;
          }
          if (!['sync', 'game_start', 'ridge_state', 'game_over'].includes(msg.type)) return;
          const packet = (msg.game ?? msg.ridge_result) as Update | undefined;
          if (!packet?.match || !packet.players?.some((p) => p.id === uid)) {
            if (msg.type === 'sync') {
              if ((msg.room as Room | undefined)?.status === 'waiting') back();
              else close();
            }
            return;
          }
          const fresh = packet.match !== current?.match;
          if (fresh && (!packet.book || !packet.area || !packet.roster)) {
            if (msg.type === 'ridge_state') ws.reconnect();
            return;
          }
          if (!fresh && current && packet.frame < current.frame && msg.type === 'ridge_state') return;
          current = { ...(fresh ? {} : current), ...packet } as Outing;
          last = Date.now();
          if (!connected) {
            connected = true;
            setLost(false);
          }
          if (current.finished) {
            done = true;
            ws.close();
            release();
            setGame(undefined);
            setConfirm(false);
            setResult(current);
            return;
          }
          if (fresh) void prepare(current, ws);
          else active?.receive(current, msg.type === 'sync');
        });
        ws.connect(undefined, (reason) => {
          if (stale()) return;
          if ([4001, 4003, 4004].includes(reason)) close();
          else {
            connected = false;
            setLost(true);
            active?.connectionLost();
          }
        });
      })
      .catch((e) => {
        if (stale()) return;
        if (String(e?.message ?? '').includes('房间不存在')) close();
        else setFailure(scope.signal.aborted ? '读取房间超时' : String(e?.message || '读取房间失败'));
      })
      .finally(() => clearTimeout(timeout));

    return () => {
      stopped = true;
      clearInterval(timer);
      clearTimeout(timeout);
      scope.abort();
      link?.close();
      socket.current = null;
      release();
    };
  }, [token, uid, code, attempt, back]);
  return (
    <View style={a.screen}>
      <StatusBar hidden />
      {result ? (
        <GameResult
          visible
          title={result.name + ' · 行程结束'}
          result={'一起走过 ' + result.found.length + ' 处地点'}
          reason={result.book.shots + ' 张照片  ·  ' + result.book.group + ' 张多人合影'}
          onBackToRoom={() => back()}
          onViewHistory={() => back(true)}
        >
          {result.roster.map((r) => (
            <View key={r.id} style={s.row}>
              <Text numberOfLines={1} style={a.name}>
                {r.name}
              </Text>
              <Text numberOfLines={1} style={[s.digits, a.detail]}>
                {r.meters + ' m  ·  ' + r.photos + ' 张'}
              </Text>
            </View>
          ))}
          {!!result.book.album.length && (
            <Text style={a.detail}>在战绩中打开同行相册，重看沿途的照片。</Text>
          )}
        </GameResult>
      ) : closed || failure ? (
        <View style={[s.fill, s.center, a.message]}>
          <Text style={s.heading}>{closed ? '本次结伴已结束' : '暂时无法出发'}</Text>
          <Text style={s.note}>{closed ? '房间已关闭，或你已经离开队伍。' : failure}</Text>
          <View style={s.row}>
            <Key label={closed ? '返回游戏库' : '离开队伍'} press={request} />
            {!closed && <Key label="重新连接" main press={reload} />}
          </View>
        </View>
      ) : game ? (
        <Hike game={game} exit={() => void exit()} reload={reload} />
      ) : (
        <Loading />
      )}
      {lost && (
        <View style={a.lost} pointerEvents="none">
          <Text style={s.text} numberOfLines={1}>
            与队伍重新连接中…
          </Text>
        </View>
      )}
      <AppModal visible={confirm} onClose={() => setConfirm(false)}>
        <Text style={a.detail}>离开后无法再加入本次徒步。确认离开队伍？</Text>
        <Key label="留下" press={() => setConfirm(false)} />
        <Key label="离开队伍" disabled={busy} main press={() => void exit()} />
      </AppModal>
    </View>
  );
}
const a = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.deep, overflow: 'hidden' },
  message: { gap: 16, padding: 20, alignSelf: 'center', maxWidth: 560 },
  lost: {
    position: 'absolute',
    top: 12,
    alignSelf: 'center',
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: c.shade,
  },
  name: { color: colors.text, flex: 1, fontSize: 15, fontWeight: '600' },
  detail: { color: colors.textMuted, fontSize: 14 },
});
