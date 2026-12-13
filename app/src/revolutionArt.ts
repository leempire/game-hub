import type { ImageSourcePropType } from 'react-native';

// Each sheet holds four rows of four cells. The eclipse extends slightly beyond its first gutter.
type Sprite = { source: ImageSourcePropType; column: number; row: number };
export const art: Record<string, Sprite> = {};
function sheet(source: ImageSourcePropType, names: string[]) {
  names.forEach((key, i) => {
    const shift = key === 'dark' || key === 'item0' ? 0.032 : 0;
    art[key] = { source, column: i % 4 + shift, row: Math.floor(i / 4) };
  });
}
sheet(require('../assets/revolution/cores.webp'), [
  'particle', 'thunder', 'dirt', 'brain',
  'dark', 'item0', 'item1', 'item2',
  'item3', 'item4', 'item5', 'item6',
  'chaos', 'material', 'secret', 'storage',
]);
sheet(require('../assets/revolution/programs.webp'), [
  'item7', 'item8', 'item9', 'item10',
  'item11', 'item12', 'item13', 'item14',
  'item15', 'item16', 'item17', 'item18',
  'item19', 'item20', 'item21', 'album',
]);
sheet(require('../assets/revolution/devices.webp'), [
  'dirt0', 'dirt1', 'dirt2', 'dirt3',
  'dirt4', 'dirt5', 'dirt6', 'dirt7',
  'dirt8', 'dirt9', 'dirt10', 'tech0',
  'tech1', 'tech2', 'tech3', 'tech4',
]);
sheet(require('../assets/revolution/signals.webp'), [
  'thinking', 'neutral', 'science', 'explode',
  'darkEnergy', 'dark0', 'dark1', 'dark2',
  'dark3', 'dark4', 'dark5', 'dark6',
  'dark7', 'dark8', 'dark9', 'trophy',
]);

export const background = require('../assets/revolution/orbit.webp');
export const clips = {
  music: require('../assets/revolution/bgm_game.mp3'),
  click: require('../assets/revolution/click.wav'),
  compile1: require('../assets/revolution/compile1.wav'),
  compile2: require('../assets/revolution/compile2.wav'),
  compile3: require('../assets/revolution/compile3.wav'),
  build1: require('../assets/revolution/build1.wav'),
  build2: require('../assets/revolution/build2.wav'),
  confirm: require('../assets/revolution/confirm.wav'),
  error: require('../assets/revolution/error.wav'),
  restart: require('../assets/revolution/restart.wav'),
  upgrade: require('../assets/revolution/upgrade.wav'),
  tech: require('../assets/revolution/tech.wav'),
  unlock: require('../assets/revolution/unlock.wav'),
};
