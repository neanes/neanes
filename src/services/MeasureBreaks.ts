import type { ScoreElement } from '@/models/Element';

import { holdsBars } from './BarEditing';
import type { BeatBoundary, ElementBeatCount } from './BeatCounting';
import { isZeroBeatsBetween } from './BeatCounting';
import type { Measure } from './MeasureDerivation';
import { after, compare } from './MeasureDerivation';

/**
 * Sets whether a line break after each note and martyria in [from, to) would
 * split a measure (see NoteElement.lineBreakSplitsMeasure), and adds those
 * that changed to `changed`. `measures` are the ones to keep together, in
 * score order: at least all of those that hold any of these elements.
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
  let m = 0;
  for (let index = from; index < to; index++) {
    const element = elements[index];
    if (!holdsBars(element)) {
      continue;
    }
    const position = after(index);
    while (m < measures.length && compare(measures[m].end, position) <= 0) {
      m++;
    }
    const measure = measures[m] as Measure | undefined;
    // Checked first, as this runs for every element of a section on each edit:
    // with beats right before and after the break, it is only at a boundary
    // that is in the same place.
    const isBetweenBeats =
      (counts[index].atoms.at(-1) ?? 0) !== 0 &&
      (counts[index + 1]?.atoms[0] ?? 0) !== 0;
    const isAt = (boundary: BeatBoundary) =>
      isBetweenBeats
        ? compare(position, boundary) === 0
        : isZeroBeatsBetween(counts, position, boundary);
    const splits =
      measure !== undefined &&
      measure.beats !== null &&
      compare(measure.start, position) < 0 &&
      !isAt(measure.start) &&
      !isAt(measure.end) &&
      !measure.subdivisions.some(isAt);
    if (element.lineBreakSplitsMeasure !== splits) {
      element.lineBreakSplitsMeasure = splits;
      changed.add(element);
    }
  }
}
