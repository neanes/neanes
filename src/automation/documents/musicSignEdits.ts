import {
  type MusicSignData,
  readMusicSign,
} from '@/ckeditor-plugins/musicsign/musicsigndata';
import { TempoElement } from '@/models/Element';
import type { TempoSign } from '@/models/Neumes';
import type { BoxMusicSign } from '@/utils/richTextMusicSigns';

import {
  addDefaultFthoraInterpretations,
  assertSingleMartyriaTempo,
} from './martyriaEditRules';

/**
 * The sign with validated API properties applied. Omitted BPM and fthora
 * interpretations follow the same rules as those of score elements.
 */
export function editMusicSign(
  sign: MusicSignData | Pick<MusicSignData, 'kind'>,
  properties: Record<string, unknown>,
  reset: string[] = [],
): MusicSignData {
  const current: Record<string, unknown> = { ...sign };
  if (reset.some((key) => Object.hasOwn(properties, key))) {
    throw new Error('INVALID_ELEMENT_EDIT');
  }
  const change: Record<string, unknown> = {
    ...Object.fromEntries(reset.map((key) => [key, null])),
    ...properties,
  };
  // The API writes a normal line height as null, as for other text.
  if (properties.lineHeight === null) {
    change.lineHeight = 'normal';
  }
  addDefaultFthoraInterpretations(change, current);

  const next: Record<string, unknown> = { ...current, ...change };
  if (sign.kind === 'martyria') {
    next.auto ??= true;
    if (next.auto === true) {
      if (change.note != null || change.scale != null) {
        throw new Error(
          'INVALID_ELEMENT_EDIT: An automatic martyria takes its note and scale from the music. Set auto:false to choose them.',
        );
      }
      next.note = null;
      next.scale = null;
    } else if (next.note == null || next.scale == null) {
      throw new Error(
        'INVALID_ELEMENT_EDIT: A martyria with auto:false requires note and scale.',
      );
    }
  }

  assertSingleMartyriaTempo(next);
  const tempo = next.neume ?? next.tempoLeft ?? next.tempo ?? next.tempoRight;
  if (tempo != null) {
    next.bpm ??= TempoElement.getDefaultBpm(tempo as TempoSign);
  }

  const edited = readMusicSign(next);
  if (edited === null) {
    throw new Error('INVALID_ELEMENT_EDIT: A tempo requires neume.');
  }
  return edited;
}

/**
 * A sign as the API shows it, with the note layout gave an automatic martyria.
 * A martyria in error has no such note: its resolved values are placeholders.
 */
export function projectMusicSign({
  contentKey,
  index,
  sign: { kind, lineHeight, ...fields },
  resolved,
}: BoxMusicSign) {
  return {
    contentKey,
    index,
    signType: kind,
    ...fields,
    ...(lineHeight !== undefined && {
      lineHeight: lineHeight === 'normal' ? null : lineHeight,
    }),
    ...(resolved !== null &&
      !resolved.error && {
        note: resolved.note,
        scale: resolved.scale,
        rootSign: resolved.rootSign,
      }),
  };
}
