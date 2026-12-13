import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { Asset } from 'expo-asset';
import { createAudioPlayer } from 'expo-audio';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { onWebUserInteraction } from './backGuard';
import { clips } from './revolutionArt';

type Clip = keyof typeof clips;
type Effect = Exclude<Clip, 'music'>;
type Cue = Exclude<Effect, `compile${number}` | `build${number}`> | 'compile' | 'build';
type Channel = 'music' | 'effects';
type Player = { play: () => void; pause: () => void; volume: (v: number) => void; dispose: () => void };
const key = 'revolution.sound';
const defaults = { music: false, effects: true, musicVolume: 40, effectsVolume: 60 };
export const volumeSteps = [20, 40, 60, 80, 100];

function readSettings(raw: string) {
  const value = JSON.parse(raw);
  const prefs = { ...defaults };
  for (const k of ['music', 'effects'] as const) {
    if (typeof value?.[k] === 'boolean') prefs[k] = value[k];
    const volume = `${k}Volume` as const;
    if (volumeSteps.includes(value?.[volume])) prefs[volume] = value[volume];
  }
  return prefs;
}

function webPlayer(clip: Clip, ctx?: AudioContext): Player {
  const url = Asset.fromModule(clips[clip]).uri;
  const gain = ctx?.createGain();
  if (gain && ctx) gain.connect(ctx.destination);
  // Stream the long loop. Browsers without Web Audio can use media elements for cues as well.
  if (clip === 'music' || !ctx || !gain) {
    const audio = new Audio(url);
    audio.loop = clip === 'music';
    if (ctx && gain) ctx.createMediaElementSource(audio).connect(gain);
    return {
      play() {
        if (!audio.loop) audio.currentTime = 0;
        if (audio.paused) void audio.play().catch(() => {});
      },
      volume(v) { if (gain) gain.gain.value = v; else audio.volume = v; },
      pause() { audio.pause(); },
      dispose() { audio.pause(); gain?.disconnect(); audio.removeAttribute('src'); audio.load(); },
    };
  }
  // Decode a short clip once. A mute, blur or newer tap cancels even an in-flight first play.
  let buffer: Promise<AudioBuffer> | undefined;
  let node: AudioBufferSourceNode | undefined;
  let request = 0;
  const cancel = new AbortController();
  function pause() {
    request++;
    node?.stop();
    node = undefined;
  }
  return {
    play() {
      const id = ++request;
      buffer ??= fetch(url, { signal: cancel.signal }).then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b));
      void buffer.then(decoded => {
        if (id !== request || ctx.state !== 'running') return;
        node?.stop();
        node = ctx.createBufferSource();
        node.buffer = decoded;
        node.connect(gain);
        node.start();
      }).catch(() => { buffer = undefined; });
    },
    volume(v) { gain.gain.value = v; },
    pause,
    dispose() { pause(); cancel.abort(); gain.disconnect(); },
  };
}

function nativePlayer(clip: Clip): Player {
  const player = createAudioPlayer(clips[clip]);
  player.loop = clip === 'music';
  let generation = 0;
  return {
    play() {
      if (player.loop) { if (!player.playing) player.play(); return; }
      const id = ++generation;
      if (id === 1) { player.play(); return; }
      void player.seekTo(0).then(() => { if (id === generation) player.play(); }).catch(() => {});
    },
    volume(v) { player.volume = v; },
    pause() { generation++; player.pause(); },
    dispose() { generation++; player.release(); },
  };
}

function mixer() {
  let context: AudioContext | undefined;
  const players = new Map<Clip, Player>();
  const live: Effect[] = [];
  let music = 0, effects = 0, last = -Infinity;
  let compile = 0, build = 0;
  let previous: Cue | undefined;
  function prepare() {
    if (Platform.OS === 'web' && !context && typeof AudioContext !== 'undefined') {
      try { context = new AudioContext(); } catch { /* Use a media element. */ }
    }
    if (context?.state === 'suspended') void context.resume().catch(() => {});
  }
  function start(clip: Clip, volume: number) {
    try {
      prepare();
      if (!players.has(clip)) {
        // Keep a bounded number of native decoders, even after visiting all five panels.
        if (Platform.OS !== 'web' && players.size >= 6) {
          const idle = Array.from(players.keys()).find(k => k !== 'music' && !live.includes(k));
          if (idle) { players.get(idle)?.dispose(); players.delete(idle); }
        }
        players.set(clip, Platform.OS === 'web' ? webPlayer(clip, context) : nativePlayer(clip));
      }
      const player = players.get(clip)!;
      player.volume(volume);
      player.play();
    } catch { /* Unsupported output should leave the visual feedback intact. */ }
  }
  function unlock() {
    if (music || effects) prepare();
    if (music) start('music', music);
  }
  return {
    unlock,
    update(active: boolean, prefs: typeof defaults) {
      music = active && prefs.music ? prefs.musicVolume * .0048 : 0;
      effects = active && prefs.effects ? prefs.effectsVolume * .0087 : 0;
      if (!music) players.get('music')?.pause();
      else start('music', music);
      for (const clip of live) {
        if (effects) players.get(clip)?.volume(effects);
        else players.get(clip)?.pause();
      }
      if (!effects) live.length = 0;
    },
    play(cue: Cue) {
      if (!effects) return;
      const now = Date.now();
      if (cue === 'click' || cue === 'compile' || cue === 'build') {
        if (cue === previous && now - last < 72) return;
        previous = cue;
        last = now;
      }
      const clip = cue === 'compile' ? (['compile1', 'compile2', 'compile3'] as const)[compile++ % 3]
        : cue === 'build' ? (['build1', 'build2'] as const)[build++ % 2] : cue;
      const index = live.indexOf(clip);
      if (index >= 0) live.splice(index, 1);
      if (live.length >= 3) players.get(live.shift()!)?.pause();
      live.push(clip);
      start(clip, effects);
    },
    dispose() {
      players.forEach(p => p.dispose());
      players.clear();
      if (context) void context.close().catch(() => {});
    },
  };
}

export function useRevolutionSound() {
  const [prefs, setPrefs] = useState<typeof defaults>();
  const [active, setActive] = useState(AppState.currentState === 'active');
  const focused = useIsFocused();
  const audio = useRef<ReturnType<typeof mixer> | null>(null);
  useEffect(() => {
    const output = mixer();
    audio.current = output;
    void AsyncStorage.getItem(key).then(raw => raw ? readSettings(raw) : defaults).catch(() => defaults)
      .then(loaded => { if (audio.current === output) setPrefs(current => current ?? loaded); });
    const listener = AppState.addEventListener('change', state => setActive(state === 'active'));
    const off = onWebUserInteraction(output.unlock);
    return () => {
      audio.current = null;
      off();
      listener.remove();
      output.dispose();
    };
  }, []);
  useEffect(() => {
    if (prefs) audio.current?.update(active && focused, prefs);
  }, [prefs, active, focused]);
  const play = useCallback((cue: Cue) => audio.current?.play(cue), []);
  const save = (next: typeof defaults) => {
    setPrefs(next);
    audio.current?.update(active && focused, next);
    void AsyncStorage.setItem(key, JSON.stringify(next)).catch(() => {});
  };
  const current = prefs ?? defaults;
  const toggle = (k: Channel) => save({ ...current, [k]: !current[k] });
  const setVolume = (k: Channel, value: number) => {
    save({ ...current, [k + 'Volume']: value });
    if (k === 'effects') play('click');
  };
  return { prefs: current, toggle, setVolume, play };
}
