import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { Asset } from 'expo-asset';
import { createAudioPlayer } from 'expo-audio';

const source = require('../assets/fruit-bell/chime.wav');
let mutedPreference = false;

function createChime() {
  if (Platform.OS === 'web') {
    const audio = new Audio(Asset.fromModule(source).uri);
    audio.volume = 0.58;
    return {
      play: () => { audio.currentTime = 0; void audio.play().catch(() => {}); },
      pause: () => audio.pause(),
      dispose: () => { audio.pause(); audio.removeAttribute('src'); audio.load(); },
    };
  }
  const audio = createAudioPlayer(source);
  audio.volume = 0.58;
  let playback = 0;
  return {
    play: () => {
      const requested = ++playback;
      void audio.seekTo(0).then(() => { if (requested === playback) audio.play(); }).catch(() => {});
    },
    pause: () => { playback++; audio.pause(); },
    dispose: () => { playback++; audio.remove(); },
  };
}

export function useFruitBellAudio(cue: string | null, active: boolean) {
  const [muted, setMuted] = useState(mutedPreference);
  const player = useRef<ReturnType<typeof createChime> | null>(null);
  const heard = useRef<string | null>(null);

  useEffect(() => {
    const chime = createChime();
    player.current = chime;
    return () => { player.current = null; chime.dispose(); };
  }, []);

  useEffect(() => {
    if (!active || muted) player.current?.pause();
    if (cue === heard.current) return;
    heard.current = cue;
    if (cue && active && !muted) player.current?.play();
  }, [active, cue, muted]);

  return { muted, toggle: () => { mutedPreference = !muted; setMuted(mutedPreference); } };
}
