import { toRaw } from 'vue';

import type { Bar } from '@/models/Bar';
import { BarRole, createBar } from '@/models/Bar';
import type { NoteElement, ScoreElement } from '@/models/Element';

import type { BarChange, BarList } from './BarEditing';
import { getBarAt, isNote, toBarChange, withRole } from './BarEditing';
import type { BeatBoundary, Beats, ElementBeatCount } from './BeatCounting';
import { beatsBetween, isZeroBeatsBetween } from './BeatCounting';
import { BarChangeSet } from './MarkedMeasures';
import type { Measure, MeasureDerivation } from './MeasureDerivation';
import {
  after,
  compare,
  hasMeasureNumber,
  isAtSectionStart,
  isMeasureBreak,
  lowerBound,
  startsAtNumber,
} from './MeasureDerivation';
import { findMeasureAtElement, findMeasuresAroundBar } from './MeasureFeedback';
import type { MeasureNumberChange } from './MeasureNumbers';
import { getNumberForBeats } from './MeasureNumbers';

// Edits to numbered measures, where numbers start measures (see
// numbersStartMeasures). A number forms its measure, whose closing bar is
// worked out (see Measure.closedByNumber), so most of these edits change only
// the number.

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

const isEdge = (bar: Bar | null): bar is Bar =>
  bar?.role === BarRole.MeasureEdge;

// The note with the number, or waiting for one, that starts a measure. What
// lies before it in the measure takes no beats.
function getNumberedNote(elements: readonly ScoreElement[], measure: Measure) {
  for (
    let index = measure.start.index + 1;
    index <= measure.end.index;
    index++
  ) {
    const element = elements[index];
    if (isNote(element) && hasMeasureNumber(element)) {
      return element;
    }
  }
  return null;
}

/** The changes that remove the stored measure edges at a measure's end. */
export function getEndBarRemovals(
  list: BarList,
  boundaries: MeasureDerivation['boundaries'],
  { end }: Measure,
): BarChange[] {
  const boundary =
    boundaries[
      lowerBound(
        boundaries,
        ({ bars }) => compare(bars.at(-1)!.position, end) < 0,
      )
    ];
  return boundary === undefined ||
    !boundary.bars.some(({ position }) => compare(position, end) === 0)
    ? []
    : boundary.bars
        .filter(({ bar }) => isEdge(bar))
        .map(({ position }) => toBarChange(list, position, null));
}

const clearNumber = (note: NoteElement): MeasureNumberChange => ({
  note,
  measureNumber: null,
  measureNumberPending: false,
});

// Removes a numbered measure: its number and the bar that closes it.
function removeMeasure(
  list: BarList,
  { derivation }: MeasureAnalysis,
  measure: Measure,
): NumberedMeasureEdit {
  const note = getNumberedNote(list.elements, measure);
  return {
    bars: measure.endBar
      ? getEndBarRemovals(list, derivation.boundaries, measure)
      : [],
    numbers: note === null ? [] : [clearNumber(note)],
  };
}

// The measure that ends at the bar at a position.
function findMeasureEndingAt(
  { derivation }: MeasureAnalysis,
  position: BeatBoundary,
) {
  if (position.position === 'after') {
    return findMeasuresAroundBar(derivation, position.index).before;
  }
  const { measures } = derivation;
  const measure =
    measures[lowerBound(measures, ({ end }) => compare(end, position) < 0)];
  return measure !== undefined && compare(measure.end, position) === 0
    ? measure
    : null;
}

// Whether a closed measure's bar is where its number says, or the only end it
// has while it waits for a number.
function endsAtItsBar(measure: Measure) {
  return (
    startsAtNumber(measure) &&
    measure.endBar &&
    !measure.warnings.includes('beatsMismatch')
  );
}

/**
 * Deletes the bar at a position. The bar that closes a numbered measure takes
 * the number with it. One that closes it at another number of beats goes
 * alone, and the measure then ends where its number says.
 */
export function deleteNumberedBar(
  list: BarList,
  analysis: MeasureAnalysis | null,
  position: BeatBoundary,
): NumberedMeasureEdit {
  const stored = getBarAt(list, position);
  const measure =
    analysis === null ? null : findMeasureEndingAt(analysis, position);
  if (
    measure !== null &&
    endsAtItsBar(measure) &&
    (stored === null || isEdge(stored))
  ) {
    const edit = removeMeasure(list, analysis!, measure);
    if (edit.numbers.length > 0) {
      return edit;
    }
  }
  return stored === null
    ? noEdit
    : { bars: [toBarChange(list, position, null)], numbers: [] };
}

/**
 * Whether the bar at a position closes a numbered measure, so that Bar there
 * deletes the measure (see deleteNumberedBar).
 */
export function closesNumberedMeasure(
  list: BarList,
  analysis: MeasureAnalysis | null,
  position: BeatBoundary,
) {
  if (analysis === null || position.index < 0) {
    return false;
  }
  const before = findMeasureEndingAt(analysis, position);
  return (
    before !== null &&
    endsAtItsBar(before) &&
    (before.closedByNumber
      ? compare(before.end, position) === 0
      : isEdge(getBarAt(list, position)))
  );
}

/**
 * Replaces a bar that closes a numbered measure too early or too late: either
 * the bar goes, so that the measure ends where its number says ('bar'), or
 * the number becomes the counted beats ('number').
 */
export function fitNumberedMeasure(
  list: BarList,
  { derivation }: MeasureAnalysis,
  measure: Measure,
  change: 'bar' | 'number',
): NumberedMeasureEdit {
  const bars = getEndBarRemovals(list, derivation.boundaries, measure);
  if (change === 'bar') {
    return canFitBar(measure) ? { bars, numbers: [] } : noEdit;
  }
  const note = getNumberedNote(list.elements, measure);
  return note === null || !canFitNumber(measure)
    ? noEdit
    : {
        bars,
        numbers: [{ note, measureNumber: getNumberForBeats(measure.beats) }],
      };
}

/** Whether a measure's bar can go where its number says. */
export function canFitBar(measure: Measure) {
  return (
    measure.warnings.includes('beatsMismatch') && measure.fitPosition != null
  );
}

/** Whether a measure's number can be what its bar says. */
export function canFitNumber(measure: Measure) {
  return (
    measure.warnings.includes('beatsMismatch') &&
    getNumberForBeats(measure.beats) !== null
  );
}

// The first note at or after `index`, up to `last`, going by `step`.
function findNote(
  elements: readonly ScoreElement[],
  index: number,
  last: number,
  step: 1 | -1,
) {
  for (let i = index; step > 0 ? i <= last : i >= last; i += step) {
    if (isNote(elements[i])) {
      return i;
    }
  }
  return null;
}

// Where the selected notes end, and their beats. When the next neume has a
// split point and its first note finishes the last beat, as in the running
// elaphron, the measure ends inside it.
function getSelectionEnd(
  elements: readonly ScoreElement[],
  counts: readonly ElementBeatCount[],
  start: BeatBoundary,
  last: number,
): { end: BeatBoundary; beats: Beats } {
  const end = after(last);
  const beats = beatsBetween(counts, start, end);
  if (beats !== null && !Number.isInteger(beats)) {
    let next = last + 1;
    while (
      next < elements.length &&
      !isNote(elements[next]) &&
      !isMeasureBreak(elements[next])
    ) {
      next++;
    }
    const inside: BeatBoundary = { index: next, position: 'inside' };
    const withSplit =
      next < elements.length && counts[next].splitOffset != null
        ? beatsBetween(counts, start, inside)
        : null;
    if (withSplit !== null && Number.isInteger(withSplit)) {
      return { end: inside, beats: withSplit };
    }
  }
  return { end, beats };
}

/**
 * Bar (Ctrl/Cmd+B) on the selected elements start..end (inclusive): makes
 * their neumes a numbered measure, or removes the measure they already are.
 *
 * - The number is the count of their beats. If that is not a whole 2 to 8,
 *   the measure waits for a number and keeps a bar at its end (see
 *   getPendingNumberChanges).
 * - Measures do not overlap: a new one replaces those it overlaps, and bars
 *   within it go. Subdivisions stay.
 * - An upbeat, at most one beat at the start of a section, gets only a bar.
 */
export function toggleNumberedMeasure(
  list: BarList,
  analysis: MeasureAnalysis,
  start: number,
  end: number,
): NumberedMeasureEdit {
  const elements = toRaw(list.elements);
  const { counts, derivation } = analysis;
  const first = findNote(elements, start, end, 1);
  const last = findNote(elements, end, start, -1);
  if (first === null || last === null) {
    return noEdit;
  }
  const from = after(first - 1);
  const { end: to, beats } = getSelectionEnd(elements, counts, from, last);

  // Whether a boundary is where the selection ends.
  const isAtEnd = (position: BeatBoundary) =>
    compare(position, to) <= 0
      ? isZeroBeatsBetween(counts, position, to)
      : isZeroBeatsBetween(counts, to, position);

  const current = findMeasureAtElement(derivation.measures, first);
  if (
    current !== null &&
    startsAtNumber(current) &&
    current.endBar &&
    hasMeasureNumber(elements[first] as NoteElement) &&
    isAtEnd(current.end)
  ) {
    return removeMeasure(list, analysis, current);
  }

  const numbers = new Map<NoteElement, MeasureNumberChange>();
  const changes = new BarChangeSet(list);
  const { measures } = derivation;
  for (
    let i = lowerBound(measures, (m) => compare(m.end, from) <= 0);
    i < measures.length && compare(measures[i].start, to) < 0;
    i++
  ) {
    const measure = measures[i];
    const note = getNumberedNote(elements, measure);
    // An open measure from before the selection reaches it only because
    // nothing ended it sooner, so it stays.
    if (
      note === null ||
      (!measure.endBar && compare(measure.start, from) < 0)
    ) {
      continue;
    }
    numbers.set(note, clearNumber(note));
    if (measure.endBar) {
      for (const change of getEndBarRemovals(
        list,
        derivation.boundaries,
        measure,
      )) {
        changes.add(change);
      }
    }
  }
  changes.clearBetween(from, to, isEdge);

  // The stored bars at the end, which can be past elements without beats.
  const atEnd: BeatBoundary[] = [];
  if (getBarAt(list, to) !== null) {
    atEnd.push(to);
  }
  for (
    let index = to.index + 1;
    to.position === 'after' &&
    index < elements.length &&
    counts[index].duration === 0 &&
    !isMeasureBreak(elements[index]);
    index++
  ) {
    if (isEdge(elements[index].barAfter)) {
      atEnd.push(after(index));
    }
  }
  const edgeAtEnd = atEnd.find((position) => isEdge(getBarAt(list, position)));
  const keepBar = () => {
    if (edgeAtEnd === undefined) {
      const bar = getBarAt(list, to);
      changes.set(
        to,
        bar === null
          ? createBar(BarRole.MeasureEdge)
          : withRole(bar, BarRole.MeasureEdge),
      );
    } else {
      changes.set(edgeAtEnd, getBarAt(list, edgeAtEnd));
    }
  };

  const note = elements[first] as NoteElement;
  const number = getNumberForBeats(beats);
  if (
    beats !== null &&
    beats <= 1 &&
    isAtSectionStart(elements, counts, first)
  ) {
    if (edgeAtEnd === undefined || numbers.size > 0) {
      keepBar();
    } else {
      changes.set(edgeAtEnd, null);
    }
  } else if (number !== null) {
    atEnd.forEach((position) => changes.set(position, null));
    numbers.set(note, {
      note,
      measureNumber: number,
      measureNumberPending: false,
    });
  } else {
    keepBar();
    numbers.set(note, {
      note,
      measureNumber: null,
      measureNumberPending: true,
    });
  }
  return { bars: changes.toBarChanges(), numbers: [...numbers.values()] };
}

/**
 * Drops the waiting number of each measure among new elements about to be
 * pasted whose closing bar is not among them: nothing else says where it
 * ends.
 */
export function dropOpenPendingMeasures(elements: readonly ScoreElement[]) {
  let open: NoteElement | null = null;
  const drop = () => {
    if (open !== null) {
      open.measureNumberPending = false;
    }
  };
  for (const element of elements) {
    if (isMeasureBreak(element)) {
      drop();
      open = null;
    }
    if (isNote(element)) {
      if (hasMeasureNumber(element)) {
        drop();
        open = element.measureNumber == null ? element : null;
      }
      if (isEdge(element.barInside) && open !== element) {
        open = null;
      }
    }
    if (isEdge(element.barAfter)) {
      open = null;
    }
  }
  drop();
}
