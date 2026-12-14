import { toRaw } from 'vue';

import type { Bar } from '@/models/Bar';
import { BarHeight, BarRole, createBar } from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';

import type { BarChange, BarList, PlacedBar } from './BarEditing';
import {
  applyBarChanges,
  createStartBar,
  cycleBar,
  findNote,
  getBarAt,
  hasSplitPoint,
  isMeasureEdge,
  isNote,
  toBarChange,
  toElementBarChange,
  toggleBarBefore,
  withoutEnd,
} from './BarEditing';
import type { BeatBoundary } from './BeatCounting';
import { countBeatsAround, knownTwelfths } from './BeatCounting';
import {
  after,
  compare,
  isMeasureBreak,
  MAX_MEASURE_BEATS,
} from './MeasureDerivation';

// Marked measures: the ones the user marks where bars are not printed (see
// measuresAreMarked), and the unusual ones where only those are marked (see
// NumberedMeasures). The bar at the start of one has `startsMeasure`, and it
// runs to the next measure edge in its section. These functions look for the
// nearest bars, and never further than MAX_REACH elements, so that their cost
// does not depend on the length of the score.

/**
 * How far from a bar the other end of its measure can be, in elements. A new
 * measure has at most MAX_MEASURE_BEATS beats, which no score spreads over so
 * many; one that grew past this counts as having no other end.
 */
const MAX_REACH = 200;

const samePosition = (a: BeatBoundary, b: BeatBoundary) => compare(a, b) === 0;

// The positions before `from` in its section, nearest first.
function* positionsBefore(
  { elements }: BarList,
  from: BeatBoundary,
): Generator<BeatBoundary> {
  let { index } = from;
  if (from.position === 'after' && index >= 0) {
    if (isMeasureBreak(elements[index])) {
      return;
    }
    if (isNote(elements[index])) {
      yield { index, position: 'inside' };
    }
  }
  if (index < 0) {
    return;
  }
  const least = Math.max(index - MAX_REACH, 0);
  for (index--; index >= least; index--) {
    yield after(index);
    if (isMeasureBreak(elements[index])) {
      return;
    }
    if (isNote(elements[index])) {
      yield { index, position: 'inside' };
    }
  }
  if (least === 0) {
    yield after(-1);
  }
}

// The positions after `from` in its section, nearest first.
function* positionsAfter(
  { elements }: BarList,
  from: BeatBoundary,
): Generator<BeatBoundary> {
  if (from.position === 'inside') {
    yield after(from.index);
  }
  const end = Math.min(from.index + 1 + MAX_REACH, elements.length);
  for (let index = from.index + 1; index < end; index++) {
    if (isMeasureBreak(elements[index])) {
      return;
    }
    if (isNote(elements[index])) {
      yield { index, position: 'inside' };
    }
    yield after(index);
  }
}

function findEdge(
  list: BarList,
  positions: Iterable<BeatBoundary>,
): PlacedBar | null {
  for (const position of positions) {
    const bar = getBarAt(list, position);
    if (isMeasureEdge(bar)) {
      return { position, bar };
    }
  }
  return null;
}

// These read the raw elements: reactive ones are much slower.
const edgeBefore = (list: BarList, position: BeatBoundary) =>
  findEdge(toRaw(list), positionsBefore(toRaw(list), position));

const edgeAfter = (list: BarList, position: BeatBoundary) =>
  findEdge(toRaw(list), positionsAfter(toRaw(list), position));

// Whether a marked measure ends at a measure edge at a position, and whether
// one starts there.
export const endsMeasureAt = (list: BarList, position: BeatBoundary) =>
  edgeBefore(list, position)?.bar.startsMeasure === true;

const startsMeasureAt = (list: BarList, { position, bar }: PlacedBar) =>
  bar.startsMeasure && edgeAfter(list, position) !== null;

/** The measure around a position with no measure edge: its two edges. */
function measureAround(list: BarList, position: BeatBoundary) {
  const start = edgeBefore(list, position);
  const end = start?.bar.startsMeasure ? edgeAfter(list, position) : null;
  return end === null ? null : { start: start!.position, end: end.position };
}

function getChangePosition(list: BarList, change: BarChange): BeatBoundary {
  return change.key === 'startBar'
    ? after(-1)
    : {
        index: list.elements.indexOf(change.element),
        position: change.key === 'barInside' ? 'inside' : 'after',
      };
}

/**
 * Collects changes by position, so that a later one replaces an earlier one.
 */
export class BarChangeSet {
  private readonly values = new Map<
    string,
    { position: BeatBoundary; value: Bar | null }
  >();

  /**
   * `keepsBars` says that a bar of the user's own at the start of a removed
   * measure stays, rather than going with it.
   */
  public constructor(
    private readonly list: BarList,
    private readonly keepsBars = false,
  ) {}

  public set(position: BeatBoundary, value: Bar | null) {
    this.values.set(`${position.index} ${position.position}`, {
      position,
      value,
    });
  }

  /**
   * Removes the measure from `start` to `end` with its subdivisions. An edge
   * shared with the measure beside it stays for that one.
   */
  public removeMeasure(start: BeatBoundary, end: BeatBoundary) {
    const startBar = getBarAt(this.list, start)!;
    this.set(
      start,
      endsMeasureAt(this.list, start) || (this.keepsBars && !startBar.startOnly)
        ? { ...startBar, startsMeasure: false, startOnly: false }
        : null,
    );
    this.clearBetween(start, end, () => true);
    this.set(end, withoutEnd(getBarAt(this.list, end)));
  }

  /** Puts the bars of a measure at `start` and `end`, keeping edges there. */
  public markMeasure(start: BeatBoundary, end: BeatBoundary) {
    const startBar = this.edgeAt(start);
    if (startBar === null) {
      this.set(start, createStartBar());
    } else {
      this.set(
        start,
        startBar.startsMeasure
          ? startBar
          : { ...startBar, startsMeasure: true },
      );
    }
    const endBar = this.edgeAt(end) ?? createBar(BarRole.MeasureEdge);
    this.set(end, endBar.startOnly ? { ...endBar, startOnly: false } : endBar);
  }

  // The measure edge at a position as changed so far, or else as stored.
  private edgeAt(position: BeatBoundary) {
    const changed = this.values.get(`${position.index} ${position.position}`);
    if (isMeasureEdge(changed?.value ?? null)) {
      return changed!.value;
    }
    const bar = getBarAt(this.list, position);
    return isMeasureEdge(bar) ? bar : null;
  }

  public clearBetween(
    start: BeatBoundary,
    end: BeatBoundary,
    clears: (bar: Bar) => boolean,
  ) {
    for (const position of positionsAfter(this.list, start)) {
      if (samePosition(position, end)) {
        return;
      }
      const bar = getBarAt(this.list, position);
      if (bar != null && clears(bar)) {
        this.set(position, null);
      }
    }
  }

  public toBarChanges(): BarChange[] {
    return [...this.values.values()]
      .filter(({ position, value }) => getBarAt(this.list, position) !== value)
      .map(({ position, value }) => toBarChange(this.list, position, value));
  }
}

// The measure edge nearest to a neume on one side, with no other neume
// between: what lies there takes no beats.
function edgeBeside(list: BarList, note: number, step: -1 | 1) {
  const { elements } = list;
  for (let index = step < 0 ? note - 1 : note; ; index += step) {
    if (isMeasureEdge(getBarAt(list, after(index)))) {
      return after(index);
    }
    const crossed = step < 0 ? elements[index] : elements[index + 1];
    if (crossed === undefined || isNote(crossed) || isMeasureBreak(crossed)) {
      return null;
    }
  }
}

/**
 * Where the measure of the selected neumes first..last starts and ends.
 *
 * - A measure starts and ends on a beat. In a neume with a split point, such
 *   as the running elaphron, the first note often finishes the beat before
 *   it. So a measure starting with such a neume starts inside it, and one
 *   that ends just before it ends inside it too.
 * - It has at most MAX_MEASURE_BEATS beats: the rest are left out.
 * - It stays in one section.
 *
 * With `startsAtNeume`, it never starts inside the first neume, which has its
 * number.
 */
export function getMeasureExtent(
  list: BarList,
  first: number,
  last: number,
  startsAtNeume: boolean,
) {
  const { elements } = list;
  const limit = MAX_MEASURE_BEATS * 12;
  const whole = (twelfths: number) => twelfths % 12 === 0;
  const stop = Math.min(last, first + MAX_REACH);
  const counts = countBeatsAround(toRaw(list).elements, first, stop + 2);
  const countOf = (index: number) => counts(index)!;
  // Twelfths of a beat before a neume's split point, if it has one.
  const splitAt = (index: number) => {
    const offset = countOf(index).splitOffset;
    return offset == null ? null : Math.round(offset * 12);
  };

  const besideStart = edgeBeside(list, first, -1);
  const firstSplit = splitAt(first);
  const startsInside =
    !startsAtNeume &&
    besideStart === null &&
    firstSplit !== null &&
    !whole(firstSplit);
  const start: BeatBoundary =
    besideStart ??
    (startsInside ? { index: first, position: 'inside' } : after(first - 1));

  let total = startsInside ? -firstSplit : 0;
  let end = after(first);
  let endsOnBeat = false;
  const offer = (position: BeatBoundary, twelfths: number) => {
    if (twelfths <= limit && (whole(twelfths) || !endsOnBeat)) {
      end = position;
      endsOnBeat = whole(twelfths);
    }
  };
  let lastNote = first;
  for (let index = first; index <= stop && total <= limit; index++) {
    if (index > first && isMeasureBreak(elements[index])) {
      break;
    }
    if (!isNote(elements[index])) {
      continue;
    }
    const split = splitAt(index);
    if (index > first && split !== null) {
      offer({ index, position: 'inside' }, total + split);
    }
    total += knownTwelfths(countOf(index));
    offer(after(index), total);
    lastNote = index;
  }
  if (total > limit) {
    return { start, end };
  }

  // All the neumes fit, so the measure ends after the last one.
  const besideEnd = edgeBeside(list, lastNote, 1);
  if (besideEnd !== null) {
    return { start, end: besideEnd };
  }
  const next = lastNote + 1;
  const split =
    next < elements.length && isNote(elements[next]) ? splitAt(next) : null;
  return {
    start,
    end:
      split !== null &&
      !whole(total) &&
      whole(total + split) &&
      total + split <= limit
        ? ({ index: next, position: 'inside' } as const)
        : after(lastNote),
  };
}

/**
 * Bar (Ctrl/Cmd+B) on the selected elements start..end (inclusive): makes
 * their neumes a measure (see getMeasureExtent), or removes the measure if
 * they already are one.
 *
 * Measures do not overlap: any other measure the neumes belong to is removed.
 * A bar already at either end is used, also from beyond a martyria and the
 * like, which take no beats.
 */
export function toggleMarkedMeasure(
  list: BarList,
  start: number,
  end: number,
): BarChange[] {
  const first = findNote(list.elements, start, end, 1);
  return first === null
    ? []
    : toggleMeasureAt(list, getMeasureExtent(list, first, end, false));
}

/**
 * toggleMarkedMeasure for an extent from getMeasureExtent. `numbered` is for
 * measures with numbers (see NumberedMeasures).
 */
export function toggleMeasureAt(
  list: BarList,
  { start: startAt, end: endAt }: { start: BeatBoundary; end: BeatBoundary },
  numbered = false,
): BarChange[] {
  const startBar = getBarAt(list, startAt);
  const endBar = getBarAt(list, endAt);
  const changes = new BarChangeSet(list, numbered);

  if (isMeasureEdge(startBar) && startBar.startsMeasure) {
    const next = edgeAfter(list, startAt);
    if (next !== null && samePosition(next.position, endAt)) {
      changes.removeMeasure(startAt, endAt);
      return changes.toBarChanges();
    }
  }

  // The measures around either end, if any, and the edges between.
  for (const [position, bar] of [
    [startAt, startBar],
    [endAt, endBar],
  ] as const) {
    const around = isMeasureEdge(bar) ? null : measureAround(list, position);
    if (around !== null) {
      changes.removeMeasure(around.start, around.end);
    }
  }
  changes.clearBetween(startAt, endAt, isMeasureEdge);
  changes.markMeasure(startAt, endAt);
  return changes.toBarChanges();
}

// Subdivision changes, if they leave measure edges alone and put bars only
// inside a measure: elsewhere there is nothing to divide.
function withinMeasure(list: BarList, changes: BarChange[]) {
  const allowed = changes.every((change) => {
    const position = getChangePosition(list, change);
    return (
      !isMeasureEdge(getBarAt(list, position)) &&
      (change.value === null || measureAround(list, position) !== null)
    );
  });
  return allowed ? changes : [];
}

/**
 * Subdivision (Ctrl/Cmd+Shift+B) on a selected element, as cycleBar, but only
 * inside a marked measure. After its last neume there is only the end, so a
 * subdivision can go just inside that neume, if it has a split point.
 */
export function cycleMarkedSubdivision(
  list: BarList,
  element: ScoreElement,
): BarChange[] {
  if (!isMeasureEdge(element.barAfter)) {
    return withinMeasure(
      list,
      cycleBar(list, element, BarRole.Subdivision, BarHeight.Full),
    );
  }
  return hasSplitPoint(element)
    ? withinMeasure(list, [
        toElementBarChange(
          element,
          'inside',
          element.barInside == null ? createBar(BarRole.Subdivision) : null,
        ),
      ])
    : [];
}

/** Subdivision Before, as toggleBarBefore, but only inside a measure. */
export function toggleMarkedSubdivisionBefore(
  list: BarList,
  element: ScoreElement,
): BarChange[] {
  return withinMeasure(
    list,
    toggleBarBefore(list, element, BarRole.Subdivision, BarHeight.Full),
  );
}

/**
 * Deletes the bar at a position. An end of a measure takes the whole measure
 * with it, since the measure would otherwise run on to another bar. A bar
 * between two measures joins them, or with `numbered` deletes the first.
 */
export function deleteMarkedBar(
  list: BarList,
  position: BeatBoundary,
  numbered = false,
): BarChange[] {
  const bar = getBarAt(list, position);
  if (bar == null) {
    return [];
  }
  const changes = new BarChangeSet(list);
  const end = getMeasureEnd(list, position);
  switch (numbered && end === 'both' ? 'end' : end) {
    case 'start':
      changes.removeMeasure(position, edgeAfter(list, position)!.position);
      break;
    case 'end':
      changes.removeMeasure(edgeBefore(list, position)!.position, position);
      break;
    default:
      changes.set(position, null);
  }
  return changes.toBarChanges();
}

/**
 * What happens to the bar before a run of removed elements first..last (see
 * getBarChangesForRemoval): what is left of a measure partly in the run stays
 * a measure, and a measure wholly in it goes. Undefined when no marked
 * measure starts or ends at the run, so that the usual rule applies.
 */
export function getMarkedBarBeforeRun(
  list: BarList,
  first: number,
  last: number,
): Bar | null | undefined {
  const before = after(first - 1);
  const existing = getBarAt(list, before);
  const edges: Bar[] = isMeasureEdge(existing) ? [existing] : [];
  for (const position of everyPosition(list.elements, first, last + 1)) {
    const bar = getBarAt(list, position);
    if (isMeasureEdge(bar)) {
      edges.push(bar);
    }
  }
  if (edges.length === 0) {
    return undefined;
  }
  const endsMeasure = endsMeasureAt(list, before);
  if (!endsMeasure && !edges.some((bar) => bar.startsMeasure)) {
    return undefined;
  }
  const { startsMeasure } = edges.at(-1)!;
  if (!endsMeasure && !startsMeasure) {
    return null;
  }
  const startOnly = startsMeasure && !endsMeasure && edges[0].startOnly;
  return edges[0].startsMeasure === startsMeasure &&
    edges[0].startOnly === startOnly
    ? edges[0]
    : { ...edges[0], startsMeasure, startOnly };
}

/**
 * Whether elements put after `position` would be inside a measure.
 * `beforeBar` says that they go before a bar there.
 */
export function insertsInsideMeasure(
  list: BarList,
  position: BeatBoundary,
  beforeBar: boolean,
) {
  const bar = getBarAt(list, position);
  if (!isMeasureEdge(bar)) {
    return measureAround(list, position) !== null;
  }
  return beforeBar
    ? endsMeasureAt(list, position)
    : startsMeasureAt(list, { position, bar });
}

/** Removes the measure edges of new elements, leaving only subdivisions. */
export function dropMeasureEdges(elements: readonly ScoreElement[]) {
  for (const element of elements) {
    if (isMeasureEdge(element.barAfter)) {
      element.barAfter = null;
    }
    if (isNote(element) && isMeasureEdge(element.barInside)) {
      element.barInside = null;
    }
  }
}

/**
 * Removes the bars that do not belong with new elements about to be pasted:
 * those that mark no whole measure among them, since a lone end would change
 * the measures around it. Inside a measure, only subdivisions stay.
 *
 * They go into `destination` at `index`, before the bar there if `beforeBar`.
 */
export function dropPartialMeasures(
  elements: readonly ScoreElement[],
  destination: BarList,
  index: number,
  beforeBar: boolean,
) {
  if (insertsInsideMeasure(destination, after(index - 1), beforeBar)) {
    dropMeasureEdges(elements);
    return;
  }
  const list: BarList = { elements, startBar: null };
  const kept = new Set<Bar>();
  let start: Bar | null = null;
  let inner: Bar[] = [];
  const all: PlacedBar[] = [];
  for (const position of everyPosition(elements)) {
    const bar = getBarAt(list, position);
    if (bar === null) {
      continue;
    }
    all.push({ position, bar });
    if (!isMeasureEdge(bar)) {
      inner.push(bar);
      continue;
    }
    if (start !== null) {
      [start, ...inner, bar].forEach((entry) => kept.add(entry));
    }
    start = bar.startsMeasure ? bar : null;
    inner = [];
  }
  const changes = new BarChangeSet(list);
  for (const { position, bar } of all) {
    if (!kept.has(bar)) {
      changes.set(position, null);
    } else if (bar === start) {
      // It ends a measure, but the one it starts is not whole.
      changes.set(position, {
        ...bar,
        startsMeasure: false,
        startOnly: false,
      });
    }
  }
  applyBarChanges(changes.toBarChanges());
}

function* everyPosition(
  elements: readonly ScoreElement[],
  first = 0,
  end = elements.length,
): Generator<BeatBoundary> {
  for (let index = first; index < end; index++) {
    if (isNote(elements[index])) {
      yield { index, position: 'inside' };
    }
    yield after(index);
  }
}

/**
 * Where the measure starts that the bar at a position ends or, if it ends
 * none, starts. Null for any other bar.
 */
export function getMeasureStartAt(
  list: BarList,
  position: BeatBoundary,
): BeatBoundary | null {
  switch (getMeasureEnd(list, position)) {
    case 'start':
      return position;
    case null:
      return null;
    default:
      return edgeBefore(list, position)!.position;
  }
}

/** The last measure edge in a list. */
export function findLastEdge(list: BarList): PlacedBar | null {
  return (
    [...everyPosition(list.elements)]
      .map((position) => ({ position, bar: getBarAt(list, position) }))
      .findLast((placed): placed is PlacedBar => isMeasureEdge(placed.bar)) ??
    null
  );
}

export type MeasureEnd = 'start' | 'end' | 'both';

/**
 * Which end of a marked measure the bar at a position is. Null for one that
 * is neither, such as a subdivision or a bar from another style.
 */
export function getMeasureEnd(
  list: BarList,
  position: BeatBoundary,
): MeasureEnd | null {
  const bar = getBarAt(list, position);
  if (!isMeasureEdge(bar)) {
    return null;
  }
  const starts = startsMeasureAt(list, { position, bar });
  const ends = endsMeasureAt(list, position);
  return starts ? (ends ? 'both' : 'start') : ends ? 'end' : null;
}
