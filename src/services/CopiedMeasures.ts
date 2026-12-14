import { measuresAreMarked } from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import type { Footnote } from '@/models/Footnote';

import type { BarList } from './BarEditing';
import { applyBarChanges } from './BarEditing';
import { cloneFootnote } from './FootnoteService';
import type { LegacyBarStyle } from './LegacyBars';
import type { pickBarStyle } from './LegacyBars';
import { getCopiedBarChanges, startsChoosingBarTypes } from './LegacyBars';
import { dropPartialMeasures } from './MarkedMeasures';
import {
  getNumberChangesForStyle,
  getNumberValues,
  numbersStartMeasures,
  styleChangesNumbers,
} from './MeasureNumbers';
import { fitPastedMeasures } from './NumberedMeasures';

/** The bar style a passage was copied from. */
export type CopiedStyle = ReturnType<typeof pickBarStyle>;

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
  // The numbers and bars change as with a style change (see
  // createBarStyleChangeCommands).
  const changesBars =
    previous !== null && startsChoosingBarTypes(previous, next);
  if (
    previous !== null &&
    (changesBars || styleChangesNumbers(previous, next))
  ) {
    bodies = footnotes.map((footnote) =>
      Object.assign(cloneFootnote(footnote), { id: footnote.id }),
    );
    const passage: BarList = { elements: [...elements], startBar: null };
    for (const list of [passage, ...bodies.map(({ staff }) => staff)]) {
      const numberChanges = getNumberChangesForStyle(list, previous, next);
      const barChanges = changesBars
        ? getCopiedBarChanges(list, previous, next, {
            isPassage: list === passage,
          })
        : [];
      for (const change of numberChanges) {
        Object.assign(change.note, getNumberValues(change));
      }
      applyBarChanges(barChanges);
    }
  }
  if (measuresAreMarked(next.barStylePreset)) {
    dropPartialMeasures(elements, destination, index, beforeBar);
  } else if (numbersStartMeasures(next)) {
    fitPastedMeasures(elements, destination, index, beforeBar);
  }
  return bodies;
}
