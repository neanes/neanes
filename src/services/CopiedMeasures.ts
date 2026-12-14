import { measuresAreMarked } from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import type { Footnote } from '@/models/Footnote';

import type { BarList } from './BarEditing';
import { cloneFootnote } from './FootnoteService';
import type { LegacyBarStyle } from './LegacyBars';
import type { pickBarStyle } from './LegacyBars';
import { dropPartialMeasures } from './MarkedMeasures';
import type { MeasureNumberStyle } from './MeasureNumbers';
import {
  getHiddenNumberRemovals,
  numbersAreHidden,
  numbersStartMeasures,
} from './MeasureNumbers';
import { fitPastedMeasures } from './NumberedMeasures';

/** The bar style a passage was copied from. */
export type CopiedStyle = ReturnType<typeof pickBarStyle>;

// Removes the numbers that were hidden in `previous` and that `next` would
// draw, as a style change does (see createBarStyleChangeCommands).
function dropHiddenNumbers(
  list: BarList,
  previous: MeasureNumberStyle,
  next: LegacyBarStyle,
) {
  for (const { note } of getHiddenNumberRemovals(list, previous, next)) {
    note.measureNumber = null;
    note.measureNumberOffsetX = null;
    note.measureNumberOffsetY = null;
  }
}

/**
 * Makes the bars and numbers of a copied passage fit the score of the style
 * `next` that it is about to be pasted into: into `destination` at `index`,
 * before the bar there if `beforeBar`. Changes `elements`, and returns the
 * footnotes changed the same way.
 */
export function fitCopiedMeasures(
  elements: readonly ScoreElement[],
  footnotes: Footnote[],
  previous: CopiedStyle | null,
  next: LegacyBarStyle,
  {
    destination,
    index,
    beforeBar,
  }: { destination: BarList; index: number; beforeBar: boolean },
): Footnote[] {
  let bodies = footnotes;
  if (
    previous !== null &&
    numbersAreHidden(previous) &&
    !numbersStartMeasures(next)
  ) {
    bodies = footnotes.map((footnote) =>
      Object.assign(cloneFootnote(footnote), { id: footnote.id }),
    );
    for (const list of [
      { elements, startBar: null },
      ...bodies.map(({ staff }) => staff),
    ]) {
      dropHiddenNumbers(list, previous, next);
    }
  }
  if (measuresAreMarked(next.barStylePreset)) {
    dropPartialMeasures(elements, destination, index, beforeBar);
  } else if (numbersStartMeasures(next)) {
    fitPastedMeasures(elements, destination, index, beforeBar);
  }
  return bodies;
}
