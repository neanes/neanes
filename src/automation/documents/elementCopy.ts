import { toRaw } from 'vue';

import { ElementType, type ScoreElement } from '@/models/Element';
import type { Footnote } from '@/models/Footnote';
import type { Score } from '@/models/Score';
import type { Workspace } from '@/models/Workspace';
import { getMartyriaEdgeBars, withOnMartyria } from '@/services/BarEditing';
import { pickBarStyle } from '@/services/BarPass';
import type { CopiedPassage } from '@/services/CopiedMeasures';
import {
  fitCopiedMeasures,
  getBroughtMartyriaBars,
} from '@/services/CopiedMeasures';
import { createBarChangeCommands } from '@/services/elementEditing';
import { getInsertionChanges } from '@/services/elementInsertion';
import {
  captureFootnotes,
  prepareFootnotePaste,
} from '@/services/FootnoteService';
import { CommandFactory } from '@/services/history/CommandService';
import { getCopiedMeasureBars } from '@/services/WholeMeasures';
import { collectClipboardInitialMartyriaStylesFromElements } from '@/utils/clipboardInitialMartyriaStyles';
import {
  collectClipboardParagraphStyleIdsFromElements,
  collectClipboardParagraphStylesFromElements,
} from '@/utils/clipboardParagraphStyles';
import {
  getScoreStyleAdditions,
  importClipboardStyles,
  rewriteClipboardElementStyleReferences,
} from '@/utils/clipboardStyles';
import { getModeKeys } from '@/utils/modeKeyStyleReferences';

import { elementPropertySchemas } from '../contracts/elementPropertySchemas';
import { childCollections } from './elementDiscovery';
import type { ElementEditPlan } from './elementEdits';

export interface ElementCopyRange {
  start: number;
  end?: number;
  index?: number;
  includeLyrics?: boolean;
}

function copyElement(
  source: ScoreElement,
  includeLyrics: boolean,
): ScoreElement {
  const copy = toRaw(source).clone({ includeLyrics });
  // Clipboard clones omit some persistent fields (including break state).
  // Copy readable stored fields too, but recalculate pitches in the new context.
  for (const key of Object.keys(
    elementPropertySchemas[source.elementType].shape,
  )) {
    if (
      !includeLyrics &&
      source.elementType === ElementType.Note &&
      (key.startsWith('lyrics') ||
        ['isHyphen', 'isMelisma', 'isMelismaStart'].includes(key))
    ) {
      continue;
    }
    if (
      !['scaleNotes', 'scaleNotesVirtual', 'footnoteReferences'].includes(key)
    ) {
      Reflect.set(copy, key, Reflect.get(source, key));
    }
  }
  for (const [key, children] of Object.entries(childCollections(source))) {
    Reflect.set(
      copy,
      key,
      children.map((child) => copyElement(child, includeLyrics)),
    );
  }
  return copy;
}

// Match editor paste semantics without using the clipboard or sharing objects.
export function planElementCopy(
  source: Workspace,
  destination: Workspace,
  range: ElementCopyRange,
): ElementEditPlan {
  const sourceElements = source.score.staff.elements;
  const destinationElements = destination.score.staff.elements;
  const end = range.end ?? sourceElements.length;
  const index = range.index ?? destinationElements.length;
  if (
    !Number.isInteger(range.start) ||
    !Number.isInteger(end) ||
    !Number.isInteger(index) ||
    range.start < 0 ||
    end < range.start ||
    end > sourceElements.length ||
    index < 0 ||
    index > destinationElements.length ||
    end - range.start > 1000
  ) {
    throw new Error('INVALID_ELEMENT_RANGE');
  }
  const elements = sourceElements.slice(range.start, end);
  const plan: ElementEditPlan = {
    commands: [],
    fontFamilies: [],
    updated: [],
    staffStructureChanged: elements.length > 0,
    created: [],
  };
  if (elements.length === 0) {
    return plan;
  }
  // Structural edits reassign authoritative staff lyrics during settlement.
  // Reject rather than silently replacing the copied passage's lyrics.
  if (destination.score.staff.lyrics.locked) {
    throw new Error('LYRICS_LOCKED');
  }
  const copies = elements.map((element) =>
    copyElement(element, range.includeLyrics ?? true),
  );
  // As in the editor, except that the last element always keeps the bar after
  // it, not only with whole measures.
  const { startBar, endBar } = getCopiedMeasureBars(
    toRaw(source.score.staff),
    range.start,
    end - 1,
    source.score.pageSetup,
  );
  // A martyria after it, on which that bar may have been placed, is not copied.
  const last = copies.at(-1)!;
  last.barAfter = withOnMartyria(endBar ?? last.barAfter, false);
  const passage: CopiedPassage = { elements: copies, startBar };
  const capturedFootnotes = fitCopiedMeasures(
    passage,
    captureFootnotes(source.score, elements),
    pickBarStyle(source.score.pageSetup),
    destination.score.pageSetup,
    { destination: destination.score.staff, index, beforeBar: false },
  );
  const footnotes = prepareFootnotePaste(copies, capturedFootnotes);
  const martyriaBars = getBroughtMartyriaBars(
    getMartyriaEdgeBars(source.score.staff, range.start, end - 1),
    source.score.pageSetup,
    destination.score.pageSetup,
  );
  const content = [
    ...copies,
    ...footnotes.flatMap((body) => body.staff.elements),
  ];
  const carriedInitialMartyriaStyles =
    collectClipboardInitialMartyriaStylesFromElements(
      content,
      source.score.initialMartyriaStyles,
    );
  const importedStyles = importClipboardStyles(
    {
      paragraphStyles: collectClipboardParagraphStylesFromElements(
        content,
        carriedInitialMartyriaStyles,
        source.score.paragraphStyles,
      ),
      paragraphStyleIds: collectClipboardParagraphStyleIdsFromElements(
        content,
        carriedInitialMartyriaStyles,
      ),
      initialMartyriaStyles: carriedInitialMartyriaStyles,
    },
    destination.score,
  );
  for (const copy of content) {
    rewriteClipboardElementStyleReferences(copy, importedStyles);
  }
  const fonts = new Set<string>();
  const collectFonts = (element: ScoreElement) => {
    for (const [key, value] of Object.entries(element)) {
      if (key.endsWith('FontFamily') || key === 'fontFamily') {
        if (typeof value === 'string') {
          fonts.add(value);
        }
      }
    }
    for (const modeKey of getModeKeys(element)) {
      for (const item of modeKey.content ?? []) {
        if (item.kind === 'text' && item.fontFamily !== undefined) {
          fonts.add(item.fontFamily);
        }
      }
    }
    for (const children of Object.values(childCollections(element))) {
      children.forEach(collectFonts);
    }
  };
  content.forEach(collectFonts);
  for (const style of importedStyles.styles.paragraphStyles) {
    if (style.overrides.fontFamily !== undefined) {
      fonts.add(style.overrides.fontFamily);
    }
  }
  plan.fontFamilies = [...fonts];
  const styleAdditions = getScoreStyleAdditions(
    destination.score,
    importedStyles.imported,
  );
  if (styleAdditions != null) {
    plan.commands.push(
      new CommandFactory<Score>().create('update-properties', {
        target: destination.score,
        newValues: styleAdditions,
      }),
    );
  }
  if (footnotes.length > 0) {
    plan.commands.push(
      new CommandFactory<Footnote>().create('add-to-collection', {
        collection: destination.score.footnotes,
        elements: footnotes,
      }),
    );
  }
  plan.commands.push(
    ...createBarChangeCommands(
      getInsertionChanges(
        destination.score.staff,
        index,
        copies,
        destination.score.pageSetup,
        {
          barBefore: martyriaBars?.before ?? null,
          startBar: passage.startBar,
          startBarFollowsFirst: passage.startBarFollowsFirst,
        },
      ),
    ),
    new CommandFactory<ScoreElement>().create('add-to-collection', {
      collection: destinationElements,
      elements: copies,
      insertAtIndex: index,
    }),
  );
  plan.created = copies.map((element) => ({ clientId: null, element }));
  return plan;
}
