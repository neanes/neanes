import { describe, expect, it } from 'vitest';

import type { CommonInitialMartyriaWordingName } from '@/models/InitialMartyriaCommonWordings';
import {
  getInitialMartyriaNoteGapsOnLeft,
  getModeKeyContentTemplate,
  groupInitialMartyriaRuns,
  hasTextRightOfStartingNote,
} from '@/models/InitialMartyriaResolver';
import {
  createDefaultParagraphStyles,
  ParagraphStyle,
} from '@/models/ParagraphStyle';

import {
  elementForMode,
  encodeRun,
  resolve,
  styleFromWording,
} from './InitialMartyriaStyle.testHelpers';
import type { ModeKeyContentItem } from './ModeKeyContent';

const name = { kind: 'modeName' } as const;
const sign = { kind: 'modeSign' } as const;
const note = { kind: 'startingNote' } as const;
const text = (value: string, look = {}) => ({
  kind: 'text' as const,
  text: value,
  ...look,
});

function resolveContent(
  wording: CommonInitialMartyriaWordingName,
  mode: number,
  content: ModeKeyContentItem[] | null,
  styles?: ParagraphStyle[],
) {
  return resolve(
    styleFromWording(wording),
    elementForMode(mode),
    styles,
    undefined,
    content,
  );
}

const print = (...args: Parameters<typeof resolveContent>) =>
  resolveContent(...args)
    .runs.map(encodeRun)
    .join('');

describe('text added to an initial martyria', () => {
  it('prints the generated line from its own template', () => {
    for (const wording of [
      'classic',
      'englishTraditionalSign',
      'arabicOrdinal',
      'arabicOrdinalText',
    ] as const) {
      for (const mode of [1, 5, 7] as const) {
        const { generated } = getModeKeyContentTemplate(
          styleFromWording(wording).structure,
          mode,
        );
        expect(resolveContent(wording, mode, generated)).toEqual(
          resolveContent(wording, mode, null),
        );
      }
    }
  });

  it('uses a fixed gap for one space beside a sign, and none without one', () => {
    const line = [name, text(' '), sign, text(' - ('), note, text(')')];
    expect(print('englishPlagalClassWithSign', 1, line)).toMatch(
      /[^ ]<gap><modeSign><gap>- \(<pitch>\)$/,
    );
    expect(
      print('englishPlagalClassWithSign', 1, [
        name,
        text(' ('),
        sign,
        text(') '),
        note,
      ]),
    ).toMatch(/ \(<modeSign>\) <pitch>$/);
  });

  it('keeps extra spaces beside the gap', () => {
    const runs = resolveContent('classic', 1, [
      text('Tone:  '),
      name,
      sign,
      note,
      text('  end'),
    ]).runs;
    expect(runs.map(encodeRun).slice(0, 2)).toEqual(['Tone: ', '<gap>']);
    expect(runs.map(encodeRun).slice(-2)).toEqual(['<gap>', ' end']);
  });

  it('takes one of two spaces along with a part it does not print', () => {
    // A text-only wording has no sign of its own.
    expect(
      print('arabicOrdinalText', 1, [
        name,
        text(' '),
        note,
        text(' '),
        sign,
        text(' z'),
      ]),
    ).toMatch(/<pitch> z$/);
  });

  it('sets off a sign that only a later wording prints', () => {
    for (const [without, withSign] of [
      ['englishModeNames', 'englishModeNamesWithSign'],
      ['arabicOrdinalText', 'arabicOrdinal'],
    ] as const) {
      const { generated } = getModeKeyContentTemplate(
        styleFromWording(without).structure,
        7,
      );
      expect(print(withSign, 7, generated)).toBe(print(withSign, 7, null));
      expect(print(without, 7, generated)).toBe(print(without, 7, null));
    }
  });

  it('sets text in the look of the mode name unless it has its own', () => {
    const custom = new ParagraphStyle();
    custom.id = 'custom';
    custom.overrides = {
      fontFamily: 'Old Standard',
      fontSize: 30,
      color: '#112233',
      textDecoration: 'underline',
    };
    const { runs } = resolveContent(
      'englishTraditionalSign',
      1,
      [
        text('a'),
        text('b', { color: '#FF0000' }),
        text('c', { paragraphStyleId: 'custom', fontSize: 40 }),
        text('d', { paragraphStyleId: 'deleted' }),
        name,
        sign,
        note,
      ],
      [...createDefaultParagraphStyles(), custom],
    );
    const added = runs.filter((run) => run.kind === 'text');
    const base = added[0].appearance;
    expect(added[1].appearance).toEqual({ ...base, color: '#FF0000' });
    expect(added[2]).toMatchObject({
      underline: true,
      appearance: {
        fontFamily: 'Old Standard',
        fontSize: 40,
        color: '#112233',
      },
    });
    expect(added[3].appearance).toEqual(base);
  });

  it('shapes added text together with the words beside it', () => {
    const { runs } = resolveContent('arabicOrdinalText', 1, [
      text('a '),
      name,
      text(', '),
      note,
      sign,
    ]);
    const [first, second] = groupInitialMartyriaRuns(runs);
    expect(first.length).toBeGreaterThan(2);
    expect(runs[second[0]].kind).toBe('startingPitch');
  });

  it('gives right-to-left text in a left-to-right line its own direction', () => {
    const psalm = '\u0627\u0644\u0645\u0632\u0645\u0648\u0631';
    const { runs } = resolveContent('englishTraditionalSign', 1, [
      name,
      sign,
      text(` ${psalm}`),
      text('. ', { color: '#ff0000' }),
      note,
    ]);
    const texts = runs.filter((run) => run.kind === 'text').slice(-3);
    expect(texts).toMatchObject([
      { direction: 'rtl', content: { text: psalm } },
      { direction: 'rtl', content: { text: '.' } },
      { direction: 'ltr', content: { text: ' ' } },
    ]);
    // The phrase is drawn as a whole, apart from the space and the note.
    const groups = groupInitialMartyriaRuns(runs).slice(-3);
    expect(groups.map((group) => group.length)).toEqual([2, 1, 1]);
  });

  it('lets the note hang over text on either side', () => {
    const resolution = resolveContent('englishTraditionalSign', 1, [
      name,
      sign,
      text(' ('),
      note,
      text(')'),
    ]);
    const index = resolution.runs.findIndex(
      (run) => run.kind === 'startingPitch',
    );
    const run = resolution.runs[index];
    if (run.kind !== 'startingPitch') {
      throw new Error('The key has no starting pitch');
    }
    expect(getInitialMartyriaNoteGapsOnLeft(resolution, index, run)).toEqual({
      primary: true,
      secondary: true,
    });
    expect(hasTextRightOfStartingNote(resolution, index, run)).toBe(true);
  });
});
