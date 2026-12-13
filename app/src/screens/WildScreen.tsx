import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { onConfirmLeave } from '../backGuard';
import type { RootStackParamList } from '../navigation';
import { useJourney, WorldView, type SessionAdapter } from '../WorldSession';
import { wildColors as c } from '../theme';
import { Hunt, defaults, type Options } from '../wild/hunt';
import { Habitat, type Save, type WildRegion, type Command } from '../wild/sim';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { lakeArt, oceanArt } from '../wild/lake';
import { skyArt } from '../wild/highlands';
import { frostArt, wildArt } from '../wild/art';
import { soundscape } from '../wild/sound';

import { Controls } from '../wild/Controls';
import { Panels } from '../wild/Panels';
import { Trailhead, Key, Loading, SwitchAnimal, s, type Animal, type ChangeAnimal } from '../wild/ui';

function parse(raw: string | null): Options {
  try {
    const o = JSON.parse(raw ?? '{}') ?? {};
    return {
      adaptive: o.adaptive !== false,
      sound: o.sound !== false,
      first: o.first === true,
      assist: o.assist !== false,
      fps: o.fps === true,
      quality: o.quality === 'low' ? 'low' : 'high',
      sensitivity: [0.68, 1, 1.45].includes(o.sensitivity) ? o.sensitivity : 1,
    };
  } catch {
    return defaults;
  }
}

type RoamProps = { change: ChangeAnimal; game: Hunt; exit: () => void; reload: () => void };

function Roam({ game, exit, reload, change }: RoamProps) {
  const state = useSyncExternalStore(game.subscribe, game.get);
  return (
    <WorldView
      game={game}
      quality={state.opts.quality}
      prefix="wild"
      background={c.deep}
      failed={(problem, retry) => (
        <View style={[s.fill, s.center, a.message]}>
          <Text style={s.heading}>无法绘制野境</Text>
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
        const props = { ...layout, game, state, exit, reload, change };
        return (
          <>
            {!state.ready ? (
              <Loading
                ocean={!!state.wolf.pod}
                snow={!!state.wolf.cat}
                water={!!state.wolf.water}
                falcon={!!state.wolf.sail}
                sky={!!state.wolf.air}
                percent={state.percent}
              />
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

function journey(animal: Animal): SessionAdapter<Save & { world: WildRegion }, Command, Save, Hunt> {
  const ocean = animal === 'orca',
    snow = animal === 'leopard',
    falcon = animal === 'falcon',
    sky = animal === 'eagle' || falcon,
    water = animal === 'otter';
  return {
    prefs: ocean
      ? 'wild.orca.options.v1'
      : snow
        ? 'wild.leopard.options.v1'
        : water
          ? 'wild.otter.options.v1'
          : sky
            ? falcon
              ? 'wild.falcon.options.v1'
              : 'wild.eagle.options.v1'
            : 'wild.options.v1',
    path: ocean
      ? '/api/wild/orca'
      : snow
        ? '/api/wild/leopard'
        : water
          ? '/api/wild/otter'
          : sky
            ? falcon
              ? '/api/wild/falcon'
              : '/api/wild/eagle'
            : '/api/wild',
    create({ world, ...save }, raw, send, remember) {
      const audio = soundscape(sky, water, snow, ocean, falcon);
      const game = new Hunt(
        new Habitat(world),
        save,
        parse(raw),
        send,
        audio,
        remember,
        ocean ? oceanArt : snow ? frostArt : water ? lakeArt : sky ? skyArt : wildArt,
      );
      return {
        game,
        dispose() {
          game.dispose();
          audio.dispose();
        },
      };
    },
  };
}
const adventures = {
  wolf: journey('wolf'),
  eagle: journey('eagle'),
  falcon: journey('falcon'),
  otter: journey('otter'),
  leopard: journey('leopard'),
  orca: journey('orca'),
};
const lastAnimal = 'wild.animal.v1';

export default function WildScreenWrapper() {
  const [animal, setAnimal] = useState<Animal | null>(null);
  useEffect(() => {
    let mounted = true;
    void AsyncStorage.getItem(lastAnimal)
      .catch(() => null)
      .then((a) => {
        if (mounted)
          setAnimal(
            a === 'falcon' || a === 'orca' || a === 'leopard' || a === 'otter' || a === 'eagle' ? a : 'wolf',
          );
      });
    return () => {
      mounted = false;
    };
  }, []);
  const change = useCallback((next: Animal) => {
    setAnimal(next);
    void AsyncStorage.setItem(lastAnimal, next).catch(() => {});
  }, []);
  return animal ? <WildSession key={animal} animal={animal} change={change} /> : <Loading />;
}

function WildSession({ animal, change }: { animal: Animal; change: ChangeAnimal }) {
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { game, failure, reload } = useJourney(adventures[animal]);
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
        <Roam change={change} game={game} exit={exit} reload={reload} />
      ) : failure ? (
        <View style={[s.fill, s.center, a.message]}>
          <Text style={s.heading}>暂时无法出发</Text>
          <Text style={s.note}>{failure}</Text>
          <View style={s.row}>
            <Key label="返回游戏库" press={exit} />
            <Key main label="重新连接" press={reload} />
          </View>
          <SwitchAnimal animal={animal} change={change} small />
        </View>
      ) : (
        <Loading
          ocean={animal === 'orca'}
          snow={animal === 'leopard'}
          water={animal === 'otter'}
          falcon={animal === 'falcon'}
          sky={animal === 'eagle'}
        />
      )}
    </View>
  );
}
const a = StyleSheet.create({
  screen: { flex: 1, overflow: 'hidden', backgroundColor: c.deep },
  message: { gap: 16, padding: 20, alignSelf: 'center', maxWidth: 560 },
});
