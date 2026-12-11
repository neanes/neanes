import { BarHeight, BarOddMeasureDoubleBars, BarRole } from '@/models/Bar';
import { measureBarAboveToLeft } from '@/models/NeumeReplacements';
import { MeasureBar } from '@/models/Neumes';
import type { PageSetup } from '@/models/PageSetup';

import type { BeatBoundary } from './BeatCounting';
import type {
  Measure,
  MeasureBoundary,
  MeasureDerivation,
} from './MeasureDerivation';
import { compare } from './MeasureDerivation';

/**
 * The glyphs a boundary draws. All are inline glyphs (never "Above"
 * variants); placement decides whether one is drawn above a martyria or
 * inside a neume.
 */
export interface BoundaryGlyphs {
  /** Drawn when both sides are on one line: the stronger of end and start. */
  inline: MeasureBar | null;
  /** Drawn at the end of a line that breaks at the boundary. */
  end: MeasureBar | null;
  /**
   * The start side's glyph, drawn at the start of a line that breaks at the
   * boundary when the style repeats bars at both ends of a break.
   */
  start: MeasureBar | null;
}

export type BarGlyphStyle = Pick<
  PageSetup,
  'barHeight' | 'barOddMeasureDoubleBars'
>;

const SINGLE = {
  [BarHeight.Full]: MeasureBar.MeasureBarRight,
  [BarHeight.Half]: MeasureBar.MeasureBarTop,
};
const DOUBLE = {
  [BarHeight.Full]: MeasureBar.MeasureBarDouble,
  [BarHeight.Half]: MeasureBar.MeasureBarShortDouble,
};
const THESEOS = {
  [BarHeight.Full]: MeasureBar.MeasureBarTheseos,
  [BarHeight.Half]: MeasureBar.MeasureBarShortTheseos,
};

const doubles = new Set<MeasureBar>([
  MeasureBar.MeasureBarDouble,
  MeasureBar.MeasureBarShortDouble,
]);
const theseis = new Set<MeasureBar>([
  MeasureBar.MeasureBarTheseos,
  MeasureBar.MeasureBarShortTheseos,
]);

/** Precedence on one line: double over single over theseos. */
function glyphRank(glyph: MeasureBar | null) {
  if (glyph == null) {
    return -1;
  }
  if (doubles.has(glyph)) {
    return 2;
  }
  return theseis.has(glyph) ? 0 : 1;
}

export function strongerGlyph(a: MeasureBar | null, b: MeasureBar | null) {
  return glyphRank(b) > glyphRank(a) ? b : a;
}

/**
 * Whether a measure gets double outer bars: a measure with a subdivision
 * does; a measure with an odd number of beats follows the style option.
 */
export function hasDoubleOuterBars(
  measure: Measure,
  option: BarOddMeasureDoubleBars,
) {
  const odd = measure.beats != null && measure.beats % 2 === 1;
  const subdivided = measure.subdivisions.length > 0;

  if (!odd) {
    return subdivided;
  }

  switch (option) {
    case BarOddMeasureDoubleBars.Always:
      return true;
    case BarOddMeasureDoubleBars.Never:
      return false;
    case BarOddMeasureDoubleBars.WithSubdivision:
      return subdivided;
  }
}

/**
 * The glyph a measure edge draws on the side of `measure` (the style glyph,
 * without overrides): double if the measure has double outer bars, else
 * single, at the style's bar height.
 */
export function getMeasureEdgeGlyph(measure: Measure, style: BarGlyphStyle) {
  return hasDoubleOuterBars(measure, style.barOddMeasureDoubleBars)
    ? DOUBLE[style.barHeight]
    : SINGLE[style.barHeight];
}

/** The first and last positions a merged boundary covers. */
export function getBoundaryRange(boundary: MeasureBoundary) {
  const positions = boundary.bars.map((entry) => entry.position);
  positions.sort(compare);
  return { first: positions[0], last: positions[positions.length - 1] };
}

function sameBoundary(a: BeatBoundary, b: BeatBoundary) {
  return compare(a, b) === 0;
}

/**
 * Resolves the glyphs of every merged boundary from its bars' overrides, the
 * measures on each side, and the score's bar style.
 *
 * - A bar with a glyph override draws that glyph. Where bars were merged, the
 *   end side uses the first bar's override and the start side the last's.
 * - A boundary whose bars are all hidden draws nothing.
 * - A subdivision draws a theseos.
 * - A measure edge draws, on each side, a double bar if the measure on that
 *   side has double outer bars (see hasDoubleOuterBars), otherwise a single
 *   bar. On one line the stronger of the two is drawn.
 * - The bar height option picks full or short glyphs.
 */
export function resolveBarGlyphs(
  derivation: MeasureDerivation,
  style: BarGlyphStyle,
): Map<MeasureBoundary, BoundaryGlyphs> {
  const result = new Map<MeasureBoundary, BoundaryGlyphs>();
  const height = style.barHeight;

  const measureEndingAt = (position: BeatBoundary) =>
    derivation.measures.find((m) => sameBoundary(m.end, position));
  const measureStartingAt = (position: BeatBoundary) =>
    derivation.measures.find((m) => sameBoundary(m.start, position));

  for (const boundary of derivation.boundaries) {
    if (boundary.bars.every(({ bar }) => bar.hidden)) {
      result.set(boundary, { inline: null, end: null, start: null });
      continue;
    }

    // Each side takes its override from the bar on that side: a bar written
    // at the end of one line and again at the start of the next keeps both.
    const sorted = [...boundary.bars].sort((a, b) =>
      compare(a.position, b.position),
    );
    const endOverride = sorted[0].bar.glyph;
    const startOverride = sorted[sorted.length - 1].bar.glyph;

    const styleGlyph = (measure: Measure | undefined) => {
      if (boundary.role === BarRole.Subdivision) {
        return THESEOS[height];
      }
      return measure != null &&
        hasDoubleOuterBars(measure, style.barOddMeasureDoubleBars)
        ? DOUBLE[height]
        : SINGLE[height];
    };
    const inlineForm = (glyph: MeasureBar) =>
      measureBarAboveToLeft.get(glyph) ?? glyph;

    const end =
      endOverride != null
        ? inlineForm(endOverride)
        : styleGlyph(measureEndingAt(boundary.position));
    const start =
      startOverride != null
        ? inlineForm(startOverride)
        : styleGlyph(measureStartingAt(boundary.position));

    result.set(boundary, { inline: strongerGlyph(end, start), end, start });
  }

  return result;
}
