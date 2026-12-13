import { Platform } from 'react-native';
import { Asset } from 'expo-asset';
import { createAudioPlayer } from 'expo-audio';
import type { Effects } from './pilot';
import type { Hull } from './helm';

const sources = {
  motors: require('../../assets/cape/motors.wav'),
  swell: require('../../assets/cape/swell.wav'),
  wake: require('../../assets/cape/wake.wav'),
  impact: require('../../assets/cape/impact.wav'),
  buoy: require('../../assets/cape/buoy.wav'),
  arrival: require('../../assets/cape/arrival.wav'),
};
type Track = keyof typeof sources;
interface Channel {
  start(): void;
  pause(): void;
  set(gain: number, rate: number): void;
  free(): void;
}

function web(ctx: AudioContext, name: Track, loop: boolean): Channel {
  const gain = ctx.createGain();
  gain.gain.value = 0;
  gain.connect(ctx.destination);
  let rate = 1,
    epoch = 0;
  let node: AudioBufferSourceNode | undefined;
  let data: Promise<AudioBuffer> | undefined;
  const abort = new AbortController();
  function pause() {
    epoch++;
    node?.stop();
    node?.disconnect();
    node = undefined;
  }
  return {
    start() {
      pause();
      const request = epoch;
      data ??= fetch(Asset.fromModule(sources[name]).uri, { signal: abort.signal })
        .then(res => res.arrayBuffer())
        .then(bytes => ctx.decodeAudioData(bytes));
      void data
        .then(buffer => {
          if (request !== epoch || ctx.state === 'closed') return;
          node = ctx.createBufferSource();
          node.buffer = buffer;
          node.loop = loop;
          node.playbackRate.value = rate;
          node.connect(gain);
          node.start();
        })
        .catch(() => {
          data = undefined;
        });
    },
    set(v, r) {
      rate = r;
      node?.playbackRate.setTargetAtTime(r, ctx.currentTime, 0.078);
      gain.gain.setTargetAtTime(v, ctx.currentTime, 0.045);
    },
    pause,
    free() {
      pause();
      abort.abort();
      gain.disconnect();
    },
  };
}

function android(name: Track, loop: boolean): Channel {
  const p = createAudioPlayer(sources[name]);
  p.loop = loop;
  p.shouldCorrectPitch = false;
  let epoch = 0,
    lastRate = 1,
    lastVolume = -1,
    first = true;
  return {
    start() {
      const id = ++epoch;
      if (loop || first) {
        first = false;
        p.play();
      } else
        void p
          .seekTo(0)
          .then(() => {
            if (id === epoch) p.play();
          })
          .catch(() => {});
    },
    set(v, r) {
      // 安卓改音量和转速都会经过原生播放器，稳定航行时跳过没有听感差异的重复写入。
      if (Math.abs(lastVolume - v) > 0.004) {
        p.volume = v;
        lastVolume = v;
      }
      if (Math.abs(lastRate - r) > 0.024) {
        p.setPlaybackRate(r);
        lastRate = r;
      }
    },
    pause() {
      epoch++;
      p.pause();
    },
    free() {
      epoch++;
      p.release();
    },
  };
}

export function createEffects(): Effects & { dispose: () => void } {
  let ctx: AudioContext | undefined,
    active = false;
  const players = new Map<Track, Channel>();
  const playing = new Set<Track>();
  function start(name: Track, loop: boolean, gain: number, rate = 1) {
    try {
      if (Platform.OS === 'web') {
        ctx ??= new AudioContext();
        if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
      }
      let player = players.get(name);
      if (!player) {
        player = ctx ? web(ctx, name, loop) : android(name, loop);
        players.set(name, player);
      }
      player.set(gain, rate);
      player.start();
      if (loop) playing.add(name);
    } catch {
      /* 浏览器禁播或没有音频设备时仍保留视觉提示。 */
    }
  }
  // 从停船到滑行时按需启用音轨。阈值留有回差，避免速度在临界点反复启停。
  function layer(name: Track, gain: number, rate = 1) {
    if (!playing.has(name)) {
      if (gain > 0.018) start(name, true, gain, rate);
    } else if (gain < 0.005) {
      players.get(name)?.pause();
      playing.delete(name);
    } else players.get(name)?.set(gain, rate);
  }
  return {
    resume() {
      if (active) return;
      active = true;
      // 浏览器的 AudioContext 必须在手势回调里激活。安卓等到实际航行再分配播放器。
      if (Platform.OS === 'web') layer('swell', 0.49);
    },
    mix(h: Hull) {
      if (!active) return;
      const speed = Math.min(1, Math.abs(h.speed) / 16);
      const rpm = 0.65 * Math.abs(h.power) + 0.35 * speed;
      layer('swell', 0.49 * Math.max(0, 1 - speed * 1.8));
      layer('motors', Math.min(1, rpm * 22) * (0.123 + rpm * 0.198), 0.675 + 1.088 * rpm);
      layer('wake', 0.67 * speed, 0.89 + 0.3 * speed);
    },
    play(event) {
      start(event, false, event === 'impact' ? 0.69 : 0.52);
    },
    silence() {
      active = false;
      playing.clear();
      for (const player of players.values()) player.pause();
    },
    dispose() {
      for (const p of players.values()) p.free();
      players.clear();
      active = false;
      if (ctx) void ctx.close().catch(() => {});
    },
  };
}
