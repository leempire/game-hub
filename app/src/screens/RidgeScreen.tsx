import React, { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useNavigation, useIsFocused } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiFetch } from '../api';
import { useAuth } from '../auth';
import { onConfirmLeave, useModalBackGuard, useWebHeldKeys } from '../backGuard';
import type { RootStackParamList } from '../navigation';
import { requestLandscapeFullscreen } from '../spiderFullscreen';
import { pushToast } from '../toast';
import { ridgeColors as c } from '../theme';
import { Expedition, defaults, type Options } from '../ridge/expedition';
import { Valley, type Save, type Region } from '../ridge/world';
import { soundscape } from '../ridge/sound';
import { Trailhead } from '../ridge/Trailhead';
import { Controls } from '../ridge/Controls';
import { Panels } from '../ridge/Panels';
import { Key, Loading, s } from '../ridge/ui';
import Surface from '../ridge/Surface';

const Scene = memo(Surface);
const prefs = 'ridge.options.v1';
const path = '/api/ridge';

function parse(raw: string | null): Options {
  try {
    const o = JSON.parse(raw ?? '{}') ?? {};
    return {
      sound: o.sound !== false,
      guides: o.guides !== false,
      quality: o.quality === 'low' ? 'low' : 'high',
      sensitivity: [0.68, 1, 1.45].includes(o.sensitivity) ? o.sensitivity : 1,
    };
  } catch {
    return defaults;
  }
}

type HikeProps = { game: Expedition; exit: () => void; reload: () => void };

function Hike({ game, exit, reload }: HikeProps) {
  const state = useSyncExternalStore(game.subscribe, game.get);
  const focused = useIsFocused();
  const box = useWindowDimensions(),
    edge = useSafeAreaInsets();
  const width = box.width - edge.left - edge.right,
    height = box.height - edge.top - edge.bottom;
  const [problem, setProblem] = useState('');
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
        pushToast('未开启全屏', '可直接将设备转到横屏继续徒步。');
      }
    });
  }
  useEffect(() => () => screen.current?.(), []);
  useModalBackGuard(!!state.panel && !problem, () => game.close());
  useEffect(() => {
    const sync = () =>
      game.suspend(!focused || AppState.currentState === 'background' || AppState.currentState === 'inactive');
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
  const props = { game, state, width, height, exit, reload, full, fullscreen };
  const quality = state.options.quality;
  return (
    <View style={a.screen} testID="ridge-scene">
      {focused && !problem && (
        <Scene
          key={quality + (Platform.OS === 'web' ? 'web' : String(tall))}
          game={game}
          quality={quality}
          failed={setProblem}
        />
      )}
      <View
        style={{ position: 'absolute', top: edge.top, bottom: edge.bottom, left: edge.left, right: edge.right }}
      >
        {problem ? (
          <View style={[s.fill, s.center, a.message]}>
            <Text style={s.heading}>无法绘制山谷</Text>
            <Text selectable numberOfLines={5} style={s.note}>
              {problem}
            </Text>
            <View style={s.row}>
              <Key label="返回游戏库" press={exit} />
              <Key
                label="尝试流畅画质"
                main
                press={() => {
                  game.option('quality', 'low');
                  setProblem('');
                }}
              />
            </View>
          </View>
        ) : (
          <>
            {!state.ready ? (
              <Loading percent={state.percent} />
            ) : !state.active ? (
              <Trailhead {...props} />
            ) : (
              !state.panel && <Controls {...props} />
            )}
            <Panels {...props} />
          </>
        )}
      </View>
    </View>
  );
}

export default function RidgeScreenWrapper() {
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { token } = useAuth();
  const [game, setGame] = useState<Expedition | null>(null);
  const [failure, setFailure] = useState('');
  const [attempt, bump] = useState(0);
  const leaving = useRef(false);
  const exit = useCallback(() => {
    leaving.current = true;
    nav.popTo('MainTabs');
  }, [nav]);
  const reload = () => {
    setGame(null);
    setFailure('');
    bump((n) => n + 1);
  };
  useEffect(() => {
    const ask = () => {
      if (leaving.current) return;
      const st = game?.get();
      if (!game || !st || !st.active || !st.ready) {
        exit();
        return;
      }
      if (st.panel) {
        game.close();
        return;
      }
      if (st.photo) {
        game.camera();
        return;
      }
      game.open('leave');
    };
    const native = nav.addListener('beforeRemove', (event) => {
      if (Platform.OS === 'web' || leaving.current) return;
      event.preventDefault();
      ask();
    });
    const web = onConfirmLeave(ask);
    return () => {
      native();
      web();
    };
  }, [nav, exit, game]);
  useEffect(() => {
    const scope = new AbortController();
    const writes = new Set<AbortController>();
    const audio = soundscape();
    let session: Expedition | undefined,
      gone = false;
    const initial = setTimeout(() => scope.abort(), 20000);
    Promise.all([
      apiFetch<Save & { world: Region }>(path, { signal: scope.signal }, token),
      AsyncStorage.getItem(prefs).catch(() => null),
    ])
      .then(([{ world, ...save }, stored]) => {
        if (gone) return;
        session = new Expedition(
          new Valley(world),
          save,
          parse(stored),
          async (cmd) => {
            const io = new AbortController();
            writes.add(io);
            const id = setTimeout(() => io.abort(), 9600);
            try {
              return await apiFetch<Save>(
                path,
                { method: 'POST', signal: io.signal, body: JSON.stringify(cmd) },
                token,
              );
            } finally {
              clearTimeout(id);
              writes.delete(io);
            }
          },
          audio,
          (opts) => void AsyncStorage.setItem(prefs, JSON.stringify(opts)).catch(() => {}),
        );
        setGame(session);
      })
      .catch((e) => {
        if (!gone) setFailure(scope.signal.aborted ? '读取行程超时' : String(e?.message || '读取行程失败'));
      })
      .finally(() => clearTimeout(initial));
    return () => {
      gone = true;
      scope.abort();
      clearTimeout(initial);
      for (const io of writes) io.abort();
      session?.dispose();
      audio.dispose();
    };
  }, [attempt, token]);
  return (
    <View style={a.screen}>
      <StatusBar hidden />
      {game ? (
        <Hike game={game} exit={exit} reload={reload} />
      ) : failure ? (
        <View style={[s.fill, s.center, a.message]}>
          <Text style={s.heading}>暂时无法出发</Text>
          <Text style={s.note}>{failure}</Text>
          <View style={s.row}>
            <Key label="返回游戏库" press={exit} />
            <Key main label="重新连接" press={reload} />
          </View>
        </View>
      ) : (
        <Loading />
      )}
    </View>
  );
}
const a = StyleSheet.create({
  screen: { flex: 1, overflow: 'hidden', backgroundColor: c.deep },
  message: { gap: 16, padding: 20, alignSelf: 'center', maxWidth: 560 },
});
