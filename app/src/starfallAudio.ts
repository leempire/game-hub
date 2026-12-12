import { useEffect, useRef, useState } from 'react';
import { AppState, Platform, Vibration } from 'react-native';
import { Asset } from 'expo-asset';
import { createAudioPlayer } from 'expo-audio';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { onWebUserInteraction } from './backGuard';
import type { Battle } from './starfall';

const clips = {
  river: require('../assets/starfall/sound/river.mp3'),
  arrow: require('../assets/starfall/sound/arrow.wav'),
  slash: require('../assets/starfall/sound/slash.wav'),
  impact: require('../assets/starfall/sound/impact.wav'),
  magic: require('../assets/starfall/sound/magic.wav'),
  ward: require('../assets/starfall/sound/ward.wav'),
  buy: require('../assets/starfall/sound/buy.wav'),
  level: require('../assets/starfall/sound/level.wav'),
  kill: require('../assets/starfall/sound/kill.wav'),
  death: require('../assets/starfall/sound/death.wav'),
  warning: require('../assets/starfall/sound/warning.wav'),
  meteor: require('../assets/starfall/sound/meteor.wav'),
  victory: require('../assets/starfall/sound/victory.wav'),
  loss: require('../assets/starfall/sound/loss.wav'),
};
type Cue = keyof typeof clips;
export type Preferences = { music: boolean; effects: boolean; motion: boolean; vibration: boolean };
const defaults: Preferences = { music: true, effects: true, motion: true, vibration: false };
const storage = 'starfall.audio';
const cues = Object.keys(clips) as Cue[];

function webMixer() {
  const ctx = new AudioContext();
  const buffers = new Map<Cue, AudioBuffer>();
  const live = new Map<Cue, AudioBufferSourceNode>();
  const loading = new AbortController();
  let music = false;
  const stop = (key: Cue) => {
    live.get(key)?.stop();
    live.delete(key);
  };
  const play = (key: Cue, volume: number, pan = 0) => {
    const clip = buffers.get(key);
    if (!clip || ctx.state !== 'running' || (key === 'river' && live.has(key))) return;
    stop(key);
    const node = ctx.createBufferSource();
    const gain = ctx.createGain();
    gain.gain.value = volume;
    node.buffer = clip;
    node.loop = key === 'river';
    node.connect(gain);
    if (pan && ctx.createStereoPanner) {
      const spatial = ctx.createStereoPanner();
      spatial.pan.value = pan;
      gain.connect(spatial).connect(ctx.destination);
    } else gain.connect(ctx.destination);
    node.onended = () => { if (live.get(key) === node) live.delete(key); };
    live.set(key, node);
    node.start();
  };
  const sync = () => { if (music) play('river', .23); else stop('river'); };
  for (const key of cues) {
    void fetch(Asset.fromModule(clips[key]).uri, { signal: loading.signal })
      .then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b)).then(clip => {
        buffers.set(key, clip);
        if (key === 'river') sync();
      }).catch(() => {});
  }
  return {
    unlock() { if (ctx.state === 'suspended') void ctx.resume().then(sync).catch(() => {}); else sync(); },
    play,
    update(track: boolean, effects: boolean) {
      music = track;
      sync();
      if (!effects) for (const key of live.keys()) if (key !== 'river') stop(key);
    },
    dispose() { music = false; loading.abort(); void ctx.close().catch(() => {}); },
  };
}

function nativeMixer() {
  const players = new Map<Cue, ReturnType<typeof createAudioPlayer>>();
  let active = true;
  let sound = false;
  function get(key: Cue) {
    if (!players.has(key)) players.set(key, createAudioPlayer(clips[key]));
    return players.get(key)!;
  }
  return {
    unlock() {},
    play(key: Cue, volume: number) {
      const player = get(key);
      player.volume = volume;
      void player.seekTo(0).then(() => { if (active && sound) player.play(); }).catch(() => {});
    },
    update(track: boolean, effects: boolean) {
      sound = effects;
      if (track) {
        const player = get('river');
        player.loop = true;
        player.volume = .23;
        player.play();
      } else players.get('river')?.pause();
      if (!effects) players.forEach((p, key) => { if (key !== 'river') p.pause(); });
    },
    dispose() { active = false; players.forEach(p => p.remove()); },
  };
}

export function useBattleAudio(game: Battle | undefined, focused: boolean) {
  const [prefs, setPrefs] = useState<Preferences>();
  const [active, setActive] = useState(AppState.currentState === 'active');
  const mixer = useRef<ReturnType<typeof webMixer>|undefined>(undefined);
  const previous = useRef<Battle|undefined>(undefined);
  const last = useRef(0);
  useEffect(() => {
    let alive = true;
    void AsyncStorage.getItem(storage).then(raw => raw ? JSON.parse(raw) : {}).catch(() => ({}))
      .then(value => { if (alive) setPrefs({ ...defaults, ...value }); });
    const sub = AppState.addEventListener('change', state => setActive(state === 'active'));
    try {
      mixer.current = Platform.OS === 'web' ? webMixer() : nativeMixer();
      mixer.current.unlock();
    } catch { /* Devices without a decoder still render visual cues. */ }
    const off = onWebUserInteraction(() => mixer.current?.unlock());
    return () => { alive = false; off(); sub.remove(); mixer.current?.dispose(); mixer.current = undefined; };
  }, []);
  const enabled = active && focused && !!game;
  const playing = enabled && !game?.finished;
  useEffect(() => {
    mixer.current?.update(!!prefs?.music && playing, !!prefs?.effects && enabled);
  }, [enabled, playing, prefs]);
  useEffect(() => {
    const before = previous.current;
    previous.current = game;
    if (!enabled || !game || !prefs || !before || before.finished || game.frame < before.frame) return;
    const actor = game.units.find(u => u[0] === 'h'+game.you);
    const me = game.players.find(p => p.id === game.you);
    const old = before.players.find(p => p.id === game.you);
    if (!actor || !me || !old) return;
    function cue(key: Cue, gain = .55, pan = 0) {
      if (prefs?.effects) mixer.current?.play(key, gain, pan);
      if (prefs?.vibration && Platform.OS !== 'web' && ['kill','warning','death'].includes(key)) Vibration.vibrate(24);
    }
    if (game.finished) return cue(game.winner === null ? 'level' : game.winner === actor[2] ? 'victory' : 'loss');
    if (game.frame-before.frame > 10) return;
    if (me.respawn && !old.respawn) return cue('death');
    if (me.kills > old.kills) return cue('kill');
    if (game.warnings?.some(q => q.team !== actor[2] && Math.hypot(q.x-actor[3], q.y-actor[4]) < q.r+30
      && !before.warnings?.some(v => v.id === q.id))) return cue('warning');
    if (me.items.length > old.items.length || (me.forged?.length??0) > (old.forged?.length??0)) return cue('buy');
    if (me.level !== old.level) return cue('level');
    const cast = me.cd.findIndex((n,i) => n > old.cd[i]);
    if (cast >= 0) return cue(cast === 1 ? 'ward' : cast === 2 ? 'meteor' : 'magic');
    const now = performance.now();
    if (now-last.current < 112) return;
    const events = game.effects.filter(e => e[9] && e[9] > (before.effects.at(-1)?.[9] ?? 0));
    const fx = events.find(e => e[10] === actor[0]) ?? events.find(e => e[11] === actor[0]) ??
      events.find(e => !e[10]?.startsWith('m') && Math.hypot(e[5]-actor[3], e[6]-actor[4]) < 295);
    if (!fx) return;
    last.current = now;
    const near = actor[0] === fx[10] || actor[0] === fx[11];
    const key: Cue = fx[1] === 'arrow' || fx[1] === 'bolt' ? 'arrow' : fx[1] === 'slash' ? 'slash'
      : ['shield','return','heal'].includes(fx[1]) ? 'ward' : fx[1] === 'break' || fx[1] === 'meteor' ? 'meteor'
      : ['flower','frost','burst'].includes(fx[1]) ? 'magic' : 'impact';
    cue(key, near ? .38 : .15, Math.max(-.8, Math.min(.8, (fx[5]-actor[3])/350)));
  }, [enabled, prefs, game]);
  function toggle(key: keyof Preferences) {
    const current = prefs ?? defaults;
    const next = { ...current, [key]: !current[key] };
    setPrefs(next);
    void AsyncStorage.setItem(storage, JSON.stringify(next)).catch(() => {});
  }
  return { prefs: prefs ?? defaults, toggle };
}
