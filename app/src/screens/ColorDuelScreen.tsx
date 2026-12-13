import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RootStackParamList } from '../navigation';
import { useAuth } from '../auth';
import { leaveRoom, type Room, type RoomPlayer } from '../api';
import { RoomSocket, type SocketMessage } from '../socket';
import { useDisconnectCountdown } from '../disconnect';
import { onConfirmLeave } from '../backGuard';
import { eventText, opposite, type DuelAction, type DuelView } from '../colorDuel';
import ColorDuelBoard from '../ColorDuelBoard';
import GameShell, { GameResult } from '../GameShell';
import { AppModal } from '../ui';
import { notify } from '../utils';
import { colors, fontSize, radius, spacing } from '../theme';

export default function ColorDuelScreen({ code }: { code: string }) {
  const { token, user } = useAuth();
  const uid = user?.id;
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { height } = useWindowDimensions();
  const safe = useSafeAreaInsets();
  const [game, setGame] = useState<DuelView | null>(null);
  const [roster, setRoster] = useState<RoomPlayer[]>([]);
  const [online, setOnline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const socket = useRef<RoomSocket | null>(null);
  const current = useRef<DuelView | null>(null);
  const pending = useRef<number | null>(null);
  const synced = useRef(false);
  const routing = useRef(false);
  const setPending = useCallback((revision: number | null) => {
    pending.current = revision;
    setBusy(revision !== null);
  }, []);
  const backToRoom = useCallback(() => {
    routing.current = true;
    socket.current?.close();
    nav.popTo('Room', { code });
  }, [code, nav]);
  const exit = useCallback(() => {
    routing.current = true;
    socket.current?.close();
    nav.popTo('MainTabs');
  }, [nav]);
  const requestBack = useCallback(() => {
    if (!current.current || current.current.phase === 'over') backToRoom();
    else setConfirm(true);
  }, [backToRoom]);
  useEffect(() => nav.addListener('beforeRemove', event => {
    if (Platform.OS === 'web' || routing.current) return;
    event.preventDefault();
    requestBack();
  }), [nav, requestBack]);
  useEffect(() => onConfirmLeave(requestBack), [requestBack]);

  useEffect(() => {
    if (!token) return;
    let disposed = false;
    const ws = new RoomSocket(code, token);
    socket.current = ws;
    const update = (msg: SocketMessage) => {
      const room = msg.room as Room;
      const sync = msg.type === 'sync';
      const view = (sync && room.status === 'waiting' ? msg.color_duel_result : msg.game) as DuelView | undefined;
      if (disposed || routing.current) return;
      const old = current.current;
      const same = view && old?.match_id === view.match_id;
      if (msg.type === 'color_duel_state' && (!synced.current || !same)) return;
      // 排阵时对手先锁定也会广播，自己的版本不变，不能据此解除正在提交的操作。
      if (same && old && (view.revision < old.revision || (old.phase === 'over' && view.phase !== 'over'))) return;
      if (!same || sync || view?.phase === 'over' ||
          (pending.current !== null && view && view.revision > pending.current)) setPending(null);
      if (!same || view?.phase === 'over') setConfirm(false);
      current.current = view ?? null;
      setGame(current.current);
      if (!same || room.players.length === 2) setRoster(room.players);
      synced.current = true;
      setOnline(true);
    };
    ws.on('sync', update);
    ws.on('game_start', update);
    ws.on('color_duel_state', update);
    ws.on('lobby', msg => {
      const room = msg.room as Room;
      if (room.status === 'playing') setRoster(room.players);
    });
    ws.on('player_disconnected', msg => setRoster(list => list.map(p => p.id === msg.user_id
      ? { ...p, connected: false, reconnect_left: Number(msg.timeout) } : p)));
    ws.on('player_reconnected', msg => setRoster(list => list.map(p => p.id === msg.user_id
      ? { ...p, connected: true, reconnect_left: null } : p)));
    ws.on('error', msg => {
      setPending(null);
      notify('提示', String(msg.message ?? '请重新操作'));
    });
    ws.on('room_closed', () => { notify('房间已解散'); exit(); });
    const wait = () => {
      synced.current = false;
      setPending(null);
      setOnline(false);
    };
    ws.connect(wait, closeCode => {
      if (disposed || routing.current) return;
      wait();
      if ([4001, 4003, 4004].includes(closeCode)) {
        notify(closeCode === 4004 ? '房间不存在' : '请重新加入房间');
        exit();
      }
    });
    return () => {
      disposed = true;
      socket.current = null;
      synced.current = false;
      ws.close();
    };
  }, [code, token, exit, setPending]);

  const act = (action: DuelAction) => {
    const ws = socket.current;
    if (!ws?.isConnected || !synced.current || !game || game !== current.current || pending.current !== null) return;
    setPending(game.revision);
    ws.send({ type: 'color_duel_action', ...action, match_id: game.match_id, revision: game.revision });
  };
  const leave = async () => {
    if (!token || leaving) return;
    setLeaving(true);
    try {
      await leaveRoom(token, code);
      exit();
    } catch (error) {
      setLeaving(false);
      notify('离开失败', error instanceof Error ? error.message : '请稍后重试');
    }
  };
  const finished = game?.phase === 'over';
  const rival = roster.find(p => p.id !== uid);
  const disconnected = !finished && rival?.connected === false;
  const seconds = useDisconnectCountdown(disconnected, rival?.reconnect_left);
  const players = game ? roster.map(p => {
    const isMe = p.id === uid;
    const side = isMe ? game.your_color : opposite(game.your_color);
    return { id: p.id, name: p.nickname || p.username, isMe, isBot: p.is_bot, connected: p.connected,
      identity: game.phase === 'setup' ? game.locked[side] ? '已锁定' : '排阵中' : '剩 ' + game.counts[side] + ' 枚',
      active: game.next === side };
  }) : [];
  const last = game?.history[game.history.length-1];
  const reason = game?.reason === 'disconnect' ? '断线超时' : game?.reason === 'surrender' ? '一方认输离场'
    : game && last ? eventText(game, last, side => side === game.your_color ? '你' : '对手') : undefined;
  return <View style={[s.page, { paddingTop: safe.top, paddingBottom: safe.bottom, paddingLeft: safe.left, paddingRight: safe.right }]}>
    <GameShell game="color_duel" code={code} connected={online} players={players} compact={height < 510}
      status={disconnected ? '对手断线，保座剩余 ' + seconds + ' 秒' : undefined}>
      {game && !finished ? <ColorDuelBoard key={game.match_id} game={game} blocked={!online || busy || confirm}
        onAction={act} onLeave={requestBack} /> : !finished && <View style={s.empty}>
        <Text style={s.heading}>{online ? '等待下一局' : '正在同步棋列…'}</Text>
        <Pressable accessibilityRole="button" style={s.button} onPress={backToRoom}><Text>返回房间</Text></Pressable>
      </View>}
      <AppModal visible={confirm && !finished} testID="duel-leave-confirm" onClose={() => { if (!leaving) setConfirm(false); }}>
        <Text accessibilityRole="header" style={s.heading}>认输并离开房间？</Text>
        <Text style={s.body}>本局将记为失利，对手获胜。</Text>
        <Pressable accessibilityRole="button" disabled={leaving} testID="duel-quit" style={[s.button, s.danger]} onPress={leave}>
          <Text style={s.white}>{leaving ? '正在离开…' : '确认离开'}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={s.button} disabled={leaving} onPress={() => setConfirm(false)}>
          <Text style={s.body}>取消</Text>
        </Pressable>
      </AppModal>
      {game && finished && <GameResult visible result={game.winner === game.your_color ? '你赢了' : '对手获胜'}
        players={players} reason={reason} onBackToRoom={backToRoom}
        onViewHistory={() => { backToRoom(); requestAnimationFrame(() => nav.navigate('History')); }} />}
    </GameShell>
  </View>;
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.card },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  heading: { color: colors.text, fontSize: fontSize.lg, fontWeight: '700' },
  body: { color: colors.textSecondary, fontSize: fontSize.md },
  white: { color: colors.white, fontWeight: '700', fontSize: fontSize.md },
  button: { padding: 12, minHeight: 48, borderRadius: radius.md, backgroundColor: colors.surfaceMuted,
    alignItems: 'center', justifyContent: 'center' },
  danger: { backgroundColor: colors.danger },
});
