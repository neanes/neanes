import { describe, expect, it } from 'vitest';

import { BarStylePreset } from '@/models/Bar';
import { AlternateLineElement, NoteElement } from '@/models/Element';
import { Footnote } from '@/models/Footnote';
import { MeasureNumber, QuantitativeNeume } from '@/models/Neumes';
import { PageSetup } from '@/models/PageSetup';

import { applyBarChanges } from './BarEditing';
import { applyBarStylePreset } from './BarStyles';
import { fitCopiedMeasures } from './CopiedMeasures';
import { getNumberBarsInList } from './LegacyBars';

const { Three } = MeasureNumber;

function style(preset: BarStylePreset, barPrintBeatNumbers = true) {
  const pageSetup = new PageSetup();
  applyBarStylePreset(pageSetup, preset);
  pageSetup.barPrintBeatNumbers = barPrintBeatNumbers;
  return pageSetup;
}

/** Neumes of a beat each, the third starting a measure of three beats. */
function neumes(count: number) {
  const elements = Array.from({ length: count }, () => {
    const note = new NoteElement();
    note.quantitativeNeume = QuantitativeNeume.Ison;
    return note;
  });
  elements[2].measureNumber = Three;
  applyBarChanges(
    getNumberBarsInList(
      { elements, startBar: null },
      style(BarStylePreset.SimonosPetras),
    ),
  );
  return elements;
}

const textOf = (elements: readonly NoteElement[]) =>
  elements
    .map(
      ({ measureNumber, barAfter }) =>
        (measureNumber === null ? '' : '3') +
        'x' +
        (barAfter === null ? '' : barAfter.startsMeasure ? '^' : '|'),
    )
    .join(' ');

describe('fitCopiedMeasures', () => {
  const simonos = style(BarStylePreset.SimonosPetras);
  const hidden = style(BarStylePreset.SimonosPetras, false);
  const end = {
    destination: { elements: [], startBar: null },
    index: 0,
    beforeBar: false,
  };
  const paste = (
    elements: NoteElement[],
    previous: PageSetup,
    next: PageSetup,
  ) => {
    fitCopiedMeasures(elements, [], previous, next, end);
    return textOf(elements);
  };

  it('keeps the bars and number of a whole measure in every printed style', () => {
    const karas = style(BarStylePreset.Karas);
    const none = style(BarStylePreset.None);
    expect(paste(neumes(6), simonos, karas)).toBe('x x^ 3x x x| x');
    expect(paste(neumes(6), simonos, none)).toBe('x x^ 3x x x| x');
    expect(paste(neumes(6), hidden, simonos)).toBe('x x^ 3x x x| x');
  });

  it('drops hidden numbers where they would be drawn', () => {
    const none = style(BarStylePreset.None);
    expect(paste(neumes(6), hidden, none)).toBe('x x^ x x x| x');
  });

  it('drops the start of a measure whose end was not copied', () => {
    expect(paste(neumes(6).slice(0, 4), simonos, simonos)).toBe('x x 3x x');
  });

  it('does the same in alternate lines and footnotes, without changing the originals', () => {
    const note = new NoteElement();
    const line = new AlternateLineElement();
    line.elements = neumes(6);
    note.alternateLines = [line];
    const footnote = new Footnote();
    footnote.staff.elements = neumes(6);

    const copy = note.clone();
    const [body] = fitCopiedMeasures(
      [copy],
      [footnote],
      hidden,
      style(BarStylePreset.None),
      end,
    );

    const lineText = textOf(copy.alternateLines[0].elements as NoteElement[]);
    expect(lineText).toBe('x x^ x x x| x');
    expect(body.id).toBe(footnote.id);
    expect(textOf(body.staff.elements as NoteElement[])).toBe('x x^ x x x| x');
    expect(textOf(line.elements as NoteElement[])).toBe('x x^ 3x x x| x');
    expect(textOf(footnote.staff.elements as NoteElement[])).toBe(
      'x x^ 3x x x| x',
    );
  });
});
