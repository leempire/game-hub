import { Platform } from 'react-native';
import { Asset } from 'expo-asset';
import { requireOptionalNativeModule } from 'expo';
import { createAudioPlayer } from 'expo-audio';

interface Channel {
  start(): void;
  pause(): void;
  set(gain: number, rate: number): void;
  free(): void;
}

function web(ctx: AudioContext, source: number, loop: boolean): Channel {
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
      data ??= fetch(Asset.fromModule(source).uri, { signal: abort.signal })
        .then((res) => res.arrayBuffer())
        .then((bytes) => ctx.decodeAudioData(bytes));
      void data
        .then((buffer) => {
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

type SoundBank = {
  load(name: string): number;
  play(id: number, loop: boolean): void;
  change(id: number, gain: number, rate: number): void;
  stop(id: number): void;
  free(id: number): void;
};
const bank = Platform.OS === 'android' ? requireOptionalNativeModule<SoundBank>('GameHubSceneSound') : null;

function clip(bank: SoundBank, id: number, loop: boolean): Channel {
  let volume = -1,
    speed = 1;
  return {
    start: () => bank.play(id, loop),
    pause: () => bank.stop(id),
    free: () => bank.free(id),
    set(gain, rate) {
      if (Math.abs(volume - gain) > 0.004 || Math.abs(speed - rate) > 0.024) {
        volume = gain;
        speed = rate;
        bank.change(id, gain, rate);
      }
    },
  };
}

function android(source: number, loop: boolean): Channel {
  if (bank) {
    try {
      const resource = Asset.fromModule(source).uri;
      const id = bank.load(resource);
      if (id > 0) return clip(bank, id, loop);
    } catch {
      // 无声音池或未内嵌的资源仍走 Expo Audio。
    }
  }
  const p = createAudioPlayer(source);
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

export function mixer<Track extends string>(sources: Record<Track, number>) {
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
        player = ctx ? web(ctx, sources[name], loop) : android(sources[name], loop);
        players.set(name, player);
      }
      player.set(gain, rate);
      player.start();
      if (loop) playing.add(name);
    } catch {
      /* 浏览器禁播或没有音频设备时仍保留视觉提示。 */
    }
  }
  // 按需启用音轨。阈值留有回差，避免速度在临界点反复启停。
  function layer(name: Track, gain: number, rate = 1) {
    if (!playing.has(name)) {
      if (gain > 0.018) start(name, true, gain, rate);
    } else if (gain < 0.005) {
      players.get(name)?.pause();
      playing.delete(name);
    } else players.get(name)?.set(gain, rate);
  }
  return {
    get active() {
      return active;
    },
    resume() {
      active = true;
    },
    start,
    layer,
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
