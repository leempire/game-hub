import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { GestureResponderEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getRoom, leaveRoom } from '../api';
import type { Room } from '../api';
import { useAuth } from '../auth';
import { hasOpenModal, onConfirmLeave, useWebHeldKeys } from '../backGuard';
import FruitBellBoard from '../FruitBellBoard';
import FruitBellStandings from '../FruitBellStandings';
import { useFruitBellAudio } from '../fruitBellAudio';
import { acceptsFruitBellView, fruitBellAction, fruitBellFinishReasons, fruitBellFruitLabels, fruitBellModeLabels,
  fruitBellPaceLabels, isFruitBellView, sameFruitBellAction } from '../fruitBell';
import type { FruitBellAction, FruitBellActionKind, FruitBellFruit, FruitBellView } from '../fruitBell';
import GameShell, { GameResult } from '../GameShell';
import { FRUIT_BELL_HELP } from '../help';
import type { RootStackParamList } from '../navigation';
import { RoomSocket } from '../socket';
import type { SocketMessage } from '../socket';
import { colors, fontSize, fruitBellColors as c, radius, spacing } from '../theme';
import { AppModal } from '../ui';
import { notify } from '../utils';

type ObservedTable = { game: FruitBellView; receivedAt: number };
type Actions = Record<FruitBellActionKind, FruitBellAction | null>;
type PressTicket = { action: FruitBellAction; revealId: number; connection: number };
type HeldKey = { key: string; ticket: PressTicket };
const noActions: Actions = { flip: null, ring: null };
const edge = { top: 0, left: 0, bottom: 0, right: 0 };

function fruitBellStatus(game: FruitBellView, name: (id: number) => string, pending: Actions, recorded: boolean): string {
  if (game.finished) return '对局结束';
  if (game.paused) return '对局已暂停';
  if (game.mode === 'simple') {
    if (game.phase === 'preview') return '果单预告';
    if (game.phase === 'open') {
      if (game.submitted || recorded) return '已提交抢铃';
      return pending.ring ? '正在提交…' : game.can_ring ? '可以抢铃' : '正在观看';
    }
    const result = game.last_result;
    return result?.kind === 'scored' ? `${fruitBellFruitLabels[game.order.fruit]}实际有 ${result.actual_count} 个` : '等待下一拍';
  }
  const result = game.last_result;
  if (game.phase === 'review' && result) {
    if (result.kind === 'correct') {
      const fruit = result.matching_fruits.map(value => fruitBellFruitLabels[value]).join('、');
      return `${fruit}恰好 5 个 · ${name(result.actor_id)}收 ${result.cards_won} 张`;
    }
    const penalty = result.penalized_to.length ? `向其余玩家各付 1 张${result.eliminated ? '后出局' : ''}` : '余牌进入奖池';
    return `${name(result.actor_id)}错铃 · ${penalty}`;
  }
  if (pending.ring) return '正在抢铃…';
  if (pending.flip) return '正在翻牌…';
  const mySeat = game.seats.find(seat => seat.id === game.your_uid);
  if (mySeat?.eliminated || mySeat?.forfeited) return `已${mySeat.forfeited ? '退赛' : '出局'} · 观看牌桌`;
  const turn = game.next_flipper == null ? '收尾抢铃'
    : game.next_flipper === game.your_uid ? game.can_flip ? '轮到你翻牌' : '观察结束后轮到你'
    : `轮到${name(game.next_flipper)}翻牌`;
  if (game.phase !== 'open' || !game.can_ring) return turn;
  if (mySeat?.dark_count === 0) return '可以抢铃 · 只可抢铃';
  return `可以抢铃 · ${turn}`;
}

function FruitBellDeadline({ table }: { table: ObservedTable }) {
  const { game, receivedAt } = table;
  const flipIn = game.mode === 'classic' && (game.flip_in_ms ?? 0) > 0 ? game.flip_in_ms : null;
  const milliseconds = flipIn ?? game.remaining_ms;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (milliseconds == null || game.paused || game.finished || game.phase === 'review') return;
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, [milliseconds, game.paused, game.finished, game.phase]);
  if (milliseconds == null || game.paused || game.finished || game.phase === 'review') return null;
  const remaining = Math.max(0, milliseconds - Math.max(0, now - receivedAt));
  const label = game.mode === 'simple' ? game.phase === 'preview' ? '亮牌' : '剩余'
    : flipIn != null ? '观察' : game.next_flipper == null ? '收尾' : '代翻';
  return <Text style={styles.deadline} testID="fruit-bell-deadline">{label} {Math.ceil(remaining / 100) / 10} 秒</Text>;
}

function ActionButton({ kind, available, label, held, begin, commit }: {
  kind: FruitBellActionKind;
  available: boolean;
  label: string;
  held?: boolean;
  begin: (kind: FruitBellActionKind) => PressTicket | null;
  commit: (kind: FruitBellActionKind, ticket: PressTicket | null) => void;
}) {
  const press = useRef<PressTicket | null>(null);
  const clear = () => { press.current = null; };
  const start = () => { press.current = begin(kind); };
  const release = (event: GestureResponderEvent) => {
    const ticket = press.current;
    clear();
    // Assistive technology can activate a button without sending pointer down.
    const native = event.nativeEvent ?? event;
    const direct = Platform.OS === 'web' ? 'detail' in native && native.detail === 0 : !native.changedTouches;
    commit(kind, ticket ?? (direct ? begin(kind) : null));
  };
  const ring = kind === 'ring';
  const pressStart = Platform.OS === 'web'
    ? { onPointerDown: start, onPointerCancel: clear }
    : { onTouchStart: start };
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !available }}
    testID={`fruit-bell-${kind}`} disabled={!available} onPress={release} pressRetentionOffset={edge}
    {...pressStart}
    onTouchCancel={clear} onBlur={clear} style={({ pressed }) => [styles.action, ring ? styles.ring : styles.flip,
      (pressed || held) && (ring ? styles.ringPressed : styles.flipPressed), !available && styles.actionDisabled]}>
    <Ionicons name={ring ? 'notifications-outline' : 'layers-outline'} size={ring ? 24 : 18}
      color={available ? c.ink : colors.textSecondary} />
    <Text style={[styles.actionLabel, ring && styles.ringLabel, !available && styles.actionLabelDisabled]}>{label}</Text>
    {ring && available && Platform.OS === 'web' && <Text style={styles.keyboardHint}>空格</Text>}
  </Pressable>;
}

export default function FruitBellScreen({ code }: { code: string }) {
  const { token, user } = useAuth();
  const playerId = user?.id;
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [table, setTable] = useState<ObservedTable | null>(null);
  const [connected, setConnected] = useState(false);
  const [pending, setPending] = useState<Actions>(noActions);
  const [recorded, setRecorded] = useState(false);
  const [notice, setNotice] = useState('');
  const [cue, setCue] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [heldAction, setHeldAction] = useState<FruitBellActionKind | null>(null);
  const socket = useRef<RoomSocket | null>(null);
  const current = useRef<FruitBellView | null>(null);
  const synced = useRef(false);
  const inLobby = useRef(false);
  const skipRemove = useRef(false);
  const leavingRef = useRef(false);
  const connection = useRef(0);
  const pendingRef = useRef<Actions>(noActions);
  const sent = useRef<Actions>(noActions);
  const heldKey = useRef<HeldKey | null>(null);
  const audio = useFruitBellAudio(cue, focused && connected);

  const changePending = useCallback((next: Actions) => {
    pendingRef.current = next;
    setPending(next);
    if (!next.ring) setRecorded(false);
  }, []);
  const closeSocket = useCallback(() => {
    skipRemove.current = true;
    socket.current?.close();
  }, []);
  const backToRoom = useCallback(() => {
    closeSocket();
    navigation.popTo('Room', { code });
  }, [closeSocket, navigation, code]);
  const exit = useCallback(() => {
    closeSocket();
    navigation.popTo('MainTabs');
  }, [closeSocket, navigation]);
  const requestBack = useCallback(() => {
    if (inLobby.current || current.current?.finished || !current.current) backToRoom();
    else setConfirm(true);
  }, [backToRoom]);

  useEffect(() => navigation.addListener('beforeRemove', event => {
    if (Platform.OS === 'web' || skipRemove.current) return;
    event.preventDefault();
    requestBack();
  }), [navigation, requestBack]);
  useEffect(() => focused ? onConfirmLeave(requestBack) : undefined, [focused, requestBack]);

  useEffect(() => {
    if (!token) return;
    const ws = new RoomSocket(code, token);
    socket.current = ws;
    const closedMatches = new Set<string>();
    const waitForSync = () => {
      connection.current++;
      synced.current = false;
      sent.current = noActions;
      heldKey.current = null;
      setHeldAction(null);
      setConnected(false);
      changePending(noActions);
    };
    const update = (msg: SocketMessage) => {
      if (skipRemove.current) return;
      const room = msg.room as Room | undefined;
      const sync = msg.type === 'sync';
      const live = msg.type === 'fruit_bell_state';
      const waiting = sync && room?.status === 'waiting';
      const value = waiting ? msg.fruit_bell_result : msg.game;
      if (!isFruitBellView(value)) {
        if (sync && room) backToRoom();
        return;
      }
      const old = current.current;
      if ((live && (!synced.current || inLobby.current)) || closedMatches.has(value.match_id)
        || !acceptsFruitBellView(old, value, msg.type)) return;
      if (old && old.match_id !== value.match_id) {
        closedMatches.add(old.match_id);
        sent.current = noActions;
        setNotice('');
      }
      const result = value.last_result;
      const correct = value.mode === 'classic' ? value.last_result?.kind === 'correct'
        : !!value.last_result?.winners.length;
      if (live && result && correct && old?.last_result?.reveal_id !== result.reveal_id) {
        setCue(`${value.match_id}:${result.reveal_id}`);
      }
      current.current = value;
      inLobby.current = waiting;
      synced.current = true;
      setConnected(true);
      setTable({ game: value, receivedAt: Date.now() });
      if (value.finished || old?.match_id !== value.match_id) setConfirm(false);
      const next = pendingRef.current;
      const flip = sameFruitBellAction(next.flip, fruitBellAction(value, 'flip')) ? next.flip : null;
      const ring = sameFruitBellAction(next.ring, fruitBellAction(value, 'ring')) ? next.ring : null;
      if (sync || flip !== next.flip || ring !== next.ring) changePending(sync ? noActions : { flip, ring });
    };
    ws.on('sync', update);
    ws.on('game_start', update);
    ws.on('fruit_bell_state', update);
    ws.on('lobby', msg => {
      if ((msg.room as Room | undefined)?.status !== 'waiting') return;
      inLobby.current = true;
      changePending(noActions);
      if (!current.current?.finished && !leavingRef.current) backToRoom();
    });
    ws.on('fruit_bell_ack', msg => {
      if (!synced.current || msg.match_id !== current.current?.match_id) return;
      const kind = typeof msg.turn_id === 'number' ? 'flip' : 'ring';
      const action = sent.current[kind];
      if (!action || action.match_id !== msg.match_id || (action.type === 'fruit_bell_flip'
        ? action.turn_id !== msg.turn_id : action.reveal_id !== msg.reveal_id)) return;
      if (msg.status === 'applied') return;
      if (msg.status === 'recorded') {
        if (sameFruitBellAction(action, pendingRef.current.ring)) setRecorded(true);
        return;
      }
      changePending({ ...pendingRef.current, [kind]: null });
      setNotice(typeof msg.message === 'string' ? msg.message : '牌面已更新');
    });
    ws.on('error', msg => { changePending(noActions); notify('提示', typeof msg.message === 'string' ? msg.message : '请稍后重试'); });
    ws.on('room_closed', () => { if (!leavingRef.current) { notify('房间已解散'); exit(); } });
    const onClose = (status: number) => {
      if (socket.current !== ws || skipRemove.current) return;
      waitForSync();
      if (leavingRef.current) return;
      if (status === 4003) backToRoom();
      else if (status === 4004) { notify('房间不存在'); exit(); }
      else if (status === 4001) { notify('登录已过期，请重新登录'); exit(); }
    };
    void getRoom(token, code).then(room => {
      if (socket.current !== ws || skipRemove.current) return;
      if (room.game !== 'fruit_bell' || !room.players.some(player => player.id === playerId)) {
        backToRoom();
        return;
      }
      ws.connect(waitForSync, onClose);
    }, () => {
      if (socket.current === ws && !skipRemove.current) backToRoom();
    });
    return () => { socket.current = null; synced.current = false; ws.close(); };
  }, [backToRoom, changePending, code, exit, playerId, token]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 1600);
    return () => clearTimeout(timer);
  }, [notice]);

  const begin = (kind: FruitBellActionKind): PressTicket | null => {
    const game = current.current;
    if (!focused || !synced.current || !socket.current?.isConnected || inLobby.current || skipRemove.current
      || confirm || leavingRef.current || hasOpenModal() || !game || pendingRef.current[kind]) return null;
    const action = fruitBellAction(game, kind);
    return action ? { action, revealId: game.reveal_id, connection: connection.current } : null;
  };
  const commit = (kind: FruitBellActionKind, ticket: PressTicket | null) => {
    if (!ticket || ticket.connection !== connection.current) return;
    const next = begin(kind);
    if (!next || next.revealId !== ticket.revealId || !sameFruitBellAction(next.action, ticket.action)) {
      if (current.current?.reveal_id !== ticket.revealId && synced.current) setNotice('牌面已更新');
      return;
    }
    changePending({ ...pendingRef.current, [kind]: ticket.action });
    sent.current = { ...sent.current, [kind]: ticket.action };
    socket.current?.send(ticket.action);
  };
  const cancelKey = () => { heldKey.current = null; setHeldAction(null); };
  useWebHeldKeys((key, repeated, event) => {
    if ((key !== ' ' && key !== 'enter') || confirm || hasOpenModal() || current.current?.finished) return false;
    const button = (event.target as HTMLElement | null)?.closest?.('[role="button"], button');
    const buttonId = button?.getAttribute('data-testid');
    if (button && buttonId !== 'fruit-bell-flip' && buttonId !== 'fruit-bell-ring') return false;
    if (key === 'enter' && !button) return false;
    if (!repeated) {
      const kind = buttonId === 'fruit-bell-flip' ? 'flip' : 'ring';
      const ticket = begin(kind);
      heldKey.current = ticket ? { key, ticket } : null;
      setHeldAction(ticket ? kind : null);
    }
    return true;
  }, key => {
    const held = heldKey.current;
    if (!held || held.key !== key) return;
    cancelKey();
    commit(held.ticket.action.type === 'fruit_bell_flip' ? 'flip' : 'ring', held.ticket);
  }, cancelKey, focused, true);

  const leave = async () => {
    if (!token || leavingRef.current) return;
    leavingRef.current = true;
    setLeaving(true);
    try {
      await leaveRoom(token, code);
      exit();
    } catch (error) {
      notify('退出失败', error instanceof Error ? error.message : '请稍后重试');
      leavingRef.current = false;
      setLeaving(false);
    }
  };

  const game = table?.game;
  const name = (uid: number) => game?.players.find(player => player.id === uid)?.nickname || `玩家 ${uid}`;
  const shortName = (uid: number) => uid === game?.your_uid ? '你' : name(uid);
  const status = connected && game ? fruitBellStatus(game, shortName, pending, recorded) : '正在同步牌桌…';
  const wide = width - insets.left - insets.right >= 640 || width > height * 1.25;
  const interactive = !!game && connected && focused && !game.finished && !confirm && !leaving;
  const displayName = game && <Text style={styles.mode}>
    {' · '}<Text testID="fruit-bell-mode">{fruitBellModeLabels[game.mode]}</Text>{' · '}
    <Text testID="fruit-bell-pace">{fruitBellPaceLabels[game.pace]}</Text>
  </Text>;
  const winners = game?.finished ? game.scores.filter(score => score.rank === 1) : [];
  const result = winners.length > 1 ? '并列第一' : winners.length === 1 ? `${shortName(winners[0].id)}获胜` : '本局结束';
  const ringLabel = game?.mode === 'simple' && (game.submitted || recorded) ? '已抢铃' : '抢铃';
  const classic = game?.mode === 'classic' ? game : null;
  const reviewedCounts = connected && classic?.phase !== 'open' ? classic?.last_result?.fruit_counts : null;
  const fruitReview = Object.entries(reviewedCounts ?? {}).map(([fruit, count]) =>
    `${fruitBellFruitLabels[fruit as FruitBellFruit]} ${count}`).join(' · ');
  const previousFlip = classic?.last_flip_reason === 'offline' ? '上一张由系统代翻（离线）'
    : classic?.last_flip_reason === 'timeout' ? '上一张由系统代翻（超时）' : '';

  return <View style={[styles.page, { paddingTop: insets.top, paddingBottom: insets.bottom,
    paddingLeft: insets.left, paddingRight: insets.right }]}>
    <GameShell game="fruit_bell" code={code} connected={connected} titleDetail={displayName}
      helpEntry={game && FRUIT_BELL_HELP[game.mode]}>
      <View style={styles.layout}>
        <View style={styles.tools}>
          {classic ? <Text style={styles.utility} numberOfLines={2} testID="fruit-bell-pot">
            奖池 {classic.pot_count} 张{classic.pot_count > 0 && ' · 下次抢中者收取'}
          </Text> : <View style={styles.utility} />}
          <Pressable accessibilityRole="button" accessibilityLabel={audio.muted ? '开启铃声' : '关闭铃声'}
            accessibilityState={{ selected: audio.muted }} testID="fruit-bell-mute" onPress={audio.toggle} style={styles.iconButton}>
            <Ionicons name={audio.muted ? 'volume-mute-outline' : 'volume-high-outline'} size={21} color={c.ink} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={game ? '离开房间' : '返回房间'}
            testID="fruit-bell-leave" onPress={requestBack} style={styles.iconButton}>
            <Ionicons name="exit-outline" size={21} color={c.ink} />
          </Pressable>
        </View>

        {game ? <FruitBellBoard key={game.match_id} game={game} wide={wide} /> : <View style={styles.loading} />}

        <View style={styles.controls}>
          <View style={styles.statusRow}>
            <Text accessibilityLiveRegion="polite" testID="fruit-bell-status" numberOfLines={2} style={styles.status}>{status}</Text>
            {table && connected && <FruitBellDeadline table={table} />}
          </View>
          {!!(classic || notice) && <View style={styles.statusRow}>
            {fruitReview && !notice ? (
              <Text accessibilityLiveRegion="polite" style={[styles.note, styles.review]} numberOfLines={2}
                testID="fruit-bell-review-count">{fruitReview}</Text>
            ) : <Text accessibilityLiveRegion="polite" style={styles.note} numberOfLines={1}
              testID="fruit-bell-notice">{notice || previousFlip || '\u00a0'}</Text>}
            {classic?.finale_rings_left != null && <Text style={styles.note}>还剩 {classic.finale_rings_left} 次响铃</Text>}
          </View>}
          <View style={styles.buttons}>
            {classic && <ActionButton kind="flip" label="翻一张" available={interactive && classic.can_flip && !pending.flip}
              held={heldAction === 'flip'} begin={begin} commit={commit} />}
            <ActionButton kind="ring" label={ringLabel} available={interactive && !!fruitBellAction(game ?? null, 'ring') && !pending.ring}
              held={heldAction === 'ring'} begin={begin} commit={commit} />
          </View>
        </View>
      </View>
      <AppModal visible={confirm && !game?.finished} onClose={() => { if (!leaving) setConfirm(false); }} testID="fruit-bell-confirm">
        <Text accessibilityRole="header" style={styles.dialogTitle}>确认离开房间？</Text>
        <Text style={styles.dialogNote}>{classic?.seats.find(seat => seat.id === game?.your_uid)?.eliminated
          ? '离开后将结束观看。' : '离开将记为本局退赛。'}</Text>
        <Pressable accessibilityRole="button" testID="fruit-bell-confirm-leave" disabled={leaving}
          onPress={() => void leave()} style={[styles.dialogButton, styles.danger]}>
          <Text style={styles.dangerLabel}>{leaving ? '正在离开…' : '确认离开'}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" testID="fruit-bell-cancel-leave" disabled={leaving}
          onPress={() => setConfirm(false)} style={styles.dialogButton}><Text style={styles.dialogNote}>取消</Text></Pressable>
      </AppModal>
      {game?.finished && <GameResult visible result={result} reason={game.reason ? fruitBellFinishReasons[game.reason] : undefined}
        roomButtonTestID="fruit-bell-result-room" onBackToRoom={backToRoom}
        onViewHistory={() => {
          backToRoom();
          // Commit Room before History so Web linking retains the room entry.
          requestAnimationFrame(() => navigation.navigate('History'));
        }}>
        {!!fruitReview && <Text style={styles.note}>最后一次抢铃 · {fruitReview}</Text>}
        <FruitBellStandings snapshot={game} viewerId={game.your_uid} name={name} />
      </GameResult>}
    </GameShell>
  </View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.card },
  mode: { color: colors.textSecondary, fontSize: fontSize.xs, fontWeight: '600' },
  layout: { flex: 1, minHeight: 0, width: '100%', maxWidth: 900, alignSelf: 'center', gap: spacing.xs,
    paddingHorizontal: spacing.sm + spacing.xs, paddingBottom: spacing.sm },
  tools: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  utility: { flex: 1, minWidth: 0, color: c.ink, fontSize: fontSize.sm, fontWeight: '600' },
  iconButton: { width: 44, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  loading: { flex: 1 },
  controls: { gap: spacing.xs },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.xs },
  status: { flex: 1, minWidth: 0, color: colors.text, fontSize: fontSize.sm, fontWeight: '800' },
  deadline: { color: c.ink, fontVariant: ['tabular-nums'], fontSize: fontSize.xs },
  note: { color: colors.textSecondary, fontSize: fontSize.xs },
  review: { flex: 1, fontVariant: ['tabular-nums'] },
  buttons: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  action: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs,
    borderRadius: radius.md, borderWidth: 1, borderColor: c.feltEdge },
  ring: { minHeight: 64, flex: 2, backgroundColor: c.gold, borderColor: c.selected },
  ringPressed: { backgroundColor: c.goldPressed },
  flip: { flex: 1, backgroundColor: c.empty },
  flipPressed: { backgroundColor: c.paperEdge },
  actionDisabled: { backgroundColor: colors.disabled, borderColor: colors.border },
  actionLabel: { color: c.ink, fontSize: fontSize.sm, fontWeight: '700' },
  ringLabel: { fontSize: fontSize.lg, fontWeight: '800' },
  actionLabelDisabled: { color: colors.textSecondary },
  keyboardHint: { color: c.ink, borderColor: c.selected, borderWidth: 1, borderRadius: radius.sm,
    fontSize: fontSize.xs, paddingHorizontal: spacing.xs },
  dialogTitle: { color: colors.text, fontSize: fontSize.lg, fontWeight: '800' },
  dialogNote: { color: colors.textSecondary, fontSize: fontSize.sm },
  dialogButton: { minHeight: 48, borderRadius: radius.md, backgroundColor: colors.surfaceMuted,
    alignItems: 'center', justifyContent: 'center' },
  danger: { backgroundColor: colors.danger },
  dangerLabel: { color: colors.white, fontWeight: '700', fontSize: fontSize.sm },
});
