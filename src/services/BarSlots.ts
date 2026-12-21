import type { Bar } from '@/models/Bar';
import {
  BarHeight,
  BarLineBreak,
  BarMartyriaPlacement,
  barsArePrinted,
  barTypesAreChosen,
} from '@/models/Bar';
import type { MartyriaElement, NoteElement } from '@/models/Element';
import {
  ElementType,
  isInlineMartyria,
  isRightAlignedMartyria,
  ScoreElement,
} from '@/models/Element';
import { toAboveMeasureBar } from '@/models/NeumeReplacements';
import type { MeasureBar } from '@/models/Neumes';
import type { PageSetup } from '@/models/PageSetup';

import type { BarHolder } from './BarEditing';
import { holdsBars, isNote, recordHiddenBar } from './BarEditing';
import type { BarGlyphStyle, BoundaryGlyphs } from './BarGlyphs';
import {
  getGlyphAtBar,
  resolveBarGlyphs,
  strongerGlyph,
  withGlyphHeight,
} from './BarGlyphs';
import type { BarStyle, Measure, MeasureDerivation } from './MeasureDerivation';
import {
  beatNumbersAreCounted,
  findFirstNote,
  hidesMeasureStarts,
  lowerBound,
} from './MeasureDerivation';
import type { MeasureNumberStyle } from './MeasureNumbers';
import { getDrawnMeasureNumbers } from './MeasureNumbers';

// Bars are stored between elements (Bar), but layout, rendering and export draw
// them as part of a neume or martyria, from its slots (measureBarLeft /
// measureBarRight). This decides which element draws each bar, on which side
// and with which glyph. The slots are only derived: edits change the bars, and
// slots are not saved.

// Whether the style draws the bar after element `index` above an inline
// martyria on either side of it, whatever its height. Such a bar is short;
// where the user chooses the types of bars, only a short bar placed before the
// martyria goes above.
export function isDrawnAboveMartyria(
  elements: readonly ScoreElement[],
  index: number,
  style: Pick<PageSetup, 'barStylePreset' | 'barMartyriaPlacement'>,
) {
  return (
    !barTypesAreChosen(style.barStylePreset) &&
    style.barMartyriaPlacement === BarMartyriaPlacement.Above &&
    (isInlineMartyria(elements[index]) || isInlineMartyria(elements[index + 1]))
  );
}

interface ElementSlots {
  left: MeasureBar | null;
  right: MeasureBar | null;
  leftBar: Bar | null;
  rightBar: Bar | null;
}

export type BarDrawingStyle = BarStyle &
  BarGlyphStyle &
  MeasureNumberStyle &
  Pick<PageSetup, 'barLineBreak' | 'barMartyriaPlacement' | 'barMeasureSides'>;

// The glyphs each stored bar draws, from the pass that last resolved it.
interface BarGlyphs extends BoundaryGlyphs {
  /** The glyph drawn at this bar. */
  glyph: MeasureBar | null;
  /** How many bars the boundary was written as. */
  bars: number;
}

const barGlyphs = new WeakMap<Bar, BarGlyphs>();

const noGlyphs: BoundaryGlyphs = { inline: null, end: null, start: null };

// Records the glyphs of the boundaries' bars, using the measures on their
// sides. Bars that are not printed have none.
export function resolveGlyphs(
  derivation: Pick<MeasureDerivation, 'boundaries' | 'measures'>,
  style: BarDrawingStyle,
) {
  const printed = barsArePrinted(style.barStylePreset);
  const hidesStarts = hidesMeasureStarts(style);
  const boundaries = derivation.boundaries.flatMap((boundary) => {
    const bars = boundary.bars.filter(({ bar }) => {
      const hidden =
        printed && bar.startOnly && (hidesStarts || boundary.startsSection);
      recordHiddenBar(bar, hidden);
      if (hidden) {
        barGlyphs.delete(bar);
      }
      return !hidden;
    });
    return bars.length === 0 ? [] : [{ ...boundary, bars }];
  });
  const resolved = printed
    ? resolveBarGlyphs({ boundaries, measures: derivation.measures }, style)
    : null;
  for (const boundary of boundaries) {
    const glyphs = resolved === null ? noGlyphs : resolved.get(boundary)!;
    const bars = boundary.bars;
    bars.forEach(({ bar }, i) => {
      barGlyphs.set(bar, {
        ...glyphs,
        bars: bars.length,
        glyph: getGlyphAtBar(glyphs, i, bars.length),
      });
    });
  }
}

// A boundary after element K goes to
// 1. the "Above" slot of K if K is a martyria and the glyph is short: a bar
//    next to a martyria, on either side, is drawn above it, and two such bars
//    merge into the stronger;
// 2. the left slot of K + 1 if K + 1 is a note, or a martyria (where a short
//    glyph is drawn above it);
// A right-aligned martyria takes neither: a bar before it is drawn after the
// last neume (rule 3), and a bar after it on the next element (rule 2).
// 3. otherwise the right slot of K, if K is a note or martyria;
// 4. otherwise nowhere: there is no slot to draw it in (for example a bar
//    after a drop cap followed by a text box).
// The start bar of the list is a boundary before its first element.
// A boundary inside a neume goes to its left slot as the "Above" glyph and
// takes precedence over a boundary before the neume, which then falls back to
// the right slot of the element before it.
//
// A bar that only starts a measure (see Bar.startOnly) is not drawn where
// bars are only at the end of measures, nor at the start of a section.
//
// Sets the slots of the bar holders in [from, to). A slot depends on the bars
// of the two elements before it and the one after it, and on the two slots
// after it, so those are worked out too but not set.
export function placeSlots(
  elements: readonly ScoreElement[],
  from: number,
  to: number,
  derivation: MeasureDerivation,
  style: BarDrawingStyle,
  startBar: Bar | null,
  changed: Set<ScoreElement>,
) {
  const sourceFrom = Math.max(0, from - 2);
  const slotEnd = Math.min(elements.length, to + 2);
  const infoOf = (bar: Bar) => barGlyphs.get(bar);
  const glyphOf = (bar: Bar) => infoOf(bar)?.glyph ?? null;

  const slots: (ElementSlots | null)[] = [];
  for (let index = sourceFrom; index < slotEnd; index++) {
    slots.push(
      holdsBars(elements[index])
        ? { left: null, right: null, leftBar: null, rightBar: null }
        : null,
    );
  }
  const slotAt = (index: number) =>
    index < slotEnd ? slots[index - sourceFrom] : null;

  const insideBars = new Set<Bar>();
  for (let index = sourceFrom; index < slotEnd; index++) {
    const element = elements[index];
    if (element.elementType !== ElementType.Note) {
      continue;
    }
    const bar = (element as NoteElement).barInside;
    const glyph = bar == null ? null : glyphOf(bar);
    const slot = slotAt(index)!;
    if (bar != null && glyph != null) {
      insideBars.add(bar);
      slot.left = toAboveMeasureBar(glyph);
      slot.leftBar = bar;
    }
  }

  // Where the user chooses the types of bars, the martyria placement does not
  // apply: a bar is drawn on the side where it was placed, and a short one
  // before an inline martyria goes above it.
  const barsStayPut = barTypesAreChosen(style.barStylePreset);
  const barsAfterMartyriae =
    !barsStayPut && style.barMartyriaPlacement === BarMartyriaPlacement.After;

  // A right-aligned martyria ends its line, so a bar after it is at a line
  // break: it is drawn after the neume before the martyria, at the start of
  // the next line, or both. In Bars Only, "both" is also how older scores
  // open, and they drew it only at the start.
  const endsLine =
    style.barLineBreak === BarLineBreak.End ||
    (style.barLineBreak === BarLineBreak.Both && !barsStayPut);
  const placeBarAfterRightMartyria = (index: number, bar: Bar) => {
    const { end, start, glyph, bars } = infoOf(bar)!;
    const previous = index > sourceFrom ? slotAt(index - 1) : null;
    const next = isRightAlignedMartyria(elements[index + 1] ?? null)
      ? null
      : slotAt(index + 1);
    if (previous == null && next == null) {
      const current = slotAt(index)!;
      current.right = glyph;
      current.rightBar = bar;
      return;
    }
    // With a bar before the martyria too, the stronger is drawn.
    const ending = bars === 1 ? end : glyph;
    if (
      previous != null &&
      (next == null || endsLine) &&
      strongerGlyph(previous.right, ending) !== previous.right
    ) {
      previous.right = ending;
      previous.rightBar = bar;
    }
    if (
      next != null &&
      next.left == null &&
      (previous == null || style.barLineBreak !== BarLineBreak.End)
    ) {
      next.left = bars === 1 ? start : glyph;
      next.leftBar = bar;
    }
  };

  // A slot past slotEnd is never set, so dropping a bar there is harmless.
  // The start bar lies at -1, where there is no element and no slot.
  for (
    let barIndex = sourceFrom === 0 ? -1 : sourceFrom;
    barIndex < Math.min(elements.length, to + 1);
    barIndex++
  ) {
    const bar = barIndex < 0 ? startBar : elements[barIndex].barAfter;
    const drawn = bar == null ? null : glyphOf(bar);
    if (bar == null || drawn == null) {
      continue;
    }
    if (isRightAlignedMartyria(elements[barIndex] ?? null)) {
      placeBarAfterRightMartyria(barIndex, bar);
      continue;
    }
    const glyph = isDrawnAboveMartyria(elements, barIndex, style)
      ? withGlyphHeight(drawn, BarHeight.Half)
      : drawn;

    // With bars after martyriae, a bar before an inline martyria is drawn
    // after it. A martyria has no beats, so the boundary is the same.
    const index =
      barsAfterMartyriae && isInlineMartyria(elements[barIndex + 1])
        ? barIndex + 1
        : barIndex;
    const element = elements[index];
    const next = slotAt(index + 1);
    const current = slotAt(index);

    if (barsAfterMartyriae && isInlineMartyria(element)) {
      // Bars on both sides of the martyria merge, keeping the stronger.
      const target =
        next != null && !isRightAlignedMartyria(elements[index + 1])
          ? next
          : current;
      const side = target === next ? 'left' : 'right';
      if (target != null && strongerGlyph(target[side], glyph) === glyph) {
        target[side] = glyph;
        target[side === 'left' ? 'leftBar' : 'rightBar'] = bar;
      }
    } else if (
      !barsStayPut &&
      isInlineMartyria(element) &&
      ScoreElement.isShort(glyph)
    ) {
      if (current != null && strongerGlyph(current.left, glyph) === glyph) {
        current.left = glyph;
        current.leftBar = bar;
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
  }

  const measures = measuresOverlapping(derivation.measures, from, to);
  const drawnNumbers = getDrawnMeasureNumbers(
    elements,
    { measures },
    style,
    from,
    to,
  );
  const uncounted = new Set(
    measures
      .filter((measure) => measure.needsNumber)
      .map((measure) => findFirstNote(elements, measure)),
  );
  const numbersCounted = beatNumbersAreCounted(style);

  for (let index = from; index < to; index++) {
    const element = elements[index];
    const slot = slots[index - sourceFrom];
    if (slot == null) {
      continue;
    }

    const holder = element as BarHolder;
    const before = getDrawnBarState(holder);
    const leftSource = slot.left == null ? null : slot.leftBar;
    const rightSource = slot.right == null ? null : slot.rightBar;
    // The editor selects bars by their source, so it draws them again too.
    const sourceChanged =
      holder.measureBarLeftSource !== leftSource ||
      holder.measureBarRightSource !== rightSource;
    holder.measureBarLeftSource = leftSource;
    holder.measureBarRightSource = rightSource;

    // The martyria setter draws a short left bar above the martyria, as
    // martyria bars in older files were. Martyria bars carry no offsets.
    setBarSlots(holder, slot.left, slot.right);
    if (element.elementType === ElementType.Note) {
      const note = element as NoteElement;
      note.computedMeasureNumber = drawnNumbers.get(note) ?? null;
      note.needsMeasureNumber =
        uncounted.has(index) ||
        (numbersCounted &&
          note.measureNumber != null &&
          note.computedMeasureNumber == null);
      note.measureBarLeftOffsetX = slot.leftBar?.offsetX ?? null;
      note.measureBarLeftOffsetY = slot.leftBar?.offsetY ?? null;
      note.measureBarRightOffsetX = slot.rightBar?.offsetX ?? null;
      note.measureBarRightOffsetY = slot.rightBar?.offsetY ?? null;
    }

    // The glyphs a line break before this element draws. A bar inside a
    // neume is not at a break. A boundary written as several bars draws each
    // on its own side, so only the start side's own glyph is left here. A line
    // ends with a bar only after a neume or an inline martyria: after a text
    // box, say, there is nothing to draw it on, so the bar starts the next
    // line whatever the style.
    const lineBreak =
      slot.leftBar == null || insideBars.has(slot.leftBar)
        ? null
        : infoOf(slot.leftBar)!;
    if (lineBreak == null) {
      holder.lineBreakBarEnd = null;
      holder.lineBreakBarStart = null;
    } else if (
      element.elementType === ElementType.Martyria ||
      (lineBreak.bars === 1 &&
        (isNote(elements[index - 1]) || isInlineMartyria(elements[index - 1])))
    ) {
      holder.lineBreakBarEnd =
        style.barLineBreak === BarLineBreak.Start ? null : lineBreak.end;
      holder.lineBreakBarStart =
        style.barLineBreak === BarLineBreak.End ? null : lineBreak.start;
    } else {
      holder.lineBreakBarEnd = null;
      holder.lineBreakBarStart = lineBreak.glyph;
    }

    if (sourceChanged || !sameBarState(getDrawnBarState(holder), before)) {
      changed.add(element);
    }
  }
}

// The measures holding any element in [from, to). Measures are in score
// order and do not overlap.
function measuresOverlapping(
  measures: readonly Measure[],
  from: number,
  to: number,
) {
  const result: Measure[] = [];
  for (
    let i = lowerBound(measures, (m) => m.end.index < from);
    i < measures.length && measures[i].start.index < to;
    i++
  ) {
    result.push(measures[i]);
  }
  return result;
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
    note?.needsMeasureNumber,
  ];
}

type DrawnBarState = ReturnType<typeof getDrawnBarState>;

function sameBarState(a: DrawnBarState, b: DrawnBarState) {
  return a.every((value, i) => (value ?? null) === (b[i] ?? null));
}

// Writes both slots without the note setter's normalization, which would
// turn a short bar before a split-point neume into a bar inside it.
export function setBarSlots(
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
