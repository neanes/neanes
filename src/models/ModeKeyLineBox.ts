import type { InitialMartyriaInkBounds } from './InitialMartyriaLayout';

/**
 * The top and bottom of a standalone mode key relative to its text baseline.
 * As in a text box, the font's ascent and descent are centered in the line
 * height. The signs of the mode key are left out, so every mode key with the
 * same typography has the same height and baseline, and signs may stick out.
 */
export function getModeKeyLineBox(
  /** A multiple of the font size; null is the font's own line height. */
  lineHeight: number | null,
  fontSize: number,
  font: { ascent: number; descent: number },
) {
  const height =
    lineHeight == null ? font.ascent + font.descent : lineHeight * fontSize;
  const baseline = (height + font.ascent - font.descent) / 2;

  return { top: -baseline, bottom: height - baseline };
}

/**
 * How far the ink of a mode key sticks out of its line box, which a preview
 * needs as padding to keep it clear of the rows around it.
 */
export function getModeKeyInkOverflow(
  box: { top: number; bottom: number },
  ink: InitialMartyriaInkBounds,
) {
  return {
    top: Math.max(0, box.top - ink.top),
    bottom: Math.max(0, ink.bottom - box.bottom),
  };
}
