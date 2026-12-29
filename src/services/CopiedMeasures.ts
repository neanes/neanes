import { barTypesAreChosen, cloneBar } from '@/models/Bar';
import type { NoteElement } from '@/models/Element';
import type { Footnote } from '@/models/Footnote';
import type { NeumeCombination } from '@/models/NeumeCommonCombinations';
import { getNeumeCombinationEdgeBars } from '@/models/NeumeCommonCombinations';
import type { PageSetup } from '@/models/PageSetup';

import type { BarList, MartyriaEdgeBars } from './BarEditing';
import { applyBarChanges } from './BarEditing';
import type { pickBarStyle } from './BarPass';
import { applyBarSlots, pickStyleWithoutAutomaticNumbers } from './BarPass';
import { completeBars } from './BarSettlement';
import type { BarDrawingStyle } from './BarSlots';
import {
  dropOverrides,
  dropSubdivisions,
  getCopiedBarChanges,
  startsChoosingBarTypes,
  stopsChoosingBarTypes,
} from './BarStyleChanges';
import { cloneFootnote } from './FootnoteService';
import { subdivisionBarsAreAllowed } from './MeasureDerivation';
import {
  getNumberChangesForPaste,
  getNumberValues,
  numbersStartMeasures,
  pasteChangesNumbers,
} from './MeasureNumbers';
import { fitPastedMeasures } from './NumberedMeasures';
import { takeStartBarAbove } from './WholeMeasures';

/** The bar style a passage was copied from. */
export type CopiedStyle = ReturnType<typeof pickBarStyle>;

/** A copied passage and the bar that goes before it (see needsStartBar). */
export interface CopiedPassage extends BarList {
  /**
   * Whether the start bar goes after the first element, a martyria, instead:
   * where the style it came from drew it.
   */
  startBarFollowsFirst?: boolean;
}

/**
 * Copies of the edge bars that belong to a martyria in a copied passage (see
 * getMartyriaEdgeBars), or null if it brings none: they go only from Manual
 * to Manual, as the other styles decide what is drawn beside a martyria.
 * The edge bars of a neume combination go with it in the same way.
 * Each paste gets bars of its own, as the editor tells bars apart by identity.
 */
export function getBroughtMartyriaBars(
  edges: MartyriaEdgeBars | null,
  previous: Pick<PageSetup, 'barStylePreset'> | null,
  next: Pick<PageSetup, 'barStylePreset'>,
): MartyriaEdgeBars | null {
  return edges !== null &&
    previous !== null &&
    barTypesAreChosen(previous.barStylePreset) &&
    barTypesAreChosen(next.barStylePreset)
    ? { before: cloneBar(edges.before), after: cloneBar(edges.after) }
    : null;
}

// Makes the bars and numbers of a copied passage, if any, and footnotes fit
// the style `next`, as with a style change (see createBarStyleChangeCommands).
// Changes `passage`, and returns the footnotes changed the same way.
function fitCopiedBars(
  passage: CopiedPassage | null,
  footnotes: Footnote[],
  previous: CopiedStyle | null,
  next: BarDrawingStyle,
): Footnote[] {
  const convertToManual =
    previous !== null && startsChoosingBarTypes(previous, next);
  const dropsOverrides =
    previous !== null && stopsChoosingBarTypes(previous, next);
  const changesNumbers =
    previous !== null && pasteChangesNumbers(previous, next);
  // A passage from a style without subdivisions has none to drop.
  const dropsSubdivisions =
    previous !== null &&
    subdivisionBarsAreAllowed(previous) &&
    !subdivisionBarsAreAllowed(next);
  if (
    !convertToManual &&
    !dropsOverrides &&
    !changesNumbers &&
    !dropsSubdivisions
  ) {
    if (passage !== null) {
      takeStartBarAbove(passage);
    }
    return footnotes;
  }
  const bodies = footnotes.map((footnote) =>
    Object.assign(cloneFootnote(footnote), { id: footnote.id }),
  );
  const lists = bodies.map(({ staff }): BarList => staff);
  for (const list of passage === null ? lists : [passage, ...lists]) {
    const numberChanges = changesNumbers
      ? getNumberChangesForPaste(list, previous, next)
      : [];
    // The bar above the first neume divides its beats, so the numbers are
    // counted with it. It stays where numbers start measures, as the number on
    // that neume starts one there.
    if (list === passage && !numbersStartMeasures(next)) {
      takeStartBarAbove(passage);
    }
    const startBar = list.startBar;
    const barChanges = convertToManual
      ? getCopiedBarChanges(list, previous, next, {
          isPassage: list === passage,
        })
      : [];
    for (const change of numberChanges) {
      Object.assign(change.note, getNumberValues(change));
    }
    applyBarChanges(barChanges);
    if (list === passage && startBar !== null && passage.startBar === null) {
      // It moved after the martyria, but is only used if it is needed.
      const [first] = passage.elements;
      passage.startBar = first.barAfter;
      passage.startBarFollowsFirst = true;
      first.barAfter = null;
    }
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
 * before the bar there if `beforeBar`. The start bar of the passage is the one
 * that goes with it (see CopiedPassage). Changes `passage`, and returns the
 * footnotes changed the same way.
 */
export function fitCopiedMeasures(
  passage: CopiedPassage,
  footnotes: Footnote[],
  previous: CopiedStyle | null,
  next: BarDrawingStyle,
  {
    destination,
    index,
    beforeBar,
  }: { destination: BarList; index: number; beforeBar: boolean },
): Footnote[] {
  const bodies = fitCopiedBars(passage, footnotes, previous, next);
  if (numbersStartMeasures(next)) {
    // The numbers place the bars.
    passage.startBar = null;
    fitPastedMeasures(passage.elements, destination, index, beforeBar);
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

/**
 * Copies of the neumes of a combination, with the bars and numbers that pasting
 * it into an empty score of the style `next` gives them. Automatic numbers are
 * left out, as they are not part of a combination.
 */
export function getCombinationPreview(
  combination: Pick<NeumeCombination, 'elements' | 'startBar' | 'barStyle'>,
  next: BarDrawingStyle,
): NoteElement[] {
  const previous = combination.barStyle ?? null;
  const notes = combination.elements.map((note) => note.clone());
  fitCopiedMeasures({ elements: notes, startBar: null }, [], previous, next, {
    destination: { elements: [], startBar: null },
    index: 0,
    beforeBar: false,
  });
  const edges = getBroughtMartyriaBars(
    getNeumeCombinationEdgeBars(combination),
    previous,
    next,
  );
  const list: BarList = { elements: notes, startBar: edges?.before ?? null };
  completeBars(list, next);
  applyBarSlots(
    notes,
    pickStyleWithoutAutomaticNumbers(next),
    undefined,
    list.startBar,
  );
  return notes;
}
