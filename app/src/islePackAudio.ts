import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { createAudioPlayer } from 'expo-audio';
import AsyncStorage from '@react-native-async-storage/async-storage';

const clips = {
  pick: require('../assets/isle_pack/pick.wav'),
  join: require('../assets/isle_pack/join.wav'),
  roll: require('../assets/isle_pack/roll.wav'),
  clash: require('../assets/isle_pack/clash.wav'),
  magic: require('../assets/isle_pack/magic.wav'),
  win: require('../assets/isle_pack/win.wav'),
  rest: require('../assets/isle_pack/rest.wav'),
};
export type Cue = keyof typeof clips;
const preference = 'isle_pack.muted';

function createMixer() {
  const players = new Map<Cue, ReturnType<typeof createAudioPlayer>>();
  let enabled = false;
  let sequence = 0;
  function mute() {
    enabled = false;
    sequence++;
    players.forEach(player => player.pause());
  }
  return {
    setEnabled(value: boolean) {
      if (value) enabled = true;
      else mute();
    },
    play(cue: Cue) {
      if (!enabled) return;
      try {
        const id = ++sequence;
        const loaded = players.get(cue);
        if (loaded) {
          players.delete(cue);
          players.set(cue, loaded);
          void loaded
            .seekTo(0)
            .then(() => {
              if (sequence === id && enabled) loaded.play();
            })
            .catch(() => {});
          return;
        }
        // 限制解码器数量，淘汰最早使用的一个。
        const oldest = players.keys().next().value;
        if (players.size >= 4 && oldest) {
          players.get(oldest)?.release();
          players.delete(oldest);
        }
        const player = createAudioPlayer(clips[cue]);
        players.set(cue, player);
        player.volume = cue === 'pick' || cue === 'clash' ? 0.36 : 0.52;
        player.play();
      } catch {
        /* 设备不支持音频时，保留文字和动画。 */
      }
    },
    dispose() {
      mute();
      players.forEach(player => player.release());
      players.clear();
    },
  };
}

export function useIsleAudio() {
  const [muted, setMuted] = useState<boolean>();
  const [active, setActive] = useState(AppState.currentState === 'active');
  const output = useRef<ReturnType<typeof createMixer> | null>(null);
  const focused = useIsFocused();
  useEffect(() => {
    const mixer = createMixer();
    output.current = mixer;
    void AsyncStorage.getItem(preference)
      .catch(() => null)
      .then(value => {
        if (output.current === mixer) setMuted(v => v ?? value === '1');
      });
    const listener = AppState.addEventListener('change', s => setActive(s === 'active'));
    return () => {
      listener.remove();
      output.current = null;
      mixer.dispose();
    };
  }, []);
  useEffect(() => {
    output.current?.setEnabled(active && focused && muted === false);
  }, [active, focused, muted]);
  const play = useCallback((cue: Cue) => output.current?.play(cue), []);
  const toggle = () => {
    output.current?.setEnabled(active && focused && !!muted);
    if (muted) play('pick');
    setMuted(!muted);
    void AsyncStorage.setItem(preference, muted ? '0' : '1').catch(() => {});
  };
  return { muted: !!muted, active: active && focused, play, toggle };
}
export type IsleAudio = ReturnType<typeof useIsleAudio>;
