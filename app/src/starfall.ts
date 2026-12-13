export const sprites = [
  require('../assets/starfall/0.png'), require('../assets/starfall/1.png'),
  require('../assets/starfall/2.png'), require('../assets/starfall/3.png'),
  require('../assets/starfall/4.png'), require('../assets/starfall/5.png'),
  require('../assets/starfall/6.png'), require('../assets/starfall/7.png'),
  require('../assets/starfall/8.png'), require('../assets/starfall/9.png'),
  require('../assets/starfall/10.png'), require('../assets/starfall/11.png'),
];
export const portraits = [...sprites.slice(0, 5), require('../assets/starfall/yue.png'), require('../assets/starfall/lan.png')];
export const equipment = [
  require('../assets/starfall/12.png'), require('../assets/starfall/13.png'),
  require('../assets/starfall/14.png'), require('../assets/starfall/15.png'),
  require('../assets/starfall/16.png'), require('../assets/starfall/17.png'),
];
export const guardian = require('../assets/starfall/river.png');
export const terrain = require('../assets/starfall/map.png');
export type Cast = { mode: 'point'|'unit'|'self'|'dash'|'shield'|'heal'|'speed'; reach: number; radius: number; delay: number; cd: number };
export type Hero = { name: string; role: string; skills: string[]; text: string; hp: number; power: number;
  reach: number; casts?: Cast[]; build?: number[] };
export type Zone = {
  x: number; y: number; radius: number; name: string; open: boolean; contested: boolean;
  scores: number[]; owner: number|null; goal: number; remaining: number; rate: number;
};
export type TalentTier = {name: string; level: number; options: {name: string; text: string}[]};
export type Summary = {
  mode?: 'classic' | 'conduit'; scores?: number[]; zone?: Zone|null;
  game: 'starfall'; winner: number | null; kills: number[]; reason: string;
  roster: { id: number; name: string; hero: string; team: number; kills: number; deaths: number;
    assists?: number; level?: number; control?: number; departed: boolean }[];
};
export type Unit = [key: string, kind: 'hero'|'minion'|'tower'|'core'|'camp'|'boss', team: number, x: number, y: number,
  hp: number, maximum: number, hero: number, shield: number, stunned: boolean, locked: boolean, rank: number, slowed?: boolean];
export type Effect = [start: number, kind: string, team: number, x: number, y: number, tx: number, ty: number,
  value: number, radius: number, id: number, source: string, target: string | null];
export type Point = [number, number];
export type Aim = { skill: number; dx: number; dy: number; cancel: boolean };
export type World = {
  size: number; sight: Record<string,number>; bases: Point[]; lanes: Point[][]; rocks: [number,number,number][];
  river: Point[]; camps: Point[]; towerRange: number; coreRange: number; fountain: number;
};
export type Warning = { id: number; start: number; end: number; x: number; y: number; r: number; team: number; hero: number };
export type Battle = Summary & {
  frame: number; seconds: number; you: number; heroes: Hero[]; finished: boolean; notice: string;
  shop: { name: string; text: string; cost: number; forge?: {cost: number; text: string} }[];
  world?: World; slots?: number; warnings?: Warning[]; bonus?: number[]; boss?: number; pit?: number; siege?: boolean;
  talents?: TalentTier[];
  units: Unit[];
  players: { id: number; gold: number; auto: boolean; cd: number[]; cd_max?: number[] | null; items: number[]; kills: number;
    deaths: number; recall: number; respawn: number; boost: boolean; departed: boolean; level?: number;
    talents?: number[]; available?: number|null; guard?: number; control?: number;
    xp?: number; assists?: number; wild?: number; rush?: boolean; lock?: string|null; power?: number; forged?: number[] }[];
  effects: Effect[];
};
