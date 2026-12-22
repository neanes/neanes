import { toRaw } from 'vue';

import type { Bar } from '@/models/Bar';
import { BarRole, createBar } from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';

import type { BarChange, BarList, PlacedBar } from './BarEditing';
import {
  applyBarChanges,
  createStartBar,
  findNote,
  getBarAt,
  isMeasureEdge,
  isNote,
  toBarChange,
  withoutEnd,
  withoutStart,
} from './BarEditing';
import type { BeatBoundary } from './BeatCounting';
import {
  countBeatsAround,
  countBeatsBetween,
  knownTwelfths,
} from './BeatCounting';
import {
  after,
  compare,
  isMarkedMeasureSpan,
  isMeasureBreak,
  MAX_MARKED_MEASURE_ELEMENTS,
  MAX_MEASURE_BEATS,
} from './MeasureDerivation';

// Marked measures: the ones the user marks where bars are not printed (see
// measuresAreMarked), and the unusual ones where only those are marked (see
// NumberedMeasures). The bar at the start of one has `startsMeasure`, and it
// runs to the next measure edge in its section, if that is near enough (see
// isMarkedMeasureSpan). These functions look for the nearest bars, never
// further than a marked measure can span, so that their cost does not depend
// on the length of the score. They read the raw elements: reactive ones are
// much slower.

const samePosition = (a: BeatBoundary, b: BeatBoundary) => compare(a, b) === 0;

// The positions before `from` in its section, nearest first, as far as a
// marked measure ending at `from` can start.
function* positionsBefore(
  { elements }: BarList,
  from: BeatBoundary,
): Generator<BeatBoundary> {
  if (from.position === 'after' && from.index >= 0) {
    if (isMeasureBreak(elements[from.index])) {
      return;
    }
    if (isNote(elements[from.index])) {
      yield { index: from.index, position: 'inside' };
    }
  }
  const least = Math.max(from.index - MAX_MARKED_MEASURE_ELEMENTS, -1);
  for (let index = from.index - 1; index >= least; index--) {
    yield after(index);
    if (index < 0 || isMeasureBreak(elements[index])) {
      return;
    }
    if (isNote(elements[index])) {
      yield { index, position: 'inside' };
    }
  }
}

// The positions after `from` in its section, nearest first, as far as a
// marked measure starting at `from` can end.
function* positionsAfter(
  { elements }: BarList,
  from: BeatBoundary,
): Generator<BeatBoundary> {
  if (from.position === 'inside') {
    yield after(from.index);
  }
  const most = Math.min(
    from.index + MAX_MARKED_MEASURE_ELEMENTS,
    elements.length - 1,
  );
  for (let index = from.index + 1; index <= most; index++) {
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

const edgeBefore = (list: BarList, position: BeatBoundary) =>
  findEdge(toRaw(list), positionsBefore(toRaw(list), position));

const edgeAfter = (list: BarList, position: BeatBoundary) =>
  findEdge(toRaw(list), positionsAfter(toRaw(list), position));

// Whether the stretch between two measure edges is a marked measure, as
// MeasureDerivation decides: it has beats, but not too many. Only its own
// beats are counted, with the few elements around that change them.
function isMeasureSpan(list: BarList, start: BeatBoundary, end: BeatBoundary) {
  if (end.index - start.index > MAX_MARKED_MEASURE_ELEMENTS) {
    return false;
  }
  const { beats, known } = countBeatsBetween(
    toRaw(list).elements,
    start,
    end,
    MAX_MEASURE_BEATS,
  );
  return beats !== 0 && isMarkedMeasureSpan(known, start, end);
}

// Where the marked measure that ends at a position starts, if one does.
function measureStartBefore(list: BarList, position: BeatBoundary) {
  const start = edgeBefore(list, position);
  return start?.bar.startsMeasure &&
    isMeasureSpan(list, start.position, position)
    ? start.position
    : null;
}

// Where the marked measure that starts at a bar ends, if one does.
function measureEndAfter(list: BarList, { position, bar }: PlacedBar) {
  if (!bar.startsMeasure) {
    return null;
  }
  const end = edgeAfter(list, position);
  return end !== null && isMeasureSpan(list, position, end.position)
    ? end.position
    : null;
}

// Whether a marked measure ends at a measure edge at a position, and whether
// one starts there.
export const endsMeasureAt = (list: BarList, position: BeatBoundary) =>
  measureStartBefore(list, position) !== null;

const startsMeasureAt = (list: BarList, placed: PlacedBar) =>
  measureEndAfter(list, placed) !== null;

/** The measure around a position with no measure edge: its two edges. */
function measureAround(list: BarList, position: BeatBoundary) {
  const start = edgeBefore(list, position);
  const end = start === null ? null : measureEndAfter(list, start);
  return end === null ? null : { start: start!.position, end };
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

  /** The bar at a position once changed. */
  public get(position: BeatBoundary): Bar | null {
    const changed = this.values.get(`${position.index} ${position.position}`);
    return changed === undefined
      ? getBarAt(this.list, position)
      : changed.value;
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

  /**
   * Removes every measure with a part between `from` and `to` (see
   * removeMeasure), and returns where they were.
   */
  public removeMeasuresBetween(from: BeatBoundary, to: BeatBoundary) {
    const removed: { start: BeatBoundary; end: BeatBoundary }[] = [];
    const remove = (placed: PlacedBar | null) => {
      const end = placed === null ? null : measureEndAfter(this.list, placed);
      if (end !== null && compare(end, from) > 0) {
        removed.push({ start: placed!.position, end });
      }
    };
    remove(edgeBefore(this.list, from));
    for (const position of [
      from,
      ...everyPosition(this.list.elements, from.index + 1, to.index + 1),
    ]) {
      const bar = getBarAt(this.list, position);
      if (isMeasureEdge(bar) && compare(position, to) < 0) {
        remove({ position, bar });
      }
    }
    for (const { start, end } of removed) {
      this.removeMeasure(start, end);
    }
    return removed;
  }

  /** Puts the bars of a measure at `start` and `end`, keeping edges there. */
  public markMeasure(start: BeatBoundary, end: BeatBoundary) {
    const startBar = this.edgeAt(start);
    if (startBar === null) {
      this.set(start, createStartBar());
      this.unmarkLongBefore(start);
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

  // A bar before a new edge at `start` that starts a measure grown too long
  // would now end at the new edge, making a measure nobody marked: it starts
  // none. The bar is taken as changed so far, and an edge already put between
  // them ends its measure instead.
  private unmarkLongBefore(start: BeatBoundary) {
    const before = edgeBefore(this.list, start);
    if (before === null) {
      return;
    }
    const changed = this.values.get(
      `${before.position.index} ${before.position.position}`,
    );
    const bar = changed === undefined ? before.bar : changed.value;
    const edgeBetween = [...this.values.values()].some(
      ({ position, value }) =>
        isMeasureEdge(value) &&
        compare(position, before.position) > 0 &&
        compare(position, start) < 0,
    );
    if (
      bar?.startsMeasure &&
      !edgeBetween &&
      measureEndAfter(this.list, before) === null
    ) {
      this.set(before.position, withoutStart(bar));
    }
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

/**
 * The measure edge nearest to a neume on one side, with no other neume
 * between: what lies there takes no beats.
 */
export function edgeBeside(list: BarList, note: number, step: -1 | 1) {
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
 * - It has at most MAX_MEASURE_BEATS beats and spans at most
 *   MAX_MARKED_MEASURE_ELEMENTS elements: the rest are left out.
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
  const counts = countBeatsAround(
    toRaw(list).elements,
    first,
    Math.min(last, first + MAX_MARKED_MEASURE_ELEMENTS) + 2,
  );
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
  // The end can be inside the neume after the last one.
  const stop = Math.min(last, start.index + MAX_MARKED_MEASURE_ELEMENTS - 1);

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
  if (
    besideEnd !== null &&
    besideEnd.index - start.index <= MAX_MARKED_MEASURE_ELEMENTS
  ) {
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

  if (isMeasureEdge(startBar)) {
    const end = measureEndAfter(list, {
      position: startAt,
      bar: startBar,
    });
    if (end !== null && samePosition(end, endAt)) {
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
  const { start, end } = measureEndsAt(list, position);
  if (end !== null && start === null) {
    changes.removeMeasure(position, end);
  } else if (start !== null && (end === null || numbered)) {
    changes.removeMeasure(start, position);
  } else {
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

/** Removes the bars of a passage pasted inside another measure. */
export function dropPastedBars(elements: readonly ScoreElement[]) {
  for (const element of elements) {
    element.barAfter = null;
    if (isNote(element)) {
      element.barInside = null;
    }
  }
}

/**
 * Removes the bars that do not belong with new elements about to be pasted:
 * those that mark no whole measure among them, since a lone end would change
 * the measures around it. Inside a measure, no pasted bars stay.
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
    dropPastedBars(elements);
    return;
  }
  const list: BarList = { elements, startBar: null };
  const kept = new Set<Bar>();
  let start: Bar | null = null;
  const all: PlacedBar[] = [];
  for (const position of everyPosition(elements)) {
    const bar = getBarAt(list, position);
    if (bar === null) {
      continue;
    }
    all.push({ position, bar });
    if (!isMeasureEdge(bar)) {
      continue;
    }
    if (start !== null) {
      kept.add(start);
      kept.add(bar);
    }
    start = bar.startsMeasure ? bar : null;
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
  const { start, end } = measureEndsAt(list, position);
  return start ?? (end === null ? null : position);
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
  const { start, end } = measureEndsAt(list, position);
  return end !== null
    ? start !== null
      ? 'both'
      : 'start'
    : start !== null
      ? 'end'
      : null;
}

// For the bar at a position, where the marked measure that it ends starts,
// and where the one that it starts ends.
function measureEndsAt(list: BarList, position: BeatBoundary) {
  const bar = getBarAt(list, position);
  return isMeasureEdge(bar)
    ? {
        start: measureStartBefore(list, position),
        end: measureEndAfter(list, { position, bar }),
      }
    : { start: null, end: null };
}
