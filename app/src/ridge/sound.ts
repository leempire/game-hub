import { mixer } from '../sceneAudio';
import type { Audio } from './expedition';

const sounds = {
  pines: require('../../assets/ridge/pines.wav'),
  canopy: require('../../assets/ridge/canopy.wav'),
  shore: require('../../assets/ridge/shore.wav'),
  step: require('../../assets/ridge/step.wav'),
  leaf: require('../../assets/ridge/leaf.wav'),
  jump: require('../../assets/ridge/jump.wav'),
  land: require('../../assets/ridge/land.wav'),
  water: require('../../assets/ridge/water.wav'),
  discovery: require('../../assets/ridge/discovery.wav'),
  shutter: require('../../assets/ridge/shutter.wav'),
};
export function soundscape(area = 'songhu'): Audio & { dispose(): void } {
  const audio = mixer(sounds);
  const dunes = area === 'dunhuang';
  const open = dunes || area === 'yamdrok';
  let last = -10,
    foot = 0;
  return {
    resume() {
      if (audio.active) return;
      audio.resume();
      audio.layer('pines', 0.198);
    },
    silence: audio.silence,
    dispose: audio.dispose,
    play(effect) {
      if (audio.active)
        audio.start(effect, false, effect === 'discovery' ? 0.36 : effect === 'shutter' ? 0.71 : 0.48);
    },
    mix(p, speed, swim, trail) {
      if (!audio.active) return;
      if (last > p.tick || p.tick - last >= 4) {
        last = p.tick;
        const shore = Math.max(0, 1 - Math.abs(p.y) * 0.083);
        const cascade = area === 'songhu' ? Math.max(0, 1 - Math.hypot(p.x + 222, p.z + 39) / 49) : 0;
        const alpine = Math.min(1, Math.max(0, (p.y - 38) / 102));
        audio.layer('pines', 0.153 + alpine * 0.179 + speed * 0.011, 0.89 + alpine * 0.22);
        if (!open) audio.layer('canopy', 0.094 * (1 - alpine));
        audio.layer('shore', (dunes ? 0.085 : 0.391) * shore + 0.45 * cascade, 0.97 + cascade * 0.21);
      }
      const now = Math.floor((p.meters * 3.26) / Math.PI + 0.5);
      if (now === foot) return;
      foot = now;
      if (speed < 0.21 || Math.abs(p.vy) > 0.1) return;
      const clip = swim || p.y < 0.06 ? 'water' : trail > 0.46 || p.y > 103 ? 'step' : 'leaf';
      audio.start(
        clip,
        false,
        0.218 + Math.min(0.22, speed * (dunes ? 0.016 : 0.037)),
        0.857 + (now % 2) * 0.102 + 0.09 * Math.sin(p.meters * 7.6),
      );
    },
  };
}
