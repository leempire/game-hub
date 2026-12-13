import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { HOME_GAMES, HOME_GAME_CATEGORIES } from './games';
import { indexGames } from './gameFinder';
import { createLibrary } from './gameLibrary';

export const gameIndex = indexGames(HOME_GAMES, HOME_GAME_CATEGORIES);
export const knownGames = new Set(HOME_GAMES.map(g => g.key));

const accounts = new Map<number, ReturnType<typeof createLibrary>>();
function forAccount(id: number) {
  let library = accounts.get(id);
  if (!library) {
    library = createLibrary(AsyncStorage, id, knownGames);
    accounts.set(id, library);
  }
  return library;
}

export function rememberGame(id: number, key: string) {
  forAccount(id).visit(key);
}

export function useHomeLibrary(id: number) {
  const library = forAccount(id);
  const state = useSyncExternalStore(library.subscribe, library.getSnapshot, library.getSnapshot);
  return { ...state, toggle: library.toggle, setLayout: library.setLayout };
}
