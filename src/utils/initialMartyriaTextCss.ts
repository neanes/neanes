import type { InitialMartyriaAppearance } from '@/models/InitialMartyriaStyle';

import { resolveFontStyle } from './fontStyle';
import { getFontFamilyWithFallback } from './getFontFamilyWithFallback';

export function getFaceCss(fontFamily: string, fontStyle: string) {
  const font = resolveFontStyle(fontFamily, fontStyle);
  return {
    fontFamily: getFontFamilyWithFallback(font.cssFontFamily),
    fontStyle: font.cssFontStyle,
    fontWeight: font.cssFontWeight,
  };
}

/** The OpenType features a text appearance carries; glyphs never set them. */
export function getFontVariantCss(appearance: InitialMartyriaAppearance) {
  return {
    fontVariantCaps: appearance.fontVariantCaps,
    fontVariantNumeric: appearance.fontVariantNumeric,
    fontVariantLigatures: appearance.fontVariantLigatures,
    fontVariantAlternates: appearance.fontVariantAlternates,
  };
}

/**
 * Everything but the size that shapes a text, so that the text the layout
 * measures and the text the mode key draws cannot differ.
 */
export function getTextShapingCss(appearance: InitialMartyriaAppearance) {
  return {
    ...getFaceCss(appearance.fontFamily, appearance.fontStyle),
    ...getFontVariantCss(appearance),
  };
}
