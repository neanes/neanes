import { describe, expect, it } from 'vitest';

import {
  BarAutomaticNumbers,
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
import type { StoredMeasureNumber } from '@/models/Neumes';
import {
  COUNTED_NUMBER,
  GorgonNeume,
  MeasureBar,
  MeasureNumber,
  QuantitativeNeume,
} from '@/models/Neumes';
import { PageSetup } from '@/models/PageSetup';

import { applyBarSlots, applyStaffBarSlots } from './BarPass';
import { deriveMeasures } from './MeasureDerivation';
import type { DrawnNumberStyle } from './MeasureNumbers';
import {
  getCountedMeasureNumbers,
  getDrawnMeasureNumbers,
  getMeasureNumberMovesForRemoval,
  getNextMeasureNumber,
  getNumberChangesForStyle,
} from './MeasureNumbers';

function n(spec: { bar?: boolean; number?: StoredMeasureNumber } = {}) {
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
  barAutomaticNumbers: BarAutomaticNumbers.Off,
};

const KARAS = {
  barStylePreset: BarStylePreset.Karas,
  barPrintBeatNumbers: true,
  barAutomaticNumbers: BarAutomaticNumbers.Off,
};

const NONE = {
  barStylePreset: BarStylePreset.None,
  barPrintBeatNumbers: true,
  barAutomaticNumbers: BarAutomaticNumbers.Off,
};

function drawn(elements: ScoreElement[], style: DrawnNumberStyle) {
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
    expect(getNextMeasureNumber(COUNTED_NUMBER, key)).toBe(Ten);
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

describe('a counted number', () => {
  const counted = () => [
    n(),
    n({ number: COUNTED_NUMBER }),
    n({ bar: true }),
    n({ number: COUNTED_NUMBER, bar: true }),
  ];

  it('draws the beats of its measure where they are counted', () => {
    expect(drawn(counted(), KARAS)).toEqual([
      null,
      MeasureNumber.Three,
      null,
      null,
    ]);
  });

  it('draws nothing and starts no measure elsewhere', () => {
    for (const style of [SIMONOS_PETRAS, NONE]) {
      const elements = counted();
      elements.forEach((note) => (note.barAfter = null));
      expect(drawn(elements, style)).toEqual(Array(4).fill(null));
      expect(
        deriveMeasures({ elements, startBar: null }, style).measures,
      ).toEqual([]);
    }
    expect(n({ number: COUNTED_NUMBER }).drawnMeasureNumber).toBeNull();
  });
});

describe('automatic numbers', () => {
  const { MoreThanFour, OtherThanFour } = BarAutomaticNumbers;
  const { Two, Three, Five, Six, Seven, Nine, Twelve } = MeasureNumber;

  function automatic(barAutomaticNumbers: BarAutomaticNumbers) {
    return { ...KARAS, barAutomaticNumbers };
  }

  // A measure of one-beat neumes that ends with a bar.
  function measure(beats: number) {
    return Array.from({ length: beats }, (_, i) => n({ bar: i === beats - 1 }));
  }

  it.each([
    [1, null, null],
    [2, null, Two],
    [3, null, Three],
    [4, null, null],
    [5, Five, Five],
    [6, Six, Six],
    [7, Seven, Seven],
    [9, Nine, Nine],
    [12, Twelve, Twelve],
    [13, null, null],
  ])('number a measure of %i beats', (beats, moreThanFour, otherThanFour) => {
    const rest = Array(beats - 1).fill(null);
    expect(drawn(measure(beats), automatic(MoreThanFour))).toEqual([
      moreThanFour,
      ...rest,
    ]);
    expect(drawn(measure(beats), automatic(OtherThanFour))).toEqual([
      otherThanFour,
      ...rest,
    ]);
    expect(drawn(measure(beats), KARAS)).toEqual([null, ...rest]);
  });

  it('count the whole of a subdivided measure', () => {
    const elements = measure(6);
    elements[3].barAfter = createBar(BarRole.Subdivision);

    expect(drawn(elements, automatic(MoreThanFour))).toEqual([
      Six,
      ...Array(5).fill(null),
    ]);
  });

  it('are not drawn for a fraction of a beat', () => {
    const elements = measure(5);
    elements[4].barAfter = null;
    const split = n({ bar: true });
    split.gorgonNeume = GorgonNeume.Gorgon_Top;
    elements.push(split);
    // The gorgon takes half a beat, and another half from the neume before.
    expect(drawn(elements, automatic(OtherThanFour))[0]).toBe(Five);

    elements[4].barAfter = createBar(BarRole.MeasureEdge);
    expect(drawn(elements, automatic(OtherThanFour))).toEqual(
      Array(6).fill(null),
    );
  });

  it('wait for the bar at the end of the measure', () => {
    const elements = [...measure(4), n(), n(), n(), n(), n()];
    const style = automatic(OtherThanFour);
    expect(drawn(elements, style)).toEqual(Array(9).fill(null));

    elements[8].barAfter = createBar(BarRole.MeasureEdge);
    expect(drawn(elements, style)[4]).toBe(Five);
  });

  it.each([0, 2, 4])('replace a stored number on neume %i', (stored) => {
    const elements = [...measure(5), ...measure(3), ...measure(4)];
    for (const start of [0, 5, 8]) {
      elements[start + Math.min(stored, 2)].measureNumber = COUNTED_NUMBER;
    }
    elements[stored].measureNumber = Two;

    const expected = Array(12).fill(null);
    expected[0] = Five;
    expect(drawn(elements, automatic(MoreThanFour))).toEqual(expected);
    // Without automatic numbers they draw again.
    expect(drawn(elements, KARAS)[stored]).toBe(Five);
  });

  it('leave stored numbers without a mark for a missing count', () => {
    const elements = [...measure(1), ...measure(3)];
    elements[0].measureNumber = COUNTED_NUMBER;

    applyBarSlots(elements, pageSetup(KARAS));
    expect(elements[0].needsMeasureNumber).toBe(true);
    applyBarSlots(elements, pageSetup(automatic(MoreThanFour)));
    expect(elements.some((note) => note.needsMeasureNumber)).toBe(false);
  });

  it('go on the neume holding the bar that starts the measure', () => {
    const hyporoe = n();
    hyporoe.quantitativeNeume = QuantitativeNeume.Hyporoe;
    hyporoe.barInside = createBar(BarRole.MeasureEdge);
    const elements = [n(), n(), n(), hyporoe, ...measure(4)];

    // Its second note and the four after it.
    const numbers = drawn(elements, automatic(MoreThanFour));
    expect(numbers[3]).toBe(Five);
    expect(numbers.filter((number) => number != null)).toHaveLength(1);
  });

  it('do not depend on which part of a measure is redone', () => {
    const elements = [...measure(5), ...measure(6)];
    elements[8].measureNumber = Two;
    elements.forEach((element, index) => (element.index = index));
    const style = automatic(OtherThanFour);
    const derivation = deriveMeasures({ elements, startBar: null }, style);
    const all = getDrawnMeasureNumbers(elements, derivation, style);

    for (let from = 0; from < elements.length; from++) {
      for (let to = from; to <= elements.length; to++) {
        const part = getDrawnMeasureNumbers(
          elements,
          derivation,
          style,
          from,
          to,
        );
        expect(part).toEqual(
          new Map(
            [...all].filter(([{ index }]) => index >= from && index < to),
          ),
        );
      }
    }
  });

  it('are ignored in the other styles', () => {
    for (const style of [SIMONOS_PETRAS, NONE]) {
      expect(
        drawn(measure(5), { ...style, barAutomaticNumbers: OtherThanFour }),
      ).toEqual(Array(5).fill(null));
    }
  });

  it('are not written onto neumes when counting stops, and stored ones go', () => {
    const elements = [...measure(5), ...measure(6), ...measure(7)];
    elements[5].measureNumber = COUNTED_NUMBER;
    elements[5].measureNumberOffsetX = 3;
    const alternate = new AlternateLineElement();
    alternate.elements = [n({ number: COUNTED_NUMBER }), n({ bar: true })];
    elements[6].alternateLines = [alternate];

    for (const next of [NONE, SIMONOS_PETRAS]) {
      const changes = getCountedMeasureNumbers(
        { elements, startBar: null },
        automatic(OtherThanFour),
        next,
      );
      expect(
        changes.map(({ note, measureNumber, offsetX }) => [
          note,
          measureNumber,
          offsetX,
        ]),
      ).toEqual([
        [elements[5], null, null],
        [alternate.elements[0], null, null],
      ]);
    }
  });

  it('are not drawn on alternate lines, and need no number', () => {
    const elements = measure(5);
    const alternate = new AlternateLineElement();
    alternate.elements = measure(3);
    (alternate.elements[0] as NoteElement).measureNumber = COUNTED_NUMBER;
    elements[0].alternateLines = [alternate];
    const uncounted = measure(13);
    const all = [...elements, ...uncounted];

    applyStaffBarSlots(
      { elements: all, startBar: null },
      pageSetup(automatic(OtherThanFour)),
    );

    expect(elements[0].drawnMeasureNumber).toBe(Five);
    for (const element of alternate.elements) {
      expect((element as NoteElement).drawnMeasureNumber).toBeNull();
    }
    expect(all.some((note) => note.needsMeasureNumber)).toBe(false);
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
  function layout(elements: ScoreElement[], style: DrawnNumberStyle) {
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

  it('counts from the split point of the first neume, where the number starts', () => {
    const score = (neume: QuantitativeNeume) => {
      const elements = [n(), n(), n({ number: MeasureNumber.Four, bar: true })];
      elements[0].quantitativeNeume = neume;
      return elements;
    };
    const change = (elements: NoteElement[]) =>
      getCountedMeasureNumbers(
        { elements, startBar: null },
        KARAS,
        SIMONOS_PETRAS,
      );

    const elements = score(QuantitativeNeume.KentemataPlusOligon);
    expect(layout(elements, KARAS).measures[0].beats).toBe(4);
    apply(change(elements));
    expect(elements.map((note) => note.measureNumber)).toEqual([
      MeasureNumber.Three,
      null,
      null,
    ]);
    const [measure] = deriveMeasures(
      { elements, startBar: null },
      SIMONOS_PETRAS,
    ).measures;
    expect(measure.start).toEqual({ index: 0, position: 'inside' });
    expect(measure.beats).toBe(3);
    expect(measure.warnings).toEqual([]);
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

describe('getNumberChangesForStyle', () => {
  it('drops the values of typed numbers when counting starts', () => {
    const alternate = new AlternateLineElement();
    alternate.elements = [n({ number: MeasureNumber.Two })];
    const elements = [
      n({ number: MeasureNumber.Five }),
      n({ number: COUNTED_NUMBER }),
      n(),
    ];
    elements[0].measureNumberOffsetX = 3;
    elements[2].alternateLines = [alternate];
    const list = { elements, startBar: null };

    for (const previous of [NONE, SIMONOS_PETRAS]) {
      expect(getNumberChangesForStyle(list, previous, KARAS)).toEqual([
        {
          note: elements[0],
          measureNumber: COUNTED_NUMBER,
          offsetX: 3,
          offsetY: null,
        },
        {
          note: alternate.elements[0],
          measureNumber: COUNTED_NUMBER,
          offsetX: null,
          offsetY: null,
        },
      ]);
    }
    // Numbers that were hidden go instead.
    expect(
      getNumberChangesForStyle(
        list,
        { ...SIMONOS_PETRAS, barPrintBeatNumbers: false },
        KARAS,
      ).map(({ measureNumber }) => measureNumber),
    ).toEqual([null, null, null]);
    expect(getNumberChangesForStyle(list, KARAS, KARAS)).toEqual([]);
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
