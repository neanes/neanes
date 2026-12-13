import type { ScoreElement } from '@/models/Element';
import type { Footnote } from '@/models/Footnote';

import type { BarList, PlacedBar } from './BarEditing';
import { applyBarChanges, toBarChange } from './BarEditing';
import { cloneFootnote } from './FootnoteService';
import type { LegacyBarStyle } from './LegacyBars';
import {
  getClosingBars,
  getNumberedMeasureBars,
  getStartBars,
  pickBarStyle,
  storeClosingBar,
  withAlternateLines,
} from './LegacyBars';
import { after, compare } from './MeasureDerivation';
import {
  getHiddenNumberRemovals,
  numbersStartMeasures,
} from './MeasureNumbers';

/**
 * What a copied passage needs to keep its numbered measures in a score where
 * numbers do not start measures (see convertCopiedMeasures). The bars that
 * close them are not stored, and one can close a measure that starts before
 * the passage.
 */
export interface CopiedMeasures {
  /** The bar style it was copied from. */
  style: ReturnType<typeof pickBarStyle>;
  /** The closing bars inside it, by position in it. */
  closingBars: PlacedBar[];
}

/**
 * Records the numbered measures of the elements first..last of a list when
 * they are copied, or null where numbers do not start measures. `withEnd`
 * counts the bar after the last element as part of the passage.
 */
export function captureCopiedMeasures(
  list: BarList,
  first: number,
  last: number,
  style: LegacyBarStyle,
  withEnd: boolean,
): CopiedMeasures | null {
  if (!numbersStartMeasures(style)) {
    return null;
  }
  return {
    style: pickBarStyle(style),
    closingBars: getClosingBars(list, style)
      .filter(
        ({ position }) =>
          position.index >= first &&
          compare(position, after(last)) < (withEnd ? 1 : 0),
      )
      .map(({ position, bar }) => ({
        position: { ...position, index: position.index - first },
        bar,
      })),
  };
}

/**
 * Gives a copied passage the bars and numbers that a style change would (see
 * createBarStyleChangeCommands), before it goes into a score of the style
 * `next`: where numbers do not start measures there, the bars of numbered
 * measures are stored and hidden numbers go. Changes `elements`, and returns
 * the footnotes changed the same way.
 */
export function convertCopiedMeasures(
  elements: readonly ScoreElement[],
  footnotes: Footnote[],
  copied: CopiedMeasures | null,
  next: LegacyBarStyle,
): Footnote[] {
  if (copied === null || numbersStartMeasures(next)) {
    return footnotes;
  }
  const { style, closingBars } = copied;
  const bodies = footnotes.map((footnote) =>
    Object.assign(cloneFootnote(footnote), { id: footnote.id }),
  );
  const passage: BarList = { elements, startBar: null };
  const [, ...lines] = withAlternateLines(passage);
  const changes = [
    [
      passage,
      [
        ...closingBars.map((bar) => storeClosingBar(bar, next)),
        ...getStartBars(passage, style, next),
      ],
    ] as const,
    ...[
      ...lines,
      ...bodies.flatMap(({ staff }) => withAlternateLines(staff)),
    ].map((list) => [list, getNumberedMeasureBars(list, style, next)] as const),
  ].flatMap(([list, bars]) =>
    bars.map(({ position, bar }) => toBarChange(list, position, bar)),
  );
  applyBarChanges(changes);

  for (const list of [passage, ...bodies.map(({ staff }) => staff)]) {
    for (const { note } of getHiddenNumberRemovals(list, style, next)) {
      note.measureNumber = null;
      note.measureNumberOffsetX = null;
      note.measureNumberOffsetY = null;
    }
  }
  return bodies;
}
