import {
  type ModeKeyModelAttributes,
  rewriteModeKeyAttributesInHtml,
} from '@/ckeditor-plugins/insertmodekey/modekeydata';
import type {
  AlternateLineElement,
  AnnotationElement,
  DropCapElement,
  ModeKeyElement,
  NoteElement,
  RichTextBoxElement,
  ScoreElement,
  TextBoxElement,
} from '@/models/Element';
import { ElementType, RICH_TEXT_BOX_CONTENT_KEYS } from '@/models/Element';
import type {
  ModeKeyContentItem,
  ModeKeyTextItem,
} from '@/models/ModeKeyContent';
import {
  BUILT_IN_PARAGRAPH_STYLE_IDS,
  getTextBoxParagraphStyleFallbackId,
} from '@/models/ParagraphStyle';

import { rewriteRichTextParagraphStyleClasses } from './richTextParagraphStyleClasses';

// This module owns the map of every paragraph-style reference an element
// graph can carry: which fields hold style ids, which rich text HTML carries
// style classes, each surface's built-in fallback, and how to recurse into
// annotations and alternate lines. Clipboard sanitization and style deletion
// share this map and differ only in their resolver policies.
export interface ParagraphStyleReferenceResolvers {
  // Direct style-id fields (paragraphStyleId, lyricsParagraphStyleId).
  // Return the replacement id, or null to keep the current one.
  resolveStyleId(styleId: string, fallbackStyleId: string): string | null;
  // Style classes inside rich text HTML. Return the replacement id, or null
  // to leave the class untouched.
  resolveRichTextStyleId(
    styleId: string,
    fallbackStyleId: string,
  ): string | null;
}

// Text in a mode key without a style of its own looks like the mode name, so
// its fallback is no style id at all.
const NO_STYLE_ID = '';

interface Remap<T extends ScoreElement> {
  target: T;
  newValues: Partial<T>;
}

export type ParagraphStyleReferenceRemap =
  | Remap<TextBoxElement>
  | Remap<RichTextBoxElement>
  | Remap<NoteElement>
  | Remap<AnnotationElement>
  | Remap<DropCapElement>
  | Remap<ModeKeyElement>;

export function planParagraphStyleReferenceRemap(
  element: ScoreElement,
  resolvers: ParagraphStyleReferenceResolvers,
): ParagraphStyleReferenceRemap[] {
  const remaps: ParagraphStyleReferenceRemap[] = [];

  collectRemaps(element, resolvers, remaps);

  return remaps;
}

/** The same array when no style changes. */
function remapModeKeyContent(
  content: ModeKeyContentItem[] | null,
  resolvers: ParagraphStyleReferenceResolvers,
) {
  let isChanged = false;
  const remapped = content?.map((item) => {
    if (item.kind !== 'text' || item.paragraphStyleId == null) {
      return item;
    }
    const styleId = resolvers.resolveStyleId(
      item.paragraphStyleId,
      NO_STYLE_ID,
    );
    if (styleId == null) {
      return item;
    }
    isChanged = true;
    const next: ModeKeyTextItem = { ...item, paragraphStyleId: styleId };
    if (styleId === NO_STYLE_ID) {
      delete next.paragraphStyleId;
    }
    return next;
  });

  return isChanged ? remapped! : content;
}

function remapEmbeddedModeKey(
  attributes: ModeKeyModelAttributes,
  resolvers: ParagraphStyleReferenceResolvers,
) {
  // Reading the attributes has already dropped content that is not valid.
  const content = (attributes.modeKeyContent ?? null) as
    ModeKeyContentItem[] | null;
  const modeKeyContent = remapModeKeyContent(content, resolvers);

  return modeKeyContent === content
    ? attributes
    : { ...attributes, modeKeyContent };
}

function collectRemaps(
  element: ScoreElement,
  resolvers: ParagraphStyleReferenceResolvers,
  remaps: ParagraphStyleReferenceRemap[],
) {
  switch (element.elementType) {
    case ElementType.Note: {
      const note = element as NoteElement;
      const lyricsParagraphStyleId = resolvers.resolveStyleId(
        note.lyricsParagraphStyleId,
        BUILT_IN_PARAGRAPH_STYLE_IDS.Lyrics,
      );

      if (lyricsParagraphStyleId != null) {
        remaps.push({ target: note, newValues: { lyricsParagraphStyleId } });
      }

      for (const annotation of note.annotations) {
        collectRemaps(annotation, resolvers, remaps);
      }

      for (const alternateLine of note.alternateLines) {
        collectRemaps(alternateLine, resolvers, remaps);
      }
      break;
    }
    case ElementType.Annotation: {
      const annotation = element as AnnotationElement;
      const text = rewriteRichTextParagraphStyleClasses(
        annotation.text,
        (styleId) =>
          resolvers.resolveRichTextStyleId(
            styleId,
            BUILT_IN_PARAGRAPH_STYLE_IDS.Annotation,
          ),
      );

      if (text !== annotation.text) {
        remaps.push({ target: annotation, newValues: { text } });
      }
      break;
    }
    case ElementType.RichTextBox: {
      const richTextBox = element as RichTextBoxElement;
      const fallbackStyleId = getTextBoxParagraphStyleFallbackId(
        richTextBox.inline,
      );
      const newValues: Partial<RichTextBoxElement> = {};

      for (const contentKey of RICH_TEXT_BOX_CONTENT_KEYS) {
        const html = rewriteModeKeyAttributesInHtml(
          rewriteRichTextParagraphStyleClasses(
            richTextBox[contentKey],
            (styleId) =>
              resolvers.resolveRichTextStyleId(styleId, fallbackStyleId),
          ),
          (attributes) => remapEmbeddedModeKey(attributes, resolvers),
        );

        if (html !== richTextBox[contentKey]) {
          newValues[contentKey] = html;
        }
      }

      if (Object.keys(newValues).length > 0) {
        remaps.push({ target: richTextBox, newValues });
      }
      break;
    }
    case ElementType.TextBox: {
      const textBox = element as TextBoxElement;
      const paragraphStyleId = resolvers.resolveStyleId(
        textBox.paragraphStyleId,
        getTextBoxParagraphStyleFallbackId(textBox.inline),
      );

      if (paragraphStyleId != null) {
        remaps.push({ target: textBox, newValues: { paragraphStyleId } });
      }
      break;
    }
    case ElementType.DropCap: {
      const dropCap = element as DropCapElement;
      const paragraphStyleId = resolvers.resolveStyleId(
        dropCap.paragraphStyleId,
        BUILT_IN_PARAGRAPH_STYLE_IDS.DropCap,
      );

      if (paragraphStyleId != null) {
        remaps.push({ target: dropCap, newValues: { paragraphStyleId } });
      }
      break;
    }
    case ElementType.ModeKey: {
      const modeKey = element as ModeKeyElement;
      const content = remapModeKeyContent(modeKey.content, resolvers);

      if (content !== modeKey.content) {
        remaps.push({ target: modeKey, newValues: { content } });
      }
      break;
    }
    case ElementType.AlternateLine: {
      for (const child of (element as AlternateLineElement).elements) {
        collectRemaps(child, resolvers, remaps);
      }
      break;
    }
  }
}
