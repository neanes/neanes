import { barTypesAreChosen } from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';

import type { BarList } from './BarEditing';
import { getBarBeforeCutRun, getBarChangesForRemoval } from './BarEditing';
import { getMarkedBarBeforeRun } from './MarkedMeasures';
import { measuresAreGrouped } from './MeasureDerivation';
import type { MeasureNumberStyle } from './MeasureNumbers';
import {
  getMeasureNumberMovesForRemoval,
  getNumberValues,
} from './MeasureNumbers';

/**
 * What removing elements does to bars and typed measure numbers: bars stay
 * in place (see getBarChangesForRemoval and, for marked measures,
 * getMarkedBarBeforeRun) and a typed number moves to the next neume (see
 * getMeasureNumberMovesForRemoval). With `isCut`, the bars of a martyria go
 * with it in Bars Only (see getMartyriaEdgeBars). Compute before removing.
 */
export function getRemovalChanges(
  list: BarList,
  removed: readonly ScoreElement[],
  style: MeasureNumberStyle,
  { isCut = false } = {},
) {
  const removedSet = new Set(removed);
  return {
    bars: getBarChangesForRemoval(
      list,
      removedSet,
      measuresAreGrouped(style)
        ? getMarkedBarBeforeRun
        : isCut && barTypesAreChosen(style.barStylePreset)
          ? getBarBeforeCutRun
          : undefined,
    ),
    numbers: getMeasureNumberMovesForRemoval(
      list.elements,
      removedSet,
      style,
    ).map((move) => ({ note: move.note, values: getNumberValues(move) })),
  };
}
