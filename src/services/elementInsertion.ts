import { measuresAreMarked } from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';

import type { BarChange, BarList } from './BarEditing';
import { getBarChangesForInsertion } from './BarEditing';
import type { MeasureNumberStyle } from './MeasureNumbers';
import { numbersStartMeasures } from './MeasureNumbers';
import { getNumberedInsertionChanges } from './NumberedMeasures';

/**
 * The bars that elements inserted at `index` move (see
 * getBarChangesForInsertion and, where numbers start measures,
 * getNumberedInsertionChanges). They go after the bar before them, or before
 * it if `beforeBar`. Compute before inserting.
 */
export function getInsertionChanges(
  list: BarList,
  index: number,
  inserted: readonly ScoreElement[],
  style: MeasureNumberStyle,
  beforeBar = false,
): BarChange[] {
  return numbersStartMeasures(style)
    ? getNumberedInsertionChanges(list, index, inserted, beforeBar)
    : getBarChangesForInsertion(list, index, inserted, {
        insideMeasure: beforeBar,
        merges: measuresAreMarked(style.barStylePreset),
      });
}
