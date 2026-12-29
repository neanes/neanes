import type { ModelElement } from 'ckeditor5';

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
import {
  locateWidgetsInHtml,
  replaceWidgetsInHtml,
  serializeWidgetPayload,
  widgetHtml,
} from '@/utils/richTextWidgets';

const MUSIC_SIGN_DATA_VERSION = 1;
export const MUSIC_SIGN_CLASS = 'neanes-ck-music-sign';
export const MUSIC_SIGN_DATA_ATTRIBUTE = 'data-neanes-music-sign';
export const MUSIC_SIGN_ELEMENT = 'musicSign';
export const MUSIC_SIGN_ATTRIBUTE = 'musicSignData';

/** The line height of a sign without one of its own. */
export const DEFAULT_MUSIC_SIGN_LINE_HEIGHT = 2;

interface SignStyleData {
  /**
   * A multiple of the size of the text around the sign, or the line height of
   * that text's font.
   */
  lineHeight?: number | 'normal';
  /**
   * The size of its neumes, or `text` to match the text around it. Without one,
   * it is the neume size of the score.
   */
  size?: number | 'text';
}

/** A tempo sign in rich text, as saved. */
export interface TempoSignData extends SignStyleData {
  kind: 'tempo';
  neume: TempoSign;
  bpm?: number;
}

/**
 * A martyria in rich text, as saved: only what the user chose. The note an
 * automatic martyria shows is worked out by layout (ResolvedMartyriaSign).
 */
export interface MartyriaSignData extends SignStyleData {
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

type FieldChange<T> = { [K in keyof Omit<T, 'kind'>]?: T[K] | null };
export type MusicSignChange = FieldChange<TempoSignData> &
  FieldChange<MartyriaSignData>;

const oneOf = (values: object) => {
  const allowed = new Set<unknown>(Object.values(values));
  return (value: unknown) => allowed.has(value);
};
const isPositive = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

const STYLE_FIELDS = {
  lineHeight: (value: unknown) => value === 'normal' || isPositive(value),
  size: (value: unknown) => value === 'text' || isPositive(value),
} satisfies Record<keyof SignStyleData, unknown>;

const TEMPO_FIELDS = {
  neume: oneOf(TempoSign),
  bpm: isPositive,
} satisfies Record<
  Exclude<keyof TempoSignData, 'kind' | keyof SignStyleData>,
  unknown
>;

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
  bpm: isPositive,
} satisfies Record<
  Exclude<keyof MartyriaSignData, 'kind' | keyof SignStyleData>,
  unknown
>;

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
export function readMusicSign(
  source: Record<string, unknown>,
): MusicSignData | null {
  if (source.kind === 'tempo') {
    const fields: Partial<TempoSignData> = readFields(source, {
      ...TEMPO_FIELDS,
      ...STYLE_FIELDS,
    });
    return fields.neume === undefined
      ? null
      : { ...fields, kind: 'tempo', neume: fields.neume };
  }
  if (source.kind === 'martyria') {
    const fields: Partial<MartyriaSignData> = readFields(source, {
      ...MARTYRIA_FIELDS,
      ...STYLE_FIELDS,
    });
    const { auto, note, scale } = fields;
    return auto === undefined ||
      (!auto && (note === undefined || scale === undefined))
      ? null
      : { ...fields, kind: 'martyria', auto };
  }
  return null;
}

/**
 * The sign with some fields changed, where null clears one. Turning Auto off
 * keeps the note and scale the martyria shows; turning it on lets go of them.
 */
export function changeMusicSign(
  sign: MusicSignData,
  change: MusicSignChange,
  resolved: ResolvedMartyriaSign | null,
): MusicSignData {
  const next: Record<string, unknown> = { ...sign, ...change };
  if (sign.kind === 'martyria') {
    if (next.auto === true) {
      next.note = null;
      next.scale = null;
    } else if (sign.auto) {
      const { note, scale } = createMartyriaElementFromSign(sign, resolved);
      next.note = note;
      next.scale = scale;
    }
  }
  return readMusicSign(next)!;
}

export function serializeMusicSign(sign: MusicSignData) {
  return serializeWidgetPayload({ version: MUSIC_SIGN_DATA_VERSION, sign });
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

/** The sign of an element in the editor, which only ever holds valid ones. */
export function getMusicSignFromModel(element: ModelElement) {
  return deserializeMusicSign(
    String(element.getAttribute(MUSIC_SIGN_ATTRIBUTE)),
  )!;
}

export function musicSignHtml(sign: MusicSignData) {
  return widgetHtml(
    MUSIC_SIGN_CLASS,
    MUSIC_SIGN_DATA_ATTRIBUTE,
    serializeMusicSign(sign),
  );
}

export function locateMusicSignsInHtml(html: string) {
  return locateWidgetsInHtml(html, {
    className: MUSIC_SIGN_CLASS,
    dataAttribute: MUSIC_SIGN_DATA_ATTRIBUTE,
    deserialize: deserializeMusicSign,
  });
}

export function extractMusicSignsFromHtml(html: string): MusicSignData[] {
  return locateMusicSignsInHtml(html).map(({ data }) => data);
}

/** `index` is the sign's place among the signs of the HTML. */
export function replaceMusicSignsInHtml(
  html: string,
  replace: (sign: MusicSignData, index: number) => string,
) {
  return replaceWidgetsInHtml(
    html,
    locateMusicSignsInHtml(html),
    ({ data }, index) => replace(data, index),
  );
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

/**
 * The martyria its toolbar and properties work on: the note and scale it shows,
 * with the fthoras the user chose even where they are not valid.
 */
export function createSelectedMartyria(
  sign: MartyriaSignData,
  resolved: ResolvedMartyriaSign | null,
) {
  return Object.assign(createMartyriaElementFromSign(sign, resolved), {
    fthora: sign.fthora ?? null,
    quantitativeNeumeFthora: sign.quantitativeNeumeFthora ?? null,
  });
}
