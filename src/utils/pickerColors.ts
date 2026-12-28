import { parseHex, RGBtoHex } from '@vuelor/picker';

const MAX_RECENT_COLORS = 8;

export function isSameColor(a: string, b: string) {
  return toHexColor(a) === toHexColor(b);
}

/**
 * The color as the picker writes it: #RRGGBB, without transparency. The picker
 * reads only hex and would show any other CSS color as black.
 */
export function toHexColor(color: string) {
  return RGBtoHex(parseHex(color) ?? parseCssColor(color));
}

function parseCssColor(color: string) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;

  const context = canvas.getContext('2d')!;
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);

  const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
  return { r, g, b };
}

/** Puts the color first, without repeating it. */
export function withRecentColor(colors: string[], color: string) {
  return [color, ...colors.filter((x) => !isSameColor(x, color))].slice(
    0,
    MAX_RECENT_COLORS,
  );
}

/** In hex, so that each swatch shows the color it applies. */
export function mergeRecentColors(saved: unknown, defaults: string[]) {
  const savedColors = Array.isArray(saved)
    ? saved.filter((color): color is string => typeof color === 'string')
    : [];

  return Array.from(
    new Set([...savedColors, ...defaults].map(toHexColor)),
  ).slice(0, MAX_RECENT_COLORS);
}

export function getRecentColors(historyKey: string, defaults: string[]) {
  const saved = localStorage.getItem(historyKey) ?? 'null';

  try {
    return mergeRecentColors(JSON.parse(saved), defaults);
  } catch {
    return mergeRecentColors(null, defaults);
  }
}

export function addRecentColor(
  historyKey: string,
  colors: string[],
  color: string,
) {
  localStorage.setItem(
    historyKey,
    JSON.stringify(withRecentColor(colors, color)),
  );
}
