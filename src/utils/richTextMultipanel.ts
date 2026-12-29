import { Parser } from 'htmlparser2';

import type {
  RichTextBoxContentKey,
  RichTextBoxElement,
} from '@/models/Element';
import { BUILT_IN_PARAGRAPH_STYLE_IDS } from '@/models/ParagraphStyle';
import { hasHiddenRichTextFootnotes } from '@/services/RichTextFootnotes';
import { isAlignmentOverrideValue } from '@/utils/alignmentOverride';
import { applyHtmlEdits, openingTagHtml } from '@/utils/htmlEdits';
import { richTextParagraphStyleClassName } from '@/utils/richTextParagraphStyleClasses';

type MultipanelContent = Pick<
  RichTextBoxElement,
  'multipanel' | 'content' | 'contentLeft' | 'contentCenter' | 'contentRight'
>;

// The panels the text moves between when Multipanel changes to `multipanel`.
export function getMultipanelMove(multipanel: boolean) {
  return multipanel
    ? ({ source: 'content', destination: 'contentCenter' } as const)
    : ({ source: 'contentCenter', destination: 'content' } as const);
}

// Turning Multipanel on moves the text to the center panel, and turning it off
// moves it back. The text is moved, not copied, since a footnote reference may
// appear only once. The side panels keep their text while it is off. `box`
// already has the new Multipanel setting.
export function getMultipanelChange(
  box: MultipanelContent,
): Partial<RichTextBoxElement> {
  const { source, destination } = getMultipanelMove(box.multipanel);
  if (!box.multipanel) {
    return { [destination]: box[source], [source]: '' };
  }

  const className = richTextParagraphStyleClassName(
    BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText,
  );
  return {
    [source]: '',
    contentLeft: box.contentLeft || `<p class="${className}"></p>`,
    [destination]: centerParagraphs(box[source]),
    contentRight:
      box.contentRight ||
      `<p class="${className}" style="text-align:right;"></p>`,
  };
}

// Whether turning Multipanel off would hide a panel that holds a reference.
export function wouldHideFootnotesWithoutMultipanel(
  element: Pick<
    RichTextBoxElement,
    'multipanel' | 'inline' | RichTextBoxContentKey
  >,
) {
  const box = { ...element, multipanel: false };
  return hasHiddenRichTextFootnotes({ ...box, ...getMultipanelChange(box) });
}

// Centers the top-level paragraphs that have no alignment of their own. Content
// from automation has not been through CKEditor, so its tags can be written in
// any valid way.
function centerParagraphs(html: string) {
  const edits: { start: number; end: number; text: string }[] = [];
  let depth = 0;
  const parser = new Parser({
    onopentag(name, attributes) {
      const style = attributes.style ?? '';
      if (
        depth === 0 &&
        name === 'p' &&
        !/(^|;)\s*text-align\s*:/i.test(style) &&
        !isAlignmentOverrideValue(attributes.align)
      ) {
        const centered = { ...attributes, style: `text-align:center;${style}` };
        edits.push({
          start: parser.startIndex,
          end: parser.endIndex + 1,
          text: openingTagHtml('p', centered),
        });
      }
      depth++;
    },
    onclosetag() {
      depth--;
    },
  });
  parser.end(html);
  return applyHtmlEdits(html, edits);
}
