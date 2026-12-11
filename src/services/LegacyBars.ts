import type { Bar } from '@/models/Bar';
import {
  BarLineBreak,
  BarMartyriaPlacement,
  BarMeasureSides,
  BarRole,
  createBar,
  getBarRoleForGlyph,
} from '@/models/Bar';
import type { MartyriaElement, NoteElement } from '@/models/Element';
import {
  ElementType,
  isRightAlignedMartyria,
  ScoreElement,
} from '@/models/Element';
import {
  isMeasureBarAbove,
  isMeasureBarAboveVariant,
  toAboveMeasureBar,
  toInlineMeasureBar,
} from '@/models/NeumeReplacements';
import type { MeasureBar } from '@/models/Neumes';
import type { PageSetup } from '@/models/PageSetup';

import { mergeBars } from './BarEditing';
import type { BarGlyphStyle, BoundaryGlyphs } from './BarGlyphs';
import {
  getMeasureEdgeGlyph,
  resolveBarGlyphs,
  strongerGlyph,
} from './BarGlyphs';
import type { ElementBeatCount } from './BeatCounting';
import { countBeats } from './BeatCounting';
import type { BarStyle, MeasureDerivation } from './MeasureDerivation';
import { deriveMeasures } from './MeasureDerivation';
import type { MeasureNumberStyle } from './MeasureNumbers';
import {
  getDrawnMeasureNumbers,
  getTypedMeasureStarts,
} from './MeasureNumbers';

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

function barFromLegacyGlyph(
  glyph: MeasureBar,
  offsetX: number | null = null,
  offsetY: number | null = null,
) {
  return createBar(getBarRoleForGlyph(glyph), {
    glyph: toInlineMeasureBar(glyph),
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
 *   above the martyria, so it is a boundary before the martyria.
 * - A theseos becomes a subdivision; every other glyph is a measure edge.
 *   The legacy glyph is kept as the boundary's glyph override, and legacy
 *   offsets move to the boundary.
 * - Two bars on one boundary keep the stronger (see getBarStrength).
 * - A left bar on the first element has no boundary to go to and is dropped.
 *
 * Returns whether there were any legacy bars.
 *
 * Bars separated only by elements that take no time (a right bar before a
 * martyria and a left bar after it, say) stay separate boundaries.
 */
export function migrateLegacyBars(elements: readonly ScoreElement[]) {
  let migrated = false;
  const addAfter = (index: number, bar: Bar) => {
    migrated = true;
    if (index >= 0) {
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
          migrated = true;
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

  return migrated;
}

interface LegacySlots {
  left: MeasureBar | null;
  right: MeasureBar | null;
  leftBar: Bar | null;
  rightBar: Bar | null;
}

/**
 * Derives the legacy left and right bar slots of every note and martyria from
 * the boundaries, with glyphs resolved from the measures and the score's bar
 * style (see resolveBarGlyphs). Layout, rendering and export draw these slots.
 *
 * A boundary after element K goes to
 * 1. the "Above" slot of K if K is a martyria and the glyph is short: a bar
 *    next to a martyria, on either side, is drawn above it, and two such bars
 *    merge into the stronger;
 * 2. the left slot of K + 1 if K + 1 is a note, or a martyria (where a short
 *    glyph is drawn above it);
 * A right-aligned martyria takes neither: a bar before it is drawn after the
 * last neume (rule 3), and a bar after it on the next element (rule 2).
 * 3. otherwise the right slot of K, if K is a note or martyria;
 * 4. otherwise nowhere: there is no slot to draw it in (for example a bar
 *    after a drop cap followed by a text box).
 * A boundary inside a neume goes to its left slot as the "Above" glyph and
 * takes precedence over a boundary before the neume, which then falls back to
 * the right slot of the element before it.
 *
 * With bars on both sides of a measure, a measure starting at a typed number
 * (Simonos Petras) also draws a bar at its start, placed like a stored bar
 * there. It is not stored and not selectable.
 *
 * Also sets each element's line-break glyphs and drawn measure number (see
 * getDrawnMeasureNumbers) and returns the elements whose drawn bars or
 * numbers changed, so incremental layout can re-lay them out.
 */
export interface BarAnalysis {
  counts: readonly ElementBeatCount[];
  derivation: MeasureDerivation;
}

// The analysis of the last applyLegacyBarFields pass over each staff, so the
// editor's measure feedback can reuse what layout just derived.
const lastAnalysis = new WeakMap<readonly ScoreElement[], BarAnalysis>();

/**
 * The beat counts and measures from the last applyLegacyBarFields pass over
 * `elements` (null if none ran). Valid while the elements are unchanged since
 * that pass, as they are right after a layout.
 */
export function getLastBarAnalysis(
  elements: readonly ScoreElement[],
): BarAnalysis | null {
  return lastAnalysis.get(elements) ?? null;
}

export function applyLegacyBarFields(
  elements: readonly ScoreElement[],
  style: BarStyle &
    BarGlyphStyle &
    MeasureNumberStyle &
    Pick<
      PageSetup,
      'barLineBreak' | 'barMartyriaPlacement' | 'barMeasureSides'
    >,
): Set<ScoreElement> {
  // Beat counting identifies elements by index.
  elements.forEach((element, index) => (element.index = index));

  const counts = countBeats(elements);
  const derivation = deriveMeasures(elements, style, counts);
  lastAnalysis.set(elements, { counts, derivation });
  const resolved = resolveBarGlyphs(derivation, style);
  const glyphs = new Map<Bar, MeasureBar | null>();
  const boundaryGlyphs = new Map<Bar, BoundaryGlyphs & { bars: number }>();
  for (const boundary of derivation.boundaries) {
    const { inline, end, start } = resolved.get(boundary)!;
    for (const { bar } of boundary.bars) {
      boundaryGlyphs.set(bar, {
        inline,
        end,
        start,
        bars: boundary.bars.length,
      });
    }
    // A boundary written as several bars across zero-beat elements (a bar at
    // the end of a section and again after the next drop cap) draws its end
    // glyph at the first bar and its start glyph at the last.
    const bars = boundary.bars;
    // A hidden boundary resolves every glyph to null.
    bars.forEach(({ bar }, i) => {
      glyphs.set(
        bar,
        bars.length === 1
          ? inline
          : i === 0
            ? end
            : i === bars.length - 1
              ? start
              : inline,
      );
    });
  }

  // Bars drawn at the start of typed measures: one per measure, keyed by the
  // element it follows, like a stored barAfter.
  const startBars = new Map<number, Bar>();
  if (style.barMeasureSides === BarMeasureSides.Both) {
    for (const measure of getTypedMeasureStarts(elements, derivation)) {
      const bar = createBar(BarRole.MeasureEdge);
      const glyph = getMeasureEdgeGlyph(measure, style);
      startBars.set(measure.start.index, bar);
      glyphs.set(bar, glyph);
      boundaryGlyphs.set(bar, {
        inline: glyph,
        end: glyph,
        start: glyph,
        bars: 1,
      });
    }
  }

  const slots: (LegacySlots | null)[] = elements.map((element) =>
    isBarHolder(element)
      ? { left: null, right: null, leftBar: null, rightBar: null }
      : null,
  );

  const glyphOf = (bar: Bar) => glyphs.get(bar) ?? null;
  const insideBars: (Bar | undefined)[] = [];

  elements.forEach((element, index) => {
    if (element.elementType !== ElementType.Note) {
      return;
    }
    const bar = (element as NoteElement).barInside;
    const glyph = bar == null ? null : glyphOf(bar);
    if (bar != null && glyph != null) {
      insideBars[index] = bar;
      slots[index]!.left = toAboveMeasureBar(glyph);
      slots[index]!.leftBar = bar;
    }
  });

  const isInlineMartyria = (element: ScoreElement | undefined) =>
    element?.elementType === ElementType.Martyria &&
    !isRightAlignedMartyria(element);
  const barsAfterMartyriae =
    style.barMartyriaPlacement === BarMartyriaPlacement.After;

  elements.forEach((barElement, barIndex) => {
    const bar = barElement.barAfter ?? startBars.get(barIndex) ?? null;
    const glyph = bar == null ? null : glyphOf(bar);
    if (bar == null || glyph == null) {
      return;
    }

    // With bars after martyriae, a bar before an inline martyria is drawn
    // after it. A martyria has no beats, so the boundary is the same.
    const index =
      barsAfterMartyriae && isInlineMartyria(elements[barIndex + 1])
        ? barIndex + 1
        : barIndex;
    const element = elements[index];
    const next = slots[index + 1];
    const current = slots[index];

    if (barsAfterMartyriae && isInlineMartyria(element)) {
      // Bars on both sides of the martyria merge, keeping the stronger.
      const target =
        next != null && !isRightAlignedMartyria(elements[index + 1])
          ? next
          : current!;
      const side = target === next ? 'left' : 'right';
      if (strongerGlyph(target[side], glyph) === glyph) {
        target[side] = glyph;
        target[side === 'left' ? 'leftBar' : 'rightBar'] = bar;
      }
    } else if (
      !barsAfterMartyriae &&
      isInlineMartyria(element) &&
      ScoreElement.isShort(glyph)
    ) {
      if (strongerGlyph(current!.left, glyph) === glyph) {
        current!.left = glyph;
        current!.leftBar = bar;
      }
    } else if (
      next != null &&
      next.left == null &&
      !isRightAlignedMartyria(elements[index + 1])
    ) {
      next.left = glyph;
      next.leftBar = bar;
    } else if (current != null && current.right == null) {
      current.right = glyph;
      current.rightBar = bar;
    }
  });

  const drawnNumbers = getDrawnMeasureNumbers(elements, derivation, style);

  const changed = new Set<ScoreElement>();
  elements.forEach((element, index) => {
    const slot = slots[index];
    if (slot == null) {
      return;
    }

    const holder = element as BarHolder;
    const before = getDrawnBarState(holder);
    holder.measureBarLeftSource = slot.left == null ? null : slot.leftBar;
    holder.measureBarRightSource = slot.right == null ? null : slot.rightBar;

    // The martyria setter draws a short left bar above the martyria, as
    // legacy martyria bars were. Martyria bars carry no offsets.
    setLegacySlots(holder, slot.left, slot.right);
    if (element.elementType === ElementType.Note) {
      const note = element as NoteElement;
      note.computedMeasureNumber = drawnNumbers.get(note) ?? null;
      note.measureBarLeftOffsetX = slot.leftBar?.offsetX ?? null;
      note.measureBarLeftOffsetY = slot.leftBar?.offsetY ?? null;
      note.measureBarRightOffsetX = slot.rightBar?.offsetX ?? null;
      note.measureBarRightOffsetY = slot.rightBar?.offsetY ?? null;
    }

    // The glyphs a line break before this element draws. A bar inside a
    // neume is not at a break. A boundary written as several bars draws each
    // on its own side, so only the start side's own glyph is left here.
    const lineBreak =
      slot.leftBar == null || slot.leftBar === insideBars[index]
        ? null
        : boundaryGlyphs.get(slot.leftBar)!;
    if (lineBreak == null) {
      holder.lineBreakBarEnd = null;
      holder.lineBreakBarStart = null;
    } else if (
      lineBreak.bars === 1 ||
      element.elementType === ElementType.Martyria
    ) {
      holder.lineBreakBarEnd =
        style.barLineBreak === BarLineBreak.Start ? null : lineBreak.end;
      holder.lineBreakBarStart =
        style.barLineBreak === BarLineBreak.End ? null : lineBreak.start;
    } else {
      holder.lineBreakBarEnd = null;
      holder.lineBreakBarStart = glyphOf(slot.leftBar!);
    }

    if (getDrawnBarState(holder) !== before) {
      changed.add(element);
    }
  });

  return changed;
}

function getDrawnBarState(holder: BarHolder) {
  const note =
    holder.elementType === ElementType.Note ? (holder as NoteElement) : null;
  return [
    holder.measureBarLeft,
    holder.measureBarRight,
    holder.lineBreakBarEnd,
    holder.lineBreakBarStart,
    note?.measureBarLeftOffsetX,
    note?.measureBarLeftOffsetY,
    note?.measureBarRightOffsetX,
    note?.measureBarRightOffsetY,
    note?.computedMeasureNumber,
  ].join();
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
