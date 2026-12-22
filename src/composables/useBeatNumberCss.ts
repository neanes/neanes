import { computed, type CSSProperties } from 'vue';

import type { PageSetup } from '@/models/PageSetup';
import type { ParagraphStyle } from '@/models/ParagraphStyle';
import { resolveBeatNumberStyle } from '@/services/BeatNumbers';
import { getParagraphStyleCss } from '@/utils/paragraphStyleCss';

/**
 * The CSS of beat numbers, shared by all the notes of a score. The sizes are in
 * em, so the numbers follow the zoom and the smaller neumes of alternate lines.
 */
export function useBeatNumberCss(
  paragraphStyles: () => ParagraphStyle[],
  pageSetup: () => PageSetup,
) {
  return computed<CSSProperties>(() => {
    const style = resolveBeatNumberStyle(paragraphStyles());
    return {
      ...getParagraphStyleCss(style),
      fontSize: `${style.fontSize / pageSetup().neumeDefaultFontSize}em`,
      WebkitTextStrokeWidth: `${style.strokeWidth / style.fontSize}em`,
    };
  });
}
