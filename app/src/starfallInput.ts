/** Touch ownership is fixed at touch-down, even after crossing another control. */
export type Control = 'stick' | 'auto' | number;
type Vec = [number, number];
type Area = {x: number; y: number; width: number; height: number};
type Touch = {identifier: string | number; pageX: number; pageY: number};
type Contact = {control: Control; x: number; y: number; dx: number; dy: number; cancel: boolean};
const movement: Record<string, Vec> = {
  w: [0,-1], a: [-1,0], s: [0,1], d: [1,0],
  arrowup: [0,-1], arrowdown: [0,1], arrowleft: [-1,0], arrowright: [1,0],
};

function normalized(x: number, y: number, radius: number): Vec {
  const length = Math.max(radius, Math.hypot(x, y));
  return [x / length, y / length];
}

export function createBattleInput() {
  const pointers = new Map<string, Contact>();
  const keys = new Set<string>();
  const bounds = new Map<Control, Area>();
  function hit(x: number, y: number) {
    for (const [control, rect] of bounds) {
      if (x >= rect.x && y >= rect.y && x <= rect.x + rect.width && y <= rect.y + rect.height) return control;
    }
  }
  function begin(id: string, control: Control, x: number, y: number) {
    if (pointers.has(id) || [...pointers.values()].some(p => p.control === control)) return false;
    pointers.set(id, { control, x, y, dx: 0, dy: 0, cancel: false });
    return true;
  }
  function move(id: string, x: number, y: number) {
    const p = pointers.get(id);
    if (!p) return false;
    const distance = Math.hypot(x-p.x, y-p.y);
    const stick = p.control === 'stick';
    const [dx,dy] = distance < (stick ? 3 : 7) ? [0,0] : normalized(x-p.x, y-p.y, stick ? 32 : 40);
    const cancel = !stick && distance > (p.control === 'auto' ? 42 : 132);
    if (dx === p.dx && dy === p.dy && cancel === p.cancel) return false;
    Object.assign(p, { dx, dy, cancel });
    return true;
  }
  function end(id: string) {
    const p = pointers.get(id);
    pointers.delete(id);
    return p;
  }
  function keyboard(key: string, down: boolean) {
    if (!Object.hasOwn(movement, key)) return false;
    if (down) keys.add(key);
    else keys.delete(key);
    return true;
  }
  function direction(): Vec {
    for (const p of pointers.values()) {
      if (p.control === 'stick' && (p.dx || p.dy)) return [p.dx,p.dy];
    }
    let x = 0, y = 0;
    for (const key of keys) { x += movement[key][0]; y += movement[key][1]; }
    return normalized(x, y, 1);
  }
  function aim() {
    for (const { control, dx, dy, cancel } of [...pointers.values()].reverse()) {
      if (typeof control === 'number') return { skill: control, dx, dy, cancel };
    }
    return null;
  }
  function clear() {
    keys.clear();
    pointers.clear();
  }
  return { bounds, hit, begin, move, end, keyboard, direction, aim, clear };
}

// Android can dispatch all pointers to the *first* finger's target. For each changed
// touch use page coordinates, never locationX on the originating React Native view.
export function changedContacts(event: Touch & {changedTouches?: readonly Touch[]}) {
  const changed = event.changedTouches?.length ? event.changedTouches : [event];
  return Array.from(changed, t => ({ id: String(t.identifier), x: t.pageX, y: t.pageY }));
}
