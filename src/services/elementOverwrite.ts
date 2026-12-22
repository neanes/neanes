import type { Bar } from '@/models/Bar';
import type { NoteElement, ScoreElement } from '@/models/Element';
import { shallowEquals } from '@/utils/shallowEquals';

import type { BarChange, BarList } from './BarEditing';
import {
  getBarAt,
  hasSplitPoint,
  isMartyria,
  isNote,
  mergeBars,
  withOnMartyria,
} from './BarEditing';
import type { BeatBoundary } from './BeatCounting';
import { BarChangeSet } from './MarkedMeasures';
import { after, findFirstNote, measuresAreGrouped } from './MeasureDerivation';
import type { MeasureNumberChange, MeasureNumberStyle } from './MeasureNumbers';
import { numbersStartMeasures } from './MeasureNumbers';

const inside = (index: number): BeatBoundary => ({ index, position: 'inside' });

/**
 * What pasting elements over those from `index` on does to bars and typed
 * measure numbers. Compute before pasting.
 *
 * - The pasted bars replace those between and inside the elements pasted over.
 *   The bars before the first and after the last stay, unless they are a
 *   martyria's own (see below).
 * - From Bars Only to Bars Only, `barBefore` is the bar that a martyria at the
 *   start of the passage brings, or null (see getMartyriaEdgeBars). There, a
 *   martyria pasted over another replaces its bars too, also with none, but
 *   not the bars of its neighbors, with which its own merge.
 * - A bar placed on a martyria loses its marker when a neume replaces the
 *   martyria.
 * - Where measures are grouped (see measuresAreGrouped), pasted measures
 *   replace every measure they touch. A passage without any changes only the
 *   neumes: the measures stay, with their numbers.
 * - A bar inside a neume whose replacement has no split point goes before it,
 *   unless pasted bars replace it.
 *
 * An element of another type takes the place of the old one, so `pasted` gets
 * the bars there directly.
 */
export function getOverwriteChanges(
  list: BarList,
  index: number,
  pasted: readonly ScoreElement[],
  style: MeasureNumberStyle,
  barBefore?: Bar | null,
): { bars: BarChange[]; numbers: MeasureNumberChange[] } {
  const { elements } = list;
  const numbered = numbersStartMeasures(style);
  const grouped = measuresAreGrouped(style);
  const keepsMeasures =
    grouped &&
    !pasted.some(
      (element) =>
        element.barAfter !== null ||
        (isNote(element) &&
          (element.barInside !== null ||
            (numbered && element.measureNumber !== null))),
    );
  const end = Math.min(index + pasted.length, elements.length);
  const changes = new BarChangeSet(list, numbered);
  const numbers: MeasureNumberChange[] = [];
  // Whether a pasted martyria says which bars it has, rather than leaving them
  // to the style it came from or goes to.
  const bringsBars = barBefore !== undefined;
  const put = (position: BeatBoundary, bar: Bar | null) => {
    const existing = getBarAt(list, position);
    changes.set(
      position,
      existing !== null && bar !== null && shallowEquals(existing, bar)
        ? existing
        : bar,
    );
  };

  if (grouped && !keepsMeasures) {
    for (const measure of changes.removeMeasuresBetween(
      after(index - 1),
      after(end - 1),
    )) {
      const first = findFirstNote(elements, measure);
      if (first !== null && (first < index || first >= end)) {
        const note = elements[first] as NoteElement;
        if (note.measureNumber !== null) {
          numbers.push({ note, measureNumber: null });
        }
      }
    }
  }

  for (let i = index; i < end; i++) {
    const old = elements[i];
    const element = pasted[i - index];
    if (isNote(old) && old.barInside !== null && !hasSplitPoint(element)) {
      changes.set(inside(i), null);
      if (keepsMeasures || (!grouped && i === index)) {
        const before = after(i - 1);
        put(before, mergeBars(getBarAt(list, before), old.barInside));
      }
    }
    if (keepsMeasures) {
      if (numbered && isNote(old) && isNote(element)) {
        element.measureNumber = old.measureNumber;
        element.measureNumberOffsetX = old.measureNumberOffsetX;
        element.measureNumberOffsetY = old.measureNumberOffsetY;
      }
      continue;
    }
    if (isNote(old) && hasSplitPoint(element)) {
      put(inside(i), element.barInside);
    }
    const replacesOwnBar =
      bringsBars &&
      isMartyria(old) &&
      isMartyria(element) &&
      old.barAfter?.onMartyria === false;
    if (
      i - index < pasted.length - 1 ||
      element.barAfter !== null ||
      replacesOwnBar
    ) {
      put(after(i), element.barAfter);
    }
  }

  const first = after(index - 1);
  const existing = changes.get(first);
  if (bringsBars && barBefore !== null) {
    put(
      first,
      existing?.onMartyria ? barBefore : mergeBars(existing, barBefore),
    );
  } else if (existing?.onMartyria) {
    if (!isMartyria(pasted[0])) {
      put(first, withOnMartyria(existing, false));
    } else if (bringsBars) {
      put(first, null);
    }
  }

  const bars = changes.toBarChanges();
  const replacements = new Map<ScoreElement, ScoreElement>();
  for (let i = index; i < end; i++) {
    const element = pasted[i - index];
    if (elements[i].elementType !== element.elementType) {
      replacements.set(elements[i], element);
      element.barAfter = elements[i].barAfter;
    }
  }
  return {
    bars: bars.filter((change) => {
      const replacement =
        change.key === 'startBar'
          ? undefined
          : replacements.get(change.element);
      if (replacement !== undefined && change.key === 'barAfter') {
        replacement.barAfter = change.value;
      }
      return replacement === undefined;
    }),
    numbers,
  };
}
