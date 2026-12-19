import { toRaw } from 'vue';

import type { Bar } from '@/models/Bar';
import {
  BarHeight,
  BarMartyriaPlacement,
  BarRole,
  barsArePrinted,
  barTypesAreChosen,
} from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import { isInlineMartyria, isRightAlignedMartyria } from '@/models/Element';
import type { PageSetup } from '@/models/PageSetup';
import type { Score } from '@/models/Score';

import type { BarChange, BarList } from './BarEditing';
import {
  applyBarChanges,
  getBarAt,
  getBarLists,
  getOverrides,
  isNote,
  mergeBars,
  toBarChange,
  withAlternateLines,
  withType,
} from './BarEditing';
import { getGlyphsOnOneLine, withGlyphHeight } from './BarGlyphs';
import { deriveList } from './BarPass';
import type { BarDrawingStyle } from './BarSlots';
import { isDrawnAboveMartyria } from './BarSlots';
import type { BarStyle } from './MeasureDerivation';
import { after, subdivisionBarsAreAllowed } from './MeasureDerivation';

// What happens to a score's bars when its bar style changes, and to copied bars
// pasted into a score with another style. Only Bars Only uses glyph overrides:
// they go when a score leaves that style, and entering it saves what the old
// style drew.

/**
 * The changes to the types of bars when the score's style changes: to Bars Only
 * they keep the look of the bars (see getBarsOnlyChanges), and from Bars Only
 * they remove the glyph overrides, because the new style decides how bars look.
 */
export function getBarTypeChanges(
  score: Score,
  next: Pick<PageSetup, 'barStylePreset' | 'barHeight'>,
): BarChange[] {
  const { pageSetup } = toRaw(score);
  if (startsChoosingBarTypes(pageSetup, next)) {
    return getBarLists(score).flatMap((list) =>
      getBarsOnlyChanges(list, pageSetup, next),
    );
  }
  return stopsChoosingBarTypes(pageSetup, next)
    ? getBarLists(score).flatMap(getOverrideRemovals)
    : [];
}

/** Whether a change of style is from Bars Only, so that glyph overrides go. */
export function stopsChoosingBarTypes(
  previous: Pick<PageSetup, 'barStylePreset'>,
  next: Pick<PageSetup, 'barStylePreset'>,
) {
  return (
    barTypesAreChosen(previous.barStylePreset) &&
    !barTypesAreChosen(next.barStylePreset)
  );
}

// The changes that remove the glyph overrides of one list, not of its alternate
// lines.
function getOverrideRemovals(list: BarList): BarChange[] {
  return getOverrides(list).map(({ position, bar }) =>
    toBarChange(list, position, { ...bar, glyph: null }),
  );
}

/**
 * Removes the glyph overrides of a staff or passage, including its alternate
 * lines.
 */
export function dropOverrides(list: BarList) {
  applyBarChanges(withAlternateLines(list).flatMap(getOverrideRemovals));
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
 * The changes that keep the look of copied bars in a score in Bars Only (see
 * getBarsOnlyChanges), for a list and the alternate lines of its notes. A
 * passage has no start bar, so a bar that would move before its first element
 * stays after it.
 */
export function getCopiedBarChanges(
  list: BarList,
  previous: BarDrawingStyle,
  next: Pick<PageSetup, 'barHeight'>,
  { isPassage }: { isPassage: boolean },
): BarChange[] {
  return withAlternateLines(list).flatMap((line) =>
    getBarsOnlyChanges(line, previous, next, {
      hasStartBar: !isPassage || line !== list,
    }),
  );
}

/**
 * The changes that keep the look of a list's bars when the style changes to
 * Bars Only, which has no measures and draws each bar as its own type.
 *
 * - Each bar gets the type that the current style draws on one line, at the new
 *   bar height, or short if it is drawn above a neume or martyria. So a double
 *   stays double, and a subdivision drawn as a bar, because it shares a
 *   boundary with a measure edge (across a martyria, say), becomes one.
 * - A bar that the current style draws on the other side of an inline martyria
 *   moves there, because Bars Only draws each bar on its own side (see
 *   getPositionBesideMartyria). Bars that meet there merge.
 */
function getBarsOnlyChanges(
  list: BarList,
  previous: BarDrawingStyle,
  next: Pick<PageSetup, 'barHeight'>,
  { hasStartBar = true } = {},
): BarChange[] {
  const { barHeight } = next;
  const bars = getGlyphsOnOneLine(deriveList(list, previous), previous);
  const typeChanges = bars.flatMap(({ position, bar, glyph }) => {
    const isAbove =
      position.position === 'inside' ||
      isDrawnAboveMartyria(list.elements, position.index, previous);
    const typed = withType(bar, {
      glyph: withGlyphHeight(glyph, isAbove ? BarHeight.Half : barHeight),
      barHeight,
    });
    return typed.role === bar.role && typed.glyph === bar.glyph
      ? []
      : [{ position, bar: typed }];
  });

  // The bars after elements, keyed by index, once changed and moved.
  const barsAfter = new Map<number, Bar | null>();
  const inside: BarChange[] = [];
  for (const { position, bar } of typeChanges) {
    if (position.position === 'inside') {
      inside.push(toBarChange(list, position, bar));
    } else {
      barsAfter.set(position.index, bar);
    }
  }
  const getAfter = (index: number) => {
    const changed = barsAfter.get(index);
    return changed !== undefined ? changed : getBarAt(list, after(index));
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
