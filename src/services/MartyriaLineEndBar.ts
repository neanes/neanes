// Spacing for a bar drawn after a martyria that ends a line: the martyria's own
// right bar, or the end-of-line glyph of the bar that starts the next line. Also
// for a bar directly before a right-aligned martyria. Every value is in the
// martyria's own frame: x from the left edge of the martyria's box, and y
// relative to the martyria's baseline, so the martyria's vertical offset moves
// the martyria and the bar together.

export interface LineEndBarBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function overlapVertically(a: LineEndBarBox, b: LineEndBarBox) {
  return a.top < b.bottom && b.top < a.bottom;
}

/**
 * The gap from the end of the martyria's content to the bar's origin. Each
 * martyria region keeps the clearance from the bar regions at its height;
 * regions at other heights do not push the bar. The gap is never less than
 * the ordinary terminal spacing.
 *
 * @param martyriaBoxes the martyria's drawn ink regions
 * @param contentEnd where the martyria's content ends, before an own bar
 * @param barBoxes the bar's ink regions, relative to the bar's origin
 */
export function getLineEndBarGap(
  martyriaBoxes: readonly LineEndBarBox[],
  contentEnd: number,
  barBoxes: readonly LineEndBarBox[],
  clearance: number,
  terminalSpacing: number,
) {
  let gap = terminalSpacing;
  for (const martyriaBox of martyriaBoxes) {
    for (const barBox of barBoxes) {
      if (overlapVertically(martyriaBox, barBox)) {
        gap = Math.max(
          gap,
          martyriaBox.right + clearance - contentEnd - barBox.left,
        );
      }
    }
  }
  return gap;
}

/**
 * The room the line needs past the martyria's box: up to the farther of the
 * martyria's own ink and the bar's trailing edge, the bar placed at gap after
 * the content. An own bar's advance is already in the box (contentEnd is the
 * box width less that advance); the end-of-line glyph of the next line's bar
 * is not (contentEnd is the box width).
 *
 * @param barExtent how far the bar reaches past its origin: its advance, or
 * its ink where that reaches farther
 */
export function getLineEndBarReservation(
  boxWidth: number,
  contentEnd: number,
  martyriaInkRight: number,
  gap: number,
  barExtent: number,
) {
  return Math.max(martyriaInkRight, contentEnd + gap + barExtent) - boxWidth;
}

/**
 * How far the end-of-line glyph moves to end at the right margin. It only
 * ever moves outward: when the line is too full for that, the glyph keeps its
 * clearance from the martyria and the line overflows instead.
 *
 * @param naturalLeft the glyph's origin at its gap
 * @param targetLeft the origin at which the glyph's extent ends at the margin
 */
export function getLineEndBarSnapOffset(
  naturalLeft: number,
  targetLeft: number,
) {
  return Math.max(0, targetLeft - naturalLeft);
}

/**
 * The gap between a bar directly before a martyria and the start of the
 * martyria's content, at x 0: the counterpart of getLineEndBarGap. It is
 * measured from the end of the bar's advance.
 *
 * @param martyriaBoxes the martyria's drawn ink regions, without the bar
 * @param barBoxes the bar's ink regions, relative to the bar's origin
 */
export function getLeadingBarGap(
  martyriaBoxes: readonly LineEndBarBox[],
  barBoxes: readonly LineEndBarBox[],
  barAdvance: number,
  clearance: number,
  terminalSpacing: number,
) {
  let gap = terminalSpacing;
  for (const martyriaBox of martyriaBoxes) {
    for (const barBox of barBoxes) {
      if (overlapVertically(martyriaBox, barBox)) {
        gap = Math.max(
          gap,
          barBox.right - barAdvance + clearance - martyriaBox.left,
        );
      }
    }
  }
  return gap;
}
