import { measureNumberBeats } from '@/models/Bar';
import type { NoteElement, ScoreElement } from '@/models/Element';
import type { MeasureNumber } from '@/models/Neumes';
import type { PageSetup } from '@/models/PageSetup';

import type { BarChange, BarList } from './BarEditing';
import {
  applyBarChanges,
  createStartBar,
  findNote,
  getBarAt,
  getBarChangesForInsertion,
  holdsBars,
  isMeasureEdge,
  isNote,
  mergeBars,
  toBarChange,
  withoutEnd,
  withoutStart,
} from './BarEditing';
import type { BeatBoundary, ElementBeatCount } from './BeatCounting';
import { beatsBetween, findBeatsEnd, isZeroBeatsBetween } from './BeatCounting';
import { findHeldEnd, startsStretch } from './ImplicitMeasures';
import {
  BarChangeSet,
  edgeBeside,
  endsMeasureAt,
  findLastEdge,
  getMeasureAtBar,
  getMeasureExtent,
  insertsInsideMeasure,
  markMeasureAt,
} from './MarkedMeasures';
import type { BarStyle, Measure, MeasureDerivation } from './MeasureDerivation';
import {
  after,
  compare,
  findBoundaryAt,
  findFirstNote,
  getNumberedStart,
  hidesMeasureStarts,
  isMarkedMeasureSpan,
  isMeasureBreak,
  lowerBound,
  MAX_MEASURE_BEATS,
} from './MeasureDerivation';
import { findMeasureAt, findMeasuresAroundBar } from './MeasureFeedback';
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
interface MeasureAnalysis {
  counts: readonly ElementBeatCount[];
  derivation: MeasureDerivation;
}

/** A MeasureAnalysis with the measures to show in the editor. */
export interface BarAnalysis extends MeasureAnalysis {
  /**
   * Those of the derivation and, where numbers start measures, the implicit
   * ones between them.
   */
  measures: readonly Measure[];
}

const noEdit: NumberedMeasureEdit = { bars: [], numbers: [] };

const clearNumber = (note: NoteElement): MeasureNumberChange => ({
  note,
  measureNumber: null,
});

// The first note of a measure: it has the number.
function getFirstNote(
  elements: readonly ScoreElement[],
  start: BeatBoundary,
  end: BeatBoundary,
) {
  const index = findFirstNote(elements, { start, end });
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
  const changes = new BarChangeSet(list);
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
  const changes = new BarChangeSet(list);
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
  const changes = new BarChangeSet(list);
  changes.set(end, withoutEnd(getBarAt(list, end)));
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
  if (analysis === null) {
    return { bars: [], numbers };
  }
  const measure = findMeasureAt(
    analysis.derivation.measures,
    getNumberedStart(list.elements, list.elements.indexOf(note)),
  );
  if (measure === null || !isMarked(list, analysis, measure)) {
    return { bars: [], numbers };
  }
  const first = getFirstNote(list.elements, measure.start, measure.end);
  if (first !== note || measureNumber === null) {
    const removal = removeMeasure(list, analysis, measure);
    return {
      bars: removal.bars,
      numbers: first === note ? numbers : [...removal.numbers, ...numbers],
    };
  }
  const end = findNewEnd(list, analysis, measure, number);
  return {
    bars: end === null ? [] : moveEnd(list, analysis, measure, end),
    numbers,
  };
}

/**
 * Bar (Ctrl/Cmd+B) on the selected elements start..end (inclusive): makes
 * their neumes a marked measure (see getMeasureExtent), or removes the
 * measure they already are. Its number is the count of their beats, or none
 * if that is not a whole 2 to 12.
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
  const extent = getMeasureExtent(list, first, end);
  const current = findMeasureAt(derivation.measures, extent.start);
  if (
    current !== null &&
    isMarked(list, analysis, current) &&
    isZeroBeatsBetween(counts, current.start, extent.start) &&
    isZeroBeatsBetween(counts, current.end, extent.end)
  ) {
    return removeMeasure(list, analysis, current);
  }

  return markNumberedMeasure(
    list,
    analysis,
    extent,
    elements[first] as NoteElement,
  );
}

// Makes `extent` a marked measure, numbered on `note`, its first, with the
// count of its beats if that is a whole 2 to 12. The measures it overlaps lose
// their numbers.
function markNumberedMeasure(
  list: BarList,
  analysis: MeasureAnalysis,
  extent: { start: BeatBoundary; end: BeatBoundary },
  note: NoteElement,
): NumberedMeasureEdit {
  const { elements } = list;
  const { counts, derivation } = analysis;
  const numbers = new Map<NoteElement, MeasureNumberChange>();
  for (const measure of derivation.measures) {
    if (
      compare(measure.start, extent.end) < 0 &&
      compare(measure.end, extent.start) > 0 &&
      (compare(measure.start, extent.start) >= 0 ||
        isMarked(list, analysis, measure))
    ) {
      const first = getFirstNote(elements, measure.start, measure.end);
      if (first?.measureNumber != null) {
        numbers.set(first, clearNumber(first));
      }
    }
  }
  const measureNumber = getNumberForBeats(
    beatsBetween(counts, extent.start, extent.end),
  );
  if (measureNumber !== null || note.measureNumber !== null) {
    numbers.set(note, { note, measureNumber });
  }
  return {
    bars: markMeasureAt(list, extent),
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
  if (bar === null) {
    return noEdit;
  }
  const measure = getMeasureAtBar(list, position);
  if (measure === null) {
    return { bars: [toBarChange(list, position, null)], numbers: [] };
  }
  const { start, end } = measure;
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
  const changes = new BarChangeSet(list);
  changes.removeMeasure(start, end, { dropsStartBar: true });
  const note = getFirstNote(list.elements, start, end);
  return {
    bars: changes.toBarChanges(),
    numbers: note?.measureNumber == null ? [] : [clearNumber(note)],
  };
}

/**
 * A fix offered on a measure warning: for a numbered measure with other beats
 * than its number, its end moves to where the number says ('bar'), or the
 * number becomes the counted beats ('number'). An implicit measure held over
 * its bar, or with beats left over (see ImplicitMeasures), is marked as it is
 * ('number'): numbered, or without a number for one beat, such as a pick-up.
 * One held over its bar can instead be numbered only up to the held neume
 * ('held'). Both are what Bar (Ctrl/Cmd+B) on those neumes would do.
 */
export type MeasureFix = 'bar' | 'number' | 'held';

/**
 * How a fix offered on a measure warning reads: fit the bar ('fitBar'), change
 * the number ('fitNumber'), number an implicit measure ('number'), mark one
 * beat as a pick-up ('pickUp') or a 1-beat measure ('oneBeat'), or number up
 * to the held neume ('held').
 */
type MeasureFixKind =
  'fitBar' | 'fitNumber' | 'number' | 'pickUp' | 'oneBeat' | 'held';

/** A fix that applies to a measure, with the beats it gives it. */
export interface MeasureFixOption {
  change: MeasureFix;
  kind: MeasureFixKind;
  beats: number;
}

/** Applies a fix that getMeasureFixes offers. */
export function fitNumberedMeasure(
  list: BarList,
  analysis: MeasureAnalysis,
  measure: Measure,
  change: MeasureFix,
): NumberedMeasureEdit {
  const fix = findFix(analysis.counts, measure, change);
  if (fix === null) {
    return noEdit;
  }
  if (change === 'bar') {
    return { bars: moveEnd(list, analysis, measure, fix.end), numbers: [] };
  }
  const note = getFirstNote(list.elements, measure.start, measure.end);
  if (note === null) {
    return noEdit;
  }
  if (measure.implicit) {
    return markNumberedMeasure(
      list,
      analysis,
      { start: measure.start, end: endBesideLastNote(list, fix.end) },
      note,
    );
  }
  return {
    bars: [],
    numbers: [{ note, measureNumber: getNumberForBeats(fix.beats) }],
  };
}

// An implicit measure ends after the martyriae and the like that follow its
// last neume. Bar (see getMeasureExtent) ends it right after the neume, or at
// a bar already beyond them, so a fix stores its bar there too.
function endBesideLastNote(list: BarList, end: BeatBoundary): BeatBoundary {
  if (end.position === 'inside' || isNote(list.elements[end.index])) {
    return end;
  }
  const last = findNote(list.elements, end.index, 0, -1);
  return last === null ? end : (edgeBeside(list, last, 1) ?? after(last));
}

/** The fixes offered on a measure's warning, the main one first. */
export function getMeasureFixes(
  { counts, measures }: Pick<BarAnalysis, 'counts' | 'measures'>,
  measure: Measure,
): MeasureFixOption[] {
  const order: MeasureFix[] = measure.implicit
    ? ['number', 'held']
    : ['bar', 'number'];
  return order.flatMap((change) => {
    const fix = findFix(counts, measure, change);
    if (fix === null) {
      return [];
    }
    const kind: MeasureFixKind =
      change !== 'number'
        ? change === 'bar'
          ? 'fitBar'
          : 'held'
        : !measure.implicit
          ? 'fitNumber'
          : fix.beats !== 1
            ? 'number'
            : startsStretch(measures, measure)
              ? 'pickUp'
              : 'oneBeat';
    return [{ change, kind, beats: fix.beats }];
  });
}

// Whether a measure starts with the first note of a neume with a split point.
function startsBeforeSplitPoint(
  counts: readonly ElementBeatCount[],
  { start, end }: Measure,
) {
  if (start.position === 'inside') {
    return false;
  }
  let first = start.index + 1;
  while (first < end.index && counts[first].duration === 0) {
    first++;
  }
  return counts[first].splitOffset !== undefined;
}

// Where a fix ends a measure, with the beats it gives it, or null if it does
// not apply (see MeasureFix).
function findFix(
  counts: readonly ElementBeatCount[],
  measure: Measure,
  change: MeasureFix,
): { end: BeatBoundary; beats: number } | null {
  const isHeld = measure.warnings.includes('heldOverBar');
  if (isHeld || measure.warnings.includes('oddBeats')) {
    // Bar never starts a measure directly before a neume with a split point.
    if (measure.beats === null || startsBeforeSplitPoint(counts, measure)) {
      return null;
    }
    const fixed =
      change === 'number'
        ? { end: measure.end, beats: measure.beats }
        : change === 'held' && isHeld
          ? findHeldEnd(counts, measure)
          : null;
    // One beat needs no number: a pick-up, say.
    return fixed !== null &&
      (fixed.beats === 1 || getNumberForBeats(fixed.beats) !== null) &&
      isMarkedMeasureSpan(fixed.beats, measure.start, fixed.end)
      ? fixed
      : null;
  }
  if (!measure.warnings.includes('beatsMismatch')) {
    return null;
  }
  switch (change) {
    case 'bar':
      return measure.fitPosition !== null && measure.expectedBeats !== null
        ? { end: measure.fitPosition, beats: measure.expectedBeats }
        : null;
    case 'number':
      return measure.beats !== null && getNumberForBeats(measure.beats) !== null
        ? { end: measure.end, beats: measure.beats }
        : null;
    case 'held':
      return null;
  }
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
  const most = measure.needsNumber ? MAX_MEASURE_BEATS : 0;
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
    toBarChange(list, position, withoutStart(bar)),
    {
      element: last,
      key: 'barAfter',
      value: mergeBars(last.barAfter, createStartBar()),
    },
  ];
}

/**
 * Fits the measures of new elements to where they are about to be pasted: at
 * `index` in `destination`, before the bar there if `beforeBar`. Inside a
 * measure, no pasted bars stay. Elsewhere, a bar starts a measure only with one
 * to end it.
 */
export function fitPastedMeasures(
  elements: readonly ScoreElement[],
  destination: BarList,
  index: number,
  beforeBar: boolean,
) {
  if (insertsInsideMeasure(destination, after(index - 1), beforeBar)) {
    for (const element of elements) {
      element.barAfter = null;
      if (isNote(element)) {
        element.barInside = null;
        element.measureNumber = null;
      }
    }
    return;
  }
  const list: BarList = { elements, startBar: null };
  const last = findLastEdge(list);
  if (last !== null && last.bar.startsMeasure) {
    const { position, bar } = last;
    applyBarChanges([toBarChange(list, position, withoutStart(bar))]);
  }
}
