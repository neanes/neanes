import { Parser } from 'htmlparser2';

import type { RichTextBoxElement } from '@/models/Element';
import { BUILT_IN_PARAGRAPH_STYLE_IDS } from '@/models/ParagraphStyle';
import { applyEdits, richTextFootnoteIds } from '@/services/RichTextFootnotes';
import { richTextParagraphStyleClassName } from '@/utils/richTextParagraphStyleClasses';

type MultipanelContent = Pick<
  RichTextBoxElement,
  'multipanel' | 'content' | 'contentLeft' | 'contentCenter' | 'contentRight'
>;

// Turning Multipanel on moves the text to the center panel, and turning it off
// moves it back. The text is moved, not copied, since a footnote reference may
// appear only once. The side panels keep their text while it is off. `box`
// already has the new Multipanel setting.
export function getMultipanelChange(
  box: MultipanelContent,
): Partial<RichTextBoxElement> {
  if (!box.multipanel) {
    return { content: box.contentCenter, contentCenter: '' };
  }

  const className = richTextParagraphStyleClassName(
    BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText,
  );
  return {
    content: '',
    contentLeft: box.contentLeft || `<p class="${className}"></p>`,
    contentCenter: centerParagraphs(box.content),
    contentRight:
      box.contentRight ||
      `<p class="${className}" style="text-align:right;"></p>`,
  };
}

// Turning Multipanel off would hide these references.
export function hasSidePanelFootnotes(
  box: Pick<RichTextBoxElement, 'contentLeft' | 'contentRight'>,
) {
  return [box.contentLeft, box.contentRight].some(
    (html) => richTextFootnoteIds(html).length > 0,
  );
}

// Centers the top-level paragraphs that have no alignment of their own.
function centerParagraphs(html: string) {
  const edits: { start: number; end: number; text: string }[] = [];
  let depth = 0;
  const parser = new Parser({
    onopentag(name, attributes) {
      const style = attributes.style ?? '';
      if (depth === 0 && name === 'p' && !/(^|;)\s*text-align:/.test(style)) {
        const start = parser.startIndex;
        const end = parser.endIndex + 1;
        const tag = html.slice(start, end);
        edits.push({
          start,
          end,
          text:
            attributes.style === undefined
              ? tag.replace(/^<p/, '<p style="text-align:center;"')
              : tag.replace(/style="/, 'style="text-align:center;'),
        });
      }
      depth++;
    },
    onclosetag() {
      depth--;
    },
  });
  parser.end(html);
  return applyEdits(html, edits);
}
