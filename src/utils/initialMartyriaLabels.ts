import type { Namespace, SelectorParam, TFunction } from 'i18next';

import { getInitialMartyriaLanguageFontFamily } from '@/models/InitialMartyriaLanguageFonts';
import {
  INITIAL_MARTYRIA_LANGUAGE_IDS,
  INITIAL_MARTYRIA_LETTERINGS,
  type InitialMartyriaLanguageId,
  type InitialMartyriaStyle,
} from '@/models/InitialMartyriaStyle';
import {
  getParagraphStyleDisplayName,
  type ParagraphStyle,
} from '@/models/ParagraphStyle';
import { quoteFontFamily } from '@/utils/fontFamily';
import { getNextAvailableStyleName } from '@/utils/styleNames';

type DialogSelector = SelectorParam<'dialog'>;
type Translate = TFunction<Namespace>;

const languageNameSelectors: Record<InitialMartyriaLanguageId, DialogSelector> =
  {
    [INITIAL_MARTYRIA_LANGUAGE_IDS.Greek]: ($) =>
      $.dialog.initialMartyriaStyles.languages.greek,
    [INITIAL_MARTYRIA_LANGUAGE_IDS.English]: ($) =>
      $.dialog.initialMartyriaStyles.languages.english,
    [INITIAL_MARTYRIA_LANGUAGE_IDS.Spanish]: ($) =>
      $.dialog.initialMartyriaStyles.languages.spanish,
    [INITIAL_MARTYRIA_LANGUAGE_IDS.ChurchSlavonic]: ($) =>
      $.dialog.initialMartyriaStyles.languages.churchSlavonic,
    [INITIAL_MARTYRIA_LANGUAGE_IDS.Russian]: ($) =>
      $.dialog.initialMartyriaStyles.languages.russian,
    [INITIAL_MARTYRIA_LANGUAGE_IDS.Arabic]: ($) =>
      $.dialog.initialMartyriaStyles.languages.arabic,
    [INITIAL_MARTYRIA_LANGUAGE_IDS.Romanian]: ($) =>
      $.dialog.initialMartyriaStyles.languages.romanian,
    [INITIAL_MARTYRIA_LANGUAGE_IDS.Indonesian]: ($) =>
      $.dialog.initialMartyriaStyles.languages.indonesian,
  };

/**
 * The inline style for text in a language's own words (its numerals,
 * readings, and mode names) shown in the interface, or undefined where the
 * interface font serves.
 */
export function getInitialMartyriaLanguageTextStyle(
  languageId: InitialMartyriaLanguageId,
) {
  const fontFamily = getInitialMartyriaLanguageFontFamily(languageId);
  return fontFamily == null
    ? undefined
    : { fontFamily: `${quoteFontFamily(fontFamily)}, serif` };
}

export function getInitialMartyriaLanguageName(
  t: Translate,
  languageId: InitialMartyriaLanguageId,
) {
  return t(languageNameSelectors[languageId], { ns: 'dialog' });
}

/**
 * The name of a paragraph style that sets a language's initial martyria in
 * its own font, after the paragraph style it is based on, numbered if taken.
 */
export function getInitialMartyriaLanguageParagraphStyleName(
  t: Translate,
  languageId: InitialMartyriaLanguageId,
  parent: ParagraphStyle,
  paragraphStyles: ParagraphStyle[],
) {
  return getNextAvailableStyleName(
    t(($) => $.dialog.initialMartyriaStyles.languageParagraphStyleName, {
      ns: 'dialog',
      style: getParagraphStyleDisplayName(parent, t),
      language: getInitialMartyriaLanguageName(t, languageId),
    }),
    paragraphStyles.map((style) => getParagraphStyleDisplayName(style, t)),
  );
}

const neumeFontStyleNameSelector: DialogSelector = ($) =>
  $.dialog.initialMartyriaStyles.neumeFontStyleName;

type StyleNameSource = Pick<InitialMartyriaStyle, 'lettering' | 'structure'>;

/**
 * The selector of the name a new style is given before any number is added:
 * its language, or the neume font for a style lettered in it.
 */
export function getInitialMartyriaStyleBaseNameSelector(
  style: StyleNameSource,
) {
  return style.lettering === INITIAL_MARTYRIA_LETTERINGS.MusicFont
    ? neumeFontStyleNameSelector
    : languageNameSelectors[style.structure.languageId];
}

/** The name of a style just added: its base name, numbered if taken. */
export function getNewInitialMartyriaStyleName(
  t: Translate,
  style: StyleNameSource,
  takenNames: Iterable<string>,
) {
  return getNextAvailableStyleName(
    t(getInitialMartyriaStyleBaseNameSelector(style), { ns: 'dialog' }),
    takenNames,
  );
}
