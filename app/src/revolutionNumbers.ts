// Never pass a purchase count through Number. Decimal saves retain up to 40 significant digits.
export function shiftCount(value: string, delta: -1 | 1): string | null {
  if (!/^[1-9][0-9]{0,39}$/.test(value) || (value === '1' && delta < 0)) return null;
  const chars = value.split('');
  for (let i = chars.length - 1; i >= 0; i--) {
    const digit = Number(chars[i]) + delta;
    if (digit >= 0 && digit <= 9) {
      chars[i] = String(digit);
      return chars.join('').replace(/^0/, '');
    }
    chars[i] = delta > 0 ? '0' : '9';
  }
  return chars.length < 40 ? '1' + chars.join('') : null;
}

export function sliderStep(x: number, width: number, inset: number) {
  if (width <= inset * 2) return 0;
  return Math.min(1000, Math.max(0, Math.round(1000 * (x - inset) / (width - inset * 2))));
}

// CJK glyphs fill an em. Reserve a little extra for bold tabular digits and Android font bearings.
export function fittedSize(text: string, width: number, size: number) {
  if (!width) return size;
  let units = 0;
  for (const ch of text) {
    if (/^[ .·,/]$/.test(ch)) units += 0.39;
    else if (/^[0-9e+-]$/.test(ch)) units += 0.63;
    else units += 1.01;
  }
  return Math.min(size, Math.max(9, Math.floor((width - 1) * 2 / Math.max(1, units)) / 2));
}

export function percentage(step: number) {
  return step === 0 ? '1 次' : step / 10 + '%';
}
