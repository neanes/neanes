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
import { NoteElement, TextBoxElement } from '@/models/Element';
import { MeasureBar, MeasureNumber, QuantitativeNeume } from '@/models/Neumes';
import { PageSetup } from '@/models/PageSetup';

import { applyLegacyBarFields } from './LegacyBars';
import { deriveMeasures } from './MeasureDerivation';
import type { MeasureNumberStyle } from './MeasureNumbers';
import {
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
  barShowBeatNumbers: true,
};

const KARAS = {
  barStylePreset: BarStylePreset.Karas,
  barUnbarredStretch: BarUnbarredStretch.Measure,
  barShowBeatNumbers: true,
};

const NONE = {
  barStylePreset: BarStylePreset.None,
  barUnbarredStretch: BarUnbarredStretch.Unmarked,
  barShowBeatNumbers: false,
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

  it('hides numbers when the style does not show them', () => {
    expect(
      drawn(typed(), { ...SIMONOS_PETRAS, barShowBeatNumbers: false }),
    ).toEqual([null, null, null, null]);
  });

  it('draws typed numbers as marks with the None style', () => {
    expect(drawn(typed(), NONE)).toEqual([
      null,
      MeasureNumber.Three,
      null,
      null,
    ]);
  });

  it('numbers every measure by its beats in the Karas style', () => {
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

    // 2 beats, 3 beats, a single beat (no glyph for 1), then an open
    // measure.
    expect(drawn(elements, KARAS)).toEqual([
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
    const elements = [n({ number: MeasureNumber.Three }), n(), n()];
    const style = pageSetup(SIMONOS_PETRAS);
    applyLegacyBarFields(elements, style);

    const changed = applyLegacyBarFields(
      elements,
      pageSetup({ ...SIMONOS_PETRAS, barShowBeatNumbers: false }),
    );

    expect([...changed]).toEqual([elements[0]]);
    expect(elements[0].drawnMeasureNumber).toBeNull();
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
