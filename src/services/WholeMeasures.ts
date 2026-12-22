import type { Bar } from '@/models/Bar';
import { BarHeight } from '@/models/Bar';
import type { PageSetup } from '@/models/PageSetup';

import type { BarChange, BarList } from './BarEditing';
import {
  findNote,
  getBarAt,
  groupAsMeasure,
  hasSplitPoint,
  isMeasureEdge,
  isNote,
  toBarChange,
  visibleBar,
} from './BarEditing';
import type { BeatBoundary } from './BeatCounting';
import { after, isMeasureBreak } from './MeasureDerivation';
import { numbersStartMeasures } from './MeasureNumbers';

// Selections of whole measures, where every bar is one the user placed (Karas
// and Bars Only). Simonos Petras has its own rules: see NumberedMeasures.

const inside = (index: number): BeatBoundary => ({ index, position: 'inside' });

const hasEdge = (list: BarList, position: BeatBoundary) =>
  isMeasureEdge(getBarAt(list, position));

/**
 * The bars that open a measure at the note at `first`, or null if none starts
 * there. There can be several, as on both sides of a martyria, or none at the
 * start of a section or of the list.
 */
function findOpeningBars(list: BarList, first: number): BeatBoundary[] | null {
  if (hasEdge(list, inside(first))) {
    return [inside(first)];
  }
  const found: BeatBoundary[] = [];
  for (let index = first - 1; ; index--) {
    if (hasEdge(list, after(index))) {
      found.push(after(index));
    }
    if (index < 0 || isMeasureBreak(list.elements[index])) {
      return found;
    }
    if (isNote(list.elements[index])) {
      return found.length > 0 ? found : null;
    }
  }
}

/**
 * The bars that close a measure after the note at `last`: none if it does not
 * end there. A half-height bar can be above the next neume (see
 * getSettledPosition).
 */
function findClosingBars(
  list: BarList,
  last: number,
  barHeight: BarHeight,
): BeatBoundary[] {
  const { elements } = list;
  const found: BeatBoundary[] = [];
  let index = last;
  do {
    if (hasEdge(list, after(index))) {
      found.push(after(index));
    }
    index++;
  } while (
    index < elements.length &&
    !isNote(elements[index]) &&
    !isMeasureBreak(elements[index])
  );
  const next = elements[last + 1];
  return found.length === 0 &&
    barHeight === BarHeight.Half &&
    next !== undefined &&
    hasSplitPoint(next) &&
    hasEdge(list, inside(last + 1))
    ? [inside(last + 1)]
    : found;
}

function hasEdgeBetween(list: BarList, first: number, last: number) {
  for (let index = first; index < last; index++) {
    if (
      hasEdge(list, after(index)) ||
      (isNote(list.elements[index + 1]) && hasEdge(list, inside(index + 1)))
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Bar (Ctrl/Cmd+B) on the selected elements start..end (inclusive), where every
 * stretch between bars is a measure: removes the bars at both ends if they are
 * exactly one measure, which joins it to the measures beside it, and else makes
 * them one (see groupAsMeasure). Subdivisions stay.
 */
export function toggleRangeAsMeasure(
  list: BarList,
  start: number,
  end: number,
  barHeight: BarHeight,
): BarChange[] {
  const first = findNote(list.elements, start, end, 1);
  const last = findNote(list.elements, end, start, -1);
  if (first !== null && last !== null && !hasEdgeBetween(list, first, last)) {
    const opening = findOpeningBars(list, first);
    const closing = findClosingBars(list, last, barHeight);
    if (opening !== null && closing.length > 0) {
      return [...opening, ...closing].map((position) =>
        toBarChange(list, position, null),
      );
    }
  }
  return groupAsMeasure(list, start, end, barHeight);
}

/**
 * A copy of the bar after the elements first..last, if it goes with them when
 * they are copied: when they start and end with a measure. Otherwise it is an
 * edge of the selection, not part of it. Where numbers start measures, the
 * numbers place the bars.
 */
export function getCopiedEndBar(
  list: BarList,
  first: number,
  last: number,
  style: Pick<PageSetup, 'barStylePreset'>,
): Bar | null {
  const bar = visibleBar(getBarAt(list, after(last)));
  const firstNote = findNote(list.elements, first, last, 1);
  if (
    numbersStartMeasures(style) ||
    !isMeasureEdge(bar) ||
    firstNote === null ||
    findOpeningBars(list, firstNote) === null
  ) {
    return null;
  }
  // The measure it starts is not copied.
  return { ...bar, startsMeasure: false, startOnly: false };
}
