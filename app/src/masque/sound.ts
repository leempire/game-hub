import { mixer } from '../sceneAudio';

const sounds = {
  flip: require('../../assets/masque/flip.wav'),
  deal: require('../../assets/masque/deal.wav'),
  chord: require('../../assets/masque/chord.wav'),
  glint: require('../../assets/masque/glint.wav'),
  token: require('../../assets/masque/token.wav'),
  pass: require('../../assets/masque/pass.wav'),
  bow: require('../../assets/masque/bow.wav'),
  nocturne: require('../../assets/masque/nocturne.wav'),
};
export type Cue = Exclude<keyof typeof sounds, 'nocturne'>;

export function orchestra() {
  const bank = mixer(sounds);
  return {
    cue(key: Cue, rate = 1) {
      bank.resume();
      bank.layer('nocturne', 0.16);
      bank.start(key, false, 0.36, rate);
    },
    stop: () => bank.silence(),
    dispose: () => bank.dispose(),
  };
}
