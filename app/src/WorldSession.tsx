import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiFetch } from './api';
import { useAuth } from './auth';
import { useModalBackGuard, useWebHeldKeys } from './backGuard';
import { requestLandscapeFullscreen } from './spiderFullscreen';
import { pushToast } from './toast';
import Surface, { type SceneGame } from './ridge/Surface';
import type { Quality } from './ridge/view';

export interface SessionAdapter<I, Cmd, Save, Game> {
  path: string;
  prefs: string;
  load?: (token: string | null, signal: AbortSignal) => Promise<I>;
  create: (
    initial: I,
    raw: string | null,
    send: (cmd: Cmd) => Promise<Save>,
    remember: (options: unknown) => void,
  ) => { game: Game; dispose: () => void };
}

// 仅用于按账号读档的单人旅行。初始读取、重试以及尚未完成的保存跟随这次挂载。
export function useJourney<I, Cmd, Save, Game>(adapter: SessionAdapter<I, Cmd, Save, Game>) {
  const { token } = useAuth();
  const [game, setGame] = useState<Game | null>(null);
  const [failure, setFailure] = useState('');
  const [attempt, retry] = useState(0);
  const reload = useCallback(() => {
    setGame(null);
    setFailure('');
    retry((x) => x + 1);
  }, []);
  useEffect(() => {
    const scope = new AbortController();
    const writes = new Set<AbortController>();
    let gone = false,
      release: (() => void) | undefined;
    const initial = setTimeout(() => scope.abort(), 20000);
    const { path, prefs, create } = adapter;
    Promise.all([
      adapter.load
        ? adapter.load(token, scope.signal)
        : apiFetch<I>(path, { signal: scope.signal }, token),
      AsyncStorage.getItem(prefs).catch(() => null),
    ])
      .then(([data, raw]) => {
        if (gone) return;
        const instance = create(
          data,
          raw,
          async (cmd) => {
            const io = new AbortController();
            writes.add(io);
            const time = setTimeout(() => io.abort(), 9600);
            try {
              return await apiFetch<Save>(
                path,
                { method: 'POST', signal: io.signal, body: JSON.stringify(cmd) },
                token,
              );
            } finally {
              clearTimeout(time);
              writes.delete(io);
            }
          },
          (opts) => void AsyncStorage.setItem(prefs, JSON.stringify(opts)).catch(() => {}),
        );
        release = instance.dispose;
        setGame(() => instance.game);
      })
      .catch((e) => {
        if (!gone)
          setFailure(scope.signal.aborted ? '读取存档超时' : String(e?.message || '读取存档失败'));
      })
      .finally(() => clearTimeout(initial));
    return () => {
      gone = true;
      scope.abort();
      clearTimeout(initial);
      for (const io of writes) io.abort();
      release?.();
    };
  }, [adapter, attempt, token]);
  return { game, failure, reload };
}

export interface WorldInput extends SceneGame {
  open: (p: 'pause') => void;
  close: () => void;
  suspend: (hidden: boolean) => void;
  keyDown: (key: string, repeat: boolean) => boolean | void;
  keyUp: (key: string) => void;
}
const Scene = memo(Surface);
type WorldViewProps = {
  game: WorldInput;
  prefix: string;
  quality: Quality;
  background: string;
  children: (layout: {
    width: number;
    height: number;
    full: boolean;
    fullscreen: () => void;
  }) => React.ReactNode;
  failed: (error: string, retry: () => void) => React.ReactNode;
};

function useJourneyFullscreen() {
  const [full, setFull] = useState(false);
  const screen = useRef<null | (() => void)>(null);
  function fullscreen() {
    const leave = () => {
      screen.current?.();
      screen.current = null;
      setFull(false);
    };
    if (screen.current) {
      leave();
      return;
    }
    screen.current = requestLandscapeFullscreen(leave, (ok) => {
      if (ok) setFull(true);
      else {
        leave();
        pushToast('未开启全屏', '也可以直接将设备转到横屏。');
      }
    });
  }
  useEffect(() => () => screen.current?.(), []);
  return { full, fullscreen };
}

export function WorldView({ game, quality, prefix, background, children, failed }: WorldViewProps) {
  const state = game.get();
  const focused = useIsFocused();
  const box = useWindowDimensions(),
    edge = useSafeAreaInsets();
  const width = box.width - edge.left - edge.right,
    height = box.height - edge.top - edge.bottom;
  const [problem, setProblem] = useState('');
  const { full, fullscreen } = useJourneyFullscreen();
  useModalBackGuard(!!state.panel && !problem, () => game.close());
  useEffect(() => {
    const sync = () =>
      game.suspend(
        !focused || AppState.currentState === 'background' || AppState.currentState === 'inactive',
      );
    sync();
    const sub = AppState.addEventListener('change', sync);
    return () => sub.remove();
  }, [focused, game]);
  const active = state.active && !state.panel && focused && state.ready && !problem;
  useWebHeldKeys(
    (key, repeat) => game.keyDown(key, repeat),
    (key) => game.keyUp(key),
    () => game.open('pause'),
    active,
    true,
  );
  const tall = height > width;
  const vertical = useRef(tall);
  useEffect(() => {
    if (vertical.current !== tall && game.get().active && !game.get().panel) game.open('pause');
    vertical.current = tall;
  }, [game, tall]);
  return (
    <View
      style={{ flex: 1, overflow: 'hidden', backgroundColor: background }}
      testID={prefix + '-scene'}
    >
      {focused && !problem && (
        <Scene
          key={quality + (Platform.OS === 'web' ? 'web' : String(tall))}
          game={game}
          quality={quality}
          failed={setProblem}
        />
      )}
      <View
        style={[
          StyleSheet.absoluteFill,
          { top: edge.top, bottom: edge.bottom, left: edge.left, right: edge.right },
        ]}
      >
        {problem ? failed(problem, () => setProblem('')) : children({ width, height, full, fullscreen })}
      </View>
    </View>
  );
}
