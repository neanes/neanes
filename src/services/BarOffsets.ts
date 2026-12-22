import { toRaw } from 'vue';

import type { Bar } from '@/models/Bar';
import { barTypesAreChosen } from '@/models/Bar';
import type { NoteElement, ScoreElement } from '@/models/Element';
import { isInlineMartyria } from '@/models/Element';
import type { PageSetup } from '@/models/PageSetup';

import type { BarChange, BarList, PlacedBar } from './BarEditing';
import { getBarAt, isNote, toBarChange, visibleBar } from './BarEditing';
import type { BeatBoundary } from './BeatCounting';

// The offsets of the bars beside a neume, which the neume positioning dialog
// edits. They are stored on the bars, and only neumes draw them.

/** The offsets of a neume's left and right bars, as its drawn slots name them. */
export type NoteBarOffsets = Pick<
  NoteElement,
  | 'measureBarLeftOffsetX'
  | 'measureBarLeftOffsetY'
  | 'measureBarRightOffsetX'
  | 'measureBarRightOffsetY'
>;

/** The bars beside a neume whose offsets it can edit; null for none. */
export interface NoteBars {
  left: PlacedBar | null;
  right: PlacedBar | null;
}

/**
 * Whether the bar after element `index` is drawn on that neume instead of on
 * the inline martyria after it, because the user moved it (Bars Only): a
 * martyria draws its bars without offsets. A bar placed on the martyria (see
 * Bar.onMartyria) stays there.
 */
export function staysOnNoteForOffset(
  elements: readonly ScoreElement[],
  index: number,
  bar: Bar,
) {
  return (
    !bar.onMartyria &&
    (Boolean(bar.offsetX) || Boolean(bar.offsetY)) &&
    isNote(elements[index]) &&
    isInlineMartyria(elements[index + 1])
  );
}

/**
 * The bars whose offsets the user edits on a neume, from the last layout: the
 * ones it draws and, if it draws none on the right, the bar after it. That one
 * is drawn by the next neume, or by an inline martyria until it has an offset
 * (see staysOnNoteForOffset).
 */
export function getNoteBars(
  barList: BarList,
  note: NoteElement,
  { barStylePreset }: Pick<PageSetup, 'barStylePreset'>,
): NoteBars {
  const list = toRaw(barList);
  const elements = toRaw(list.elements);
  const { measureBarLeftSource, measureBarRightSource } = toRaw(note);
  const index = elements.findIndex((element) => toRaw(element) === toRaw(note));

  const place = (position: BeatBoundary): PlacedBar | null => {
    const bar = visibleBar(getBarAt(list, position));
    return bar === null ? null : { position, bar };
  };
  // A neume draws the bar inside it, or one just before or after it. With bars
  // after martyriae, the one before it can be on the far side of a martyria.
  const nearby: BeatBoundary[] = [
    { index, position: 'inside' },
    { index, position: 'after' },
    { index: index - 1, position: 'after' },
    ...(index > 0 ? [{ index: index - 2, position: 'after' } as const] : []),
  ];
  const find = (source: Bar | null) =>
    source === null
      ? null
      : (nearby
          .map(place)
          .find((placed) => toRaw(placed?.bar) === toRaw(source)) ?? null);

  const next = elements[index + 1];
  const after = place({ index, position: 'after' });
  const canMoveAfter =
    isNote(next) ||
    (barTypesAreChosen(barStylePreset) &&
      isInlineMartyria(next) &&
      after?.bar.onMartyria === false);
  return {
    left: find(measureBarLeftSource),
    right: find(measureBarRightSource) ?? (canMoveAfter ? after : null),
  };
}

/** The changes that give the bars beside a neume new offsets. */
export function getBarOffsetChanges(
  list: BarList,
  { left, right }: NoteBars,
  offsets: NoteBarOffsets,
): BarChange[] {
  const change = (
    placed: PlacedBar | null,
    x: number | null,
    y: number | null,
  ) => {
    if (placed === null) {
      return [];
    }
    const { bar, position } = placed;
    const offsetX = x || null;
    const offsetY = y || null;
    return offsetX === (bar.offsetX || null) &&
      offsetY === (bar.offsetY || null)
      ? []
      : [toBarChange(list, position, { ...bar, offsetX, offsetY })];
  };
  return [
    ...change(
      left,
      offsets.measureBarLeftOffsetX,
      offsets.measureBarLeftOffsetY,
    ),
    ...change(
      right,
      offsets.measureBarRightOffsetX,
      offsets.measureBarRightOffsetY,
    ),
  ];
}
