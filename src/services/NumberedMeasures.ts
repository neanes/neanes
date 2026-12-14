import {
  BarHeight,
  BarRole,
  createBar,
  measureNumberBeats,
} from '@/models/Bar';
import type { NoteElement, ScoreElement } from '@/models/Element';
import { MeasureNumber } from '@/models/Neumes';
import type { PageSetup } from '@/models/PageSetup';

import type { BarChange, BarList } from './BarEditing';
import {
  applyBarChanges,
  cycleBar,
  findNote,
  getBarAt,
  getBarChangesForInsertion,
  holdsBars,
  isMeasureEdge,
  isNote,
  mergeBars,
  positionAfter,
  positionBefore,
  toBarChange,
  toggleBarBefore,
  visibleBar,
} from './BarEditing';
import type { BeatBoundary, ElementBeatCount } from './BeatCounting';
import { beatsBetween, findBeatsEnd, isZeroBeatsBetween } from './BeatCounting';
import type { ImplicitMeasures } from './ImplicitMeasures';
import { findImplicitMeasureAt } from './ImplicitMeasures';
import {
  BarChangeSet,
  deleteMarkedBar,
  endsMeasureAt,
  findLastEdge,
  getMeasureExtent,
  getMeasureStartAt,
  insertsInsideMeasure,
  toggleMarkedMeasure,
} from './MarkedMeasures';
import type { BarStyle, Measure, MeasureDerivation } from './MeasureDerivation';
import {
  after,
  compare,
  findBoundaryAt,
  hidesMeasureStarts,
  isMeasureBreak,
  lowerBound,
} from './MeasureDerivation';
import { findMeasureAtElement, findMeasuresAroundBar } from './MeasureFeedback';
import type { MeasureNumberChange } from './MeasureNumbers';
import { getNumberForBeats } from './MeasureNumbers';

// Edits to the measures of a style where only unusual ones are marked (see
// numbersStartMeasures). A measure has a bar at both ends, like any marked
// measure (see MarkedMeasures), and mostly a number on its first neume. A
// number gets its bars once its beats are there.

/** An edit to numbered measures: one undo step. */
export interface NumberedMeasureEdit {
  bars: BarChange[];
  numbers: MeasureNumberChange[];
}

/** The beats and measures of a list, from its last layout. */
export interface MeasureAnalysis {
  counts: readonly ElementBeatCount[];
  derivation: MeasureDerivation;
}

const noEdit: NumberedMeasureEdit = { bars: [], numbers: [] };

const clearNumber = (note: NoteElement): MeasureNumberChange => ({
  note,
  measureNumber: null,
});

/** The first note after a position, up to another: it has the number. */
function getFirstNote(
  elements: readonly ScoreElement[],
  start: BeatBoundary,
  end: BeatBoundary,
) {
  const index = findNote(elements, start.index + 1, end.index, 1);
  return index === null ? null : (elements[index] as NoteElement);
}

// Where the bars at the ends of a measure are, or go. Where bars merge, the
// last starts the measure after them and the first ends the one before.
function getEnds(
  { boundaries }: Pick<MeasureDerivation, 'boundaries'>,
  start: BeatBoundary,
  end: BeatBoundary,
) {
  const barsAt = (position: BeatBoundary) =>
    findBoundaryAt(boundaries, position)?.bars.filter(({ bar }) =>
      isMeasureEdge(bar),
    ) ?? [];
  return {
    start: barsAt(start).at(-1)?.position ?? start,
    end: barsAt(end)[0]?.position ?? end,
  };
}

// Whether the bars of a measure are stored, unlike those of a number whose
// beats are not there yet.
function isMarked(
  list: BarList,
  { derivation }: MeasureAnalysis,
  measure: Measure,
) {
  const { start } = getEnds(derivation, measure.start, measure.end);
  return getBarAt(list, start)?.startsMeasure === true;
}

/**
 * The bars to store for numbers whose beats are there now (see
 * Measure.closesAt), from the bars and measures of the list near what changed.
 */
export function getNumberedMeasureBars(
  list: BarList,
  derivation: Pick<MeasureDerivation, 'boundaries' | 'measures'>,
): BarChange[] {
  const changes = new BarChangeSet(list, true);
  for (const measure of derivation.measures) {
    if (measure.closesAt !== null) {
      const { start, end } = getEnds(
        derivation,
        measure.start,
        measure.closesAt,
      );
      changes.markMeasure(start, end);
    }
  }
  return changes.toBarChanges();
}

// Removes a marked measure: its bars and its number.
function removeMeasure(
  list: BarList,
  { derivation }: MeasureAnalysis,
  measure: Measure,
): NumberedMeasureEdit {
  const { start, end } = getEnds(derivation, measure.start, measure.end);
  const changes = new BarChangeSet(list, true);
  changes.removeMeasure(start, end);
  const note = getFirstNote(list.elements, start, end);
  return {
    bars: changes.toBarChanges(),
    numbers: note?.measureNumber == null ? [] : [clearNumber(note)],
  };
}

// Moves the end of a marked measure.
function moveEnd(
  list: BarList,
  { derivation }: MeasureAnalysis,
  measure: Measure,
  to: BeatBoundary,
): BarChange[] {
  const { start, end } = getEnds(derivation, measure.start, measure.end);
  const changes = new BarChangeSet(list, true);
  const bar = getBarAt(list, end);
  changes.set(end, bar?.startsMeasure ? { ...bar, startOnly: true } : null);
  changes.clearBetween(start, to, isMeasureEdge);
  changes.markMeasure(start, to);
  return changes.toBarChanges();
}

// Where a marked measure would end with another number, or null if it cannot
// end there: no bar can go there, or another measure or section starts first.
function findNewEnd(
  { elements }: BarList,
  { counts, derivation: { measures } }: MeasureAnalysis,
  { start }: Measure,
  number: MeasureNumber,
) {
  const run = findBeatsEnd(counts, start, measureNumberBeats[number]);
  if (run.kind !== 'boundary') {
    return null;
  }
  const next =
    measures[lowerBound(measures, (m) => compare(m.start, start) <= 0)];
  if (next !== undefined && compare(next.start, run.position) < 0) {
    return null;
  }
  const isBroken = elements
    .slice(start.index + 1, run.position.index + 1)
    .some(isMeasureBreak);
  return isBroken ? null : run.position;
}

/**
 * Choosing a number on a note, again to remove it.
 *
 * - On the first neume of a measure: the same number removes the measure. Any
 *   other moves its end to where the number says, if it can go there.
 * - Elsewhere in a measure: the number replaces the measure.
 * - Elsewhere: the number gets its bars in the same undo step, or once its
 *   beats are there (see getNumberedMeasureBars).
 */
export function toggleTypedNumber(
  list: BarList,
  analysis: MeasureAnalysis | null,
  note: NoteElement,
  number: MeasureNumber,
): NumberedMeasureEdit {
  const measureNumber = note.measureNumber === number ? null : number;
  const numbers = [{ note, measureNumber }];
  const measure =
    analysis === null
      ? null
      : findMeasureAtElement(
          analysis.derivation.measures,
          list.elements.indexOf(note),
        );
  if (measure === null || !isMarked(list, analysis!, measure)) {
    return { bars: [], numbers };
  }
  const first = getFirstNote(list.elements, measure.start, measure.end);
  if (first !== note || measureNumber === null) {
    const removal = removeMeasure(list, analysis!, measure);
    return {
      bars: removal.bars,
      numbers: first === note ? numbers : [...removal.numbers, ...numbers],
    };
  }
  const end = findNewEnd(list, analysis!, measure, number);
  return {
    bars: end === null ? [] : moveEnd(list, analysis!, measure, end),
    numbers,
  };
}

/**
 * Bar (Ctrl/Cmd+B) on the selected elements start..end (inclusive): makes
 * their neumes a marked measure (see toggleMarkedMeasure), or removes the
 * measure they already are. Its number is the count of their beats, or none
 * if that is not a whole 2 to 8.
 */
export function toggleNumberedMeasure(
  list: BarList,
  analysis: MeasureAnalysis,
  start: number,
  end: number,
): NumberedMeasureEdit {
  const { elements } = list;
  const { counts, derivation } = analysis;
  const first = findNote(elements, start, end, 1);
  if (first === null) {
    return noEdit;
  }
  const extent = getMeasureExtent(list, first, end, true);
  const current = findMeasureAtElement(derivation.measures, first);
  if (
    current !== null &&
    isMarked(list, analysis, current) &&
    isZeroBeatsBetween(counts, current.start, extent.start) &&
    isZeroBeatsBetween(counts, current.end, extent.end)
  ) {
    return removeMeasure(list, analysis, current);
  }

  const numbers = new Map<NoteElement, MeasureNumberChange>();
  for (const measure of derivation.measures) {
    if (
      compare(measure.start, extent.end) < 0 &&
      compare(measure.end, extent.start) > 0 &&
      (compare(measure.start, extent.start) >= 0 ||
        isMarked(list, analysis, measure))
    ) {
      const note = getFirstNote(elements, measure.start, measure.end);
      if (note?.measureNumber != null) {
        numbers.set(note, clearNumber(note));
      }
    }
  }
  const note = elements[first] as NoteElement;
  const measureNumber = getNumberForBeats(
    beatsBetween(counts, extent.start, extent.end),
  );
  if (measureNumber !== null || note.measureNumber !== null) {
    numbers.set(note, { note, measureNumber });
  }
  return {
    bars: toggleMarkedMeasure(list, first, end, true),
    numbers: [...numbers.values()],
  };
}

type NumberedBarStyle = BarStyle &
  Pick<PageSetup, 'barHeight' | 'barMeasureSides'>;

/**
 * Deletes the bar at a position. One that ends a measure takes the measure and
 * its number with it. One of the user's own that also starts a measure stays,
 * hidden, for that; where bars are at both ends, the measure goes.
 */
export function deleteNumberedBar(
  list: BarList,
  position: BeatBoundary,
  style: NumberedBarStyle,
): NumberedMeasureEdit {
  const bar = getBarAt(list, position);
  const start = getMeasureStartAt(list, position);
  if (bar === null) {
    return noEdit;
  }
  if (start === null) {
    return { bars: [toBarChange(list, position, null)], numbers: [] };
  }
  if (
    compare(start, position) === 0 &&
    !bar.startOnly &&
    hidesMeasureStarts(style)
  ) {
    return {
      bars: [toBarChange(list, position, { ...bar, startOnly: true })],
      numbers: [],
    };
  }
  const note = getFirstNote(
    list.elements,
    start,
    after(list.elements.length - 1),
  );
  return {
    bars: deleteMarkedBar(list, position, true),
    numbers: note?.measureNumber == null ? [] : [clearNumber(note)],
  };
}

// Bar or Subdivision where a bar already starts or ends a measure: Bar deletes
// it, and Subdivision, which would divide nothing, does nothing. Null where
// the bar is only a bar.
function toggleMeasureEnd(
  list: BarList,
  position: BeatBoundary | null,
  role: BarRole,
  style: NumberedBarStyle,
): NumberedMeasureEdit | null {
  if (position === null || getMeasureStartAt(list, position) === null) {
    return null;
  }
  if (role === BarRole.Subdivision) {
    return noEdit;
  }
  return visibleBar(getBarAt(list, position)) === null
    ? null
    : deleteNumberedBar(list, position, style);
}

/**
 * Bar (Ctrl/Cmd+B) and Subdivision (Ctrl/Cmd+Shift+B) on a selected element,
 * as cycleBar, except that:
 *
 * - Bar on a neume of at most one beat that starts an implicit measure makes
 *   it a measure, a pick-up.
 * - Bar where a measure ends deletes it.
 */
export function toggleNumberedBar(
  list: BarList,
  analysis: MeasureAnalysis | null,
  implicit: ImplicitMeasures | null,
  element: ScoreElement,
  role: BarRole,
  style: NumberedBarStyle,
): NumberedMeasureEdit {
  const index = list.elements.indexOf(element);
  const half = style.barHeight === BarHeight.Half;
  const atEnd =
    toggleMeasureEnd(list, positionAfter(list, index, half), role, style) ??
    (isNote(element)
      ? toggleMeasureEnd(list, { index, position: 'inside' }, role, style)
      : null);
  if (atEnd !== null) {
    return atEnd;
  }
  if (
    role === BarRole.MeasureEdge &&
    analysis !== null &&
    implicit !== null &&
    isNote(element)
  ) {
    const { duration } = analysis.counts[index];
    const measure = findImplicitMeasureAt(implicit, index);
    if (
      measure !== null &&
      duration !== null &&
      duration > 0 &&
      duration <= 1 &&
      isZeroBeatsBetween(analysis.counts, measure.start, after(index - 1))
    ) {
      return {
        bars: toggleMarkedMeasure(list, index, index, true),
        numbers: [],
      };
    }
  }
  return {
    bars: cycleBar(list, element, role, style.barHeight),
    numbers: [],
  };
}

/** Bar Before and Subdivision Before, as toggleBarBefore. */
export function toggleNumberedBarBefore(
  list: BarList,
  element: ScoreElement,
  role: BarRole,
  style: NumberedBarStyle,
): NumberedMeasureEdit {
  const index = list.elements.indexOf(element);
  const half = style.barHeight === BarHeight.Half;
  const position = holdsBars(element)
    ? positionBefore(list.elements, index, half)
    : positionAfter(list, index, half);
  return (
    toggleMeasureEnd(list, position, role, style) ?? {
      bars: toggleBarBefore(list, element, role, style.barHeight),
      numbers: [],
    }
  );
}

/**
 * Corrects a measure with other beats than its number: either its end moves
 * to where the number says ('bar'), or the number becomes the counted beats
 * ('number').
 */
export function fitNumberedMeasure(
  list: BarList,
  analysis: MeasureAnalysis,
  measure: Measure,
  change: 'bar' | 'number',
): NumberedMeasureEdit {
  if (change === 'bar') {
    return canFitBar(measure)
      ? {
          bars: moveEnd(list, analysis, measure, measure.fitPosition!),
          numbers: [],
        }
      : noEdit;
  }
  const note = getFirstNote(list.elements, measure.start, measure.end);
  return note === null || !canFitNumber(measure)
    ? noEdit
    : {
        bars: [],
        numbers: [{ note, measureNumber: getNumberForBeats(measure.beats) }],
      };
}

/** Whether a measure's bar can go where its number says. */
export function canFitBar(measure: Measure) {
  return (
    measure.warnings.includes('beatsMismatch') && measure.fitPosition != null
  );
}

/** Whether a measure's number can be what its bars say. */
export function canFitNumber(measure: Measure) {
  return (
    measure.warnings.includes('beatsMismatch') &&
    getNumberForBeats(measure.beats) !== null
  );
}

/**
 * Whether elements put after element `index - 1`, while it is selected, go
 * before the bar after it. They do, unless the bar ends a measure that has all
 * its beats.
 */
export function insertsBeforeBar(
  list: BarList,
  analysis: MeasureAnalysis | null,
  index: number,
) {
  const position = after(index - 1);
  if (analysis === null || !endsMeasureAt(list, position)) {
    return true;
  }
  const measure = findMeasuresAroundBar(
    analysis.derivation,
    position.index,
  ).before;
  if (measure === null || measure.beats === null) {
    return false;
  }
  // One that needs a number can get one while it has fewer than the most.
  const most = measure.needsNumber
    ? measureNumberBeats[MeasureNumber.Eight]
    : 0;
  return measure.beats < (measure.expectedBeats ?? most);
}

/**
 * Keeps bars in place when elements are inserted at `index`, as
 * getBarChangesForInsertion. Elements put after a bar that starts a measure go
 * before that measure, since its number is on its first neume. `beforeBar`
 * says that they go before the bar there (see insertsBeforeBar).
 */
export function getNumberedInsertionChanges(
  list: BarList,
  index: number,
  inserted: readonly ScoreElement[],
  beforeBar: boolean,
): BarChange[] {
  const position = after(index - 1);
  const bar = getBarAt(list, position);
  if (index === 0 || beforeBar || !bar?.startsMeasure) {
    return getBarChangesForInsertion(list, index, inserted, {
      insideMeasure: beforeBar,
      merges: true,
    });
  }
  const last = inserted.at(-1);
  if (!holdsBars(last)) {
    return [];
  }
  return [
    toBarChange(
      list,
      position,
      bar.startOnly ? null : { ...bar, startsMeasure: false },
    ),
    {
      element: last,
      key: 'barAfter',
      value: mergeBars(
        last.barAfter,
        createBar(BarRole.MeasureEdge, {
          startsMeasure: true,
          startOnly: true,
        }),
      ),
    },
  ];
}

/**
 * Fits the measures of new elements to where they are about to be pasted: at
 * `index` in `destination`, before the bar there if `beforeBar`. Inside a
 * measure, only subdivisions stay. Elsewhere, a bar starts a measure only with
 * one to end it.
 */
export function fitPastedMeasures(
  elements: readonly ScoreElement[],
  destination: BarList,
  index: number,
  beforeBar: boolean,
) {
  if (insertsInsideMeasure(destination, after(index - 1), beforeBar)) {
    for (const element of elements) {
      if (isMeasureEdge(element.barAfter)) {
        element.barAfter = null;
      }
      if (isNote(element)) {
        element.measureNumber = null;
        if (isMeasureEdge(element.barInside)) {
          element.barInside = null;
        }
      }
    }
    return;
  }
  const list: BarList = { elements, startBar: null };
  const last = findLastEdge(list);
  if (last !== null && last.bar.startsMeasure) {
    const { position, bar } = last;
    applyBarChanges([
      toBarChange(
        list,
        position,
        bar.startOnly ? null : { ...bar, startsMeasure: false },
      ),
    ]);
  }
}
