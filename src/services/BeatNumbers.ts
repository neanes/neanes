import { measureNumberBeats } from '@/models/Bar';
import type { NoteElement } from '@/models/Element';
import type { MeasureNumber, QuantitativeNeume } from '@/models/Neumes';
import type { ParagraphStyle } from '@/models/ParagraphStyle';
import {
  BUILT_IN_PARAGRAPH_STYLE_IDS,
  resolveParagraphStyle,
} from '@/models/ParagraphStyle';
import { resolveFontCss } from '@/utils/fontStyle';

import { fontService } from './FontService';
import { NeumeMappingService } from './NeumeMappingService';
import {
  type InkBounds,
  TextMeasurementService,
} from './TextMeasurementService';

// Beat numbers are text in the Beat Number paragraph style. The music font
// only says where they go: each neume has an anchor for them.

const ANCHOR = 'measureNumber';
// Where the number goes over a neume without an anchor (a lone kentima, a
// cross, a breath or a leimma): centered, at the height most anchors have or
// just above the neume.
const FALLBACK_BASELINE = 0.656;
const FALLBACK_CLEARANCE = 0.1;
// Numbers closer than MINIMUM_GAP to the note's own neumes move left until they
// are SHIFTED_GAP away. One that would move farther than MAXIMUM_SHIFT stays at
// its anchor: a very large number has no good place. In em of the neume size.
const MINIMUM_GAP = 0.02;
const SHIFTED_GAP = 0.04;
const MAXIMUM_SHIFT = 0.6;

type InkBox = NonNullable<NoteElement['computedMeasureNumberBox']>;

export function getBeatNumberText(number: MeasureNumber) {
  return String(measureNumberBeats[number]);
}

export function resolveBeatNumberStyle(styles: ParagraphStyle[]) {
  return resolveParagraphStyle(styles, BUILT_IN_PARAGRAPH_STYLE_IDS.BeatNumber);
}

/** What layout needs to measure numbers. Resolve it once per pass. */
export interface BeatNumberFont {
  css: string;
  fontVariantCaps: string;
  strokeWidth: number;
  // The numbers measured so far (see measureBeatNumber).
  inkBounds: Map<MeasureNumber, InkBounds>;
}

export function getBeatNumberFont(styles: ParagraphStyle[]): BeatNumberFont {
  const style = resolveBeatNumberStyle(styles);
  return {
    css: resolveFontCss(style),
    fontVariantCaps: style.fontVariantCaps ?? 'normal',
    strokeWidth: style.strokeWidth,
    inkBounds: new Map(),
  };
}

/** The ink of a number's text, measured once per BeatNumberFont. */
export function measureBeatNumber(number: MeasureNumber, font: BeatNumberFont) {
  let ink = font.inkBounds.get(number);
  if (ink === undefined) {
    ink = TextMeasurementService.getInkBounds(
      getBeatNumberText(number),
      font.css,
      font.fontVariantCaps,
    );
    font.inkBounds.set(number, ink);
  }
  return ink;
}

/**
 * Where a neume has its number: the middle of the number's baseline, in em of
 * the neume size, `x` from the left of the neume and `y` down from its baseline.
 * No contextual substitution of the music fonts moves this anchor.
 */
export function getBeatNumberAnchor(
  neume: QuantitativeNeume,
  neumeFont: string,
) {
  const { glyphName } = NeumeMappingService.getMapping(neume);
  const anchor = fontService.getAnchor(neumeFont, glyphName, ANCHOR);
  if (anchor !== undefined) {
    return { x: anchor[0], y: -anchor[1] };
  }
  const top = fontService.getGlyphBBox(neumeFont, glyphName).bBoxNE[1];
  return {
    x: fontService.getAdvanceWidth(neumeFont, glyphName) / 2,
    y: -Math.max(FALLBACK_BASELINE, top + FALLBACK_CLEARANCE),
  };
}

/**
 * Whether the user placed the number, so that it does not move by itself. An
 * offset of 0 places it at its anchor.
 */
export function hasManualBeatNumberOffset(note: NoteElement) {
  return note.measureNumberOffsetX != null || note.measureNumberOffsetY != null;
}

/**
 * How far the number is from its anchor, in em: the user's offsets, or else the
 * shift that clears the note's neumes (see getBeatNumberShift).
 */
export function getBeatNumberOffset(note: NoteElement) {
  return hasManualBeatNumberOffset(note)
    ? {
        x: note.measureNumberOffsetX ?? 0,
        y: note.measureNumberOffsetY ?? 0,
      }
    : { x: -note.computedMeasureNumberShift, y: 0 };
}

/** getBeatNumberAnchor with getBeatNumberOffset. */
export function getBeatNumberPosition(note: NoteElement, neumeFont: string) {
  const { x, y } = getBeatNumberAnchor(note.quantitativeNeume, neumeFont);
  const offset = getBeatNumberOffset(note);
  return { x: x + offset.x, y: y + offset.y };
}

/**
 * How far left a number moves to clear the note's own neumes, in em of the
 * neume size. The boxes are in pixels, from the same origin.
 */
export function getBeatNumberShift(
  number: InkBox,
  neumes: readonly InkBox[],
  neumeSize: number,
) {
  const isNear = (box: InkBox, shift: number, gap: number) =>
    number.left - shift < box.right + gap &&
    number.right - shift > box.left - gap &&
    number.top < box.bottom + gap &&
    number.bottom > box.top - gap;

  if (!neumes.some((box) => isNear(box, 0, MINIMUM_GAP * neumeSize))) {
    return 0;
  }

  const gap = SHIFTED_GAP * neumeSize;
  let shift = 0;
  // Visit boxes from the right, since clearing one can reveal another to the
  // left of it.
  for (const box of [...neumes].sort((a, b) => b.left - a.left)) {
    if (isNear(box, shift, gap)) {
      shift = number.right - (box.left - gap);
    }
  }
  return shift > MAXIMUM_SHIFT * neumeSize ? 0 : shift / neumeSize;
}

/** Drops the noise of adding decimals, for exports. */
export function roundEm(value: number) {
  return Number(value.toFixed(4));
}

/**
 * The ink of a number in pixels, from the left of the neume and down from its
 * baseline. Like the text it is centered by its advance width.
 */
export function getBeatNumberBox(
  position: { x: number; y: number },
  neumeSize: number,
  ink: Pick<
    InkBounds,
    'advanceWidth' | 'inkLeft' | 'inkRight' | 'inkAscent' | 'inkDescent'
  >,
  strokeWidth: number,
) {
  const left = position.x * neumeSize - ink.advanceWidth / 2;
  const baseline = position.y * neumeSize;
  const stroke = strokeWidth / 2;
  return {
    left: left + ink.inkLeft - stroke,
    right: left + ink.inkRight + stroke,
    top: baseline - ink.inkAscent - stroke,
    bottom: baseline + ink.inkDescent + stroke,
  };
}
