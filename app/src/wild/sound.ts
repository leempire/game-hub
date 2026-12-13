import { mixer } from '../sceneAudio';
import type { Audio } from './hunt';
const sources = {
  pines: require('../../assets/ridge/pines.wav'),
  birds: require('../../assets/ridge/canopy.wav'),
  step: require('../../assets/ridge/leaf.wav'),
  shore: require('../../assets/ridge/shore.wav'),
  water: require('../../assets/ridge/water.wav'),
  howl: require('../../assets/wild/howl.wav'),
  reunion: require('../../assets/wild/reunion.wav'),
  sniff: require('../../assets/wild/sniff.wav'),
  jump: require('../../assets/wild/jump.wav'),
  hit: require('../../assets/wild/hit.wav'),
  alert: require('../../assets/wild/alert.wav'),
  catch: require('../../assets/wild/catch.wav'),
  talent: require('../../assets/wild/talent.wav'),
};
const wind = {
  ...sources,
  pines: require('../../assets/wild/draft.wav'),
  step: require('../../assets/wild/sweep.wav'),
  jump: require('../../assets/wild/swoop.wav'),
  howl: require('../../assets/wild/eagle.wav'),
  sniff: sources.talent,
};
const island = {
  ...wind,
  pines: require('../../assets/wild/cliffwind.wav'),
  howl: require('../../assets/wild/falcon.wav'),
  jump: require('../../assets/wild/rush.wav'),
  talent: require('../../assets/wild/pullup.wav'),
};
const lake = {
  ...sources,
  pines: require('../../assets/wild/lake.wav'),
  jump: require('../../assets/wild/surge.wav'),
  talent: require('../../assets/wild/pearl.wav'),
  howl: require('../../assets/wild/otter.wav'),
  sniff: require('../../assets/wild/bubbles.wav'),
  step: require('../../assets/wild/bubbles.wav'),
  alert: sources.water,
};
const oceanSounds = {
  ...lake,
  pines: require('../../assets/wild/fjord.wav'),
  howl: require('../../assets/wild/orca.wav'),
  sniff: require('../../assets/wild/echo.wav'),
  reunion: require('../../assets/wild/reply.wav'),
};
const snowfield = {
  ...sources,
  pines: require('../../assets/wild/spindrift.wav'),
  step: require('../../assets/wild/crunch.wav'),
  jump: require('../../assets/wild/vault.wav'),
  howl: require('../../assets/wild/cub.wav'),
};
export function soundscape(
  sky = false,
  water = false,
  snow = false,
  ocean = false,
  falcon = false,
): Audio & { dispose(): void } {
  const m = mixer(
    falcon ? island : ocean ? oceanSounds : snow ? snowfield : water ? lake : sky ? wind : sources,
  );
  let tick = -8,
    paw = 0;
  return {
    resume: m.resume,
    silence: m.silence,
    dispose: m.dispose,
    play(event) {
      if (m.active)
        m.start(
          event,
          false,
          event === 'howl' || event === 'reunion' ? 0.25 : event === 'alert' ? 0.24 : 0.43,
        );
    },
    mix(s, swim) {
      if (!m.active) return;
      if (s.water) {
        const surface = s.y >= (ocean ? -1.34 : -0.43);
        if (s.tick - tick >= 5 || tick > s.tick) {
          tick = s.tick;
          m.layer('pines', surface ? 0.08 : 0.31 + Math.abs(s.water.vy) * 0.006, 0.9);
          m.layer('birds', surface ? 0.13 : 0, 0.88);
          m.layer('shore', surface ? 0.36 : 0.036, 0.94);
        }
        const stroke = Math.floor(s.meters * 0.32);
        if (stroke !== paw && s.speed > 1 && !s.leap) {
          paw = stroke;
          m.start(surface ? 'water' : 'step', false, surface ? 0.19 : 0.117, 0.84 + (stroke % 4) * 0.066);
        }
        return;
      }
      if (s.tick - tick >= 4 || tick > s.tick) {
        tick = s.tick;
        m.layer(
          'pines',
          0.144 + Math.min(0.18, Math.max(0, s.y * 0.0013)) + s.speed * 0.009,
          0.86 + 0.11 * Math.sin(s.tick * 0.0023),
        );
        m.layer('birds', Math.max(0, 0.11 - s.y * 0.0009), 0.84);
        m.layer('shore', Math.max(0, 0.39 - Math.abs(s.y) * 0.036), 0.93);
      }
      if (s.air) {
        if (s.sprint && (s.tick - paw >= 11 || s.tick < paw)) {
          paw = s.tick;
          m.start('step', false, 0.32, 0.93 + 0.06 * (s.tick % 3));
        }
        return;
      }
      const foot = Math.floor(s.meters * 0.72);
      if (foot !== paw && s.speed > 0.51 && !s.leap) {
        paw = foot;
        m.start(
          swim || s.y < 0.12 ? 'water' : 'step',
          false,
          s.stealth ? 0.094 : 0.263,
          0.93 + 0.04 * (foot % 3),
        );
      }
    },
  };
}
