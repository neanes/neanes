import type { ScoreElement } from '@/models/Element';
import { ElementType, MeasureBreak } from '@/models/Element';

import type { BeatBoundary, ElementBeatCount } from './BeatCounting';
import { isZeroBeatsBetween } from './BeatCounting';
import type { Measure } from './MeasureDerivation';
import { after, lowerBound } from './MeasureDerivation';

/**
 * Sets where in a measure a line break after each element in [from, to) falls
 * (see ScoreElement.measureBreak) and whether a measure starts inside it, and
 * adds those that changed to `changed`.
 * `measures` are the score's measures, in order.
 *
 * A break is at an end or a subdivision of a measure also when only elements
 * without beats, such as a martyria, are between them.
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
    let startsMeasureInside = startsInside(measures[m], index);
    while (m < measures.length && measures[m].end.index <= index) {
      m++;
      startsMeasureInside ||= startsInside(measures[m], index);
    }
    const measure = measures[m] as Measure | undefined;
    const measureBreak =
      measure !== undefined &&
      measure.beats !== null &&
      measure.start.index <= index
        ? getMeasureBreak(element, measure, index, counts)
        : MeasureBreak.None;
    if (
      element.measureBreak !== measureBreak ||
      element.startsMeasureInside !== startsMeasureInside
    ) {
      element.measureBreak = measureBreak;
      element.startsMeasureInside = startsMeasureInside;
      changed.add(element);
    }
  }
}

function startsInside(measure: Measure | undefined, index: number) {
  return (
    measure !== undefined &&
    measure.start.position === 'inside' &&
    measure.start.index === index
  );
}

function getMeasureBreak(
  element: ScoreElement,
  measure: Measure,
  index: number,
  counts: readonly ElementBeatCount[],
) {
  const position = after(index);
  const isAt = (boundary: BeatBoundary) =>
    isZeroBeatsBetween(counts, position, boundary);
  if (isAt(measure.start) || isAt(measure.end)) {
    return MeasureBreak.None;
  }
  return element.elementType === ElementType.Martyria ||
    measure.subdivisions.some(isAt)
    ? MeasureBreak.Division
    : MeasureBreak.Split;
}
