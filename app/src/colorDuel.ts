export type Side = 'black' | 'white';
export type DuelEvent = { side: Side; color: number; lost: number; left: number };
export interface DuelSnapshot {
  game: 'color_duel';
  colors: string[];
  copies: number;
  counts: Record<Side, number>;
  first: Side;
  winner: Side | null;
  reason: 'empty' | 'disconnect' | 'surrender' | null;
  history: DuelEvent[];
}

export interface DuelView extends DuelSnapshot {
  match_id: string;
  revision: number;
  your_color: Side;
  line: number[];
  stock: number[];
  locked: Record<Side, boolean>;
  phase: 'setup' | 'call' | 'over';
  editable: boolean;
  can_lock: boolean;
  can_fill: boolean;
  can_remove: boolean;
  next: Side | null;
  choices: number[];
  legal: number[];
}

export type DuelAction = { op: 'place' | 'call'; color: number }
  | { op: 'undo' | 'fill' | 'clear' | 'lock' }
  | { op: 'swap'; a: number; b: number };

export function opposite(side: Side): Side {
  return side === 'black' ? 'white' : 'black';
}

export function eventText(view: DuelSnapshot, event: DuelEvent, name: (side: Side) => string) {
  return name(event.side) + '报' + view.colors[event.color] + '，' + name(opposite(event.side))
    + '丢 ' + event.lost + ' 枚，剩 ' + event.left + ' 枚';
}
