import { describe, expect, it } from 'vitest';

import { BarRole, BarStylePreset, createBar } from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import {
  DropCapElement,
  MartyriaElement,
  MeasureBreak,
  ModeKeyElement,
  NoteElement,
  TempoElement,
} from '@/models/Element';
import { QuantitativeNeume, TimeNeume } from '@/models/Neumes';
import { PageSetup } from '@/models/PageSetup';

import { applyBarSlots, getBarGeneration } from './BarPass';
import { applyBarStylePreset } from './BarStyles';

function createNote(token: string) {
  const note = new NoteElement();
  note.quantitativeNeume = token.startsWith('H')
    ? QuantitativeNeume.Hyporoe
    : QuantitativeNeume.Ison;
  if (token === 'X') {
    note.timeNeume = TimeNeume.Klasma_Top;
  } else if (token === 'H|') {
    note.barInside = createBar(BarRole.MeasureEdge);
  }
  return note;
}

/**
 * Elements written as tokens: x is a beat, X two (a held neume), H two with a
 * split point and H| with a bar there, m a martyria, t a tempo, D a drop cap, K
 * a mode key, | a bar, : a subdivision, [ the start of a marked measure.
 */
function read(pattern: string) {
  const elements: ScoreElement[] = [];
  for (const token of pattern.split(' ')) {
    if (token === '|' || token === ':') {
      elements.at(-1)!.barAfter = createBar(
        token === '|' ? BarRole.MeasureEdge : BarRole.Subdivision,
      );
    } else if (token === '[') {
      elements.at(-1)!.barAfter = createBar(BarRole.MeasureEdge, {
        startsMeasure: true,
        startOnly: true,
      });
    } else if (token === 'm') {
      elements.push(new MartyriaElement());
    } else if (token === 't') {
      elements.push(new TempoElement());
    } else if (token === 'D') {
      elements.push(new DropCapElement());
    } else if (token === 'K') {
      elements.push(new ModeKeyElement());
    } else {
      elements.push(createNote(token));
    }
  }
  return elements;
}

function createStyle(preset: BarStylePreset) {
  const style = new PageSetup();
  applyBarStylePreset(style, preset);
  return style;
}

const symbols = {
  [MeasureBreak.None]: '/',
  [MeasureBreak.Division]: ':',
  [MeasureBreak.Split]: '-',
};

/** For each element, where in a measure a line break after it falls. */
const show = (elements: readonly ScoreElement[]) =>
  elements.map((element) => symbols[element.measureBreak]).join('');

function mark(pattern: string, preset: BarStylePreset) {
  const elements = read(pattern);
  applyBarSlots(elements, createStyle(preset));
  return show(elements);
}

describe('where in a measure line breaks fall', () => {
  it.each([
    ['at bars', 'x x x x | x x x |', '---/--/'],
    ['at subdivisions', 'x x : x x x |', '-:--/'],
    ['at the start of a section', 'x x | x x K x x |', '-/-//-/'],
    // The first and last measures have no bar on one side.
    ['at the ends', 'x x | x x', '-/-/'],
    [
      'on both sides of a martyria with a bar before it',
      'x x | m x x |',
      '-//-/',
    ],
    [
      'on both sides of a martyria with a bar after it',
      'x x m | x x |',
      '-//-/',
    ],
    ['after a martyria inside a measure', 'x x m x x |', '--:-/'],
    ['after a martyria before a pickup', 'x x x m x |', '---:/'],
    ['at a subdivision beside a martyria', 'x x m : x x |', '-::-/'],
    ['after a tempo at a bar', 'x x | t x x |', '-//-/'],
    ['after a tempo at a subdivision', 'x x : t x x |', '-::-/'],
    ['on both sides of a tempo inside a measure', 'x x t x x |', '----/'],
    ['after a drop cap', 'D x x |', '/-/'],
    // The bar is at the split point, so breaks on both sides are inside one of
    // the measures.
    ['beside a neume with a bar inside', 'x H| x |', '--/'],
  ])('%s in Karas', (_, pattern, expected) => {
    expect(mark(pattern, BarStylePreset.Karas)).toBe(expected);
  });

  it('is not known in a measure over 12 beats', () => {
    const notes = (count: number) => Array(count).fill('x').join(' ');

    expect(mark(`${notes(12)} |`, BarStylePreset.Karas)).toBe(
      `${'-'.repeat(11)}/`,
    );
    expect(mark(`${notes(13)} |`, BarStylePreset.Karas)).toBe('/'.repeat(13));
  });

  it.each([
    ['every two beats of unmarked music', 'x x x x x x', '-/-/-/'],
    ['around a neume held over a bar', 'x X x x x', '--/-/'],
    ['around a marked measure', 'x x [ x x x | x x', '-/--/-/'],
    ['where bars restart the count', 'x x x | x x', '-//-/'],
    ['after a martyria inside a measure', 'x x x m x', '-/-:/'],
  ])('%s in Simonos Petras', (_, pattern, expected) => {
    expect(mark(pattern, BarStylePreset.SimonosPetras)).toBe(expected);
  });

  it.each([
    ['at a bar', 'x H| x |', BarStylePreset.Karas, [1]],
    ['at a bar in the last neume', 'x x H|', BarStylePreset.Karas, [2]],
    [
      'where the measure ends with the neume',
      'x H| | x x |',
      BarStylePreset.Karas,
      [1],
    ],
    [
      'where nothing marks the measure',
      'x H x x x',
      BarStylePreset.SimonosPetras,
      [1],
    ],
    ['not at bars after neumes', 'x H | x x |', BarStylePreset.Karas, []],
    ['not in Bars Only', 'x H| x |', BarStylePreset.None, []],
  ])('marks a neume that a measure starts inside: %s', (...args) => {
    const [, pattern, preset, expected] = args;
    const elements = read(pattern);
    applyBarSlots(elements, createStyle(preset));

    expect(
      elements.flatMap((element, i) => (element.startsMeasureInside ? i : [])),
    ).toEqual(expected);
  });

  it('is in no measure in Bars Only', () => {
    expect(mark('x x x x | x x : x m t x |', BarStylePreset.None)).toBe(
      '//////////',
    );
  });

  it('is cleared when the style becomes Bars Only', () => {
    const elements = read('x x x x |');
    applyBarSlots(elements, createStyle(BarStylePreset.Karas));
    const changed = new Set<ScoreElement>();
    applyBarSlots(
      elements,
      createStyle(BarStylePreset.None),
      undefined,
      null,
      changed,
    );

    expect(show(elements)).toBe('////');
    expect(changed.has(elements[1])).toBe(true);
  });

  it('is reported where an edit moves the measures after it', () => {
    const style = createStyle(BarStylePreset.SimonosPetras);
    const elements = read('x x x x x x x x');
    applyBarSlots(elements, style);
    const generation = getBarGeneration(elements)!;
    const later = elements.slice(1);

    const inserted = createNote('x');
    elements.splice(1, 0, inserted);
    const breakChanges = new Set<ScoreElement>();
    const redrawn = applyBarSlots(
      elements,
      style,
      { generation, objects: [inserted] },
      null,
      breakChanges,
    );

    expect(show(elements)).toBe('-/-/-/-//');
    // No bar is drawn on any of them. The last ends the music either way.
    expect(redrawn.size).toBe(0);
    expect(later.map((element) => breakChanges.has(element))).toEqual([
      ...Array(6).fill(true),
      false,
    ]);
  });
});
