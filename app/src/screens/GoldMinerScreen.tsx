import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getRoom, leaveRoom, type Room } from '../api';
import { useAuth } from '../auth';
import { hasOpenModal, onConfirmLeave, useWebKeys } from '../backGuard';
import GameShell, { GameResult } from '../GameShell';
import GoldMinerBoard from '../GoldMinerBoard';
import GoldMinerStandings from '../GoldMinerStandings';
import {
  acceptsGoldMinerView, GoldMinerClock, goldMinerAction, goldMinerFinishLabel, goldMinerHookPose,
  goldMinerKindLabels, goldMinerPendingAfterView, goldMinerReasonLabels, isGoldMinerView,
} from '../goldMiner';
import type { GoldMinerActionKind, GoldMinerPending, GoldMinerView } from '../goldMiner';
import type { RootStackParamList } from '../navigation';
import { RoomSocket, type SocketMessage } from '../socket';
import { colors, goldMinerColors as c, radius, spacing } from '../theme';
import { AppModal } from '../ui';
import { notify } from '../utils';

function Countdown({ game, clock, active }: { game: GoldMinerView; clock: GoldMinerClock; active: boolean }) {
  const [elapsed, setElapsed] = useState(game.elapsed_ms);
  useEffect(() => {
    const read = () => setElapsed(clock.read(performance.now()));
    read();
    if (!active || game.finished) return;
    const interval = setInterval(read, 100);
    return () => clearInterval(interval);
  }, [active, clock, game]);
  const seconds = Math.max(0, Math.ceil(((game.phase_end_ms ?? elapsed) - elapsed) / 1000));
  const value = String(seconds).padStart(2, '0');
  return <Text testID="gold-miner-countdown" accessibilityLabel={`剩余 ${seconds} 秒`}
    style={[styles.timer, seconds <= 5 && styles.urgent]}>00:{value}</Text>;
}

function statusText(game: GoldMinerView | null, connected: boolean, pending: GoldMinerPending | null): string {
  if (!connected || !game) return '等待对局同步…';
  if (game.paused) return '计时已暂停';
  if (game.phase === 'countdown') return '采矿即将开始';
  if (game.phase === 'intermission') return `本层获得 ${game.stage_score} 分，准备下井`;
  if (pending) return pending.action.type === 'gold_miner_release' ? '正在弃矿…' : '出钩中…';
  if (game.hook.phase === 'extend') return '钩爪伸出中';
  if (game.hook.phase === 'empty') return game.last_blast?.at_ms === game.hook.started_ms
    && (game.last_blast.seat == null || game.last_blast.seat === game.your_seat)
    ? '炸药桶爆开 · 空钩回收' : '空钩回收';
  const cargo = game.hook.cargo;
  if (cargo) return `收绳中 · ${goldMinerKindLabels[cargo.kind]} · 价值 ${cargo.value} 分`;
  return game.objects.length ? '看准角度，出钩' : '本层已挖完';
}

export default function GoldMinerScreen({ code }: { code: string }) {
  const { token, user } = useAuth();
  const playerId = user?.id;
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const focused = useIsFocused();
  const wide = useWindowDimensions().width >= 840;
  const insets = useSafeAreaInsets();
  const [clock] = useState(() => new GoldMinerClock());
  const [game, setGame] = useState<GoldMinerView | null>(null);
  const [connected, setConnected] = useState(false);
  const [pending, setPending] = useState<GoldMinerPending | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [ranks, setRanks] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [gain, setGain] = useState<number | null>(null);
  const socket = useRef<RoomSocket | null>(null);
  const current = useRef<GoldMinerView | null>(null);
  const pendingRef = useRef<GoldMinerPending | null>(null);
  const canSend = useRef(false);
  const departing = useRef(false);
  const allowRemove = useRef(false);
  const sequence = useRef(0);
  const gainTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const changePending = useCallback((next: GoldMinerPending | null) => {
    if (pendingTimer.current) clearTimeout(pendingTimer.current);
    pendingRef.current = next;
    setPending(next);
  }, []);
  const exitTo = useCallback((destination: 'room' | 'history' | 'lobby') => {
    allowRemove.current = true;
    socket.current?.close();
    if (destination === 'lobby') navigation.popTo('MainTabs');
    else {
      navigation.popTo('Room', { code });
      // Commit Room before History so Web linking retains the room entry.
      if (destination === 'history') requestAnimationFrame(() => navigation.navigate('History'));
    }
  }, [code, navigation]);
  const requestBack = useCallback(() => {
    const view = current.current;
    if (!view || view.finished || view.standings.find(row => row.seat === view.your_seat)?.finish_reason) {
      exitTo('room');
    } else {
      setConfirm(true);
    }
  }, [exitTo]);
  useEffect(() => navigation.addListener('beforeRemove', event => {
    if (Platform.OS === 'web' || allowRemove.current) return;
    event.preventDefault();
    requestBack();
  }), [navigation, requestBack]);
  useEffect(() => focused ? onConfirmLeave(requestBack) : undefined, [focused, requestBack]);

  useEffect(() => {
    if (!token) return;
    const ws = new RoomSocket(code, token);
    socket.current = ws;
    const probe = () => ws.send({ type: 'ping', gold_miner_probe: performance.now() });
    const update = (msg: SocketMessage) => {
      if (allowRemove.current || departing.current) return;
      const waiting = msg.type === 'sync' && (msg.room as Room | undefined)?.status === 'waiting';
      const value = waiting ? msg.gold_miner_result : msg.game;
      if (!isGoldMinerView(value)) {
        if (msg.type === 'sync') exitTo('room');
        return;
      }
      const old = current.current;
      if (!acceptsGoldMinerView(old, value, msg.type)) return;
      if (old?.match_id !== value.match_id || msg.type === 'sync') clock.reset();
      clock.observe(value.elapsed_ms, value.paused || value.finished, performance.now());
      const nextPending = goldMinerPendingAfterView(pendingRef.current, value, msg.type, msg.action_id);
      if (nextPending !== pendingRef.current) changePending(nextPending);
      if (value.last_gain && msg.type === 'gold_miner_state'
          && value.last_gain.revision !== old?.last_gain?.revision) {
        if (gainTimer.current) clearTimeout(gainTimer.current);
        setGain(value.last_gain.value);
        gainTimer.current = setTimeout(() => setGain(null), 420);
      }
      current.current = value;
      canSend.current = true;
      setConnected(true);
      setGame(value);
      if (value.finished || msg.type === 'game_over') setConfirm(false);
      if (msg.type === 'sync' || msg.type === 'game_start') probe();
    };
    for (const kind of ['sync', 'game_start', 'gold_miner_state', 'game_over']) ws.on(kind, update);
    ws.on('pong', message => {
      if (message.match_id === current.current?.match_id && typeof message.gold_miner_probe === 'number'
          && typeof message.elapsed_ms === 'number') {
        clock.sample(message.elapsed_ms, Boolean(message.paused), message.gold_miner_probe, performance.now());
      }
    });
    ws.on('error', message => {
      if (message.action_id === pendingRef.current?.action.action_id) changePending(null);
      notify('提示', typeof message.message === 'string' ? message.message : '请稍后再试');
    });
    ws.on('room_closed', () => { if (!departing.current) exitTo('lobby'); });
    const onClose = (status: number) => {
      if (socket.current !== ws || allowRemove.current) return;
      canSend.current = false;
      clock.reset();
      changePending(null);
      setConnected(false);
      if (departing.current || allowRemove.current) return;
      if (status === 4003) exitTo('room');
      else if (status === 4001 || status === 4004) exitTo('lobby');
    };
    void getRoom(token, code).then(room => {
      if (socket.current !== ws || allowRemove.current) return;
      if (room.game !== 'gold_miner' || !room.players.some(player => player.id === playerId)) {
        exitTo('room');
        return;
      }
      ws.connect(undefined, onClose);
    }, () => {
      if (socket.current === ws && !allowRemove.current) exitTo('room');
    });
    const interval = setInterval(() => { if (canSend.current) probe(); }, 4000);
    return () => {
      clearInterval(interval);
      if (gainTimer.current) clearTimeout(gainTimer.current);
      if (pendingTimer.current) clearTimeout(pendingTimer.current);
      socket.current = null;
      canSend.current = false;
      ws.close();
    };
  }, [token, code, clock, changePending, exitTo, playerId]);

  const send = (kind: GoldMinerActionKind) => {
    const view = current.current;
    if (!view || !focused || !canSend.current || pendingRef.current || leaving || hasOpenModal()) return;
    const now = performance.now();
    const elapsed = clock.read(now);
    const action = goldMinerAction(view, kind, `ore-${Date.now()}-${++sequence.current}`, elapsed);
    if (!action) return;
    const preview = kind === 'cast' ? { startedAt: now,
      angle: goldMinerHookPose(view, elapsed + clock.castLead(now)).angle } : null;
    changePending({ action, preview });
    pendingTimer.current = setTimeout(() => changePending(null), 4000);
    socket.current?.send(action);
  };
  useWebKeys((key, event) => {
    if (hasOpenModal() || (key !== ' ' && key !== 'x')) return false;
    if (key === ' ' && (event.target as Element | null)?.closest('button,[role="button"]')) return false;
    if (!event.repeat) send(key === ' ' ? 'cast' : 'release');
    return true;
  }, focused && connected);

  const leave = async () => {
    if (!token || departing.current) return;
    departing.current = true;
    setLeaving(true);
    try {
      await leaveRoom(token, code);
      exitTo('lobby');
    } catch (error) {
      departing.current = false;
      setLeaving(false);
      notify('离开失败', (error as Error).message);
    }
  };

  const me = game?.standings.find(row => row.seat === game.your_seat);
  const rank = me?.rank == null ? '排名' : `第 ${me.rank} 名`;
  const active = connected && focused && !game?.finished && !me?.finish_reason;
  const busy = statusText(game, connected, pending);
  const castReady = Boolean(active && !pending && game?.can_cast);
  const releaseReady = Boolean(active && !pending && game?.can_release);
  const target = game?.solo ? game.target : null;
  const goalRemaining = game && target != null ? Math.max(0, target - game.stage_score) : null;
  const result = me?.finish_reason ? goldMinerFinishLabel(me.finish_reason)
    : game?.solo || game?.reason === 'aborted' ? goldMinerReasonLabels[game.reason ?? 'aborted']
    : game && game.standings.filter(row => row.rank === me?.rank).length > 1 ? `并列${rank}` : rank;

  return <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
    <GameShell game="gold_miner" code={code} connected={connected} compact
      actions={<View style={styles.controls}><View style={[styles.controlContent, wide && styles.wideContent]}>
        <View style={styles.statusRow}>
          <Text testID="gold-miner-status" accessibilityLiveRegion="polite" style={styles.status}>{busy}</Text>
          <Pressable accessibilityRole="button" onPress={requestBack} testID="gold-miner-leave" style={styles.quit}>
            <Text style={styles.secondaryText}>离开</Text>
          </Pressable>
        </View>
        <View style={styles.buttons}>
          <Pressable testID="gold-miner-cast" accessibilityRole="button" accessibilityLabel="出钩"
            accessibilityState={{ disabled: !castReady }} onPress={() => send('cast')}
            style={({ pressed }) => [styles.cast, castReady ? styles.castReady : styles.castBusy,
              pressed && castReady && styles.castPressed]}>
            <Text style={[styles.castLabel, !castReady && styles.castBusyLabel]}>出钩{wide ? '  空格' : ''}</Text>
          </Pressable>
          <Pressable testID="gold-miner-release" accessibilityRole="button" accessibilityLabel={`弃矿，剩余 ${game?.releases_left ?? 0} 次`}
            accessibilityState={{ disabled: !releaseReady }} onPress={() => send('release')}
            style={({ pressed }) => [styles.release, releaseReady && styles.releaseReady, pressed && releaseReady && styles.releasePressed]}>
            <Text style={styles.secondaryText}>弃矿 {game?.releases_left ?? 0}{wide ? '  X' : ''}</Text>
          </Pressable>
        </View>
      </View></View>}>
      {game ? <View style={styles.play}><View style={[styles.playInner, wide && styles.wideContent]}>
        <View style={styles.hud}>
          <Text testID="gold-miner-stage" style={styles.hudLabel}>第 {game.stage}/{game.stage_count} 层</Text>
          <Countdown game={game} clock={clock} active={Boolean(active)} />
          <Text testID="gold-miner-stage-score" style={styles.hudLabel}>本层 {game.stage_score}{target != null ? `/${target}` : ''}</Text>
          <Text testID="gold-miner-score" style={styles.hudScore}>总分 {game.score}</Text>
          {goalRemaining != null ? (
            <Text testID="gold-miner-goal" accessibilityLiveRegion="polite"
              style={[styles.hudLabel, goalRemaining === 0 && styles.goalReached]}>
              {goalRemaining === 0 ? '已达标' : `还差 ${goalRemaining} 分`}
            </Text>
          ) : !game.solo && !wide &&
            <Pressable accessibilityRole="button" onPress={() => setRanks(true)} testID="gold-miner-rankings" style={styles.ranks}>
              <Text style={styles.hudLabel}>{rank} ›</Text>
            </Pressable>}
        </View>
        <View style={[styles.playSurface, wide && styles.wide]}>
          <GoldMinerBoard game={game} clock={clock} pending={pending} active={Boolean(active)}>
            {gain != null && <View style={styles.gain} pointerEvents="none"><Text style={styles.gainText}>+{gain}</Text></View>}
          </GoldMinerBoard>
          {wide && !game.solo && <View style={styles.sidebar}>
            <Text accessibilityRole="header" style={styles.sidebarTitle}>实时排名</Text>
            <GoldMinerStandings data={game} viewerId={user?.id} />
          </View>}
        </View>
      </View></View> : <View style={styles.loader}><ActivityIndicator color={colors.primary} /></View>}
      {game && <AppModal visible={ranks && !game.finished} onClose={() => setRanks(false)}>
        <Text accessibilityRole="header" style={styles.modalTitle}>实时排名</Text>
        <GoldMinerStandings data={game} viewerId={user?.id} />
        <Pressable accessibilityRole="button" onPress={() => setRanks(false)} style={styles.modalButton}>
          <Text style={styles.modalLabel}>收起排名</Text>
        </Pressable>
      </AppModal>}
      <AppModal visible={confirm} onClose={() => setConfirm(false)}>
        <Text accessibilityRole="header" style={styles.modalTitle}>离开这局采矿？</Text>
        <Text style={styles.modalLabel}>离开后退出本局排名。同房玩家可以继续采矿。</Text>
        <Pressable accessibilityRole="button" onPress={leave} testID="gold-miner-leave-confirm" style={styles.modalButton}>
          <Text style={styles.modalLabel}>{leaving ? '正在离开…' : '确认离开'}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => setConfirm(false)} style={styles.modalButton}>
          <Text style={styles.modalLabel}>继续采矿</Text>
        </Pressable>
      </AppModal>
      {game && <GameResult visible={game.finished || Boolean(me?.finish_reason)} result={result}
        onBackToRoom={() => exitTo('room')} onViewHistory={() => exitTo('history')}>
        <GoldMinerStandings data={game} viewerId={user?.id} detailed />
      </GameResult>}
    </GameShell>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.deep },
  play: { flex: 1, minHeight: 0, backgroundColor: c.deep, paddingHorizontal: spacing.sm, paddingBottom: spacing.xs },
  playInner: { flex: 1, minHeight: 0 },
  wideContent: { width: '100%', maxWidth: 940, alignSelf: 'center' },
  loader: { flex: 1, justifyContent: 'center' },
  hud: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center',
    minHeight: 42, gap: spacing.xs, paddingVertical: spacing.xs },
  hudLabel: { color: c.muted, fontSize: 12, fontWeight: '700' },
  hudScore: { color: c.gold, fontSize: 13, fontWeight: '800' },
  goalReached: { color: c.crystal },
  timer: { color: c.text, fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] },
  urgent: { color: c.warning },
  ranks: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.xs },
  playSurface: { flex: 1, minHeight: 0 },
  wide: { flexDirection: 'row', gap: spacing.lg },
  sidebar: { width: 248, padding: spacing.md, gap: spacing.md, alignSelf: 'center', backgroundColor: c.face, borderRadius: radius.lg },
  sidebarTitle: { color: c.text, fontSize: 15, fontWeight: '700' },
  gain: { position: 'absolute', top: '12%', alignSelf: 'center', paddingHorizontal: spacing.sm,
    borderRadius: radius.md, backgroundColor: c.deep },
  gainText: { color: c.gold, fontSize: 21, fontWeight: '800' },
  controls: { backgroundColor: c.face, paddingHorizontal: spacing.sm, paddingBottom: spacing.sm },
  controlContent: { alignSelf: 'stretch' },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  status: { flex: 1, color: c.text, fontSize: 13, fontWeight: '600' },
  quit: { minHeight: 44, minWidth: 48, alignItems: 'center', justifyContent: 'center' },
  buttons: { flexDirection: 'row', gap: spacing.sm },
  cast: { minHeight: 52, flex: 1, justifyContent: 'center', alignItems: 'center', borderRadius: radius.md },
  castReady: { backgroundColor: c.gold },
  castPressed: { backgroundColor: c.goldPressed },
  castBusy: { backgroundColor: c.seam },
  castLabel: { color: c.ink, fontSize: 17, fontWeight: '800' },
  castBusyLabel: { color: c.text },
  release: { minHeight: 52, minWidth: 84, justifyContent: 'center', alignItems: 'center',
    borderWidth: 1, borderColor: c.steel, borderRadius: radius.md, paddingHorizontal: spacing.sm },
  releaseReady: { borderColor: c.gold },
  releasePressed: { backgroundColor: c.seam },
  secondaryText: { color: c.text, fontWeight: '700', fontSize: 13 },
  modalTitle: { color: colors.text, fontWeight: '800', fontSize: 19 },
  modalLabel: { color: colors.text, fontWeight: '600', fontSize: 15 },
  modalButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceMuted,
    borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md },
});
