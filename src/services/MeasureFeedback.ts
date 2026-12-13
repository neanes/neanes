import type { Bar } from '@/models/Bar';
import { BarRole } from '@/models/Bar';
import type { NoteElement, ScoreElement } from '@/models/Element';
import { ElementType } from '@/models/Element';

import type { BeatBoundary, Beats, ElementBeatCount } from './BeatCounting';
import { beatsBetween, knownBeatsUpTo } from './BeatCounting';
import type { ImplicitMeasures } from './ImplicitMeasures';
import {
  findImplicitMeasureAt,
  findImplicitMeasuresAround,
  getAllMeasures,
  isOpenMeasure,
} from './ImplicitMeasures';
import type { MeasureEnd } from './MarkedMeasures';
import type {
  Measure,
  MeasureDerivation,
  MeasureWarning,
} from './MeasureDerivation';
import {
  after,
  compare,
  getMeasureNumber,
  getSectionMeasureCount,
  isLongMeasure,
  lowerBound,
  MAX_MEASURE_BEATS,
  startsAtNumber,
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
  const start = after(index - 1);
  const measure =
    measures[lowerBound(measures, (m) => compare(m.start, start) <= 0) - 1];
  return measure !== undefined && compare(start, measure.end) < 0
    ? measure
    : null;
}

/** The positions of every stored bar merged into the boundary at `bar`. */
function getBoundaryPositions(
  derivation: MeasureDerivation,
  bar: BeatBoundary,
): BeatBoundary[] {
  // Merged boundaries do not overlap: the one holding `bar` is the first
  // whose last bar is not before it.
  const boundary =
    derivation.boundaries[
      lowerBound(
        derivation.boundaries,
        (candidate) => compare(candidate.bars.at(-1)!.position, bar) < 0,
      )
    ];
  return boundary === undefined ||
    !boundary.bars.some((entry) => compare(entry.position, bar) === 0)
    ? [bar]
    : [boundary.position, ...boundary.bars.map((entry) => entry.position)];
}

/** The measures ending and starting at the bar after element `index`. */
export function findMeasuresAroundBar(
  derivation: MeasureDerivation,
  index: number,
): { before: Measure | null; after: Measure | null } {
  const { measures } = derivation;
  const positions = getBoundaryPositions(derivation, after(index));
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
export interface FocusedMeasures {
  /** The measure an element is in, or the one a bar ends. */
  before: Measure | null;
  /** The measure a bar starts. */
  after: Measure | null;
}

/**
 * The measures at an element or bar. `implicit` adds the two-beat measures
 * between marked ones, where numbers start measures.
 */
export function findFocusedMeasures(
  derivation: MeasureDerivation,
  implicit: ImplicitMeasures | null,
  focus: MeasureFocus,
): FocusedMeasures {
  if (focus.kind === 'element') {
    return {
      before:
        findMeasureAtElement(derivation.measures, focus.index) ??
        (implicit && findImplicitMeasureAt(implicit, focus.index)),
      after: null,
    };
  }
  const marked = findMeasuresAroundBar(derivation, focus.index);
  if (implicit === null || (marked.before !== null && marked.after !== null)) {
    return marked;
  }
  const [position] = getBoundaryPositions(derivation, after(focus.index));
  const around = findImplicitMeasuresAround(implicit, position);
  return {
    before: marked.before ?? around.before,
    after: marked.after ?? around.after,
  };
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

export type MeasureStatus =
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
  measures = findFocusedMeasures(derivation, null, focus),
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
 * takes no time reports the beat it follows. Null when uncountable, or past
 * MAX_MEASURE_BEATS known beats into a long measure.
 */
export function getBeatNumber(
  measure: Measure,
  counts: readonly ElementBeatCount[],
  index: number,
) {
  const start = after(index - 1);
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

export type MeasureSpanKind = 'current' | 'even' | 'odd';

/** Whether the measure tint covers an element: neumes and martyriae. */
export function isTintedElement(element: ScoreElement) {
  return (
    element.elementType === ElementType.Note ||
    element.elementType === ElementType.Martyria
  );
}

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
  const from =
    measure.start.position === 'inside'
      ? measure.start.index
      : measure.start.index + 1;
  // From each end, so that a long measure is not walked.
  let first = from;
  while (first <= measure.end.index && !isTintedElement(elements[first])) {
    first++;
  }
  if (first > measure.end.index) {
    return null;
  }
  let last = measure.end.index;
  while (!isTintedElement(elements[last])) {
    last--;
  }
  return { start: measure.start, end: measure.end, first, last, kind, open };
}

/**
 * The tint spans: with Show Measures, every measure alternating even and
 * odd; then the current measures (drawn on top). Measures without a neume or
 * martyria have no span.
 */
export function getMeasureSpans(
  elements: readonly ScoreElement[],
  derivation: MeasureDerivation,
  current: readonly Measure[],
  showAll: boolean,
  implicit: ImplicitMeasures | null = null,
): MeasureSpan[] {
  const spans: (MeasureSpan | null)[] = [];
  if (showAll) {
    const measures =
      implicit === null ? derivation.measures : getAllMeasures(implicit);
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
export interface BandElement {
  index: number;
  x: number;
  width: number;
}

/** A span's tint on one line, in the line's x coordinates. */
export interface MeasureBand {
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

/** An element on a line with the edges of what it draws, for bar ticks. */
export interface TickElement {
  element: ScoreElement;
  left: number;
  right: number;
}

/** A bar that is not printed, as the editor marks it on a line. */
export interface BarTick {
  bar: Bar;
  /** Which end of a marked measure it is, or what else. */
  kind: MeasureEnd | 'subdivision' | 'other';
  /** Whether it is inside a neume, at its split point. */
  inside: boolean;
  x: number;
}

/**
 * The bars on a line, for a style that does not print them. They take no
 * room, so nothing in the layout says where they are:
 *
 * - Between two elements, halfway, but at most `maxGap` from the one the bar
 *   belongs to (a right-aligned martyria can be far away): the next one for
 *   the start of a measure, else the one before it.
 * - Inside a neume, at its middle.
 * - At a line break, the end of a measure at the line's end and the start of
 *   one at the next line's start.
 *
 * `barBefore` is the bar before the line's first element.
 */
export function getBarTicks(
  line: readonly TickElement[],
  barBefore: Bar | null,
  getMeasureEnd: (position: BeatBoundary) => MeasureEnd | null,
  maxGap: number,
): BarTick[] {
  const ticks: BarTick[] = [];
  const kindOf = (bar: Bar, position: BeatBoundary) =>
    bar.role === BarRole.Subdivision
      ? 'subdivision'
      : (getMeasureEnd(position) ?? 'other');

  if (barBefore != null && line.length > 0) {
    const { index } = line[0].element;
    const kind = kindOf(barBefore, after(index - 1));
    const starts = kind === 'start' || kind === 'both';
    if (starts || index === 0) {
      ticks.push({
        bar: barBefore,
        kind: starts ? 'start' : kind,
        inside: false,
        x: line[0].left,
      });
    }
  }
  line.forEach(({ element, left, right }, i) => {
    const barInside =
      element.elementType === ElementType.Note
        ? (element as NoteElement).barInside
        : null;
    if (barInside != null) {
      ticks.push({
        bar: barInside,
        kind: kindOf(barInside, {
          index: element.index,
          position: 'inside',
        }),
        inside: true,
        x: (left + right) / 2,
      });
    }
    const bar = element.barAfter;
    if (bar == null) {
      return;
    }
    const kind = kindOf(bar, after(element.index));
    const next = line[i + 1];
    if (next !== undefined) {
      const middle = (right + next.left) / 2;
      ticks.push({
        bar,
        kind,
        inside: false,
        x:
          kind === 'start'
            ? Math.max(middle, next.left - maxGap)
            : Math.min(middle, right + maxGap),
      });
    } else if (kind !== 'start') {
      ticks.push({
        bar,
        kind: kind === 'both' ? 'end' : kind,
        inside: false,
        x: right,
      });
    }
  });
  return ticks;
}

/** A warning as the user reads it (see getWarningMessages). */
export type MeasureWarningMessage = MeasureWarning | 'beatsMismatchLong';

/**
 * What to say about a measure's warnings. A long measure has no counted beats
 * (see isLongMeasure), but they are only uncountable when one is unknown. A
 * warning about the number otherwise explains a measure that runs on too long.
 */
export function getWarningMessages(measure: Measure): MeasureWarningMessage[] {
  const { warnings } = measure;
  const isLong = isLongMeasure(measure);
  if (isLong && warnings.includes('noNumber')) {
    return ['tooLong'];
  }
  return warnings
    .filter(
      (warning) =>
        warning !== 'tooLong' ||
        !startsAtNumber(measure) ||
        warnings.length === 1,
    )
    .map((warning) =>
      isLong && warning === 'beatsMismatch'
        ? 'beatsMismatchLong'
        : warning === 'noNumber' && measure.beats == null
          ? 'beatsUnknown'
          : warning,
    );
}

/** Where a measure's warning marker is drawn. */
export interface MeasureWarningAnchor {
  measure: Measure;
  /** A note: the marker is drawn on it. */
  index: number;
  /** After the note, or at its split point for a bar inside it. */
  position: 'after' | 'inside';
  /** Whether the marker sits on the measure's closing bar after the note. */
  onBar: boolean;
}

function firstNoteIndex(
  elements: readonly ScoreElement[],
  from: number,
  to: number,
) {
  for (let index = from + 1; index <= to; index++) {
    if (elements[index]?.elementType === ElementType.Note) {
      return index;
    }
  }
  return null;
}

function lastNoteIndex(
  elements: readonly ScoreElement[],
  from: number,
  to: number,
) {
  for (let index = to; index > from; index--) {
    if (elements[index]?.elementType === ElementType.Note) {
      return index;
    }
  }
  return null;
}

/**
 * The warning markers, in score order: on the measure's closing bar, on the
 * first neume of a numbered measure without one (it can run on for long), or
 * on the last neume of any other measure without one. A bar after a martyria or
 * another non-neume is marked on the last neume before it. `implicit` adds the
 * beats left over between numbered measures.
 */
export function getWarningAnchors(
  elements: readonly ScoreElement[],
  derivation: MeasureDerivation,
  implicit: ImplicitMeasures | null = null,
): MeasureWarningAnchor[] {
  const anchors: MeasureWarningAnchor[] = [];

  for (const measure of implicit === null
    ? derivation.measures
    : derivation.measures.concat(implicit.leftovers)) {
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

    const from =
      measure.start.position === 'inside'
        ? measure.start.index - 1
        : measure.start.index;
    const to = end.position === 'inside' ? end.index - 1 : end.index;
    const index =
      !measure.endBar && startsAtNumber(measure)
        ? firstNoteIndex(elements, from, to)
        : lastNoteIndex(elements, from, to);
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
export function getAnchorNavigationPosition(anchor: MeasureWarningAnchor) {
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
