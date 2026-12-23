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
  withHiddenStart,
  withOnMartyria,
} from './BarEditing';
import type { BarGlyphStyle } from './BarGlyphs';
import type { BeatBoundary } from './BeatCounting';
import { BarChangeSet } from './MarkedMeasures';
import { after, findFirstNote } from './MeasureDerivation';
import type { MeasureNumberChange, MeasureNumberStyle } from './MeasureNumbers';
import { numbersStartMeasures } from './MeasureNumbers';
import { needsStartBar } from './WholeMeasures';

const inside = (index: number): BeatBoundary => ({ index, position: 'inside' });

/**
 * What pasting elements over those from `index` on does to bars and typed
 * measure numbers. Compute before pasting.
 *
 * - The pasted bars replace those between and inside the elements pasted over.
 *   The bars before the first and after the last stay, unless they are a
 *   martyria's own (see below) or the passage brings one after its last.
 * - From Bars Only to Bars Only, `barBefore` is the bar that a martyria at the
 *   start of the passage brings, or null (see getMartyriaEdgeBars). There, a
 *   martyria pasted over another replaces its bars too, also with none, but
 *   not the bars of its neighbors, with which its own merge.
 * - `startBar` is the bar that pasted measures bring for before the first, used
 *   only if there is none (see needsStartBar). With `startBarFollowsFirst`, it
 *   goes after the first instead (see CopiedPassage).
 * - A bar placed on a martyria loses its marker when a neume replaces the
 *   martyria.
 * - Where numbers start measures (see numbersStartMeasures), pasted measures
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
  style: MeasureNumberStyle & BarGlyphStyle,
  {
    barBefore,
    startBar = null,
    startBarFollowsFirst = false,
  }: {
    barBefore?: Bar | null;
    startBar?: Bar | null;
    startBarFollowsFirst?: boolean;
  } = {},
): { bars: BarChange[]; numbers: MeasureNumberChange[] } {
  const { elements } = list;
  const numbered = numbersStartMeasures(style);
  const keepsMeasures =
    numbered &&
    !pasted.some(
      (element) =>
        element.barAfter !== null ||
        (isNote(element) &&
          (element.barInside !== null || element.measureNumber !== null)),
    );
  const end = Math.min(index + pasted.length, elements.length);
  const changes = new BarChangeSet(list);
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

  if (numbered && !keepsMeasures) {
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
      if (keepsMeasures || (!numbered && i === index)) {
        const before = after(i - 1);
        put(before, mergeBars(getBarAt(list, before), old.barInside));
      }
    }
    if (keepsMeasures) {
      if (isNote(old) && isNote(element)) {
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
  if (barBefore != null) {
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

  if (
    startBar !== null &&
    needsStartBar(list, index, style, (position) => changes.get(position))
  ) {
    if (!startBarFollowsFirst) {
      put(first, withHiddenStart(changes.get(first), startBar));
    } else if (index < end) {
      put(after(index), startBar);
    } else {
      pasted[0].barAfter = startBar;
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
