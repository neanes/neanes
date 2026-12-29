import {
  MartyriaElement,
  type ResolvedMartyriaSign,
  TempoElement,
} from '@/models/Element';
import {
  Fthora,
  Note,
  QuantitativeNeume,
  RootSign,
  TempoSign,
} from '@/models/Neumes';
import { Scale, ScaleNote } from '@/models/Scales';
import { locateWidgetsInHtml } from '@/utils/richTextWidgets';

const MUSIC_SIGN_DATA_VERSION = 1;
export const MUSIC_SIGN_CLASS = 'neanes-ck-music-sign';
export const MUSIC_SIGN_DATA_ATTRIBUTE = 'data-neanes-music-sign';

/** A tempo sign in rich text, as saved. */
export interface TempoSignData {
  kind: 'tempo';
  neume: TempoSign;
  bpm?: number;
}

/**
 * A martyria in rich text, as saved: only what the user chose. The note an
 * automatic martyria shows is worked out by layout (ResolvedMartyriaSign).
 */
export interface MartyriaSignData {
  kind: 'martyria';
  auto: boolean;
  note?: Note;
  scale?: Scale;
  rootSignOverride?: RootSign;
  fthora?: Fthora;
  chromaticFthoraNote?: ScaleNote;
  quantitativeNeume?: QuantitativeNeume;
  quantitativeNeumeFthora?: Fthora;
  quantitativeNeumeChromaticFthoraNote?: ScaleNote;
  tempoLeft?: TempoSign;
  tempo?: TempoSign;
  tempoRight?: TempoSign;
  bpm?: number;
}

export type MusicSignData = TempoSignData | MartyriaSignData;

const oneOf = (values: object) => {
  const allowed = new Set<unknown>(Object.values(values));
  return (value: unknown) => allowed.has(value);
};
const isBpm = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

const TEMPO_FIELDS = {
  neume: oneOf(TempoSign),
  bpm: isBpm,
} satisfies Record<keyof Omit<TempoSignData, 'kind'>, unknown>;

const MARTYRIA_FIELDS = {
  auto: (value: unknown) => typeof value === 'boolean',
  note: oneOf(Note),
  scale: oneOf(Scale),
  rootSignOverride: oneOf(RootSign),
  fthora: oneOf(Fthora),
  chromaticFthoraNote: oneOf(ScaleNote),
  quantitativeNeume: oneOf(QuantitativeNeume),
  quantitativeNeumeFthora: oneOf(Fthora),
  quantitativeNeumeChromaticFthoraNote: oneOf(ScaleNote),
  tempoLeft: oneOf(TempoSign),
  tempo: oneOf(TempoSign),
  tempoRight: oneOf(TempoSign),
  bpm: isBpm,
} satisfies Record<keyof Omit<MartyriaSignData, 'kind'>, unknown>;

function readFields(
  source: Record<string, unknown>,
  fields: Record<string, (value: unknown) => boolean>,
) {
  return Object.fromEntries(
    Object.entries(fields)
      .filter(([key, isValid]) => isValid(source[key]))
      .map(([key]) => [key, source[key]]),
  );
}

// Rich text can be pasted from anywhere, so unknown fields and values are
// dropped, and a sign without its required ones is not a sign.
function readMusicSign(source: Record<string, unknown>): MusicSignData | null {
  if (source.kind === 'tempo') {
    const fields = readFields(source, TEMPO_FIELDS) as Partial<TempoSignData>;
    return fields.neume === undefined
      ? null
      : { ...fields, kind: 'tempo', neume: fields.neume };
  }
  if (source.kind === 'martyria') {
    const fields = readFields(
      source,
      MARTYRIA_FIELDS,
    ) as Partial<MartyriaSignData>;
    const { auto, note, scale } = fields;
    return auto === undefined ||
      (!auto && (note === undefined || scale === undefined))
      ? null
      : { ...fields, kind: 'martyria', auto };
  }
  return null;
}

export function serializeMusicSign(sign: MusicSignData) {
  return encodeURIComponent(
    JSON.stringify({ version: MUSIC_SIGN_DATA_VERSION, sign }),
  ).replaceAll("'", '%27');
}

export function deserializeMusicSign(
  value: string | undefined,
): MusicSignData | null {
  try {
    const payload = JSON.parse(decodeURIComponent(value ?? ''));
    return payload.version === MUSIC_SIGN_DATA_VERSION
      ? readMusicSign(payload.sign)
      : null;
  } catch {
    return null;
  }
}

export function musicSignHtml(sign: MusicSignData) {
  return `<span class="${MUSIC_SIGN_CLASS}" ${MUSIC_SIGN_DATA_ATTRIBUTE}="${serializeMusicSign(sign)}"></span>`;
}

export function extractMusicSignsFromHtml(html: string): MusicSignData[] {
  return locateWidgetsInHtml(html, {
    className: MUSIC_SIGN_CLASS,
    dataAttribute: MUSIC_SIGN_DATA_ATTRIBUTE,
    deserialize: deserializeMusicSign,
  }).map(({ data }) => data);
}

export function createTempoElementFromSign({ neume, bpm }: TempoSignData) {
  const element = new TempoElement();
  element.neume = neume;
  element.bpm = bpm ?? TempoElement.getDefaultBpm(neume);
  return element;
}

/**
 * The score martyria a sign stands for, so that both follow the same rules.
 * It counts as aligned right, which is the score's condition for the neume
 * beside it. With the state from layout, it is as that martyria is after
 * layout.
 */
export function createMartyriaElementFromSign(
  sign: MartyriaSignData,
  resolved?: ResolvedMartyriaSign | null,
) {
  return Object.assign(
    new MartyriaElement(),
    readFields({ ...sign }, MARTYRIA_FIELDS),
    { alignRight: true },
    resolved,
  );
}
