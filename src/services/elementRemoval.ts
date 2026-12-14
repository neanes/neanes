import type { ScoreElement } from '@/models/Element';

import type { BarList } from './BarEditing';
import { getBarChangesForRemoval } from './BarEditing';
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
 * getMeasureNumberMovesForRemoval). Compute before removing.
 */
export function getRemovalChanges(
  list: BarList,
  removed: readonly ScoreElement[],
  style: MeasureNumberStyle,
) {
  const removedSet = new Set(removed);
  return {
    bars: getBarChangesForRemoval(
      list,
      removedSet,
      measuresAreGrouped(style) ? getMarkedBarBeforeRun : undefined,
    ),
    numbers: getMeasureNumberMovesForRemoval(
      list.elements,
      removedSet,
      style,
    ).map((move) => ({ note: move.note, values: getNumberValues(move) })),
  };
}
