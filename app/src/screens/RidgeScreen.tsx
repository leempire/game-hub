import React, { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { onConfirmLeave } from '../backGuard';
import type { RootStackParamList } from '../navigation';
import { useJourney, WorldView, type SessionAdapter } from '../WorldSession';
import { ridgeColors as c } from '../theme';
import { Expedition, defaults, type Options } from '../ridge/expedition';
import { Valley, type Save, type Region, type Command } from '../ridge/world';
import { soundscape } from '../ridge/sound';
import { Trailhead } from '../ridge/Trailhead';
import { Controls } from '../ridge/Controls';
import { Panels } from '../ridge/Panels';
import { Key, Loading, s } from '../ridge/ui';

function parse(raw: string | null): Options {
  try {
    const o = JSON.parse(raw ?? '{}') ?? {};
    return {
      adaptive: o.adaptive !== false,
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
  return (
    <WorldView
      game={game}
      quality={state.options.quality}
      prefix="ridge"
      background={c.deep}
      failed={(problem, retry) => (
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
                retry();
              }}
            />
          </View>
        </View>
      )}
    >
      {(layout) => {
        const props = { ...layout, game, state, exit, reload };
        return (
          <>
            {!state.ready ? (
              <Loading percent={state.percent} />
            ) : !state.active ? (
              <Trailhead {...props} />
            ) : (
              !state.panel && <Controls {...props} />
            )}
            {state.ready && <Panels {...props} />}
          </>
        );
      }}
    </WorldView>
  );
}

const adapter: SessionAdapter<Save & { world: Region }, Command, Save, Expedition> = {
  prefs: 'ridge.options.v1',
  path: '/api/ridge',
  create({ world, ...save }, raw, send, remember) {
    const audio = soundscape();
    const game = new Expedition(new Valley(world), save, parse(raw), send, audio, remember);
    return {
      game,
      dispose() {
        game.dispose();
        audio.dispose();
      },
    };
  },
};

export default function RidgeScreenWrapper() {
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { game, failure, reload } = useJourney(adapter);
  const leaving = useRef(false);
  const exit = useCallback(() => {
    leaving.current = true;
    nav.popTo('MainTabs');
  }, [nav]);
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
