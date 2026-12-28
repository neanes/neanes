import { parseHex, RGBAtoHexa } from '@vuelor/picker';

const MAX_RECENT_COLORS = 8;

export function isSameColor(a: string, b: string) {
  return normalizeColor(a) === normalizeColor(b);
}

function normalizeColor(color: string) {
  const rgba = parseHex(color);
  return (rgba == null ? color : RGBAtoHexa(rgba)).toLowerCase();
}

/** Puts the color first, without repeating it. */
export function withRecentColor(colors: string[], color: string) {
  return [color, ...colors.filter((x) => !isSameColor(x, color))].slice(
    0,
    MAX_RECENT_COLORS,
  );
}

export function mergeRecentColors(saved: unknown, defaults: string[]) {
  const savedColors = Array.isArray(saved)
    ? saved.filter((color): color is string => typeof color === 'string')
    : [];

  return Array.from(new Set([...savedColors, ...defaults])).slice(
    0,
    MAX_RECENT_COLORS,
  );
}

export function getRecentColors(historyKey: string, defaults: string[]) {
  const saved = localStorage.getItem(historyKey);

  try {
    return mergeRecentColors(
      saved == null ? null : JSON.parse(saved),
      defaults,
    );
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
