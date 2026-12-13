import type { ScoreElement } from '@/models/Element';

import type {
  BeatBoundary,
  Beats,
  BeatSums,
  ElementBeatCount,
} from './BeatCounting';
import {
  beatsBetween,
  beatsBetweenSums,
  getBeatSums,
  updateBeatSums,
} from './BeatCounting';
import type { Measure, MeasureDerivation } from './MeasureDerivation';
import {
  after,
  compare,
  isMeasureBreak,
  lowerBound,
  shiftMeasure,
} from './MeasureDerivation';

// Where numbers start measures (see numbersStartMeasures), only unusual
// measures are marked, and the music between them goes by twos. These two-beat
// measures are worked out when the editor asks for them. They are never
// stored, printed or exported, and they are not in MeasureDerivation.
//
// A stretch runs between the places where counting restarts: the edges of
// marked measures, bars, section starts and mode keys. From its start, every
// second beat ends a measure, unless it falls where no bar can go, such as
// within a held note: then the measure goes on to the next even beat. Counting
// stops at a beat that cannot be counted, up to the next stretch.

/** The beats of an implicit measure. */
export const IMPLICIT_MEASURE_BEATS = 2;

/** What finding implicit measures takes. Lookups do not walk the staff. */
export interface ImplicitMeasures {
  counts: readonly ElementBeatCount[];
  derivation: MeasureDerivation;
  sums: BeatSums;
  /** The positions of the mode keys and section markers. */
  breaks: number[];
  /**
   * The last measures of the stretches that end at a bar or number with beats
   * left over, in score order. Each has the `oddBeats` warning.
   */
  leftovers: Measure[];
}

/** Music without marked measures, between two restarts. */
interface Stretch {
  start: BeatBoundary;
  end: BeatBoundary;
  startBar: boolean;
  endBar: boolean;
  /** Whether a bar or a number ends it, so that no beat may be left over. */
  closed: boolean;
}

const isBefore = (a: BeatBoundary, b: BeatBoundary) => compare(a, b) < 0;

/** Finds the implicit measures of a whole staff. */
export function deriveImplicitMeasures(
  elements: readonly ScoreElement[],
  counts: readonly ElementBeatCount[],
  derivation: MeasureDerivation,
): ImplicitMeasures {
  const breaks: number[] = [];
  elements.forEach((element, position) => {
    if (isMeasureBreak(element)) {
      breaks.push(position);
    }
  });
  const context = { counts, derivation, sums: getBeatSums(counts), breaks };
  return {
    ...context,
    leftovers: findLeftovers(context, after(-1), after(counts.length - 1)),
  };
}

/** What an edit changed, in positions after it. */
export interface ImplicitMeasuresEdit {
  /** The elements in [first, end) differ from [first, end - shift). */
  first: number;
  end: number;
  shift: number;
  /** Counts, bars and measures differ only here (see Rederivation). */
  from: number;
  to: number;
}

/**
 * deriveImplicitMeasures after an edit, reusing `previous` away from it.
 * `counts` and `derivation` are those after the edit.
 */
export function rederiveImplicitMeasures(
  previous: ImplicitMeasures,
  elements: readonly ScoreElement[],
  counts: readonly ElementBeatCount[],
  derivation: MeasureDerivation,
  { first, end, shift, from, to }: ImplicitMeasuresEdit,
): ImplicitMeasures {
  const breaks: number[] = [];
  for (const position of previous.breaks) {
    if (position < first) {
      breaks.push(position);
    }
  }
  for (let position = first; position < end; position++) {
    if (isMeasureBreak(elements[position])) {
      breaks.push(position);
    }
  }
  for (const position of previous.breaks) {
    if (position >= end - shift) {
      breaks.push(position + shift);
    }
  }

  const context = {
    counts,
    derivation,
    sums: updateBeatSums(previous.sums, counts, from, to, shift),
    breaks,
  };
  // The stretches and measures that reach into the window.
  const left = restartBefore(context, after(from - 1));
  const right = restartAfter(context, after(to - 1));
  const { leftovers } = previous;
  return {
    ...context,
    leftovers: leftovers
      .slice(
        0,
        lowerBound(leftovers, (measure) => compare(measure.end, left) <= 0),
      )
      .concat(
        findLeftovers(context, left, right),
        leftovers
          .slice(
            lowerBound(leftovers, ({ start }) =>
              isBefore({ ...start, index: start.index + shift }, right),
            ),
          )
          .map((measure) => shiftMeasure(measure, shift)),
      ),
  };
}

type Context = Omit<ImplicitMeasures, 'leftovers'>;

// The marked measure that starts last, at or before a position.
function measureBefore({ derivation }: Context, position: BeatBoundary) {
  const { measures } = derivation;
  return measures[
    lowerBound(measures, (measure) => compare(measure.start, position) <= 0) - 1
  ] as Measure | undefined;
}

function isInMarkedMeasure(context: Context, position: BeatBoundary) {
  const measure = measureBefore(context, position);
  return measure !== undefined && isBefore(position, measure.end);
}

const latest = (a: BeatBoundary, b: BeatBoundary) => (isBefore(a, b) ? b : a);

// The last restart at or before a position. Within a marked measure, its start.
function restartBefore(context: Context, position: BeatBoundary) {
  const measure = measureBefore(context, position);
  if (measure !== undefined && isBefore(position, measure.end)) {
    return measure.start;
  }
  const { breaks, derivation } = context;
  let restart = measure?.end ?? after(-1);
  const edge =
    derivation.edges[
      lowerBound(
        derivation.edges,
        (boundary) => compare(boundary.position, position) <= 0,
      ) - 1
    ];
  if (edge !== undefined) {
    restart = latest(restart, edge.position);
  }
  // The element itself takes no beats, so it is a stretch of its own.
  const i = lowerBound(
    breaks,
    (index) => compare(after(index - 1), position) <= 0,
  );
  if (i > 0) {
    const index = breaks[i - 1];
    restart = latest(
      restart,
      after(compare(after(index), position) <= 0 ? index : index - 1),
    );
  }
  return restart;
}

// The first restart at or after a position. Within a marked measure, its end.
function restartAfter(context: Context, position: BeatBoundary) {
  if (compare(restartBefore(context, position), position) === 0) {
    return position;
  }
  const measure = measureBefore(context, position);
  return measure !== undefined && isBefore(position, measure.end)
    ? measure.end
    : getStretch(context, position).end;
}

// The stretch from a restart, where no marked measure starts.
function getStretch(context: Context, start: BeatBoundary): Stretch {
  const { counts, derivation, breaks } = context;
  const { measures, edges } = derivation;
  const previous = measureBefore(context, start);
  const next = measures[
    lowerBound(measures, (measure) => compare(measure.start, start) <= 0)
  ] as Measure | undefined;
  const edgeAt = lowerBound(
    edges,
    (edge) => compare(edge.position, start) <= 0,
  );
  const edge = edges[edgeAt] as (typeof edges)[number] | undefined;

  let end = after(counts.length - 1);
  let endBar = false;
  let closed = false;
  const nextBreak = breaks[lowerBound(breaks, (i) => i <= start.index)] as
    number | undefined;
  if (nextBreak !== undefined) {
    end =
      nextBreak === start.index + 1 && start.position === 'after'
        ? after(nextBreak)
        : after(nextBreak - 1);
  }
  if (next !== undefined && compare(next.start, end) <= 0) {
    end = next.start;
    endBar = next.startBar;
    closed = true;
  }
  if (edge !== undefined && compare(edge.position, end) <= 0) {
    end = edge.position;
    endBar = true;
    closed = true;
  }
  return {
    start,
    end,
    startBar:
      (edgeAt > 0 && compare(edges[edgeAt - 1].position, start) === 0) ||
      (previous !== undefined &&
        previous.endBar &&
        compare(previous.end, start) === 0),
    endBar,
    closed,
  };
}

function findLeftovers(
  context: Context,
  from: BeatBoundary,
  to: BeatBoundary,
): Measure[] {
  const leftovers: Measure[] = [];
  visitStretches(context, from, to, (stretch) => {
    const { start, end, closed } = stretch;
    const beats = closed ? beatsBetweenSums(context.sums, start, end) : null;
    if (beats === null || beats % IMPLICIT_MEASURE_BEATS === 0) {
      return;
    }
    const measure = findInStretch(context, stretch, end.index, true);
    if (measure !== null) {
      leftovers.push(measure);
    }
  });
  return leftovers;
}

// Visits the marked measures and the stretches between two restarts, in order.
function visitStretches(
  context: Context,
  from: BeatBoundary,
  to: BeatBoundary,
  visitStretch: (stretch: Stretch) => void,
  visitMeasure?: (measure: Measure) => void,
) {
  let position = from;
  while (isBefore(position, to)) {
    const measure = measureBefore(context, position);
    if (measure !== undefined && isBefore(position, measure.end)) {
      visitMeasure?.(measure);
      position = measure.end;
    } else {
      const stretch = getStretch(context, position);
      visitStretch(stretch);
      position = stretch.end;
    }
  }
}

function toMeasure(
  stretch: Stretch,
  start: BeatBoundary,
  end: BeatBoundary,
  beats: number,
): Measure {
  const isLast = compare(end, stretch.end) === 0;
  return {
    // Only measures that are numbered need their section.
    section: 0,
    start,
    end,
    startBar: stretch.startBar && compare(start, stretch.start) === 0,
    endBar: stretch.endBar && isLast,
    closedByNumber: false,
    implicit: true,
    subdivisions: [],
    parts: [beats],
    beats,
    expectedBeats: null,
    pending: false,
    fitPosition: null,
    warnings:
      beats % IMPLICIT_MEASURE_BEATS !== 0 && isLast && stretch.closed
        ? ['oddBeats']
        : [],
  };
}

/**
 * Walks the measures of a stretch from `from`, an even beat in it, until
 * `visit` returns true or a beat cannot be counted. Elements that take no time
 * after a measure, such as a martyria, belong to it.
 */
function walkStretch(
  context: Context,
  stretch: Stretch,
  from: BeatBoundary,
  visit: (measure: Measure) => boolean | void,
) {
  const { counts } = context;
  let start = from;
  let reached = from;
  // The beats from `start` to `reached`.
  let total = 0;
  const finish = () =>
    total > 0 && visit(toMeasure(stretch, start, reached, total)) === true;
  // Goes on to the next boundary where a bar can go. Returns whether to stop.
  const go = (to: BeatBoundary, beats: Beats) => {
    const isEven = total % IMPLICIT_MEASURE_BEATS === 0;
    if (beats !== 0 && isEven && total > 0) {
      if (finish()) {
        return true;
      }
      start = reached;
      total = 0;
    }
    if (beats === null) {
      return true;
    }
    reached = to;
    total = round(total + beats);
    return false;
  };

  if (from.position === 'inside') {
    if (go(after(from.index), afterSplit(counts, from.index))) {
      return;
    }
  }
  for (let index = from.index + 1; index <= stretch.end.index; index++) {
    const { duration, splitOffset } = counts[index];
    if (splitOffset === undefined) {
      // A bar left inside a neume that no longer has a split point: the beats
      // up to it cannot be counted (see beatsBetween).
      const isCut =
        index === stretch.end.index && stretch.end.position === 'inside';
      if (go(after(index), isCut ? null : duration)) {
        return;
      }
      continue;
    }
    if (go({ index, position: 'inside' }, splitOffset)) {
      return;
    }
    if (
      (index < stretch.end.index || stretch.end.position === 'after') &&
      go(after(index), afterSplit(counts, index))
    ) {
      return;
    }
  }
  finish();
}

// Durations are multiples of 1/12 beat (see BeatCounting).
const round = (beats: number) => Math.round(beats * 12) / 12;

// The beats of a neume after its split point, which can be known when those
// before it are not.
const afterSplit = (counts: readonly ElementBeatCount[], index: number) =>
  beatsBetween(counts, { index, position: 'inside' }, after(index));

// The measure that holds the start of element `index` in a stretch, or with
// `last` the one that ends the stretch, where `index` is the last element.
// Walks only that measure and what precedes it up to an even beat.
function findInStretch(
  context: Context,
  stretch: Stretch,
  index: number,
  last = false,
): Measure | null {
  const { counts, sums } = context;
  // An element that takes no time belongs to the measure that the time before
  // it is in, which can start inside the last neume.
  const first =
    stretch.start.position === 'inside'
      ? stretch.start.index
      : stretch.start.index + 1;
  let timed = index;
  while (timed > first && counts[timed].duration === 0) {
    timed--;
  }
  const at: BeatBoundary =
    timed < index && counts[timed].splitOffset !== undefined
      ? { index: timed, position: 'inside' }
      : after(timed - 1);

  // Back to the last even beat where a bar can go.
  let start = latest(at, stretch.start);
  const beats = beatsBetweenSums(sums, stretch.start, start);
  if (beats === null) {
    return null;
  }
  let before = beats;
  while (before % IMPLICIT_MEASURE_BEATS !== 0) {
    const { duration, splitOffset } = counts[start.index];
    if (start.position === 'inside') {
      before = round(before - splitOffset!);
      start = after(start.index - 1);
    } else if (splitOffset === undefined) {
      before = round(before - duration!);
      start = after(start.index - 1);
    } else {
      before = round(before - afterSplit(counts, start.index)!);
      start = { index: start.index, position: 'inside' };
    }
  }
  if (before === 0) {
    start = stretch.start;
  }

  let found: Measure | null = null;
  walkStretch(context, stretch, start, (measure) => {
    if (
      last ? compare(measure.end, stretch.end) === 0 : isBefore(at, measure.end)
    ) {
      found = measure;
    }
    return found !== null;
  });
  return found;
}

/**
 * The implicit measure an element belongs to, or null if it is in a marked
 * measure or past a beat that cannot be counted. As with marked measures (see
 * findMeasureAtElement), a neume belongs to the measure it starts in.
 */
export function findImplicitMeasureAt(
  context: ImplicitMeasures,
  index: number,
): Measure | null {
  const at = after(index - 1);
  return isInMarkedMeasure(context, at)
    ? null
    : findInStretch(
        context,
        getStretch(context, restartBefore(context, at)),
        index,
      );
}

/** The implicit measures that end and start at a bar. */
export function findImplicitMeasuresAround(
  context: ImplicitMeasures,
  bar: BeatBoundary,
): { before: Measure | null; after: Measure | null } {
  if (compare(restartBefore(context, bar), bar) !== 0) {
    return { before: null, after: null };
  }
  const { index } = bar;
  const inside =
    bar.position === 'after' &&
    index >= 0 &&
    context.counts[index].splitOffset !== undefined;
  const previous: BeatBoundary = inside
    ? { index, position: 'inside' }
    : after(index - 1);
  let before: Measure | null = null;
  if (index >= 0 && !isInMarkedMeasure(context, previous)) {
    const stretch = getStretch(context, restartBefore(context, previous));
    before = findInStretch(context, stretch, index, true);
  }

  let next: Measure | null = null;
  if (
    !isInMarkedMeasure(context, bar) &&
    isBefore(bar, after(context.counts.length - 1))
  ) {
    walkStretch(context, getStretch(context, bar), bar, (measure) => {
      next = measure;
      return true;
    });
  }
  return { before, after: next };
}

/**
 * Every measure, marked or implicit, in score order. Unlike the rest, this
 * walks the whole staff, so it is only for showing them all.
 */
export function getAllMeasures(context: ImplicitMeasures): Measure[] {
  const measures: Measure[] = [];
  visitStretches(
    context,
    after(-1),
    after(context.counts.length - 1),
    (stretch) =>
      walkStretch(context, stretch, stretch.start, (measure) => {
        measures.push(measure);
      }),
    (measure) => measures.push(measure),
  );
  return measures;
}

/** Whether a measure is still open: the music after it would go on in it. */
export function isOpenMeasure(measure: Measure) {
  return measure.implicit
    ? measure.beats! % IMPLICIT_MEASURE_BEATS !== 0 &&
        measure.warnings.length === 0
    : !measure.endBar;
}
