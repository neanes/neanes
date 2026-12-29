import {
  type MusicSignData,
  readMusicSign,
} from '@/ckeditor-plugins/musicsign/musicsigndata';
import { TempoElement } from '@/models/Element';
import type { Fthora, TempoSign } from '@/models/Neumes';
import {
  fthoraInterpretationKeys,
  getFthoraChange,
} from '@/services/elementEditing';
import type { BoxMusicSign } from '@/utils/richTextMusicSigns';

const FTHORA_KEYS = ['fthora', 'quantitativeNeumeFthora'] as const;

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
  for (const key of FTHORA_KEYS) {
    if (
      Object.hasOwn(change, key) &&
      !Object.hasOwn(change, fthoraInterpretationKeys[key]) &&
      change[key] !== (current[key] ?? null)
    ) {
      Object.assign(change, getFthoraChange(key, change[key] as Fthora | null));
    }
  }

  const next = { ...current, ...change };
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

  const tempos = [
    next.neume,
    next.tempoLeft,
    next.tempo,
    next.tempoRight,
  ].filter((tempo) => tempo != null) as TempoSign[];
  if (tempos.length > 1) {
    throw new Error(
      'INVALID_NEUME_COMBINATION: Martyria tempo, tempoLeft, and tempoRight are mutually exclusive. Explicitly clear the other fields with null or reset.',
    );
  }
  if (tempos.length === 1) {
    next.bpm ??= TempoElement.getDefaultBpm(tempos[0]);
  }

  const edited = readMusicSign(next);
  if (edited === null) {
    throw new Error('INVALID_ELEMENT_EDIT: A tempo requires neume.');
  }
  return edited;
}

/** A sign as the API shows it, with the note layout gave an automatic martyria. */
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
    ...(resolved !== null && {
      note: resolved.note,
      scale: resolved.scale,
      rootSign: resolved.rootSign,
    }),
  };
}
