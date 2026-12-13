import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RootStackParamList } from '../navigation';
import { useAuth } from '../auth';
import { leaveRoom, type Room, type RoomPlayer } from '../api';
import { RoomSocket, type SocketMessage } from '../socket';
import { useDisconnectCountdown } from '../disconnect';
import { onConfirmLeave } from '../backGuard';
import { newBattle, nextView, opposite, type PackView, type Action, type Side } from '../islePack';
import { isleColors as c } from '../theme';
import { useIsleAudio, type Cue } from '../islePackAudio';
import { IsleButton, Sky } from '../IslePackArt';
import IslePackBoard from '../IslePackBoard';
import { LogbookButton } from '../IslePackLogbook';
import { IsleReplay } from '../IslePackReplay';
import GameShell, { GameResult } from '../GameShell';
import { AppModal } from '../ui';
import { notify } from '../utils';

function sound(op: Action['op']): Cue {
  if (op === 'roll') return 'roll';
  if (op === 'recruit' || op === 'replace' || op === 'upgrade' || op === 'merge') return 'join';
  if (op === 'wear' || op === 'feed' || op === 'flag') return 'magic';
  return 'pick';
}

export default function IslePackScreen({ code }: { code: string }) {
  const { token, user } = useAuth();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const safe = useSafeAreaInsets();
  const [game, setGame] = useState<PackView | null>(null);
  const [roster, setRoster] = useState<RoomPlayer[]>([]);
  const [online, setOnline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [replay, setReplay] = useState(false);
  const audio = useIsleAudio();
  const { play } = audio;
  const socket = useRef<RoomSocket | null>(null);
  const current = useRef<PackView | null>(null);
  const pending = useRef<{ revision: number; cue: Cue } | null>(null);
  const synced = useRef(false);
  const routing = useRef(false);
  const backToRoom = useCallback(() => {
    routing.current = true;
    socket.current?.close();
    nav.popTo('Room', { code });
  }, [nav, code]);
  const exit = useCallback(() => {
    routing.current = true;
    socket.current?.close();
    nav.popTo('MainTabs');
  }, [nav]);
  const requestBack = useCallback(() => {
    if (replay) setReplay(false);
    else if (!current.current || current.current.winner) backToRoom();
    else setConfirm(true);
  }, [replay, backToRoom]);
  useEffect(
    () =>
      nav.addListener('beforeRemove', event => {
        if (Platform.OS === 'web' || routing.current) return;
        event.preventDefault();
        requestBack();
      }),
    [nav, requestBack],
  );
  useEffect(() => onConfirmLeave(requestBack), [requestBack]);

  useEffect(() => {
    if (!token) return;
    let disposed = false;
    const ws = new RoomSocket(code, token);
    socket.current = ws;
    const reset = () => {
      pending.current = null;
      setBusy(false);
    };
    const update = (msg: SocketMessage) => {
      if (disposed || routing.current) return;
      const room = msg.room as Room;
      if (room.game !== 'isle_pack') {
        backToRoom();
        return;
      }
      const full = msg.type === 'sync' || msg.type === 'game_start';
      const patch = (msg.type === 'sync' && room.status === 'waiting' ? msg.isle_pack_result : msg.game) as
        | PackView
        | undefined;
      if (!full && !synced.current) return;
      const old = current.current;
      const view = patch ? nextView(old, patch, full) : null;
      if (view === old && patch) return;
      const same = view && old?.match_id === view.match_id;
      if (same && !full && pending.current && view.revision > pending.current.revision) {
        play(pending.current.cue);
        reset();
      }
      if (!same || full || view?.winner) reset();
      if (!same || view?.winner) setConfirm(false);
      if (view && newBattle(old, view)) setReplay(true);
      else if (!same || (view?.winner && !old?.winner)) setReplay(false);
      current.current = view;
      setGame(view);
      if (!same || room.status === 'playing' || room.players.length === 2) setRoster(room.players);
      synced.current = true;
      setOnline(true);
    };
    ws.on('sync', update);
    ws.on('game_start', update);
    ws.on('isle_pack_state', update);
    ws.on('lobby', msg => {
      const room = msg.room as Room;
      if (room.status === 'playing') setRoster(room.players);
    });
    ws.on('player_disconnected', msg =>
      setRoster(list =>
        list.map(p => (p.id === msg.user_id ? { ...p, connected: false, reconnect_left: Number(msg.timeout) } : p)),
      ),
    );
    ws.on('player_reconnected', msg =>
      setRoster(list =>
        list.map(p => (p.id === msg.user_id ? { ...p, connected: true, reconnect_left: null } : p)),
      ),
    );
    ws.on('error', msg => {
      reset();
      notify('提示', String(msg.message ?? '请重新操作'));
    });
    ws.on('room_closed', () => {
      notify('房间已解散');
      exit();
    });
    const wait = () => {
      synced.current = false;
      reset();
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
  }, [code, token, exit, play, backToRoom]);

  function act(action: Action) {
    const ws = socket.current;
    if (!ws?.isConnected || !synced.current || !game || game !== current.current || pending.current) return;
    if (!ws.send({ type: 'isle_pack_action', ...action, match_id: game.match_id, revision: game.revision })) return;
    pending.current = { revision: game.revision, cue: sound(action.op) };
    setBusy(true);
  }
  async function leave() {
    if (!token || leaving) return;
    setLeaving(true);
    try {
      await leaveRoom(token, code);
      exit();
    } catch (error) {
      setLeaving(false);
      notify('离开失败', error instanceof Error ? error.message : '请稍后重试');
    }
  }

  const done = !!game?.winner;
  const rival = roster.find(p => p.id !== user?.id);
  const disconnected = !done && rival?.connected === false;
  const seconds = useDisconnectCountdown(disconnected, rival?.reconnect_left);
  const display = (team: Side) => {
    const p = roster.find(person => person.id === game?.members[team]);
    return p?.nickname || p?.username || (team === game?.side ? '我方' : '对方');
  };
  const names = { black: display('black'), white: display('white') };
  const players = game
    ? ([game.side, opposite(game.side)] as const).map(team => {
        const id = game.members[team];
        const player = roster.find(p => p.id === id);
        return {
          id,
          name: names[team],
          isMe: team === game.side,
          isBot: player?.is_bot,
          identity: '赢下 ' + game.scores[team] + ' 轮',
        };
      })
    : [];
  const reason =
    game?.reason === 'disconnect'
      ? '断线超时'
      : game?.reason === 'surrender'
        ? '一方认输离场'
        : game?.reason === 'round_limit'
          ? '航程结束，按胜轮数结算'
          : '率先赢下 ' + game?.target + ' 轮';
  return (
    <View
      style={[
        s.page,
        { paddingTop: safe.top, paddingLeft: safe.left, paddingRight: safe.right, paddingBottom: safe.bottom },
      ]}
    >
      <GameShell
        game="isle_pack"
        code={code}
        compact
        connected={online}
        status={disconnected ? '对手已断线，保座剩余 ' + seconds + ' 秒' : undefined}
      >
        {game && replay && game.last ? (
          <IsleReplay
            key={game.match_id + '-' + game.last.number}
            report={game.last}
            side={game.side}
            names={names}
            audio={audio}
            close={() => setReplay(false)}
            exitLabel={done ? '查看结算' : '继续备战'}
          />
        ) : game && !done ? (
          <IslePackBoard
            key={game.match_id + '-' + game.number}
            game={game}
            names={names}
            blocked={!online || busy || confirm}
            audio={audio}
            onAction={act}
            onLeave={requestBack}
            replay={() => setReplay(true)}
          />
        ) : (
          <View style={s.wait}>
            <Sky />
            {!done && (
              <View style={s.note}>
                <Text style={s.heading}>{online ? '等待下一局' : '正在同步小队…'}</Text>
                <IsleButton id="isle-back" label="返回房间" press={backToRoom} />
              </View>
            )}
          </View>
        )}
        <AppModal
          visible={confirm && !done}
          insets={safe}
          testID="isle-leave-confirm"
          onClose={() => {
            if (!leaving) setConfirm(false);
          }}
        >
          <Text accessibilityRole="header" style={s.heading}>
            认输并离开房间？
          </Text>
          <Text style={s.body}>本局将记为失利，对手获胜。</Text>
          <IsleButton
            id="isle-quit"
            tone="danger"
            disabled={leaving}
            press={leave}
            label={leaving ? '正在离开…' : '确认离开'}
          />
          <IsleButton id="isle-stay" label="继续对局" press={() => setConfirm(false)} disabled={leaving} />
        </AppModal>
        {game && done && !replay && (
          <GameResult
            visible
            players={players}
            title="航程结束"
            result={game.winner === 'draw' ? '平局' : game.winner === game.side ? '你赢了' : '对手获胜'}
            reason={reason}
            onBackToRoom={backToRoom}
            onViewHistory={() => {
              backToRoom();
              requestAnimationFrame(() => nav.navigate('History'));
            }}
          >
            <LogbookButton earned={game.earned} />
            {game.last && (
              <IsleButton id="isle-final-replay" label="重看最后一战" tone="navy" press={() => setReplay(true)} />
            )}
          </GameResult>
        )}
      </GameShell>
    </View>
  );
}
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: c.light },
  wait: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  note: { padding: 18, gap: 12, borderRadius: 15, backgroundColor: c.cream },
  heading: { fontSize: 18, fontWeight: '800', color: c.ink },
  body: { fontSize: 15, lineHeight: 22, color: c.muted },
});
