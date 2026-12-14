import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation';
import { useAuth } from '../auth';
import { onConfirmLeave, useModalBackGuard, useWebKeys } from '../backGuard';
import { requestLandscapeFullscreen } from '../spiderFullscreen';
import { pushToast } from '../toast';
import { masqueColors as p } from '../theme';
import { backdrop } from '../masque/cards';
import { Stage, useDirector, type Director } from '../masque/director';
import { geometry } from '../masque/format';
import { Curtain, Foyer, Poster } from '../masque/lobby';
import { Market } from '../masque/market';
import { Panels } from '../masque/panels';
import { Show } from '../masque/show';
import { Button, Line, ui } from '../masque/ui';

function useReturn(game: Director) {
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const leaving = useRef(false);
  const current = useRef(game);
  useLayoutEffect(() => { current.current = game; }, [game]);
  const exit = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    nav.popTo('MainTabs');
  }, [nav]);
  const ask = useCallback(() => {
    if (leaving.current) return;
    const d = current.current;
    if (!d.data || d.error) { exit(); return; }
    if (d.busy) return;
    if (d.panel) d.close();
    else if (d.clip) d.skip();
    else d.open('leave');
  }, [exit]);
  useModalBackGuard(!!game.panel, ask);
  useEffect(() => {
    const native = nav.addListener('beforeRemove', event => {
      if (Platform.OS === 'web' || leaving.current) return;
      event.preventDefault();
      ask();
    });
    const web = onConfirmLeave(ask);
    return () => { native(); web(); };
  }, [nav, ask]);

  useWebKeys((key, event) => {
    const d = current.current, r = d.data?.run;
    if (event.repeat || event.isComposing || d.busy || event.defaultPrevented) return;
    if (key === 'Escape') {
      if (!d.panel && !d.clip && d.picks.length) d.reset();
      else ask();
      return true;
    }
    if (d.panel || !r || d.error || !d.opts.keys) return;
    if (d.clip) {
      if (key === 'Enter' || key === ' ') d.skip();
      else if (key === 'ArrowLeft') d.stepClip(-1);
      else if (key === 'ArrowRight') d.stepClip(1);
      else if (key === 'p') d.pauseClip();
      else return;
      return true;
    }
    if (r.phase !== 'show') return;
    if (key === 'Enter' && d.canPlay) d.play();
    else if (key === 'd') d.discard();
    else if (/^[0-9]$/.test(key) && r.hand[(Number(key) || 10) - 1]) d.toggle(r.hand[(Number(key) || 10) - 1].id);
    else return;
    return true;
  });
  return exit;
}

function useFullscreen() {
  const controller = useRef<(() => void) | null>(null);
  const [full, set] = useState(false);
  useEffect(() => () => { controller.current?.(); }, []);
  function fullscreen() {
    const leave = () => {
      controller.current?.();
      controller.current = null;
      set(false);
    };
    if (controller.current) { leave(); return; }
    controller.current = requestLandscapeFullscreen(leave, ok => {
      if (ok) set(true);
      else {
        leave();
        pushToast('浏览器未开启全屏', '可以转动手机横屏继续。');
      }
    });
  }
  return { full, fullscreen };
}

function Pending({ loading }: { loading: boolean }) {
  const [waiting, wait] = useState(loading);
  useEffect(() => {
    const id = setTimeout(() => wait(true), 350);
    return () => clearTimeout(id);
  }, []);
  return <View style={[StyleSheet.absoluteFill, ui.center]}>
    {waiting && <View style={[ui.outline, ui.row, { gap: 11, padding: 16 }]}>
      <ActivityIndicator color={p.gold} /><Line>{loading ? '正在拉开帷幕…' : '正在保存…'}</Line>
    </View>}
  </View>;
}

function Feedback({ game, exit }: { game: Director; exit: () => void }) {
  if (game.error && !game.busy) return <View style={ui.veil}>
    <View style={[ui.center, ui.panel, { gap: 16, padding: 21 }]}>
      <Text accessibilityRole="alert" style={ui.paragraph}>{game.error}</Text>
      <View style={[ui.row, { gap: 8 }]}>
        <Button text="回游戏库" onPress={exit} />
        {game.retryMove && <Button text="读取进度" id="masque-sync" onPress={game.sync} />}
        <Button text="重试" id="masque-retry" tone="gold" onPress={game.retry} />
      </View>
    </View>
  </View>;
  if (game.busy) return <Pending loading={!game.data} />;
  return game.notice ? <View pointerEvents="none" style={[ui.center, StyleSheet.absoluteFill]}>
    <View style={[ui.outline, { padding: 14 }]}><Line color={p.gold}>{game.notice}</Line></View>
  </View> : null;
}

export default function MasqueScreenWrapper() {
  const { token } = useAuth();
  const box = useWindowDimensions(), edge = useSafeAreaInsets();
  const width = box.width - edge.left - edge.right, height = box.height - edge.top - edge.bottom;
  const shape = geometry(width, height);
  const game = useDirector(token ?? '', shape);
  const screen = useFullscreen();
  const exit = useReturn(game);
  const r = game.data?.run;
  const { w, h, rotated } = shape;
  return <View testID="masque-screen" style={[ui.fill, { backgroundColor: p.ink, overflow: 'hidden' }]}>
    <StatusBar hidden />
    <View style={[ui.center, { position: 'absolute', width: w, height: h,
      left: edge.left + (width - w) / 2, top: edge.top + (height - h) / 2,
      transform: rotated ? [{ rotate: '90deg' }] : [] }]}>
      <Image style={{ position: 'absolute', width: w, height: h }} source={backdrop} resizeMode="stretch" fadeDuration={0} />
      {game.data && <Stage.Provider value={game}>
        <View style={[StyleSheet.absoluteFill, ui.center]} pointerEvents={game.panel ? 'none' : 'auto'}
          accessibilityElementsHidden={!!game.panel} importantForAccessibility={game.panel ? 'no-hide-descendants' : 'auto'}>
          {!r ? <Foyer /> : r.phase === 'show' ? <Show /> : r.phase === 'store' ? <Market /> :
            r.phase === 'poster' ? <Poster /> : <Curtain />}
        </View>
        <Panels {...screen} exit={exit} />
      </Stage.Provider>}
      <Feedback game={game} exit={exit} />
    </View>
  </View>;
}
