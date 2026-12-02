import { deepEquals } from '@/utils/deepEquals';

import {
  INITIAL_MARTYRIA_LANGUAGE_IDS,
  type InitialMartyriaLanguageId,
} from './InitialMartyriaStyle';
import {
  getRequiredParagraphStyleById,
  ParagraphStyle,
  resolveParagraphStyle,
} from './ParagraphStyle';

/*
 * Fonts for languages whose words carry marks that common text fonts lack:
 * Church Slavonic numerals and words carry combining titla and breathings
 * (U+0483, U+0486), which Old Standard, bundled with the app, draws. A
 * combining mark must come from the same font as its letter, so the whole
 * text is set in the font rather than falling back character by character.
 */
const languageFontFamilies: Partial<Record<InitialMartyriaLanguageId, string>> =
  {
    [INITIAL_MARTYRIA_LANGUAGE_IDS.ChurchSlavonic]: 'Old Standard',
  };

/** The bundled font a language's words are set in, or null for any font. */
export function getInitialMartyriaLanguageFontFamily(
  languageId: InitialMartyriaLanguageId,
) {
  return languageFontFamilies[languageId] ?? null;
}

/**
 * The language's font where text in the paragraph style is set in another
 * font, or null where the paragraph style already uses it or the language
 * needs no particular font. Fonts are not inspected for the glyphs they
 * have: a font other than the language's own may draw its marks, but the
 * language's font is the one known to.
 */
export function getMissingInitialMartyriaLanguageFont(
  languageId: InitialMartyriaLanguageId,
  paragraphStyleId: string,
  paragraphStyles: ParagraphStyle[],
) {
  const fontFamily = getInitialMartyriaLanguageFontFamily(languageId);
  return fontFamily == null ||
    resolveParagraphStyle(paragraphStyles, paragraphStyleId).fontFamily ===
      fontFamily
    ? null
    : fontFamily;
}

/**
 * The paragraph style that sets a language's text in its font: a style
 * based on the given one that changes only the font. One the document
 * already has is reused; otherwise one is created, named by `getName` from
 * the style it is based on, and added to the returned list. A paragraph
 * style that already uses the font, or a language that needs none, is
 * returned unchanged.
 *
 * The given paragraph style itself is never changed, since other initial
 * martyria styles, or text elsewhere in the document, may use it.
 */
export function withInitialMartyriaLanguageFont(
  languageId: InitialMartyriaLanguageId,
  paragraphStyleId: string,
  paragraphStyles: ParagraphStyle[],
  getName: (parent: ParagraphStyle) => string,
) {
  const fontFamily = getMissingInitialMartyriaLanguageFont(
    languageId,
    paragraphStyleId,
    paragraphStyles,
  );
  if (fontFamily == null) {
    return { paragraphStyleId, paragraphStyles };
  }

  const overrides = { fontFamily };
  const existing = paragraphStyles.find(
    (style) =>
      !style.builtIn &&
      style.parentStyleId === paragraphStyleId &&
      deepEquals(style.overrides, overrides),
  );
  if (existing != null) {
    return { paragraphStyleId: existing.id, paragraphStyles };
  }

  const created = new ParagraphStyle();
  created.displayName = getName(
    getRequiredParagraphStyleById(paragraphStyles, paragraphStyleId),
  );
  created.parentStyleId = paragraphStyleId;
  created.overrides = overrides;
  return {
    paragraphStyleId: created.id,
    paragraphStyles: [...paragraphStyles, created],
  };
}
