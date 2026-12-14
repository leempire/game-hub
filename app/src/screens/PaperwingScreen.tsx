import React, { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  ActivityIndicator,
  AppState,
  Platform,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RootStackParamList } from '../navigation';
import { onConfirmLeave, useWebHeldKeys, useModalBackGuard } from '../backGuard';
import { wingColors as p } from '../theme';
import { useJourney, type SessionAdapter } from '../WorldSession';
import { requestLandscapeFullscreen } from '../spiderFullscreen';
import { pushToast } from '../toast';
import type { City, Command, Progress } from '../paperwing/flight';
import { Director } from '../paperwing/director';
import { preferences } from '../paperwing/prefs';
import { effects } from '../paperwing/sound';
import { Line, Action, id, u } from '../paperwing/ui';
import { Port } from '../paperwing/Port';
import { Fly } from '../paperwing/Fly';
import { Panels } from '../paperwing/Panels';
import Surface from '../paperwing/Surface';

const CityView = memo(Surface);
const session: SessionAdapter<City, Command, Progress, Director> = {
  path: '/api/paperwing?waterfront=3',
  prefs: 'paperwing.options.v1',
  create(data, raw, send, remember) {
    const game = new Director(data, preferences(raw), send, remember, effects());
    return { game, dispose: () => game.dispose() };
  },
};

function Waiting({
  msg,
  retry,
  leave,
  pct,
}: {
  msg?: string;
  retry?: () => void;
  leave: () => void;
  pct?: number;
}) {
  return (
    <View
      testID={id('loading')}
      style={[StyleSheet.absoluteFill, u.center, { backgroundColor: p.navy, gap: 14, padding: 14 }]}
    >
      <Line size={26} color={p.paper} style={u.title}>
        {msg ? '暂时无法起飞' : '沪上纸翼'}
      </Line>
      {msg ? (
        <Text selectable numberOfLines={4} style={[u.body, { color: p.light, textAlign: 'center' }]}>
          {msg}
        </Text>
      ) : (
        <>
          <ActivityIndicator color={p.mint} />
          <Line color={p.white}>{pct == null ? '读取航线…' : '准备城市 ' + pct + '%'}</Line>
        </>
      )}
      <View style={[u.row, { gap: 10 }]}>
        <Action name="exit-load" title="返回游戏库" onPress={leave} tone="paper" />
        {!!retry && <Action name="retry-load" tone="seal" title="重试" onPress={retry} />}
      </View>
    </View>
  );
}

function Session({ g, leave, reload }: { g: Director; leave: () => void; reload: () => void }) {
  const s = useSyncExternalStore(g.subscribe, g.get);
  const focused = useIsFocused(),
    box = useWindowDimensions(),
    safe = useSafeAreaInsets();
  const w = box.width - safe.left - safe.right,
    h = box.height - safe.top - safe.bottom;
  const [problem, fail] = useState('');
  const previous = useRef(w < h);
  const [full, setFull] = useState(false);
  const screen = useRef<null | (() => void)>(null);
  const fullscreen = () => {
    const end = () => {
      screen.current?.();
      screen.current = null;
      setFull(false);
    };
    if (screen.current) {
      end();
      return;
    }
    screen.current = requestLandscapeFullscreen(end, (ok) => {
      if (ok) setFull(true);
      else {
        end();
        pushToast('未开启全屏', '转动设备或横向放大窗口也可以飞行。');
      }
    });
  };
  useEffect(
    () => () => {
      screen.current?.();
    },
    [],
  );
  useEffect(() => {
    const sync = () =>
      g.suspend(
        !focused || AppState.currentState === 'inactive' || AppState.currentState === 'background',
      );
    sync();
    const sub = AppState.addEventListener('change', sync);
    return () => sub.remove();
  }, [g, focused]);
  useEffect(() => {
    if (previous.current !== w < h && g.get().page === 'fly' && !g.get().panel) g.open('pause');
    previous.current = w < h;
  }, [g, w, h]);
  useModalBackGuard(!!s.panel && !problem, () => g.close());
  useWebHeldKeys(
    (key, repeat) => g.keyDown(key, repeat),
    (key) => g.keyUp(key),
    () => g.open('pause'),
    focused && !s.panel && s.ready && !problem && s.page === 'fly',
    true,
  );
  const props = { s, g, w, h, leave, reload, full, fullscreen };
  return (
    <View style={[u.fill, { overflow: 'hidden' }]} testID={id('scene')}>
      {focused && !problem && (
        <CityView
          key={String(s.opts.high) + (Platform.OS === 'web' ? 'web' : String(w < h))}
          game={g}
          high={s.opts.high}
          failed={fail}
        />
      )}
      <View
        style={[
          StyleSheet.absoluteFill,
          { left: safe.left, right: safe.right, top: safe.top, bottom: safe.bottom },
        ]}
      >
        {problem ? (
          <Waiting
            leave={leave}
            msg={problem}
            retry={() => {
              g.setOption({ high: false });
              fail('');
            }}
          />
        ) : (
          <>
            {s.page === 'port' && s.panel !== 'photo' && <Port {...props} />}
            {s.page === 'fly' && s.ready && !s.panel && <Fly {...props} />}
            {!s.ready && s.page !== 'port' && !s.panel && <Waiting leave={leave} pct={s.loading} />}
            <Panels {...props} />
          </>
        )}
      </View>
    </View>
  );
}
export default function PaperwingScreenWrapper() {
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { game, failure, reload } = useJourney(session);
  const leaving = useRef(false);
  const leave = useCallback(() => {
    leaving.current = true;
    nav.popTo('MainTabs');
  }, [nav]);
  useEffect(() => {
    const ask = () => {
      if (leaving.current) return;
      if (!game) {
        leave();
        return;
      }
      const state = game.get();
      if (state.panel) {
        game.close();
        return;
      }
      if (state.page === 'fly') game.open('leave');
      else if (!state.editing) leave();
    };
    const native = nav.addListener('beforeRemove', (e) => {
      if (Platform.OS === 'web' || leaving.current) return;
      e.preventDefault();
      ask();
    });
    const web = onConfirmLeave(ask);
    return () => {
      native();
      web();
    };
  }, [game, nav, leave]);
  return (
    <View style={[u.fill, { backgroundColor: p.navy }]} testID={id('screen')}>
      <StatusBar hidden />
      {game ? (
        <Session g={game} leave={leave} reload={reload} />
      ) : (
        <Waiting leave={leave} msg={failure} retry={failure ? reload : undefined} />
      )}
    </View>
  );
}
