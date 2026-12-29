import { describe, expect, it } from 'vitest';

import {
  BarAutomaticNumbers,
  BarHeight,
  BarLineBreak,
  BarMartyriaPlacement,
  BarRole,
  BarStylePreset,
  createBar,
} from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import {
  AlternateLineElement,
  MartyriaElement,
  NoteElement,
} from '@/models/Element';
import { Footnote } from '@/models/Footnote';
import {
  hydrateNeumeCombination,
  serializeNeumeCombinationNote,
} from '@/models/NeumeCommonCombinations';
import {
  COUNTED_NUMBER,
  MeasureBar,
  MeasureNumber,
  QuantitativeNeume,
} from '@/models/Neumes';
import { PageSetup } from '@/models/PageSetup';
import { Score } from '@/models/Score';

import type { BarList } from './BarEditing';
import { applyBarChanges } from './BarEditing';
import { applyBarSlots } from './BarPass';
import {
  getBarSettlements,
  getNumberBars,
  getNumberBarsInList,
} from './BarSettlement';
import { applyBarStylePreset, parseSourceBarStyle } from './BarStyles';
import {
  fitCopiedFootnote,
  fitCopiedMeasures,
  getCombinationPreview,
} from './CopiedMeasures';
import { getInsertionChanges } from './elementInsertion';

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

const passageOf = (elements: readonly ScoreElement[]): BarList => ({
  elements: [...elements],
  startBar: null,
});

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
    fitCopiedMeasures(passageOf(elements), [], previous, next, end);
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

  it('drops numbers that automatic ones hid where they would be drawn', () => {
    const karas = style(BarStylePreset.Karas);
    const automatic = Object.assign(style(BarStylePreset.Karas), {
      barAutomaticNumbers: BarAutomaticNumbers.MoreThanFour,
    });
    const other = Object.assign(style(BarStylePreset.Karas), {
      barAutomaticNumbers: BarAutomaticNumbers.OtherThanFour,
    });
    const pasted = (previous: PageSetup, next: PageSetup) => {
      const counted = () => {
        const note = new NoteElement();
        note.measureNumber = COUNTED_NUMBER;
        note.measureNumberOffsetX = 1;
        return note;
      };
      const note = counted();
      const line = new AlternateLineElement();
      line.elements = [counted()];
      note.alternateLines = [line];
      const footnote = new Footnote();
      footnote.staff.elements = [counted()];
      const [body] = fitCopiedMeasures(
        passageOf([note]),
        [footnote],
        previous,
        next,
        end,
      );
      return [note, line.elements[0], body.staff.elements[0]].map((element) => {
        const { measureNumber, measureNumberOffsetX } = element as NoteElement;
        return [measureNumber, measureNumberOffsetX];
      });
    };

    expect(pasted(automatic, karas)).toEqual(Array(3).fill([null, null]));
    for (const [previous, next] of [
      [automatic, automatic],
      [automatic, other],
      [karas, automatic],
      [karas, karas],
    ]) {
      expect(pasted(previous, next)).toEqual(
        Array(3).fill([COUNTED_NUMBER, 1]),
      );
    }
  });

  it('drops the start of a measure whose end was not copied', () => {
    expect(paste(neumes(6).slice(0, 4), simonos, simonos)).toBe('x x 3x x');
  });

  it('drops copied subdivisions in Simonos Petras', () => {
    const previous = style(BarStylePreset.Karas);
    const next = style(BarStylePreset.SimonosPetras);
    const subdivision = createBar(BarRole.Subdivision);
    const elements = neumes(6);
    elements[2].barAfter = subdivision;
    const line = new AlternateLineElement();
    line.startBar = subdivision;
    elements[2].alternateLines = [line];
    const footnote = new Footnote();
    footnote.staff.startBar = subdivision;
    const [body] = fitCopiedMeasures(
      passageOf(elements),
      [footnote],
      previous,
      next,
      end,
    );

    expect(elements[2].barAfter).toBeNull();
    expect(line.startBar).toBeNull();
    expect(body.staff.startBar).toBeNull();
    expect(footnote.staff.startBar).toEqual(subdivision);
  });

  it('fits neumes stored before bar styles as from Manual', () => {
    const theseos = createBar(BarRole.Subdivision, {
      glyph: MeasureBar.MeasureBarTheseos,
    });
    const double = createBar(BarRole.MeasureEdge, {
      glyph: MeasureBar.MeasureBarDouble,
    });
    const elements = [new NoteElement(), new NoteElement(), new NoteElement()];
    elements[0].barAfter = theseos;
    elements[1].barAfter = double;
    const footnote = new Footnote();
    footnote.staff.elements = elements.map((note) => note.clone());

    const previous = parseSourceBarStyle(undefined);
    fitCopiedMeasures(passageOf(elements), [], previous, simonos, end);
    const body = fitCopiedFootnote(footnote, previous, simonos);
    for (const fitted of [elements, body.staff.elements]) {
      expect(fitted[0].barAfter).toBeNull();
      expect(fitted[1].barAfter).toEqual({ ...double, glyph: null });
    }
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
      passageOf([copy]),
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

  it('drops saved glyphs from Manual, but not from the source', () => {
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
      passageOf([owner]),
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

  describe('into Manual', () => {
    const { None, Karas, SimonosPetras } = BarStylePreset;
    const { MeasureBarRight, MeasureBarTop } = MeasureBar;
    const edge = () => createBar(BarRole.MeasureEdge);
    const typed = (glyph: MeasureBar) =>
      createBar(BarRole.MeasureEdge, { glyph });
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
      fitCopiedMeasures(
        passageOf(elements),
        footnotes,
        style(preset),
        style(None),
        end,
      );
    const barsOf = (elements: readonly ScoreElement[]) =>
      elements.map(({ barAfter }) => barAfter);

    it('moves a bar to the side of a martyria where it was drawn', () => {
      const after = [note(), new MartyriaElement(), note()];
      after[0].barAfter = edge();
      fit(after, SimonosPetras);
      expect(barsOf(after)).toEqual([null, typed(MeasureBarRight), null]);

      const above = [note(), new MartyriaElement(), note()];
      above[1].barAfter = edge();
      fit(above, Karas);
      expect(above[0].barAfter).toEqual({
        ...typed(MeasureBarTop),
        onMartyria: true,
      });
      expect(above[1].barAfter).toBeNull();
    });

    it('keeps the side of a right-aligned martyria for the target score', () => {
      const { End, Both } = BarLineBreak;
      const paste = (
        index: number,
        source: Partial<PageSetup>,
        barLineBreak: BarLineBreak,
      ) => {
        const martyria = new MartyriaElement();
        martyria.alignRight = true;
        const elements = [note(), martyria, note()];
        elements[index].barAfter = edge();
        fitCopiedMeasures(
          passageOf(elements),
          [],
          Object.assign(style(Karas), {
            barMartyriaIncludesRightAligned: true,
            ...source,
          }),
          Object.assign(style(None), { barLineBreak }),
          end,
        );
        return barsOf(elements).slice(0, 2);
      };
      const half = typed(MeasureBarTop);
      const marked = { ...half, onMartyria: true };
      const after = { barMartyriaPlacement: BarMartyriaPlacement.After };

      expect(paste(0, {}, Both)).toEqual([marked, null]);
      expect(paste(1, { barLineBreak: End }, Both)).toEqual([marked, null]);
      expect(paste(1, { barLineBreak: Both }, End)).toEqual([null, half]);
      // The target score decides where a bar after a martyria is drawn.
      expect(paste(0, after, End)).toEqual([null, half]);
      expect(paste(0, after, Both)).toEqual([half, null]);
      expect(paste(1, after, End)).toEqual([null, half]);
      expect(
        paste(0, { ...after, barMartyriaIncludesRightAligned: false }, End),
      ).toEqual([half, null]);
    });

    it('keeps a bar after a martyria that starts the passage', () => {
      const elements = [new MartyriaElement(), note()];
      elements[0].barAfter = edge();
      fit(elements, Karas);
      expect(elements[0].barAfter).toEqual(typed(MeasureBarTop));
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

    it('keeps the look of bars, whatever the height of the target score', () => {
      const { Full, Half } = BarHeight;
      for (const [source, glyph] of [
        [Full, MeasureBarRight],
        [Half, MeasureBarTop],
      ] as const) {
        for (const target of [Full, Half]) {
          for (const preset of [Karas, SimonosPetras, None]) {
            const elements = [note(), note()];
            // In Manual a bar has a type of its own.
            elements[0].barAfter =
              preset === None ? typed(MeasureBarTop) : edge();
            fitCopiedMeasures(
              passageOf(elements),
              [],
              Object.assign(style(preset), { barHeight: source }),
              Object.assign(style(None), { barHeight: target }),
              end,
            );
            expect(elements[0].barAfter).toEqual(
              typed(preset === None ? MeasureBarTop : glyph),
            );
          }
        }
      }
    });

    it('leaves bars from Manual in place', () => {
      const elements = [note(), new MartyriaElement(), note()];
      elements[1].barAfter = typed(MeasureBarTop);
      fit(elements, None);
      expect(barsOf(elements)).toEqual([null, typed(MeasureBarTop), null]);
    });
  });
});

describe('getCombinationPreview', () => {
  const { None, Karas, SimonosPetras } = BarStylePreset;
  // A measure of three beats, numbered on its first neume, and a neume after it.
  const combination = () => {
    const elements = neumes(4);
    elements.forEach((note) => {
      note.barAfter = null;
      note.measureNumber = null;
    });
    elements[0].measureNumber = COUNTED_NUMBER;
    elements[2].barAfter = createBar(BarRole.MeasureEdge);
    return elements;
  };

  it.each([None, Karas, SimonosPetras])(
    'draws the number that pasting into %s gives',
    (preset) => {
      const elements = combination();
      const preview = getCombinationPreview(
        { elements: elements, barStyle: style(Karas) },
        style(preset),
      );
      expect(preview.map((note) => note.drawnMeasureNumber)).toEqual([
        Three,
        null,
        null,
        null,
      ]);
      expect(elements[0].measureNumber).toBe(COUNTED_NUMBER);
    },
  );

  it.each([None, Karas, SimonosPetras])(
    'draws what a paste into an empty %s score does',
    (preset) => {
      const next = style(preset);
      const drawn = (notes: readonly NoteElement[]) =>
        notes.map((note) => [
          note.drawnMeasureNumber,
          note.drawnMeasureBarLeft,
          note.computedMeasureBarRight,
        ]);
      // A full-height bar before a neume that can have one above it.
      const split = () => {
        const elements = neumes(5);
        elements.forEach((note) => {
          note.barAfter = null;
          note.measureNumber = null;
        });
        elements[0].barAfter = createBar(BarRole.MeasureEdge, {
          glyph: MeasureBar.MeasureBarRight,
        });
        elements[1].quantitativeNeume = QuantitativeNeume.RunningElaphron;
        elements[1].measureNumber = Three;
        return elements;
      };

      const score = new Score();
      score.pageSetup = next;
      const { staff } = score;
      const pasted = split();
      fitCopiedMeasures(passageOf(pasted), [], style(None), next, {
        destination: staff,
        index: 0,
        beforeBar: false,
      });
      applyBarChanges(getInsertionChanges(staff, 0, pasted, next));
      staff.elements = pasted;
      applyBarChanges(getBarSettlements(score));
      applyBarChanges(getNumberBars(score));
      applyBarSlots(pasted, next);

      const preview = drawn(
        getCombinationPreview(
          { elements: split(), barStyle: style(None) },
          next,
        ),
      );
      expect(preview).toEqual(drawn(pasted));
      expect(preview[1][0]).toBe(preset === Karas ? MeasureNumber.Four : Three);
      expect(preview[1][1]).toBe(
        preset === None
          ? MeasureBar.MeasureBarRight
          : MeasureBar.MeasureBarTopAbove,
      );
    },
  );

  it.each([None, Karas, SimonosPetras])(
    'draws the bar before an older combination as a paste into %s does',
    (preset) => {
      const payloads = [new NoteElement(), new NoteElement()].map(
        serializeNeumeCombinationNote,
      );
      payloads[0].measureBarLeft = MeasureBar.MeasureBarRight;
      const older = {
        ...hydrateNeumeCombination(payloads),
        barStyle: parseSourceBarStyle(undefined),
      };

      const preview = getCombinationPreview(older, style(preset));
      // Only a score in Manual gets it.
      expect(preview[0].drawnMeasureBarLeft).toBe(
        preset === None ? MeasureBar.MeasureBarRight : null,
      );
    },
  );

  it('draws no numbers where they are automatic', () => {
    const automatic = Object.assign(style(Karas), {
      barAutomaticNumbers: BarAutomaticNumbers.OtherThanFour,
    });
    const preview = getCombinationPreview(
      { elements: combination(), barStyle: style(Karas) },
      automatic,
    );
    expect(preview.every((note) => note.drawnMeasureNumber === null)).toBe(
      true,
    );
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
