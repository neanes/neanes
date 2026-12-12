import type { Bar } from '@/models/Bar';
import { BarRole, createBar } from '@/models/Bar';
import type { NoteElement, ScoreElement } from '@/models/Element';
import { ElementType } from '@/models/Element';

import type { BarChange } from './BarEditing';
import { getElementBar, toElementBarChange } from './BarEditing';
import type { BeatBoundary, Beats, ElementBeatCount } from './BeatCounting';
import { beatsBetween, knownBeatsUpTo } from './BeatCounting';
import type { MeasureEnd } from './MarkedMeasures';
import type { Measure, MeasureDerivation } from './MeasureDerivation';
import {
  after,
  compare,
  getMeasureNumber,
  getSectionMeasureCount,
  isLongMeasure,
  lowerBound,
  MAX_MEASURE_BEATS,
} from './MeasureDerivation';

// Editor-only feedback about measures: the current measure, the status bar
// text, tint spans, ghost bars, warning markers and the Fit bar quick fix.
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
 * hidden.
 */
export function getMeasureStatus(
  derivation: MeasureDerivation,
  counts: readonly ElementBeatCount[],
  focus: MeasureFocus,
): MeasureStatus | null {
  const numberOf = (measure: Measure | null) =>
    measure == null ? null : getMeasureNumber(derivation, measure);

  if (focus.kind === 'bar') {
    const around = findMeasuresAroundBar(derivation, focus.index);
    if (around.before == null && around.after == null) {
      return null;
    }
    return {
      kind: 'bar',
      before: numberOf(around.before),
      after: numberOf(around.after),
    };
  }

  const measure = findMeasureAtElement(derivation.measures, focus.index);
  if (measure == null) {
    return null;
  }
  const number = numberOf(measure);
  const count =
    number == null ? null : getSectionMeasureCount(derivation, measure.section);

  if (isLongMeasure(measure)) {
    return { kind: 'long', number, count };
  }

  if (!measure.endBar && measure.expectedBeats == null) {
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
): MeasureSpan[] {
  const spans: (MeasureSpan | null)[] = [];
  if (showAll) {
    derivation.measures.forEach((measure, i) =>
      spans.push(
        toSpan(elements, measure, i % 2 === 0 ? 'even' : 'odd', false),
      ),
    );
  }
  for (const measure of current) {
    spans.push(toSpan(elements, measure, 'current', !measure.endBar));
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
 * `barBefore` is the bar before the line's first element, and
 * `startsStaff` says whether no line comes before this one.
 */
export function getBarTicks(
  line: readonly TickElement[],
  barBefore: Bar | null,
  startsStaff: boolean,
  getMeasureEnd: (position: BeatBoundary) => MeasureEnd | null,
  maxGap: number,
): BarTick[] {
  const ticks: BarTick[] = [];
  const kindOf = (bar: Bar, position: BeatBoundary) =>
    bar.role === BarRole.Subdivision
      ? 'subdivision'
      : (getMeasureEnd(position) ?? 'other');

  if (barBefore != null && line.length > 0) {
    const kind = kindOf(barBefore, after(line[0].element.index - 1));
    const starts = kind === 'start' || kind === 'both';
    if (starts || startsStaff) {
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

/** A dashed bar where a typed number's beats run out (Simonos Petras). */
export interface GhostBar {
  measure: Measure;
  position: BeatBoundary;
}

// A long measure's beats are not counted, so a typed number on it cannot be
// confirmed either.
function hasNumberWarning(measure: Measure) {
  return (
    measure.warnings.includes('unconfirmedNumber') ||
    measure.warnings.includes('beatsMismatch') ||
    (measure.expectedBeats != null && isLongMeasure(measure))
  );
}

/**
 * Whether "Fit bar" applies: the measure's typed number is not confirmed by
 * a bar where its beats run out, and a bar can go there.
 */
export function canFitBar(measure: Measure) {
  return measure.fitPosition != null && hasNumberWarning(measure);
}

/**
 * Ghost bars: for each measure with a typed number whose bar is missing or
 * misplaced, the point where the number's beats run out. A measure without
 * its bar shows a ghost only within its own extent, so a ghost never lands in
 * the next measure.
 */
export function getGhostBars(derivation: MeasureDerivation): GhostBar[] {
  return derivation.measures.flatMap((measure) => {
    const position = measure.fitPosition;
    if (
      position == null ||
      !hasNumberWarning(measure) ||
      (!measure.endBar && compare(position, measure.end) > 0)
    ) {
      return [];
    }
    return [{ measure, position }];
  });
}

function setBarAt(
  elements: readonly ScoreElement[],
  { index, position }: BeatBoundary,
  value: Bar | null,
) {
  // Measures end and fit after an element, never at the start bar.
  return toElementBarChange(elements[index], position, value);
}

/**
 * Confirms a ghost bar, or fits a misplaced bar ("Fit bar to N beats"): puts
 * a measure edge where the measure's typed number of beats runs out. A bar
 * that closed the measure at the wrong place moves there, keeping its
 * overrides; a subdivision already at the target becomes a measure edge.
 */
export function getFitBarChanges(
  elements: readonly ScoreElement[],
  derivation: MeasureDerivation,
  measure: Measure,
): BarChange[] {
  const target = measure.fitPosition;
  if (target == null) {
    return [];
  }

  const changes: BarChange[] = [];
  let bar = createBar(BarRole.MeasureEdge);

  if (measure.endBar && compare(target, measure.end) !== 0) {
    const boundary = derivation.boundaries.find((candidate) =>
      candidate.bars.some(
        (entry) => compare(entry.position, measure.end) === 0,
      ),
    );
    const moved = boundary?.bars ?? [];
    for (const entry of moved) {
      changes.push(setBarAt(elements, entry.position, null));
    }
    const edge = moved.find((entry) => entry.bar.role === BarRole.MeasureEdge);
    if (edge != null) {
      bar = edge.bar;
    }
  }

  const existing = getElementBar(elements[target.index], target.position);
  if (existing?.role !== BarRole.MeasureEdge) {
    changes.push(setBarAt(elements, target, bar));
  }
  return changes;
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
 * The warning markers, in score order: on the measure's closing bar, or on
 * the last neume of a measure without one. A bar after a martyria or another
 * non-neume is marked on the last neume before it.
 */
export function getWarningAnchors(
  elements: readonly ScoreElement[],
  derivation: MeasureDerivation,
): MeasureWarningAnchor[] {
  const anchors: MeasureWarningAnchor[] = [];

  for (const measure of derivation.measures) {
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

    const last = lastNoteIndex(
      elements,
      measure.start.position === 'inside'
        ? measure.start.index - 1
        : measure.start.index,
      end.position === 'inside' ? end.index - 1 : end.index,
    );
    if (last != null) {
      anchors.push({ measure, index: last, position: 'after', onBar: false });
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
