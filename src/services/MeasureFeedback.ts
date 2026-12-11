import type { Bar } from '@/models/Bar';
import { BarRole, createBar } from '@/models/Bar';
import type { NoteElement, ScoreElement } from '@/models/Element';
import { ElementType } from '@/models/Element';

import type { BarChange } from './BarEditing';
import type { BeatBoundary, Beats, ElementBeatCount } from './BeatCounting';
import { beatsBetween } from './BeatCounting';
import type { Measure, MeasureDerivation } from './MeasureDerivation';
import { compare } from './MeasureDerivation';

// Editor-only feedback about measures: the current measure, the status bar
// text, tint spans, ghost bars, warning markers and the Fit bar quick fix.
// Nothing here is printed or exported.

const after = (index: number): BeatBoundary => ({ index, position: 'after' });

/**
 * The measure an element belongs to: the one its start falls in. A neume with
 * a bar inside it belongs to the measure it starts in.
 */
export function findMeasureAtElement(
  measures: readonly Measure[],
  index: number,
): Measure | null {
  const start = after(index - 1);
  return (
    measures.find(
      (measure) =>
        compare(measure.start, start) <= 0 && compare(start, measure.end) < 0,
    ) ?? null
  );
}

/** The positions of every stored bar merged into the boundary at `bar`. */
function getBoundaryPositions(
  derivation: MeasureDerivation,
  bar: BeatBoundary,
): BeatBoundary[] {
  const boundary = derivation.boundaries.find((candidate) =>
    candidate.bars.some((entry) => compare(entry.position, bar) === 0),
  );
  return boundary == null
    ? [bar]
    : [boundary.position, ...boundary.bars.map((entry) => entry.position)];
}

/** The measures ending and starting at the bar after element `index`. */
export function findMeasuresAroundBar(
  derivation: MeasureDerivation,
  index: number,
): { before: Measure | null; after: Measure | null } {
  const positions = getBoundaryPositions(derivation, after(index));
  const at = (point: BeatBoundary) =>
    positions.some((position) => compare(point, position) === 0);

  return {
    before: derivation.measures.find((measure) => at(measure.end)) ?? null,
    after: derivation.measures.find((measure) => at(measure.start)) ?? null,
  };
}

/** Formats a beat count for display; unknown beats are "?". */
export function formatBeats(beats: Beats) {
  if (beats == null) {
    return '?';
  }
  return `${Math.round(beats * 100) / 100}`;
}

/** A measure's beats, as "4", "2+2+2" with subdivisions, or "?". */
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
  if (focus.kind === 'bar') {
    const around = findMeasuresAroundBar(derivation, focus.index);
    if (around.before == null && around.after == null) {
      return null;
    }
    return {
      kind: 'bar',
      before: around.before?.number ?? null,
      after: around.after?.number ?? null,
    };
  }

  const measure = findMeasureAtElement(derivation.measures, focus.index);
  if (measure == null) {
    return null;
  }

  if (!measure.endBar && measure.expectedBeats == null) {
    return { kind: 'inProgress', number: measure.number, beats: measure.beats };
  }

  return {
    kind: 'measure',
    number: measure.number,
    count:
      measure.number == null
        ? null
        : (derivation.sectionMeasureCounts[measure.section - 1] ?? null),
    beat: getBeatNumber(measure, counts, focus.index),
    of:
      measure.expectedBeats != null
        ? `${measure.expectedBeats}`
        : getBeatsLabel(measure),
  };
}

/**
 * The 1-based beat an element starts on within its measure. An element that
 * takes no time reports the beat it follows. Null when uncountable.
 */
export function getBeatNumber(
  measure: Measure,
  counts: readonly ElementBeatCount[],
  index: number,
) {
  const elapsed = beatsBetween(counts, measure.start, after(index - 1));
  if (elapsed == null) {
    return null;
  }
  // Durations are multiples of 1/12 beat; absorb rounding noise.
  const whole = Math.round(elapsed * 12) / 12;
  if (counts[index]?.duration === 0 && whole > 0) {
    return Math.ceil(whole);
  }
  return Math.floor(whole) + 1;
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
  let first = -1;
  let last = -1;
  for (let index = from; index <= measure.end.index; index++) {
    if (isTintedElement(elements[index])) {
      first = first < 0 ? index : first;
      last = index;
    }
  }
  return first < 0
    ? null
    : { start: measure.start, end: measure.end, first, last, kind, open };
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

/** A dashed bar where a typed number's beats run out (Simonos Petras). */
export interface GhostBar {
  measure: Measure;
  position: BeatBoundary;
}

function hasNumberWarning(measure: Measure) {
  return (
    measure.warnings.includes('unconfirmedNumber') ||
    measure.warnings.includes('beatsMismatch')
  );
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

function barAt(elements: readonly ScoreElement[], position: BeatBoundary) {
  const element = elements[position.index];
  return position.position === 'inside'
    ? ((element as NoteElement).barInside ?? null)
    : (element.barAfter ?? null);
}

function setBarAt(
  elements: readonly ScoreElement[],
  position: BeatBoundary,
  value: Bar | null,
): BarChange {
  const element = elements[position.index];
  return position.position === 'inside'
    ? { element: element as NoteElement, key: 'barInside', value }
    : { element, key: 'barAfter', value };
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

  const existing = barAt(elements, target);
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
