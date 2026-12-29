import { toRaw } from 'vue';

import type { Bar } from '@/models/Bar';
import type { Score } from '@/models/Score';

import type { BarChange, BarList } from './BarEditing';
import {
  applyBarChanges,
  getBarAt,
  getDrawnPosition,
  getSettledPosition,
  goesAboveSplitPoints,
  isNote,
  mergeBars,
  toBarChange,
  withAlternateLines,
} from './BarEditing';
import type { BarGlyphStyle } from './BarGlyphs';
import {
  deriveEdit,
  deriveList,
  findEditedRange,
  getEditedAlternateLines,
  getLastPass,
  hasStyle,
  isBoundaryUnchanged,
} from './BarPass';
import type { BarDrawingStyle } from './BarSlots';
import { stopsChoosingBarTypes } from './BarStyleChanges';
import type { BeatBoundary } from './BeatCounting';
import { endsMeasureAt } from './MarkedMeasures';
import { numbersStartMeasures } from './MeasureNumbers';
import { getNumberedMeasureBars } from './NumberedMeasures';

// The bar changes that complete an edit, in its undo step (see Workspace):
// moving bars that cannot stay where the edit left them, and storing the bars
// of typed numbers.

/**
 * The changes that settle bars where an edit left one that could not stay
 * there. They complete the edit, in its undo step (see Workspace):
 *
 * - A bar among elements that cannot hold bars (after a text box before a mode
 *   key, say) goes just before the next neume or martyria, where it is drawn.
 * - A bar directly before a neume with a split point goes above it (see
 *   goesAboveSplitPoints and goesAboveNext), unless it ends a marked measure,
 *   which keeps its beats.
 *
 * Where bars meet, the stronger one stays (see mergeBars).
 *
 * Only bars that were not there, between the same two elements, in the last
 * pass are moved, so a score keeps the bars it was saved with. Leaving
 * Manual settles every bar, as full-height ones can be directly before a
 * neume with a split point there.
 *
 * Runs after every edit, so it looks only near the edits since the last pass
 * (see recordBarEdits), or at every bar when they are unknown or the
 * score left Manual.
 */
export function getBarSettlements(score: Score): BarChange[] {
  const { staves, pageSetup } = toRaw(score);
  return staves.map(toRaw).flatMap((staff) => {
    const elements = toRaw(staff.elements);
    const cache = getLastPass(elements);
    if (!cache?.pending || stopsChoosingBarTypes(cache.style, pageSetup)) {
      return withAlternateLines(staff).flatMap((list) =>
        getListSettlements(list, pageSetup),
      );
    }
    const { first, end } = findEditedRange(
      elements,
      staff.startBar,
      cache,
      cache.pending,
    );
    // A bar settles only if it or a neighbor changed, or if its neighbors
    // were not next to each other.
    return [
      ...getListSettlements(staff, pageSetup, first - 1, end),
      ...getEditedAlternateLines(elements, cache, cache.pending).flatMap(
        (line) => getListSettlements(line, pageSetup),
      ),
    ];
  });
}

// Settles the bars after the elements in [from, to); -1 is the start bar.
function getListSettlements(
  list: BarList,
  style: BarGlyphStyle,
  from = -1,
  to = Infinity,
): BarChange[] {
  const elements = toRaw(list.elements);
  const raw: BarList = { elements, startBar: list.startBar };
  const cache = getLastPass(elements);
  const settlesAll =
    cache !== undefined && stopsChoosingBarTypes(cache.style, style);
  const moves: { index: number; bar: Bar; target: BeatBoundary }[] = [];

  const last = Math.min(to, elements.length - 1);
  for (let index = Math.max(from, -1); index < last; index++) {
    const bar = index < 0 ? list.startBar : elements[index].barAfter;
    if (bar == null) {
      continue;
    }
    const drawn = getDrawnPosition(elements, index);
    if (drawn === null) {
      continue;
    }
    let target = getSettledPosition(
      elements,
      drawn,
      goesAboveSplitPoints(bar, style),
    );
    // A measure keeps its beats. Asked only of a bar that would move, as
    // finding the measure counts its beats.
    if (
      target.position === 'inside' &&
      endsMeasureAt(raw, { index, position: 'after' })
    ) {
      target = getSettledPosition(elements, drawn, false);
    }
    if (target.index === index) {
      continue;
    }
    const kept =
      cache !== undefined && isBoundaryUnchanged(elements, index, bar, cache);
    if (kept && !(settlesAll && drawn === index)) {
      continue;
    }

    moves.push({ index, bar, target });
  }

  // Several bars can move to one place, or to one that another bar leaves, so
  // take every moving bar out before merging them in.
  const settled = new Map<
    string,
    { position: BeatBoundary; bar: Bar | null }
  >();
  const keyOf = ({ index, position }: BeatBoundary) => `${index} ${position}`;
  for (const { index } of moves) {
    const position: BeatBoundary = { index, position: 'after' };
    settled.set(keyOf(position), { position, bar: null });
  }
  for (const { bar, target } of moves) {
    const key = keyOf(target);
    const staged = settled.get(key);
    const existing = staged === undefined ? getBarAt(raw, target) : staged.bar;
    settled.set(key, { position: target, bar: mergeBars(existing, bar) });
  }
  return [...settled.values()].map(({ position, bar }) =>
    toBarChange(list, position, bar),
  );
}

/**
 * The bars to store for every number in a list whose beats are there (see
 * getNumberedMeasureBars), in a style where numbers start measures.
 */
export function getNumberBarsInList(
  list: BarList,
  style: BarDrawingStyle,
): BarChange[] {
  return toRaw(list.elements).some(
    (element) => isNote(element) && element.measureNumber !== null,
  )
    ? getNumberedMeasureBars(list, deriveList(list, style))
    : [];
}

/**
 * Changes the bars of a list that is in no score, and of its alternate lines,
 * as an edit that adds it to a score of this style does (see
 * getBarSettlements and getNumberBars).
 */
export function completeBars(list: BarList, style: BarDrawingStyle) {
  for (const line of withAlternateLines(list)) {
    applyBarChanges(getListSettlements(line, style));
    if (numbersStartMeasures(style)) {
      applyBarChanges(getNumberBarsInList(line, style));
    }
  }
}

/**
 * The bars to store for the numbers whose beats an edit completed (see
 * getNumberedMeasureBars), in the staves and the alternate lines of their
 * notes. Looks only near the edits since the last pass (see recordBarEdits),
 * or everywhere without one or after a bar style change.
 */
export function getNumberBars(score: Score): BarChange[] {
  const { staves, pageSetup } = toRaw(score);
  if (!numbersStartMeasures(pageSetup)) {
    return [];
  }
  const inFull = (list: BarList) => getNumberBarsInList(list, pageSetup);
  return staves.map(toRaw).flatMap((staff) => {
    const elements = toRaw(staff.elements);
    const cache = getLastPass(elements);
    if (!cache?.pending || !hasStyle(cache, pageSetup)) {
      return withAlternateLines(staff).flatMap(inFull);
    }
    const { pending } = cache;
    if (pending.size === 0) {
      return [];
    }
    const edit = deriveEdit(
      elements,
      staff.startBar,
      pageSetup,
      cache,
      pending,
    );
    return [
      ...(edit === 'unchanged'
        ? []
        : getNumberedMeasureBars(staff, edit.rederivation.changed)),
      ...getEditedAlternateLines(elements, cache, pending).flatMap(inFull),
    ];
  });
}
