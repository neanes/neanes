import type { ModeKeyTextItem } from './ModeKeyContent';

export type TextDirection = 'ltr' | 'rtl';

const RTL_LETTER =
  '(?=\\p{L})[\\p{Script=Arabic}\\p{Script=Hebrew}\\p{Script=Syriac}]';

// From the first right-to-left letter to the last, or to a number after it,
// without crossing other letters, plus the punctuation attached at both ends.
const RTL_PHRASE = new RegExp(
  `([\\p{Ps}\\p{Pi}"]*)` +
    `(${RTL_LETTER}(?:[^\\p{L}\\p{N}]*(?:${RTL_LETTER}|\\p{N}))*\\p{M}*)` +
    `([^\\p{L}\\p{N}\\s]*)`,
  'gu',
);

const CLOSERS: Record<string, string> = {
  '(': ')',
  '[': ']',
  '{': '}',
  '\u00ab': '\u00bb',
  '\u201c': '\u201d',
  '\u2018': '\u2019',
  '"': '"',
};
const OPENERS = Object.fromEntries(
  Object.entries(CLOSERS).map(([opener, closer]) => [closer, opener]),
);

/**
 * Splits text set in one direction into stretches that each keep their own, so
 * that the punctuation of a right-to-left phrase in a left-to-right line stays
 * with the phrase. A right-to-left line needs no split.
 */
export function splitTextByDirection(text: string, direction: TextDirection) {
  const parts: { text: string; direction: TextDirection }[] = [];
  const add = (part: string, partDirection: TextDirection) => {
    if (part !== '') {
      parts.push({ text: part, direction: partDirection });
    }
  };
  if (direction === 'rtl') {
    add(text, 'rtl');
    return parts;
  }

  let end = 0;
  for (const match of text.matchAll(RTL_PHRASE)) {
    const [, before, phrase, after] = match;
    // A bracket or quote belongs to the phrase only along with its partner.
    let start = before.length;
    while (
      start > 0 &&
      before[start - 1] in CLOSERS &&
      (phrase + after).includes(CLOSERS[before[start - 1]])
    ) {
      start--;
    }
    const opened = before.slice(start) + phrase;
    const cut = [...after].findIndex(
      (character) =>
        /\p{Ps}/u.test(character) ||
        (character in OPENERS && !opened.includes(OPENERS[character])),
    );
    const attached = cut < 0 ? after : [...after].slice(0, cut).join('');

    add(text.slice(end, match.index + start), 'ltr');
    add(opened + attached, 'rtl');
    end = match.index + start + opened.length + attached.length;
  }
  add(text.slice(end), 'ltr');
  return parts;
}

/**
 * Splits neighboring texts in the same way, as one text, so that a change of
 * formatting within a phrase does not break it up.
 */
export function splitTextItemsByDirection(
  items: readonly ModeKeyTextItem[],
  direction: TextDirection,
) {
  const parts = splitTextByDirection(
    items.map((item) => item.text).join(''),
    direction,
  );
  const result: { item: ModeKeyTextItem; direction: TextDirection }[] = [];
  let itemStart = 0;
  for (const item of items) {
    const itemEnd = itemStart + item.text.length;
    let partStart = 0;
    for (const part of parts) {
      const partEnd = partStart + part.text.length;
      const text = item.text.slice(
        Math.max(partStart - itemStart, 0),
        Math.max(partEnd - itemStart, 0),
      );
      if (text !== '') {
        result.push({ item: { ...item, text }, direction: part.direction });
      }
      partStart = partEnd;
    }
    itemStart = itemEnd;
  }
  return result;
}
