import type { ScoreElement } from '@/models/Element';
import { ElementType } from '@/models/Element';

import { findNote, holdsBars } from './BarEditing';
import type { BeatBoundary, Beats, ElementBeatCount } from './BeatCounting';
import { beatsBetween, knownBeatsUpTo } from './BeatCounting';
import { isOpenMeasure } from './ImplicitMeasures';
import type {
  Measure,
  MeasureDerivation,
  MeasureWarning,
} from './MeasureDerivation';
import {
  after,
  compare,
  findBoundaryAt,
  getMeasureNumber,
  getNumberRange,
  getSectionMeasureCount,
  isLongMeasure,
  lowerBound,
  MAX_MEASURE_BEATS,
} from './MeasureDerivation';

// Editor-only feedback about measures: the current measure, the status bar
// text, tint spans and warning markers.
// Nothing here is printed or exported.

/**
 * The measure an element belongs to: the one its start falls in. A neume with
 * a bar inside it belongs to the measure it starts in.
 */
export function findMeasureAtElement(
  measures: readonly Measure[],
  index: number,
): Measure | null {
  return findMeasureAt(measures, after(index - 1));
}

/** The measure that goes on after a position. */
export function findMeasureAt(
  measures: readonly Measure[],
  position: BeatBoundary,
): Measure | null {
  const measure =
    measures[lowerBound(measures, (m) => compare(m.start, position) <= 0) - 1];
  return measure !== undefined && compare(position, measure.end) < 0
    ? measure
    : null;
}

/** The measures ending and starting at the bar after element `index`. */
export function findMeasuresAroundBar(
  derivation: MeasureDerivation,
  index: number,
  measures: readonly Measure[] = derivation.measures,
): FocusedMeasures {
  const boundary = findBoundaryAt(derivation.boundaries, after(index));
  const positions =
    boundary === undefined
      ? [after(index)]
      : [boundary.position, ...boundary.bars.map(({ position }) => position)];
  // Measures are in order and do not overlap, so starts and ends are both
  // in order.
  const find = (key: (measure: Measure) => BeatBoundary) => {
    for (const position of positions) {
      const measure =
        measures[lowerBound(measures, (m) => compare(key(m), position) < 0)];
      if (measure !== undefined && compare(key(measure), position) === 0) {
        return measure;
      }
    }
    return null;
  };

  return { before: find((m) => m.end), after: find((m) => m.start) };
}

/** The measures around a focus: one or both sides of a bar. */
interface FocusedMeasures {
  /** The measure an element is in, or the one a bar ends. */
  before: Measure | null;
  /** The measure a bar starts. */
  after: Measure | null;
}

/**
 * The measures at an element or bar, among those shown (see
 * BarAnalysis.measures).
 */
export function findFocusedMeasures(
  derivation: MeasureDerivation,
  measures: readonly Measure[],
  focus: MeasureFocus,
): FocusedMeasures {
  return focus.kind === 'element'
    ? {
        before:
          findMarkedMeasureInside(derivation, measures, focus.index) ??
          findMeasureAtElement(measures, focus.index),
        after: null,
      }
    : findMeasuresAroundBar(derivation, focus.index, measures);
}

// The marked measure that starts inside a neume, where only unusual measures
// are marked: typing a number or using Bar on the neume acts on that one (see
// getNumberedStart).
function findMarkedMeasureInside(
  { numbered }: MeasureDerivation,
  measures: readonly Measure[],
  index: number,
) {
  const start: BeatBoundary = { index, position: 'inside' };
  const measure = numbered ? null : findMeasureAt(measures, start);
  return measure !== null &&
    !measure.implicit &&
    compare(measure.start, start) === 0
    ? measure
    : null;
}

/** Formats a beat count for display; unknown beats are "?". */
export function formatBeats(beats: Beats) {
  if (beats == null) {
    return '?';
  }
  return `${Math.round(beats * 100) / 100}`;
}

/**
 * A measure's beats, as "4", "2+2+2" with subdivisions, or "?". Not for a
 * long measure, whose beats are not counted.
 */
export function getBeatsLabel(measure: Measure) {
  return measure.parts.length > 1
    ? measure.parts.map(formatBeats).join('+')
    : formatBeats(measure.beats);
}

type MeasureStatus =
  /**
   * `Measure 12 of 40 . beat 3 of 4`, or `Measure . beat 2 of 3` when
   * measures are not numbered (Simonos Petras). `of` is the typed number if
   * there is one, else the beats label. A null beat is "?".
   */
  | {
      kind: 'measure';
      number: number | null;
      count: number | null;
      beat: number | null;
      of: string;
    }
  /** `Measure 41 . 3 beats so far`: a measure without its closing bar. */
  | { kind: 'inProgress'; number: number | null; beats: Beats }
  /**
   * `Measure 12 of 40 . more than 12 beats`, or without the numbers: a long
   * measure.
   */
  | { kind: 'long'; number: number | null; count: number | null }
  /** `Bar . measures 11 | 12`. */
  | { kind: 'bar'; before: number | null; after: number | null };

export type MeasureFocus =
  | { kind: 'element'; index: number }
  /** The bar after element `index`. */
  | { kind: 'bar'; index: number };

/**
 * The status bar's measure section for an element or a bar. Null when the
 * focus is in no measure (unmarked, or the None style): the section is
 * hidden. `measures` are those at the focus (see findFocusedMeasures).
 */
export function getMeasureStatus(
  derivation: MeasureDerivation,
  counts: readonly ElementBeatCount[],
  focus: MeasureFocus,
  measures = findFocusedMeasures(derivation, derivation.measures, focus),
): MeasureStatus | null {
  const numberOf = (measure: Measure | null) =>
    measure == null ? null : getMeasureNumber(derivation, measure);

  if (focus.kind === 'bar') {
    if (measures.before == null && measures.after == null) {
      return null;
    }
    return {
      kind: 'bar',
      before: numberOf(measures.before),
      after: numberOf(measures.after),
    };
  }

  const measure = measures.before;
  if (measure == null) {
    return null;
  }
  const number = numberOf(measure);
  const count =
    number == null ? null : getSectionMeasureCount(derivation, measure.section);

  if (isLongMeasure(measure)) {
    return { kind: 'long', number, count };
  }

  if (isOpenMeasure(measure) && measure.expectedBeats == null) {
    return { kind: 'inProgress', number, beats: measure.beats };
  }

  return {
    kind: 'measure',
    number,
    count,
    beat: getBeatNumber(measure, counts, focus.index),
    of:
      measure.expectedBeats != null
        ? `${measure.expectedBeats}`
        : getBeatsLabel(measure),
  };
}

/**
 * The 1-based beat an element starts on within its measure. An element that
 * takes no time reports the beat it follows, and a neume that the measure
 * starts inside is on its first beat. Null when uncountable, or past
 * MAX_MEASURE_BEATS known beats into a long measure.
 */
function getBeatNumber(
  measure: Measure,
  counts: readonly ElementBeatCount[],
  index: number,
) {
  const start = after(index - 1);
  if (compare(start, measure.start) < 0) {
    return 1;
  }
  if (
    isLongMeasure(measure) &&
    knownBeatsUpTo(counts, measure.start, start, MAX_MEASURE_BEATS) >
      MAX_MEASURE_BEATS
  ) {
    return null;
  }
  const elapsed = beatsBetween(counts, measure.start, start);
  if (elapsed == null) {
    return null;
  }
  // beatsBetween snaps to 1/12 beat, so whole-number totals compare exactly.
  if (counts[index]?.duration === 0 && elapsed > 0) {
    return Math.ceil(elapsed);
  }
  return Math.floor(elapsed) + 1;
}

type MeasureSpanKind = 'current' | 'even' | 'odd';

/** A measure to tint, from its start boundary to its end boundary. */
export interface MeasureSpan {
  start: BeatBoundary;
  end: BeatBoundary;
  /** The first and last tinted elements of the measure. */
  first: number;
  last: number;
  kind: MeasureSpanKind;
  /** The measure has no closing bar yet: draw a dashed end. */
  open: boolean;
}

function toSpan(
  elements: readonly ScoreElement[],
  measure: Measure,
  kind: MeasureSpanKind,
  open: boolean,
): MeasureSpan | null {
  // From each end, so that a long measure is not walked.
  let { first } = getNumberRange(measure);
  while (first <= measure.end.index && !holdsBars(elements[first])) {
    first++;
  }
  if (first > measure.end.index) {
    return null;
  }
  let last = measure.end.index;
  while (!holdsBars(elements[last])) {
    last--;
  }
  return { start: measure.start, end: measure.end, first, last, kind, open };
}

/**
 * The tint spans: with Highlight All Measures, every measure alternating even and
 * odd; then the current measures (drawn on top). Measures without a neume or
 * martyria have no span.
 */
export function getMeasureSpans(
  elements: readonly ScoreElement[],
  measures: readonly Measure[],
  current: readonly Measure[],
  showAll: boolean,
): MeasureSpan[] {
  const spans: (MeasureSpan | null)[] = [];
  if (showAll) {
    measures.forEach((measure, i) =>
      spans.push(
        toSpan(elements, measure, i % 2 === 0 ? 'even' : 'odd', false),
      ),
    );
  }
  for (const measure of current) {
    spans.push(toSpan(elements, measure, 'current', isOpenMeasure(measure)));
  }
  return spans.filter((span) => span != null);
}

/**
 * The spans indexed by their tinted elements, so that each line finds the
 * spans it shows without visiting the rest.
 */
export interface MeasureSpanIndex {
  spans: readonly MeasureSpan[];
  /** Span positions in `spans`, ordered by first element. */
  order: number[];
  /** The largest last element among order[0..i]. */
  reach: number[];
}

export function indexMeasureSpans(
  spans: readonly MeasureSpan[],
): MeasureSpanIndex {
  const order = spans
    .map((_, i) => i)
    .sort((a, b) => spans[a].first - spans[b].first);
  const reach: number[] = [];
  order.forEach((spanIndex, i) => {
    reach.push(Math.max(reach[i - 1] ?? -1, spans[spanIndex].last));
  });
  return { spans, order, reach };
}

/**
 * The positions in `index.spans` of the spans holding any tinted element in
 * [first, last], in their order there (later spans draw on top).
 */
export function findMeasureSpans(
  index: MeasureSpanIndex,
  first: number,
  last: number,
): number[] {
  const { spans, order, reach } = index;
  // Spans from `end` on start after `last`.
  const end = lowerBound(order, (i) => spans[i].first <= last);
  const found: number[] = [];
  // Measures do not overlap, so this stops after the spans on the line and
  // the current measures among them.
  for (let i = end - 1; i >= 0 && reach[i] >= first; i--) {
    if (spans[order[i]].last >= first) {
      found.push(order[i]);
    }
  }
  return found.sort((a, b) => a - b);
}

/** An element on a line, for tint geometry. */
interface BandElement {
  index: number;
  x: number;
  width: number;
}

/** A span's tint on one line, in the line's x coordinates. */
interface MeasureBand {
  left: number;
  right: number;
  /** The measure continues from the previous line: square start. */
  continuesBefore: boolean;
  /** The measure continues on the next line: square end. */
  continuesAfter: boolean;
}

/**
 * The part of a span on one line, or null if none of the span's tinted
 * elements is on it. A span starting or ending inside a neume covers half of
 * it. `lineTinted` are the line's tinted elements in order.
 */
export function getMeasureBand(
  lineTinted: readonly BandElement[],
  span: Pick<MeasureSpan, 'start' | 'end' | 'first' | 'last'>,
): MeasureBand | null {
  const covered = lineTinted.filter(
    (element) => element.index >= span.first && element.index <= span.last,
  );
  if (covered.length === 0) {
    return null;
  }

  const head = covered[0];
  const tail = covered[covered.length - 1];
  const middle = (element: BandElement) => element.x + element.width / 2;

  return {
    left:
      span.start.position === 'inside' && head.index === span.start.index
        ? middle(head)
        : head.x,
    right:
      span.end.position === 'inside' && tail.index === span.end.index
        ? middle(tail)
        : tail.x + tail.width,
    continuesBefore: head.index > span.first,
    continuesAfter: tail.index < span.last,
  };
}

/**
 * What to say about a measure's warnings. One that needs a number but has
 * unknown beats says so. Another warning about a number explains a measure that
 * runs on too long.
 */
export function getWarningMessages(measure: Measure): MeasureWarning[] {
  const { warnings } = measure;
  return warnings
    .filter(
      (warning) =>
        warning !== 'tooLong' ||
        measure.expectedBeats == null ||
        warnings.length === 1,
    )
    .map((warning) =>
      warning === 'noNumber' && measure.beats == null
        ? 'beatsUnknown'
        : warning,
    );
}

/** Where a measure's warning marker is drawn. */
interface MeasureWarningAnchor {
  measure: Measure;
  /** A note: the marker is drawn on it. */
  index: number;
  /** After the note, or at its split point for a bar inside it. */
  position: 'after' | 'inside';
  /** Whether the marker sits on the measure's closing bar after the note. */
  onBar: boolean;
}

/**
 * The warning markers, in score order: on the measure's closing bar, on the
 * first neume of a numbered measure without one (it can run on for long), or
 * on the last neume of any other measure without one. A bar after a martyria or
 * another non-neume is marked on the last neume before it.
 */
export function getWarningAnchors(
  elements: readonly ScoreElement[],
  measures: readonly Measure[],
): MeasureWarningAnchor[] {
  const anchors: MeasureWarningAnchor[] = [];

  for (const measure of measures) {
    if (measure.warnings.length === 0) {
      continue;
    }
    const { end } = measure;

    if (
      measure.endBar &&
      elements[end.index]?.elementType === ElementType.Note
    ) {
      anchors.push({
        measure,
        index: end.index,
        position: end.position,
        onBar: true,
      });
      continue;
    }

    const { first, last } = getNumberRange(measure);
    const index =
      !measure.endBar && measure.expectedBeats != null
        ? findNote(elements, first, last, 1)
        : findNote(elements, last, first, -1);
    if (index != null) {
      anchors.push({ measure, index, position: 'after', onBar: false });
    }
  }

  return anchors.sort(compare);
}

/**
 * Positions for navigation: element i at i, the bar after it at i + 0.5 (as
 * Ctrl/Cmd+Left/Right count them).
 */
function getAnchorNavigationPosition(anchor: MeasureWarningAnchor) {
  return anchor.onBar && anchor.position === 'after'
    ? anchor.index + 0.5
    : anchor.index;
}

/** The next warning after `position`, wrapping to the first. */
export function findNextWarning(
  anchors: readonly MeasureWarningAnchor[],
  position: number,
): MeasureWarningAnchor | null {
  return (
    anchors.find((anchor) => getAnchorNavigationPosition(anchor) > position) ??
    anchors[0] ??
    null
  );
}
