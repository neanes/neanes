import {
  getModeKeyModelAttributes,
  locateModeKeysInHtml,
} from '@/ckeditor-plugins/insertmodekey/modekeydata';
import {
  locateMusicSignsInHtml,
  type MusicSignData,
} from '@/ckeditor-plugins/musicsign/musicsigndata';
import type {
  ModeKeyElement,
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

/** What sets the music in a box: a sign, or an embedded mode key. */
export type BoxMusicItem = BoxMusicSign | { modeKey: ModeKeyElement };

/** The mode keys, martyrias and tempos of one panel, in text order. */
function getHtmlMusic(
  html: string,
): ({ sign: MusicSignData } | { modeKey: ModeKeyElement })[] {
  const signs = locateMusicSignsInHtml(html).map(({ data: sign, start }) => ({
    start,
    item: { sign },
  }));
  const modeKeys = locateModeKeysInHtml(html).map(({ element, start }) => ({
    start,
    item: { modeKey: element },
  }));
  return [...signs, ...modeKeys]
    .sort((a, b) => a.start - b.start)
    .map(({ item }) => item);
}

/**
 * Changes whenever the music that the text sets does, which includes moving a
 * sign to the other side of a mode key.
 */
export function getMusicSignature(html: string) {
  return JSON.stringify(
    getHtmlMusic(html).map((item) =>
      'sign' in item ? item : getModeKeyModelAttributes(item.modeKey),
    ),
  );
}

/** The mode keys, martyrias and tempos of a box, in text order. */
export function getBoxMusic(box: Readonly<RichTextBoxElement>): BoxMusicItem[] {
  return activeRichTextContentKeys(box).flatMap((contentKey) => {
    let signCount = 0;
    return getHtmlMusic(box[contentKey]).map((item) => {
      if ('modeKey' in item) {
        return item;
      }
      const index = signCount++;
      return {
        contentKey,
        index,
        sign: item.sign,
        resolved: box.resolvedMusicSigns[contentKey]?.[index] ?? null,
      };
    });
  });
}

const isSign = (item: BoxMusicItem): item is BoxMusicSign => 'sign' in item;

/** The martyrias and tempos of a box, in text order. */
export function getMusicSigns(
  box: Readonly<RichTextBoxElement>,
): BoxMusicSign[] {
  return getBoxMusic(box).filter(isSign);
}

/**
 * The signs of a box on each side of its last mode key. The key starts the
 * music afresh, so only the signs after it act on what follows the box.
 */
export function splitMusicSignsAtModeKey(box: Readonly<RichTextBoxElement>) {
  const music = getBoxMusic(box);
  const next = music.findLastIndex((item) => !isSign(item)) + 1;
  return {
    before: music.slice(0, next).filter(isSign),
    after: music.slice(next).filter(isSign),
  };
}
