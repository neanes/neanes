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
  findBeatsEnd,
  getBeatTotals,
  isZeroBeatsBetween,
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
  /** A stored bar closes a numbered measure at another number of beats. */
  | 'beatsMismatch'
  /** A number whose beats run out where no bar can go. */
  | 'beatsEndInsideNeume'
  /** A number whose beats cannot be counted, so it has no closing bar. */
  | 'beatsUnknown'
  /** A number whose beats reach past the next number. */
  | 'numberCutShort'
  /** A measure without a number: its beats are not a whole 2 to 8. */
  | 'noNumber'
  /** A closed measure, or a part of one, has a fraction of a beat. */
  | 'notWhole'
  /** Beats left over from implicit measures (see ImplicitMeasures). */
  | 'oddBeats';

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
  /** 1-based number of its section (see isMeasureBreak). */
  section: number;
  start: BeatBoundary;
  end: BeatBoundary;
  /** Whether a bar marks the start; false at a section start or number. */
  startBar: boolean;
  /** Whether a bar marks the end; false while the measure is still open. */
  endBar: boolean;
  /**
   * Whether the bar at the end is worked out from the number: it is where the
   * number's beats run out, follows them, and is not stored.
   */
  closedByNumber: boolean;
  /** Whether nothing marks it: see ImplicitMeasures. */
  implicit: boolean;
  subdivisions: BeatBoundary[];
  /** Beats of each group between the start, subdivisions and end. */
  parts: Beats[];
  beats: Beats;
  /** The typed number (Simonos Petras), or null. */
  expectedBeats: number | null;
  /** Whether it waits for a number (see NoteElement.measureNumberPending). */
  pending: boolean;
  /**
   * Where `expectedBeats` run out, counted from the start. Null without a
   * typed number, when the beats run out where no bar can go, or when they
   * reach past the next number.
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

/** Whether a measure starts at a number, or waits for one. */
export function startsAtNumber(measure: Measure) {
  return measure.expectedBeats != null || measure.pending;
}

/** Whether a note starts a measure where numbers do: see startsAtNumber. */
export function hasMeasureNumber(note: NoteElement) {
  return note.measureNumber != null || note.measureNumberPending;
}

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
 * - Sections start at mode keys and section markers (see isMeasureBreak) and
 *   number their measures from 1.
 * - Every stretch is a measure (Karas): each stretch between measure edges,
 *   section starts and section ends is a measure if it has beats and at least
 *   one bar. A section without bars has no measures.
 * - Only unusual measures are marked (Simonos Petras): a typed number starts a
 *   measure at its neume. The measure ends where the number's beats run out,
 *   or at a stored measure edge before that. If they cannot run out, it goes
 *   on to the next measure edge, typed number or section end. A neume that
 *   waits for a number starts a measure too, up to the next of those. A first
 *   stretch holding a single neume or at most one beat (a pick-up) is a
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
  breaks: readonly number[] = findMeasureBreaks(elements),
): MeasureDerivation {
  const { boundaries, measures } = deriveSections(
    { elements, startBar },
    getSections(breaks, elements.length),
    style,
    totalsSource(getBeatTotals(counts)),
  );
  return {
    boundaries,
    edges: boundaries.filter(isEdgeBoundary),
    measures,
    numbered: beatNumbersAreCounted(style),
  };
}

// The bars and measures of whole sections.
function deriveSections(
  { elements, startBar }: BarList,
  sections: readonly Section[],
  style: BarStyle,
  source: BeatSource,
) {
  const boundaries: MeasureBoundary[] = [];
  const measures: Measure[] = [];
  for (const section of sections) {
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

    boundaries.push(...items.filter(isBarItem).map(toBoundary));
    measures.push(
      ...deriveItemMeasures(elements, items, section, style, source, {
        numbered: getNumbered(elements, section.first, section.end),
        pickup: true,
        endNumber: null,
      }),
    );
  }

  return { boundaries, measures };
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

/**
 * Whether an element starts a section: a mode key or a section marker. No
 * measure goes past it, and measures are numbered from 1 again after it.
 */
export function isMeasureBreak(element: ScoreElement) {
  return (
    element.elementType === ElementType.ModeKey || isSectionMarker(element)
  );
}

/** Whether no beats lie between the start of a section and element `first`. */
export function isAtSectionStart(
  elements: readonly ScoreElement[],
  counts: readonly ElementBeatCount[],
  first: number,
) {
  for (let index = first - 1; index >= 0; index--) {
    if (isMeasureBreak(elements[index])) {
      return true;
    }
    if (counts[index].duration !== 0) {
      return false;
    }
  }
  return true;
}

/** The positions of the measure breaks among the elements [from, to). */
export function findMeasureBreaks(
  elements: readonly ScoreElement[],
  from = 0,
  to = elements.length,
) {
  const breaks: number[] = [];
  for (let index = from; index < to; index++) {
    if (isMeasureBreak(elements[index])) {
      breaks.push(index);
    }
  }
  return breaks;
}

interface Section {
  number: number;
  /** First element position of the section (its break, if any). */
  first: number;
  /** One past the last element position. */
  end: number;
  start: BeatBoundary;
}

function getSections(breaks: readonly number[], length: number): Section[] {
  const starts = breaks[0] === 0 ? breaks : [-1, ...breaks];
  return starts.map((start, i) => ({
    number: i + 1,
    first: Math.max(start, 0),
    end: starts[i + 1] ?? length,
    // The break takes no beats; measuring from after it or from before it is
    // the same. Nothing precedes a break on the first element.
    start: start <= 0 ? START : after(start),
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

interface MeasureEnds {
  start: BeatBoundary;
  startBar: boolean;
  end: BeatBoundary;
  endBar: boolean;
  /** The items between the ends. */
  inner: () => Item[];
}

const isWhole = (beats: Beats) => beats == null || Number.isInteger(beats);

function buildMeasure(
  section: Section,
  { start, startBar, end, endBar, inner }: MeasureEnds,
  source: BeatSource,
): Measure {
  let subdivisions: BeatBoundary[] = [];
  let parts: Beats[] = [];
  let beats: Beats = null;
  const warnings: MeasureWarning[] = [];
  if (source.known(start, end) > MAX_MEASURE_BEATS) {
    warnings.push('tooLong');
  } else {
    subdivisions = inner()
      .filter((item) => item.role === BarRole.Subdivision)
      .map((item) => item.position);
    const points = [start, ...subdivisions, end];
    parts = points.slice(1).map((point, i) => source.between(points[i], point));
    beats = source.between(start, end);
    if (endBar && !(isWhole(beats) && parts.every(isWhole))) {
      warnings.push('notWhole');
    }
  }

  return {
    section: section.number,
    start,
    end,
    startBar,
    endBar,
    closedByNumber: false,
    implicit: false,
    subdivisions,
    parts,
    beats,
    expectedBeats: null,
    pending: false,
    fitPosition: null,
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
      measures.push(
        buildMeasure(
          section,
          {
            start: start.position,
            startBar: hasEdgeBar(start),
            end: end.position,
            endBar: hasEdgeBar(end),
            inner: () => items.slice(innerStart, i),
          },
          source,
        ),
      );
    }

    startIndex = i;
  }

  return measures;
}

// A warning about the number says what notWhole would.
function replaceNotWhole(warnings: MeasureWarning[], by: MeasureWarning) {
  return [by, ...warnings.filter((warning) => warning !== 'notWhole')];
}

interface Numbered {
  start: BeatBoundary;
  /** The number's beats, or null for a measure that waits for a number. */
  expected: number | null;
  /**
   * Whether a bar is at the start, when the start lies before the items.
   * Otherwise the items say.
   */
  startBar?: boolean;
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
    if (element.elementType !== ElementType.Note) {
      continue;
    }
    const note = element as NoteElement;
    if (hasMeasureNumber(note)) {
      numbered.push({
        start: after(index - 1),
        expected:
          note.measureNumber == null
            ? null
            : measureNumberBeats[note.measureNumber],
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

  // A pick-up: the first edge bar comes after a single neume or at most a
  // beat.
  const firstEdge = pickup
    ? items.findIndex((item, i) => i > 0 && isEdge(item) && hasEdgeBar(item))
    : -1;
  if (firstEdge > 0) {
    const end = items[firstEdge];
    const beats = source.between(items[0].position, end.position);
    const short =
      (beats != null && beats <= 1) ||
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
    if (
      short &&
      !startsNumbered &&
      (numbered.length === 0 || compare(end.position, numbered[0].start) <= 0)
    ) {
      measures.push(
        buildMeasure(
          section,
          {
            start: items[0].position,
            startBar: isBarItem(items[0]),
            end: end.position,
            endBar: true,
            inner: () => items.slice(1, firstEdge),
          },
          source,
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
  // The last numbered measure, if it is closed by its number.
  let previous: Measure | null = null;
  numbered.forEach(({ start: at, expected, startBar: given }, n) => {
    while (
      nextItem < items.length &&
      compare(items[nextItem].position, at) <= 0
    ) {
      nextItem++;
    }
    const innerStart = nextItem;

    // A bar at the start (with zero beats between) marks it: one that the
    // measure before it ends with, or a stored one. Items with zero beats
    // between them are merged, so only the last item at or before the start
    // can be zero beats from it.
    let start = at;
    let startBar = given ?? false;
    if (given === undefined) {
      const last = nextItem > 0 ? items[nextItem - 1] : undefined;
      if (
        previous !== null &&
        isZeroBeatsBetween(source.counts, previous.end, at)
      ) {
        start = previous.end;
        startBar = true;
      } else if (
        last !== undefined &&
        isBarItem(last) &&
        source.between(last.position, at) === 0
      ) {
        start = last.position;
        startBar = true;
      }
    }

    // The first edge after the start that is not zero beats from it.
    let endIndex = nextEdge[nextItem];
    while (
      endIndex >= 0 &&
      source.between(start, items[endIndex].position) === 0
    ) {
      endIndex = nextEdge[endIndex + 1];
    }
    // The section end item always qualifies unless the measure is empty.
    const edge = items[endIndex] ?? items[items.length - 1];
    let end = edge.position;
    let endBar = isBarItem(edge);

    const nextNumber = numbered[n + 1]?.start ?? endNumber;
    const cut = nextNumber != null && compare(nextNumber, end) < 0;
    if (cut) {
      // The next typed number ends this measure without a bar.
      end = nextNumber;
      endBar = false;
    }

    // Where the number's beats run out, if that is in the measure.
    const beatsEnd =
      expected === null
        ? null
        : findBeatsEnd(source.counts, start, expected, section.end);
    const fits =
      beatsEnd?.kind === 'boundary' &&
      (nextNumber == null || compare(beatsEnd.position, nextNumber) <= 0)
        ? beatsEnd.position
        : null;
    const closedByNumber =
      fits !== null &&
      compare(fits, end) <= 0 &&
      !(endBar && isZeroBeatsBetween(source.counts, fits, end));
    if (closedByNumber) {
      end = fits;
      endBar = true;
    }

    const measure = buildMeasure(
      section,
      {
        start,
        startBar,
        end,
        endBar,
        inner: () => {
          const inner: Item[] = [];
          for (
            let i = innerStart;
            i < items.length && compare(items[i].position, end) < 0;
            i++
          ) {
            // A subdivision where the number closes the measure divides
            // nothing.
            if (
              !closedByNumber ||
              !isZeroBeatsBetween(source.counts, items[i].position, end)
            ) {
              inner.push(items[i]);
            }
          }
          return inner;
        },
      },
      source,
    );
    measure.closedByNumber = closedByNumber;
    measure.expectedBeats = expected;
    measure.pending = expected === null;
    measure.fitPosition = fits;
    if (expected === null) {
      if (endBar) {
        measure.warnings = replaceNotWhole(measure.warnings, 'noNumber');
      }
    } else if (!closedByNumber) {
      if (endBar) {
        if (
          isLongMeasure(measure) ||
          (measure.beats != null && measure.beats !== expected)
        ) {
          measure.warnings = replaceNotWhole(measure.warnings, 'beatsMismatch');
        }
      } else if (
        beatsEnd!.kind !== 'boundary' &&
        beatsEnd!.kind !== 'short' &&
        beatsEnd!.index <= end.index
      ) {
        measure.warnings.unshift(
          beatsEnd!.kind === 'unknown' ? 'beatsUnknown' : 'beatsEndInsideNeume',
        );
      } else if (cut) {
        measure.warnings.unshift('numberCutShort');
      }
    }
    measures.push(measure);
    previous = closedByNumber ? measure : null;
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
 * `breaks` are the measure breaks after the edit. Returns null when the edit
 * is not between two breaks, or in the rare cases this does not handle (see
 * rederiveSections).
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
  breaks: readonly number[],
  startBar: Bar | null = null,
): Rederivation | null {
  const { from, to, shift } = edit;
  // An edit at the first element of a section also ends the section before.
  const section = getSections(breaks, elements.length).find(
    ({ first, end }) => (first < from || first === 0) && to <= end,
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
        !hasMeasureNumber(element as NoteElement))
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
      if (startsAtNumber(crossing)) {
        incoming = {
          start: crossing.start,
          expected: crossing.expectedBeats,
          startBar: crossing.startBar,
        };
      } else {
        // A pick-up is short, so it lies away from the edit.
        if (isLongMeasure(crossing)) {
          return null;
        }
        keptPickup = crossing;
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

/**
 * rederiveMeasures for an edit that adds or removes measure breaks, or that
 * it does not handle: derives the sections around the edit again.
 * `previousBreaks` are the measure breaks before the edit.
 */
export function rederiveSections(
  { elements, startBar }: BarList,
  style: BarStyle,
  counts: readonly ElementBeatCount[],
  previous: MeasureDerivation,
  { from, to, shift }: StaffEdit,
  breaks: readonly number[],
  previousBreaks: readonly number[],
): Rederivation {
  // A section that only touches the edit can have had its end there moved.
  const sections = getSections(breaks, elements.length).filter(
    (section) => section.end >= from && section.first <= to,
  );
  // The sections after the edit are numbered again if there are more or fewer.
  const renumber =
    getSections(breaks, 0).length - getSections(previousBreaks, 0).length;
  const { first } = sections[0];
  const { end } = sections[sections.length - 1];
  const changed = deriveSections(
    { elements, startBar },
    sections,
    style,
    totalsSource(getBeatTotals(counts, first, end)),
  );

  const splice = <T>(
    list: readonly T[],
    positionOf: (entry: T) => BeatBoundary,
    replacement: readonly T[],
    moveEntry: (entry: T) => T,
  ) => {
    const rest = list.slice(
      lowerBound(list, (entry) => positionOf(entry).index < end - shift),
    );
    return [
      ...list.slice(
        0,
        first === 0
          ? 0
          : lowerBound(list, (entry) => positionOf(entry).index < first),
      ),
      ...replacement,
      ...(shift === 0 && renumber === 0 ? rest : rest.map(moveEntry)),
    ];
  };
  const spliceBoundaries = (
    list: readonly MeasureBoundary[],
    replacement: readonly MeasureBoundary[],
  ) =>
    splice(
      list,
      (b) => b.position,
      replacement,
      (b) => shiftBoundary(b, shift),
    );
  return {
    derivation: {
      boundaries: spliceBoundaries(previous.boundaries, changed.boundaries),
      edges: spliceBoundaries(
        previous.edges,
        changed.boundaries.filter(isEdgeBoundary),
      ),
      measures: splice(
        previous.measures,
        (m) => m.start,
        changed.measures,
        (m) => ({
          ...shiftMeasure(m, shift),
          section: m.section + renumber,
        }),
      ),
      numbered: previous.numbered,
    },
    changed,
    first,
    end,
  };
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
    !startsAtNumber(measure)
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
      hasMeasureNumber(element as NoteElement)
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

/** The boundary that a stored bar at a position is merged into. */
export function findBoundaryAt(
  boundaries: readonly MeasureBoundary[],
  position: BeatBoundary,
): MeasureBoundary | undefined {
  // Merged boundaries do not overlap: the one holding the bar is the first
  // whose last bar is not before it.
  const boundary =
    boundaries[
      lowerBound(
        boundaries,
        ({ bars }) => compare(bars.at(-1)!.position, position) < 0,
      )
    ];
  return boundary?.bars.some((bar) => compare(bar.position, position) === 0)
    ? boundary
    : undefined;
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

export function shiftMeasure(measure: Measure, by: number): Measure {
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
