export const sprites = [
  require('../assets/starfall/0.png'), require('../assets/starfall/1.png'),
  require('../assets/starfall/2.png'), require('../assets/starfall/3.png'),
  require('../assets/starfall/4.png'), require('../assets/starfall/5.png'),
  require('../assets/starfall/6.png'), require('../assets/starfall/7.png'),
  require('../assets/starfall/8.png'), require('../assets/starfall/9.png'),
  require('../assets/starfall/10.png'), require('../assets/starfall/11.png'),
];
export const equipment = [
  require('../assets/starfall/12.png'), require('../assets/starfall/13.png'),
  require('../assets/starfall/14.png'), require('../assets/starfall/15.png'),
  require('../assets/starfall/16.png'), require('../assets/starfall/17.png'),
];
export const terrain = require('../assets/starfall/map.png');
export type Hero = { name: string; role: string; skills: string[]; text: string; hp: number; power: number; reach: number };
export type Summary = {
  game: 'starfall'; winner: number | null; kills: number[]; reason: string;
  roster: { id: number; name: string; hero: string; team: number; kills: number; deaths: number; departed: boolean }[];
};
export type Unit = [key: string, kind: 'hero'|'minion'|'tower'|'core'|'camp', team: number, x: number, y: number,
  hp: number, maximum: number, hero: number, shield: number, stunned: boolean, locked: boolean];
export type Battle = Summary & {
  frame: number; seconds: number; you: number; heroes: Hero[]; finished: boolean; notice: string;
  shop: { name: string; text: string; cost: number }[];
  units: Unit[];
  players: { id: number; gold: number; auto: boolean; cd: number[]; items: number[]; kills: number;
    deaths: number; recall: number; respawn: number; boost: boolean; departed: boolean }[];
  effects: [number, string, number, number, number, number, number, number, number][];
};
