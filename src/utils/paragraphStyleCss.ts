import type { CSSProperties } from 'vue';

import type { ResolvedParagraphStyle } from '@/models/ParagraphStyle';

import { resolveFontStyle } from './fontStyle';
import { getFontFamilyWithFallback } from './getFontFamilyWithFallback';
import { withZoom } from './withZoom';

/** The CSS of a short text in a paragraph style, at the editor's zoom. */
export function getParagraphStyleCss(style: ResolvedParagraphStyle) {
  const font = resolveFontStyle(style.fontFamily, style.fontStyle);
  return {
    fontSize: withZoom(style.fontSize),
    fontFamily: getFontFamilyWithFallback(font.cssFontFamily),
    fontStyle: font.cssFontStyle,
    fontWeight: font.cssFontWeight,
    color: style.color,
    textDecoration: style.textDecoration ?? undefined,
    WebkitTextStrokeWidth: withZoom(style.strokeWidth),
    WebkitTextStrokeColor: style.strokeColor,
    fontVariantCaps: style.fontVariantCaps ?? undefined,
    fontVariantNumeric: style.fontVariantNumeric ?? undefined,
    fontVariantLigatures: style.fontVariantLigatures ?? undefined,
    fontVariantAlternates: style.fontVariantAlternates ?? undefined,
  } as CSSProperties;
}
