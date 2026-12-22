import { toRaw } from 'vue';

import type { Bar } from '@/models/Bar';
import {
  BarHeight,
  BarLineBreak,
  BarRole,
  barsArePrinted,
  barTypesAreChosen,
} from '@/models/Bar';
import { isInlineMartyria, isRightAlignedMartyria } from '@/models/Element';
import type { PageSetup } from '@/models/PageSetup';
import type { Score } from '@/models/Score';

import type { BarChange, BarList } from './BarEditing';
import {
  applyBarChanges,
  getBarAt,
  getBarLists,
  getBars,
  getMissingTypeChanges,
  isNote,
  mergeBars,
  toBarChange,
  withAlternateLines,
  withOnMartyria,
  withType,
} from './BarEditing';
import { getGlyphsOnOneLine, withGlyphHeight } from './BarGlyphs';
import { deriveList } from './BarPass';
import type { BarDrawingStyle } from './BarSlots';
import {
  canOpenWithBar,
  isDrawnAboveMartyria,
  placesBarsAtMartyria,
} from './BarSlots';
import type { BarStyle } from './MeasureDerivation';
import { after, subdivisionBarsAreAllowed } from './MeasureDerivation';

// The setting of a score in Bars Only that decides how its bars look.
type BarsOnlySettings = Pick<PageSetup, 'barLineBreak'>;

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
  next: Pick<PageSetup, 'barStylePreset'> & BarsOnlySettings,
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
  return getBars(list)
    .filter(({ bar }) => bar.glyph !== null)
    .map(({ position, bar }) =>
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
 * Whether a change of style is to Bars Only, so that each bar gets a type (see
 * getBarsOnlyChanges).
 */
export function startsChoosingBarTypes(
  previous: Pick<PageSetup, 'barStylePreset'>,
  next: Pick<PageSetup, 'barStylePreset'>,
) {
  return (
    barTypesAreChosen(next.barStylePreset) &&
    !barTypesAreChosen(previous.barStylePreset)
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
  next: BarsOnlySettings,
  { isPassage }: { isPassage: boolean },
): BarChange[] {
  return withAlternateLines(list).flatMap((line) =>
    getBarsOnlyChanges(line, previous, next, {
      isPassage: isPassage && line === list,
    }),
  );
}

/**
 * The changes that keep the look of a list's bars when the style changes to
 * Bars Only, which has no measures and draws each bar as its own type.
 *
 * - Each bar gets the type that the current style draws on one line, or a short
 *   one if it is drawn above a neume or martyria. So a double
 *   stays double, and a subdivision drawn as a bar, because it shares a
 *   boundary with a measure edge (across a martyria, say), becomes one.
 * - A bar that the current style draws on the other side of a martyria moves
 *   there, because Bars Only draws each bar on its own side, and one drawn
 *   above a martyria is marked as placed on it (see getPlaceInBarsOnly). Bars
 *   that meet there merge.
 * - Where bars are not printed, they have no look to keep: each stays where it
 *   is and gets a plain type.
 *
 * What follows a passage (`isPassage`) is unknown, and it has no start bar.
 */
function getBarsOnlyChanges(
  list: BarList,
  previous: BarDrawingStyle,
  next: BarsOnlySettings,
  { isPassage = false } = {},
): BarChange[] {
  if (!barsArePrinted(previous.barStylePreset)) {
    return getMissingTypeChanges(list, previous.barHeight);
  }
  const inside: BarChange[] = [];
  // The bars after elements, keyed by index, once changed and moved.
  const barsAfter = new Map<number, Bar | null>();
  const getAfter = (index: number) => {
    const changed = barsAfter.get(index);
    return changed !== undefined ? changed : getBarAt(list, after(index));
  };
  const moves: { from: number; to: number; bar: Bar }[] = [];

  for (const { position, bar, glyph } of getGlyphsOnOneLine(
    deriveList(list, previous),
    previous,
  )) {
    const { index } = position;
    const isInside = position.position === 'inside';
    const place = isInside
      ? { to: index, isAbove: true, onMartyria: false }
      : getPlaceInBarsOnly(list, index, previous, next, isPassage);
    const typed = withType(
      bar,
      place.isAbove ? withGlyphHeight(glyph, BarHeight.Half) : glyph,
    );
    // A bar that only starts a measure stays where it is.
    const changed = bar.startOnly
      ? typed
      : withOnMartyria(typed, place.onMartyria);
    if (!bar.startOnly && place.to !== index) {
      moves.push({ from: index, to: place.to, bar: changed });
    } else if (
      changed.role !== bar.role ||
      changed.glyph !== bar.glyph ||
      changed.onMartyria !== bar.onMartyria
    ) {
      if (isInside) {
        inside.push(toBarChange(list, position, changed));
      } else {
        barsAfter.set(index, changed);
      }
    }
  }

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

interface PlaceInBarsOnly {
  /** The element after which to store the bar. */
  to: number;
  /** Whether it is drawn at half height, above a martyria. */
  isAbove: boolean;
  /** See Bar.onMartyria. */
  onMartyria: boolean;
}

/**
 * Where Bars Only has to keep the bar after element `index` to draw it where
 * the current style, `previous`, does: a bar drawn above a martyria goes before
 * it, marked, and one drawn after it, after it.
 *
 * A right-aligned martyria ends its line, so a bar after it follows
 * BarLineBreak, and one before it is drawn only once. A bar moves across such a
 * martyria only if that neither loses nor adds a copy on the next line. If the
 * style does not place bars at the martyria, they stay where they are.
 */
function getPlaceInBarsOnly(
  { elements, startBar }: BarList,
  index: number,
  previous: BarDrawingStyle,
  next: BarsOnlySettings,
  isPassage: boolean,
): PlaceInBarsOnly {
  const isAbove = isDrawnAboveMartyria(elements, index, previous);
  const before = elements[index];
  const following = elements[index + 1];
  const opensLine = (position: number) =>
    isPassage && position >= elements.length
      ? true
      : canOpenWithBar(elements, position);
  const stay = (onMartyria: boolean): PlaceInBarsOnly => ({
    to: index,
    isAbove,
    onMartyria,
  });
  const goBefore = (): PlaceInBarsOnly =>
    index === 0 && isPassage
      ? stay(false)
      : { to: index - 1, isAbove: true, onMartyria: true };
  const goAfter = (): PlaceInBarsOnly => ({
    to: index + 1,
    isAbove: false,
    onMartyria: false,
  });

  if (isRightAlignedMartyria(before ?? null)) {
    // Its copy on the next line is not above the martyria.
    return placesBarsAtMartyria(before, previous) &&
      isAbove &&
      !isInlineMartyria(following) &&
      (previous.barLineBreak === BarLineBreak.End || !opensLine(index + 1))
      ? goBefore()
      : { ...stay(false), isAbove: isInlineMartyria(following) && isAbove };
  }
  if (isInlineMartyria(before)) {
    // Before the martyria, a bar after a right-aligned one is at a line break.
    return isAbove && !isRightAlignedMartyria(elements[index - 1] ?? null)
      ? goBefore()
      : stay(false);
  }
  if (isInlineMartyria(following)) {
    return isAbove ? stay(true) : goAfter();
  }
  if (placesBarsAtMartyria(following, previous)) {
    if (isAbove) {
      return stay(true);
    }
    const movesAlone =
      next.barLineBreak === BarLineBreak.End || !opensLine(index + 2);
    const merges =
      next.barLineBreak === BarLineBreak.Both && following.barAfter != null;
    return movesAlone || merges ? goAfter() : stay(false);
  }
  const bar = index < 0 ? startBar : before.barAfter;
  return stay(bar?.onMartyria ?? false);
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
