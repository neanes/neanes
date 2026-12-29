import {
  extractMusicSignsFromHtml,
  type MusicSignData,
} from '@/ckeditor-plugins/musicsign/musicsigndata';
import type {
  ResolvedMartyriaSign,
  RichTextBoxContentKey,
  RichTextBoxElement,
} from '@/models/Element';
import { activeRichTextContentKeys } from '@/services/RichTextFootnotes';

export interface BoxMusicSign {
  contentKey: RichTextBoxContentKey;
  /** The sign's place among the signs of its panel. */
  index: number;
  sign: MusicSignData;
  /** What layout worked out for a martyria, once it has run. */
  resolved: ResolvedMartyriaSign | null;
}

/** The martyrias and tempos of a box, in the order they set the music. */
export function getMusicSigns(
  box: Readonly<RichTextBoxElement>,
): BoxMusicSign[] {
  return activeRichTextContentKeys(box).flatMap((contentKey) =>
    extractMusicSignsFromHtml(box[contentKey]).map((sign, index) => ({
      contentKey,
      index,
      sign,
      resolved: box.resolvedMusicSigns[contentKey]?.[index] ?? null,
    })),
  );
}
