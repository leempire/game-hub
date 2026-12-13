import React, { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, AppState, Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useNavigation, useIsFocused } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiFetch } from '../api';
import { useAuth } from '../auth';
import { onConfirmLeave, useModalBackGuard, useWebHeldKeys } from '../backGuard';
import type { RootStackParamList } from '../navigation';
import { requestLandscapeFullscreen } from '../spiderFullscreen';
import { pushToast } from '../toast';
import { capeColors as c } from '../theme';
import type { Chart, Progress } from '../cape/helm';
import { Pilot, defaults, type Options } from '../cape/pilot';
import { createEffects } from '../cape/sound';
import { Harbor } from '../cape/Harbor';
import { Controls } from '../cape/Controls';
import { Panels } from '../cape/Panels';
import { Button, s } from '../cape/ui';
import Surface from '../cape/Surface';

const Sea = memo(Surface);
const prefsKey = 'cape.options.v1';
function preferences(raw: string | null): Options {
  try {
    const data = JSON.parse(raw ?? '{}') ?? {};
    return {
      sound: data.sound !== false,
      steady: data.steady === true,
      assist: data.assist !== false,
      quality: data.quality === 'fast' ? 'fast' : 'high',
    };
  } catch {
    return defaults;
  }
}

type SessionProps = { pilot: Pilot; exit: () => void; reload: () => void };
function Voyage({ pilot, exit, reload }: SessionProps) {
  const state = useSyncExternalStore(pilot.subscribe, pilot.get);
  const focused = useIsFocused();
  const box = useWindowDimensions();
  const edge = useSafeAreaInsets();
  const [problem, setProblem] = useState('');
  const [full, setFull] = useState(false);
  const screen = useRef<(() => void) | null>(null);
  const fullscreen = () => {
    const leave = () => {
      screen.current?.();
      screen.current = null;
      setFull(false);
    };
    if (screen.current) {
      leave();
      return;
    }
    screen.current = requestLandscapeFullscreen(leave, ok => {
      if (ok) setFull(true);
      else {
        leave();
        pushToast('浏览器未开启全屏', '可以直接将设备转到横屏继续驾驶。');
      }
    });
  };
  useEffect(
    () => () => {
      screen.current?.();
    },
    [],
  );
  const dismiss = () => {
    if (state.panel !== 'sync') pilot.close();
  };
  useModalBackGuard(!!state.panel && !problem, dismiss);
  useEffect(() => {
    const inactive = () =>
      pilot.suspend(!focused || AppState.currentState === 'background' || AppState.currentState === 'inactive');
    inactive();
    const sub = AppState.addEventListener('change', inactive);
    return () => sub.remove();
  }, [focused, pilot]);
  const active = state.phase === 'drive' && !state.panel && focused;
  useWebHeldKeys(
    (key, repeat) => pilot.keyDown(key, repeat),
    key => pilot.keyUp(key),
    () => pilot.pause(),
    active,
    true,
  );
  const width = box.width - edge.left - edge.right;
  const height = box.height - edge.top - edge.bottom;
  const props = { pilot, state, width, height };
  const group = width > height ? 'wide' : 'tall';
  const previous = useRef(group);
  useEffect(() => {
    if (previous.current !== group && pilot.get().phase === 'drive' && !pilot.get().panel) pilot.pause();
    previous.current = group;
  }, [group, pilot]);
  return (
    <View style={a.frame} testID="cape-scene">
      {focused && !problem && (
        <Sea
          key={(Platform.OS === 'web' ? 'web' : group) + state.options.quality}
          quality={state.options.quality}
          pilot={pilot}
          failed={setProblem}
        />
      )}
      <View
        style={{ position: 'absolute', top: edge.top, bottom: edge.bottom, left: edge.left, right: edge.right }}
      >
        {!problem ? (
          <>
            {state.phase === 'port' && <Harbor {...props} back={exit} full={full} fullscreen={fullscreen} />}
            {state.phase === 'drive' && !state.panel && state.ready && <Controls {...props} />}
            {!state.ready && state.phase !== 'port' && !state.panel && <Loading percent={state.loading} />}
            <Panels {...props} exit={exit} reload={reload} full={full} fullscreen={fullscreen} />
          </>
        ) : (
          <View style={[s.fill, s.center, a.error]}>
            <Text style={s.title}>无法加载海湾</Text>
            <Text style={s.hint} numberOfLines={4} selectable>
              {problem}
            </Text>
            <View style={s.row}>
              <Button label="返回大厅" press={exit} />
              <Button
                label="重试流畅画质"
                kind="mint"
                press={() => {
                  pilot.change('quality', 'fast');
                  setProblem('');
                }}
              />
            </View>
          </View>
        )}
      </View>
    </View>
  );
}
function Loading({ percent }: { percent?: number }) {
  return (
    <View testID="cape-loading" style={[s.fill, s.center, a.error]}>
      <ActivityIndicator size="large" color={c.mint} />
      <Text style={s.hint}>正在准备海湾{percent != null ? ' ' + percent + '%' : ''}</Text>
    </View>
  );
}

const api = '/api/cape';
export default function CapeScreenWrapper() {
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { token } = useAuth();
  const [game, setGame] = useState<Pilot | null>(null);
  const [retry, bump] = useState(0);
  const [failure, setFailure] = useState('');
  const leaving = useRef(false);
  const exit = useCallback(() => {
    leaving.current = true;
    nav.popTo('MainTabs');
  }, [nav]);
  const reload = () => {
    setGame(null);
    setFailure('');
    bump(n => n + 1);
  };
  useEffect(() => {
    const ask = () => {
      if (leaving.current) return;
      const st = game?.get();
      if (!game || !st || st.phase !== 'drive') {
        exit();
        return;
      }
      if (st.panel) {
        game.close();
        return;
      }
      game.pause('leave');
    };
    const native = nav.addListener('beforeRemove', event => {
      if (Platform.OS === 'web' || leaving.current) return;
      event.preventDefault();
      ask();
    });
    const browser = onConfirmLeave(ask);
    return () => {
      native();
      browser();
    };
  }, [nav, game, exit]);
  useEffect(() => {
    const scope = new AbortController();
    const timers = new Set<AbortController>();
    const audio = createEffects();
    let session: Pilot | undefined;
    const initial = setTimeout(() => scope.abort(), 15000);
    let gone = false;
    Promise.all([
      apiFetch<Progress & { chart: Chart }>(api, { signal: scope.signal }, token),
      AsyncStorage.getItem(prefsKey).catch(() => null),
    ])
      .then(([{ chart, ...profile }, stored]) => {
        if (gone) return;
        session = new Pilot(
          chart,
          profile,
          preferences(stored),
          async action => {
            const io = new AbortController();
            timers.add(io);
            const id = setTimeout(() => io.abort(), 8500);
            try {
              return await apiFetch<Progress>(
                api,
                { method: 'POST', signal: io.signal, body: JSON.stringify(action) },
                token,
              );
            } finally {
              clearTimeout(id);
              timers.delete(io);
            }
          },
          audio,
          opts => void AsyncStorage.setItem(prefsKey, JSON.stringify(opts)).catch(() => {}),
        );
        setGame(session);
      })
      .catch(e => {
        if (!gone) setFailure(scope.signal.aborted ? '航线信息加载超时' : String(e?.message || '无法读取航线'));
      })
      .finally(() => clearTimeout(initial));
    return () => {
      gone = true;
      clearTimeout(initial);
      scope.abort();
      for (const item of timers) item.abort();
      session?.dispose();
      audio.dispose();
    };
  }, [token, retry]);
  return (
    <View style={a.frame}>
      <StatusBar hidden />
      {game ? (
        <Voyage pilot={game} exit={exit} reload={reload} />
      ) : failure ? (
        <View style={[s.fill, s.center, a.error]}>
          <Text style={s.title}>暂时无法起航</Text>
          <Text style={s.hint}>{failure}</Text>
          <View style={s.row}>
            <Button label="返回大厅" press={exit} />
            <Button kind="mint" label="重新连接" press={reload} />
          </View>
        </View>
      ) : (
        <Loading />
      )}
    </View>
  );
}
const a = StyleSheet.create({
  frame: { flex: 1, backgroundColor: c.deep, overflow: 'hidden' },
  error: { gap: 16, padding: 20, maxWidth: 580, alignSelf: 'center' },
});
