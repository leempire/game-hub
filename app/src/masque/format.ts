import type { Catalog, Face, Value } from './types';

export function exact(value: Value) {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// 只截取字符串，避免超大整数经过浮点数往返，尾数变化不能改变数字槽位高度。
export function short(value: Value, places = 6) {
  const s = String(value);
  if (s.length <= places) return s;
  if (s.length <= 12) {
    const power = s.length > 8 ? 8 : 4;
    const whole = s.slice(0, -power);
    const decimals = s.slice(-power).slice(0, Math.min(2, Math.max(0, places - whole.length - 2))).replace(/0+$/, '');
    return whole + (decimals ? '.' + decimals : '') + (power === 8 ? '亿' : '万');
  }
  return s[0] + '.' + s.slice(1, 3) + 'e' + (s.length - 1);
}

export function factor(value: Value, full = false) {
  const s = String(value).padStart(3, '0');
  const n = s.slice(0, -2), f = s.slice(-2).replace(/0+$/, '');
  if (!full && n.length >= 5) return short(n);
  return (full ? exact(n) : n) + (f.length ? '.' + f : '');
}

export function title(c: Catalog, card: Face) {
  return c.suits[card.suit] + c.ranks[card.rank] + (card.mark ? ' · ' + c.marks[card.mark][0] : '');
}

export function moved<T>(items: T[], from: number, to: number) {
  const out = items.slice();
  if (from !== to && from >= 0 && to >= 0 && from < out.length && to < out.length) {
    out.splice(to, 0, ...out.splice(from, 1));
  }
  return out;
}

export function geometry(width: number, height: number) {
  const rotated = height > width;
  const w = Math.max(width, height), h = Math.min(width, height);
  const unit = Math.min(w / 822, h / 394, 1.85);
  const u = (v: number, min = 0) => Math.max(min, Math.round(v * unit));
  const top = u(48, 44), foot = u(57, 48), strip = u(53, 38);
  const available = Math.max(95, Math.min(h, u(462, 218)) - top - foot - strip);
  const row = Math.round(available * 0.431);
  const cardH = Math.floor((available - row) * 0.82);
  const maskH = Math.floor(row * 0.91);
  const area = Math.min(w, Math.round(unit * 1000));
  return { w, h, area, top, foot, strip, row, lower: available - row, cardH, maskH, rotated, u, unit };
}

export type Geometry = ReturnType<typeof geometry>;

export function spread(available: number, width: number, count: number, gap: number) {
  const step = count < 2 ? width : Math.min(width + gap, (available - width) / (count - 1));
  return { step, width: step * (count - 1) + width };
}

export const defaults = { keys: true, sound: true, speed: 1 as const };
export function settings(raw: string | null) {
  try {
    const o = JSON.parse(raw ?? '{}') ?? {};
    return { keys: o.keys !== false, sound: o.sound !== false, speed: o.speed === 0 || o.speed === 2 ? o.speed as 0 | 2 : 1 as const };
  } catch {
    return defaults;
  }
}
