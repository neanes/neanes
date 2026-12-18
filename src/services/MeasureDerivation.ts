import type { Bar } from '@/models/Bar';
import {
  BarMeasureSides,
  BarRole,
  BarStylePreset,
  barTypesAreChosen,
  measureNumberBeats,
} from '@/models/Bar';
import type { NoteElement, ScoreElement } from '@/models/Element';
import { ElementType } from '@/models/Element';
import type { PageSetup } from '@/models/PageSetup';
import { isSectionMarker } from '@/utils/runningMarkers';

import type { BarList } from './BarEditing';
import { findNote, isNote } from './BarEditing';
import type {
  BeatBoundary,
  Beats,
  BeatTotals,
  ElementBeatCount,
} from './BeatCounting';
import {
  beatsBetweenTotals,
  countBeats,
  findBeatsEnd,
  getBeatTotals,
  isZeroBeatsBetween,
  knownBeatsTotals,
} from './BeatCounting';

/**
 * Measures with more than this many known beats are long. Real measures are
 * never that long, so a long measure is a warning, and counting stops there.
 * Where measures are grouped (see measuresAreGrouped), a marked measure can
 * be no longer: see isMarkedMeasureSpan.
 */
export const MAX_MEASURE_BEATS = 12;

/**
 * The most elements a marked measure spans, counted as the difference of the
 * element positions of its ends. Beats that cannot be counted count as none,
 * so this bounds the search for the other end of a measure where they do.
 * Real measures of 12 beats have far fewer elements.
 */
export const MAX_MARKED_MEASURE_ELEMENTS = 200;

/**
 * Whether a marked measure can run from `start` to `end`, with `known` beats
 * that can be counted between them: one that grew longer marks no measure
 * (see MeasureDerivation.longMarks). The editor asks the same when it looks
 * for the other end of a measure (see MarkedMeasures).
 */
export function isMarkedMeasureSpan(
  known: number,
  start: BeatBoundary,
  end: BeatBoundary,
) {
  return (
    known <= MAX_MEASURE_BEATS &&
    end.index - start.index <= MAX_MARKED_MEASURE_ELEMENTS
  );
}

export type MeasureWarning =
  /** A long measure: more than MAX_MEASURE_BEATS known beats. */
  | 'tooLong'
  /** Bars marked as a measure that grew too long (see longMarks). */
  | 'marksTooLong'
  /** A numbered measure has another number of beats. */
  | 'beatsMismatch'
  /** A number whose beats run out where no bar can go. */
  | 'beatsEndInsideNeume'
  /** A number whose beats cannot be counted, so it has no bars. */
  | 'beatsUnknown'
  /** A number whose beats reach past the next number. */
  | 'numberCutShort'
  /** A marked measure that needs a number (see Measure.needsNumber). */
  | 'noNumber'
  /** A closed measure, or a part of one, has a fraction of a beat. */
  | 'notWhole'
  /** Beats left over from implicit measures (see ImplicitMeasures). */
  | 'oddBeats'
  /**
   * An implicit measure of more than two beats, as a neume is held over
   * where its bar would go (see ImplicitMeasures).
   */
  | 'heldOverBar';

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
  /** Whether no beats lie between the start of its section and it. */
  startsSection: boolean;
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
  /** Whether nothing marks it: see ImplicitMeasures. */
  implicit: boolean;
  subdivisions: BeatBoundary[];
  /** Beats of each group between the start, subdivisions and end. */
  parts: Beats[];
  beats: Beats;
  /** The typed number (Simonos Petras), or null. */
  expectedBeats: number | null;
  /**
   * Whether it has no number but needs one: it is marked, and its beats are
   * not 1 or a whole 2 to 8.
   */
  needsNumber: boolean;
  /**
   * Where `expectedBeats` run out, counted from the start. Null without a
   * typed number, when the beats run out where no bar can go, or when they
   * reach past the start of the next measure.
   */
  fitPosition: BeatBoundary | null;
  /**
   * For a typed number whose bars are not stored yet: where the one at the end
   * goes. Null while that is unknown (see getNumberedMeasureBars).
   */
  closesAt: BeatBoundary | null;
  warnings: MeasureWarning[];
}

export interface MeasureDerivation {
  boundaries: MeasureBoundary[];
  /** The boundaries that are measure edges, in score order. */
  edges: MeasureBoundary[];
  /** In score order; each section's measures are together. */
  measures: Measure[];
  /**
   * Where measures are grouped, the stretches marked as measures that are no
   * longer measures because they grew too long (see isMarkedMeasureSpan), in
   * score order. Each has only the `marksTooLong` warning, and is in no other
   * list.
   */
  longMarks: Measure[];
  /**
   * Whether every measure is numbered within its section (Karas); see
   * getMeasureNumber. Otherwise measures are not numbered (Simonos Petras).
   */
  numbered: boolean;
}

export type BarStyle = Pick<PageSetup, 'barStylePreset'>;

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

/**
 * The index of the first note that starts in a measure, which has its number.
 * A note split by the start of the measure starts in the one before.
 */
export function findFirstNote(
  elements: readonly ScoreElement[],
  { start, end }: Pick<Measure, 'start' | 'end'>,
) {
  return findNote(elements, start.index + 1, end.index, 1);
}

/**
 * Whether the bars at a boundary end the measure before it. One that only
 * starts the next measure does not.
 */
export function hasEndBar({ bars }: Pick<MeasureBoundary, 'bars'>) {
  return bars.some(
    ({ bar }) => bar.role === BarRole.MeasureEdge && !bar.startOnly,
  );
}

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
  /** Exact beats, or null when unknown. */
  between(from: BeatBoundary, to: BeatBoundary): Beats;
  known(from: BeatBoundary, to: BeatBoundary): number;
}

const totalsSource = (totals: BeatTotals): BeatSource => ({
  counts: totals.counts,
  between: (from, to) => beatsBetweenTotals(totals, from, to),
  known: (from, to) => knownBeatsTotals(totals, from, to),
});

/**
 * Derives measures from the boundaries stored in a list and the score's bar
 * style. Pass the whole staff; `counts` defaults to countBeats(elements).
 *
 * - Sections start at mode keys and section markers (see isMeasureBreak) and
 *   number their measures from 1.
 * - Every stretch is a measure (Karas): each stretch between measure edges,
 *   section starts and section ends is a measure if it has beats and at least
 *   one bar. A section without bars has no measures.
 * - Only unusual measures are marked (Simonos Petras): a measure runs from a
 *   bar with `startsMeasure` to the next measure edge, and can have a number
 *   on its first neume. A number elsewhere starts a measure whose bars are not
 *   stored yet (see getNumberedMeasureBars), up to the next measure edge,
 *   number or section end.
 * - The None preset has no measures.
 * - Where bars are not printed, only a bar with `startsMeasure` starts one.
 */
export function deriveMeasures(
  { elements, startBar }: BarList,
  style: BarStyle,
  counts: readonly ElementBeatCount[] = countBeats(elements),
  breaks: readonly number[] = findMeasureBreaks(elements),
): MeasureDerivation {
  const { boundaries, measures, longMarks } = deriveSections(
    { elements, startBar },
    getSections(breaks, elements.length),
    style,
    totalsSource(getBeatTotals(counts)),
  );
  return {
    boundaries,
    edges: boundaries.filter(isEdgeBoundary),
    measures,
    longMarks,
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
  const longMarks: Measure[] = [];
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

    items.forEach((item, i) => {
      if (isBarItem(item)) {
        boundaries.push(toBoundary(item, i === 0));
      }
    });
    measures.push(
      ...deriveItemMeasures(elements, items, section, style, source, longMarks),
    );
  }

  return { boundaries, measures, longMarks };
}

/**
 * Where the measures of a style come from: nowhere (Bars Only), every stretch
 * between bars (Karas), only the stretches the user marks (Not Printed), or
 * those and typed numbers, with two-beat measures assumed between them
 * (Simonos Petras).
 */
export function getMeasureSource(style: BarStyle) {
  switch (style.barStylePreset) {
    case BarStylePreset.None:
      return 'none';
    case BarStylePreset.NotPrinted:
      return 'marked';
    case BarStylePreset.Karas:
      return 'everyStretch';
    case BarStylePreset.SimonosPetras:
      return 'typedNumbers';
  }
}

/**
 * Whether beat numbers are counted from the bars in this style: every
 * stretch between bars is a measure (as in Karas). Otherwise a number is
 * drawn as typed.
 */
export function beatNumbersAreCounted(style: BarStyle) {
  return getMeasureSource(style) === 'everyStretch';
}

/**
 * Whether the editor offers the measure subdivision commands: only where
 * every stretch between bars is a measure, as beat numbers are counted.
 */
export const subdivisionsAreOffered = beatNumbersAreCounted;

/** Bars Only also allows manually placed theseos glyphs. */
export function subdivisionBarsAreAllowed(style: BarStyle) {
  return (
    barTypesAreChosen(style.barStylePreset) || subdivisionsAreOffered(style)
  );
}

/**
 * Whether only some stretches are measures, each grouped by the user with its
 * own start and end, rather than every stretch between bars.
 */
export function measuresAreGrouped(style: BarStyle) {
  const source = getMeasureSource(style);
  return source === 'marked' || source === 'typedNumbers';
}

/**
 * Whether a bar that only starts a measure is not drawn: where only unusual
 * measures are marked, or bars are only marks, with bars only at the end.
 */
export function hidesMeasureStarts(
  style: BarStyle & Pick<PageSetup, 'barMeasureSides'>,
) {
  const source = getMeasureSource(style);
  return (
    (source === 'typedNumbers' || source === 'none') &&
    style.barMeasureSides === BarMeasureSides.End
  );
}

function isEdgeBoundary(boundary: MeasureBoundary) {
  return boundary.role === BarRole.MeasureEdge;
}

function deriveItemMeasures(
  elements: readonly ScoreElement[],
  items: Item[],
  section: Section,
  style: BarStyle,
  source: BeatSource,
  longMarks: Measure[],
) {
  const measureSource = getMeasureSource(style);
  switch (measureSource) {
    case 'none':
      return [];
    case 'typedNumbers':
      return deriveNumbered(elements, items, section, source, longMarks);
    case 'marked':
      return deriveEveryStretch(items, section, source, longMarks);
    default:
      return deriveEveryStretch(items, section, source, null);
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

function toBoundary(item: Item, startsSection: boolean): MeasureBoundary {
  // A section edge that absorbed bars is drawn as its strongest bar.
  const role =
    item.role === 'sectionEdge'
      ? item.bars.some((entry) => entry.bar.role === BarRole.MeasureEdge)
        ? BarRole.MeasureEdge
        : BarRole.Subdivision
      : item.role;

  return { position: item.position, role, bars: item.bars, startsSection };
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

/** The fields of a measure without a number. */
export const noNumber = {
  expectedBeats: null,
  needsNumber: false,
  fitPosition: null,
  closesAt: null,
} as const;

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
    implicit: false,
    subdivisions,
    parts,
    beats,
    ...noNumber,
    warnings,
  };
}

// The measures between the edges of a section. With `longMarks`, only the
// marked ones (see startsMeasure), and those too long go to `longMarks`.
function deriveEveryStretch(
  items: Item[],
  section: Section,
  source: BeatSource,
  longMarks: Measure[] | null,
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

    const markedOnly = longMarks !== null;
    const candidate = markedOnly
      ? startsMeasure(start) && hasEdgeBar(end)
      : hasEdgeBar(start) || hasEdgeBar(end);
    if (
      candidate &&
      markedOnly &&
      !isMarkedMeasureSpan(
        source.known(start.position, end.position),
        start.position,
        end.position,
      )
    ) {
      longMarks.push({
        section: section.number,
        start: start.position,
        end: end.position,
        startBar: true,
        endBar: true,
        implicit: false,
        subdivisions: [],
        parts: [],
        beats: null,
        ...noNumber,
        warnings: ['marksTooLong'],
      });
    } else if (
      candidate &&
      source.between(start.position, end.position) !== 0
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

const numberBeats = new Set<Beats>(Object.values(measureNumberBeats));

// Only unusual measures are marked: the marked ones, with their numbers, and
// those of numbers whose bars are not stored yet.
function deriveNumbered(
  elements: readonly ScoreElement[],
  items: Item[],
  section: Section,
  source: BeatSource,
  longMarks: Measure[],
) {
  const sectionLongMarks: Measure[] = [];
  const marked = deriveEveryStretch(items, section, source, sectionLongMarks);
  // One with a number is that number's measure, which says it is too long.
  longMarks.push(
    ...sectionLongMarks.filter((mark) => {
      const first = findFirstNote(elements, mark);
      return (
        first === null || (elements[first] as NoteElement).measureNumber == null
      );
    }),
  );
  const numbers: { index: number; beats: number }[] = [];
  for (let index = section.first; index < section.end; index++) {
    const element = elements[index];
    if (isNote(element) && element.measureNumber != null) {
      numbers.push({ index, beats: measureNumberBeats[element.measureNumber] });
    }
  }

  const open: Measure[] = [];
  let m = 0;
  numbers.forEach(({ index, beats }, n) => {
    const at = after(index - 1);
    while (m < marked.length && compare(marked[m].end, at) <= 0) {
      m++;
    }
    const measure = marked[m] as Measure | undefined;
    if (measure === undefined || compare(measure.start, at) > 0) {
      const next = numbers[n + 1];
      open.push(
        deriveOpen(
          items,
          section,
          source,
          at,
          beats,
          next === undefined ? null : after(next.index - 1),
        ),
      );
    } else if (
      findNote(elements, measure.start.index + 1, index, 1) === index
    ) {
      measure.expectedBeats = beats;
    }
  });

  const measures = marked
    .concat(open)
    .sort((a, b) => compare(a.start, b.start));
  for (const measure of marked) {
    checkNumber(
      measure,
      measures[
        lowerBound(measures, (m) => compare(m.start, measure.start) <= 0)
      ],
      section,
      source,
    );
  }
  return measures;
}

// Compares a marked measure with its number, or says that it needs one.
// `next` is the measure after it.
function checkNumber(
  measure: Measure,
  next: Measure | undefined,
  section: Section,
  source: BeatSource,
) {
  const { start, beats, expectedBeats } = measure;
  if (expectedBeats === null) {
    measure.needsNumber =
      beats === null || (beats > 1 && !numberBeats.has(beats));
    if (measure.needsNumber) {
      measure.warnings = replaceNotWhole(measure.warnings, 'noNumber');
    }
    return;
  }
  const run = findBeatsEnd(source.counts, start, expectedBeats, section.end);
  if (
    run.kind === 'boundary' &&
    (next === undefined || compare(run.position, next.start) <= 0)
  ) {
    measure.fitPosition = run.position;
  }
  if (isLongMeasure(measure) || (beats !== null && beats !== expectedBeats)) {
    measure.warnings = replaceNotWhole(measure.warnings, 'beatsMismatch');
  }
}

// The measure of a number at `at` whose bars are not stored yet. `nextNumber`
// is where the next number is, if any.
function deriveOpen(
  items: Item[],
  section: Section,
  source: BeatSource,
  at: BeatBoundary,
  beats: number,
  nextNumber: BeatBoundary | null,
): Measure {
  const { counts } = source;
  // A bar with no beats between marks the start. Items with no beats between
  // them are merged, so only the last one can.
  const from = lowerBound(items, (item) => compare(item.position, at) <= 0);
  const last = items[from - 1] as Item | undefined;
  const startBar =
    last !== undefined &&
    isBarItem(last) &&
    isZeroBeatsBetween(counts, last.position, at);
  const start = startBar ? last.position : at;

  // The section end is always an edge.
  let to = from;
  while (
    to < items.length - 1 &&
    !(isEdge(items[to]) && source.between(start, items[to].position) !== 0)
  ) {
    to++;
  }
  const edge = items[to];
  const isCut = nextNumber !== null && compare(nextNumber, edge.position) < 0;
  const end = isCut ? nextNumber : edge.position;
  const endBar = !isCut && hasEndBar(edge);

  const measure = buildMeasure(
    section,
    {
      start,
      startBar,
      end,
      endBar,
      inner: () =>
        items
          .slice(from, to)
          .filter(({ position }) => compare(position, end) < 0),
    },
    source,
  );
  measure.expectedBeats = beats;

  const run = findBeatsEnd(counts, start, beats, section.end);
  if (run.kind === 'boundary') {
    const isBefore = compare(run.position, end) < 0;
    const atEnd = isBefore
      ? isZeroBeatsBetween(counts, run.position, end)
      : isZeroBeatsBetween(counts, end, run.position);
    if (atEnd) {
      measure.closesAt = !isCut && isBarItem(edge) ? end : run.position;
    } else if (isBefore) {
      measure.closesAt = run.position;
    }
  } else if (run.kind !== 'short' && run.index <= end.index) {
    measure.warnings.unshift(
      run.kind === 'unknown' ? 'beatsUnknown' : 'beatsEndInsideNeume',
    );
    return measure;
  }
  if (measure.closesAt === null) {
    if (endBar) {
      measure.closesAt = end;
    } else if (isCut || isBarItem(edge)) {
      measure.warnings.unshift('numberCutShort');
    }
  }
  return measure;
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
  range: RederivedRange;
}

/** The sections derived again after an edit, in positions after it. */
export interface RederivedRange {
  /** The bars of elements outside [first, end) are unchanged. */
  first: number;
  end: number;
  /** How far the elements after it moved. */
  shift: number;
  /** How many more sections there are, which numbers those after it. */
  renumber: number;
}

/**
 * Derives measures again after an edit, reusing `previous` (the derivation
 * before the edit) away from the sections around it. Gives the same result as
 * deriveMeasures. `breaks` are the measure breaks after the edit, and
 * `previousBreaks` those before it.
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

  const range = { first, end, shift, renumber };
  const spliceBoundaries = (
    list: readonly MeasureBoundary[],
    replacement: readonly MeasureBoundary[],
  ) =>
    spliceSections(
      list,
      replacement,
      range,
      (b) => b.position,
      (b) => shiftBoundary(b, shift),
    );
  return {
    derivation: {
      boundaries: spliceBoundaries(previous.boundaries, changed.boundaries),
      edges: spliceBoundaries(
        previous.edges,
        changed.boundaries.filter(isEdgeBoundary),
      ),
      measures: spliceMeasures(previous.measures, changed.measures, range),
      longMarks: spliceMeasures(previous.longMarks, changed.longMarks, range),
      numbered: previous.numbered,
    },
    changed,
    range,
  };
}

// `list` after an edit, with `replacement` for what was in the range.
function spliceSections<T>(
  list: readonly T[],
  replacement: readonly T[],
  { first, end, shift, renumber }: RederivedRange,
  positionOf: (entry: T) => BeatBoundary,
  moveEntry: (entry: T) => T,
) {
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
}

/**
 * The measures after an edit: those before it, with `replacement` for the
 * ones in the range derived again.
 */
export function spliceMeasures(
  measures: readonly Measure[],
  replacement: readonly Measure[],
  range: RederivedRange,
): Measure[] {
  return spliceSections(
    measures,
    replacement,
    range,
    (m) => m.start,
    (m) => moveMeasure(m, range),
  );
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
        startsSection: boundary.startsSection,
      };
}

function moveMeasure(
  measure: Measure,
  { shift, renumber }: RederivedRange,
): Measure {
  const { start, end, subdivisions, fitPosition, closesAt } = measure;
  return {
    ...measure,
    section: measure.section + renumber,
    start: shiftPosition(start, shift),
    end: shiftPosition(end, shift),
    subdivisions:
      subdivisions.length === 0
        ? subdivisions
        : subdivisions.map((position) => shiftPosition(position, shift)),
    fitPosition: fitPosition && shiftPosition(fitPosition, shift),
    closesAt: closesAt && shiftPosition(closesAt, shift),
  };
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
