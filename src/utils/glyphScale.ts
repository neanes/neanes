/**
 * How a line or element is drawn: a point at x is drawn at
 * origin + (x - origin) * scale.
 */
export interface GlyphScale {
  glyphScale: number;
  glyphScaleOrigin: number;
}

/** Where an unscaled x coordinate is drawn. */
export function toDrawnX(
  { glyphScale, glyphScaleOrigin }: GlyphScale,
  x: number,
) {
  return glyphScale === 1
    ? x
    : glyphScaleOrigin + (x - glyphScaleOrigin) * glyphScale;
}

/** The unscaled x coordinate that is drawn at `x`. */
export function toUnscaledX(
  { glyphScale, glyphScaleOrigin }: GlyphScale,
  x: number,
) {
  return glyphScale === 1
    ? x
    : glyphScaleOrigin + (x - glyphScaleOrigin) / glyphScale;
}
