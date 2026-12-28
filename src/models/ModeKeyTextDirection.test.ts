import { describe, expect, it } from 'vitest';

import {
  splitTextByDirection,
  splitTextItemsByDirection,
} from './ModeKeyTextDirection';

const psalm = '\u0627\u0644\u0645\u0632\u0645\u0648\u0631';
const hijaz = '\u062d\u062c\u0627\u0632';

/** The text with its right-to-left stretches in angle brackets. */
function mark(text: string) {
  return splitTextByDirection(text, 'ltr')
    .map((part) => (part.direction === 'rtl' ? `<${part.text}>` : part.text))
    .join('');
}

describe('splitTextByDirection', () => {
  it.each([
    ['. When he took thee. ', '. When he took thee. '],
    // The period after the mode name stays with the name.
    [`. ${psalm}. `, `. <${psalm}.> `],
    [`${psalm} ${hijaz}:`, `<${psalm} ${hijaz}:>`],
    [`${psalm} 50. `, `<${psalm} 50.> `],
    [`${psalm} \u0665\u060c ${hijaz}`, `<${psalm} \u0665\u060c ${hijaz}>`],
    [`4 ${psalm}`, `4 <${psalm}>`],
    [`${psalm}, Hicaz, ${hijaz}.`, `<${psalm},> Hicaz, <${hijaz}.>`],
  ])('keeps the punctuation of a phrase with it in %j', (text, expected) => {
    expect(mark(text)).toBe(expected);
  });

  it.each([
    [` (${hijaz}). `, ` <(${hijaz}).> `],
    [` "${hijaz}." `, ` <"${hijaz}."> `],
    [` ("${hijaz}") `, ` <("${hijaz}")> `],
    [`\u00ab${hijaz}\u00bb`, `<\u00ab${hijaz}\u00bb>`],
    [`${psalm} (${hijaz})`, `<${psalm} (${hijaz})>`],
    [`(${hijaz} Hicaz)`, `(<${hijaz}> Hicaz)`],
    [`(Hicaz ${hijaz}).`, `(Hicaz <${hijaz}>).`],
    [`("${hijaz}" Hicaz)`, `(<"${hijaz}"> Hicaz)`],
    [`${hijaz}(Hicaz)`, `<${hijaz}>(Hicaz)`],
  ])('keeps brackets and quotes in pairs in %j', (text, expected) => {
    expect(mark(text)).toBe(expected);
  });

  it('leaves a right-to-left line whole', () => {
    const text = `${psalm}. Hicaz. `;
    expect(splitTextByDirection(text, 'rtl')).toEqual([
      { text, direction: 'rtl' },
    ]);
  });
});

describe('splitTextItemsByDirection', () => {
  it('keeps a phrase together across a change of formatting', () => {
    expect(
      splitTextItemsByDirection(
        [
          { kind: 'text', text: `. ${psalm} ` },
          { kind: 'text', text: hijaz, color: '#ff0000' },
          { kind: 'text', text: '. ' },
        ],
        'ltr',
      ),
    ).toEqual([
      { item: { kind: 'text', text: '. ' }, direction: 'ltr' },
      { item: { kind: 'text', text: `${psalm} ` }, direction: 'rtl' },
      {
        item: { kind: 'text', text: hijaz, color: '#ff0000' },
        direction: 'rtl',
      },
      { item: { kind: 'text', text: '.' }, direction: 'rtl' },
      { item: { kind: 'text', text: ' ' }, direction: 'ltr' },
    ]);
  });
});
