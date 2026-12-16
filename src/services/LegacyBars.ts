import { toRaw } from 'vue';

import type { Bar } from '@/models/Bar';
import {
  BarHeight,
  BarLineBreak,
  BarMartyriaPlacement,
  BarRole,
  barsArePrinted,
  barTypesAreChosen,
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

import type { BarChange, BarHolder, BarList } from './BarEditing';
import {
  applyBarChanges,
  getBarAt,
  getBarTypeGlyph,
  getDrawnPosition,
  getSettledPosition,
  holdsBars,
  isHalfHeight,
  isNote,
  mergeBars,
  recordHiddenBar,
  toBarChange,
  withGlyph,
} from './BarEditing';
import type { BarGlyphStyle, BoundaryGlyphs } from './BarGlyphs';
import {
  findMatchingOverrides,
  findStyleDoubles,
  getGlyphAtBar,
  getGlyphHeight,
  resolveBarGlyphs,
  strongerGlyph,
  withGlyphHeight,
} from './BarGlyphs';
import type { BeatBoundary, ElementBeatCount } from './BeatCounting';
import { countBeats, recountBeats, sameBeatCount } from './BeatCounting';
import { getShownMeasures } from './ImplicitMeasures';
import { endsMeasureAt } from './MarkedMeasures';
import type {
  BarStyle,
  Measure,
  MeasureDerivation,
  Rederivation,
} from './MeasureDerivation';
import {
  after,
  beatNumbersAreCounted,
  deriveMeasures,
  findFirstNote,
  findMeasureBreaks,
  hidesMeasureStarts,
  lowerBound,
  rederiveSections,
  spliceMeasures,
  subdivisionBarsAreAllowed,
} from './MeasureDerivation';
import type { MeasureNumberStyle } from './MeasureNumbers';
import { getDrawnMeasureNumbers, numbersStartMeasures } from './MeasureNumbers';
import type { BarAnalysis } from './NumberedMeasures';
import { getNumberedMeasureBars } from './NumberedMeasures';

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
// (getOverrideClears, getBarHeightChanges, getBarsOnlyChanges). Those rules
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
 * Bars separated only by elements that take no time (a right bar before a
 * martyria and a left bar after it, say) stay separate boundaries.
 */
export function migrateLegacyBars(list: BarList) {
  const { elements } = list;
  const addAfter = (index: number, bar: Bar) => {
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
    getHeightChangesInList(list, current, height),
  );
}

function getHeightChangesInList(
  list: BarList,
  current: BarHeight,
  height: BarHeight,
): BarChange[] {
  return getOverrides(list)
    .filter(({ bar }) => getGlyphHeight(bar.glyph) === current)
    .map(({ position, bar }) =>
      toBarChange(list, position, atHeight(bar, current, height)),
    );
}

// A bar after the score's bar height changes: a glyph override at the old
// height switches to the same shape at the new one.
function atHeight(bar: Bar, current: BarHeight, height: BarHeight): Bar {
  return bar.glyph != null && getGlyphHeight(bar.glyph) === current
    ? { ...bar, glyph: withGlyphHeight(bar.glyph, height) }
    : bar;
}

/**
 * The changes that keep the look of bars when the score's style changes to
 * Bars Only, which has no measures and draws each bar at its own height. Put
 * these after getBarHeightChanges, which can change the same bars.
 *
 * - A bar above a neume or martyria (see resolveBarGlyphs and
 *   isDrawnAboveMartyria) gets an override of the short glyph it draws.
 * - Any other bar that the current style draws as a double on one line gets a
 *   double override at the new bar height. Bars with an override keep it.
 * - A bar that the current style draws on the other side of an inline martyria
 *   moves there, because Bars Only draws each bar on its own side (see
 *   getPositionBesideMartyria). Bars that meet there merge.
 *
 * A subdivision drawn as a double, because it shares a boundary with a measure
 * edge (across a martyria, say), becomes a measure edge too. Bars that were not
 * printed have no glyph to keep.
 */
export function getBarsOnlyChanges(
  score: Score,
  next: Pick<PageSetup, 'barStylePreset' | 'barHeight'>,
): BarChange[] {
  const { pageSetup } = toRaw(score);
  return startsChoosingBarTypes(pageSetup, next)
    ? getBarLists(score).flatMap((list) =>
        getBarsOnlyChangesInList(list, pageSetup, next),
      )
    : [];
}

/**
 * Whether a change of style is to Bars Only from a style that draws bars its
 * own way, so that bars change to keep their look (see getBarsOnlyChanges).
 */
export function startsChoosingBarTypes(
  previous: Pick<PageSetup, 'barStylePreset'>,
  next: Pick<PageSetup, 'barStylePreset'>,
) {
  return (
    barTypesAreChosen(next.barStylePreset) &&
    !barTypesAreChosen(previous.barStylePreset) &&
    barsArePrinted(previous.barStylePreset)
  );
}

/**
 * The changes that keep the look of copied bars in a score in Bars Only: those
 * of getBarHeightChanges and getBarsOnlyChanges, for a list and the alternate
 * lines of its notes. A passage has no start bar, so a bar that would move
 * before its first element stays after it.
 */
export function getCopiedBarChanges(
  list: BarList,
  previous: LegacyBarStyle,
  next: Pick<PageSetup, 'barHeight'>,
  { isPassage }: { isPassage: boolean },
): BarChange[] {
  return withAlternateLines(list).flatMap((line) => [
    ...(previous.barHeight === next.barHeight
      ? []
      : getHeightChangesInList(line, previous.barHeight, next.barHeight)),
    ...getBarsOnlyChangesInList(line, previous, next, {
      hasStartBar: !isPassage || line !== list,
    }),
  ]);
}

function getBarsOnlyChangesInList(
  list: BarList,
  previous: LegacyBarStyle,
  next: Pick<PageSetup, 'barHeight'>,
  { hasStartBar = true } = {},
): BarChange[] {
  const derivation = deriveList(list, previous);
  const doubles = new Set(
    findStyleDoubles(derivation, previous).map(({ bar }) => bar),
  );
  const bars = derivation.boundaries.flatMap((boundary) => boundary.bars);
  const glyphChanges = bars.flatMap(({ position, bar }) => {
    const isAbove =
      position.position === 'inside' ||
      isDrawnAboveMartyria(list.elements, position.index, previous);
    const isDouble = doubles.has(bar);
    if (!isAbove && !isDouble) {
      return [];
    }
    const glyph = withGlyphHeight(
      isDouble
        ? MeasureBar.MeasureBarDouble
        : getBarTypeGlyph(bar, previous.barHeight),
      isAbove ? BarHeight.Half : next.barHeight,
    );
    return [{ position, bar: withGlyph(bar, glyph) }];
  });

  // The bars after elements, keyed by index, once changed and moved.
  const barsAfter = new Map<number, Bar | null>();
  const inside: BarChange[] = [];
  for (const { position, bar } of glyphChanges) {
    if (position.position === 'inside') {
      inside.push(toBarChange(list, position, bar));
    } else {
      barsAfter.set(position.index, bar);
    }
  }
  const getAfter = (index: number) => {
    const changed = barsAfter.get(index);
    if (changed !== undefined) {
      return changed;
    }
    const bar = getBarAt(list, after(index));
    return bar && atHeight(bar, previous.barHeight, next.barHeight);
  };
  const moves = bars
    .filter(
      ({ position, bar }) => position.position === 'after' && !bar.startOnly,
    )
    .map(({ position: { index } }) => ({
      from: index,
      to: getPositionBesideMartyria(list.elements, index, previous),
      bar: getAfter(index),
    }))
    .filter(({ from, to }) => from !== to && (to >= 0 || hasStartBar));
  // Every bar leaves its place before any arrives, since one can move to
  // where another was.
  moves.forEach(({ from }) => barsAfter.set(from, null));
  for (const { to, bar } of moves) {
    barsAfter.set(to, mergeBars(getAfter(to), bar));
  }
  return [
    ...inside,
    ...[...barsAfter].map(([index, bar]) =>
      toBarChange(list, after(index), bar),
    ),
  ];
}

// The element after which Bars Only has to keep a bar, now after element
// `index`, to draw it on the same side of an inline martyria as the style: a
// bar drawn above a martyria goes before it, and one drawn after it, after it.
function getPositionBesideMartyria(
  elements: readonly ScoreElement[],
  index: number,
  style: Pick<PageSetup, 'barMartyriaPlacement'>,
) {
  if (style.barMartyriaPlacement === BarMartyriaPlacement.After) {
    return isInlineMartyria(elements[index + 1]) ? index + 1 : index;
  }
  // Before the martyria, a bar after a right-aligned one is at a line break.
  return isInlineMartyria(elements[index]) &&
    !isRightAlignedMartyria(elements[index - 1] ?? null)
    ? index - 1
    : index;
}

// Whether the style draws the bar after element `index` above an inline
// martyria on either side of it, whatever its height. Such a bar is short;
// where the user chooses the types of bars, only a short bar placed before the
// martyria goes above.
function isDrawnAboveMartyria(
  elements: readonly ScoreElement[],
  index: number,
  style: Pick<PageSetup, 'barStylePreset' | 'barMartyriaPlacement'>,
) {
  return (
    !barTypesAreChosen(style.barStylePreset) &&
    style.barMartyriaPlacement === BarMartyriaPlacement.Above &&
    (isInlineMartyria(elements[index]) || isInlineMartyria(elements[index + 1]))
  );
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

// The changes that remove the subdivisions of one list, not of its alternate
// lines.
function getSubdivisionRemovals(list: BarList): BarChange[] {
  const changes: BarChange[] = [];
  if (list.startBar?.role === BarRole.Subdivision) {
    changes.push({ list, key: 'startBar', value: null });
  }
  for (const element of toRaw(list.elements)) {
    if (element.barAfter?.role === BarRole.Subdivision) {
      changes.push({ element, key: 'barAfter', value: null });
    }
    if (isNote(element) && element.barInside?.role === BarRole.Subdivision) {
      changes.push({ element, key: 'barInside', value: null });
    }
  }
  return changes;
}

/** Drops the subdivisions of a staff or passage, including its alternate lines. */
export function dropSubdivisions(list: BarList) {
  applyBarChanges(withAlternateLines(list).flatMap(getSubdivisionRemovals));
}

/** Removes every subdivision of the score if the style `next` stops allowing them. */
export function getSubdivisionChanges(
  score: Score,
  next: BarStyle,
): BarChange[] {
  return subdivisionBarsAreAllowed(score.pageSetup) &&
    !subdivisionBarsAreAllowed(next)
    ? getBarLists(score).flatMap(getSubdivisionRemovals)
    : [];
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
 * A bar that only starts a measure (see Bar.startOnly) is not drawn where
 * bars are only at the end of measures, nor at the start of a section.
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
  const result = reusable
    ? applyEdit(elements, startBar, style, cache, changes.objects)
    : applyAll(elements, startBar, style);
  const { analysis, breaks, alternateNotes } = result.state;
  caches.set(elements, {
    generation: nextGeneration++,
    style: pickBarStyle(style),
    elements: elements.slice(),
    startBar,
    analysis,
    breaks,
    alternateNotes,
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
    let target = getSettledPosition(
      elements,
      drawn,
      printed && isHalfHeight(bar, barHeight) && !bar.startsMeasure,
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

export type LegacyBarStyle = BarStyle &
  BarGlyphStyle &
  MeasureNumberStyle &
  Pick<PageSetup, 'barLineBreak' | 'barMartyriaPlacement' | 'barMeasureSides'>;

// Every style field the pass reads.
export const barStyleKeys = [
  'barStylePreset',
  'barUnbarredStretch',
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
  /** The positions of the measure breaks. */
  breaks: number[];
  /** The notes with alternate lines. */
  alternateNotes: Set<NoteElement>;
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
  elements.forEach(recordBarInputs);
  return {
    changed,
    state: {
      analysis: {
        counts,
        derivation,
        measures: numbersStartMeasures(style)
          ? getShownMeasures(counts, derivation, breaks)
          : derivation.measures,
      },
      breaks,
      alternateNotes: new Set(elements.filter(hasAlternateLines)),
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
  const rederivation = rederiveSections(
    { elements, startBar },
    style,
    recount.counts,
    analysis.derivation,
    { from, to, shift },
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

// Redoes only what the edit affects.
function applyEdit(
  elements: readonly ScoreElement[],
  startBar: Bar | null,
  style: LegacyBarStyle,
  cache: BarCache,
  objects: Iterable<object>,
): PassResult {
  const edit = deriveEdit(elements, startBar, style, cache, objects);
  if (edit === 'unchanged') {
    return { changed: new Set(), state: cache };
  }
  const { first, end, shift, counts, rederivation, breaks } = edit;

  const alternateNotes = new Set(cache.alternateNotes);
  for (let index = first; index < end - shift; index++) {
    alternateNotes.delete(cache.elements[index] as NoteElement);
  }
  for (let index = first; index < end; index++) {
    const element = elements[index];
    if (hasAlternateLines(element)) {
      alternateNotes.add(element);
    }
  }

  const { derivation, range } = rederivation;
  resolveGlyphs(rederivation.changed, style);
  const changed = new Set<ScoreElement>();
  // A bar after element K draws on K - 1 to K + 2 (see placeSlots).
  placeSlots(
    elements,
    Math.max(0, range.first - 1),
    Math.min(elements.length, range.end + 2),
    derivation,
    style,
    startBar,
    changed,
  );
  // The inputs of the other elements are as the last pass recorded them.
  elements.slice(first, end).forEach(recordBarInputs);
  changed.forEach(recordBarInputs);
  return {
    changed,
    state: {
      analysis: {
        counts,
        derivation,
        measures: numbersStartMeasures(style)
          ? spliceMeasures(
              cache.analysis.measures,
              getShownMeasures(
                counts,
                derivation,
                breaks,
                range.first,
                range.end,
              ),
              range,
            )
          : derivation.measures,
      },
      breaks,
      alternateNotes,
    },
  };
}

/**
 * Notes the objects an edit changed (null when unknown), so that
 * getBarSettlements and getNumberBars look only near the edits since the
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
 * The bars to store for every number in a list whose beats are there (see
 * getNumberedMeasureBars), in a style where numbers start measures.
 */
export function getNumberBarsInList(
  list: BarList,
  style: LegacyBarStyle,
): BarChange[] {
  return toRaw(list.elements).some(
    (element) => isNote(element) && element.measureNumber !== null,
  )
    ? getNumberedMeasureBars(list, deriveList(list, style))
    : [];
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
    const cache = caches.get(elements);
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

/**
 * The changes that drop every glyph override the style now draws anyway (see
 * findMatchingOverrides), in the staves and the alternate lines of their
 * notes. Only for a score that has had no pass yet or whose bar style changed
 * since: edits leave overrides alone.
 *
 * Where bars are not printed, the style draws none, so overrides stay for a
 * style that does.
 */
export function getOverrideClears(score: Score): BarChange[] {
  const { staves, pageSetup } = toRaw(score);
  if (!barsArePrinted(pageSetup.barStylePreset)) {
    return [];
  }
  return staves.map(toRaw).flatMap((staff) => {
    const cache = caches.get(toRaw(staff.elements));
    return cache !== undefined && hasStyle(cache, pageSetup)
      ? []
      : withAlternateLines(staff).flatMap((list) =>
          getAllOverrideClears(list, pageSetup),
        );
  });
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
  return findMatchingOverrides(deriveList(list, style), style).map(
    ({ position, bar }) => toBarChange(list, position, { ...bar, glyph: null }),
  );
}

function deriveList(list: BarList, style: BarStyle) {
  const elements = toRaw(list.elements);
  // Beat counting identifies elements by index.
  elements.forEach((element, index) => (element.index = index));
  return deriveMeasures({ elements, startBar: list.startBar }, style);
}

const noGlyphs: BoundaryGlyphs = { inline: null, end: null, start: null };

// Records the glyphs of the boundaries' bars, using the measures on their
// sides. Bars that are not printed have none.
function resolveGlyphs(
  derivation: Pick<MeasureDerivation, 'boundaries' | 'measures'>,
  style: LegacyBarStyle,
) {
  const printed = barsArePrinted(style.barStylePreset);
  const hidesStarts = hidesMeasureStarts(style);
  const boundaries = derivation.boundaries.flatMap((boundary) => {
    const bars = boundary.bars.filter(({ bar }) => {
      const hidden =
        printed && bar.startOnly && (hidesStarts || boundary.startsSection);
      recordHiddenBar(bar, hidden);
      if (hidden) {
        barGlyphs.delete(bar);
      }
      return !hidden;
    });
    return bars.length === 0 ? [] : [{ ...boundary, bars }];
  });
  const resolved = printed
    ? resolveBarGlyphs({ boundaries, measures: derivation.measures }, style)
    : null;
  for (const boundary of boundaries) {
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
// of the two elements before it and the one after it, and on the two slots
// after it, so those are worked out too but not set.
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
  const slotEnd = Math.min(elements.length, to + 2);
  const infoOf = (bar: Bar) => barGlyphs.get(bar);
  const glyphOf = (bar: Bar) => infoOf(bar)?.glyph ?? null;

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
    const bar = (element as NoteElement).barInside;
    const glyph = bar == null ? null : glyphOf(bar);
    const slot = slotAt(index)!;
    if (bar != null && glyph != null) {
      insideBars.add(bar);
      slot.left = toAboveMeasureBar(glyph);
      slot.leftBar = bar;
    }
  }

  // Where the user chooses the types of bars, the martyria placement does not
  // apply: a bar is drawn on the side where it was placed, and a short one
  // before an inline martyria goes above it.
  const barsStayPut = barTypesAreChosen(style.barStylePreset);
  const barsAfterMartyriae =
    !barsStayPut && style.barMartyriaPlacement === BarMartyriaPlacement.After;

  // A right-aligned martyria ends its line, so a bar after it is at a line
  // break: it is drawn after the neume before the martyria, at the start of
  // the next line, or both. In Bars Only, "both" is also how older scores
  // open, and they drew it only at the start.
  const endsLine =
    style.barLineBreak === BarLineBreak.End ||
    (style.barLineBreak === BarLineBreak.Both && !barsStayPut);
  const placeBarAfterRightMartyria = (index: number, bar: Bar) => {
    const { end, start, glyph, bars } = infoOf(bar)!;
    const previous = index > sourceFrom ? slotAt(index - 1) : null;
    const next = isRightAlignedMartyria(elements[index + 1] ?? null)
      ? null
      : slotAt(index + 1);
    if (previous == null && next == null) {
      const current = slotAt(index)!;
      current.right = glyph;
      current.rightBar = bar;
      return;
    }
    // With a bar before the martyria too, the stronger is drawn.
    const ending = bars === 1 ? end : glyph;
    if (
      previous != null &&
      (next == null || endsLine) &&
      strongerGlyph(previous.right, ending) !== previous.right
    ) {
      previous.right = ending;
      previous.rightBar = bar;
    }
    if (
      next != null &&
      next.left == null &&
      (previous == null || style.barLineBreak !== BarLineBreak.End)
    ) {
      next.left = bars === 1 ? start : glyph;
      next.leftBar = bar;
    }
  };

  // A slot past slotEnd is never set, so dropping a bar there is harmless.
  // The start bar lies at -1, where there is no element and no slot.
  for (
    let barIndex = sourceFrom === 0 ? -1 : sourceFrom;
    barIndex < Math.min(elements.length, to + 1);
    barIndex++
  ) {
    const bar = barIndex < 0 ? startBar : elements[barIndex].barAfter;
    const drawn = bar == null ? null : glyphOf(bar);
    if (bar == null || drawn == null) {
      continue;
    }
    if (isRightAlignedMartyria(elements[barIndex] ?? null)) {
      placeBarAfterRightMartyria(barIndex, bar);
      continue;
    }
    const glyph = isDrawnAboveMartyria(elements, barIndex, style)
      ? withGlyphHeight(drawn, BarHeight.Half)
      : drawn;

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
      !barsStayPut &&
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

  const measures = measuresOverlapping(derivation.measures, from, to);
  const drawnNumbers = getDrawnMeasureNumbers(
    elements,
    { measures },
    style,
    from,
    to,
  );
  const uncounted = new Set(
    measures
      .filter((measure) => measure.needsNumber)
      .map((measure) => findFirstNote(elements, measure)),
  );
  const numbersCounted = beatNumbersAreCounted(style);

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
    const sourceChanged =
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
      note.needsMeasureNumber =
        uncounted.has(index) ||
        (numbersCounted &&
          note.measureNumber != null &&
          note.computedMeasureNumber == null);
      note.measureBarLeftOffsetX = slot.leftBar?.offsetX ?? null;
      note.measureBarLeftOffsetY = slot.leftBar?.offsetY ?? null;
      note.measureBarRightOffsetX = slot.rightBar?.offsetX ?? null;
      note.measureBarRightOffsetY = slot.rightBar?.offsetY ?? null;
    }

    // The glyphs a line break before this element draws. A bar inside a
    // neume is not at a break. A boundary written as several bars draws each
    // on its own side, so only the start side's own glyph is left here. A line
    // ends with a bar only after a neume: after an inline martyria, say, the
    // bar starts the next line whatever the style.
    const lineBreak =
      slot.leftBar == null || insideBars.has(slot.leftBar)
        ? null
        : infoOf(slot.leftBar)!;
    if (lineBreak == null) {
      holder.lineBreakBarEnd = null;
      holder.lineBreakBarStart = null;
    } else if (
      element.elementType === ElementType.Martyria ||
      (lineBreak.bars === 1 && isNote(elements[index - 1]))
    ) {
      holder.lineBreakBarEnd =
        style.barLineBreak === BarLineBreak.Start ? null : lineBreak.end;
      holder.lineBreakBarStart =
        style.barLineBreak === BarLineBreak.End ? null : lineBreak.start;
    } else {
      holder.lineBreakBarEnd = null;
      holder.lineBreakBarStart = lineBreak.glyph;
    }

    if (sourceChanged || !sameBarState(getDrawnBarState(holder), before)) {
      changed.add(element);
    }
  }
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
    note?.needsMeasureNumber,
  ];
}

type DrawnBarState = ReturnType<typeof getDrawnBarState>;

function sameBarState(a: DrawnBarState, b: DrawnBarState) {
  return a.every((value, i) => (value ?? null) === (b[i] ?? null));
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
