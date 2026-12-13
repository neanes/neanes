import { toRaw } from 'vue';

import type { Bar } from '@/models/Bar';
import {
  BarHeight,
  BarLineBreak,
  BarMartyriaPlacement,
  BarMeasureSides,
  BarRole,
  barsArePrinted,
  BarStylePreset,
  createBar,
  getBarRoleForGlyph,
} from '@/models/Bar';
import type {
  AlternateLineElement,
  MartyriaElement,
  NoteElement,
} from '@/models/Element';
import {
  ElementType,
  isInlineMartyria,
  isRightAlignedMartyria,
  ScoreElement,
} from '@/models/Element';
import {
  isMeasureBarAbove,
  isMeasureBarAboveVariant,
  toAboveMeasureBar,
  toInlineMeasureBar,
} from '@/models/NeumeReplacements';
import { MeasureBar } from '@/models/Neumes';
import type { PageSetup } from '@/models/PageSetup';
import type { Score } from '@/models/Score';
import { isSectionMarker } from '@/utils/runningMarkers';

import type { BarChange, BarHolder, BarList, PlacedBar } from './BarEditing';
import {
  applyBarChanges,
  getBarAt,
  getDrawnPosition,
  getSettledPosition,
  holdsBars,
  isHalfHeight,
  mergeBars,
  toBarChange,
  withGlyph,
  withRole,
} from './BarEditing';
import type { BarGlyphStyle, BoundaryGlyphs } from './BarGlyphs';
import {
  findMatchingOverrides,
  findStyleDoubles,
  getGlyphAtBar,
  getGlyphHeight,
  getMeasureEdgeGlyph,
  isDoubleGlyph,
  resolveBarGlyphs,
  strongerGlyph,
  withGlyphHeight,
} from './BarGlyphs';
import type { BeatBoundary, ElementBeatCount } from './BeatCounting';
import { countBeats, recountBeats, sameBeatCount } from './BeatCounting';
import type { ImplicitMeasures } from './ImplicitMeasures';
import {
  deriveImplicitMeasures,
  rederiveImplicitMeasures,
} from './ImplicitMeasures';
import type {
  BarStyle,
  Measure,
  MeasureDerivation,
  Rederivation,
} from './MeasureDerivation';
import {
  deriveMeasures,
  findMeasureBreaks,
  getMeasureSource,
  isAtSectionStart,
  lowerBound,
  rederiveMeasures,
  rederiveSections,
} from './MeasureDerivation';
import type { MeasureNumberStyle } from './MeasureNumbers';
import {
  getDrawnMeasureNumbers,
  getNumberForBeats,
  getTypedMeasureStarts,
  numbersStartMeasures,
} from './MeasureNumbers';
import type { NumberedMeasureEdit } from './NumberedMeasures';
import { getEndBarRemovals } from './NumberedMeasures';

// Barlines v2 keeps bars as boundaries (Bar) on the element they follow
// (barAfter) or at a neume's split point (barInside). Older files and the
// layout, rendering and export code still use per-element glyph slots
// (measureBarLeft / measureBarRight). This module converts between the two:
//
// - migrateLegacyBars runs on load and turns legacy slots into boundaries.
// - applyLegacyBarFields runs before every layout and derives the legacy slots
//   from the boundaries, so that layout keeps working until it reads
//   boundaries directly. It is temporary and goes away with that change.
//
// It also keeps saved glyph overrides in line with the bar style
// (getOverrideClears, getBarHeightChanges, getDoubleBarChanges). Those rules
// are permanent; they are here because getOverrideClears reuses the last pass's
// measures and the others share its helpers.

function barFromLegacyGlyph(
  glyph: MeasureBar,
  offsetX: number | null = null,
  offsetY: number | null = null,
) {
  return createBar(getBarRoleForGlyph(glyph), {
    glyph: toInlineMeasureBar(glyph),
    offsetX,
    offsetY,
  });
}

/**
 * Converts legacy per-element bar slots into boundaries and clears the slots.
 *
 * - A left bar on X becomes a boundary after X - 1, whatever X - 1 is.
 * - A right bar on X becomes a boundary after X.
 * - An "Above" left bar on a neume with a split point becomes the boundary
 *   inside that neume. On a martyria, "Above" only means the bar is drawn
 *   above the martyria, so it is a boundary before the martyria.
 * - A theseos becomes a subdivision; every other glyph is a measure edge.
 *   The legacy glyph is kept as the boundary's glyph override, and legacy
 *   offsets move to the boundary.
 * - Two bars on one boundary keep the stronger (see getBarStrength).
 * - A left bar on the first element becomes the list's start bar.
 *
 * Returns whether there were any legacy bars.
 *
 * Bars separated only by elements that take no time (a right bar before a
 * martyria and a left bar after it, say) stay separate boundaries.
 */
export function migrateLegacyBars(list: BarList) {
  const { elements } = list;
  let migrated = false;
  const addAfter = (index: number, bar: Bar) => {
    migrated = true;
    if (index < 0) {
      list.startBar = mergeBars(list.startBar, bar);
    } else {
      elements[index].barAfter = mergeBars(elements[index].barAfter, bar);
    }
  };

  elements.forEach((element, index) => {
    if (element.elementType === ElementType.Note) {
      const note = element as NoteElement;
      const left = note.measureBarLeft;
      const right = note.measureBarRight;

      if (left != null) {
        const bar = barFromLegacyGlyph(
          left,
          note.measureBarLeftOffsetX,
          note.measureBarLeftOffsetY,
        );

        if (
          isMeasureBarAboveVariant(left) &&
          isMeasureBarAbove(note.quantitativeNeume)
        ) {
          note.barInside = mergeBars(note.barInside, bar);
          migrated = true;
        } else {
          addAfter(index - 1, bar);
        }
      }

      if (right != null) {
        addAfter(
          index,
          barFromLegacyGlyph(
            right,
            note.measureBarRightOffsetX,
            note.measureBarRightOffsetY,
          ),
        );
      }

      setLegacySlots(note, null, null);
      note.measureBarLeftOffsetX = null;
      note.measureBarLeftOffsetY = null;
      note.measureBarRightOffsetX = null;
      note.measureBarRightOffsetY = null;
    } else if (element.elementType === ElementType.Martyria) {
      const martyria = element as MartyriaElement;

      if (martyria.measureBarLeft != null) {
        addAfter(index - 1, barFromLegacyGlyph(martyria.measureBarLeft));
      }

      if (martyria.measureBarRight != null) {
        addAfter(index, barFromLegacyGlyph(martyria.measureBarRight));
      }

      setLegacySlots(martyria, null, null);
    }
  });

  return migrated;
}

/**
 * Finishes loading a score whose bars all came from migrateLegacyBars: each
 * has its old glyph as an override. Sets the score's bar height to that of
 * most of its bars (half on a tie or without bars), then drops the overrides
 * the score's style (Bars Only, the default) draws anyway at that height. No
 * drawn glyph changes.
 *
 * Runs once per score, after loading: the height covers the main staff,
 * footnotes and alternate lines together.
 */
export function settleMigratedBars(score: Score) {
  const overrides = getBarLists(score).flatMap(getOverrides);
  if (overrides.length === 0) {
    return;
  }
  const full = overrides.filter(
    ({ bar }) => getGlyphHeight(bar.glyph) === BarHeight.Full,
  ).length;
  score.pageSetup.barHeight =
    full > overrides.length / 2 ? BarHeight.Full : BarHeight.Half;
  applyBarChanges(getOverrideClears(score));
}

/**
 * The changes that keep saved glyphs at the score's bar height when it
 * changes to `height`: each glyph override at the current height switches to
 * the same shape at the new one. Overrides already at the other height stay.
 */
export function getBarHeightChanges(
  score: Score,
  height: BarHeight,
): BarChange[] {
  const current = score.pageSetup.barHeight;
  if (height === current) {
    return [];
  }
  return getBarLists(score).flatMap((list) =>
    getOverrides(list)
      .filter(({ bar }) => getGlyphHeight(bar.glyph) === current)
      .map(({ position, bar }) =>
        toBarChange(list, position, {
          ...bar,
          glyph: withGlyphHeight(bar.glyph, height),
        }),
      ),
  );
}

/**
 * The changes that keep double bars double when the score's style changes to
 * Bars Only, which has no measures and so draws none itself: each bar the
 * current style draws as a double on one line gets a double override at the
 * new bar height. Bars with an override keep it (see getBarHeightChanges).
 * Bars that were not printed have no glyph to keep. A subdivision drawn as a
 * double, because it shares a boundary with a measure
 * edge (across a martyria, say), becomes a measure edge too.
 */
export function getDoubleBarChanges(
  score: Score,
  next: BarStyle & BarGlyphStyle,
): BarChange[] {
  const { pageSetup } = toRaw(score);
  if (
    next.barStylePreset !== BarStylePreset.None ||
    pageSetup.barStylePreset === BarStylePreset.None ||
    !barsArePrinted(pageSetup.barStylePreset)
  ) {
    return [];
  }
  const glyph = withGlyphHeight(MeasureBar.MeasureBarDouble, next.barHeight);
  return getBarLists(score).flatMap((list) =>
    findStyleDoubles(deriveList(list, pageSetup), pageSetup).map(
      ({ position, bar }) => toBarChange(list, position, withGlyph(bar, glyph)),
    ),
  );
}

/**
 * The changes that keep the bars of numbered measures when the score's style
 * changes to one where numbers do not start measures (see
 * getNumberedMeasureBars).
 */
export function getNumberedMeasureBarChanges(
  score: Score,
  next: BarStyle & BarGlyphStyle,
): BarChange[] {
  const { pageSetup } = toRaw(score);
  return getBarLists(score).flatMap((list) =>
    getNumberedMeasureBars(list, pageSetup, next).map(({ position, bar }) =>
      toBarChange(list, position, bar),
    ),
  );
}

/**
 * The bars to store in a list that goes from a style where numbers start
 * measures to one where they do not: those that close numbered measures, and
 * those that start them (see getStartBars).
 */
export function getNumberedMeasureBars(
  list: BarList,
  previous: BarStyle & BarGlyphStyle,
  next: BarStyle & BarGlyphStyle,
): PlacedBar[] {
  return !numbersStartMeasures(previous) || numbersStartMeasures(next)
    ? []
    : [
        ...getClosingBars(list, previous).map((bar) =>
          storeClosingBar(bar, next),
        ),
        ...getStartBars(list, previous, next),
      ];
}

/**
 * The bars that close numbered measures in a list (see
 * Measure.closedByNumber), with the glyph of those drawn as doubles.
 */
export function getClosingBars(
  list: BarList,
  style: BarStyle & BarGlyphStyle,
): PlacedBar[] {
  const { measures } = deriveList(list, style);
  return measures
    .filter((measure) => measure.closedByNumber)
    .map(({ end }) => {
      const { inline } = getClosingBarGlyphs(end, measures, style);
      const glyph = isDoubleGlyph(inline) ? inline : null;
      return { position: end, bar: createBar(BarRole.MeasureEdge, { glyph }) };
    });
}

/**
 * A bar of getClosingBars as stored in `style`. In Bars Only, which draws no
 * doubles itself, a double stays one.
 */
export function storeClosingBar(
  { position, bar }: PlacedBar,
  { barStylePreset, barHeight }: BarStyle & BarGlyphStyle,
): PlacedBar {
  const glyph =
    barStylePreset === BarStylePreset.None && bar.glyph != null
      ? withGlyphHeight(bar.glyph, barHeight)
      : null;
  return { position, bar: { ...bar, glyph } };
}

/**
 * The bars to store at the start of numbered measures where `next` makes every
 * stretch a measure, which else would run on from the music before. None goes
 * at the start of a section or where a measure edge already is.
 */
export function getStartBars(
  list: BarList,
  previous: BarStyle,
  next: BarStyle,
): PlacedBar[] {
  if (getMeasureSource(next) !== 'everyStretch') {
    return [];
  }
  const elements = toRaw(list.elements);
  const { measures } = deriveList(list, previous);
  const counts = countBeats(elements);
  return getTypedMeasureStarts(elements, { measures })
    .filter(({ start }) => !isAtSectionStart(elements, counts, start.index + 1))
    .map(({ start }) => {
      const bar = getBarAt(list, start);
      return {
        position: start,
        bar:
          bar == null
            ? createBar(BarRole.MeasureEdge)
            : withRole(bar, BarRole.MeasureEdge),
      };
    });
}

// The glyphs of the bar that closes a numbered measure, as a stored bar there
// would draw.
function getClosingBarGlyphs(
  end: BeatBoundary,
  measures: readonly Measure[],
  style: BarGlyphStyle,
): BoundaryGlyphs {
  const boundary = {
    position: end,
    role: BarRole.MeasureEdge,
    bars: [{ position: end, bar: createBar(BarRole.MeasureEdge) }],
  };
  return resolveBarGlyphs(
    {
      boundaries: [boundary],
      measures: measuresOverlapping(measures, end.index, end.index + 2),
    },
    style,
  ).get(boundary)!;
}

// Every list that holds bars in the score, as raw objects.
function getBarLists(score: Score) {
  return toRaw(score).staves.flatMap((staff) =>
    withAlternateLines(toRaw(staff)),
  );
}

// The lists that hold a staff's bars: the staff itself and the alternate
// lines of its notes.
export function withAlternateLines(staff: BarList): BarList[] {
  return [
    staff,
    ...toRaw(staff.elements)
      .filter(hasAlternateLines)
      .flatMap((note) => note.alternateLines),
  ];
}

interface BarOverride {
  position: BeatBoundary;
  bar: Bar & { glyph: MeasureBar };
}

// A list's bars that have a glyph override.
function getOverrides({ elements, startBar }: BarList) {
  const overrides: BarOverride[] = [];
  const add = (
    index: number,
    position: BeatBoundary['position'],
    bar: Bar | null,
  ) => {
    if (bar?.glyph != null) {
      overrides.push({
        position: { index, position },
        bar: { ...bar, glyph: bar.glyph },
      });
    }
  };
  add(-1, 'after', startBar);
  toRaw(elements).forEach((element, index) => {
    add(index, 'after', element.barAfter);
    if (element.elementType === ElementType.Note) {
      add(index, 'inside', (element as NoteElement).barInside);
    }
  });
  return overrides;
}

interface LegacySlots {
  left: MeasureBar | null;
  right: MeasureBar | null;
  leftBar: Bar | null;
  rightBar: Bar | null;
}

/**
 * Derives the legacy left and right bar slots of every note and martyria from
 * the boundaries, with glyphs resolved from the measures and the score's bar
 * style (see resolveBarGlyphs). Layout, rendering and export draw these slots.
 *
 * A boundary after element K goes to
 * 1. the "Above" slot of K if K is a martyria and the glyph is short: a bar
 *    next to a martyria, on either side, is drawn above it, and two such bars
 *    merge into the stronger;
 * 2. the left slot of K + 1 if K + 1 is a note, or a martyria (where a short
 *    glyph is drawn above it);
 * A right-aligned martyria takes neither: a bar before it is drawn after the
 * last neume (rule 3), and a bar after it on the next element (rule 2).
 * 3. otherwise the right slot of K, if K is a note or martyria;
 * 4. otherwise nowhere: there is no slot to draw it in (for example a bar
 *    after a drop cap followed by a text box).
 * The start bar of the list is a boundary before its first element.
 * A boundary inside a neume goes to its left slot as the "Above" glyph and
 * takes precedence over a boundary before the neume, which then falls back to
 * the right slot of the element before it.
 *
 * A numbered measure (Simonos Petras) also draws the bar that closes it where
 * its beats run out, placed like a stored bar there. It is not stored; the
 * element or neume it is on has it as closingBarAfter or closingBarInside.
 * With bars on both sides of a measure, one starting at a number draws a bar
 * at its start too, which is not selectable.
 *
 * Also sets each element's line-break glyphs and drawn measure number (see
 * getDrawnMeasureNumbers) and returns the elements whose drawn bars or
 * numbers changed, so incremental layout can re-lay them out.
 *
 * Pass `changes` (see BarChanges) to redo only what an edit affects; a pass
 * without them redoes everything.
 */
export function applyLegacyBarFields(
  elements: readonly ScoreElement[],
  style: LegacyBarStyle,
  changes?: BarChanges,
  startBar: Bar | null = null,
): Set<ScoreElement> {
  const cache = caches.get(elements);
  const reusable =
    changes !== undefined &&
    cache !== undefined &&
    cache.generation === changes.generation &&
    hasStyle(cache, style);
  const result =
    (reusable &&
      applyEdit(elements, startBar, style, cache, changes.objects)) ||
    applyAll(elements, startBar, style);
  const { analysis, implicit, breaks, alternateNotes, pendingNotes } =
    result.state;
  caches.set(elements, {
    generation: nextGeneration++,
    style: pickBarStyle(style),
    elements: elements.slice(),
    startBar,
    analysis,
    implicit,
    breaks,
    alternateNotes,
    pendingNotes,
    pending: new Set(),
  });
  return result.changed;
}

/**
 * The changes that settle bars where an edit left one that could not stay
 * there. They complete the edit, in its undo step (see Workspace):
 *
 * - A bar among elements that cannot hold bars (after a text box before a mode
 *   key, say) goes just before the next neume or martyria, where it is drawn.
 * - A half-height bar directly before a neume with a split point goes above
 *   it (see goesAboveNext), unless bars are not printed.
 *
 * Where bars meet, the stronger one stays (see mergeBars).
 *
 * Only bars that were not there, between the same two elements, in the last
 * pass are moved, so a score keeps the bars it was saved with. Changing the
 * bar height settles every half-height bar.
 *
 * Runs after every edit, so it looks only near the edits since the last pass
 * (see recordBarEdits), or at every bar when they are unknown or the bar
 * height changed.
 */
export function getBarSettlements(score: Score): BarChange[] {
  const { staves, pageSetup } = toRaw(score);
  const { barHeight } = toRaw(pageSetup);
  return staves.map(toRaw).flatMap((staff) => {
    const elements = toRaw(staff.elements);
    const cache = caches.get(elements);
    if (!cache?.pending || cache.style.barHeight !== barHeight) {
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
  {
    barStylePreset,
    barHeight,
  }: Pick<LegacyBarStyle, 'barStylePreset' | 'barHeight'>,
  from = -1,
  to = Infinity,
): BarChange[] {
  const elements = toRaw(list.elements);
  const raw: BarList = { elements, startBar: list.startBar };
  const cache = caches.get(elements);
  const heightChanged =
    cache !== undefined && cache.style.barHeight !== barHeight;
  const printed = barsArePrinted(barStylePreset);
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
    const target = getSettledPosition(
      elements,
      drawn,
      printed && isHalfHeight(bar, barHeight),
    );
    if (target.index === index) {
      continue;
    }
    const kept =
      cache !== undefined && isBoundaryUnchanged(elements, index, bar, cache);
    if (kept && !(heightChanged && drawn === index)) {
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

// Whether the last pass saw the same bar between the same two elements, and
// the same neume after it.
function isBoundaryUnchanged(
  elements: readonly ScoreElement[],
  index: number,
  bar: Bar,
  cache: BarCache,
) {
  const next = elements[index + 1];
  // An element's index is its position in the last pass, unless it moved.
  const previousIndex =
    cache.elements[next.index] === next
      ? next.index
      : cache.elements.indexOf(next);
  const neume =
    next.elementType === ElementType.Note
      ? (next as NoteElement).quantitativeNeume
      : undefined;
  if (
    previousIndex < 0 ||
    barInputs.get(next)?.quantitativeNeume !== neume ||
    cache.elements[previousIndex - 1] !== elements[index]
  ) {
    return false;
  }
  return index < 0
    ? cache.startBar === bar
    : barInputs.get(elements[index])?.barAfter === bar;
}

export interface BarAnalysis {
  counts: readonly ElementBeatCount[];
  derivation: MeasureDerivation;
}

export type LegacyBarStyle = BarStyle &
  BarGlyphStyle &
  MeasureNumberStyle &
  Pick<PageSetup, 'barLineBreak' | 'barMartyriaPlacement' | 'barMeasureSides'>;

// Every style field the pass reads.
export const barStyleKeys = [
  'barStylePreset',
  'barUnbarredStretch',
  'barNumberEveryMeasure',
  'barPrintBeatNumbers',
  'barHeight',
  'barLineBreak',
  'barMartyriaPlacement',
  'barMeasureSides',
] as const satisfies readonly (keyof LegacyBarStyle)[];

type BarStyleValues = Pick<LegacyBarStyle, (typeof barStyleKeys)[number]>;

/**
 * What changed since the pass that `generation` names (see
 * getBarGeneration): the objects edited since, as incremental layout collects
 * them. Any other pass in between makes the pass redo everything.
 */
export interface BarChanges {
  generation: number;
  objects: Iterable<object>;
}

interface BarState {
  analysis: BarAnalysis;
  /** Null until asked for (see getLastImplicitMeasures). */
  implicit: ImplicitMeasures | null;
  /** The positions of the measure breaks. */
  breaks: number[];
  /** The notes with alternate lines. */
  alternateNotes: Set<NoteElement>;
  /** The notes that wait for a number (see measureNumberPending). */
  pendingNotes: Set<NoteElement>;
}

/**
 * applyLegacyBarFields for a staff and the alternate lines of its notes.
 * Returns the staff's elements whose drawn bars changed, counting a note
 * whose alternate line changed.
 */
export function applyStaffBarFields(
  { elements, startBar }: BarList,
  style: LegacyBarStyle,
  changes?: BarChanges,
): Set<ScoreElement> {
  const changed = applyLegacyBarFields(elements, style, changes, startBar);
  for (const note of caches.get(elements)!.alternateNotes) {
    for (const alternateLine of note.alternateLines) {
      const lineChanged = applyLegacyBarFields(
        alternateLine.elements,
        style,
        undefined,
        alternateLine.startBar,
      );
      if (lineChanged.size > 0) {
        changed.add(note);
      }
    }
  }
  return changed;
}

function hasAlternateLines(element: ScoreElement): element is NoteElement {
  return (
    element.elementType === ElementType.Note &&
    (element as NoteElement).alternateLines.length > 0
  );
}

function isPendingNote(element: ScoreElement): element is NoteElement {
  return (
    element.elementType === ElementType.Note &&
    (element as NoteElement).measureNumberPending &&
    (element as NoteElement).measureNumber == null
  );
}

// The last pass over each element list, so that the next pass can redo only
// what an edit affects.
interface BarCache extends BarState {
  generation: number;
  style: BarStyleValues;
  elements: ScoreElement[];
  startBar: Bar | null;
  /**
   * Edited objects that may change bars, since the pass (see
   * recordBarEdits); null if unknown.
   */
  pending: Set<object> | null;
}
const caches = new WeakMap<readonly ScoreElement[], BarCache>();
let nextGeneration = 1;

/** Only the style fields that the pass reads. */
export function pickBarStyle(style: LegacyBarStyle) {
  return Object.fromEntries(
    barStyleKeys.map((key) => [key, style[key]]),
  ) as BarStyleValues;
}

function hasStyle(cache: BarCache, style: LegacyBarStyle) {
  return barStyleKeys.every((key) => cache.style[key] === style[key]);
}

/** The generation of the last pass over `elements`, or null if none ran. */
export function getBarGeneration(elements: readonly ScoreElement[]) {
  return caches.get(elements)?.generation ?? null;
}

/**
 * The beat counts and measures from the last applyLegacyBarFields pass over
 * `elements` (null if none ran). Valid while the elements are unchanged since
 * that pass, as they are right after a layout.
 */
export function getLastBarAnalysis(
  elements: readonly ScoreElement[],
): BarAnalysis | null {
  return caches.get(elements)?.analysis ?? null;
}

/**
 * The implicit measures of the last applyLegacyBarFields pass over `elements`,
 * or null if none ran or numbers do not start measures. Valid as long as
 * getLastBarAnalysis. Once asked for, later passes keep them up to date near
 * each edit.
 */
export function getLastImplicitMeasures(
  elements: readonly ScoreElement[],
): ImplicitMeasures | null {
  const cache = caches.get(elements);
  if (cache === undefined || !numbersStartMeasures(cache.style)) {
    return null;
  }
  const { counts, derivation } = cache.analysis;
  cache.implicit ??= deriveImplicitMeasures(elements, counts, derivation);
  return cache.implicit;
}

// The glyphs each stored bar draws, from the pass that last resolved it.
interface BarGlyphs extends BoundaryGlyphs {
  /** The glyph drawn at this bar. */
  glyph: MeasureBar | null;
  /** How many bars the boundary was written as. */
  bars: number;
}
const barGlyphs = new WeakMap<Bar, BarGlyphs>();

interface PassResult {
  changed: Set<ScoreElement>;
  state: BarState;
}

function applyAll(
  elements: readonly ScoreElement[],
  startBar: Bar | null,
  style: LegacyBarStyle,
): PassResult {
  // Beat counting identifies elements by index.
  elements.forEach((element, index) => (element.index = index));

  const counts = countBeats(elements);
  const breaks = findMeasureBreaks(elements);
  const derivation = deriveMeasures(
    { elements, startBar },
    style,
    counts,
    breaks,
  );
  resolveGlyphs(derivation, style);
  const changed = new Set<ScoreElement>();
  placeSlots(
    elements,
    0,
    elements.length,
    derivation,
    style,
    startBar,
    changed,
  );
  return {
    changed,
    state: {
      analysis: { counts, derivation },
      implicit: null,
      breaks,
      alternateNotes: new Set(elements.filter(hasAlternateLines)),
      pendingNotes: new Set(elements.filter(isPendingNote)),
    },
  };
}

interface EditedRange {
  // The elements [first, end) differ from [first, end - shift) of the last
  // pass. Nothing changed if first >= end and shift is 0.
  first: number;
  end: number;
  shift: number;
}

interface DerivedEdit extends EditedRange {
  counts: ElementBeatCount[];
  rederivation: Rederivation;
  breaks: number[];
}

// Finds the elements that moved or whose bar inputs changed since the pass
// that `cache` records. Writes only the index of those that moved.
function findEditedRange(
  elements: readonly ScoreElement[],
  startBar: Bar | null,
  cache: BarCache,
  objects: Iterable<object>,
): EditedRange {
  // Elements before `first` and from `end` on are those of the last pass.
  const previous = cache.elements;
  const shorter = Math.min(previous.length, elements.length);
  let first = 0;
  while (first < shorter && previous[first] === elements[first]) {
    first++;
  }
  let same = 0;
  while (
    same < shorter - first &&
    previous[previous.length - 1 - same] ===
      elements[elements.length - 1 - same]
  ) {
    same++;
  }
  const shift = elements.length - previous.length;
  let end = elements.length - same;
  if (first === end && shift === 0) {
    // Nothing moved: only the edited elements below can widen the range.
    first = elements.length;
    end = 0;
  }

  // Lets the moved or added elements be found by index below.
  for (let index = first; index < end; index++) {
    elements[index].index = index;
  }

  // Edited elements still in the list whose bar inputs changed. Layout keeps
  // indices current, so an element's index is its previous position. Adding
  // or removing an alternate line reports the note's list of them, not the
  // note.
  for (const object of objects) {
    const element =
      object instanceof ScoreElement ? object : alternateLineOwners.get(object);
    if (element === undefined || !barInputsChanged(element)) {
      continue;
    }
    const index = element.index;
    const position =
      elements[index] === element
        ? index
        : elements[index + shift] === element
          ? index + shift
          : elements.indexOf(element);
    if (position >= 0) {
      first = Math.min(first, position);
      end = Math.max(end, position + 1);
    }
  }

  // The start bar counts as an input of the first element.
  if (startBar !== cache.startBar && elements.length > 0) {
    first = 0;
    end = Math.max(end, 1);
  }
  return { first, end, shift };
}

// Derives the measures around what changed since the pass that `cache`
// records, without writing to the elements other than their index. Returns
// 'unchanged' if no bar input changed.
function deriveEdit(
  elements: readonly ScoreElement[],
  startBar: Bar | null,
  style: BarStyle,
  cache: BarCache,
  objects: Iterable<object>,
): DerivedEdit | 'unchanged' {
  const { first, end, shift } = findEditedRange(
    elements,
    startBar,
    cache,
    objects,
  );
  const { analysis } = cache;
  if (first >= end && shift === 0) {
    return 'unchanged';
  }

  const previousEnd = end - shift;
  const added = findMeasureBreaks(elements, first, end);
  const before = lowerBound(cache.breaks, (index) => index < first);
  const beyond = lowerBound(cache.breaks, (index) => index < previousEnd);
  const breaks = [
    ...cache.breaks.slice(0, before),
    ...added,
    ...cache.breaks.slice(beyond).map((index) => index + shift),
  ];
  const breaksChanged =
    beyond - before !== added.length ||
    added.some((index, i) => index !== cache.breaks[before + i]);

  const recount = recountBeats(
    elements,
    analysis.counts,
    first,
    end,
    previousEnd,
  );
  // Only elements whose counts differ widen the edit.
  const recounted = (position: number) =>
    !sameBeatCount(
      recount.counts[position],
      analysis.counts[position < first ? position : position - shift],
    );
  let from = first;
  for (let position = recount.from; position < first; position++) {
    if (recounted(position)) {
      from = position;
      break;
    }
  }
  let to = end;
  for (let position = recount.to - 1; position >= end; position--) {
    if (recounted(position)) {
      to = position + 1;
      break;
    }
  }
  const staffEdit = { from, to, shift };
  const rederivation =
    (breaksChanged
      ? null
      : rederiveMeasures(
          elements,
          style,
          recount.counts,
          analysis.derivation,
          staffEdit,
          breaks,
          startBar,
        )) ??
    rederiveSections(
      { elements, startBar },
      style,
      recount.counts,
      analysis.derivation,
      staffEdit,
      breaks,
      cache.breaks,
    );
  return {
    first,
    end,
    shift,
    counts: recount.counts,
    rederivation,
    breaks,
  };
}

// Redoes only what the edit affects, or returns null when it cannot.
function applyEdit(
  elements: readonly ScoreElement[],
  startBar: Bar | null,
  style: LegacyBarStyle,
  cache: BarCache,
  objects: Iterable<object>,
): PassResult | null {
  const edit = deriveEdit(elements, startBar, style, cache, objects);
  if (edit === 'unchanged') {
    return { changed: new Set(), state: cache };
  }
  const { first, end, shift, counts, rederivation, breaks } = edit;

  const updateNotes = (
    previous: ReadonlySet<NoteElement>,
    belongs: (element: ScoreElement) => element is NoteElement,
  ) => {
    const notes = new Set(previous);
    for (let index = first; index < end - shift; index++) {
      notes.delete(cache.elements[index] as NoteElement);
    }
    for (let index = first; index < end; index++) {
      const element = elements[index];
      if (belongs(element)) {
        notes.add(element);
      }
    }
    return notes;
  };
  const alternateNotes = updateNotes(cache.alternateNotes, hasAlternateLines);
  const pendingNotes = updateNotes(cache.pendingNotes, isPendingNote);

  const { derivation } = rederivation;
  resolveGlyphs(rederivation.changed, style);
  const changed = new Set<ScoreElement>();
  // A bar after element K draws on K, K + 1 or K + 2 (see above).
  placeSlots(
    elements,
    rederivation.first,
    Math.min(elements.length, rederivation.end + 2),
    derivation,
    style,
    startBar,
    changed,
  );
  return {
    changed,
    state: {
      analysis: { counts, derivation },
      implicit:
        cache.implicit &&
        rederiveImplicitMeasures(cache.implicit, elements, counts, derivation, {
          first,
          end,
          shift,
          from: rederivation.first,
          to: rederivation.end,
        }),
      breaks,
      alternateNotes,
      pendingNotes,
    },
  };
}

/**
 * Notes the objects an edit changed (null when unknown), so that
 * getBarSettlements and getOverrideClears look only near the edits since the
 * last pass.
 */
export function recordBarEdits(
  score: Score,
  objects: readonly object[] | null,
) {
  // Checked once here rather than for every staff: a score can have many
  // footnotes, and most edits change no bar input.
  const edited =
    objects
      ?.map((object) => toRaw(object))
      .filter(
        (object) =>
          !(object instanceof ScoreElement) || barInputsChanged(object),
      ) ?? null;
  if (edited?.length === 0) {
    return;
  }
  for (const staff of toRaw(score).staves) {
    const cache = caches.get(toRaw(staff).elements);
    if (cache === undefined) {
      continue;
    }
    if (edited === null) {
      cache.pending = null;
    } else {
      edited.forEach((object) => cache.pending?.add(object));
    }
  }
}

/**
 * The changes that drop every glyph override the style now draws anyway (see
 * findMatchingOverrides), in the staves and the alternate lines of their
 * notes. Looks only at bars near the edits recorded since the last pass
 * (see recordBarEdits); without a pass to start from, or after a bar style
 * change, it looks at every bar.
 *
 * Where bars are not printed, the style draws none, so overrides stay for a
 * style that does.
 */
export function getOverrideClears(score: Score): BarChange[] {
  const { staves, pageSetup } = toRaw(score);
  if (!barsArePrinted(pageSetup.barStylePreset)) {
    return [];
  }
  return staves.flatMap((staff) =>
    getStaffOverrideClears(toRaw(staff), toRaw(pageSetup)),
  );
}

function getStaffOverrideClears(
  staff: BarList,
  style: LegacyBarStyle,
): BarChange[] {
  const elements = toRaw(staff.elements);
  const cache = caches.get(elements);
  if (!cache?.pending || !hasStyle(cache, style)) {
    return withAlternateLines(staff).flatMap((list) =>
      getAllOverrideClears(list, style),
    );
  }

  const { pending } = cache;
  const edit = deriveEdit(elements, staff.startBar, style, cache, pending);
  const changes =
    edit === 'unchanged'
      ? []
      : toOverrideClears(staff, edit.rederivation.changed, style);

  // Alternate lines are short; derive the edited ones in full.
  return changes.concat(
    getEditedAlternateLines(elements, cache, pending).flatMap((line) =>
      getAllOverrideClears(line, style),
    ),
  );
}

// The alternate lines of a staff's notes that the edits reach.
function getEditedAlternateLines(
  elements: readonly ScoreElement[],
  cache: BarCache,
  pending: ReadonlySet<object>,
): AlternateLineElement[] {
  const notes = new Set(cache.alternateNotes);
  for (const object of pending) {
    const note =
      object instanceof ScoreElement ? object : alternateLineOwners.get(object);
    if (note !== undefined && hasAlternateLines(note)) {
      notes.add(note);
    }
  }
  return [...notes].flatMap((note) => {
    const noteEdited = pending.has(note) || pending.has(note.alternateLines);
    const lines = note.alternateLines.filter(
      (line) =>
        noteEdited ||
        pending.has(line) ||
        pending.has(line.elements) ||
        line.elements.some((element) => pending.has(element)),
    );
    return lines.length > 0 && elements.includes(note) ? lines : [];
  });
}

function getAllOverrideClears(
  list: BarList,
  style: BarStyle & BarGlyphStyle,
): BarChange[] {
  if (getOverrides(list).length === 0) {
    return [];
  }
  return toOverrideClears(list, deriveList(list, style), style);
}

function deriveList(list: BarList, style: BarStyle) {
  const elements = toRaw(list.elements);
  // Beat counting identifies elements by index.
  elements.forEach((element, index) => (element.index = index));
  return deriveMeasures({ elements, startBar: list.startBar }, style);
}

function toOverrideClears(
  list: BarList,
  derivation: Pick<MeasureDerivation, 'boundaries' | 'measures'>,
  style: BarGlyphStyle,
): BarChange[] {
  return findMatchingOverrides(derivation, style).map(({ position, bar }) =>
    toBarChange(list, position, { ...bar, glyph: null }),
  );
}

/**
 * The changes that number the measures waiting for a number (see
 * measureNumberPending) whose beats are now a whole 2 to 8. The bar that
 * closed each goes, since the number closes it from then on.
 *
 * Runs after every edit, so it looks only near the edits since the last pass
 * (see recordBarEdits), and only when a note waits for a number.
 */
export function getPendingNumberChanges(score: Score): NumberedMeasureEdit {
  const { staves, pageSetup } = toRaw(score);
  const edit: NumberedMeasureEdit = { bars: [], numbers: [] };
  if (!numbersStartMeasures(pageSetup)) {
    return edit;
  }
  const visit = (
    list: BarList,
    {
      boundaries,
      measures,
    }: Pick<MeasureDerivation, 'boundaries' | 'measures'>,
  ) => {
    for (const measure of measures) {
      const number =
        measure.pending && measure.endBar
          ? getNumberForBeats(measure.beats)
          : null;
      if (number === null) {
        continue;
      }
      let index = measure.start.index + 1;
      while (!isPendingNote(list.elements[index])) {
        index++;
      }
      edit.numbers.push({
        note: list.elements[index] as NoteElement,
        measureNumber: number,
        measureNumberPending: false,
      });
      edit.bars.push(...getEndBarRemovals(list, boundaries, measure));
    }
  };
  const visitAll = (list: BarList) => {
    if (toRaw(list.elements).some(isPendingNote)) {
      visit(list, deriveList(list, pageSetup));
    }
  };
  for (const staff of staves.map(toRaw)) {
    const elements = toRaw(staff.elements);
    const cache = caches.get(elements);
    if (!cache?.pending || !hasStyle(cache, pageSetup)) {
      withAlternateLines(staff).forEach(visitAll);
      continue;
    }
    const { pending } = cache;
    if (pending.size === 0) {
      continue;
    }
    const { first, end } = findEditedRange(
      elements,
      staff.startBar,
      cache,
      pending,
    );
    if (
      cache.pendingNotes.size > 0 ||
      elements.slice(first, Math.max(first, end)).some(isPendingNote)
    ) {
      const derived = deriveEdit(
        elements,
        staff.startBar,
        pageSetup,
        cache,
        pending,
      );
      if (derived !== 'unchanged') {
        visit(staff, derived.rederivation.changed);
      }
    }
    getEditedAlternateLines(elements, cache, pending).forEach(visitAll);
  }
  return edit;
}

const noGlyphs: BoundaryGlyphs = { inline: null, end: null, start: null };

// Records the glyphs of the boundaries' bars, using the measures on their
// sides. Bars that are not printed have none.
function resolveGlyphs(
  derivation: Pick<MeasureDerivation, 'boundaries' | 'measures'>,
  style: LegacyBarStyle,
) {
  const resolved = barsArePrinted(style.barStylePreset)
    ? resolveBarGlyphs(derivation, style)
    : null;
  for (const boundary of derivation.boundaries) {
    const glyphs = resolved === null ? noGlyphs : resolved.get(boundary)!;
    const bars = boundary.bars;
    bars.forEach(({ bar }, i) => {
      barGlyphs.set(bar, {
        ...glyphs,
        bars: bars.length,
        glyph: getGlyphAtBar(glyphs, i, bars.length),
      });
    });
  }
}

// Sets the slots of the bar holders in [from, to). A slot depends on the bars
// of the two elements before it and the slot after it, so those are worked
// out too but not set.
function placeSlots(
  elements: readonly ScoreElement[],
  from: number,
  to: number,
  derivation: MeasureDerivation,
  style: LegacyBarStyle,
  startBar: Bar | null,
  changed: Set<ScoreElement>,
) {
  const sourceFrom = Math.max(0, from - 2);
  const slotEnd = Math.min(elements.length, to + 1);
  const derivedGlyphs = new Map<Bar, BarGlyphs>();
  const infoOf = (bar: Bar) => derivedGlyphs.get(bar) ?? barGlyphs.get(bar);
  const glyphOf = (bar: Bar) => infoOf(bar)?.glyph ?? null;

  // Bars that numbered measures draw without storing them, keyed by the
  // element they follow or are in, like a stored barAfter or barInside. Those
  // that close a measure take the place of a subdivision there.
  const closingBars = new Map<number, Bar>();
  const closingInsideBars = new Map<number, Bar>();
  const startBars = new Map<number, Bar>();
  if (numbersStartMeasures(style)) {
    const near = measuresOverlapping(
      derivation.measures,
      sourceFrom,
      slotEnd + 1,
    );
    for (const measure of near) {
      const { index, position } = measure.end;
      if (!measure.closedByNumber || index < sourceFrom || index >= slotEnd) {
        continue;
      }
      const bar = getDerivedBar(
        position === 'inside' ? closingInsideBarsOf : closingBarsOf,
        elements[index],
      );
      const glyphs = getClosingBarGlyphs(measure.end, near, style);
      (position === 'inside' ? closingInsideBars : closingBars).set(index, bar);
      derivedGlyphs.set(bar, { ...glyphs, glyph: glyphs.inline, bars: 1 });
    }
    if (style.barMeasureSides === BarMeasureSides.Both) {
      for (const measure of getTypedMeasureStarts(elements, {
        measures: measuresStartingIn(derivation.measures, sourceFrom, to),
      })) {
        const { index } = measure.start;
        const bar = getDerivedBar(startBarsOf, elements[index]);
        const glyph = getMeasureEdgeGlyph(measure, style);
        startBars.set(index, bar);
        derivedGlyphs.set(bar, {
          glyph,
          inline: glyph,
          end: glyph,
          start: glyph,
          bars: 1,
        });
      }
    }
  }

  const slots: (LegacySlots | null)[] = [];
  for (let index = sourceFrom; index < slotEnd; index++) {
    slots.push(
      holdsBars(elements[index])
        ? { left: null, right: null, leftBar: null, rightBar: null }
        : null,
    );
  }
  const slotAt = (index: number) =>
    index < slotEnd ? slots[index - sourceFrom] : null;

  const insideBars = new Set<Bar>();
  for (let index = sourceFrom; index < slotEnd; index++) {
    const element = elements[index];
    if (element.elementType !== ElementType.Note) {
      continue;
    }
    const bar =
      closingInsideBars.get(index) ?? (element as NoteElement).barInside;
    const glyph = bar == null ? null : glyphOf(bar);
    const slot = slotAt(index)!;
    if (bar != null && glyph != null) {
      insideBars.add(bar);
      slot.left = toAboveMeasureBar(glyph);
      slot.leftBar = bar;
    }
  }

  const barsAfterMartyriae =
    style.barMartyriaPlacement === BarMartyriaPlacement.After;

  // A slot past slotEnd is never set, so dropping a bar there is harmless.
  // The start bar lies at -1, where there is no element and no slot.
  for (
    let barIndex = sourceFrom === 0 ? -1 : sourceFrom;
    barIndex < to;
    barIndex++
  ) {
    const bar =
      barIndex < 0
        ? startBar
        : (closingBars.get(barIndex) ??
          elements[barIndex].barAfter ??
          startBars.get(barIndex) ??
          null);
    const glyph = bar == null ? null : glyphOf(bar);
    if (bar == null || glyph == null) {
      continue;
    }

    // With bars after martyriae, a bar before an inline martyria is drawn
    // after it. A martyria has no beats, so the boundary is the same.
    const index =
      barsAfterMartyriae && isInlineMartyria(elements[barIndex + 1])
        ? barIndex + 1
        : barIndex;
    const element = elements[index];
    const next = slotAt(index + 1);
    const current = slotAt(index);

    if (barsAfterMartyriae && isInlineMartyria(element)) {
      // Bars on both sides of the martyria merge, keeping the stronger.
      const target =
        next != null && !isRightAlignedMartyria(elements[index + 1])
          ? next
          : current;
      const side = target === next ? 'left' : 'right';
      if (target != null && strongerGlyph(target[side], glyph) === glyph) {
        target[side] = glyph;
        target[side === 'left' ? 'leftBar' : 'rightBar'] = bar;
      }
    } else if (
      !barsAfterMartyriae &&
      isInlineMartyria(element) &&
      ScoreElement.isShort(glyph)
    ) {
      if (current != null && strongerGlyph(current.left, glyph) === glyph) {
        current.left = glyph;
        current.leftBar = bar;
      }
    } else if (
      next != null &&
      next.left == null &&
      !isRightAlignedMartyria(elements[index + 1])
    ) {
      next.left = glyph;
      next.leftBar = bar;
    } else if (current != null && current.right == null) {
      current.right = glyph;
      current.rightBar = bar;
    }
  }

  const drawnNumbers = getDrawnMeasureNumbers(
    elements,
    { measures: measuresOverlapping(derivation.measures, from, to) },
    style,
    from,
    to,
  );

  for (let index = from; index < to; index++) {
    const element = elements[index];
    const slot = slots[index - sourceFrom];
    if (slot == null) {
      continue;
    }

    const holder = element as BarHolder;
    const before = getDrawnBarState(holder);
    const leftSource = slot.left == null ? null : slot.leftBar;
    const rightSource = slot.right == null ? null : slot.rightBar;
    // The editor selects bars by their source, so it draws them again too.
    let sourceChanged =
      holder.measureBarLeftSource !== leftSource ||
      holder.measureBarRightSource !== rightSource;
    holder.measureBarLeftSource = leftSource;
    holder.measureBarRightSource = rightSource;

    // The martyria setter draws a short left bar above the martyria, as
    // legacy martyria bars were. Martyria bars carry no offsets.
    setLegacySlots(holder, slot.left, slot.right);
    if (element.elementType === ElementType.Note) {
      const note = element as NoteElement;
      note.computedMeasureNumber = drawnNumbers.get(note) ?? null;
      const closingBarAfter = closingBars.get(index) ?? null;
      const closingBarInside = closingInsideBars.get(index) ?? null;
      sourceChanged ||=
        note.closingBarAfter !== closingBarAfter ||
        note.closingBarInside !== closingBarInside;
      note.closingBarAfter = closingBarAfter;
      note.closingBarInside = closingBarInside;
      note.measureBarLeftOffsetX = slot.leftBar?.offsetX ?? null;
      note.measureBarLeftOffsetY = slot.leftBar?.offsetY ?? null;
      note.measureBarRightOffsetX = slot.rightBar?.offsetX ?? null;
      note.measureBarRightOffsetY = slot.rightBar?.offsetY ?? null;
    }

    // The glyphs a line break before this element draws. A bar inside a
    // neume is not at a break. A boundary written as several bars draws each
    // on its own side, so only the start side's own glyph is left here.
    const lineBreak =
      slot.leftBar == null || insideBars.has(slot.leftBar)
        ? null
        : infoOf(slot.leftBar)!;
    if (lineBreak == null) {
      holder.lineBreakBarEnd = null;
      holder.lineBreakBarStart = null;
    } else if (
      lineBreak.bars === 1 ||
      element.elementType === ElementType.Martyria
    ) {
      holder.lineBreakBarEnd =
        style.barLineBreak === BarLineBreak.Start ? null : lineBreak.end;
      holder.lineBreakBarStart =
        style.barLineBreak === BarLineBreak.End ? null : lineBreak.start;
    } else {
      holder.lineBreakBarEnd = null;
      holder.lineBreakBarStart = lineBreak.glyph;
    }

    if (sourceChanged || getDrawnBarState(holder) !== before) {
      changed.add(element);
    }
  }

  for (let index = from; index < to; index++) {
    recordBarInputs(elements[index]);
  }
}

// The bars that numbered measures draw at an element without storing them. One
// keeps its identity from pass to pass, so that it stays selected.
const closingBarsOf = new WeakMap<ScoreElement, Bar>();
const closingInsideBarsOf = new WeakMap<ScoreElement, Bar>();
const startBarsOf = new WeakMap<ScoreElement, Bar>();

function getDerivedBar(bars: WeakMap<ScoreElement, Bar>, owner: ScoreElement) {
  let bar = bars.get(owner);
  if (bar === undefined) {
    bar = createBar(BarRole.MeasureEdge);
    bars.set(owner, bar);
  }
  return bar;
}

// What the pass reads from an element, and the slots it writes that undo
// can restore (see restoreNotationState), as the last pass left them.
const barInputs = new WeakMap<ScoreElement, Record<string, unknown>>();

function getBarInputs(element: ScoreElement): Record<string, unknown> {
  const { barAfter } = element;
  const sectionMarker = isSectionMarker(element);
  if (element.elementType === ElementType.Note) {
    const note = element as NoteElement;
    return {
      barAfter,
      sectionMarker,
      barInside: note.barInside,
      measureNumber: note.measureNumber,
      measureNumberPending: note.measureNumberPending,
      quantitativeNeume: note.quantitativeNeume,
      timeNeume: note.timeNeume,
      gorgonNeume: note.gorgonNeume,
      secondaryGorgonNeume: note.secondaryGorgonNeume,
      // The list itself too: a new list must be recorded in
      // alternateLineOwners.
      alternateLines: note.alternateLines,
      hasAlternateLines: note.alternateLines.length > 0,
      measureBarLeft: note.measureBarLeft,
      measureBarRight: note.measureBarRight,
    };
  }
  if (element.elementType === ElementType.Martyria) {
    const martyria = element as MartyriaElement;
    return {
      barAfter,
      sectionMarker,
      alignRight: martyria.alignRight,
      measureBarLeft: martyria.measureBarLeft,
      measureBarRight: martyria.measureBarRight,
    };
  }
  return { barAfter, sectionMarker };
}

// The note owning each list of alternate lines the pass has seen.
const alternateLineOwners = new WeakMap<object, NoteElement>();

function recordBarInputs(element: ScoreElement) {
  barInputs.set(element, getBarInputs(element));
  if (element.elementType === ElementType.Note) {
    const note = element as NoteElement;
    alternateLineOwners.set(note.alternateLines, note);
  }
}

// Whether an element's bar inputs differ from what the last pass saw.
function barInputsChanged(element: ScoreElement) {
  const recorded = barInputs.get(element);
  if (recorded === undefined) {
    return true;
  }
  const inputs = getBarInputs(element);
  return Object.keys(inputs).some((key) => inputs[key] !== recorded[key]);
}

// The measures starting after element `from - 1` and before `to`.
function measuresStartingIn(
  measures: readonly Measure[],
  from: number,
  to: number,
) {
  return measuresOverlapping(measures, from - 1, to).filter(
    (m) => m.start.index >= from,
  );
}

// The measures holding any element in [from, to). Measures are in score
// order and do not overlap.
function measuresOverlapping(
  measures: readonly Measure[],
  from: number,
  to: number,
) {
  const result: Measure[] = [];
  for (
    let i = lowerBound(measures, (m) => m.end.index < from);
    i < measures.length && measures[i].start.index < to;
    i++
  ) {
    result.push(measures[i]);
  }
  return result;
}

function getDrawnBarState(holder: BarHolder) {
  const note =
    holder.elementType === ElementType.Note ? (holder as NoteElement) : null;
  return [
    holder.measureBarLeft,
    holder.measureBarRight,
    holder.lineBreakBarEnd,
    holder.lineBreakBarStart,
    note?.measureBarLeftOffsetX,
    note?.measureBarLeftOffsetY,
    note?.measureBarRightOffsetX,
    note?.measureBarRightOffsetY,
    note?.computedMeasureNumber,
  ].join();
}

// Writes both slots without the note setter's normalization, which would
// turn a short bar before a split-point neume into a bar inside it.
function setLegacySlots(
  element: BarHolder,
  left: MeasureBar | null,
  right: MeasureBar | null,
) {
  if (element.elementType === ElementType.Note) {
    const note = element as NoteElement;
    if (note.measureBarLeft === left && note.measureBarRight === right) {
      return;
    }
    const state = note.captureNotationState();
    state.measureBarLeft = left;
    state.measureBarRight = right;
    note.restoreNotationState(state);
  } else {
    const martyria = element as MartyriaElement;
    martyria.measureBarLeft = left;
    martyria.measureBarRight = right;
  }
}
