import { describe, expect, it } from 'vitest';

import {
  BarHeight,
  BarMeasureSides,
  BarRole,
  BarStylePreset,
  BarUnbarredStretch,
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

import { applyLegacyBarFields } from './LegacyBars';
import { deriveMeasures } from './MeasureDerivation';
import type { MeasureNumberStyle } from './MeasureNumbers';
import {
  getCountedMeasureNumbers,
  getDrawnMeasureNumbers,
  getMeasureNumberMovesForRemoval,
  getTypedMeasureStarts,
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
  barUnbarredStretch: BarUnbarredStretch.Unmarked,
  barNumberEveryMeasure: false,
};

const KARAS = {
  barStylePreset: BarStylePreset.Karas,
  barUnbarredStretch: BarUnbarredStretch.Measure,
  barNumberEveryMeasure: false,
};

const NONE = {
  barStylePreset: BarStylePreset.None,
  barUnbarredStretch: BarUnbarredStretch.Unmarked,
  barNumberEveryMeasure: false,
};

function drawn(elements: ScoreElement[], style: MeasureNumberStyle) {
  elements.forEach((element, index) => (element.index = index));
  const numbers = getDrawnMeasureNumbers(
    elements,
    deriveMeasures(elements, style),
    style,
  );
  return elements.map((element) =>
    element instanceof NoteElement ? (numbers.get(element) ?? null) : null,
  );
}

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

  it('draws typed numbers whatever "Number every measure" says', () => {
    expect(
      drawn(typed(), { ...SIMONOS_PETRAS, barNumberEveryMeasure: true }),
    ).toEqual([null, MeasureNumber.Three, null, null]);
  });

  it('draws typed numbers as marks with the None style', () => {
    expect(drawn(typed(), NONE)).toEqual([
      null,
      MeasureNumber.Three,
      null,
      null,
    ]);
  });

  it('numbers every closed measure with "Number every measure"', () => {
    const elements = [
      n(),
      n({ bar: true }),
      n({ number: MeasureNumber.Two }),
      n(),
      n({ bar: true }),
      n({ bar: true }),
      n(),
      n(),
    ];

    // 2 beats, 3 beats (the typed 2 draws the count), a single beat (no
    // glyph for 1), then an open measure.
    expect(drawn(elements, { ...KARAS, barNumberEveryMeasure: true })).toEqual([
      MeasureNumber.Two,
      null,
      MeasureNumber.Three,
      null,
      null,
      null,
      null,
      null,
    ]);
  });

  it('draws the counted beats for typed numbers only by default', () => {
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
    // single-beat measure, which has no glyph; the 5 is in an open measure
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
  const NUMBERED_ONLY = {
    barStylePreset: BarStylePreset.Custom,
    barUnbarredStretch: BarUnbarredStretch.Unmarked,
  };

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

  it('writes each counted number onto its neume when counting stops', () => {
    const { elements, alternate } = karasScore();

    // The 4 draws 2 and the alternate line's 2 draws 3; the 3 is right; the
    // last 2 draws nothing (a single beat) and keeps its value.
    expect(getCountedMeasureNumbers(elements, KARAS, NUMBERED_ONLY)).toEqual([
      { note: elements[0], measureNumber: MeasureNumber.Two },
      { note: alternate.elements[0], measureNumber: MeasureNumber.Three },
    ]);
    expect(
      getCountedMeasureNumbers(elements, KARAS, NONE).map(({ note }) => note),
    ).toEqual([elements[0], alternate.elements[0]]);
  });

  // Lays out `elements` in each style and compares the drawn numbers and
  // the measures.
  function layout(elements: ScoreElement[], style: MeasureNumberStyle) {
    elements.forEach((element, index) => (element.index = index));
    const derivation = deriveMeasures(elements, style);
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
    const changes = getCountedMeasureNumbers(elements, KARAS, SIMONOS_PETRAS);
    expect(changes).toEqual([
      { note: elements[1], measureNumber: null },
      { note: elements[2], measureNumber: null },
      { note: elements[0], measureNumber: MeasureNumber.Four },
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

  it('writes the numbers of "Number every measure" when counting stops', () => {
    const score = () => [
      n(),
      n({ bar: true }),
      n(),
      n(),
      n({ bar: true }),
      n(),
    ];
    const style = { ...KARAS, barNumberEveryMeasure: true };

    for (const next of [SIMONOS_PETRAS, NONE]) {
      const elements = score();
      const before = layout(elements, style);
      apply(getCountedMeasureNumbers(elements, style, next));
      const after = layout(elements, next);

      // 2 and 3 beats, then an open measure, which draws nothing.
      expect(after.numbers).toEqual(before.numbers);
      expect(after.numbers).toEqual([
        MeasureNumber.Two,
        null,
        MeasureNumber.Three,
        null,
        null,
        null,
      ]);
      if (next === SIMONOS_PETRAS) {
        expect(after.measures).toEqual(before.measures.slice(0, 2));
      }
    }
  });

  it('leaves a measure starting inside a neume unnumbered', () => {
    const elements = [
      n(),
      n(),
      n(),
      n({ number: MeasureNumber.Four }),
      n({ bar: true }),
    ];
    elements[1].quantitativeNeume = QuantitativeNeume.RunningElaphron;
    elements[1].barInside = createBar(BarRole.MeasureEdge);
    const style = { ...KARAS, barNumberEveryMeasure: true };
    const counted = layout(elements, style);

    // The measure from inside the running elaphron draws its count, but no
    // typed number can start it there.
    expect(counted.measures[1].start).toBe(1);
    expect(counted.numbers[2]).not.toBeNull();
    const changes = getCountedMeasureNumbers(elements, style, SIMONOS_PETRAS);
    expect(changes).toEqual([{ note: elements[3], measureNumber: null }]);
    apply(changes);
    expect(layout(elements, SIMONOS_PETRAS).numbers).toEqual([
      null,
      null,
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

    expect(getCountedMeasureNumbers(elements, KARAS, NONE)).toEqual([
      { note: elements[1], measureNumber: MeasureNumber.Three },
    ]);
  });

  it('changes nothing while numbers stay counted or were typed', () => {
    const { elements } = karasScore();

    expect(
      getCountedMeasureNumbers(elements, KARAS, {
        ...KARAS,
        barStylePreset: BarStylePreset.Custom,
      }),
    ).toEqual([]);
    expect(getCountedMeasureNumbers(elements, SIMONOS_PETRAS, NONE)).toEqual(
      [],
    );
  });
});

describe('getTypedMeasureStarts', () => {
  it('finds typed measures without a bar at their start', () => {
    const elements: ScoreElement[] = [
      n({ number: MeasureNumber.Three }),
      n(),
      n(),
      n({ number: MeasureNumber.Three }),
      n(),
      n({ bar: true }),
      sectionMarker(),
      n({ number: MeasureNumber.Three }),
      n(),
      n({ bar: true }),
      n({ number: MeasureNumber.Three }),
    ];
    elements.forEach((element, index) => (element.index = index));
    const derivation = deriveMeasures(elements, SIMONOS_PETRAS);

    // Not at the start of the score or of a section, nor after a bar.
    expect(
      getTypedMeasureStarts(elements, derivation).map(
        (measure) => measure.start,
      ),
    ).toEqual([{ index: 2, position: 'after' }]);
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
    const style = pageSetup({
      ...SIMONOS_PETRAS,
      barHeight: BarHeight.Full,
      barMeasureSides: BarMeasureSides.Both,
    });

    applyLegacyBarFields(elements, style);

    expect(elements.map((note) => note.measureBarLeft)).toEqual([
      null,
      null,
      MeasureBar.MeasureBarRight,
      null,
      null,
      MeasureBar.MeasureBarRight,
    ]);
    expect(elements[2].computedMeasureNumber).toBe(MeasureNumber.Three);

    applyLegacyBarFields(
      elements,
      pageSetup({ ...style, barMeasureSides: BarMeasureSides.End }),
    );

    expect(elements[2].measureBarLeft).toBeNull();
  });

  it('reports notes whose drawn number changed', () => {
    const elements = [n(), n(), n({ bar: true })];
    applyLegacyBarFields(elements, pageSetup(KARAS));

    const changed = applyLegacyBarFields(
      elements,
      pageSetup({ ...KARAS, barNumberEveryMeasure: true }),
    );

    expect([...changed]).toEqual([elements[0]]);
    expect(elements[0].drawnMeasureNumber).toBe(MeasureNumber.Three);
  });

  it('draws the typed number of a note outside a staff', () => {
    expect(n({ number: MeasureNumber.Four }).drawnMeasureNumber).toBe(
      MeasureNumber.Four,
    );
  });
});

describe('getMeasureNumberMovesForRemoval', () => {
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
