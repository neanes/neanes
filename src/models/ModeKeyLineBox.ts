import { TextBoxAlignment } from './Element';
import type { InitialMartyriaLayout } from './InitialMartyriaLayout';

/**
 * The top and bottom of a mode key relative to its text baseline.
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

  return {
    top: -baseline,
    bottom: height - baseline,
    // The part of the line height below the font's descent. It is negative
    // when the line height is less than the font's own.
    halfLeading: height - baseline - font.descent,
  };
}

/**
 * Whether a standalone mode key runs into the ambitus and tempo at the right end
 * of its line, or past the line. Centered text is centered in the whole line, so
 * it needs the room of the accessories on both sides.
 */
export function isModeKeyTooWide(
  {
    mainWidth,
    rightAccessoryWidth,
  }: { mainWidth: number; rightAccessoryWidth: number },
  alignment: TextBoxAlignment,
  lineWidth: number,
) {
  const reserved =
    alignment === TextBoxAlignment.Center
      ? 2 * rightAccessoryWidth
      : rightAccessoryWidth;

  return mainWidth + reserved > lineWidth;
}

/**
 * How far the ink of a mode key sticks out of its line box, which a preview
 * needs as padding to keep it clear of the rows around it.
 */
export function getModeKeyInkOverflow(geometry: {
  top: number;
  bottom: number;
  layout: Pick<InitialMartyriaLayout, 'inkBounds'>;
}) {
  const { inkBounds } = geometry.layout;

  return {
    top: Math.max(0, geometry.top - inkBounds.top),
    bottom: Math.max(0, inkBounds.bottom - geometry.bottom),
  };
}
