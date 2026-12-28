import { describe, expect, it } from 'vitest';

import {
  BarHeight,
  BarMeasureSides,
  BarRole,
  BarStylePreset,
  createBar,
} from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import {
  AlternateLineElement,
  NoteElement,
  TextBoxElement,
} from '@/models/Element';
import { MeasureBar, MeasureNumber, QuantitativeNeume } from '@/models/Neumes';
import { PageSetup } from '@/models/PageSetup';

import { applyBarSlots } from './BarPass';
import { deriveMeasures } from './MeasureDerivation';
import type { MeasureNumberStyle } from './MeasureNumbers';
import {
  getCountedMeasureNumbers,
  getDrawnMeasureNumbers,
  getMeasureNumberMovesForRemoval,
  getNextMeasureNumber,
} from './MeasureNumbers';

function n(spec: { bar?: boolean; number?: MeasureNumber } = {}) {
  const note = new NoteElement();
  note.quantitativeNeume = QuantitativeNeume.Ison;
  note.barAfter = spec.bar ? createBar(BarRole.MeasureEdge) : null;
  note.measureNumber = spec.number ?? null;
  return note;
}

function sectionMarker() {
  const marker = new TextBoxElement();
  marker.runningMarkerRole = 'section';
  marker.content = 'Section';
  return marker;
}

function pageSetup(overrides: Partial<PageSetup>) {
  return Object.assign(new PageSetup(), overrides);
}

const SIMONOS_PETRAS = {
  barStylePreset: BarStylePreset.SimonosPetras,
  barPrintBeatNumbers: true,
};

const KARAS = {
  barStylePreset: BarStylePreset.Karas,
  barPrintBeatNumbers: true,
};

const NONE = {
  barStylePreset: BarStylePreset.None,
  barPrintBeatNumbers: true,
};

function drawn(elements: ScoreElement[], style: MeasureNumberStyle) {
  elements.forEach((element, index) => (element.index = index));
  const numbers = getDrawnMeasureNumbers(
    elements,
    deriveMeasures({ elements, startBar: null }, style),
    style,
  );
  return elements.map((element) =>
    element instanceof NoteElement ? (numbers.get(element) ?? null) : null,
  );
}

describe('getNextMeasureNumber', () => {
  const { Four, Nine, Ten, Eleven, Twelve } = MeasureNumber;

  it('steps through the numbers of a key', () => {
    const key = [Ten, Eleven, Twelve];
    expect(getNextMeasureNumber(null, key)).toBe(Ten);
    expect(getNextMeasureNumber(Four, key)).toBe(Ten);
    expect(getNextMeasureNumber(Ten, key)).toBe(Eleven);
    expect(getNextMeasureNumber(Eleven, key)).toBe(Twelve);
    // Choosing the current number removes it.
    expect(getNextMeasureNumber(Twelve, key)).toBe(Twelve);
  });

  it('always gives the number of a key with one', () => {
    expect(getNextMeasureNumber(null, [Nine])).toBe(Nine);
    expect(getNextMeasureNumber(Ten, [Nine])).toBe(Nine);
    expect(getNextMeasureNumber(Nine, [Nine])).toBe(Nine);
  });
});

describe('getDrawnMeasureNumbers', () => {
  const typed = () => [
    n(),
    n({ number: MeasureNumber.Three }),
    n(),
    n({ bar: true }),
  ];

  it('draws typed numbers in the Simonos Petras style', () => {
    expect(drawn(typed(), SIMONOS_PETRAS)).toEqual([
      null,
      MeasureNumber.Three,
      null,
      null,
    ]);
  });

  it('draws no typed numbers without "Print beat numbers"', () => {
    const hidden = { barPrintBeatNumbers: false };
    expect(drawn(typed(), { ...SIMONOS_PETRAS, ...hidden })).toEqual([
      null,
      null,
      null,
      null,
    ]);
    // The option is only for styles where numbers start measures.
    expect(drawn(typed(), { ...NONE, ...hidden })).toEqual([
      null,
      MeasureNumber.Three,
      null,
      null,
    ]);
  });

  it('draws typed numbers as marks with the None style', () => {
    expect(drawn(typed(), NONE)).toEqual([
      null,
      MeasureNumber.Three,
      null,
      null,
    ]);
  });

  it.each([
    [9, MeasureNumber.Nine],
    [10, MeasureNumber.Ten],
    [11, MeasureNumber.Eleven],
    [12, MeasureNumber.Twelve],
    [13, null],
  ])('draws the count of a measure of %i beats', (beats, number) => {
    const elements = Array.from({ length: beats }, () => n());
    elements[0].measureNumber = MeasureNumber.Two;
    elements[beats - 1].barAfter = createBar(BarRole.MeasureEdge);

    expect(drawn(elements, KARAS)[0]).toBe(number);
  });

  it('draws the counted beats for typed numbers only', () => {
    const elements = [
      n(),
      n({ bar: true }),
      n(),
      n({ number: MeasureNumber.Seven }),
      n(),
      n({ bar: true }),
      n({ number: MeasureNumber.Two, bar: true }),
      n({ number: MeasureNumber.Five }),
      n(),
    ];

    // The 7 sits mid-measure and draws its measure's 4 beats; the 2 is in a
    // single-beat measure, which has no number; the 5 is in an open measure
    // and draws its 2 beats so far.
    expect(drawn(elements, KARAS)).toEqual([
      null,
      null,
      null,
      MeasureNumber.Four,
      null,
      null,
      null,
      MeasureNumber.Two,
      null,
    ]);
  });
});

describe('getCountedMeasureNumbers', () => {
  const NUMBERED_ONLY = { barStylePreset: BarStylePreset.SimonosPetras };

  function karasScore() {
    const alternate = new AlternateLineElement();
    alternate.elements = [
      n({ number: MeasureNumber.Two }),
      n(),
      n({ bar: true }),
    ];
    const elements = [
      n({ number: MeasureNumber.Four }),
      n({ bar: true }),
      n({ number: MeasureNumber.Three }),
      n(),
      n({ bar: true }),
      n({ number: MeasureNumber.Two, bar: true }),
    ];
    elements[3].alternateLines = [alternate];
    return { elements, alternate };
  }

  // The changes as [note, number] pairs.
  function pairs(changes: ReturnType<typeof getCountedMeasureNumbers>) {
    return changes.map(({ note, measureNumber }) => [note, measureNumber]);
  }

  it('writes each counted number onto its neume when counting stops', () => {
    const { elements, alternate } = karasScore();

    // The 4 draws 2 and the alternate line's 2 draws 3; the 3 is right; the
    // last 2 draws nothing (a single beat) and is removed.
    const expected = [
      [elements[0], MeasureNumber.Two],
      [elements[5], null],
      [alternate.elements[0], MeasureNumber.Three],
    ];
    expect(
      pairs(
        getCountedMeasureNumbers(
          { elements, startBar: null },
          KARAS,
          NUMBERED_ONLY,
        ),
      ),
    ).toEqual(expected);
    expect(
      pairs(
        getCountedMeasureNumbers({ elements, startBar: null }, KARAS, NONE),
      ),
    ).toEqual(expected);
  });

  // Lays out `elements` in each style and compares the drawn numbers and
  // the measures.
  function layout(elements: ScoreElement[], style: MeasureNumberStyle) {
    elements.forEach((element, index) => (element.index = index));
    const derivation = deriveMeasures({ elements, startBar: null }, style);
    return {
      numbers: drawn(elements, style),
      measures: derivation.measures.map(({ start, end, beats }) => ({
        start: start.index,
        end: end.index,
        beats,
      })),
    };
  }

  function apply(changes: ReturnType<typeof getCountedMeasureNumbers>) {
    for (const { note, measureNumber } of changes) {
      note.measureNumber = measureNumber;
    }
  }

  it('moves numbers to the start of their measure where they start measures', () => {
    const elements = [
      n(),
      n({ number: MeasureNumber.Seven }),
      n({ number: MeasureNumber.Two }),
      n({ bar: true }),
      n(),
      n({ bar: true }),
    ];

    // The 7 and 2 sit mid-measure in a 4-beat measure: one 4 goes on its
    // first neume and the rest are removed.
    const changes = getCountedMeasureNumbers(
      { elements, startBar: null },
      KARAS,
      SIMONOS_PETRAS,
    );
    expect(pairs(changes)).toEqual([
      [elements[0], MeasureNumber.Four],
      [elements[1], null],
      [elements[2], null],
    ]);
    apply(changes);

    const after = layout(elements, SIMONOS_PETRAS);
    expect(after.numbers).toEqual([
      MeasureNumber.Four,
      null,
      null,
      null,
      null,
      null,
    ]);
    expect(after.measures).toEqual([{ start: -1, end: 3, beats: 4 }]);
  });

  it('puts the number of a measure starting inside a neume on that neume', () => {
    const elements = [
      n(),
      n(),
      n(),
      n({ number: MeasureNumber.Four }),
      n({ bar: true }),
    ];
    elements[1].quantitativeNeume = QuantitativeNeume.RunningElaphron;
    elements[1].barInside = createBar(BarRole.MeasureEdge);
    const counted = layout(elements, KARAS);

    expect(counted.measures[1].start).toBe(1);
    expect(counted.numbers[3]).not.toBeNull();
    const changes = getCountedMeasureNumbers(
      { elements, startBar: null },
      KARAS,
      SIMONOS_PETRAS,
    );
    expect(pairs(changes)).toEqual([
      [elements[1], counted.numbers[3]],
      [elements[3], null],
    ]);
    apply(changes);
    expect(layout(elements, SIMONOS_PETRAS).numbers).toEqual([
      null,
      counted.numbers[3],
      null,
      null,
      null,
    ]);
  });

  it('keeps a mid-measure number in place with the None style', () => {
    const elements = [
      n(),
      n({ number: MeasureNumber.Seven }),
      n({ bar: true }),
    ];

    expect(
      pairs(
        getCountedMeasureNumbers({ elements, startBar: null }, KARAS, NONE),
      ),
    ).toEqual([[elements[1], MeasureNumber.Three]]);
  });

  it('removes typed numbers that draw nothing while counted', () => {
    // A section without bars has no measures, so its number draws nothing.
    const score = () => [n(), n({ number: MeasureNumber.Three }), n()];

    for (const next of [SIMONOS_PETRAS, NONE]) {
      const elements = score();
      apply(
        getCountedMeasureNumbers({ elements, startBar: null }, KARAS, next),
      );
      expect(layout(elements, next)).toEqual({
        numbers: [null, null, null],
        measures: [],
      });
    }
  });

  it('keeps offsets only on a number that stays on its neume', () => {
    const score = (first?: MeasureNumber) => {
      const elements = [
        n({ number: first }),
        n({ number: MeasureNumber.Seven }),
        n({ bar: true }),
      ];
      elements[0].measureNumberOffsetX = 3;
      elements[1].measureNumberOffsetX = 5;
      return elements;
    };
    const change = (elements: NoteElement[]) =>
      getCountedMeasureNumbers(
        { elements, startBar: null },
        KARAS,
        SIMONOS_PETRAS,
      ).map(({ note, measureNumber, offsetX }) => [
        note.index,
        measureNumber,
        offsetX,
      ]);

    expect(change(score())).toEqual([
      [0, MeasureNumber.Three, null],
      [1, null, null],
    ]);
    expect(change(score(MeasureNumber.Two))).toEqual([
      [0, MeasureNumber.Three, 3],
      [1, null, null],
    ]);
  });

  it('changes nothing while numbers stay counted or were typed', () => {
    const { elements } = karasScore();

    expect(
      getCountedMeasureNumbers({ elements, startBar: null }, KARAS, KARAS),
    ).toEqual([]);
    expect(
      getCountedMeasureNumbers(
        { elements, startBar: null },
        SIMONOS_PETRAS,
        NONE,
      ),
    ).toEqual([]);
  });
});

describe('bars on both sides of a typed measure', () => {
  it('draws a bar at the start of a typed measure', () => {
    const elements = [
      n(),
      n(),
      n({ number: MeasureNumber.Three }),
      n(),
      n({ bar: true }),
      n(),
    ];
    elements[1].barAfter = createBar(BarRole.MeasureEdge, {
      startsMeasure: true,
      startOnly: true,
    });
    const style = pageSetup({
      ...SIMONOS_PETRAS,
      barHeight: BarHeight.Full,
      barMeasureSides: BarMeasureSides.Both,
    });

    applyBarSlots(elements, style);

    expect(elements.map((note) => note.measureBarLeft)).toEqual([
      null,
      null,
      MeasureBar.MeasureBarRight,
      null,
      null,
      MeasureBar.MeasureBarRight,
    ]);
    expect(elements[2].computedMeasureNumber).toBe(MeasureNumber.Three);

    applyBarSlots(
      elements,
      pageSetup({ ...style, barMeasureSides: BarMeasureSides.End }),
    );

    expect(elements[2].measureBarLeft).toBeNull();
  });

  it('reports notes whose drawn number changed', () => {
    const elements = [n(), n(), n({ bar: true })];
    applyBarSlots(elements, pageSetup(KARAS));

    elements[1].measureNumber = MeasureNumber.Two;
    const changed = applyBarSlots(elements, pageSetup(KARAS));

    expect([...changed]).toEqual([elements[1]]);
    expect(elements[1].drawnMeasureNumber).toBe(MeasureNumber.Three);
  });

  it('marks counted numbers that have no count to draw or no measure', () => {
    const elements = [
      n({ number: MeasureNumber.Two }),
      n({ number: MeasureNumber.Two, bar: true }),
      n({ number: MeasureNumber.Two, bar: true }),
      n({ bar: true }),
    ];
    const marked = () => elements.map((note) => note.needsMeasureNumber);

    applyBarSlots(elements, pageSetup(KARAS));
    expect(marked()).toEqual([false, false, true, false]);

    elements.forEach((note) => (note.barAfter = null));
    applyBarSlots(elements, pageSetup(KARAS));
    expect(marked()).toEqual([true, true, true, false]);
  });

  it('draws the typed number of a note outside a staff', () => {
    expect(n({ number: MeasureNumber.Four }).drawnMeasureNumber).toBe(
      MeasureNumber.Four,
    );
  });
});

describe('getMeasureNumberMovesForRemoval', () => {
  it('moves the number of a measure that starts inside its neume', () => {
    const elements = [n(), n({ number: MeasureNumber.Three }), n(), n()];
    elements[1].quantitativeNeume = QuantitativeNeume.RunningElaphron;
    elements[1].barInside = createBar(BarRole.MeasureEdge);
    const moves = () =>
      getMeasureNumberMovesForRemoval(
        elements,
        new Set([elements[1]]),
        SIMONOS_PETRAS,
      ).map(({ note }) => note);

    expect(moves()).toEqual([elements[2]]);

    // The measure ends inside the next neume, which starts another.
    elements[2].quantitativeNeume = QuantitativeNeume.RunningElaphron;
    elements[2].barInside = createBar(BarRole.MeasureEdge);
    expect(moves()).toEqual([]);
  });

  it('moves a number to the next surviving neume with its offsets', () => {
    const elements = [n(), n({ number: MeasureNumber.Three }), n(), n()];
    elements[1].measureNumberOffsetX = 0.5;

    expect(
      getMeasureNumberMovesForRemoval(
        elements,
        new Set([elements[1], elements[2]]),
        SIMONOS_PETRAS,
      ),
    ).toEqual([
      {
        note: elements[3],
        measureNumber: MeasureNumber.Three,
        offsetX: 0.5,
        offsetY: null,
      },
    ]);
  });

  it('drops the number when its measure is removed up to its bar', () => {
    const elements = [
      n({ bar: true }),
      n({ number: MeasureNumber.Two }),
      n({ bar: true }),
      n(),
    ];

    expect(
      getMeasureNumberMovesForRemoval(
        elements,
        new Set([elements[1], elements[2]]),
        SIMONOS_PETRAS,
      ),
    ).toEqual([]);
    expect(
      getMeasureNumberMovesForRemoval(
        elements,
        new Set([elements[1]]),
        SIMONOS_PETRAS,
      ),
    ).toEqual([
      {
        note: elements[2],
        measureNumber: MeasureNumber.Two,
        offsetX: null,
        offsetY: null,
      },
    ]);
  });

  it('drops the number when the next neume has one or none follows', () => {
    const elements = [
      n({ number: MeasureNumber.Three }),
      n({ number: MeasureNumber.Four }),
      n({ number: MeasureNumber.Three }),
    ];

    expect(
      getMeasureNumberMovesForRemoval(
        elements,
        new Set([elements[0], elements[2]]),
        SIMONOS_PETRAS,
      ),
    ).toEqual([]);
  });

  it('does not move a number past a section marker', () => {
    const elements = [n({ number: MeasureNumber.Three }), sectionMarker(), n()];

    expect(
      getMeasureNumberMovesForRemoval(
        elements,
        new Set([elements[0]]),
        SIMONOS_PETRAS,
      ),
    ).toEqual([]);
  });

  it('leaves numbers alone where they are only marks', () => {
    const elements = [n({ number: MeasureNumber.Three }), n()];

    expect(
      getMeasureNumberMovesForRemoval(elements, new Set([elements[0]]), KARAS),
    ).toEqual([]);
    expect(
      getMeasureNumberMovesForRemoval(elements, new Set([elements[0]]), NONE),
    ).toEqual([]);
  });
});
