import { mixer } from '../sceneAudio';
import type { Sounds } from './drive';
const files = {
  motor: require('../../assets/harvest/motor.wav'),
  chaff: require('../../assets/harvest/chaff.wav'),
  rare: require('../../assets/harvest/rare.wav'),
  mill: require('../../assets/harvest/mill.wav'),
  upgrade: require('../../assets/harvest/upgrade.wav'),
  festival: require('../../assets/harvest/festival.wav'),
  whistle: require('../../assets/harvest/whistle.wav'),
  gust: require('../../assets/harvest/gust.wav'),
  breeze: require('../../assets/ridge/pines.wav'),
  skylark: require('../../assets/ridge/canopy.wav'),
};
export function barnSounds(): Sounds {
  const m = mixer(files);
  return {
    resume: m.resume,
    silence: m.silence,
    dispose: m.dispose,
    play(name) {
      if (m.active) m.start(name, false, name === 'rare' ? 0.16 : 0.34);
    },
    mix(speed, gather, wind) {
      if (!m.active) return;
      const amount = Math.min(1, speed * 0.05);
      m.layer('breeze', 0.148 + 0.127 * amount, wind ? 1.28 : 0.907);
      m.layer('skylark', 0.14 - 0.085 * amount, 0.929);
      m.layer('motor', 0.091 + 0.13 * amount, 0.73 + 0.717 * amount);
      m.layer('chaff', gather ? 0.294 : 0, 0.91 + amount * 0.4);
    },
  };
}
