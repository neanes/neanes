import { measuresAreMarked } from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import type { Footnote } from '@/models/Footnote';

import type { BarList } from './BarEditing';
import { applyBarChanges } from './BarEditing';
import type { pickBarStyle } from './BarPass';
import type { BarDrawingStyle } from './BarSlots';
import {
  dropOverrides,
  dropSubdivisions,
  getCopiedBarChanges,
  startsChoosingBarTypes,
  stopsChoosingBarTypes,
} from './BarStyleChanges';
import { cloneFootnote } from './FootnoteService';
import { dropPartialMeasures } from './MarkedMeasures';
import { subdivisionBarsAreAllowed } from './MeasureDerivation';
import {
  getNumberChangesForStyle,
  getNumberValues,
  numbersStartMeasures,
  styleChangesNumbers,
} from './MeasureNumbers';
import { fitPastedMeasures } from './NumberedMeasures';

/** The bar style a passage was copied from. */
export type CopiedStyle = ReturnType<typeof pickBarStyle>;

// Makes the bars and numbers of a copied passage, if any, and footnotes fit
// the style `next`, as with a style change (see createBarStyleChangeCommands).
// Changes `passage`, and returns the footnotes changed the same way.
function fitCopiedBars(
  passage: BarList | null,
  footnotes: Footnote[],
  previous: CopiedStyle | null,
  next: BarDrawingStyle,
): Footnote[] {
  const convertToBarsOnly =
    previous !== null && startsChoosingBarTypes(previous, next);
  const dropsOverrides =
    previous !== null && stopsChoosingBarTypes(previous, next);
  const changesNumbers =
    previous !== null && styleChangesNumbers(previous, next);
  // A passage from a style without subdivisions has none to drop.
  const dropsSubdivisions =
    previous !== null &&
    subdivisionBarsAreAllowed(previous) &&
    !subdivisionBarsAreAllowed(next);
  if (
    !convertToBarsOnly &&
    !dropsOverrides &&
    !changesNumbers &&
    !dropsSubdivisions
  ) {
    return footnotes;
  }
  const bodies = footnotes.map((footnote) =>
    Object.assign(cloneFootnote(footnote), { id: footnote.id }),
  );
  const lists = bodies.map(({ staff }): BarList => staff);
  for (const list of passage === null ? lists : [passage, ...lists]) {
    const numberChanges = changesNumbers
      ? getNumberChangesForStyle(list, previous, next)
      : [];
    const barChanges = convertToBarsOnly
      ? getCopiedBarChanges(list, previous, next, {
          isPassage: list === passage,
        })
      : [];
    for (const change of numberChanges) {
      Object.assign(change.note, getNumberValues(change));
    }
    applyBarChanges(barChanges);
    if (dropsOverrides) {
      dropOverrides(list);
    }
    if (dropsSubdivisions) {
      dropSubdivisions(list);
    }
  }
  return bodies;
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
  next: BarDrawingStyle,
  {
    destination,
    index,
    beforeBar,
  }: { destination: BarList; index: number; beforeBar: boolean },
): Footnote[] {
  const bodies = fitCopiedBars(
    { elements: [...elements], startBar: null },
    footnotes,
    previous,
    next,
  );
  if (measuresAreMarked(next.barStylePreset)) {
    dropPartialMeasures(elements, destination, index, beforeBar);
  } else if (numbersStartMeasures(next)) {
    fitPastedMeasures(elements, destination, index, beforeBar);
  }
  return bodies;
}

/**
 * Makes the bars and numbers of a footnote copied on its own fit the style
 * `next`, as fitCopiedMeasures does for the footnotes of a passage. Returns
 * the footnote changed, without changing the original.
 */
export function fitCopiedFootnote(
  footnote: Footnote,
  previous: CopiedStyle | null,
  next: BarDrawingStyle,
): Footnote {
  return fitCopiedBars(null, [footnote], previous, next)[0];
}
