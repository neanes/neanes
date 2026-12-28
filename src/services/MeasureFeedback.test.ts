import { describe, expect, it } from 'vitest';

import { BarRole, BarStylePreset, createBar } from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import {
  DropCapElement,
  MartyriaElement,
  NoteElement,
  TextBoxElement,
} from '@/models/Element';
import { MeasureNumber, QuantitativeNeume } from '@/models/Neumes';

import type { BeatBoundary } from './BeatCounting';
import { countBeats } from './BeatCounting';
import type { BarStyle } from './MeasureDerivation';
import { deriveMeasures } from './MeasureDerivation';
import type { MeasureSpan } from './MeasureFeedback';
import {
  findMeasureAtElement,
  findMeasureSpans,
  findNextWarning,
  getBeatsLabel,
  getMeasureBand,
  getMeasureSpans,
  getMeasureStatus,
  getWarningAnchors,
  indexMeasureSpans,
} from './MeasureFeedback';

const KARAS: BarStyle = {
  barStylePreset: BarStylePreset.Karas,
};

const SIMONOS_PETRAS: BarStyle = {
  barStylePreset: BarStylePreset.SimonosPetras,
};

const after = (index: number): BeatBoundary => ({ index, position: 'after' });
const inside = (index: number): BeatBoundary => ({ index, position: 'inside' });

type Mark = '|' | ':' | null;

function toBar(mark: Mark) {
  return mark == null
    ? null
    : createBar(mark === '|' ? BarRole.MeasureEdge : BarRole.Subdivision);
}

function n(
  spec: {
    neume?: QuantitativeNeume;
    after?: Mark;
    number?: MeasureNumber;
  } = {},
) {
  const note = new NoteElement();
  note.quantitativeNeume = spec.neume ?? QuantitativeNeume.Ison;
  note.barAfter = toBar(spec.after ?? null);
  note.measureNumber = spec.number ?? null;
  return note;
}

/** Ison notes with bars after them, written as e.g. "x x : x x | x". */
function notes(pattern: string) {
  const result: NoteElement[] = [];
  for (const token of pattern.split(' ')) {
    if (token === 'x') {
      result.push(n());
    } else {
      result.at(-1)!.barAfter = toBar(token as Mark);
    }
  }
  return result;
}

function derive(elements: ScoreElement[], style: BarStyle) {
  elements.forEach((element, index) => (element.index = index));
  const counts = countBeats(elements);
  return {
    derivation: deriveMeasures({ elements, startBar: null }, style, counts),
    counts,
  };
}

describe('getMeasureStatus', () => {
  it('gives the measure number, count and beat with subdivisions', () => {
    const { derivation, counts } = derive(
      notes('x x | x x : x x : x x | x x x |'),
      KARAS,
    );

    expect(
      getMeasureStatus(derivation, counts, { kind: 'element', index: 4 }),
    ).toEqual({ kind: 'measure', number: 2, count: 3, beat: 3, of: '2+2+2' });
    expect(
      getMeasureStatus(derivation, counts, { kind: 'element', index: 9 }),
    ).toEqual({ kind: 'measure', number: 3, count: 3, beat: 2, of: '3' });
  });

  it('counts beats so far in a measure without its closing bar', () => {
    const { derivation, counts } = derive(notes('x x | x x x'), KARAS);

    expect(
      getMeasureStatus(derivation, counts, { kind: 'element', index: 3 }),
    ).toEqual({ kind: 'inProgress', number: 2, beats: 3 });
  });

  it('names the measures on both sides of a selected bar', () => {
    const { derivation, counts } = derive(notes('x x | x x | x'), KARAS);

    expect(
      getMeasureStatus(derivation, counts, { kind: 'bar', index: 3 }),
    ).toEqual({ kind: 'bar', before: 2, after: 3 });
  });

  it('shows the typed number without a measure count (Simonos Petras)', () => {
    const elements = [
      n(),
      n({ number: MeasureNumber.Three }),
      n(),
      n({ after: '|' }),
      n(),
    ];
    const { derivation, counts } = derive(elements, SIMONOS_PETRAS);

    expect(
      getMeasureStatus(derivation, counts, { kind: 'element', index: 2 }),
    ).toEqual({ kind: 'measure', number: null, count: null, beat: 2, of: '3' });
  });

  it('is hidden outside measures', () => {
    const { derivation, counts } = derive(
      notes('x x x | x x x'),
      SIMONOS_PETRAS,
    );

    expect(
      getMeasureStatus(derivation, counts, { kind: 'element', index: 1 }),
    ).toBeNull();
    expect(
      getMeasureStatus(derivation, counts, { kind: 'bar', index: 2 }),
    ).toBeNull();
  });

  it('gives an element that takes no time the beat it follows', () => {
    const elements: ScoreElement[] = [
      ...notes('x | x x'),
      new MartyriaElement(),
      ...notes('x x |'),
    ];
    const { derivation, counts } = derive(elements, KARAS);

    expect(
      getMeasureStatus(derivation, counts, { kind: 'element', index: 3 }),
    ).toMatchObject({ beat: 2, of: '4' });
  });
});

describe('a neume with a measure starting inside it', () => {
  // The measure starts at the second note of the neume.
  function derivePlaced(style: BarStyle, startsMeasure: boolean) {
    const elements = [
      n(),
      n({
        neume: QuantitativeNeume.RunningElaphron,
        number: MeasureNumber.Three,
      }),
      n(),
      n({ after: '|' }),
      n(),
    ];
    elements[1].barInside = createBar(BarRole.MeasureEdge, { startsMeasure });
    return derive(elements, style);
  }

  it('is on the first beat of the measure it numbers', () => {
    const { derivation, counts } = derivePlaced(SIMONOS_PETRAS, true);
    const statusAt = (index: number) =>
      getMeasureStatus(derivation, counts, { kind: 'element', index });

    expect(statusAt(0)).toBeNull();
    expect(statusAt(1)).toMatchObject({ kind: 'measure', beat: 1, of: '3' });
    expect(statusAt(2)).toMatchObject({ kind: 'measure', beat: 2, of: '3' });
  });

  it('is in the measure before where every measure is marked', () => {
    const { derivation, counts } = derivePlaced(KARAS, false);

    expect(
      getMeasureStatus(derivation, counts, { kind: 'element', index: 1 }),
    ).toMatchObject({ number: 1 });
  });
});

describe('findMeasureAtElement', () => {
  it('puts a neume with a bar inside it in the measure it starts in', () => {
    const elements = [
      n(),
      n({ neume: QuantitativeNeume.RunningElaphron }),
      n(),
      n({ after: '|' }),
    ];
    elements[1].barInside = createBar(BarRole.MeasureEdge);
    const { derivation } = derive(elements, KARAS);

    expect(findMeasureAtElement(derivation.measures, 1)?.end).toEqual(
      inside(1),
    );
    expect(findMeasureAtElement(derivation.measures, 2)?.start).toEqual(
      inside(1),
    );
  });
});

describe('getBeatsLabel', () => {
  it('shows unknown beats as ?', () => {
    const { derivation } = derive(notes('x | x x |'), KARAS);
    const measure = { ...derivation.measures[1], beats: null, parts: [null] };

    expect(getBeatsLabel(measure)).toBe('?');
    expect(getBeatsLabel({ ...measure, parts: [2, null] })).toBe('2+?');
  });
});

describe('getMeasureSpans', () => {
  it('alternates every measure and adds the current one on top', () => {
    const elements = notes('x | x x | x x x');
    const { derivation } = derive(elements, KARAS);
    const current = derivation.measures[2];

    expect(
      getMeasureSpans(elements, derivation.measures, [current], true).map(
        (span) => [span.kind, span.first, span.last, span.open],
      ),
    ).toEqual([
      ['even', 0, 0, false],
      ['odd', 1, 2, false],
      ['even', 3, 5, false],
      ['current', 3, 5, true],
    ]);
    expect(getMeasureSpans(elements, derivation.measures, [], false)).toEqual(
      [],
    );
  });

  it('tints only neumes and martyriae', () => {
    const elements: ScoreElement[] = [
      new TextBoxElement(),
      ...notes('x x |'),
      new DropCapElement(),
      ...notes('x x |'),
    ];
    const { derivation } = derive(elements, KARAS);

    expect(
      getMeasureSpans(elements, derivation.measures, [], true).map((span) => [
        span.first,
        span.last,
      ]),
    ).toEqual([
      [1, 2],
      [4, 5],
    ]);
  });
});

describe('getMeasureBand', () => {
  const line = [
    { index: 2, x: 0, width: 10 },
    { index: 3, x: 12, width: 10 },
    { index: 4, x: 24, width: 10 },
  ];
  const span = (first: number, last: number) => ({
    start: after(first - 1),
    end: after(last),
    first,
    last,
  });

  it('covers the span on the line and squares off a continued end', () => {
    expect(getMeasureBand(line, span(2, 7))).toEqual({
      left: 0,
      right: 34,
      continuesBefore: false,
      continuesAfter: true,
    });
    expect(getMeasureBand(line, span(0, 3))).toEqual({
      left: 0,
      right: 22,
      continuesBefore: true,
      continuesAfter: false,
    });
  });

  it('covers half of a neume with a bar inside it', () => {
    expect(
      getMeasureBand(line, {
        start: inside(2),
        end: inside(4),
        first: 2,
        last: 4,
      }),
    ).toMatchObject({ left: 5, right: 29 });
  });

  it('skips lines with none of the span', () => {
    expect(getMeasureBand(line, span(5, 9))).toBeNull();
  });
});

describe('warning markers', () => {
  const long = Array(13).fill('x').join(' ');

  it('marks the closing bar, or the last neume of an open measure', () => {
    const elements = notes(`x | ${long} | x x | ${long}`);
    const { derivation } = derive(elements, KARAS);
    const anchors = getWarningAnchors(elements, derivation.measures);

    expect(
      anchors.map((anchor) => [anchor.index, anchor.position, anchor.onBar]),
    ).toEqual([
      [13, 'after', true],
      [28, 'after', false],
    ]);
  });

  it('jumps to the next warning and wraps around', () => {
    const elements = notes(`x | ${long} | x x | ${long}`);
    const { derivation } = derive(elements, KARAS);
    const anchors = getWarningAnchors(elements, derivation.measures);

    expect(findNextWarning(anchors, -1)?.index).toBe(13);
    expect(findNextWarning(anchors, 13)?.index).toBe(13);
    expect(findNextWarning(anchors, 13.5)?.index).toBe(28);
    expect(findNextWarning(anchors, 28)?.index).toBe(13);
    expect(findNextWarning([], 0)).toBeNull();
  });

  it('marks a bar after a martyria on the neume before it', () => {
    const elements: ScoreElement[] = [
      ...notes(`x | ${long}`),
      new MartyriaElement(),
    ];
    elements[14].barAfter = createBar(BarRole.MeasureEdge);
    const { derivation } = derive(elements, KARAS);

    expect(getWarningAnchors(elements, derivation.measures)).toMatchObject([
      { index: 13, position: 'after', onBar: false },
    ]);
  });
});

describe('findMeasureSpans', () => {
  const span = (
    first: number,
    last: number,
    kind: MeasureSpan['kind'] = 'even',
  ): MeasureSpan => ({
    start: { index: first - 1, position: 'after' },
    end: { index: last, position: 'after' },
    first,
    last,
    kind,
    open: false,
  });

  it('finds the spans holding elements of a line, in their order', () => {
    const spans = [
      span(0, 3),
      span(4, 9, 'odd'),
      span(10, 12),
      span(13, 20, 'odd'),
      // The current measure, drawn on top.
      span(4, 9, 'current'),
    ];
    const index = indexMeasureSpans(spans);

    expect(findMeasureSpans(index, 5, 11)).toEqual([1, 2, 4]);
    expect(findMeasureSpans(index, 0, 0)).toEqual([0]);
    expect(findMeasureSpans(index, 21, 30)).toEqual([]);
  });
});
