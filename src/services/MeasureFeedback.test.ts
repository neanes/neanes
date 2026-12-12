import { describe, expect, it } from 'vitest';

import {
  BarRole,
  BarStylePreset,
  BarUnbarredStretch,
  createBar,
} from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import {
  DropCapElement,
  MartyriaElement,
  NoteElement,
  TextBoxElement,
} from '@/models/Element';
import { MeasureNumber, QuantitativeNeume } from '@/models/Neumes';

import { applyBarChanges } from './BarEditing';
import type { BeatBoundary } from './BeatCounting';
import { countBeats } from './BeatCounting';
import type { MeasureEnd } from './MarkedMeasures';
import type { BarStyle } from './MeasureDerivation';
import { deriveMeasures } from './MeasureDerivation';
import type { MeasureSpan } from './MeasureFeedback';
import {
  canFitBar,
  findMeasureAtElement,
  findMeasureSpans,
  findNextWarning,
  getBarTicks,
  getBeatsLabel,
  getFitBarChanges,
  getGhostBars,
  getMeasureBand,
  getMeasureSpans,
  getMeasureStatus,
  getWarningAnchors,
  indexMeasureSpans,
} from './MeasureFeedback';

const KARAS: BarStyle = {
  barStylePreset: BarStylePreset.Karas,
  barUnbarredStretch: BarUnbarredStretch.Measure,
};

const SIMONOS_PETRAS: BarStyle = {
  barStylePreset: BarStylePreset.SimonosPetras,
  barUnbarredStretch: BarUnbarredStretch.Unmarked,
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
      getMeasureSpans(elements, derivation, [current], true).map((span) => [
        span.kind,
        span.first,
        span.last,
        span.open,
      ]),
    ).toEqual([
      ['even', 0, 0, false],
      ['odd', 1, 2, false],
      ['even', 3, 5, false],
      ['current', 3, 5, true],
    ]);
    expect(getMeasureSpans(elements, derivation, [], false)).toEqual([]);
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
      getMeasureSpans(elements, derivation, [], true).map((span) => [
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

describe('ghost bars and Fit bar', () => {
  it('shows a ghost for an unconfirmed number and confirms it', () => {
    const elements = [
      n({ number: MeasureNumber.Three }),
      ...notes('x x x x x'),
    ];
    const { derivation } = derive(elements, SIMONOS_PETRAS);
    const ghosts = getGhostBars(derivation);

    expect(ghosts.map((ghost) => ghost.position)).toEqual([after(2)]);

    applyBarChanges(getFitBarChanges(elements, derivation, ghosts[0].measure));

    expect(elements[2].barAfter?.role).toBe(BarRole.MeasureEdge);
    const { derivation: confirmed } = derive(elements, SIMONOS_PETRAS);
    expect(confirmed.measures[0].warnings).toEqual([]);
    expect(getGhostBars(confirmed)).toEqual([]);
  });

  it('moves a misplaced bar to the ghost, keeping its overrides', () => {
    const elements = [n({ number: MeasureNumber.Three }), ...notes('x x x |')];
    const bar = createBar(BarRole.MeasureEdge, { offsetX: 1 });
    elements[3].barAfter = bar;
    const { derivation } = derive(elements, SIMONOS_PETRAS);
    const [ghost] = getGhostBars(derivation);

    expect(ghost.position).toEqual(after(2));

    applyBarChanges(getFitBarChanges(elements, derivation, ghost.measure));

    expect(elements[2].barAfter).toBe(bar);
    expect(elements[3].barAfter).toBeNull();
  });

  it('turns a subdivision at the ghost into a measure edge', () => {
    const elements = [n({ number: MeasureNumber.Two }), ...notes('x : x x |')];
    const { derivation } = derive(elements, SIMONOS_PETRAS);
    const [ghost] = getGhostBars(derivation);

    applyBarChanges(getFitBarChanges(elements, derivation, ghost.measure));

    expect(elements[1].barAfter?.role).toBe(BarRole.MeasureEdge);
    expect(elements[3].barAfter).toBeNull();
  });

  it('puts the bar inside a split-point neume', () => {
    const elements = [
      n({ number: MeasureNumber.Two }),
      n(),
      n({ neume: QuantitativeNeume.RunningElaphron }),
    ];
    const { derivation } = derive(elements, SIMONOS_PETRAS);
    const [ghost] = getGhostBars(derivation);

    expect(ghost.position).toEqual(inside(2));

    applyBarChanges(getFitBarChanges(elements, derivation, ghost.measure));

    expect(elements[2].barInside?.role).toBe(BarRole.MeasureEdge);
  });

  it('shows no ghost past the next typed number', () => {
    const elements = [
      n({ number: MeasureNumber.Three }),
      n(),
      n({ number: MeasureNumber.Three }),
      ...notes('x x x'),
    ];
    const { derivation } = derive(elements, SIMONOS_PETRAS);

    expect(getGhostBars(derivation).map((ghost) => ghost.position)).toEqual([
      after(4),
    ]);
  });

  it('shows no ghost until enough beats are typed', () => {
    const { derivation } = derive(
      [n({ number: MeasureNumber.Four }), n()],
      SIMONOS_PETRAS,
    );

    expect(getGhostBars(derivation)).toEqual([]);
  });

  it('fits a long measure whose typed number its closing bar misses', () => {
    const elements = [
      n({ number: MeasureNumber.Four }),
      ...notes(`${'x '.repeat(15)}|`),
    ];
    const { derivation } = derive(elements, SIMONOS_PETRAS);
    const [measure] = derivation.measures;

    expect(measure.warnings).toEqual(['tooLong']);
    expect(canFitBar(measure)).toBe(true);

    applyBarChanges(getFitBarChanges(elements, derivation, measure));

    expect(elements[3].barAfter?.role).toBe(BarRole.MeasureEdge);
    expect(elements[15].barAfter).toBeNull();
  });

  it('does not fit a long measure without a typed number', () => {
    const { derivation } = derive(notes(`${'x '.repeat(16)}|`), KARAS);
    const [measure] = derivation.measures;

    expect(measure.warnings).toEqual(['tooLong']);
    expect(canFitBar(measure)).toBe(false);
  });
});

describe('warning markers', () => {
  const long = Array(13).fill('x').join(' ');

  it('marks the closing bar, or the last neume of an open measure', () => {
    const elements = notes(`x | ${long} | x x | ${long}`);
    const { derivation } = derive(elements, KARAS);
    const anchors = getWarningAnchors(elements, derivation);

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
    const anchors = getWarningAnchors(elements, derivation);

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

    expect(getWarningAnchors(elements, derivation)).toMatchObject([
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

describe('getBarTicks', () => {
  const at = (element: ScoreElement, left: number, right: number) => ({
    element,
    left,
    right,
  });
  const bar = () => createBar(BarRole.MeasureEdge);

  it('puts bars between elements, inside neumes and at the line edges', () => {
    const [first, second, third] = [0, 1, 2].map(() => new NoteElement());
    const startBar = bar();
    first.barAfter = createBar(BarRole.Subdivision);
    second.barInside = bar();
    third.barAfter = bar();

    const ticks = getBarTicks(
      [at(first, 10, 20), at(second, 30, 50), at(third, 60, 70)],
      startBar,
      true,
      () => null,
      8,
    );

    expect(ticks).toEqual([
      { bar: startBar, kind: 'other', inside: false, x: 10 },
      { bar: first.barAfter, kind: 'subdivision', inside: false, x: 25 },
      { bar: second.barInside, kind: 'other', inside: true, x: 40 },
      { bar: third.barAfter, kind: 'other', inside: false, x: 70 },
    ]);
  });

  it('stays near the measure beside a wide gap', () => {
    const [first, second] = [new NoteElement(), new MartyriaElement()];
    first.barAfter = bar();
    const line = [at(first, 10, 20), at(second, 300, 310)];
    const x = (kind: MeasureEnd) =>
      getBarTicks(line, null, true, () => kind, 8)[0].x;

    expect(x('end')).toBe(28);
    expect(x('start')).toBe(292);
  });

  it('draws each end on the line its measure is on', () => {
    const last = new NoteElement();
    const next = new NoteElement();
    last.barAfter = bar();
    const draw = (kind: MeasureEnd | null) => {
      const ends = () => kind;
      return [
        getBarTicks([at(last, 10, 20)], null, true, ends, 8),
        getBarTicks([at(next, 5, 15)], last.barAfter, false, ends, 8),
      ].map((ticks) => ticks.map(({ kind: drawn, x }) => [drawn, x]));
    };

    expect(draw('end')).toEqual([[['end', 20]], []]);
    expect(draw('start')).toEqual([[], [['start', 5]]]);
    expect(draw('both')).toEqual([[['end', 20]], [['start', 5]]]);
    expect(draw(null)).toEqual([[['other', 20]], []]);
  });
});
