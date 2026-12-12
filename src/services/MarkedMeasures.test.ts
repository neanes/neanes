import { describe, expect, it } from 'vitest';

import type { Bar } from '@/models/Bar';
import {
  BarRole,
  BarStylePreset,
  BarUnbarredStretch,
  createBar,
} from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import { MartyriaElement, NoteElement, TextBoxElement } from '@/models/Element';
import { QuantitativeNeume } from '@/models/Neumes';

import type { BarChange, BarList } from './BarEditing';
import {
  applyBarChanges,
  getBarAt,
  getBarChangesForInsertion,
} from './BarEditing';
import { getRemovalChanges } from './elementRemoval';
import {
  cycleMarkedSubdivision,
  deleteMarkedBar,
  dropPartialMeasures,
  getMeasureEnd,
  insertsInsideMeasure,
  toggleMarkedMeasure,
  toggleMarkedSubdivisionBefore,
} from './MarkedMeasures';
import { deriveMeasures } from './MeasureDerivation';

const style = {
  barStylePreset: BarStylePreset.NotPrinted,
  barUnbarredStretch: BarUnbarredStretch.Unmarked,
  barNumberEveryMeasure: false,
};

// "x" a neume, "e" one with a split point, "M" a martyria, "S" a section
// marker. After one: "[" a bar that starts a measure, "|" one that does not,
// ":" a subdivision. The same before an "e", in parentheses, is inside it.
function parse(text: string): BarList & { elements: ScoreElement[] } {
  const elements: ScoreElement[] = [];
  let startBar: Bar | null = null;
  let within = false;
  let held: Bar | null = null;
  for (const c of text) {
    if (c === '(' || c === ')') {
      within = c === '(';
    } else if ('[|:'.includes(c)) {
      const bar = createBar(
        c === ':' ? BarRole.Subdivision : BarRole.MeasureEdge,
        { startsMeasure: c === '[' },
      );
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

const toggle = (text: string, start: number, end = start) =>
  edit(text, (list) => toggleMarkedMeasure(list, start, end));

describe('toggleMarkedMeasure', () => {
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
    expect(toggle('[xx(|)exx', 2, 4)).toBe('[xx([)exx|');
    expect(toggle('xxexx', 0, 2)).toBe('[xxe|xx');
    expect(toggle('xxexx', 1, 3)).toBe('x[xex|x');
  });

  it('needs a neume, and stays in its section', () => {
    expect(toggle('xMx', 1)).toBe('xMx');
    expect(toggle('xSx', 0, 2)).toBe('[x|Sx');
    expect(toggle('xSxx', 1, 2)).toBe('xS[x|x');
  });
});

describe('subdivisions of marked measures', () => {
  const cycle = (text: string, index: number) =>
    edit(text, (list) => cycleMarkedSubdivision(list, list.elements[index]));
  const before = (text: string, index: number) =>
    edit(text, (list) =>
      toggleMarkedSubdivisionBefore(list, list.elements[index]),
    );

  it('go only inside a measure', () => {
    expect(cycle('x[xx|xx', 1)).toBe('x[x:x|xx');
    expect(cycle('x[x:x|xx', 1)).toBe('x[xx|xx');
    expect(cycle('x[xx|xx', 0)).toBe('x[xx|xx');
    expect(cycle('x[xx|xx', 2)).toBe('x[xx|xx');
    expect(cycle('x[xx|xx', 3)).toBe('x[xx|xx');
    expect(before('x[xx|xx', 2)).toBe('x[x:x|xx');
    expect(before('x[xx|xx', 1)).toBe('x[xx|xx');
  });

  it('go inside the last neume if it has a split point', () => {
    expect(cycle('[xe|', 1)).toBe('[x(:)e|');
    expect(cycle('[x(:)e|', 1)).toBe('[xe|');
    expect(cycle('[ex|', 0)).toBe('[e:x|');
    expect(cycle('[e:x|', 0)).toBe('[(:)ex|');
  });
});

describe('deleteMarkedBar', () => {
  const remove = (text: string, index: number) =>
    edit(text, (list) => deleteMarkedBar(list, { index, position: 'after' }));

  it('takes the whole measure from either end', () => {
    expect(remove('x[xx|x', 0)).toBe('xxxx');
    expect(remove('x[x:x|x', 2)).toBe('xxxx');
    expect(remove('[xx|x', -1)).toBe('xxx');
  });

  it('joins two measures, and deletes other bars alone', () => {
    expect(remove('[x[x|', 0)).toBe('[xx|');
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
    const position = { index, position: 'after' } as const;
    dropPartialMeasures(elements, insertsInsideMeasure(list, position, true));
    applyBarChanges(
      getBarChangesForInsertion(list, index + 1, elements, {
        insideMeasure: true,
        merges: true,
      }),
    );
    list.elements.splice(index + 1, 0, ...elements);
    return draw(list);
  }

  it('pastes only whole measures', () => {
    expect(paste('xx', 0, 'x[xx|')).toBe('xx[xx|x');
    expect(paste('x', 0, 'x[xx')).toBe('xxxx');
    expect(paste('x', 0, 'xx|x[x|x')).toBe('xxxx[x|x');
    expect(paste('x', 0, 'x[x[x')).toBe('xx[x|x');
  });

  it('leaves the measure it pastes into whole', () => {
    expect(paste('[xx|', 0, 'x[x:x|x')).toBe('[xxx:xxx|');
    expect(paste('[xx|', 1, 'x[x|')).toBe('[xxxx|');
    expect(paste('x[x|', 0, 'x[x|')).toBe('xx[x[x|');
  });
});

describe('getMeasureEnd', () => {
  it('matches the derived measures after random edits', () => {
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
      const kind = rand(5);
      if (kind === 0 && length > 20) {
        const removed = list.elements.slice(start, end + 1);
        applyBarChanges(getRemovalChanges(list, removed, style).bars);
        list.elements.splice(start, removed.length);
      } else if (kind === 1) {
        const elements = parse(['x', 'x[xx|', 'M', 'e'][rand(4)]).elements;
        const position = { index: start, position: 'after' } as const;
        dropPartialMeasures(
          elements,
          insertsInsideMeasure(list, position, true),
        );
        applyBarChanges(
          getBarChangesForInsertion(list, start + 1, elements, {
            insideMeasure: true,
            merges: true,
          }),
        );
        list.elements.splice(start + 1, 0, ...elements);
      } else if (kind === 2) {
        applyBarChanges(cycleMarkedSubdivision(list, list.elements[start]));
      } else if (
        kind === 3 &&
        getBarAt(list, { index: start, position: 'after' }) !== null
      ) {
        applyBarChanges(
          deleteMarkedBar(list, { index: start, position: 'after' }),
        );
      } else {
        applyBarChanges(toggleMarkedMeasure(list, start, end));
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
      expect(ends, context).not.toContain(null);
      const starts = ends.filter((end) => end !== 'end').length;
      expect(starts, context).toBe(
        edges.filter((at) => getBarAt(list, at)!.startsMeasure).length,
      );
      if (!draw(list).includes('M')) {
        expect(deriveMeasures(list, style).measures, context).toHaveLength(
          starts,
        );
      }
    }
  });
});
