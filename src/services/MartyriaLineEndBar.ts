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
 * The gap between a martyria and a bar on either side of it: from the end of
 * the one on the left to the origin of the one on the right. Each ink region
 * on the left keeps the clearance from the regions on the right at its height;
 * regions at other heights do not push them apart. The gap is never less than
 * the ordinary terminal spacing.
 *
 * @param leftBoxes the ink regions of the one on the left
 * @param leftEnd where the one on the left ends: a martyria's content, before
 * an own bar, or a bar's advance
 * @param rightBoxes the ink regions of the one on the right, relative to its
 * origin
 */
export function getMartyriaBarGap(
  leftBoxes: readonly LineEndBarBox[],
  leftEnd: number,
  rightBoxes: readonly LineEndBarBox[],
  clearance: number,
  terminalSpacing: number,
) {
  let gap = terminalSpacing;
  for (const left of leftBoxes) {
    for (const right of rightBoxes) {
      if (overlapVertically(left, right)) {
        gap = Math.max(gap, left.right + clearance - leftEnd - right.left);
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
