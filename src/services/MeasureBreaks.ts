import type { ScoreElement } from '@/models/Element';

import { holdsBars } from './BarEditing';
import type { BeatBoundary, ElementBeatCount } from './BeatCounting';
import { isZeroBeatsBetween } from './BeatCounting';
import type { Measure } from './MeasureDerivation';
import { after, lowerBound } from './MeasureDerivation';

/**
 * Sets whether a line break after each note and martyria in [from, to) would
 * split a measure (see NoteElement.lineBreakSplitsMeasure), and adds those
 * that changed to `changed`. `measures` are the score's measures, in order.
 *
 * A break splits a measure unless it is at one of its ends or subdivisions, or
 * only elements without beats, such as a martyria, are between them. A measure
 * whose beats are not known, such as a long one, is not kept together.
 */
export function markMeasureBreaks(
  elements: readonly ScoreElement[],
  from: number,
  to: number,
  measures: readonly Measure[],
  counts: readonly ElementBeatCount[],
  changed: Set<ScoreElement>,
) {
  let m = lowerBound(measures, ({ end }) => end.index < from);
  for (let index = from; index < to; index++) {
    const element = elements[index];
    if (!holdsBars(element)) {
      continue;
    }
    while (m < measures.length && measures[m].end.index <= index) {
      m++;
    }
    const measure = measures[m] as Measure | undefined;
    const splits =
      measure !== undefined &&
      measure.beats !== null &&
      measure.start.index <= index &&
      !isAtBoundary(measure, index, counts);
    if (element.lineBreakSplitsMeasure !== splits) {
      element.lineBreakSplitsMeasure = splits;
      changed.add(element);
    }
  }
}

function isAtBoundary(
  measure: Measure,
  index: number,
  counts: readonly ElementBeatCount[],
) {
  const position = after(index);
  const isAt = (boundary: BeatBoundary) =>
    isZeroBeatsBetween(counts, position, boundary);
  return (
    isAt(measure.start) || isAt(measure.end) || measure.subdivisions.some(isAt)
  );
}
