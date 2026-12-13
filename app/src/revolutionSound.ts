import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { Asset } from 'expo-asset';
import { createAudioPlayer } from 'expo-audio';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { onWebUserInteraction } from './backGuard';
import { clips } from './revolutionArt';

type Clip = keyof typeof clips;
type Player = { play: () => void; pause: () => void; dispose: () => void };
const key = 'revolution.sound';
const defaults = { music: false, effects: true };

function create(clip: Clip): Player {
  const music = clip === 'music';
  const volume = music ? 0.23 : 0.45;
  if (Platform.OS === 'web') {
    const audio = new Audio(Asset.fromModule(clips[clip]).uri);
    audio.loop = music;
    audio.volume = volume;
    return {
      play() {
        if (!music) audio.currentTime = 0;
        if (audio.paused) void audio.play().catch(() => {});
      },
      pause() { audio.pause(); },
      dispose() { audio.pause(); audio.removeAttribute('src'); audio.load(); },
    };
  }
  const player = createAudioPlayer(clips[clip]);
  player.loop = music;
  player.volume = volume;
  let generation = 0;
  return {
    play() {
      if (music) { player.play(); return; }
      const id = ++generation;
      void player.seekTo(0).then(() => { if (id === generation) player.play(); }).catch(() => {});
    },
    pause() { generation++; player.pause(); },
    dispose() { generation++; player.remove(); },
  };
}

export function useRevolutionSound() {
  const [prefs, setPrefs] = useState(defaults);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const focused = useIsFocused();
  const players = useRef(new Map<Clip, Player>());
  const play = useCallback((clip: Clip) => {
    if (!active || !focused || !(clip === 'music' ? prefs.music : prefs.effects)) return;
    try {
      const p = players.current;
      if (!p.has(clip)) p.set(clip, create(clip));
      p.get(clip)?.play();
    } catch { /* Audio output is optional. */ }
  }, [active, focused, prefs]);
  useEffect(() => {
    let live = true;
    const audio = players.current;
    void AsyncStorage.getItem(key).then(raw => {
      if (live && raw) setPrefs({ ...defaults, ...JSON.parse(raw) });
    }).catch(() => {});
    const listener = AppState.addEventListener('change', state => setActive(state === 'active'));
    return () => {
      live = false;
      listener.remove();
      audio.forEach(p => p.dispose());
      audio.clear();
    };
  }, []);
  useEffect(() => {
    players.current.forEach((p, clip) => {
      if (!active || !focused || !(clip === 'music' ? prefs.music : prefs.effects)) p.pause();
    });
    if (prefs.music && focused && active) {
      play('music');
      return onWebUserInteraction(() => play('music'));
    }
  }, [prefs, active, focused, play]);
  const toggle = (setting: keyof typeof defaults) => {
    const next = { ...prefs, [setting]: !prefs[setting] };
    setPrefs(next);
    void AsyncStorage.setItem(key, JSON.stringify(next)).catch(() => {});
  };
  return { prefs, toggle, play };
}
