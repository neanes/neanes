import { describe, expect, it } from 'vitest';

import type { Bar } from '@/models/Bar';
import {
  BarAutomaticNumbers,
  BarHeight,
  BarMeasureSides,
  BarRole,
  BarStylePreset,
  createBar,
} from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import { MartyriaElement, NoteElement, TextBoxElement } from '@/models/Element';
import { QuantitativeNeume } from '@/models/Neumes';

import type { BarChange, BarList } from './BarEditing';
import { applyBarChanges, getBarAt } from './BarEditing';
import type { BeatBoundary } from './BeatCounting';
import { countBeats } from './BeatCounting';
import { getRemovalChanges } from './elementRemoval';
import {
  BarChangeSet,
  endsMeasureAt,
  insertsInsideMeasure,
} from './MarkedMeasures';
import type { MeasureDerivation } from './MeasureDerivation';
import {
  after,
  compare,
  deriveMeasures,
  findBoundaryAt,
} from './MeasureDerivation';
import {
  deleteNumberedBar,
  fitPastedMeasures,
  getNumberedInsertionChanges,
  toggleNumberedMeasure,
} from './NumberedMeasures';

const style = {
  barStylePreset: BarStylePreset.SimonosPetras,
  barPrintBeatNumbers: true,
  barAutomaticNumbers: BarAutomaticNumbers.Off,
};

// "x" a neume, "e" one with a split point, "M" a martyria, "S" a section
// marker. After one: "[" a bar that starts a measure, "|" one that does not,
// ":" a subdivision. The same before an "e", in parentheses, is inside it.
function parse(text: string): BarList & { elements: ScoreElement[] } {
  const elements: ScoreElement[] = [];
  let startBar: Bar | null = null;
  let within = false;
  let held: Bar | null = null;
  // Whether a measure is open, which the next measure edge ends.
  let open = false;
  for (const c of text) {
    if (c === '(' || c === ')') {
      within = c === '(';
    } else if ('[|:'.includes(c)) {
      const bar = createBar(
        c === ':' ? BarRole.Subdivision : BarRole.MeasureEdge,
        { startsMeasure: c === '[', startOnly: c === '[' && !open },
      );
      open = c === ':' ? open : c === '[';
      if (within) {
        held = bar;
      } else if (elements.length === 0) {
        startBar = bar;
      } else {
        elements.at(-1)!.barAfter = bar;
      }
    } else if (c === 'M') {
      elements.push(new MartyriaElement());
    } else if (c === 'S') {
      const marker = new TextBoxElement();
      open = false;
      marker.runningMarkerRole = 'section';
      marker.content = 'Section';
      elements.push(marker);
    } else {
      const note = new NoteElement();
      if (c === 'e') {
        note.quantitativeNeume = QuantitativeNeume.RunningElaphron;
        note.barInside = held;
        held = null;
      }
      elements.push(note);
    }
  }
  elements.forEach((element, index) => (element.index = index));
  return { elements, startBar };
}

const mark = (bar: Bar | null) =>
  bar === null
    ? ''
    : bar.role === BarRole.Subdivision
      ? ':'
      : bar.startsMeasure
        ? '['
        : '|';

function draw({ elements, startBar }: BarList) {
  return (
    mark(startBar) +
    elements
      .map((element) => {
        if (!(element instanceof NoteElement)) {
          const letter = element instanceof MartyriaElement ? 'M' : 'S';
          return letter + mark(element.barAfter);
        }
        const split =
          element.quantitativeNeume === QuantitativeNeume.RunningElaphron;
        const inside = mark(element.barInside);
        return (
          (inside === '' ? '' : `(${inside})`) +
          (split ? 'e' : 'x') +
          mark(element.barAfter)
        );
      })
      .join('')
  );
}

function edit(
  text: string,
  getChanges: (list: ReturnType<typeof parse>) => BarChange[],
) {
  const list = parse(text);
  applyBarChanges(getChanges(list));
  return draw(list);
}

// Makes the neumes of the elements start..end a measure, or removes it.
function toggleRange(list: BarList, start: number, end: number) {
  const analysis = {
    counts: countBeats(list.elements),
    derivation: deriveMeasures(list, style),
  };
  return toggleNumberedMeasure(list, analysis, start, end).bars;
}

// Deletes the bar after an element. With bars on both sides, one at the start
// of a measure is not kept hidden.
const deleteBar = (list: BarList, index: number) =>
  deleteNumberedBar(
    list,
    { index, position: 'after' },
    {
      ...style,
      barHeight: BarHeight.Full,
      barMeasureSides: BarMeasureSides.Both,
    },
  ).bars;

type Ends = 'start' | 'end' | 'both' | null;

const toEnds = (starts: boolean, ends: boolean): Ends =>
  starts ? (ends ? 'both' : 'start') : ends ? 'end' : null;

// Which end of a marked measure the edge at a position is, as the edits find it
// from the bars nearby.
const getMeasureEnd = (list: BarList, position: BeatBoundary) =>
  toEnds(
    insertsInsideMeasure(list, position, false),
    endsMeasureAt(list, position),
  );

// The same from the derived measures. Where bars merge, the first ends the
// measure before them and the last starts the one after.
function getDerivedMeasureEnd(
  { boundaries, measures }: MeasureDerivation,
  position: BeatBoundary,
) {
  const boundary = findBoundaryAt(boundaries, position)!;
  const edges = boundary.bars.filter(
    ({ bar }) => bar.role === BarRole.MeasureEdge,
  );
  const isAt = (a: BeatBoundary, b: BeatBoundary) => compare(a, b) === 0;
  return toEnds(
    isAt(edges.at(-1)!.position, position) &&
      measures.some(({ start }) => isAt(start, boundary.position)),
    isAt(edges[0].position, position) &&
      measures.some(({ end }) => isAt(end, boundary.position)),
  );
}

const toggle = (text: string, start: number, end = start) =>
  edit(text, (list) => toggleRange(list, start, end));

describe('toggling a measure', () => {
  it('marks only the selected neumes', () => {
    expect(toggle('xxxxx', 1, 2)).toBe('x[xx|xx');
    expect(toggle('xxxxx', 3)).toBe('xxx[x|x');
    expect(toggle('xxx', 0, 1)).toBe('[xx|x');
    expect(toggle('xxx', 0, 2)).toBe('[xxx|');
  });

  it('removes the measure again, with its subdivisions', () => {
    expect(toggle('x[xx|xx', 1, 2)).toBe('xxxxx');
    expect(toggle('x[x:x|xx', 1, 2)).toBe('xxxxx');
    expect(toggle('[xx|x', 0, 1)).toBe('xxx');
  });

  it('shares a bar with the measures beside it', () => {
    expect(toggle('x[xx|xx', 3, 4)).toBe('x[xx[xx|');
    expect(toggle('xx[xx|', 0, 1)).toBe('[xx[xx|');
    expect(toggle('[xx[xx|', 0, 1)).toBe('xx[xx|');
    expect(toggle('[xx[xx|', 2, 3)).toBe('[xx|xx');
    expect(toggle('[x[x[x|', 1)).toBe('[x|x[x|');
  });

  it('replaces the measures it overlaps', () => {
    expect(toggle('x[xxx|x', 2)).toBe('xx[x|xx');
    expect(toggle('x[xx|xx', 2, 3)).toBe('xx[xx|x');
    expect(toggle('xx[xx|x', 1, 2)).toBe('x[xx|xx');
    expect(toggle('[xx[xx|', 1, 2)).toBe('x[xx|x');
    expect(toggle('[xx[xx|', 0, 3)).toBe('[xxxx|');
  });

  it('marks part of a measure from its first neume', () => {
    expect(toggle('x[xxx|x', 1, 2)).toBe('x[xx|xx');
    expect(toggle('[x[xx[x|', 1)).toBe('[x[x|x[x|');
  });

  it('uses bars beyond elements without beats', () => {
    expect(toggle('[xx|Mxx', 3, 4)).toBe('[xx[Mxx|');
    expect(toggle('[xx|M[xx|', 3, 4)).toBe('[xx|Mxx');
    expect(toggle('[xx|M[xx|', 0, 1)).toBe('xxM[xx|');
    expect(toggle('MxxM', 0, 3)).toBe('M[xx|M');
  });

  it('marks a measure between the bars of another style', () => {
    expect(toggle('xx|xx|xx|', 2, 3)).toBe('xx[xx|xx|');
    expect(toggle('xx|xx|xx|', 0, 3)).toBe('[xxxx|xx|');
  });

  it('takes at most 12 beats of a selection', () => {
    const x = (n: number) => 'x'.repeat(n);
    expect(toggle(`x${x(20)}`, 1, 20)).toBe(`x[${x(12)}|${x(8)}`);
    expect(toggle(`x[${x(12)}|${x(8)}`, 1, 20)).toBe(x(21));
    expect(toggle(x(500), 0, 499)).toBe(`[${x(12)}|${x(488)}`);
  });

  it('starts and ends on the beat inside a neume with a split point', () => {
    // The first note of the running elaphron finishes the beat before it.
    expect(toggle('xxexx', 0, 1)).toBe('[xx(|)exx');
    expect(toggle('[xx(|)exx', 0, 1)).toBe('xxexx');
    expect(toggle('xxexx', 2, 3)).toBe('xx([)ex|x');
    expect(toggle('xx([)ex|x', 2, 3)).toBe('xxexx');
    expect(toggle('xxexx', 0, 2)).toBe('[xxe|xx');
    expect(toggle('xxexx', 1, 3)).toBe('x[xex|x');
  });

  it('needs a neume, and stays in its section', () => {
    expect(toggle('xMx', 1)).toBe('xMx');
    expect(toggle('xSx', 0, 2)).toBe('[x|Sx');
    expect(toggle('xSxx', 1, 2)).toBe('xS[x|x');
  });
});

describe('deleting a bar', () => {
  const remove = (text: string, index: number) =>
    edit(text, (list) => deleteBar(list, index));

  it('takes the whole measure from either end', () => {
    expect(remove('x[xx|x', 0)).toBe('xxxx');
    expect(remove('x[x:x|x', 2)).toBe('xxxx');
    expect(remove('[xx|x', -1)).toBe('xxx');
  });

  it('takes the first of two measures, and deletes other bars alone', () => {
    expect(remove('[x[x|', 0)).toBe('x[x|');
    expect(remove('[x:x|', 0)).toBe('[xx|');
    expect(remove('x|x|x', 1)).toBe('x|xx');
  });
});

describe('removing and inserting elements', () => {
  function remove(text: string, start: number, end: number) {
    const list = parse(text);
    const removed = list.elements.slice(start, end + 1);
    applyBarChanges(getRemovalChanges(list, removed, style).bars);
    list.elements.splice(start, removed.length);
    return draw(list);
  }

  it('keeps what is left of a measure', () => {
    expect(remove('x[xxx|x', 1, 1)).toBe('x[xx|x');
    expect(remove('x[xxx|x', 2, 3)).toBe('x[x|x');
    expect(remove('x[xxx|x', 0, 1)).toBe('[xx|x');
    expect(remove('x[xxx|x', 3, 4)).toBe('x[xx|');
    expect(remove('[xx[xx|', 1, 2)).toBe('[x[x|');
    expect(remove('[x:xx|', 0, 0)).toBe('[xx|');
  });

  it('removes a measure with all its neumes', () => {
    expect(remove('x[xx|x', 1, 2)).toBe('xx');
    expect(remove('x[xx|x', 0, 2)).toBe('x');
    expect(remove('[x[x[x|', 1, 1)).toBe('[x[x|');
    expect(remove('[xx[xx|x', 1, 3)).toBe('[x|x');
  });

  it('keeps the bars of another style', () => {
    expect(remove('x|xx|x', 1, 2)).toBe('x|x');
  });

  function paste(text: string, index: number, pasted: string) {
    const list = parse(text);
    const { elements } = parse(pasted);
    fitPastedMeasures(elements, list, index + 1, true);
    applyBarChanges(
      getNumberedInsertionChanges(list, index + 1, elements, true),
    );
    list.elements.splice(index + 1, 0, ...elements);
    return draw(list);
  }

  it('pastes no start of a measure without its end', () => {
    expect(paste('xx', 0, 'x[xx|')).toBe('xx[xx|x');
    expect(paste('x', 0, 'x[xx')).toBe('xxxx');
    expect(paste('x', 0, 'xx|x[x|x')).toBe('xxx|x[x|x');
    expect(paste('x', 0, 'x[x[x')).toBe('xx[x|x');
  });

  it('leaves the measure it pastes into whole', () => {
    expect(paste('[xx|', 0, 'x[x:x|x')).toBe('[xxxxxx|');
    expect(paste('[xx|', 1, 'x[x|')).toBe('[xxxx|');
    expect(paste('x[x|', 0, 'x[x|')).toBe('xx[x[x|');
  });
});

describe('measures that grow too long', () => {
  const x = (n: number) => 'x'.repeat(n);
  const M = (n: number) => 'M'.repeat(n);
  // What the editor says of each measure edge, and what the derivation says.
  const ends = (text: string) => {
    const list = parse(text);
    const derivation = deriveMeasures(list, style);
    const edges = [-1, ...list.elements.keys()]
      .map((index) => ({ index, position: 'after' as const }))
      .filter((at) => getBarAt(list, at)?.role === BarRole.MeasureEdge);
    return {
      editor: edges.map((at) => getMeasureEnd(list, at)),
      derived: edges.map((at) => getDerivedMeasureEnd(derivation, at)),
      measures: derivation.measures.length,
      longMarks: derivation.longMarks.map(({ warnings }) => warnings),
    };
  };

  it('keeps a measure of 12 beats', () => {
    expect(ends(`[${x(12)}|`)).toEqual({
      editor: ['start', 'end'],
      derived: ['start', 'end'],
      measures: 1,
      longMarks: [],
    });
  });

  it('marks no measure past 12 beats, with a warning', () => {
    expect(ends(`[${x(13)}|`)).toEqual({
      editor: [null, null],
      derived: [null, null],
      measures: 0,
      longMarks: [['marksTooLong']],
    });
    expect(ends(`[${x(13)}|${x(3)}|`).editor).toEqual([null, null, null]);
  });

  it('marks no measure over too many elements without beats', () => {
    expect(ends(`[x${M(197)}x|`).editor).toEqual(['start', 'end']);
    expect(ends(`[x${M(200)}x|`)).toEqual({
      editor: [null, null],
      derived: [null, null],
      measures: 0,
      longMarks: [['marksTooLong']],
    });
  });

  it('finds the start of a measure far before its end', () => {
    // The search walks back past many elements without beats.
    expect(ends(`${x(30)}[x${M(150)}x|${x(30)}`).editor).toEqual([
      'start',
      'end',
    ]);
  });

  it('marks again a measure inside bars too far apart', () => {
    // The bar at the start would otherwise end at the new measure. It stays
    // as a bar unless it was there only to start the measure.
    expect(toggle(`[${x(13)}|`, 5)).toBe(`${x(5)}[x|${x(7)}|`);
    const list = parse(`x${x(13)}|`);
    list.elements[0].barAfter = createBar(BarRole.MeasureEdge, {
      startsMeasure: true,
    });
    applyBarChanges(toggleRange(list, 6, 6));
    expect(draw(list)).toBe(`x|${x(5)}[x|${x(7)}|`);
  });

  it('reads the bars as changed so far', () => {
    const list = parse(`[${x(13)}|`);
    const changes = new BarChangeSet(list);
    // A start already removed stays removed.
    changes.set(after(-1), null);
    changes.markMeasure(after(4), after(5));
    applyBarChanges(changes.toBarChanges());
    expect(draw(list)).toBe(`${x(5)}[x|${x(7)}|`);

    // An edge already put between ends the measure before instead.
    const other = parse(`[${x(13)}|`);
    const more = new BarChangeSet(other);
    more.set(after(2), createBar(BarRole.MeasureEdge));
    more.markMeasure(after(4), after(5));
    applyBarChanges(more.toBarChanges());
    expect(draw(other)).toBe(`[${x(3)}|${x(2)}[x|${x(7)}|`);
  });

  it('deletes only the bar of bars too far apart', () => {
    expect(edit(`[${x(13)}|x`, (list) => deleteBar(list, 12))).toBe(
      `[${x(14)}`,
    );
  });
});

describe('the ends of measures', () => {
  it('match the derived measures after random edits', () => {
    let seed = 1;
    const rand = (n: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % n;
    };
    const list = parse('x'.repeat(40));
    for (let step = 0; step < 2000; step++) {
      const { length } = list.elements;
      const start = rand(length);
      const end = Math.min(start + rand(6), length - 1);
      const kind = rand(4);
      if (kind === 0 && length > 20) {
        const removed = list.elements.slice(start, end + 1);
        applyBarChanges(getRemovalChanges(list, removed, style).bars);
        list.elements.splice(start, removed.length);
      } else if (kind === 1) {
        const elements = parse(['x', 'x[xx|', 'M', 'e'][rand(4)]).elements;
        fitPastedMeasures(elements, list, start + 1, true);
        applyBarChanges(
          getNumberedInsertionChanges(list, start + 1, elements, true),
        );
        list.elements.splice(start + 1, 0, ...elements);
      } else if (
        kind === 2 &&
        getBarAt(list, { index: start, position: 'after' }) !== null
      ) {
        applyBarChanges(deleteBar(list, start));
      } else {
        applyBarChanges(toggleRange(list, start, end));
      }
      list.elements.forEach((element, index) => (element.index = index));

      // Every edge belongs to a measure, and no measure is left open.
      const edges = [-1, ...list.elements.keys()].flatMap((index) =>
        (['inside', 'after'] as const)
          .filter(
            (position) =>
              position === 'after' ||
              list.elements[index] instanceof NoteElement,
          )
          .map((position) => ({ index, position }))
          .filter((at) => getBarAt(list, at)?.role === BarRole.MeasureEdge),
      );
      const ends = edges.map((at) => getMeasureEnd(list, at));
      const context = `step ${step}: ${draw(list)}`;
      const derivation = deriveMeasures(list, style);
      expect(ends, context).toEqual(
        edges.map((at) => getDerivedMeasureEnd(derivation, at)),
      );
      if (!draw(list).includes('M')) {
        expect(derivation.measures, context).toHaveLength(
          ends.filter((end) => end !== 'end' && end !== null).length,
        );
      }
    }
  });
});
