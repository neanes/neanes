import { describe, expect, it } from 'vitest';

import { BarRole, BarStylePreset, createBar } from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import {
  AlternateLineElement,
  MartyriaElement,
  NoteElement,
} from '@/models/Element';
import { Footnote } from '@/models/Footnote';
import { MeasureBar, MeasureNumber, QuantitativeNeume } from '@/models/Neumes';
import { PageSetup } from '@/models/PageSetup';

import { applyBarChanges } from './BarEditing';
import { getNumberBarsInList } from './BarSettlement';
import { applyBarStylePreset } from './BarStyles';
import { fitCopiedFootnote, fitCopiedMeasures } from './CopiedMeasures';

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

  it('writes counted numbers as the counts of the passage', () => {
    const score = () => {
      const elements = neumes(6);
      // Measures of 3 and 3 beats; the number is on the second's last neume.
      elements.forEach((note) => {
        note.barAfter = null;
        note.measureNumber = null;
      });
      elements[2].barAfter = createBar(BarRole.MeasureEdge);
      elements[5].barAfter = createBar(BarRole.MeasureEdge);
      elements[5].measureNumber = MeasureNumber.Two;
      return elements;
    };
    const numbers = (next: BarStylePreset) => {
      const elements = score();
      paste(elements, style(BarStylePreset.Karas), style(next));
      return elements.map((note) => note.measureNumber);
    };

    expect(numbers(BarStylePreset.SimonosPetras)).toEqual([
      null,
      null,
      null,
      Three,
      null,
      null,
    ]);
    expect(numbers(BarStylePreset.None)[5]).toBe(Three);
    expect(numbers(BarStylePreset.Karas)[5]).toBe(MeasureNumber.Two);
  });

  it('drops the start of a measure whose end was not copied', () => {
    expect(paste(neumes(6).slice(0, 4), simonos, simonos)).toBe('x x 3x x');
  });

  it.each([BarStylePreset.NotPrinted, BarStylePreset.SimonosPetras])(
    'drops copied subdivisions in %s with marked or numbered measures',
    (preset) => {
      const previous = style(BarStylePreset.Karas);
      const next = style(preset);
      const subdivision = createBar(BarRole.Subdivision);
      const elements = neumes(6);
      elements[2].barAfter = subdivision;
      const line = new AlternateLineElement();
      line.startBar = subdivision;
      elements[2].alternateLines = [line];
      const footnote = new Footnote();
      footnote.staff.startBar = subdivision;
      const [body] = fitCopiedMeasures(
        elements,
        [footnote],
        previous,
        next,
        end,
      );

      expect(elements[2].barAfter).toBeNull();
      expect(line.startBar).toBeNull();
      expect(body.staff.startBar).toBeNull();
      expect(footnote.staff.startBar).toEqual(subdivision);
    },
  );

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

  it('drops saved glyphs from Bars Only, but not from the source', () => {
    const double = createBar(BarRole.MeasureEdge, {
      glyph: MeasureBar.MeasureBarDouble,
      offsetX: 1,
    });
    const plain = { ...double, glyph: null };
    const line = new AlternateLineElement();
    line.elements = [new NoteElement()];
    line.elements[0].barAfter = double;
    const owner = new NoteElement();
    owner.alternateLines = [line];
    owner.barAfter = double;
    const footnote = new Footnote();
    footnote.staff.elements = [new NoteElement()];
    footnote.staff.elements[0].barAfter = double;

    const [body] = fitCopiedMeasures(
      [owner],
      [footnote],
      style(BarStylePreset.None),
      style(BarStylePreset.Karas),
      end,
    );

    expect(owner.barAfter).toEqual(plain);
    expect(line.elements[0].barAfter).toEqual(plain);
    expect(body.staff.elements[0].barAfter).toEqual(plain);
    expect(footnote.staff.elements[0].barAfter).toEqual(double);
  });

  describe('into Bars Only', () => {
    const { None, Karas, SimonosPetras, NotPrinted } = BarStylePreset;
    const edge = () => createBar(BarRole.MeasureEdge);
    const note = () => {
      const element = new NoteElement();
      element.quantitativeNeume = QuantitativeNeume.Ison;
      return element;
    };
    const fit = (
      elements: ScoreElement[],
      preset: BarStylePreset,
      footnotes: Footnote[] = [],
    ) =>
      fitCopiedMeasures(elements, footnotes, style(preset), style(None), end);
    const barsOf = (elements: readonly ScoreElement[]) =>
      elements.map(({ barAfter }) => barAfter);

    it('moves a bar to the side of a martyria where it was drawn', () => {
      const after = [note(), new MartyriaElement(), note()];
      after[0].barAfter = edge();
      fit(after, SimonosPetras);
      expect(barsOf(after)).toEqual([null, edge(), null]);

      const above = [note(), new MartyriaElement(), note()];
      above[1].barAfter = edge();
      fit(above, Karas);
      expect(above[0].barAfter).toEqual(edge());
      expect(above[1].barAfter).toBeNull();
    });

    it('keeps a bar after a martyria that starts the passage', () => {
      const elements = [new MartyriaElement(), note()];
      elements[0].barAfter = edge();
      fit(elements, Karas);
      expect(elements[0].barAfter).toEqual(edge());
    });

    it('saves the double bars of a subdivided measure', () => {
      const elements = [note(), note(), note(), note()];
      elements[1].barAfter = createBar(BarRole.Subdivision);
      elements[3].barAfter = edge();
      fit(elements, Karas);
      expect(elements[3].barAfter?.glyph).toBe(
        MeasureBar.MeasureBarShortDouble,
      );
    });

    it('moves bars to the start bars of footnotes and alternate lines', () => {
      const body = () => {
        const elements = [new MartyriaElement(), note()];
        elements[0].barAfter = edge();
        return elements;
      };
      const owner = note();
      const line = new AlternateLineElement();
      line.elements = body() as AlternateLineElement['elements'];
      owner.alternateLines = [line];
      const footnote = new Footnote();
      footnote.staff.elements = body();

      const [changed] = fit([owner], Karas, [footnote]);

      for (const list of [line, changed.staff]) {
        expect(list.startBar?.role).toBe(BarRole.MeasureEdge);
        expect(list.elements[0].barAfter).toBeNull();
      }
      expect(footnote.staff.startBar).toBeNull();
      expect(footnote.staff.elements[0].barAfter).toEqual(edge());
    });

    it('leaves bars from Bars Only and Not Printed as they are', () => {
      for (const preset of [None, NotPrinted]) {
        const elements = [note(), new MartyriaElement(), note()];
        elements[1].barAfter = edge();
        fit(elements, preset);
        expect(barsOf(elements)).toEqual([null, edge(), null]);
      }
    });
  });
});

describe('fitCopiedFootnote', () => {
  const footnoteText = (footnote: Footnote) =>
    textOf(footnote.staff.elements as NoteElement[]);

  it('fits a footnote pasted on its own as a footnote of a passage', () => {
    const footnote = new Footnote();
    footnote.staff.elements = neumes(6);
    const previous = style(BarStylePreset.SimonosPetras, false);

    const body = fitCopiedFootnote(
      footnote,
      previous,
      style(BarStylePreset.None),
    );

    expect(body.id).toBe(footnote.id);
    expect(footnoteText(body)).toBe('x x^ x x x| x');
    expect(footnoteText(footnote)).toBe('x x^ 3x x x| x');
  });

  it('returns the footnote unchanged from the same style', () => {
    const footnote = new Footnote();
    footnote.staff.elements = neumes(6);
    const simonos = style(BarStylePreset.SimonosPetras);

    expect(fitCopiedFootnote(footnote, simonos, simonos)).toBe(footnote);
  });
});
