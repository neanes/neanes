import { BarRole } from '@/models/Bar';

import type { BeatBoundary, Beats, ElementBeatCount } from './BeatCounting';
import { beatsBetween, snap } from './BeatCounting';
import type { Measure, MeasureDerivation } from './MeasureDerivation';
import { after, compare, lowerBound, noNumber } from './MeasureDerivation';

// Where numbers start measures (see numbersStartMeasures), only unusual
// measures are marked, and the music between them goes by twos. These two-beat
// measures are for the editor: they are never stored, printed or exported, and
// they are not in MeasureDerivation.
//
// A stretch runs between the places where counting restarts: the edges of
// marked measures, bars, section starts and mode keys. From its start, every
// second beat ends a measure, unless it falls where no bar can go, such as
// within a held note: then the measure goes on to the next even beat. Counting
// stops at a beat that cannot be counted, up to the next stretch.

/** The beats of an implicit measure. */
const IMPLICIT_MEASURE_BEATS = 2;

/** Music without marked measures, between two restarts. */
interface Stretch {
  /** The number of its section. */
  section: number;
  start: BeatBoundary;
  end: BeatBoundary;
  startBar: boolean;
  endBar: boolean;
  /** Whether a bar or a number ends it, so that no beat may be left over. */
  closed: boolean;
}

/**
 * The marked measures of a derivation and the implicit ones between them, in
 * score order. `breaks` are the positions of the staff's measure breaks (see
 * findMeasureBreaks). With `first` and `end`, only the measures of the
 * sections that hold the elements [first, end).
 */
export function getShownMeasures(
  counts: readonly ElementBeatCount[],
  { measures, edges }: MeasureDerivation,
  breaks: readonly number[],
  first = 0,
  end = counts.length,
): Measure[] {
  const shown: Measure[] = [];
  let position = after(first - 1);
  let m = lowerBound(measures, ({ start }) => compare(start, position) < 0);
  let e = lowerBound(edges, (edge) => compare(edge.position, position) < 0);
  let b = lowerBound(breaks, (index) => index < first);

  for (;;) {
    const measure = measures[m] as Measure | undefined;
    if (measure !== undefined && compare(measure.start, position) <= 0) {
      shown.push(measure);
      position = measure.end;
      m++;
      continue;
    }
    if (position.index >= end - 1 && position.position === 'after') {
      return shown;
    }
    while (breaks[b] <= position.index) {
      b++;
    }
    if (breaks[b] === position.index + 1 && position.position === 'after') {
      // The element itself takes no beats and is in no implicit measure.
      position = after(breaks[b]);
      continue;
    }

    const stretch: Stretch = {
      section: breaks[0] === 0 ? b : b + 1,
      start: position,
      end: after((breaks[b] ?? end) - 1),
      startBar: false,
      endBar: false,
      closed: false,
    };
    while (e < edges.length && compare(edges[e].position, position) <= 0) {
      stretch.startBar = compare(edges[e].position, position) === 0;
      e++;
    }
    if (measure !== undefined && compare(measure.start, stretch.end) <= 0) {
      stretch.end = measure.start;
      stretch.endBar = measure.startBar;
      stretch.closed = true;
    }
    if (e < edges.length && compare(edges[e].position, stretch.end) <= 0) {
      stretch.end = edges[e].position;
      // A bar that only starts the measure after it does not end this one.
      stretch.endBar = edges[e].bars.some(
        ({ bar }) => bar.role === BarRole.MeasureEdge && !bar.startOnly,
      );
      stretch.closed = true;
    }
    addMeasures(counts, stretch, shown);
    position = stretch.end;
  }
}

/**
 * Adds the measures of a stretch to `shown`, up to a beat that cannot be
 * counted. Elements that take no time after a measure, such as a martyria,
 * belong to it.
 */
function addMeasures(
  counts: readonly ElementBeatCount[],
  stretch: Stretch,
  shown: Measure[],
) {
  let { start } = stretch;
  let reached = start;
  // The beats from `start` to `reached`.
  let total = 0;
  const finish = () => {
    if (total > 0) {
      shown.push(toMeasure(stretch, start, reached, total));
    }
  };
  // Goes on to the next boundary where a bar can go. Returns whether the beats
  // up to it can be counted.
  const go = (to: BeatBoundary, beats: Beats) => {
    if (beats !== 0 && total % IMPLICIT_MEASURE_BEATS === 0) {
      finish();
      if (total > 0) {
        start = reached;
        total = 0;
      }
    }
    if (beats === null) {
      return false;
    }
    reached = to;
    total = snap(total + beats);
    return true;
  };

  if (
    start.position === 'inside' &&
    !go(after(start.index), afterSplit(counts, start.index))
  ) {
    return;
  }
  const { end } = stretch;
  for (let index = stretch.start.index + 1; index <= end.index; index++) {
    const { duration, splitOffset } = counts[index];
    const isCut = index === end.index && end.position === 'inside';
    if (splitOffset === undefined) {
      // A bar left inside a neume that no longer has a split point: the beats
      // up to it cannot be counted (see beatsBetween).
      if (!go(after(index), isCut ? null : duration)) {
        return;
      }
    } else if (
      !go({ index, position: 'inside' }, splitOffset) ||
      (!isCut && !go(after(index), afterSplit(counts, index)))
    ) {
      return;
    }
  }
  finish();
}

// The beats of a neume after its split point, which can be known when those
// before it are not.
const afterSplit = (counts: readonly ElementBeatCount[], index: number) =>
  beatsBetween(counts, { index, position: 'inside' }, after(index));

function toMeasure(
  stretch: Stretch,
  start: BeatBoundary,
  end: BeatBoundary,
  beats: number,
): Measure {
  const isLast = compare(end, stretch.end) === 0;
  return {
    section: stretch.section,
    start,
    end,
    startBar: stretch.startBar && compare(start, stretch.start) === 0,
    endBar: stretch.endBar && isLast,
    implicit: true,
    subdivisions: [],
    parts: [beats],
    beats,
    ...noNumber,
    warnings:
      beats % IMPLICIT_MEASURE_BEATS !== 0 && isLast && stretch.closed
        ? ['oddBeats']
        : [],
  };
}

/** Whether a measure is still open: the music after it would go on in it. */
export function isOpenMeasure(measure: Measure) {
  return measure.implicit
    ? measure.beats! % IMPLICIT_MEASURE_BEATS !== 0 &&
        measure.warnings.length === 0
    : !measure.endBar;
}
