import type { Bar } from '@/models/Bar';
import { BarHeight, BarRole, barTypesAreChosen, createBar } from '@/models/Bar';

import type { BarChange, BarList } from './BarEditing';
import {
  findNote,
  getBarAt,
  groupAsMeasure,
  hasSplitPoint,
  isHalfHeight,
  isMartyria,
  isMeasureEdge,
  isNote,
  toBarChange,
  visibleBar,
  withOnMartyria,
} from './BarEditing';
import type { BarGlyphStyle } from './BarGlyphs';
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
  return hasEdge(list, inside(first))
    ? [inside(first)]
    : findEdgesBefore(list, first);
}

// The same for a note that is or would be at `first`, without the bar inside
// it. `getBar` can give the bars as they will be after an edit.
function findEdgesBefore(
  list: BarList,
  first: number,
  getBar = (position: BeatBoundary) => getBarAt(list, position),
): BeatBoundary[] | null {
  const found: BeatBoundary[] = [];
  for (let index = first - 1; ; index--) {
    if (isMeasureEdge(getBar(after(index)))) {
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
 * end there. A half-height bar, as `isHalf` tells, can be above the next neume
 * (see getSettledPosition).
 */
function findClosingBars(
  list: BarList,
  last: number,
  isHalf: (bar: Bar) => boolean,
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
  if (found.length > 0 || next === undefined || !hasSplitPoint(next)) {
    return found;
  }
  const above = getBarAt(list, inside(last + 1));
  return isMeasureEdge(above) && isHalf(above) ? [inside(last + 1)] : found;
}

// Whether a measure ends between the notes: at a bar or a new section.
function hasEdgeBetween(list: BarList, first: number, last: number) {
  for (let index = first; index < last; index++) {
    if (
      hasEdge(list, after(index)) ||
      isMeasureBreak(list.elements[index + 1]) ||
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
    const closing = findClosingBars(
      list,
      last,
      () => barHeight === BarHeight.Half,
    );
    if (opening !== null && closing.length > 0) {
      return [...opening, ...closing].map((position) =>
        toBarChange(list, position, null),
      );
    }
  }
  return groupAsMeasure(list, start, end, barHeight);
}

/** The bars that copied measures bring; null for none. */
export interface CopiedMeasureBars {
  /** The bar before the first element, for needsStartBar. */
  startBar: Bar | null;
  /** The bar after the last element. */
  endBar: Bar | null;
}

/**
 * Copies of the bars at both ends of the elements first..last that go with them
 * when they are copied: when they start and end with a measure. Otherwise those
 * bars are edges of the selection, not part of it. Where numbers start
 * measures, the numbers place the bars.
 *
 * - The end bar can be after an element that is not copied, or above the next
 *   neume. One before the last element is copied with the elements.
 * - The start bar can be before a martyria that is not copied, or above the first
 *   element (see takeStartBarAbove). At the start of a section, where no
 *   bar is needed, it is a new one, except in Bars Only, where the user places
 *   each bar.
 */
export function getCopiedMeasureBars(
  list: BarList,
  first: number,
  last: number,
  style: BarGlyphStyle,
): CopiedMeasureBars {
  const none = { startBar: null, endBar: null };
  const firstNote = findNote(list.elements, first, last, 1);
  const lastNote = findNote(list.elements, last, first, -1);
  if (numbersStartMeasures(style) || firstNote === null || lastNote === null) {
    return none;
  }
  const isHalf = (bar: Bar) => isHalfHeight(bar, style);
  const opening = findOpeningBars(list, firstNote);
  const closing = findClosingBars(list, lastNote, isHalf);
  if (opening === null || closing.length === 0) {
    return none;
  }
  const end = closing.find(({ index }) => index >= last);
  return {
    startBar: getCopiedStartBar(list, first, firstNote, opening, style),
    // A martyria that it was placed on is not copied.
    endBar:
      end === undefined
        ? null
        : withOnMartyria(copyEdge(getBarAt(list, end)), false),
  };
}

function getCopiedStartBar(
  list: BarList,
  first: number,
  firstNote: number,
  opening: BeatBoundary[],
  style: BarGlyphStyle,
): Bar | null {
  // The nearest one that the user sees. A hidden one is at the start of a
  // section, or in Bars Only, and is no bar to copy.
  const position = opening.find(
    (edge) => visibleBar(getBarAt(list, edge)) !== null,
  );
  if (position === undefined) {
    // A section that starts among the elements is copied with them.
    return barTypesAreChosen(style.barStylePreset) ||
      list.elements.slice(first, firstNote).some(isMeasureBreak)
      ? null
      : createBar(BarRole.MeasureEdge);
  }
  // It is copied with the elements if it is among them, but one above the first
  // element is before it.
  const bar = getBarAt(list, position)!;
  const isAboveFirst =
    position.position === 'inside' &&
    position.index === first &&
    isHalfHeight(bar, style);
  if (position.index >= first && !isAboveFirst) {
    return null;
  }
  // One placed on a martyria that is not copied is no longer beside it.
  return withOnMartyria(
    copyEdge(bar),
    bar.onMartyria && isMartyria(list.elements[first]),
  );
}

// A copy of a bar at the edge of copied elements. The measure it starts, if it
// is marked, is not copied.
function copyEdge(bar: Bar | null): Bar | null {
  const visible = visibleBar(bar);
  return visible === null
    ? null
    : { ...visible, startsMeasure: false, startOnly: false };
}

/**
 * Removes the bar above the first element of a copied passage if it is also the
 * start bar (see getCopiedMeasureBars), which takes its place.
 */
export function takeStartBarAbove({ elements, startBar }: BarList) {
  const [first] = elements;
  if (startBar !== null && isNote(first) && isMeasureEdge(first.barInside)) {
    first.barInside = null;
  }
}

/**
 * Whether copied measures pasted at `index` need their start bar (see
 * getCopiedMeasureBars) after the element before them. Not if a measure starts
 * there already: at a bar, also before a martyria, or at the start of a section.
 * `getBar` gives the bars before `index` as the paste leaves them. One that the
 * user does not see (see visibleBar) does not count. In Bars Only a bar that
 * is there stays, whatever its type; elsewhere the start bar replaces a
 * subdivision. A half-height bar then settles above the first neume if that can
 * hold it (see getBarSettlements).
 */
export function needsStartBar(
  list: BarList,
  index: number,
  style: BarGlyphStyle,
  getBar: (position: BeatBoundary) => Bar | null,
) {
  const getVisibleBar = (position: BeatBoundary) =>
    visibleBar(getBar(position));
  return (
    findEdgesBefore(list, index, getVisibleBar) === null &&
    (getVisibleBar(after(index - 1)) === null ||
      !barTypesAreChosen(style.barStylePreset))
  );
}
