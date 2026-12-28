import { quoteFontFamilyList } from './fontFamily';
import type { ResolvedFontStyle } from './fontStyle';

const TEXT_FALLBACK_FAMILY = 'Source Serif';

// The CSS family list text is drawn with. The bundled text family comes right
// after the requested one, so that characters a face lacks look the same on
// every platform instead of using the system's default font. (Polytonic Greek
// still can: Source Serif does not cover it.) Extra fallbacks, such as the neume
// font for notation glyphs typed into lyrics, come last: when the requested
// family is not installed, the next one supplies the line metrics, and a neume
// font's are much taller than a text font's.
export function getFontFamilyWithFallback(
  family: string,
  ...fallbacks: string[]
) {
  return quoteFontFamilyList([
    ...new Set([family, TEXT_FALLBACK_FAMILY, ...fallbacks]),
  ]);
}

// The CSS font shorthand for measuring text on a canvas. To measure widths, pass
// the same extra fallbacks the text is drawn with. Vertical font metrics do not
// need them: those come from the first available family.
export function composeFontCss(
  font: ResolvedFontStyle,
  fontSize: number,
  ...fallbacks: string[]
) {
  return `${font.cssFontStyle} normal ${font.cssFontWeight} ${fontSize}px ${getFontFamilyWithFallback(font.cssFontFamily, ...fallbacks)}`;
}

// Bundled neume fonts are also registered under a <family>Legacy name in
// app.css; neume widgets use that name.
export function getLegacyNeumeFontFamily(family: string) {
  return family + 'Legacy';
}
