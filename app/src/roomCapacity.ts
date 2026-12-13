import type { Room } from './api';

/** The server uses null for an open roster. Other games keep their normal seat limits. */
export function roomFull(room: Room) {
  return room.max_players != null && room.players.length >= room.max_players;
}

export function roomCount(count: number, max: number | null) {
  return max == null ? String(count) : count + '/' + max;
}
