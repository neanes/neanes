import type { Bar } from '@/models/Bar';
import {
  BarHeight,
  BarLineBreak,
  BarMartyriaPlacement,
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
import { holdsBars, isNote, recordHiddenBar, visibleBar } from './BarEditing';
import type { BarGlyphStyle, BoundaryGlyphs } from './BarGlyphs';
import {
  getGlyphAtBar,
  resolveBarGlyphs,
  strongerGlyph,
  withGlyphHeight,
} from './BarGlyphs';
import { staysOnNoteForOffset } from './BarOffsets';
import type { BarStyle, Measure, MeasureDerivation } from './MeasureDerivation';
import {
  beatNumbersAreCounted,
  findFirstNote,
  hidesMeasureStarts,
  lowerBound,
} from './MeasureDerivation';
import type { DrawnNumberStyle } from './MeasureNumbers';
import { getDrawnMeasureNumbers, numbersAreAutomatic } from './MeasureNumbers';

// Bars are stored between elements (Bar), but layout, rendering and export draw
// them as part of a neume or martyria, from its slots (measureBarLeft /
// measureBarRight). This decides which element draws each bar, on which side
// and with which glyph. The slots are only derived: edits change the bars, and
// slots are not saved.

/** The style fields that decide where bars beside a martyria are drawn. */
export type BarMartyriaStyle = Pick<
  PageSetup,
  'barStylePreset' | 'barMartyriaPlacement' | 'barMartyriaIncludesRightAligned'
>;

/**
 * Whether the style draws the bars beside an element above or after it, as a
 * martyria it chooses the place for: an inline one, or a right-aligned one if
 * the score includes those. Not where the user chooses the types of bars.
 */
export function placesBarsAtMartyria(
  element: ScoreElement | undefined,
  style: BarMartyriaStyle,
) {
  return (
    !barTypesAreChosen(style.barStylePreset) &&
    (isInlineMartyria(element) ||
      (style.barMartyriaIncludesRightAligned &&
        isRightAlignedMartyria(element)))
  );
}

/**
 * Whether a right-aligned martyria has no room above for a bar: a tempo is
 * there, and a bar that would go above is drawn after the martyria instead.
 */
export function hasTempoInPlaceOfBar(element: ScoreElement | undefined) {
  return (
    isRightAlignedMartyria(element) &&
    (element as MartyriaElement).tempo != null
  );
}

/**
 * Whether the style draws the bar after element `index` above a martyria on
 * either side of it, whatever its height. Such a bar is short; where the user
 * chooses the types of bars, only a short bar placed on the martyria goes above
 * it. The copy of a bar that starts the line after a right-aligned martyria is
 * not above it.
 */
export function isDrawnAboveMartyria(
  elements: readonly ScoreElement[],
  index: number,
  style: BarMartyriaStyle,
) {
  return (
    style.barMartyriaPlacement === BarMartyriaPlacement.Above &&
    [elements[index], elements[index + 1]].some(
      (element) =>
        placesBarsAtMartyria(element, style) && !hasTempoInPlaceOfBar(element),
    )
  );
}

/**
 * Whether the bar after a right-aligned martyria can be drawn at the start of
 * the next line, on element `index`. A bar inside a neume takes its left slot.
 */
export function canOpenWithBar(
  elements: readonly ScoreElement[],
  index: number,
) {
  const element = elements[index];
  return (
    holdsBars(element) &&
    !isRightAlignedMartyria(element) &&
    !(isNote(element) && visibleBar(element.barInside) != null)
  );
}

interface ElementSlots {
  left: MeasureBar | null;
  right: MeasureBar | null;
  leftBar: Bar | null;
  rightBar: Bar | null;
  /**
   * On a martyria, whether a short left bar is drawn before it instead of above
   * it.
   */
  leftIsBetween: boolean;
}

export type BarDrawingStyle = BarStyle &
  BarGlyphStyle &
  DrawnNumberStyle &
  BarMartyriaStyle &
  Pick<PageSetup, 'barLineBreak' | 'barMeasureSides'>;

// The glyphs each stored bar draws, from the pass that last resolved it.
interface BarGlyphs extends BoundaryGlyphs {
  /** The glyph drawn at this bar. */
  glyph: MeasureBar | null;
  /** How many bars the boundary was written as. */
  bars: number;
}

const barGlyphs = new WeakMap<Bar, BarGlyphs>();

// Records the glyphs of the boundaries' bars, using the measures on their
// sides.
export function resolveGlyphs(
  derivation: Pick<MeasureDerivation, 'boundaries' | 'measures'>,
  style: BarDrawingStyle,
) {
  const hidesStarts = hidesMeasureStarts(style);
  const boundaries = derivation.boundaries.flatMap((boundary) => {
    const bars = boundary.bars.filter(({ bar }) => {
      const hidden = bar.startOnly && (hidesStarts || boundary.startsSection);
      recordHiddenBar(bar, hidden);
      if (hidden) {
        barGlyphs.delete(bar);
      }
      return !hidden;
    });
    return bars.length === 0 ? [] : [{ ...boundary, bars }];
  });
  const resolved = resolveBarGlyphs(
    { boundaries, measures: derivation.measures },
    style,
  );
  for (const boundary of boundaries) {
    const glyphs = resolved.get(boundary)!;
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
// 1. the "Above" slot of K if K is an inline martyria and the glyph is short: a
//    bar next to a martyria, on either side, is drawn above it, and two such
//    bars merge into the stronger;
// 2. the left slot of K + 1 if K + 1 is a note, or an inline martyria (where a
//    short glyph is drawn above it);
// 3. otherwise the right slot of K, if K is a note or martyria;
// 4. otherwise nowhere: there is no slot to draw it in (for example a bar
//    after a drop cap followed by a text box).
// The start bar of the list is a boundary before its first element.
// A boundary inside a neume goes to its left slot as the "Above" glyph and
// takes precedence over a boundary before the neume, which then falls back to
// the right slot of the element before it.
//
// A right-aligned martyria ends its line. A bar before it is drawn after the
// last neume (rule 3), and a bar after it is at a line break: after the last
// neume, on the next element, or both (see BarLineBreak). If the score includes
// right-aligned martyriae (see placesBarsAtMartyria), the martyria takes the
// place of the last neume: the bar goes above it, or in its right slot.
//
// Where the user chooses the types of bars (Bars Only), a bar stays on the side
// where it was placed: one after a martyria is drawn after it, and one before
// it goes in the martyria's left slot if it was placed on the martyria (see
// Bar.onMartyria), where a short one is drawn above. Otherwise it is drawn
// between the martyria and the neume before it: on the martyria, or on the
// neume if the bar has an offset (see staysOnNoteForOffset).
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
        ? {
            left: null,
            right: null,
            leftBar: null,
            rightBar: null,
            leftIsBetween: false,
          }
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

  const barsStayPut = barTypesAreChosen(style.barStylePreset);
  const barsAfterMartyriae =
    !barsStayPut && style.barMartyriaPlacement === BarMartyriaPlacement.After;

  // Two bars meeting in a slot merge, keeping the stronger.
  const addToSlot = (
    slot: ElementSlots,
    side: 'left' | 'right',
    glyph: MeasureBar | null,
    bar: Bar,
  ) => {
    if (strongerGlyph(slot[side], glyph) !== slot[side]) {
      slot[side] = glyph;
      slot[side === 'left' ? 'leftBar' : 'rightBar'] = bar;
    }
  };

  // Draws a bar above a right-aligned martyria or after it.
  const placeAtRightMartyria = (
    index: number,
    glyph: MeasureBar | null,
    bar: Bar,
    above: boolean,
  ) => {
    const slot = slotAt(index);
    if (slot == null || glyph == null) {
      return;
    }
    if (above && !hasTempoInPlaceOfBar(elements[index])) {
      addToSlot(slot, 'left', withGlyphHeight(glyph, BarHeight.Half), bar);
    } else {
      addToSlot(slot, 'right', glyph, bar);
    }
  };

  // The bar before a right-aligned martyria, which only a neume or an inline
  // martyria before it, or the martyria itself, can draw. Returns whether the
  // martyria draws it. A bar between an inline martyria and a right-aligned one
  // stays with the inline one, unless it was placed on the other.
  const placeBarBeforeRightMartyria = (
    index: number,
    glyph: MeasureBar,
    bar: Bar,
  ) => {
    const previous = elements[index - 1];
    if (!barsStayPut) {
      if (
        !placesBarsAtMartyria(elements[index], style) ||
        isInlineMartyria(previous)
      ) {
        return false;
      }
      placeAtRightMartyria(index, glyph, bar, !barsAfterMartyriae);
      return true;
    }
    if (!bar.onMartyria && holdsBars(previous)) {
      return false;
    }
    const slot = slotAt(index);
    if (ScoreElement.isShort(glyph)) {
      placeAtRightMartyria(index, glyph, bar, true);
    } else if (slot != null) {
      slot.left = glyph;
      slot.leftBar = bar;
    }
    return true;
  };

  // A right-aligned martyria ends its line, so a bar after it is at a line
  // break.
  const placeBarAfterRightMartyria = (index: number, bar: Bar) => {
    const { end, start, glyph, bars } = infoOf(bar)!;
    const atMartyria =
      barsStayPut || placesBarsAtMartyria(elements[index], style);
    const previous = index > sourceFrom ? slotAt(index - 1) : null;
    const hasEnd = atMartyria || previous != null;
    const opens = canOpenWithBar(elements, index + 1);
    // With a bar before the martyria too, the stronger is drawn.
    const ending = bars === 1 ? end : glyph;
    if (!opens || (hasEnd && style.barLineBreak !== BarLineBreak.Start)) {
      if (atMartyria) {
        placeAtRightMartyria(
          index,
          ending,
          bar,
          !barsStayPut && !barsAfterMartyriae,
        );
      } else if (previous != null) {
        addToSlot(previous, 'right', ending, bar);
      } else {
        const current = slotAt(index)!;
        current.right = glyph;
        current.rightBar = bar;
      }
    }
    const next = slotAt(index + 1);
    if (
      opens &&
      next != null &&
      (!hasEnd || style.barLineBreak !== BarLineBreak.End)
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
    if (isRightAlignedMartyria(elements[barIndex])) {
      placeBarAfterRightMartyria(barIndex, bar);
      continue;
    }
    if (
      isRightAlignedMartyria(elements[barIndex + 1]) &&
      placeBarBeforeRightMartyria(barIndex + 1, drawn, bar)
    ) {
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
      // Bars on both sides of the martyria merge after it.
      if (next != null && canOpenWithBar(elements, index + 1)) {
        addToSlot(next, 'left', glyph, bar);
      } else if (current != null) {
        addToSlot(current, 'right', glyph, bar);
      }
    } else if (
      !barsStayPut &&
      isInlineMartyria(element) &&
      ScoreElement.isShort(glyph)
    ) {
      if (current != null) {
        addToSlot(current, 'left', glyph, bar);
      }
    } else if (
      current != null &&
      current.right == null &&
      barsStayPut &&
      staysOnNoteForOffset(elements, index, bar)
    ) {
      current.right = glyph;
      current.rightBar = bar;
    } else if (
      next != null &&
      next.left == null &&
      !isRightAlignedMartyria(elements[index + 1])
    ) {
      next.left = glyph;
      next.leftBar = bar;
      if (
        barsStayPut &&
        !bar.onMartyria &&
        isInlineMartyria(elements[index + 1]) &&
        holdsBars(element)
      ) {
        next.leftIsBetween = true;
      }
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
  const numbersRequested =
    beatNumbersAreCounted(style) && !numbersAreAutomatic(style);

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

    // Martyria bars carry no offsets.
    setBarSlots(
      holder,
      element.elementType === ElementType.Martyria &&
        slot.left != null &&
        ScoreElement.isShort(slot.left) &&
        !slot.leftIsBetween
        ? toAboveMeasureBar(slot.left)
        : slot.left,
      slot.right,
    );
    if (element.elementType === ElementType.Note) {
      const note = element as NoteElement;
      note.computedMeasureNumber = drawnNumbers.get(note) ?? null;
      note.needsMeasureNumber =
        uncounted.has(index) ||
        (numbersRequested &&
          note.measureNumber != null &&
          note.computedMeasureNumber == null);
      note.measureBarLeftOffsetX = slot.leftBar?.offsetX ?? null;
      note.measureBarLeftOffsetY = slot.leftBar?.offsetY ?? null;
      note.measureBarRightOffsetX = slot.rightBar?.offsetX ?? null;
      note.measureBarRightOffsetY = slot.rightBar?.offsetY ?? null;
    }

    // The glyphs a line break before this element draws. A bar inside a
    // neume is not at a break, and a right-aligned martyria keeps its bars. A
    // line ends with a bar only after a neume or an inline martyria: after a
    // text box, say, there is nothing to draw it on, so the bar starts the next
    // line whatever the style. A boundary written as several bars then draws
    // each on its own side, so only the start side's own glyph is left here.
    const lineBreak =
      slot.leftBar == null ||
      insideBars.has(slot.leftBar) ||
      isRightAlignedMartyria(element)
        ? null
        : infoOf(slot.leftBar)!;
    if (lineBreak == null) {
      holder.lineBreakBarEnd = null;
      holder.lineBreakBarStart = null;
    } else if (
      element.elementType === ElementType.Martyria ||
      isNote(elements[index - 1]) ||
      isInlineMartyria(elements[index - 1])
    ) {
      // Where bars stay put, the boundary can be several bars on the sides of
      // a martyria, each with its own glyph.
      const { end, start } = barsStayPut
        ? { end: lineBreak.glyph, start: lineBreak.glyph }
        : lineBreak;
      holder.lineBreakBarEnd =
        style.barLineBreak === BarLineBreak.Start ? null : end;
      holder.lineBreakBarStart =
        style.barLineBreak === BarLineBreak.End ? null : start;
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

// Writes both slots without the setters' normalization, which would turn a
// short bar before a split-point neume into a bar inside it, and one before a
// martyria into a bar above it.
export function setBarSlots(
  element: BarHolder,
  left: MeasureBar | null,
  right: MeasureBar | null,
) {
  if (element.measureBarLeft === left && element.measureBarRight === right) {
    return;
  }
  if (element.elementType === ElementType.Note) {
    const note = element as NoteElement;
    const state = note.captureNotationState();
    state.measureBarLeft = left;
    state.measureBarRight = right;
    note.restoreNotationState(state);
  } else {
    const martyria = element as MartyriaElement;
    const state = martyria.captureNotationState();
    state.measureBarLeft = left;
    state.measureBarRight = right;
    martyria.restoreNotationState(state);
  }
}
