import type { Bar } from '@/models/Bar';
import { measuresAreMarked } from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';

import type { BarChange, BarList } from './BarEditing';
import { getBarChangesForInsertion, withInsertionMarkers } from './BarEditing';
import type { MeasureNumberStyle } from './MeasureNumbers';
import { numbersStartMeasures } from './MeasureNumbers';
import { getNumberedInsertionChanges } from './NumberedMeasures';

/**
 * The bars that elements inserted at `index` move (see
 * getBarChangesForInsertion and, where numbers start measures,
 * getNumberedInsertionChanges). They go after the bar before them, or before
 * it if `beforeBar`. With `keepsStartBar`, they go after the start bar, which
 * stays. `barBefore` is a bar that a pasted martyria brings, which goes before
 * the elements (see getMartyriaEdgeBars). Compute before inserting.
 */
export function getInsertionChanges(
  list: BarList,
  index: number,
  inserted: readonly ScoreElement[],
  style: MeasureNumberStyle,
  {
    beforeBar = false,
    keepsStartBar = false,
    barBefore = null,
  }: {
    beforeBar?: boolean;
    keepsStartBar?: boolean;
    barBefore?: Bar | null;
  } = {},
): BarChange[] {
  let changes: BarChange[];
  if (keepsStartBar) {
    changes = [];
  } else if (numbersStartMeasures(style)) {
    changes = getNumberedInsertionChanges(list, index, inserted, beforeBar);
  } else {
    changes = getBarChangesForInsertion(list, index, inserted, {
      insideMeasure: beforeBar,
      merges: measuresAreMarked(style.barStylePreset),
    });
  }
  return withInsertionMarkers(list, index, inserted, changes, barBefore);
}
