import type { Bar } from '@/models/Bar';
import {
  BarHeight,
  BarRole,
  createBar,
  getBarRoleForGlyph,
  getBarStrength,
} from '@/models/Bar';
import type {
  MartyriaElement,
  NoteElement,
  ScoreElement,
} from '@/models/Element';
import { ElementType } from '@/models/Element';
import {
  isMeasureBarAbove,
  isMeasureBarAboveVariant,
  measureBarAboveToLeft,
  measureBarLeftToAbove,
} from '@/models/NeumeReplacements';
import { MeasureBar } from '@/models/Neumes';

// Barlines v2 keeps bars as boundaries (Bar) on the element they follow
// (barAfter) or at a neume's split point (barInside). Older files and the
// layout, rendering and export code still use per-element glyph slots
// (measureBarLeft / measureBarRight). This module converts between the two:
//
// - migrateLegacyBars runs on load and turns legacy slots into boundaries.
// - applyLegacyBarFields runs before every layout and derives the legacy slots
//   from the boundaries, so that layout keeps working until it reads
//   boundaries directly. It is temporary and goes away with that change.

type BarHolder = NoteElement | MartyriaElement;

function isBarHolder(element: ScoreElement | undefined): element is BarHolder {
  return (
    element?.elementType === ElementType.Note ||
    element?.elementType === ElementType.Martyria
  );
}

function toInlineGlyph(glyph: MeasureBar) {
  return measureBarAboveToLeft.get(glyph) ?? glyph;
}

function barFromLegacyGlyph(
  glyph: MeasureBar,
  offsetX: number | null = null,
  offsetY: number | null = null,
) {
  return createBar(getBarRoleForGlyph(glyph), {
    glyph: toInlineGlyph(glyph),
    offsetX,
    offsetY,
  });
}

// Two legacy bars that land on one boundary keep the stronger one. The first
// one wins a tie.
function mergeBar(existing: Bar | null, incoming: Bar) {
  return existing != null &&
    getBarStrength(existing) >= getBarStrength(incoming)
    ? existing
    : incoming;
}

/**
 * Converts legacy per-element bar slots into boundaries and clears the slots.
 *
 * - A left bar on X becomes a boundary after X - 1, whatever X - 1 is.
 * - A right bar on X becomes a boundary after X.
 * - An "Above" left bar on a neume with a split point becomes the boundary
 *   inside that neume. On a martyria, "Above" only means the bar is drawn
 *   above the martyria, so it is a boundary before the martyria.
 * - A theseos becomes a subdivision; every other glyph is a measure edge.
 *   The legacy glyph is kept as the boundary's glyph override, and legacy
 *   offsets move to the boundary.
 * - Two bars on one boundary keep the stronger (see getBarStrength).
 * - A left bar on the first element has no boundary to go to and is dropped.
 *
 * Bars separated only by elements that take no time (a right bar before a
 * martyria and a left bar after it, say) stay separate boundaries.
 */
export function migrateLegacyBars(elements: readonly ScoreElement[]) {
  const addAfter = (index: number, bar: Bar) => {
    if (index >= 0) {
      elements[index].barAfter = mergeBar(elements[index].barAfter, bar);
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
          note.barInside = mergeBar(note.barInside, bar);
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

      setLegacySlots(note, null, null);
      note.measureBarLeftOffsetX = null;
      note.measureBarLeftOffsetY = null;
      note.measureBarRightOffsetX = null;
      note.measureBarRightOffsetY = null;
    } else if (element.elementType === ElementType.Martyria) {
      const martyria = element as MartyriaElement;

      if (martyria.measureBarLeft != null) {
        addAfter(index - 1, barFromLegacyGlyph(martyria.measureBarLeft));
      }

      if (martyria.measureBarRight != null) {
        addAfter(index, barFromLegacyGlyph(martyria.measureBarRight));
      }

      setLegacySlots(martyria, null, null);
    }
  });
}

/** The glyph a bar without an override gets until layout reads the style. */
function getDefaultGlyph(bar: Bar, barHeight: BarHeight) {
  const half = barHeight === BarHeight.Half;

  if (bar.role === BarRole.Subdivision) {
    return half
      ? MeasureBar.MeasureBarShortTheseos
      : MeasureBar.MeasureBarTheseos;
  }

  return half ? MeasureBar.MeasureBarTop : MeasureBar.MeasureBarRight;
}

interface LegacySlots {
  left: MeasureBar | null;
  right: MeasureBar | null;
  leftBar: Bar | null;
  rightBar: Bar | null;
}

/**
 * Derives the legacy left and right bar slots of every note and martyria from
 * the boundaries. The inverse of migrateLegacyBars for every placement the
 * corpus uses, except that a bar between a note and a following martyria is
 * always drawn above the martyria (the Barlines v2 placement rule), whichever
 * side it was stored on.
 *
 * A boundary after element K goes to
 * 1. the left slot of K + 1 if K + 1 is a note, or a martyria (where a short
 *    glyph is drawn above it);
 * 2. otherwise the right slot of K, if K is a note or martyria;
 * 3. otherwise nowhere: there is no slot to draw it in (for example a bar
 *    after a drop cap followed by a text box).
 * A boundary inside a neume goes to its left slot as the "Above" glyph and
 * takes precedence over a boundary before the neume, which then falls back to
 * the right slot of the element before it.
 */
export function applyLegacyBarFields(
  elements: readonly ScoreElement[],
  barHeight: BarHeight,
) {
  const slots: (LegacySlots | null)[] = elements.map((element) =>
    isBarHolder(element)
      ? { left: null, right: null, leftBar: null, rightBar: null }
      : null,
  );

  const glyphOf = (bar: Bar) => bar.glyph ?? getDefaultGlyph(bar, barHeight);

  elements.forEach((element, index) => {
    if (element.elementType !== ElementType.Note) {
      return;
    }
    const bar = (element as NoteElement).barInside;
    if (bar != null && !bar.hidden) {
      const glyph = glyphOf(bar);
      slots[index]!.left = measureBarLeftToAbove.get(glyph) ?? glyph;
      slots[index]!.leftBar = bar;
    }
  });

  elements.forEach((element, index) => {
    const bar = element.barAfter;
    if (bar == null || bar.hidden) {
      return;
    }

    const glyph = glyphOf(bar);
    const next = slots[index + 1];
    const current = slots[index];

    if (next != null && next.left == null) {
      next.left = glyph;
      next.leftBar = bar;
    } else if (current != null && current.right == null) {
      current.right = glyph;
      current.rightBar = bar;
    }
  });

  elements.forEach((element, index) => {
    const slot = slots[index];
    if (slot == null) {
      return;
    }

    if (element.elementType === ElementType.Note) {
      const note = element as NoteElement;
      setLegacySlots(note, slot.left, slot.right);
      note.measureBarLeftOffsetX = slot.leftBar?.offsetX ?? null;
      note.measureBarLeftOffsetY = slot.leftBar?.offsetY ?? null;
      note.measureBarRightOffsetX = slot.rightBar?.offsetX ?? null;
      note.measureBarRightOffsetY = slot.rightBar?.offsetY ?? null;
    } else {
      // Martyria bars carry no offsets. The setter draws a short left bar
      // above the martyria, as legacy martyria bars were.
      const martyria = element as MartyriaElement;
      martyria.measureBarLeft = slot.left;
      martyria.measureBarRight = slot.right;
    }
  });
}

// Writes both slots without the note setter's normalization, which would
// turn a short bar before a split-point neume into a bar inside it.
function setLegacySlots(
  element: BarHolder,
  left: MeasureBar | null,
  right: MeasureBar | null,
) {
  if (element.elementType === ElementType.Note) {
    const note = element as NoteElement;
    if (note.measureBarLeft === left && note.measureBarRight === right) {
      return;
    }
    const state = note.captureNotationState();
    state.measureBarLeft = left;
    state.measureBarRight = right;
    note.restoreNotationState(state);
  } else {
    const martyria = element as MartyriaElement;
    martyria.measureBarLeft = left;
    martyria.measureBarRight = right;
  }
}
