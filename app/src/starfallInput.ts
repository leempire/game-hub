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

export type Pad = {
  // Field < minimap < stick and skills < HUD < shop background < item.
  priority: number;
  measure: (set: (area: Area) => void) => void;
  press?: (x: number, y: number) => void;
  drag?: (point: Vec | null) => void;
  highlight?: (down: boolean) => void;
};

function contains(a: Area, x: number, y: number) {
  return x >= a.x && y >= a.y && x <= a.x + a.width && y <= a.y + a.height;
}

// The primary Android target never changes while more fingers come and go.
// Hit-test each new contact against the *current* layout. Never retarget a held press,
// including when an order is filled and its purchase button becomes a forge button.
export function createBattlePads() {
  const pads = new Map<Pad, Area | undefined>();
  const held = new Map<string, {pad: Pad; area: Area; x: number; y: number; cancelled: boolean}>();
  function hit(x: number, y: number, minPriority = 0) {
    let top: Pad | undefined;
    for (const [pad,area] of pads) {
      if (area && pad.priority >= (top?.priority ?? minPriority) && contains(area, x, y)) top = pad;
    }
    return top;
  }
  function begin(id: string, pad: Pad, x: number, y: number, area=pads.get(pad)) {
    if (!area || held.has(id) || [...held.values()].some(p => p.pad === pad)) return false;
    held.set(id, {pad,area,x,y,cancelled:false});
    pad.highlight?.(true);
    pad.drag?.([x-area.x,y-area.y]);
    return true;
  }
  function move(id: string, x: number, y: number) {
    const p = held.get(id);
    if (!p) return false;
    const {pad,area} = p;
    if (p.cancelled) return true;
    if (pad.drag) pad.drag([x-area.x,y-area.y]);
    else if (!contains(area,x,y) || Math.hypot(x-p.x,y-p.y) > 16) {
      p.cancelled = true;
      pad.highlight?.(false);
    }
    return true;
  }
  function end(id: string, cancelled: boolean, x = 0, y = 0) {
    const p = held.get(id);
    if (!p) return false;
    if (!cancelled) move(id,x,y);
    held.delete(id);
    const {pad} = p;
    pad.highlight?.(false);
    pad.drag?.(null);
    if (!cancelled && !p.cancelled) pad.press?.(x-p.area.x,y-p.area.y);
    return true;
  }
  function clear() {
    for (const id of held.keys()) end(id,true);
  }
  function measurePad(pad: Pad) {
    pad.measure(area => { if (pads.has(pad)) pads.set(pad,area); });
  }
  function register(pad: Pad) {
    pads.set(pad,undefined);
    measurePad(pad);
    return () => {
      pads.delete(pad);
      for (const [id,p] of held) if (p.pad === pad) end(id,true);
    };
  }
  return {hit, begin, move, end, register, clear, measurePad, measure: () => pads.forEach((_,pad) => measurePad(pad))};
}
