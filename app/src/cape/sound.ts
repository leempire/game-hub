import { Platform } from 'react-native';
import { mixer } from '../sceneAudio';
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
export function createEffects(): Effects & { dispose: () => void } {
  const mix = mixer(sources);
  const { start, layer } = mix;
  return {
    resume() {
      if (mix.active) return;
      mix.resume();
      // 浏览器的 AudioContext 必须在手势回调里激活。安卓等到实际航行再分配播放器。
      if (Platform.OS === 'web') layer('swell', 0.49);
    },
    mix(h: Hull) {
      if (!mix.active) return;
      const speed = Math.min(1, Math.abs(h.speed) / 16);
      const rpm = 0.65 * Math.abs(h.power) + 0.35 * speed;
      layer('swell', 0.49 * Math.max(0, 1 - speed * 1.8));
      layer('motors', Math.min(1, rpm * 22) * (0.123 + rpm * 0.198), 0.675 + 1.088 * rpm);
      layer('wake', 0.67 * speed, 0.89 + 0.3 * speed);
    },
    play(event) {
      start(event, false, event === 'impact' ? 0.69 : 0.52);
    },
    silence: mix.silence,
    dispose: mix.dispose,
  };
}
