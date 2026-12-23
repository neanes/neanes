import type { Bar } from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';

import type { BarChange, BarList } from './BarEditing';
import {
  changesBarBefore,
  getBarAt,
  getBarChangesForInsertion,
  toBarChange,
  withInsertionMarkers,
} from './BarEditing';
import type { BarGlyphStyle } from './BarGlyphs';
import { after } from './MeasureDerivation';
import type { MeasureNumberStyle } from './MeasureNumbers';
import { numbersStartMeasures } from './MeasureNumbers';
import { getNumberedInsertionChanges } from './NumberedMeasures';
import { needsStartBar } from './WholeMeasures';

/**
 * The bars that elements inserted at `index` move (see
 * getBarChangesForInsertion and, where numbers start measures,
 * getNumberedInsertionChanges). They go after the bar before them, or before
 * it if `beforeBar`. With `keepsStartBar`, they go after the start bar, which
 * stays. `barBefore` is a bar that a pasted martyria brings, which goes before
 * the elements (see getMartyriaEdgeBars). `startBar` is the one that pasted
 * measures bring: they go after the bar before them, and it is used only if
 * there is none (see needsStartBar). Compute before inserting.
 */
export function getInsertionChanges(
  list: BarList,
  index: number,
  inserted: readonly ScoreElement[],
  style: MeasureNumberStyle & BarGlyphStyle,
  {
    beforeBar = false,
    keepsStartBar = false,
    barBefore = null,
    startBar = null,
  }: {
    beforeBar?: boolean;
    keepsStartBar?: boolean;
    barBefore?: Bar | null;
    startBar?: Bar | null;
  } = {},
): BarChange[] {
  const before = after(index - 1);
  let changes: BarChange[];
  if (keepsStartBar) {
    changes = [];
  } else if (numbersStartMeasures(style)) {
    changes = getNumberedInsertionChanges(list, index, inserted, beforeBar);
  } else {
    changes = getBarChangesForInsertion(list, index, inserted, {
      // A bar placed on the martyria after it stays beside that martyria.
      insideMeasure:
        beforeBar &&
        (startBar === null || getBarAt(list, before)?.onMartyria === true),
    });
  }
  const result = withInsertionMarkers(
    list,
    index,
    inserted,
    changes,
    barBefore,
  );
  if (startBar === null) {
    return result;
  }
  const beforeChange = result.find((change) =>
    changesBarBefore(list, index, change),
  );
  const isNeeded = needsStartBar(list, index, style, (position) =>
    position.index === before.index && beforeChange !== undefined
      ? beforeChange.value
      : getBarAt(list, position),
  );
  return isNeeded
    ? [
        ...result.filter((change) => change !== beforeChange),
        toBarChange(list, before, startBar),
      ]
    : result;
}
