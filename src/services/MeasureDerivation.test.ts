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
import {
  GorgonNeume,
  MeasureNumber,
  QuantitativeNeume,
  TimeNeume,
} from '@/models/Neumes';

import type { BeatBoundary } from './BeatCounting';
import type { BarStyle } from './MeasureDerivation';
import {
  deriveMeasures,
  getMeasureNumber,
  getSectionMeasureCount,
  subdivisionsAreOffered,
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

describe('subdivision commands', () => {
  it('offers subdivision commands only in Karas among the presets', () => {
    expect(subdivisionsAreOffered(KARAS)).toBe(true);
    expect(
      subdivisionsAreOffered({
        ...SIMONOS_PETRAS,
        barStylePreset: BarStylePreset.NotPrinted,
      }),
    ).toBe(false);
    expect(subdivisionsAreOffered(SIMONOS_PETRAS)).toBe(false);
    expect(subdivisionsAreOffered(NONE)).toBe(false);
  });

  it('uses the measure setting for Custom styles', () => {
    const style: BarStyle = {
      ...SIMONOS_PETRAS,
      barStylePreset: BarStylePreset.Custom,
    };
    expect(subdivisionsAreOffered(style)).toBe(false);
    style.barUnbarredStretch = BarUnbarredStretch.Measure;
    expect(subdivisionsAreOffered(style)).toBe(true);
  });
});

const after = (index: number): BeatBoundary => ({ index, position: 'after' });
const inside = (index: number): BeatBoundary => ({ index, position: 'inside' });

// A bar: '|' measure edge, ':' subdivision, '^' the start of a measure, and
// '|^' a measure edge that also starts one.
type Mark = '|' | ':' | '^' | '|^' | null;

interface NoteSpec {
  neume?: QuantitativeNeume;
  klasma?: boolean;
  after?: Mark;
  inside?: Mark;
  number?: MeasureNumber;
}

function toBar(mark: Mark) {
  return mark == null
    ? null
    : createBar(mark === ':' ? BarRole.Subdivision : BarRole.MeasureEdge, {
        startsMeasure: mark.includes('^'),
        startOnly: mark === '^',
      });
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

function derive(
  elements: ScoreElement[],
  style: BarStyle,
  startBar: Mark = null,
) {
  elements.forEach((element, index) => (element.index = index));
  return deriveMeasures({ elements, startBar: toBar(startBar) }, style);
}

// Two of these in a row leave the first with no beats, which cannot be
// counted. The half beats on either side of it make one.
function clashingGorgon() {
  const note = n();
  note.gorgonNeume = GorgonNeume.Gorgon_Top;
  return note;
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
    const unknown = [clashingGorgon(), clashingGorgon()];
    // 13 known beats and an unknown one.
    const long = derive(
      [...notes('x | x x x x x x x x x x x x'), ...unknown, ...notes('x |')],
      KARAS,
    ).measures[1];
    // 12 known beats and an unknown one.
    const notLong = derive(
      [...notes('x | x x x x x x x x x x x'), ...unknown, ...notes('x |')],
      KARAS,
    ).measures[1];

    expect(long.warnings).toEqual(['tooLong']);
    expect(notLong).toMatchObject({ beats: null, warnings: [] });
    expect(notLong.parts).toEqual([null]);
  });

  it('reports unknown beats without warning', () => {
    const last = clashingGorgon();
    last.barAfter = createBar(BarRole.MeasureEdge);
    const { measures } = derive(
      [n({ after: '|' }), n(), clashingGorgon(), last],
      KARAS,
    );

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

  const measuresOf = (elements: ScoreElement[], startBar: Mark = null) =>
    derive(elements, SIMONOS_PETRAS, startBar).measures;

  it('measures from a bar that starts a measure to the next edge', () => {
    const elements = notes('x ^ x x x | x');
    elements[1].measureNumber = MeasureNumber.Three;

    expect(measuresOf(elements)).toMatchObject([
      {
        start: after(0),
        end: after(3),
        startBar: true,
        endBar: true,
        beats: 3,
        parts: [3],
        expectedBeats: 3,
        needsNumber: false,
        fitPosition: after(3),
        closesAt: null,
        warnings: [],
      },
    ]);
  });

  it('warns of other beats than the number, and says where they end', () => {
    const elements = notes('x x | x x');
    elements[0].measureNumber = MeasureNumber.Three;

    expect(measuresOf(elements, '^')).toMatchObject([
      { end: after(1), fitPosition: after(2), warnings: ['beatsMismatch'] },
    ]);

    // The next measure is in the way.
    elements[1].barAfter = toBar('|^');
    elements[3].barAfter = toBar('|');
    expect(measuresOf(elements, '^')[0]).toMatchObject({
      end: after(1),
      fitPosition: null,
      warnings: ['beatsMismatch'],
    });
  });

  it('needs a number where a marked measure has no usual beats', () => {
    const needs = (pattern: string) =>
      measuresOf(notes(pattern), '^').map((m) => [m.needsNumber, m.warnings]);

    expect(needs('x |')).toEqual([[false, []]]);
    expect(needs('x x x |')).toEqual([[false, []]]);
    expect(needs('x x x x x x x x x |')).toEqual([[true, ['noNumber']]]);
  });

  it('closes a waiting number where its beats run out', () => {
    expect(
      measuresOf([
        n(),
        n({ number: MeasureNumber.Three, klasma: true }),
        ...notes('x x |'),
      ]),
    ).toMatchObject([
      { start: after(0), closesAt: after(2), beats: 4, warnings: [] },
    ]);
  });

  it('closes a waiting number inside a split-point neume', () => {
    // Ison 1 beat, ison shortened to half a beat by the running elaphron's
    // gorgon, then half a beat into the running elaphron.
    expect(
      measuresOf([
        n({ number: MeasureNumber.Two }),
        n(),
        n({ neume: QuantitativeNeume.RunningElaphron }),
      ]),
    ).toMatchObject([{ closesAt: inside(2), warnings: [] }]);
  });

  it('closes a waiting number at an earlier bar', () => {
    expect(
      measuresOf([n({ number: MeasureNumber.Four }), ...notes('x x | x x')]),
    ).toMatchObject([{ end: after(2), closesAt: after(2) }]);
  });

  it('keeps waiting for beats that are not typed yet', () => {
    expect(measuresOf([n({ number: MeasureNumber.Four }), n()])).toMatchObject([
      { endBar: false, closesAt: null, warnings: [] },
    ]);
  });

  it('warns of a number that the next number or measure cuts short', () => {
    const cutShort = { closesAt: null, warnings: ['numberCutShort'] };
    const elements = [
      n({ number: MeasureNumber.Three }),
      n(),
      n({ number: MeasureNumber.Two }),
      n(),
    ];
    expect(measuresOf(elements)).toMatchObject([
      { end: after(1), ...cutShort },
      { start: after(1), closesAt: after(3), warnings: [] },
    ]);

    elements[1].barAfter = toBar('^');
    elements[3].barAfter = toBar('|');
    expect(measuresOf(elements)).toMatchObject([
      { end: after(1), endBar: false, ...cutShort },
      { start: after(1), end: after(3), closesAt: null, warnings: [] },
    ]);
  });

  it('warns of a number whose beats end inside a neume', () => {
    const elements = [
      n({ number: MeasureNumber.Two }),
      n({ klasma: true }),
      n(),
    ];
    expect(measuresOf(elements)).toMatchObject([
      { closesAt: null, warnings: ['beatsEndInsideNeume'] },
    ]);
  });

  it('uses a bar right before a waiting number as its start', () => {
    const elements: ScoreElement[] = [
      n({ after: '|' }),
      new MartyriaElement(),
      n({ number: MeasureNumber.Two }),
      n({ after: '|' }),
    ];

    expect(measuresOf(elements)).toMatchObject([
      { start: after(0), startBar: true, beats: 2, closesAt: after(3) },
    ]);
  });

  it('has no measure for a single beat that nobody marks', () => {
    expect(measuresOf(notes('x | x x x'))).toEqual([]);
  });
});

describe('the whole-beats warning', () => {
  // Two isons, the second shortened to half a beat.
  const uneven = (spec: NoteSpec = {}) => [
    n(),
    n(),
    n({ neume: QuantitativeNeume.RunningElaphron, ...spec }),
  ];
  const warnings = (elements: ScoreElement[], style: BarStyle) =>
    derive(elements, style).measures.map((measure) => measure.warnings);

  it('warns of every closed measure whose beats are not whole', () => {
    const elements = uneven({ after: '|' });
    elements[1].barAfter = createBar(BarRole.MeasureEdge);

    // 1 1/2 beats on each side of the bar.
    expect(warnings(elements, KARAS)).toEqual([['notWhole'], ['notWhole']]);
    elements[2].barAfter = null;
    expect(warnings(elements, KARAS)).toEqual([['notWhole'], []]);
  });

  it('warns of a subdivision that splits a beat', () => {
    const elements = [
      n({ after: ':' }),
      n({ after: ':' }),
      n({ neume: QuantitativeNeume.RunningElaphron }),
      n({ after: '|' }),
    ];
    const [measure] = derive(elements, KARAS).measures;

    expect(measure.parts.some((beats) => !Number.isInteger(beats))).toBe(true);
    expect(measure.warnings).toEqual(['notWhole']);
  });

  it('gives a numbered measure its own warning instead', () => {
    const elements = uneven();
    elements[0].measureNumber = MeasureNumber.Two;
    elements[1].barAfter = createBar(BarRole.MeasureEdge);

    const { measures } = derive(elements, SIMONOS_PETRAS, '^');
    expect(measures.map((m) => m.warnings)).toEqual([['beatsMismatch']]);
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
