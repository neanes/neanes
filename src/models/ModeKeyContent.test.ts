import { describe, expect, it } from 'vitest';

import { ModeKeyElement } from '@/models/Element';
import {
  dropHiddenChipSpaces,
  type ModeKeyContentItem,
  modeKeyContentPrintsSame,
  normalizeModeKeyContent,
  orderModeKeyContent,
  restoreHiddenChipSpaces,
} from '@/models/ModeKeyContent';
import { modeKeyTemplates } from '@/models/ModeKeys';
import { Score } from '@/models/Score';
import { SaveService } from '@/services/SaveService';

(globalThis as { APP_VERSION?: string }).APP_VERSION = 'test';

const name = { kind: 'modeName' } as const;
const sign = { kind: 'modeSign' } as const;
const note = { kind: 'startingNote' } as const;
const text = (value: string, look = {}) => ({
  kind: 'text' as const,
  text: value,
  ...look,
});

describe('ModeKeyContent', () => {
  it.each([
    ['not a list', 'text'],
    ['a missing part', [name, sign]],
    ['a repeated part', [name, sign, note, name]],
    ['an unknown part', [name, sign, note, { kind: 'neume' }]],
    ['a text without text', [name, sign, note, { kind: 'text' }]],
    ['something other than an item', [name, sign, note, null]],
  ])('rejects %s', (_, content) => {
    expect(normalizeModeKeyContent(content)).toBeNull();
  });

  it('drops the spaces at the ends of the line and keeps the others', () => {
    expect(
      normalizeModeKeyContent([
        text('  '),
        text(' Doxastikon ', { fontStyle: 'Italic' }),
        name,
        sign,
        text('.  '),
        note,
        text(' '),
      ]),
    ).toEqual([
      text('Doxastikon ', { fontStyle: 'Italic' }),
      name,
      sign,
      text('.  '),
      note,
    ]);
  });

  it('keeps one line with ordinary spaces', () => {
    expect(
      normalizeModeKeyContent([name, text('a\u00a0b\r\nc\td'), sign, note]),
    ).toEqual([name, text('a b c d'), sign, note]);
    // Thin and en spaces have their own width.
    expect(
      normalizeModeKeyContent([name, text('a\u2009b\u2002c'), sign, note]),
    ).toEqual([name, text('a\u2009b\u2002c'), sign, note]);
  });

  it('joins only neighboring texts that look the same', () => {
    expect(
      normalizeModeKeyContent([
        text('a', { color: '#FF0000' }),
        text('b', { color: '#FF0000' }),
        text('c'),
        name,
        sign,
        note,
      ]),
    ).toEqual([text('ab', { color: '#FF0000' }), text('c'), name, sign, note]);
  });

  it('drops looks it does not know or cannot use', () => {
    expect(
      normalizeModeKeyContent([
        text('a', { fontSize: -1, color: '', fontStyle: 4, underline: true }),
        text('b', { fontSize: 20 }),
        name,
        sign,
        note,
      ]),
    ).toEqual([text('a'), text('b', { fontSize: 20 }), name, sign, note]);
  });

  it('moves only the parts when a wording prints them in another order', () => {
    expect(
      orderModeKeyContent(
        [text('a '), name, text(' b '), sign, note, text(' c')],
        ['modeName', 'startingNote', 'modeSign'],
      ),
    ).toEqual([text('a '), name, text(' b '), note, sign, text(' c')]);
  });

  it('compares lines by what they print', () => {
    const first = [name, text('.'), sign, text(' '), note];
    const second = [name, sign, text('. '), note];
    expect(
      modeKeyContentPrintsSame(first, second, ['modeName', 'startingNote']),
    ).toBe(true);
    expect(
      modeKeyContentPrintsSame(first, second, [
        'modeName',
        'modeSign',
        'startingNote',
      ]),
    ).toBe(false);
  });

  it('counts one of the spaces around a part that is not printed', () => {
    expect(
      modeKeyContentPrintsSame(
        [name, text('. '), sign, text(' '), note],
        [name, sign, text('. '), note],
        ['modeName', 'startingNote'],
      ),
    ).toBe(true);
  });

  it('keeps a part that is not printed apart from its neighbors', () => {
    const withoutSign = ['modeName', 'startingNote'] as const;
    // What an editor shows without the sign, and what is kept of it.
    for (const [shown, kept] of [
      [
        [name, text(' (x). '), sign, note],
        [name, text(' (x). '), sign, text(' '), note],
      ],
      [
        [name, sign, text(' x'), note],
        [name, text(' '), sign, text(' x'), note],
      ],
      [
        [name, text('a '), sign, text(' b'), note],
        [name, text('a '), sign, text(' '), text(' b'), note],
      ],
      [
        [name, note, sign],
        [name, note, text(' '), sign],
      ],
      [
        [sign, name, note],
        [sign, text(' '), name, note],
      ],
      [
        [name, text('('), sign, text(')'), note],
        [name, text('('), sign, text(')'), note],
      ],
    ]) {
      expect(restoreHiddenChipSpaces(shown, withoutSign)).toEqual(kept);
      const printed = (line: ModeKeyContentItem[]) =>
        line.map((item) =>
          item.kind === 'text'
            ? item.text
            : item.kind === 'modeSign'
              ? ''
              : '|',
        );
      expect(printed(dropHiddenChipSpaces(kept, withoutSign)).join('')).toBe(
        printed(shown).join(''),
      );
    }
  });

  it('keeps several parts that are not printed apart', () => {
    const shown = [name, sign, note];
    const kept = restoreHiddenChipSpaces(shown, ['modeName']);
    expect(kept).toEqual([name, text(' '), sign, text(' '), note]);
    expect(dropHiddenChipSpaces(kept, ['modeName'])).toEqual(shown);
  });

  it('is saved, loaded, and copied with the mode key', () => {
    const element = ModeKeyElement.createFromTemplate(modeKeyTemplates[0]);
    element.content = [
      text('Doxastikon. ', {
        paragraphStyleId: 'title',
        fontFamily: 'Old Standard',
        fontStyle: 'Bold Italic',
        fontSize: 24,
        color: '#CC0000',
      }),
      name,
      sign,
      text('. '),
      note,
    ];
    const score = new Score();
    score.staff.elements = [element];
    const saved = SaveService.SaveScoreToJson(score);
    const load = () =>
      SaveService.LoadScore_v1(JSON.parse(JSON.stringify(saved))).staff
        .elements[0] as ModeKeyElement;
    expect(load().content).toEqual(element.content);

    const copy = element.clone();
    expect(copy.content).toEqual(element.content);
    expect(copy.content![0]).not.toBe(element.content[0]);

    (saved.staff.elements[0] as { content?: unknown }).content = [name, sign];
    expect(load().content).toBeNull();
  });

  it('is left out of the file when there is no added text', () => {
    const score = new Score();
    score.staff.elements = [
      ModeKeyElement.createFromTemplate(modeKeyTemplates[0]),
    ];
    const saved = JSON.parse(
      JSON.stringify(SaveService.SaveScoreToJson(score)),
    );
    expect(saved.staff.elements[0]).not.toHaveProperty('content');
  });
});
