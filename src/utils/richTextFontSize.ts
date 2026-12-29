import { Unit } from './Unit';

/** The pixels of a font size in CKEditor's model, or null for any other value. */
export function fromRichTextFontSizeModelValue(value: unknown) {
  if (typeof value !== 'string') {
    return null;
  }

  const match = value.trim().match(/^([\d.]+)(pt|px)$/);

  if (match == null) {
    return null;
  }

  const size = Number(match[1]);

  if (!Number.isFinite(size)) {
    return null;
  }

  return match[2] === 'pt' ? Unit.fromPt(size) : size;
}
