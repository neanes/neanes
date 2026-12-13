import type { Bar } from '@/models/Bar';
import {
  BarRole,
  BarStylePreset,
  BarUnbarredStretch,
  measureNumberBeats,
  measuresAreMarked,
} from '@/models/Bar';
import type { NoteElement, ScoreElement } from '@/models/Element';
import { ElementType } from '@/models/Element';
import type { PageSetup } from '@/models/PageSetup';
import { isSectionMarker } from '@/utils/runningMarkers';

import type { BarList } from './BarEditing';
import type {
  BeatBoundary,
  Beats,
  BeatTotals,
  ElementBeatCount,
} from './BeatCounting';
import {
  beatsBetweenTotals,
  countBeats,
  coversBoundary,
  findBoundaryAfterBeats,
  getBeatTotals,
  knownBeatsTotals,
  knownBeatsUpTo,
  knownTwelfths,
} from './BeatCounting';

/**
 * Measures with more than this many known beats are long. Real measures are
 * never that long, so a long measure is a warning, and counting stops there.
 */
export const MAX_MEASURE_BEATS = 12;

export type MeasureWarning =
  /** A long measure: more than MAX_MEASURE_BEATS known beats. */
  | 'tooLong'
  /** A typed number (Simonos Petras) differs from the counted beats. */
  | 'beatsMismatch'
  /** A typed number (Simonos Petras) whose closing bar is missing. */
  | 'unconfirmedNumber';

/**
 * A boundary after merging: bars with exactly zero beats between them (a bar
 * written on both sides of a martyria or drop cap, say) are one boundary.
 */
export interface MeasureBoundary {
  /** Where the boundary is drawn and measured from. */
  position: BeatBoundary;
  /** The strongest role among the merged bars. */
  role: BarRole;
  /** Every stored bar merged into this boundary, in score order. */
  bars: { position: BeatBoundary; bar: Bar }[];
}

/**
 * A measure. A long measure (see isLongMeasure) has the `tooLong` warning
 * and no counted beats, subdivisions or parts: its beats are not counted
 * past MAX_MEASURE_BEATS.
 */
export interface Measure {
  /** 1-based section number, as running markers number sections. */
  section: number;
  start: BeatBoundary;
  end: BeatBoundary;
  /** Whether a bar marks the start; false at a section start or typed number. */
  startBar: boolean;
  /** Whether a bar marks the end; false while the measure is still open. */
  endBar: boolean;
  subdivisions: BeatBoundary[];
  /** Beats of each group between the start, subdivisions and end. */
  parts: Beats[];
  beats: Beats;
  /** The typed number (Simonos Petras), or null. */
  expectedBeats: number | null;
  /**
   * Where `expectedBeats` run out, counted from the start: the ghost bar
   * position, and the target of "Fit bar". Null without a typed number or
   * when the beats run out where no bar can go.
   */
  fitPosition: BeatBoundary | null;
  warnings: MeasureWarning[];
}

export interface MeasureDerivation {
  boundaries: MeasureBoundary[];
  /** The boundaries that are measure edges, in score order. */
  edges: MeasureBoundary[];
  /** In score order; each section's measures are together. */
  measures: Measure[];
  /**
   * Whether every measure is numbered within its section (Karas); see
   * getMeasureNumber. Otherwise measures are not numbered (Simonos Petras).
   */
  numbered: boolean;
}

export type BarStyle = Pick<PageSetup, 'barStylePreset' | 'barUnbarredStretch'>;

/** Whether a measure is long (see MAX_MEASURE_BEATS). */
export function isLongMeasure(measure: Measure) {
  return measure.warnings.includes('tooLong');
}

// The first measure of `section`, or where it would be.
function firstMeasureOfSection(derivation: MeasureDerivation, section: number) {
  return lowerBound(derivation.measures, (m) => m.section < section);
}

/**
 * The 1-based number of a measure within its section, or null when measures
 * are not numbered.
 */
export function getMeasureNumber(
  derivation: MeasureDerivation,
  measure: Measure,
): number | null {
  if (!derivation.numbered) {
    return null;
  }
  const { measures } = derivation;
  let i = lowerBound(measures, (m) => compare(m.start, measure.start) < 0);
  while (i < measures.length && measures[i] !== measure) {
    i++;
  }
  return i - firstMeasureOfSection(derivation, measure.section) + 1;
}

/** How many numbered measures a section has. */
export function getSectionMeasureCount(
  derivation: MeasureDerivation,
  section: number,
) {
  return derivation.numbered
    ? firstMeasureOfSection(derivation, section + 1) -
        firstMeasureOfSection(derivation, section)
    : 0;
}

const START: BeatBoundary = { index: -1, position: 'after' };

export const after = (index: number): BeatBoundary => ({
  index,
  position: 'after',
});

// A boundary while merging. Section edges have no role of their own.
interface Item {
  position: BeatBoundary;
  role: BarRole | 'sectionEdge';
  bars: { position: BeatBoundary; bar: Bar }[];
}

const roleRank = (role: Item['role']) =>
  role === 'sectionEdge' ? 2 : role === BarRole.MeasureEdge ? 1 : 0;

// Beats between boundaries while deriving.
interface BeatSource {
  counts: readonly ElementBeatCount[];
  /** Exact beats, or null when unknown or outside the counted elements. */
  between(from: BeatBoundary, to: BeatBoundary): Beats;
  /** Known beats; the count may stop past MAX_MEASURE_BEATS. */
  known(from: BeatBoundary, to: BeatBoundary): number;
}

// Beats from `totals`. Boundaries outside them have no exact beats, and
// their known beats are counted directly, up to MAX_MEASURE_BEATS.
function totalsSource(totals: BeatTotals): BeatSource {
  const covers = (from: BeatBoundary, to: BeatBoundary) =>
    coversBoundary(totals, from) && coversBoundary(totals, to);
  return {
    counts: totals.counts,
    between: (from, to) =>
      covers(from, to) ? beatsBetweenTotals(totals, from, to) : null,
    known: (from, to) =>
      covers(from, to)
        ? knownBeatsTotals(totals, from, to)
        : knownBeatsUpTo(totals.counts, from, to, MAX_MEASURE_BEATS),
  };
}

/**
 * Derives measures from the boundaries stored in a list and the score's bar
 * style. Pass the whole staff; `counts` defaults to countBeats(elements).
 *
 * - Sections start at section markers and number their measures from 1.
 * - Every stretch is a measure (Karas): each stretch between measure edges,
 *   section starts and section ends is a measure if it has beats and at least
 *   one bar. A section without bars has no measures.
 * - Only unusual measures are marked (Simonos Petras): a typed number starts a
 *   measure at its neume, which runs to the next measure edge, typed number or
 *   section end. A first stretch holding a single neume (a pick-up) is a
 *   measure too.
 * - The None preset has no measures.
 * - Where bars are not printed, the user marks each measure: of the stretches
 *   that every stretch would give, those from a bar with `startsMeasure` to
 *   another bar.
 */
export function deriveMeasures(
  { elements, startBar }: BarList,
  style: BarStyle,
  counts: readonly ElementBeatCount[] = countBeats(elements),
  markers: readonly number[] = findSectionMarkers(elements),
): MeasureDerivation {
  const result: MeasureDerivation = {
    boundaries: [],
    edges: [],
    measures: [],
    numbered: beatNumbersAreCounted(style),
  };
  const source = totalsSource(getBeatTotals(counts));

  for (const section of getSections(markers, elements.length)) {
    const items = mergeZeroBeatItems(
      [
        sectionStartItem(section, startBar),
        ...getItemsBetween(
          elements,
          section.start,
          true,
          sectionEnd(section),
          true,
        ),
        sectionEndItem(section),
      ],
      source,
    );

    result.boundaries.push(...items.filter(isBarItem).map(toBoundary));
    result.measures.push(
      ...deriveItemMeasures(elements, items, section, style, source, {
        numbered: getNumbered(elements, section.first, section.end),
        pickup: true,
        endNumber: null,
      }),
    );
  }

  result.edges = result.boundaries.filter(isEdgeBoundary);
  return result;
}

/**
 * Where the measures of a style come from: nowhere, the stretches between
 * bars, only the stretches the user marks, or typed measure numbers.
 */
export function getMeasureSource(style: BarStyle) {
  if (style.barStylePreset === BarStylePreset.None) {
    return 'none';
  }
  if (measuresAreMarked(style.barStylePreset)) {
    return 'marked';
  }
  return style.barUnbarredStretch === BarUnbarredStretch.Measure
    ? 'everyStretch'
    : 'typedNumbers';
}

/**
 * Whether beat numbers are counted from the bars in this style: every
 * stretch between bars is a measure (as in Karas). Otherwise a number is
 * drawn as typed.
 */
export function beatNumbersAreCounted(style: BarStyle) {
  return getMeasureSource(style) === 'everyStretch';
}

function isEdgeBoundary(boundary: MeasureBoundary) {
  return boundary.role === BarRole.MeasureEdge;
}

interface UnusualOptions {
  /** The typed numbers that start measures, in score order. */
  numbered: Numbered[];
  /** Whether the items start at the section start (see deriveUnusualOnly). */
  pickup: boolean;
  /** The next typed number after the items, if they stop before it. */
  endNumber: BeatBoundary | null;
}

function deriveItemMeasures(
  elements: readonly ScoreElement[],
  items: Item[],
  section: Section,
  style: BarStyle,
  source: BeatSource,
  options: UnusualOptions,
) {
  const measureSource = getMeasureSource(style);
  switch (measureSource) {
    case 'none':
      return [];
    case 'typedNumbers':
      return deriveUnusualOnly(elements, items, section, source, options);
    default:
      return deriveEveryStretch(
        items,
        section,
        source,
        measureSource === 'marked',
      );
  }
}

/** The positions of the section markers (see isSectionMarker). */
export function findSectionMarkers(elements: readonly ScoreElement[]) {
  const markers: number[] = [];
  elements.forEach((element, position) => {
    if (isSectionMarker(element)) {
      markers.push(position);
    }
  });
  return markers;
}

interface Section {
  number: number;
  /** First element position of the section (its marker, if any). */
  first: number;
  /** One past the last element position. */
  end: number;
  start: BeatBoundary;
}

function getSections(markers: readonly number[], length: number): Section[] {
  const starts =
    markers.length === 0 || markers[0] > 0 ? [-1, ...markers] : markers;

  return starts.map((marker, i) => ({
    number: i + 1,
    first: Math.max(marker, 0),
    end: starts[i + 1] ?? length,
    // The marker takes no beats; measuring from after it or from before it is
    // the same.
    start: marker < 0 ? START : after(marker),
  }));
}

const sectionEnd = (section: Section): BeatBoundary => after(section.end - 1);

const sectionStartItem = (section: Section, startBar: Bar | null): Item => ({
  position: section.start,
  role: 'sectionEdge',
  bars:
    startBar != null && section.start.index < 0
      ? [{ position: section.start, bar: startBar }]
      : [],
});

const sectionEndItem = (section: Section): Item => ({
  position: sectionEnd(section),
  role: 'sectionEdge',
  bars: [],
});

// The stored bars between two boundaries, as items in score order, with or
// without bars at either end.
function getItemsBetween(
  elements: readonly ScoreElement[],
  from: BeatBoundary,
  includeFrom: boolean,
  to: BeatBoundary,
  includeTo: boolean,
): Item[] {
  const items: Item[] = [];
  const fromLeast = includeFrom ? 0 : 1;
  const toLeast = includeTo ? 0 : 1;
  const add = (position: BeatBoundary, bar: Bar | null) => {
    if (
      bar != null &&
      compare(position, from) >= fromLeast &&
      compare(to, position) >= toLeast
    ) {
      items.push({ position, role: bar.role, bars: [{ position, bar }] });
    }
  };

  for (
    let index = Math.max(from.index, 0);
    index <= to.index && index < elements.length;
    index++
  ) {
    const element = elements[index];
    if (element.elementType === ElementType.Note) {
      add({ index, position: 'inside' }, (element as NoteElement).barInside);
    }
    add(after(index), element.barAfter);
  }

  return items;
}

// Merges neighbors with exactly zero beats between them. The merged item
// keeps the stronger role and is drawn at the strongest bar.
function mergeZeroBeatItems(items: Item[], source: BeatSource) {
  const merged: Item[] = [];

  for (const item of items) {
    const previous = merged.at(-1);

    if (
      previous == null ||
      source.between(previous.position, item.position) !== 0
    ) {
      merged.push({ ...item, bars: [...item.bars] });
      continue;
    }

    const bars = [...previous.bars, ...item.bars];
    const strongestBar = bars.reduce<(typeof bars)[number] | null>(
      (best, entry) =>
        best == null || roleRank(entry.bar.role) > roleRank(best.bar.role)
          ? entry
          : best,
      null,
    );

    merged[merged.length - 1] = {
      role:
        roleRank(item.role) > roleRank(previous.role)
          ? item.role
          : previous.role,
      position: strongestBar?.position ?? previous.position,
      bars,
    };
  }

  return merged;
}

function isBarItem(item: Item) {
  return item.bars.length > 0;
}

function toBoundary(item: Item): MeasureBoundary {
  // A section edge that absorbed bars is drawn as its strongest bar.
  const role =
    item.role === 'sectionEdge'
      ? item.bars.some((entry) => entry.bar.role === BarRole.MeasureEdge)
        ? BarRole.MeasureEdge
        : BarRole.Subdivision
      : item.role;

  return { position: item.position, role, bars: item.bars };
}

function isEdge(item: Item) {
  return item.role !== BarRole.Subdivision;
}

function hasEdgeBar(item: Item) {
  return item.bars.some((entry) => entry.bar.role === BarRole.MeasureEdge);
}

// Among merged bars, the last measure edge is the one before the music that
// follows.
function startsMeasure(item: Item) {
  return (
    item.bars.findLast((entry) => entry.bar.role === BarRole.MeasureEdge)?.bar
      .startsMeasure === true
  );
}

function buildMeasure(
  section: Section,
  start: Item | { position: BeatBoundary; bars: [] },
  end: Item,
  inner: () => Item[],
  source: BeatSource,
  expectedBeats: number | null,
): Measure {
  const endBar = end.bars.length > 0;
  const long = source.known(start.position, end.position) > MAX_MEASURE_BEATS;

  let subdivisions: BeatBoundary[] = [];
  let parts: Beats[] = [];
  let beats: Beats = null;
  const warnings: MeasureWarning[] = [];
  if (long) {
    warnings.push('tooLong');
  } else {
    subdivisions = inner()
      .filter((item) => item.role === BarRole.Subdivision)
      .map((item) => item.position);
    const points = [start.position, ...subdivisions, end.position];
    parts = points.slice(1).map((point, i) => source.between(points[i], point));
    beats = source.between(start.position, end.position);
  }
  if (expectedBeats != null) {
    if (!endBar) {
      warnings.push('unconfirmedNumber');
    } else if (beats != null && beats !== expectedBeats) {
      warnings.push('beatsMismatch');
    }
  }

  return {
    section: section.number,
    start: start.position,
    end: end.position,
    startBar: start.bars.length > 0,
    endBar,
    subdivisions,
    parts,
    beats,
    expectedBeats,
    fitPosition:
      expectedBeats == null
        ? null
        : // A bar for it can only go in its section.
          findBoundaryAfterBeats(
            source.counts,
            start.position,
            expectedBeats,
            section.end,
          ),
    warnings,
  };
}

function deriveEveryStretch(
  items: Item[],
  section: Section,
  source: BeatSource,
  markedOnly: boolean,
) {
  const measures: Measure[] = [];
  let startIndex = 0;

  for (let i = 1; i < items.length; i++) {
    if (!isEdge(items[i])) {
      continue;
    }

    const start = items[startIndex];
    const end = items[i];
    const innerStart = startIndex + 1;

    if (
      source.between(start.position, end.position) !== 0 &&
      (markedOnly
        ? startsMeasure(start) && hasEdgeBar(end)
        : hasEdgeBar(start) || hasEdgeBar(end))
    ) {
      const measure = buildMeasure(
        section,
        start,
        end,
        () => items.slice(innerStart, i),
        source,
        null,
      );
      measure.startBar = hasEdgeBar(start);
      measure.endBar = hasEdgeBar(end);
      measures.push(measure);
    }

    startIndex = i;
  }

  return measures;
}

interface Numbered {
  start: BeatBoundary;
  expected: number;
  /**
   * The item at the start, when it lies before the items: null for none.
   * Otherwise the items say.
   */
  startItem?: Item | null;
}

// Typed numbers on the notes in [first, end): each starts a measure at its
// neume.
function getNumbered(
  elements: readonly ScoreElement[],
  first: number,
  end: number,
) {
  const numbered: Numbered[] = [];
  for (let index = first; index < end; index++) {
    const element = elements[index];
    const measureNumber =
      element.elementType === ElementType.Note
        ? (element as NoteElement).measureNumber
        : null;
    if (measureNumber != null) {
      numbered.push({
        start: after(index - 1),
        expected: measureNumberBeats[measureNumber],
      });
    }
  }
  return numbered;
}

// With `pickup`, `items` start at the section start; otherwise they start
// after it, and the pick-up lies before them.
function deriveUnusualOnly(
  elements: readonly ScoreElement[],
  items: Item[],
  section: Section,
  source: BeatSource,
  { numbered, pickup, endNumber }: UnusualOptions,
) {
  const measures: Measure[] = [];

  // A pick-up: the first edge bar comes after a single neume.
  const firstEdge = pickup
    ? items.findIndex((item, i) => i > 0 && isEdge(item) && hasEdgeBar(item))
    : -1;
  if (firstEdge > 0) {
    const end = items[firstEdge];
    const single =
      countNotes(elements, items[0].position, end.position, 2) === 1;
    // Beats never decrease along the section, so only the first numbers
    // can be zero beats from its start.
    let startsNumbered = false;
    for (const n of numbered) {
      // The section start item can absorb a bar after zero-beat elements,
      // which moves it past numbers that are zero beats from the start.
      const beats =
        compare(n.start, items[0].position) <= 0
          ? 0
          : source.between(items[0].position, n.start);
      if (beats === 0) {
        startsNumbered = true;
        break;
      }
      if (beats != null) {
        break;
      }
    }
    if (single && !startsNumbered) {
      measures.push(
        buildMeasure(
          section,
          items[0],
          end,
          () => items.slice(1, firstEdge),
          source,
          null,
        ),
      );
    }
  }

  // Typed numbers and items are both in score order, so one walk finds each
  // measure's neighbors. The next edge at or after each item:
  const nextEdge = new Int32Array(items.length + 1).fill(-1);
  for (let i = items.length - 1; i >= 0; i--) {
    nextEdge[i] = isEdge(items[i]) ? i : nextEdge[i + 1];
  }

  // The first item after the current typed number's start.
  let nextItem = 0;
  numbered.forEach(({ start, expected, startItem: given }, n) => {
    while (
      nextItem < items.length &&
      compare(items[nextItem].position, start) <= 0
    ) {
      nextItem++;
    }

    // A bar at the start (with zero beats between) marks it. Items with
    // zero beats between them are merged, so only the last item at or
    // before the start can be zero beats from it.
    const last = nextItem > 0 ? items[nextItem - 1] : undefined;
    const startItem =
      given !== undefined
        ? (given ?? undefined)
        : last !== undefined &&
            isBarItem(last) &&
            source.between(last.position, start) === 0
          ? last
          : undefined;

    // The first edge after the start that is not zero beats from it.
    let endIndex = nextEdge[nextItem];
    while (
      endIndex >= 0 &&
      source.between(start, items[endIndex].position) === 0
    ) {
      endIndex = nextEdge[endIndex + 1];
    }
    // The section end item always qualifies unless the measure is empty.
    let end = items[endIndex] ?? items[items.length - 1];
    let innerEnd = endIndex < 0 ? items.length : endIndex;

    const nextNumbered = numbered[n + 1]?.start ?? endNumber;
    if (nextNumbered != null && compare(nextNumbered, end.position) < 0) {
      // The next typed number ends this measure without a bar.
      end = { position: nextNumbered, role: 'sectionEdge', bars: [] };
      innerEnd = nextItem;
      while (
        innerEnd < items.length &&
        compare(items[innerEnd].position, nextNumbered) < 0
      ) {
        innerEnd++;
      }
    }

    const innerStart = nextItem;
    const measure = buildMeasure(
      section,
      startItem ?? { position: start, bars: [] },
      end,
      () => items.slice(innerStart, innerEnd),
      source,
      expected,
    );
    measures.push(measure);
  });

  return measures.sort((a, b) => compare(a.start, b.start));
}

/**
 * An edit to a staff, in positions after the edit: the bars and beats of the
 * elements in [from, to) may differ, the elements before `from` are
 * unchanged, and those from `to` on are unchanged and moved by `shift`.
 */
export interface StaffEdit {
  from: number;
  to: number;
  shift: number;
}

export interface Rederivation {
  derivation: MeasureDerivation;
  /**
   * The boundaries derived again, and the measures on their sides (enough
   * for resolveBarGlyphs to resolve them).
   */
  changed: Pick<MeasureDerivation, 'boundaries' | 'measures'>;
  /** The bars of elements outside [first, end) are unchanged. */
  first: number;
  end: number;
}

/**
 * Derives measures again after `edit`, reusing `previous` (the derivation
 * before the edit) away from it. Gives the same result as deriveMeasures.
 * `markers` are the section markers after the edit; none may lie in
 * [from, to). Returns null when the edit is not inside one section, or in
 * the rare cases this does not handle.
 *
 * Only a window around the edit is derived again: it reaches until more
 * than MAX_MEASURE_BEATS known beats lie between it and the edit, or to the
 * section edge. Whatever lies outside the window and changes with the edit
 * is a measure crossing the window's edge and reaching into the edit: such
 * a measure has more than MAX_MEASURE_BEATS known beats, so it is long and
 * its beats need not be counted. Its far end comes from `previous`, found
 * by binary search. A crossing measure that is not long lies away from the
 * edit and is the same as before. With the None style, which has no
 * measures, the window covers only the bars that can merge with the edit.
 *
 * `startBar` must be the same as before the edit.
 */
export function rederiveMeasures(
  elements: readonly ScoreElement[],
  style: BarStyle,
  counts: readonly ElementBeatCount[],
  previous: MeasureDerivation,
  edit: StaffEdit,
  markers: readonly number[],
  startBar: Bar | null = null,
): Rederivation | null {
  const { from, to, shift } = edit;
  const section = getSections(markers, elements.length).find(
    (candidate) => candidate.first <= from && to <= candidate.end,
  );
  if (section === undefined) {
    return null;
  }
  const measureSource = getMeasureSource(style);
  const none = measureSource === 'none';
  // Whether measures lie between bars and do not come from typed numbers.
  const everyStretch =
    measureSource === 'everyStretch' || measureSource === 'marked';
  const limit = none ? -1 : MAX_MEASURE_BEATS * 12;

  // A window edge must keep the bars on its two sides from merging, and
  // must not be a typed number's start: a neume with a nonzero first atom
  // and no typed number. The window holds the elements [lo, hi).
  const separates = (index: number) => {
    const element = elements[index];
    const atoms = counts[index].atoms;
    return (
      atoms.length > 0 &&
      atoms[0] !== 0 &&
      (element.elementType !== ElementType.Note ||
        (element as NoteElement).measureNumber == null)
    );
  };
  let lo = section.first;
  let openLeft = false;
  for (
    let index = from - 1, twelfths = 0;
    index > section.start.index;
    index--
  ) {
    twelfths += knownTwelfths(counts[index]);
    if (twelfths > limit && separates(index)) {
      lo = index;
      openLeft = true;
      break;
    }
  }
  let hi = section.end;
  let openRight = false;
  for (let index = to, twelfths = 0; index < section.end; index++) {
    if (twelfths > limit && separates(index)) {
      hi = index;
      openRight = true;
      break;
    }
    twelfths += knownTwelfths(counts[index]);
  }

  const left = openLeft ? after(lo - 1) : section.start;
  const right = openRight ? after(hi - 1) : sectionEnd(section);
  // `right` in positions before the edit.
  const previousRight = shiftPosition(right, -shift);
  const totals = getBeatTotals(counts, lo, hi);
  const source = totalsSource(totals);

  // What lies beyond the window's edges.
  const leftItems: Item[] = [];
  const rightItems: Item[] = [];
  let incoming: Numbered | null = null;
  let keptPickup: Measure | null = null;
  let endNumber: BeatBoundary | null = null;
  if (!openLeft) {
    leftItems.push(sectionStartItem(section, startBar));
  } else if (everyStretch) {
    leftItems.push(edgeItemBefore(previous, left, section, counts, startBar));
  } else if (!none) {
    // A measure crossing the left edge, or a pick-up starting at it (no typed
    // number does).
    const i =
      lowerBound(previous.measures, (m) => compare(m.start, left) <= 0) - 1;
    const crossing = previous.measures[i];
    if (
      crossing?.section === section.number &&
      compare(crossing.end, left) > 0
    ) {
      if (crossing.expectedBeats == null) {
        // A pick-up holds a single neume, so it lies away from the edit.
        if (isLongMeasure(crossing)) {
          return null;
        }
        keptPickup = crossing;
      } else {
        const startItem = crossing.startBar
          ? itemAt(previous.boundaries, crossing.start)
          : null;
        if (startItem === undefined) {
          return null;
        }
        incoming = {
          start: crossing.start,
          expected: crossing.expectedBeats,
          startItem,
        };
      }
    }
  }
  if (!openRight) {
    rightItems.push(sectionEndItem(section));
  } else if (!none) {
    rightItems.push(
      edgeItemAfter(previous, previousRight, section, counts, shift),
    );
    if (!everyStretch) {
      endNumber = numberAfter(
        elements,
        previous,
        previousRight,
        section,
        shift,
      );
    }
  }

  const items = mergeZeroBeatItems(
    [
      ...leftItems,
      ...getItemsBetween(elements, left, !openLeft, right, true),
      ...rightItems,
    ],
    source,
  );
  const inWindow = (position: BeatBoundary) =>
    (openLeft ? compare(position, left) > 0 : compare(position, left) >= 0) &&
    compare(position, right) <= 0;
  const boundaries = items
    .filter((item) => isBarItem(item) && inWindow(item.position))
    .map(toBoundary);

  const numbered = getNumbered(elements, lo, hi);
  const measures = deriveItemMeasures(elements, items, section, style, source, {
    numbered: incoming === null ? numbered : [incoming, ...numbered],
    pickup: !openLeft,
    endNumber,
  });

  // A measure crossing a window edge that is not long is the same as
  // before; take it from `previous`, where its beats were counted.
  for (let i = 0; i < measures.length; i++) {
    const measure = measures[i];
    const outLeft = openLeft && compare(measure.start, left) < 0;
    const outRight = openRight && compare(measure.end, right) > 0;
    if ((!outLeft && !outRight) || isLongMeasure(measure)) {
      continue;
    }
    if (outLeft && outRight) {
      return null;
    }
    const by = outLeft ? 0 : -shift;
    const start = shiftPosition(measure.start, by);
    const before =
      previous.measures[
        lowerBound(previous.measures, (m) => compare(m.start, start) < 0)
      ];
    if (
      before === undefined ||
      compare(before.start, start) !== 0 ||
      compare(before.end, shiftPosition(measure.end, by)) !== 0
    ) {
      return null;
    }
    measures[i] = shiftMeasure(before, -by);
  }

  // Splice the window into the previous derivation.
  const replaces = (position: BeatBoundary) =>
    openLeft ? compare(position, left) <= 0 : compare(position, left) < 0;
  const boundaryStart = lowerBound(previous.boundaries, (b) =>
    replaces(b.position),
  );
  const boundaryEnd = lowerBound(
    previous.boundaries,
    (b) => compare(b.position, previousRight) <= 0,
  );
  const edgeStart = lowerBound(previous.edges, (b) => replaces(b.position));
  const edgeEnd = lowerBound(
    previous.edges,
    (b) => compare(b.position, previousRight) <= 0,
  );
  const firstReplaced =
    openLeft && everyStretch
      ? leftItems[0].position
      : (incoming?.start ?? left);
  const measureStart = lowerBound(previous.measures, (m) =>
    openLeft && !everyStretch && incoming === null
      ? compare(m.start, left) <= 0
      : compare(m.start, firstReplaced) < 0,
  );
  const measureEnd = lowerBound(
    previous.measures,
    (m) => compare(m.start, previousRight) <= 0,
  );
  const shiftAll = <T>(list: T[], by: (entry: T) => T) =>
    shift === 0 ? list : list.map(by);
  const shiftBoundaries = (list: MeasureBoundary[]) =>
    shiftAll(list, (boundary) => shiftBoundary(boundary, shift));

  return {
    derivation: {
      boundaries: previous.boundaries
        .slice(0, boundaryStart)
        .concat(
          boundaries,
          shiftBoundaries(previous.boundaries.slice(boundaryEnd)),
        ),
      edges: previous.edges
        .slice(0, edgeStart)
        .concat(
          boundaries.filter(isEdgeBoundary),
          shiftBoundaries(previous.edges.slice(edgeEnd)),
        ),
      measures: previous.measures.slice(0, measureStart).concat(
        measures,
        shiftAll(previous.measures.slice(measureEnd), (measure) =>
          shiftMeasure(measure, shift),
        ),
      ),
      numbered: previous.numbered,
    },
    changed: {
      boundaries,
      measures: keptPickup === null ? measures : [keptPickup, ...measures],
    },
    first: lo,
    end: hi,
  };
}

// The stored boundary at `position`, as an item; undefined if none.
function itemAt(
  boundaries: readonly MeasureBoundary[],
  position: BeatBoundary,
): Item | undefined {
  const boundary =
    boundaries[
      lowerBound(boundaries, (b) => compare(b.position, position) < 0)
    ];
  return boundary !== undefined && compare(boundary.position, position) === 0
    ? { position, role: boundary.role, bars: boundary.bars }
    : undefined;
}

// The edge item at or before `position` in the section, which is unchanged:
// the last measure edge, or else the section start with any bars it
// absorbed.
function edgeItemBefore(
  previous: MeasureDerivation,
  position: BeatBoundary,
  section: Section,
  counts: readonly ElementBeatCount[],
  startBar: Bar | null,
): Item {
  const edge =
    previous.edges[
      lowerBound(previous.edges, (b) => compare(b.position, position) <= 0) - 1
    ];
  if (edge !== undefined && compare(edge.position, section.start) >= 0) {
    return { position: edge.position, role: edge.role, bars: edge.bars };
  }
  const first =
    previous.boundaries[
      lowerBound(
        previous.boundaries,
        (b) => compare(b.position, section.start) < 0,
      )
    ];
  return first !== undefined &&
    compare(first.position, position) <= 0 &&
    isZeroBeatsFromStart(counts, section, first.bars[0].position)
    ? { position: first.position, role: 'sectionEdge', bars: first.bars }
    : sectionStartItem(section, startBar);
}

// The edge item after `position` (before the edit) in the section, in
// positions after the edit: the next measure edge, or else the section end
// with any bars it absorbed.
function edgeItemAfter(
  previous: MeasureDerivation,
  position: BeatBoundary,
  section: Section,
  counts: readonly ElementBeatCount[],
  shift: number,
): Item {
  const end = shiftPosition(sectionEnd(section), -shift);
  const shifted = (boundary: MeasureBoundary, role: Item['role']): Item => {
    const { position, bars } = shiftBoundary(boundary, shift);
    return { position, role, bars };
  };
  const edge =
    previous.edges[
      lowerBound(previous.edges, (b) => compare(b.position, position) <= 0)
    ];
  if (edge !== undefined && compare(edge.position, end) <= 0) {
    return shifted(edge, edge.role);
  }
  const last =
    previous.boundaries[
      lowerBound(previous.boundaries, (b) => compare(b.position, end) <= 0) - 1
    ];
  if (last !== undefined && compare(last.position, position) > 0) {
    const absorbed = shifted(last, 'sectionEdge');
    if (isZeroBeatsToEnd(counts, section, absorbed.bars.at(-1)!.position)) {
      return absorbed;
    }
  }
  return sectionEndItem(section);
}

// The start of the first typed number after `position` (before the edit) in
// the section, in positions after the edit. Every typed number starts a
// measure; a bar zero beats before the number can start it instead.
function numberAfter(
  elements: readonly ScoreElement[],
  previous: MeasureDerivation,
  position: BeatBoundary,
  section: Section,
  shift: number,
): BeatBoundary | null {
  const measure =
    previous.measures[
      lowerBound(previous.measures, (m) => compare(m.start, position) <= 0)
    ];
  if (
    measure === undefined ||
    measure.section !== section.number ||
    measure.expectedBeats == null
  ) {
    return null;
  }
  const start = shiftPosition(measure.start, shift);
  if (!measure.startBar) {
    return start;
  }
  for (let index = start.index + 1; index < section.end; index++) {
    const element = elements[index];
    if (
      element.elementType === ElementType.Note &&
      (element as NoteElement).measureNumber != null
    ) {
      return after(index - 1);
    }
  }
  return null;
}

// Whether no beats lie between the section start and `position`, so that a
// bar there merges with the section start.
function isZeroBeatsFromStart(
  counts: readonly ElementBeatCount[],
  section: Section,
  position: BeatBoundary,
) {
  let index = position.index;
  if (position.position === 'inside') {
    if (counts[index].splitOffset !== 0) {
      return false;
    }
    index--;
  }
  for (; index > section.start.index; index--) {
    if (counts[index].duration !== 0) {
      return false;
    }
  }
  return true;
}

// Whether no beats lie between `position` and the section end, so that a
// bar there merges with the section end.
function isZeroBeatsToEnd(
  counts: readonly ElementBeatCount[],
  section: Section,
  position: BeatBoundary,
) {
  let index = position.index + 1;
  if (position.position === 'inside') {
    const atoms = counts[position.index].atoms;
    if (atoms.some((atom, i) => i > 0 && atom !== 0)) {
      return false;
    }
  }
  for (; index < section.end; index++) {
    if (counts[index].duration !== 0) {
      return false;
    }
  }
  return true;
}

/**
 * The number of leading entries for which `before` holds; `before` must hold
 * for a prefix of `list`.
 */
export function lowerBound<T>(
  list: readonly T[],
  before: (entry: T) => boolean,
) {
  let low = 0;
  let high = list.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (before(list[middle])) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
}

function shiftPosition(position: BeatBoundary, by: number): BeatBoundary {
  return by === 0
    ? position
    : { index: position.index + by, position: position.position };
}

function shiftBoundary(boundary: MeasureBoundary, by: number): MeasureBoundary {
  return by === 0
    ? boundary
    : {
        position: shiftPosition(boundary.position, by),
        role: boundary.role,
        bars: boundary.bars.map(({ position, bar }) => ({
          position: shiftPosition(position, by),
          bar,
        })),
      };
}

function shiftMeasure(measure: Measure, by: number): Measure {
  return by === 0
    ? measure
    : {
        ...measure,
        start: shiftPosition(measure.start, by),
        end: shiftPosition(measure.end, by),
        subdivisions: measure.subdivisions.map((position) =>
          shiftPosition(position, by),
        ),
        fitPosition:
          measure.fitPosition && shiftPosition(measure.fitPosition, by),
      };
}

// The notes from `from` to `to`, counting no further than `limit`.
function countNotes(
  elements: readonly ScoreElement[],
  from: BeatBoundary,
  to: BeatBoundary,
  limit: number,
) {
  let count = 0;
  for (
    let index = from.index + 1;
    index <= to.index && count < limit;
    index++
  ) {
    if (
      elements[index].elementType === ElementType.Note &&
      !(index === to.index && to.position === 'inside')
    ) {
      count++;
    }
  }
  return count;
}

/** Orders boundaries: inside an element comes before after it. */
export function compare(a: BeatBoundary, b: BeatBoundary) {
  if (a.index !== b.index) {
    return a.index - b.index;
  }
  if (a.position === b.position) {
    return 0;
  }
  return a.position === 'inside' ? -1 : 1;
}
