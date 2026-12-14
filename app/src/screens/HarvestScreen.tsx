import { harvestFlow, harvestWatchdog } from '../harvest/flow';
import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Platform, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiFetch, leaveRoom, type Room } from '../api';
import { useAuth } from '../auth';
import { onConfirmLeave, useModalBackGuard } from '../backGuard';
import { GameResult } from '../GameShell';
import type { RootStackParamList } from '../navigation';
import { RoomSocket } from '../socket';
import { colors, harvestColors as c, spacing } from '../theme';
import { pushToast } from '../toast';
import { WorldView } from '../WorldSession';
import { landscape } from '../harvest/art';
import { Drive } from '../harvest/drive';
import { Farmland, amount, clock } from '../harvest/farm';
import { barnSounds } from '../harvest/sound';
import { Controls } from '../harvest/Controls';
import { Panels } from '../harvest/Panels';
import { Key, Loading, Message } from '../harvest/ui';
import type { Action, Farm, Match, Options } from '../harvest/types';

const prefs = 'harvest.options.v1';
function settings(raw: string | null): Options {
  const start: Options = {
    adaptive: true,
    quality: Platform.OS === 'web' ? 'high' : 'low',
    sound: true,
    counter: false,
  };
  try {
    const p = JSON.parse(raw ?? '{}');
    return {
      quality: ['high', 'low'].includes(p.quality) ? p.quality : start.quality,
      adaptive: p.adaptive !== false,
      sound: p.sound !== false,
      counter: p.counter === true,
    };
  } catch {
    return start;
  }
}
type PlayProps = {
  game: Drive;
  exit: () => void;
  busy: boolean;
  back: (history?: boolean) => void;
  request: () => void;
};
function Play({ game, exit, busy, back, request }: PlayProps) {
  const state = useSyncExternalStore(game.subscribe, game.get);
  const { match: m } = state;
  const won = m.reason === 'restored';
  return (
    <>
      <WorldView
        game={game}
        prefix="harvest"
        quality={state.options.quality}
        background={c.ink}
        failed={(error, retry) => (
          <Message title="无法绘制原野" note={error}>
            <Key
              press={() => {
                game.option('quality', 'low');
                retry();
              }}
              main
              label="尝试流畅画质"
            />
            <Key press={request} label="离开农场" />
          </Message>
        )}
      >
        {(layout) => (
          <>
            {!state.ready ? (
              <Loading percent={state.percent} back={request} />
            ) : (
              !state.panel && !m.finished && <Controls game={game} state={state} {...layout} />
            )}
            {state.ready && <Panels {...layout} game={game} state={state} exit={exit} busy={busy} />}
          </>
        )}
      </WorldView>
      <GameResult
        visible={m.finished}
        title="收获季结束"
        result={
          m.rush
            ? '丰收冲刺 · ' + m.rush.name
            : won
              ? m.years
                ? '三年丰收 · 全部联营'
                : '五座磨坊全部复工'
              : '农场停工'
        }
        reason={'合计 ' + amount(m.stock) + ' 份 · 用时 ' + clock(m.frame / game.v.rules.rate)}
        onBackToRoom={() => back()}
        onViewHistory={() => back(true)}
      >
        {m.train && (
          <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: c.mint }}>
            赤岩高原 · 发运 {m.train.trips} 班 {m.train.wagons} 节 · 全满 {m.train.full} 班
          </Text>
        )}
        {m.flow && (
          <Text numberOfLines={1} style={{ color: colors.textSecondary }}>
            云溪梯田 · 水车 {m.flow.opened}/{m.flow.progress.length} · 收割 +{m.flow.bonus}%
          </Text>
        )}
        {m.millhouse && (
          <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: colors.textSecondary }}>
            工坊磨粉 {m.millhouse.bags.reduce((a, b) => a + b, 0)} 袋 · 我制作了{' '}
            {state.me.kitchen?.made.reduce((a, b) => a + b, 0) ?? 0} 批
          </Text>
        )}
        {m.relics && (
          <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: colors.textSecondary }}>
            风仪零件 {m.relics.count}/{m.relics.pieces.length} · 全队收割 +{m.relics.bonus}%
          </Text>
        )}
        {m.players.map((p) => (
          <View key={p.id} style={{ marginVertical: spacing.xs }}>
            <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700' }}>
              {p.id === state.me.id ? '我 · ' : ''}
              {p.name}
              {p.departed ? '（离开）' : ''}
            </Text>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{ color: colors.textSecondary, fontVariant: ['tabular-nums'] }}
            >
              收获 {amount(p.stock)} 份 · {amount(p.area)} 格 · 珍稀 {amount(p.rare)} 格
            </Text>
            {p.draft && (
              <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: colors.textSecondary }}>
                改装　田间 {p.draft.branches[0]}　调度 {p.draft.branches[1]}　机械 {p.draft.branches[2]}
              </Text>
            )}
            {p.career && game.v.data.career && (
              <Text
                testID={'harvest-earned-' + p.seat}
                numberOfLines={1}
                adjustsFontSizeToFit
                style={{ color: colors.textSecondary, fontVariant: ['tabular-nums'] }}
              >
                {game.v.data.career.jobs[p.career.job]?.name ?? '未选岗'} · 穗星 +{p.career.gain}　
                {game.v.data.career.ranks[p.career.rank].title}
                {p.career.after > p.career.rank ? ' → ' + game.v.data.career.ranks[p.career.after].title : ''}
              </Text>
            )}
            {!!p.seals && (
              <Text numberOfLines={1} style={{ color: colors.textSecondary }}>
                田野 {p.seals[0]}　加工 {p.seals[1]}　集市 {p.seals[2]}
              </Text>
            )}
            {!!p.guided && (
              <Text numberOfLines={1} style={{ color: colors.textSecondary }}>
                其中自动收割 {amount(p.guided)} 格
              </Text>
            )}
          </View>
        ))}
      </GameResult>
    </>
  );
}
export default function HarvestScreen({ code }: { code: string }) {
  const { token, user } = useAuth();
  const uid = user?.id;
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const socket = useRef<RoomSocket | null>(null);
  const leaving = useRef(false);
  const [game, setGame] = useState<Drive>();
  const [error, setError] = useState('');
  const [closed, setClosed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, refresh] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const back = useCallback(
    (history = false) => {
      leaving.current = true;
      socket.current?.close();
      nav.popTo('Room', { code });
      if (history) requestAnimationFrame(() => nav.navigate('History'));
    },
    [nav, code],
  );
  const exit = useCallback(async () => {
    if (busy || !token || leaving.current) return;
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
  }, [token, code, busy, closed, nav]);
  const request = useCallback(() => {
    if (leaving.current) return;
    const state = game?.get();
    if (state?.match.finished) {
      back();
      return;
    }
    if (closed) {
      void exit();
      return;
    }
    if (state?.panel) {
      game?.close();
      return;
    }
    if (game && state?.ready) {
      game.open('exit');
      return;
    }
    setConfirm(true);
  }, [back, closed, exit, game]);
  useModalBackGuard(confirm, () => setConfirm(false));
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
    let stopped = false,
      done = false,
      active: Drive | undefined,
      link: RoomSocket | undefined;
    const scope = new AbortController();
    const flow = harvestFlow(
      (seed, frame) => !!link && !stopped && !done && link.send({ type: 'harvest_ack', seed, frame }),
    );
    let last = Date.now();
    const timedOut = harvestWatchdog(last);
    const timer = setInterval(() => {
      if (done || stopped || leaving.current) return;
      if (!link && Date.now() - last > 20000) scope.abort();
      else if (link && AppState.currentState === 'active' && timedOut(Date.now(), last)) {
        last = Date.now();
        active?.offline();
        link.reconnect();
      }
    }, 1500);
    Promise.all([
      AsyncStorage.getItem(prefs).catch(() => null),
      apiFetch<Room>(`/api/rooms/${code}`, { signal: scope.signal }, token),
    ])
      .then(async ([raw, room]) => {
        if (stopped) return;
        // 分享的等待房链接交回房间页，统一处理加入、口令、容量和游戏类型。
        if (room.game !== 'harvest' || !room.players.some((p) => p.id === uid)) {
          back();
          return;
        }
        const region = room.settings?.find((s) => s.key === 'region')?.value;
        const path =
          region === 'terrace' || region === 'rail' ? '/api/harvest?region=' + region : '/api/harvest';
        const source = await apiFetch<Farm>(path, { signal: scope.signal }, token);
        if (stopped || leaving.current) return;
        const land = new Farmland(source);
        const ws = new RoomSocket(code, token);
        socket.current = ws;
        link = ws;
        last = Date.now();
        function close() {
          done = true;
          setClosed(true);
          active?.offline();
          ws.close();
        }
        ws.onAny((msg) => {
          if (stopped || done || leaving.current) return;
          if (msg.type === 'error') {
            if (active) active.error(String(msg.message));
            else setError(String(msg.message));
            return;
          }
          if (msg.type === 'room_closed') {
            close();
            return;
          }
          if (!['sync', 'game_start', 'harvest_state', 'game_over'].includes(msg.type)) return;
          const view = (msg.game ?? msg.harvest_result) as Match | undefined;
          if (
            !view ||
            !Array.isArray(view.targets) ||
            !view.players?.some((p) => p.id === uid && !p.departed)
          ) {
            if (msg.type === 'sync') {
              if ((msg.room as Room | undefined)?.status === 'waiting') back();
              else close();
            }
            return;
          }
          if ((view.region ?? 'prairie') !== (source.region ?? 'prairie')) {
            // 读取地形的同时房间已经开了下一局。重新取当前地图，绝不套用旧地块序号。
            done = true;
            ws.close();
            active?.dispose();
            active = undefined;
            setGame(undefined);
            refresh((n) => n + 1);
            return;
          }
          last = Date.now();
          done = view.finished;
          if (!active || active.get().match.seed !== view.seed) {
            if (!view.full) {
              ws.reconnect();
              return;
            }
            active?.dispose();
            active = new Drive(
              land,
              view,
              uid,
              settings(raw),
              (cmd) => ws.send(cmd),
              barnSounds(),
              (o) => void AsyncStorage.setItem(prefs, JSON.stringify(o)).catch(() => {}),
              landscape(land),
            );
            setError('');
            setGame(active);
          } else active.sync(view, msg.action as Action | undefined);
          if (!done) flow.accept(view.seed, view.frame);
        });
        ws.connect(undefined, (reason) => {
          flow.reset();
          if (done || stopped || leaving.current) return;
          if ([4001, 4003, 4004].includes(reason)) close();
          else active?.offline();
        });
      })
      .catch((e) => {
        if (!stopped) setError(scope.signal.aborted ? '读取农场超时' : String(e?.message || '读取失败'));
      });
    return () => {
      stopped = true;
      scope.abort();
      flow.reset();
      clearInterval(timer);
      socket.current = null;
      active?.dispose();
      link?.close();
    };
  }, [token, code, uid, attempt, back]);
  useEffect(() => {
    if (confirm) game?.suspend(true);
    return () => {
      if (confirm) game?.suspend(false);
    };
  }, [game, confirm]);
  return (
    <View style={{ flex: 1, backgroundColor: c.ink }} testID="harvest-session">
      <StatusBar hidden />
      {closed ? (
        <Message title="本次驾驶已结束" note="房间已经关闭，或你已不在这一季的车队中。">
          <Key main label="返回游戏库" press={exit} />
        </Message>
      ) : error ? (
        <Message title="连接农场失败" note={error}>
          <Key
            main
            label="重试"
            press={() => {
              setError('');
              refresh((n) => n + 1);
            }}
          />
          <Key label="离开农场" press={request} />
        </Message>
      ) : game ? (
        <Play game={game} busy={busy} exit={exit} request={request} back={back} />
      ) : (
        <Loading percent={0} back={request} />
      )}
      {confirm && (
        <Message title="离开本季？" note="队友可以继续劳动。离开后，本季的收获车和改良无法恢复。">
          <Key main id="cancel" label="继续游戏" press={() => setConfirm(false)} />
          <Key id="exit" label={busy ? '正在离开' : '离开农场'} press={exit} disabled={busy} />
        </Message>
      )}
    </View>
  );
}
