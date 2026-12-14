import { mixer } from '../sceneAudio';
import type { Event, Plane } from './flight';

const sources = {
  river: require('../../assets/paperwing/river.wav'),
  air: require('../../assets/paperwing/air.wav'),
  wing: require('../../assets/paperwing/wing.wav'),
  cast: require('../../assets/paperwing/cast.wav'),
  fold: require('../../assets/paperwing/fold.wav'),
  pass: require('../../assets/paperwing/pass.wav'),
  center: require('../../assets/paperwing/center.wav'),
  finish: require('../../assets/paperwing/finish.wav'),
};

export function effects() {
  const mix = mixer(sources);
  return {
    resume(music: boolean) {
      if (mix.active) return;
      mix.resume();
      mix.layer('air', 0.14);
      if (music) mix.layer('river', 0.26);
    },
    update(p: Plane) {
      if (!mix.active) return;
      const gliding = Math.min(1, p.speed / 57);
      mix.layer('air', 0.075 + 0.25 * gliding + Math.min(0.12, p.draft / 120), 0.74 + 0.54 * gliding);
      mix.layer(
        'wing',
        (p.lifting ? 0.18 : 0) +
          Math.max(0, gliding - 0.71) * 0.7 +
          Math.abs(p.bank) * 0.087 +
          Math.abs(p.pitch) * 0.085,
        0.87 + 0.41 * gliding,
      );
    },
    cue(type: Event | 'cast') {
      if (!mix.active) return;
      switch (type) {
        case 'finish':
          mix.start('finish', false, 0.63);
          break;
        case 'center':
          mix.start('center', false, 0.46);
          break;
        case 'ring':
          mix.start('pass', false, 0.42);
          break;
        case 'cast':
          mix.start('cast', false, 0.55);
          break;
        default:
          mix.start('fold', false, 0.55);
      }
    },
    silence: mix.silence,
    dispose: mix.dispose,
  };
}

export type Effects = ReturnType<typeof effects>;
