import i18next from 'i18next';

import { resources } from '@/i18n';
import { getNextAvailableStyleName } from '@/utils/styleNames';

import {
  getParagraphStyleDisplayName,
  type ParagraphStyle,
  resolveParagraphStyle,
  withDerivedParagraphStyle,
} from './ParagraphStyle';

/**
 * The paragraph style that gives an initial martyria a line height: the given
 * one if it already has it, otherwise a style based on it that changes only
 * the line height. The given style is not changed, since text elsewhere in the
 * document may use it.
 */
export function withInitialMartyriaLineHeight(
  lineHeight: number,
  paragraphStyleId: string,
  paragraphStyles: ParagraphStyle[],
) {
  if (
    resolveParagraphStyle(paragraphStyles, paragraphStyleId).lineHeight ===
    lineHeight
  ) {
    return { paragraphStyleId, paragraphStyles };
  }

  return withDerivedParagraphStyle(
    paragraphStyleId,
    { lineHeight },
    paragraphStyles,
    (parent) => getName(parent, paragraphStyles),
  );
}

/*
 * i18next is not initialized in unit tests, and there the English name is
 * used.
 */
function getName(parent: ParagraphStyle, paragraphStyles: ParagraphStyle[]) {
  const getDisplayName = (style: ParagraphStyle) =>
    i18next.isInitialized
      ? getParagraphStyleDisplayName(style, i18next.t)
      : style.displayName;
  const style = getDisplayName(parent);

  return getNextAvailableStyleName(
    i18next.isInitialized
      ? i18next.t(
          ($) => $.dialog.initialMartyriaStyles.lineHeightParagraphStyleName,
          { ns: 'dialog', style },
        )
      : resources.en.dialog.initialMartyriaStyles.lineHeightParagraphStyleName.replace(
          '{{style}}',
          style,
        ),
    paragraphStyles.map(getDisplayName),
  );
}
