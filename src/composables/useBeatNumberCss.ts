import { computed, type CSSProperties } from 'vue';

import type { PageSetup } from '@/models/PageSetup';
import type { ParagraphStyle } from '@/models/ParagraphStyle';
import { resolveBeatNumberStyle } from '@/services/BeatNumbers';
import { getParagraphStyleCss } from '@/utils/paragraphStyleCss';

/** The CSS of beat numbers, on the main line and on alternate lines. */
export interface BeatNumberCss {
  main: CSSProperties;
  alternate: CSSProperties;
}

/** One pair of styles for all the notes of a score. */
export function useBeatNumberCss(
  paragraphStyles: () => ParagraphStyle[],
  pageSetup: () => PageSetup,
) {
  return computed<BeatNumberCss>(() => {
    const style = resolveBeatNumberStyle(paragraphStyles());
    const { alternateLineDefaultFontSize, neumeDefaultFontSize } = pageSetup();
    const scale = alternateLineDefaultFontSize / neumeDefaultFontSize;
    return {
      main: getParagraphStyleCss(style),
      alternate: getParagraphStyleCss({
        ...style,
        fontSize: style.fontSize * scale,
        strokeWidth: style.strokeWidth * scale,
      }),
    };
  });
}
