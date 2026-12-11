import type { Bar } from '@/models/Bar';
import { BarRole, BarStylePreset, BarUnbarredStretch } from '@/models/Bar';
import type { NoteElement, ScoreElement } from '@/models/Element';
import { ElementType } from '@/models/Element';
import { MeasureNumber } from '@/models/Neumes';
import type { PageSetup } from '@/models/PageSetup';
import { isSectionMarker } from '@/utils/runningMarkers';

import type { BeatBoundary, Beats, ElementBeatCount } from './BeatCounting';
import {
  beatsBetween,
  countBeats,
  findBoundaryAfterBeats,
} from './BeatCounting';

/** Measures longer than this many beats get a warning. */
export const MAX_MEASURE_BEATS = 12;

export type MeasureWarning =
  /** More than MAX_MEASURE_BEATS beats. */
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

export interface Measure {
  /** 1-based section number, as running markers number sections. */
  section: number;
  /**
   * 1-based number within the section when every stretch is a measure
   * (Karas); null when only unusual measures are marked (Simonos Petras).
   */
  number: number | null;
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
  measures: Measure[];
  /** Numbered measures per section, indexed by section - 1. */
  sectionMeasureCounts: number[];
}

export type BarStyle = Pick<PageSetup, 'barStylePreset' | 'barUnbarredStretch'>;

const measureNumberBeats: Record<MeasureNumber, number> = {
  [MeasureNumber.Two]: 2,
  [MeasureNumber.Three]: 3,
  [MeasureNumber.Four]: 4,
  [MeasureNumber.Five]: 5,
  [MeasureNumber.Six]: 6,
  [MeasureNumber.Seven]: 7,
  [MeasureNumber.Eight]: 8,
};

const START: BeatBoundary = { index: -1, position: 'after' };

// A boundary while merging. Section edges have no role of their own.
interface Item {
  position: BeatBoundary;
  role: BarRole | 'sectionEdge';
  bars: { position: BeatBoundary; bar: Bar }[];
}

const roleRank = (role: Item['role']) =>
  role === 'sectionEdge' ? 2 : role === BarRole.MeasureEdge ? 1 : 0;

/**
 * Derives measures from the boundaries stored on `elements` and the score's
 * bar style. Pass the whole staff; `counts` defaults to countBeats(elements).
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
 */
export function deriveMeasures(
  elements: readonly ScoreElement[],
  style: BarStyle,
  counts: readonly ElementBeatCount[] = countBeats(elements),
): MeasureDerivation {
  const result: MeasureDerivation = {
    boundaries: [],
    measures: [],
    sectionMeasureCounts: [],
  };

  for (const section of getSections(elements)) {
    const items = mergeZeroBeatItems(
      getSectionItems(elements, section),
      counts,
    );

    result.boundaries.push(...items.filter(isBarItem).map(toBoundary));

    const measures =
      style.barStylePreset === BarStylePreset.None
        ? []
        : style.barUnbarredStretch === BarUnbarredStretch.Measure
          ? deriveEveryStretch(items, section.number, counts)
          : deriveUnusualOnly(elements, items, section, counts);

    result.measures.push(...measures);
    result.sectionMeasureCounts[section.number - 1] = measures.filter(
      (measure) => measure.number != null,
    ).length;
  }

  return result;
}

interface Section {
  number: number;
  /** First element position of the section (its marker, if any). */
  first: number;
  /** One past the last element position. */
  end: number;
  start: BeatBoundary;
}

function getSections(elements: readonly ScoreElement[]): Section[] {
  const markers: number[] = [];
  elements.forEach((element, position) => {
    if (isSectionMarker(element)) {
      markers.push(position);
    }
  });

  const starts =
    markers.length === 0 || markers[0] > 0 ? [-1, ...markers] : markers;

  return starts.map((marker, i) => ({
    number: i + 1,
    first: Math.max(marker, 0),
    end: starts[i + 1] ?? elements.length,
    // The marker takes no beats; measuring from after it or from before it is
    // the same.
    start: marker < 0 ? START : { index: marker, position: 'after' },
  }));
}

function getSectionItems(
  elements: readonly ScoreElement[],
  section: Section,
): Item[] {
  const items: Item[] = [
    { position: section.start, role: 'sectionEdge', bars: [] },
  ];

  for (let index = section.first; index < section.end; index++) {
    const element = elements[index];
    const inside =
      element.elementType === ElementType.Note
        ? (element as NoteElement).barInside
        : null;

    if (inside != null) {
      const position: BeatBoundary = { index, position: 'inside' };
      items.push({
        position,
        role: inside.role,
        bars: [{ position, bar: inside }],
      });
    }

    if (element.barAfter != null) {
      const position: BeatBoundary = { index, position: 'after' };
      items.push({
        position,
        role: element.barAfter.role,
        bars: [{ position, bar: element.barAfter }],
      });
    }
  }

  items.push({
    position: { index: section.end - 1, position: 'after' },
    role: 'sectionEdge',
    bars: [],
  });

  return items;
}

// Merges neighbors with exactly zero beats between them. The merged item
// keeps the stronger role and is drawn at the strongest bar.
function mergeZeroBeatItems(
  items: Item[],
  counts: readonly ElementBeatCount[],
) {
  const merged: Item[] = [];

  for (const item of items) {
    const previous = merged.at(-1);

    if (
      previous == null ||
      beatsBetween(counts, previous.position, item.position) !== 0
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

function buildMeasure(
  section: number,
  start: Item | { position: BeatBoundary; bars: [] },
  end: Item,
  inner: Item[],
  counts: readonly ElementBeatCount[],
  expectedBeats: number | null,
): Measure {
  const subdivisions = inner
    .filter((item) => item.role === BarRole.Subdivision)
    .map((item) => item.position);
  const points = [start.position, ...subdivisions, end.position];
  const parts = points
    .slice(1)
    .map((point, i) => beatsBetween(counts, points[i], point));
  const beats = beatsBetween(counts, start.position, end.position);
  const endBar = end.bars.length > 0;

  const warnings: MeasureWarning[] = [];
  if (beats != null && beats > MAX_MEASURE_BEATS) {
    warnings.push('tooLong');
  }
  if (expectedBeats != null) {
    if (!endBar) {
      warnings.push('unconfirmedNumber');
    } else if (beats != null && beats !== expectedBeats) {
      warnings.push('beatsMismatch');
    }
  }

  return {
    section,
    number: null,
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
        : findBoundaryAfterBeats(counts, start.position, expectedBeats),
    warnings,
  };
}

function deriveEveryStretch(
  items: Item[],
  section: number,
  counts: readonly ElementBeatCount[],
) {
  const measures: Measure[] = [];
  let startIndex = 0;

  for (let i = 1; i < items.length; i++) {
    if (!isEdge(items[i])) {
      continue;
    }

    const start = items[startIndex];
    const end = items[i];
    const beats = beatsBetween(counts, start.position, end.position);

    if (beats !== 0 && (hasEdgeBar(start) || hasEdgeBar(end))) {
      const measure = buildMeasure(
        section,
        start,
        end,
        items.slice(startIndex + 1, i),
        counts,
        null,
      );
      measure.startBar = hasEdgeBar(start);
      measure.endBar = hasEdgeBar(end);
      measure.number = measures.length + 1;
      measures.push(measure);
    }

    startIndex = i;
  }

  return measures;
}

function deriveUnusualOnly(
  elements: readonly ScoreElement[],
  items: Item[],
  section: Section,
  counts: readonly ElementBeatCount[],
) {
  const measures: Measure[] = [];

  // Typed numbers start measures at their neume.
  const numbered: { start: BeatBoundary; expected: number }[] = [];
  for (let index = section.first; index < section.end; index++) {
    const element = elements[index];
    const measureNumber =
      element.elementType === ElementType.Note
        ? (element as NoteElement).measureNumber
        : null;
    if (measureNumber != null) {
      numbered.push({
        start: { index: index - 1, position: 'after' },
        expected: measureNumberBeats[measureNumber],
      });
    }
  }

  // A pick-up: the first edge bar comes after a single neume.
  const firstEdge = items.findIndex(
    (item, i) => i > 0 && isEdge(item) && hasEdgeBar(item),
  );
  if (firstEdge > 0) {
    const end = items[firstEdge];
    const neumes = countNotes(elements, items[0].position, end.position);
    const startsNumbered = numbered.some(
      (n) => beatsBetween(counts, items[0].position, n.start) === 0,
    );
    if (neumes === 1 && !startsNumbered) {
      measures.push(
        buildMeasure(
          section.number,
          items[0],
          end,
          items.slice(1, firstEdge),
          counts,
          null,
        ),
      );
    }
  }

  numbered.forEach(({ start, expected }, n) => {
    // A bar at the start (with zero beats between) marks it.
    const startItem = items.find(
      (item) =>
        isBarItem(item) &&
        compare(item.position, start) <= 0 &&
        beatsBetween(counts, item.position, start) === 0,
    );

    const nextNumbered = numbered[n + 1]?.start;
    const endIndex = items.findIndex(
      (item) =>
        compare(item.position, start) > 0 &&
        isEdge(item) &&
        beatsBetween(counts, start, item.position) !== 0,
    );
    // The section end item always qualifies unless the measure is empty.
    let end = items[endIndex] ?? items[items.length - 1];
    let inner = items
      .slice(0, endIndex < 0 ? items.length : endIndex)
      .filter((item) => compare(item.position, start) > 0);

    if (nextNumbered != null && compare(nextNumbered, end.position) < 0) {
      // The next typed number ends this measure without a bar.
      end = { position: nextNumbered, role: 'sectionEdge', bars: [] };
      inner = inner.filter((item) => compare(item.position, nextNumbered) < 0);
    }

    const measure = buildMeasure(
      section.number,
      startItem ?? { position: start, bars: [] },
      end,
      inner,
      counts,
      expected,
    );
    measures.push(measure);
  });

  return measures.sort((a, b) => compare(a.start, b.start));
}

function countNotes(
  elements: readonly ScoreElement[],
  from: BeatBoundary,
  to: BeatBoundary,
) {
  let count = 0;
  for (let index = from.index + 1; index <= to.index; index++) {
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
