import { describe, expect, it } from 'vitest';

import type { Bar } from '@/models/Bar';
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
import { MeasureNumber, QuantitativeNeume, TimeNeume } from '@/models/Neumes';

import type { BeatBoundary } from './BeatCounting';
import type { BarStyle } from './MeasureDerivation';
import {
  deriveMeasures,
  getMeasureNumber,
  getSectionMeasureCount,
} from './MeasureDerivation';

const KARAS: BarStyle = {
  barStylePreset: BarStylePreset.Karas,
  barUnbarredStretch: BarUnbarredStretch.Measure,
};

const SIMONOS_PETRAS: BarStyle = {
  barStylePreset: BarStylePreset.SimonosPetras,
  barUnbarredStretch: BarUnbarredStretch.Unmarked,
};

const NONE: BarStyle = {
  barStylePreset: BarStylePreset.None,
  barUnbarredStretch: BarUnbarredStretch.Unmarked,
};

const after = (index: number): BeatBoundary => ({ index, position: 'after' });
const inside = (index: number): BeatBoundary => ({ index, position: 'inside' });

type Mark = '|' | ':' | null;

interface NoteSpec {
  neume?: QuantitativeNeume;
  klasma?: boolean;
  /** Bar after the note: '|' measure edge, ':' subdivision. */
  after?: Mark;
  inside?: Mark;
  number?: MeasureNumber;
}

function toBar(mark: Mark) {
  return mark == null
    ? null
    : createBar(mark === '|' ? BarRole.MeasureEdge : BarRole.Subdivision);
}

function n(spec: NoteSpec = {}) {
  const note = new NoteElement();
  note.quantitativeNeume = spec.neume ?? QuantitativeNeume.Ison;
  note.timeNeume = spec.klasma ? TimeNeume.Klasma_Top : null;
  note.barAfter = toBar(spec.after ?? null);
  note.barInside = toBar(spec.inside ?? null);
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

function sectionMarker() {
  const marker = new TextBoxElement();
  marker.runningMarkerRole = 'section';
  marker.content = 'Section';
  return marker;
}

function derive(elements: ScoreElement[], style: BarStyle) {
  elements.forEach((element, index) => (element.index = index));
  return deriveMeasures({ elements, startBar: null }, style);
}

describe('deriveMeasures, every stretch a measure', () => {
  it('counts a 2+2+2 measure and numbers measures', () => {
    const derivation = derive(notes('x x | x x : x x : x x | x x x |'), KARAS);
    const { measures } = derivation;

    expect(
      measures.map((m) => [
        getMeasureNumber(derivation, m),
        m.beats,
        m.parts,
        m.startBar,
        m.endBar,
      ]),
    ).toEqual([
      [1, 2, [2], false, true],
      [2, 6, [2, 2, 2], true, true],
      [3, 3, [3], true, true],
    ]);
    expect(measures[1].subdivisions).toEqual([after(3), after(5)]);
    expect(measures[1]).toMatchObject({ start: after(1), end: after(7) });
    expect(getSectionMeasureCount(derivation, 1)).toBe(3);
  });

  it('leaves the last measure open until its bar is typed', () => {
    const { measures } = derive(notes('x x | x x x'), KARAS);

    expect(measures[1]).toMatchObject({ beats: 3, endBar: false });
  });

  it('has no measures in a section without bars', () => {
    expect(
      derive(notes('x x x x x x x x x x x x x x'), KARAS).measures,
    ).toEqual([]);
  });

  it('merges bars separated only by zero-beat elements', () => {
    const elements: ScoreElement[] = [
      ...notes('x | x x x x :'),
      new MartyriaElement(),
      new DropCapElement(),
      ...notes('x x |'),
    ];
    elements[6].barAfter = createBar(BarRole.Subdivision);

    const { measures, boundaries } = derive(elements, KARAS);

    expect(measures[1]).toMatchObject({ beats: 6, parts: [4, 2] });
    expect(boundaries.map((b) => b.bars.length)).toEqual([1, 2, 1]);
  });

  it('keeps the stronger role when merging', () => {
    const elements: ScoreElement[] = [
      ...notes('x | x x :'),
      new MartyriaElement(),
      ...notes('x x |'),
    ];
    elements[3].barAfter = createBar(BarRole.MeasureEdge);

    const { measures, boundaries } = derive(elements, KARAS);

    expect(boundaries[1]).toMatchObject({
      role: BarRole.MeasureEdge,
      position: after(3),
    });
    expect(measures.map((m) => m.beats)).toEqual([1, 2, 2]);
  });

  it('restarts numbering in each section', () => {
    const derivation = derive(
      [...notes('x | x |'), sectionMarker(), ...notes('x | x x |')],
      KARAS,
    );

    expect(
      derivation.measures.map((m) => [
        m.section,
        getMeasureNumber(derivation, m),
      ]),
    ).toEqual([
      [1, 1],
      [1, 2],
      [2, 1],
      [2, 2],
    ]);
    expect(
      [1, 2].map((section) => getSectionMeasureCount(derivation, section)),
    ).toEqual([2, 2]);
  });

  it('measures from a bar inside a split-point neume', () => {
    const { measures } = derive(
      [
        n(),
        n(),
        n({ neume: QuantitativeNeume.RunningElaphron, inside: '|' }),
        ...notes('x x |'),
      ],
      KARAS,
    );

    // The first stretch ends inside the running elaphron after half a beat.
    expect(measures.map((m) => [m.start, m.end, m.beats])).toEqual([
      [after(-1), inside(2), 2],
      [inside(2), after(4), 3],
    ]);
  });

  it('warns about measures longer than 12 beats and does not count them', () => {
    const { measures } = derive(
      notes('x | x x x x x x x x x x x x : x |'),
      KARAS,
    );

    expect(measures[1]).toMatchObject({
      beats: null,
      parts: [],
      subdivisions: [],
      warnings: ['tooLong'],
    });
  });

  it('counts known beats only for the 12-beat limit', () => {
    const koronis = n();
    koronis.koronis = true;
    // 13 known beats and an unknown one.
    const long = derive(
      [...notes('x | x x x x x x x x x x x x'), koronis, ...notes('x |')],
      KARAS,
    ).measures[1];
    // 12 known beats and an unknown one.
    const notLong = derive(
      [...notes('x | x x x x x x x x x x x'), koronis, ...notes('x |')],
      KARAS,
    ).measures[1];

    expect(long.warnings).toEqual(['tooLong']);
    expect(notLong).toMatchObject({ beats: null, warnings: [] });
    expect(notLong.parts).toEqual([null]);
  });

  it('reports unknown beats without warning', () => {
    const koronis = n({ after: '|' });
    koronis.koronis = true;
    const { measures } = derive([n({ after: '|' }), n(), koronis], KARAS);

    expect(measures[1]).toMatchObject({
      beats: null,
      parts: [null],
      warnings: [],
    });
  });

  it('has no measures with the None preset but still lists boundaries', () => {
    const { measures, boundaries } = derive(notes('x | x x |'), NONE);

    expect(measures).toEqual([]);
    expect(boundaries.map((b) => b.position)).toEqual([after(0), after(2)]);
  });
});

describe('deriveMeasures, only unusual measures marked', () => {
  it('has no measures for unmarked stretches', () => {
    const derivation = derive(notes('x x | x x x |'), SIMONOS_PETRAS);

    expect(derivation.measures).toEqual([]);
    expect(getSectionMeasureCount(derivation, 1)).toBe(0);
  });

  it('measures from a number on a zero-beat neume with a bar', () => {
    // The section start absorbs the bar after the breath, which lies after
    // the typed number's start.
    const elements = [
      n({
        neume: QuantitativeNeume.Breath,
        number: MeasureNumber.Three,
        after: '|',
      }),
      ...notes('x x x | x'),
    ];

    const { measures } = derive(elements, SIMONOS_PETRAS);

    expect(measures.map((m) => [m.start, m.end, m.beats])).toEqual([
      [after(-1), after(3), 3],
    ]);
  });

  it('measures from a typed number to its bar', () => {
    const elements = [
      ...notes('x x'),
      n({ number: MeasureNumber.Three }),
      ...notes('x x | x'),
    ];

    const [measure] = derive(elements, SIMONOS_PETRAS).measures;

    expect(measure).toMatchObject({
      start: after(1),
      end: after(4),
      startBar: false,
      endBar: true,
      beats: 3,
      expectedBeats: 3,
      fitPosition: after(4),
      warnings: [],
    });
  });

  it('flags a bar that does not fit the typed number', () => {
    const elements = [n({ number: MeasureNumber.Three }), ...notes('x x x |')];

    const [measure] = derive(elements, SIMONOS_PETRAS).measures;

    expect(measure).toMatchObject({
      beats: 4,
      fitPosition: after(2),
      warnings: ['beatsMismatch'],
    });
  });

  it('places the ghost bar of an unconfirmed number', () => {
    const elements = [n({ number: MeasureNumber.Three, klasma: true }), n()];
    elements.push(n());

    const [measure] = derive(elements, SIMONOS_PETRAS).measures;

    expect(measure).toMatchObject({
      endBar: false,
      fitPosition: after(1),
      warnings: ['unconfirmedNumber'],
    });
  });

  it('places the ghost bar inside a split-point neume', () => {
    const elements = [
      n({ number: MeasureNumber.Two }),
      n(),
      n({ neume: QuantitativeNeume.RunningElaphron }),
    ];

    // Ison 1 beat, ison shortened to half a beat by the running elaphron's
    // gorgon, then half a beat into the running elaphron.
    expect(derive(elements, SIMONOS_PETRAS).measures[0].fitPosition).toEqual(
      inside(2),
    );
  });

  it('ends a numbered measure at the next typed number', () => {
    const elements = [
      n({ number: MeasureNumber.Two }),
      n(),
      n(),
      n({ number: MeasureNumber.Two }),
      n({ after: '|' }),
    ];

    const { measures } = derive(elements, SIMONOS_PETRAS);

    expect(measures.map((m) => [m.start, m.end, m.beats, m.warnings])).toEqual([
      [after(-1), after(2), 3, ['unconfirmedNumber']],
      [after(2), after(4), 2, []],
    ]);
  });

  it('uses a bar right before the typed number as its start', () => {
    const elements: ScoreElement[] = [
      n({ after: '|' }),
      new MartyriaElement(),
      n({ number: MeasureNumber.Two }),
      n({ after: '|' }),
    ];

    const { measures } = derive(elements, SIMONOS_PETRAS);

    // The single neume before the first bar is also a pick-up.
    expect(measures.map((m) => m.expectedBeats)).toEqual([null, 2]);
    expect(measures[1]).toMatchObject({
      start: after(0),
      startBar: true,
      beats: 2,
      warnings: [],
    });
  });

  it('measures a pick-up', () => {
    const { measures } = derive(notes('x | x x x'), SIMONOS_PETRAS);

    expect(measures).toHaveLength(1);
    expect(measures[0]).toMatchObject({
      start: after(-1),
      end: after(0),
      beats: 1,
      expectedBeats: null,
    });
  });
});

describe('deriveMeasures, bars not printed', () => {
  const NOT_PRINTED: BarStyle = {
    barStylePreset: BarStylePreset.NotPrinted,
    barUnbarredStretch: BarUnbarredStretch.Unmarked,
  };
  const extents = (elements: ScoreElement[], startBar: Bar | null = null) => {
    elements.forEach((element, index) => (element.index = index));
    const derivation = deriveMeasures({ elements, startBar }, NOT_PRINTED);
    expect(derivation.numbered).toBe(false);
    return derivation.measures.map((m) => [m.start.index, m.end.index]);
  };
  const starting = (pattern: string, ...indices: number[]) => {
    const elements = notes(pattern);
    for (const index of indices) {
      elements[index].barAfter = createBar(BarRole.MeasureEdge, {
        startsMeasure: true,
      });
    }
    return elements;
  };

  it('marks only measures from a starting bar to the next bar', () => {
    expect(extents(starting('x | x x | x x | x', 0))).toEqual([[0, 2]]);
    expect(extents(starting('x | x x | x x | x', 0, 2))).toEqual([
      [0, 2],
      [2, 4],
    ]);
    expect(
      extents(
        notes('x x | x'),
        createBar(BarRole.MeasureEdge, { startsMeasure: true }),
      ),
    ).toEqual([[-1, 1]]);
  });

  it('has no measure without a starting bar or an end', () => {
    expect(extents(notes('x | x x | x'))).toEqual([]);
    expect(extents(starting('x | x x', 0))).toEqual([]);
  });

  it('gives typed numbers no meaning', () => {
    const elements = [n({ number: MeasureNumber.Three }), n(), n(), n()];
    expect(derive(elements, NOT_PRINTED).measures).toEqual([]);
  });
});
