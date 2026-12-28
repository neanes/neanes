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
// Between a number and the bar above the neume that its measure starts at.
const BAR_GAP = 0.14;
// A number beside a bar above the neume moves up or down instead, as moving left
// would put it before the bar: at most this far up, and this far below the bar.
const MAXIMUM_RISE = 1;
const MAXIMUM_DROP = 0.1;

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
 * move that clears the note's neumes (see getBeatNumberShift and
 * getBeatNumberMoveBesideBar).
 */
export function getBeatNumberOffset(note: NoteElement) {
  return hasManualBeatNumberOffset(note)
    ? {
        x: note.measureNumberOffsetX ?? 0,
        y: note.measureNumberOffsetY ?? 0,
      }
    : {
        x: -note.computedMeasureNumberShift,
        y: -note.computedMeasureNumberRise,
      };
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
  if (!neumes.some((box) => isNear(number, box, MINIMUM_GAP * neumeSize))) {
    return 0;
  }

  const gap = SHIFTED_GAP * neumeSize;
  let shift = 0;
  // Visit boxes from the right, since clearing one can reveal another to the
  // left of it.
  for (const box of [...neumes].sort((a, b) => b.left - a.left)) {
    if (isNear(moveBox(number, -shift, 0), box, gap)) {
      shift = number.right - (box.left - gap);
    }
  }
  return shift > MAXIMUM_SHIFT * neumeSize ? 0 : shift / neumeSize;
}

const isNear = (a: InkBox, b: InkBox, gap: number) =>
  a.left < b.right + gap &&
  a.right > b.left - gap &&
  a.top < b.bottom + gap &&
  a.bottom > b.top - gap;

export const moveBox = (box: InkBox, x: number, y: number): InkBox => ({
  left: box.left + x,
  right: box.right + x,
  top: box.top + y,
  bottom: box.bottom + y,
});

/**
 * How a number moves from its anchor when a measure starts at a bar above the
 * neume, in em of the neume size: to the side of the bar where the measure is
 * (`shift` is to the left, so it is negative left to right) and not lower than
 * the bar. If it touches the note's own neumes there, it moves a little lower,
 * or else up (`rise`) until it clears them. It stays beside the bar if that is
 * too far. The boxes are in pixels, from the same origin.
 */
export function getBeatNumberMoveBesideBar(
  number: InkBox,
  bar: InkBox,
  neumes: readonly InkBox[],
  neumeSize: number,
  isRtl: boolean,
) {
  const barGap = BAR_GAP * neumeSize;
  const gap = SHIFTED_GAP * neumeSize;
  const x = isRtl
    ? bar.left - barGap - number.right
    : bar.right + barGap - number.left;
  const lowest = Math.max(0, number.bottom - bar.bottom);
  const touches = (box: InkBox, rise: number) =>
    isNear(moveBox(number, x, -rise), box, MINIMUM_GAP * neumeSize);

  // Visit boxes from the top, since clearing one can reveal another below it.
  let drop = lowest;
  for (const box of [...neumes].sort((a, b) => a.top - b.top)) {
    if (touches(box, drop)) {
      drop = number.top - (box.bottom + gap);
    }
  }
  const isBesideBar =
    number.bottom - drop <= bar.bottom + MAXIMUM_DROP * neumeSize;
  if (isBesideBar && !neumes.some((box) => touches(box, drop))) {
    return { shift: -x / neumeSize, rise: drop / neumeSize };
  }

  let rise = lowest;
  // Visit boxes from the bottom, since clearing one can reveal another above it.
  for (const box of [...neumes].sort((a, b) => b.bottom - a.bottom)) {
    if (touches(box, rise)) {
      rise = number.bottom - (box.top - gap);
    }
  }
  if (rise > MAXIMUM_RISE * neumeSize) {
    rise = lowest;
  }
  return { shift: -x / neumeSize, rise: rise / neumeSize };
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
