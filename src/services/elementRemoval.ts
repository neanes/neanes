import { measuresAreMarked } from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';

import type { BarList } from './BarEditing';
import { getBarChangesForRemoval } from './BarEditing';
import { getMarkedBarBeforeRun } from './MarkedMeasures';
import type { MeasureNumberStyle } from './MeasureNumbers';
import {
  getMeasureNumberMovesForRemoval,
  numbersStartMeasures,
} from './MeasureNumbers';

/**
 * What removing elements does to bars and typed measure numbers: bars stay
 * in place (see getBarChangesForRemoval and, for marked measures,
 * getMarkedBarBeforeRun) and a typed number moves to the next neume (see getMeasureNumberMovesForRemoval). Compute before removing.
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
      measuresAreMarked(style.barStylePreset) || numbersStartMeasures(style)
        ? getMarkedBarBeforeRun
        : undefined,
    ),
    numbers: getMeasureNumberMovesForRemoval(
      list.elements,
      removedSet,
      style,
    ).map((move) => ({
      note: move.note,
      values: {
        measureNumber: move.measureNumber,
        measureNumberOffsetX: move.offsetX,
        measureNumberOffsetY: move.offsetY,
      },
    })),
  };
}
