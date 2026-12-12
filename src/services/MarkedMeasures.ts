import { toRaw } from 'vue';

import type { Bar } from '@/models/Bar';
import { BarHeight, BarRole, createBar } from '@/models/Bar';
import type { NoteElement, ScoreElement } from '@/models/Element';
import { ElementType } from '@/models/Element';
import { isSectionMarker } from '@/utils/runningMarkers';

import type { BarChange, BarList } from './BarEditing';
import {
  cycleBar,
  getBarAt,
  getElementBar,
  hasSplitPoint,
  toBarChange,
  toggleBarBefore,
} from './BarEditing';
import type { BeatBoundary } from './BeatCounting';
import { countBeats, knownTwelfths } from './BeatCounting';
import { MAX_MEASURE_BEATS } from './MeasureDerivation';

// Measures in a style that does not print bars (see measuresAreMarked): only
// the stretches the user marks. The bar at the start of one has
// `startsMeasure`, and it runs to the next measure edge in its section. These
// functions look for the nearest bars, and never further than MAX_REACH
// elements, so that their cost does not depend on the length of the score.

/**
 * How far from a bar the other end of its measure can be, in elements. A new
 * measure has at most MAX_MEASURE_BEATS beats, which no score spreads over so
 * many; one that grew past this counts as having no other end.
 */
const MAX_REACH = 200;

interface Edge {
  position: BeatBoundary;
  bar: Bar;
}

const after = (index: number): BeatBoundary => ({ index, position: 'after' });

const samePosition = (a: BeatBoundary, b: BeatBoundary) =>
  a.index === b.index && a.position === b.position;

const isEdge = (bar: Bar | null): bar is Bar =>
  bar?.role === BarRole.MeasureEdge;

// The positions before `from` in its section, nearest first.
function* positionsBefore(
  { elements }: BarList,
  from: BeatBoundary,
): Generator<BeatBoundary> {
  let { index } = from;
  if (from.position === 'after' && index >= 0) {
    if (isSectionMarker(elements[index])) {
      return;
    }
    if (elements[index].elementType === ElementType.Note) {
      yield { index, position: 'inside' };
    }
  }
  if (index < 0) {
    return;
  }
  const least = Math.max(index - MAX_REACH, 0);
  for (index--; index >= least; index--) {
    yield after(index);
    if (isSectionMarker(elements[index])) {
      return;
    }
    if (elements[index].elementType === ElementType.Note) {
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
    if (isSectionMarker(elements[index])) {
      return;
    }
    if (elements[index].elementType === ElementType.Note) {
      yield { index, position: 'inside' };
    }
    yield after(index);
  }
}

function findEdge(
  list: BarList,
  positions: Iterable<BeatBoundary>,
): Edge | null {
  for (const position of positions) {
    const bar = getBarAt(list, position);
    if (isEdge(bar)) {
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

/** The measure around a position with no measure edge: its two edges. */
function measureAround(list: BarList, position: BeatBoundary) {
  const start = edgeBefore(list, position);
  const end = start?.bar.startsMeasure ? edgeAfter(list, position) : null;
  return end === null ? null : { start: start!.position, end: end.position };
}

// Collects changes by position, so that a later one replaces an earlier one.
class Changes {
  private readonly values = new Map<
    string,
    { position: BeatBoundary; value: Bar | null }
  >();

  public constructor(private readonly list: BarList) {}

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
      edgeBefore(this.list, start)?.bar.startsMeasure
        ? { ...startBar, startsMeasure: false }
        : null,
    );
    this.clearBetween(start, end, () => true);
    if (!getBarAt(this.list, end)!.startsMeasure) {
      this.set(end, null);
    }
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

const isNote = (element: ScoreElement | undefined): element is NoteElement =>
  element?.elementType === ElementType.Note;

// Beats of the elements from `first` to just after `end`, by position. Only
// these and a few before them are counted: a gorgon shortens the note before
// it, so the edges need a margin.
function countAround(list: BarList, first: number, end: number) {
  const { elements } = toRaw(list);
  const margin = 8;
  const from = Math.max(first - margin, 0);
  const counts = countBeats(
    elements.slice(from, Math.min(end + margin, elements.length)),
  );
  return (index: number) => counts[index - from];
}

// The measure edge nearest to a neume on one side, with no other neume
// between: what lies there takes no beats.
function edgeBeside(list: BarList, note: number, step: -1 | 1) {
  const { elements } = list;
  for (let index = step < 0 ? note - 1 : note; ; index += step) {
    if (isEdge(getBarAt(list, after(index)))) {
      return after(index);
    }
    const crossed = step < 0 ? elements[index] : elements[index + 1];
    if (crossed === undefined || isNote(crossed) || isSectionMarker(crossed)) {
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
 */
function getMeasureExtent(list: BarList, first: number, last: number) {
  const { elements } = list;
  const limit = MAX_MEASURE_BEATS * 12;
  const whole = (twelfths: number) => twelfths % 12 === 0;
  const stop = Math.min(last, first + MAX_REACH);
  const countOf = countAround(list, first, stop + 2);
  // Twelfths of a beat before a neume's split point, if it has one.
  const splitAt = (index: number) => {
    const offset = countOf(index).splitOffset;
    return offset == null ? null : Math.round(offset * 12);
  };

  const besideStart = edgeBeside(list, first, -1);
  const firstSplit = splitAt(first);
  const startsInside =
    besideStart === null && firstSplit !== null && !whole(firstSplit);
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
    if (index > first && isSectionMarker(elements[index])) {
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
  const { elements } = list;
  let first = start;
  while (first <= end && !isNote(elements[first])) {
    first++;
  }
  if (first > end) {
    return [];
  }
  const { start: startAt, end: endAt } = getMeasureExtent(list, first, end);
  const startBar = getBarAt(list, startAt);
  const endBar = getBarAt(list, endAt);
  const changes = new Changes(list);

  if (isEdge(startBar) && startBar.startsMeasure && isEdge(endBar)) {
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
    const around = isEdge(bar) ? null : measureAround(list, position);
    if (around !== null) {
      changes.removeMeasure(around.start, around.end);
    }
  }
  changes.clearBetween(startAt, endAt, isEdge);
  changes.set(
    startAt,
    isEdge(startBar) && startBar.startsMeasure
      ? startBar
      : {
          ...(isEdge(startBar) ? startBar : createBar(BarRole.MeasureEdge)),
          startsMeasure: true,
        },
  );
  changes.set(endAt, isEdge(endBar) ? endBar : createBar(BarRole.MeasureEdge));
  return changes.toBarChanges();
}

// Subdivision changes, if they leave measure edges alone and put bars only
// inside a measure: elsewhere there is nothing to divide.
function withinMeasure(list: BarList, changes: BarChange[]) {
  const allowed = changes.every((change) => {
    const position: BeatBoundary =
      change.key === 'startBar'
        ? after(-1)
        : {
            index: list.elements.indexOf(change.element),
            position: change.key === 'barInside' ? 'inside' : 'after',
          };
    return (
      !isEdge(getBarAt(list, position)) &&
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
  if (!isEdge(element.barAfter)) {
    return withinMeasure(
      list,
      cycleBar(list, element, BarRole.Subdivision, BarHeight.Full),
    );
  }
  return hasSplitPoint(element)
    ? withinMeasure(list, [
        {
          element,
          key: 'barInside',
          value:
            element.barInside == null ? createBar(BarRole.Subdivision) : null,
        },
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
 * between two measures joins them.
 */
export function deleteMarkedBar(
  list: BarList,
  position: BeatBoundary,
): BarChange[] {
  const bar = getBarAt(list, position);
  if (bar == null) {
    return [];
  }
  if (isEdge(bar)) {
    const next = bar.startsMeasure ? edgeAfter(list, position) : null;
    const previous = edgeBefore(list, position);
    const ends = previous?.bar.startsMeasure === true;
    if ((next !== null) !== ends) {
      const changes = new Changes(list);
      changes.removeMeasure(
        ends ? previous.position : position,
        ends ? position : next!.position,
      );
      return changes.toBarChanges();
    }
  }
  return [toBarChange(list, position, null)];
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
  const edges: Bar[] = isEdge(existing) ? [existing] : [];
  for (let index = first; index <= last; index++) {
    const element = list.elements[index];
    for (const position of ['inside', 'after'] as const) {
      if (position === 'inside' && !isNote(element)) {
        continue;
      }
      const bar = getElementBar(element, position);
      if (isEdge(bar)) {
        edges.push(bar);
      }
    }
  }
  if (edges.length === 0) {
    return undefined;
  }
  const endsMeasure = edgeBefore(list, before)?.bar.startsMeasure === true;
  if (!endsMeasure && !edges.some((bar) => bar.startsMeasure)) {
    return undefined;
  }
  const { startsMeasure } = edges.at(-1)!;
  if (!endsMeasure && !startsMeasure) {
    return null;
  }
  return edges[0].startsMeasure === startsMeasure
    ? edges[0]
    : { ...edges[0], startsMeasure };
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
  if (!isEdge(bar)) {
    return measureAround(list, position) !== null;
  }
  return beforeBar
    ? edgeBefore(list, position)?.bar.startsMeasure === true
    : bar.startsMeasure && edgeAfter(list, position) !== null;
}

/**
 * Removes the bars that do not belong with new elements about to be pasted:
 * those that mark no whole measure among them, since a lone end would change
 * the measures around it. Inside a measure, only subdivisions stay.
 */
export function dropPartialMeasures(
  elements: readonly ScoreElement[],
  insideMeasure: boolean,
) {
  const list: BarList = { elements, startBar: null };
  const kept = new Set<Bar>();
  let start: Bar | null = null;
  let inner: Bar[] = [];
  const all: { position: BeatBoundary; bar: Bar }[] = [];
  for (const position of everyPosition(elements)) {
    const bar = getBarAt(list, position);
    if (bar === null) {
      continue;
    }
    all.push({ position, bar });
    if (!isEdge(bar)) {
      inner.push(bar);
      continue;
    }
    if (start !== null) {
      [start, ...inner, bar].forEach((entry) => kept.add(entry));
    }
    start = bar.startsMeasure ? bar : null;
    inner = [];
  }
  for (const { position, bar } of all) {
    const element = elements[position.index];
    const keeps = insideMeasure ? !isEdge(bar) : kept.has(bar);
    if (!keeps) {
      setElementBar(element, position, null);
    } else if (bar === start) {
      // It ends a measure, but the one it starts is not whole.
      setElementBar(element, position, { ...bar, startsMeasure: false });
    }
  }
}

function setElementBar(
  element: ScoreElement,
  { position }: BeatBoundary,
  bar: Bar | null,
) {
  if (position === 'inside') {
    (element as NoteElement).barInside = bar;
  } else {
    element.barAfter = bar;
  }
}

function* everyPosition(
  elements: readonly ScoreElement[],
): Generator<BeatBoundary> {
  for (let index = 0; index < elements.length; index++) {
    if (isNote(elements[index])) {
      yield { index, position: 'inside' };
    }
    yield after(index);
  }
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
  if (!isEdge(bar)) {
    return null;
  }
  const starts = bar.startsMeasure && edgeAfter(list, position) !== null;
  const ends = edgeBefore(list, position)?.bar.startsMeasure === true;
  return starts ? (ends ? 'both' : 'start') : ends ? 'end' : null;
}
