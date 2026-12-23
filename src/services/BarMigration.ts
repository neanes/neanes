import type { Bar } from '@/models/Bar';
import { createBar, getBarRoleForGlyph } from '@/models/Bar';
import type { MartyriaElement, NoteElement } from '@/models/Element';
import { ElementType } from '@/models/Element';
import {
  isMeasureBarAbove,
  isMeasureBarAboveVariant,
  toInlineMeasureBar,
} from '@/models/NeumeReplacements';
import type { MeasureBar } from '@/models/Neumes';

import type { BarList } from './BarEditing';
import { mergeBars } from './BarEditing';
import { setBarSlots } from './BarSlots';

// Loading older files. They store bars in slots on each neume or martyria
// (measureBarLeft / measureBarRight); this turns them into bars between
// elements (Bar), once, on load.

function barFromLegacyGlyph(
  glyph: MeasureBar,
  offsetX: number | null = null,
  offsetY: number | null = null,
  onMartyria = false,
) {
  return createBar(getBarRoleForGlyph(glyph), {
    glyph: toInlineMeasureBar(glyph),
    onMartyria,
    offsetX,
    offsetY,
  });
}

/**
 * Converts legacy per-element bar slots into boundaries and clears the slots.
 *
 * - A left bar on X becomes a boundary after X - 1, whatever X - 1 is.
 * - A right bar on X becomes a boundary after X.
 * - An "Above" left bar on a neume with a split point becomes the boundary
 *   inside that neume. On a martyria, "Above" only means the bar is drawn
 *   above the martyria, so it is a boundary before the martyria. A left bar
 *   on a martyria is marked as placed on it (see Bar.onMartyria).
 * - A theseos becomes a subdivision; every other glyph is a measure edge.
 *   The legacy glyph is kept as the bar's type, and legacy
 *   offsets move to the boundary.
 * - Two bars on one boundary keep the stronger (see getBarStrength).
 * - A left bar on the first element becomes the list's start bar.
 *
 * Bars separated only by elements that take no time (a right bar before a
 * martyria and a left bar after it, say) stay separate boundaries.
 */
export function migrateLegacyBars(list: BarList) {
  const { elements } = list;
  const addAfter = (index: number, bar: Bar) => {
    if (index < 0) {
      list.startBar = mergeBars(list.startBar, bar);
    } else {
      elements[index].barAfter = mergeBars(elements[index].barAfter, bar);
    }
  };

  elements.forEach((element, index) => {
    if (element.elementType === ElementType.Note) {
      const note = element as NoteElement;
      const left = note.measureBarLeft;
      const right = note.measureBarRight;

      if (left != null) {
        const bar = barFromLegacyGlyph(
          left,
          note.measureBarLeftOffsetX,
          note.measureBarLeftOffsetY,
        );

        if (
          isMeasureBarAboveVariant(left) &&
          isMeasureBarAbove(note.quantitativeNeume)
        ) {
          note.barInside = mergeBars(note.barInside, bar);
        } else {
          addAfter(index - 1, bar);
        }
      }

      if (right != null) {
        addAfter(
          index,
          barFromLegacyGlyph(
            right,
            note.measureBarRightOffsetX,
            note.measureBarRightOffsetY,
          ),
        );
      }

      setBarSlots(note, null, null);
      note.measureBarLeftOffsetX = null;
      note.measureBarLeftOffsetY = null;
      note.measureBarRightOffsetX = null;
      note.measureBarRightOffsetY = null;
    } else if (element.elementType === ElementType.Martyria) {
      const martyria = element as MartyriaElement;

      if (martyria.measureBarLeft != null) {
        addAfter(
          index - 1,
          barFromLegacyGlyph(martyria.measureBarLeft, null, null, true),
        );
      }

      if (martyria.measureBarRight != null) {
        addAfter(index, barFromLegacyGlyph(martyria.measureBarRight));
      }

      setBarSlots(martyria, null, null);
    }
  });
}
