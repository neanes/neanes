import type { Bar } from '@/models/Bar';
import { BarHeight, BarRole, barTypesAreChosen } from '@/models/Bar';
import { toInlineMeasureBar } from '@/models/NeumeReplacements';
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

export type BarGlyphStyle = Pick<PageSetup, 'barHeight' | 'barStylePreset'>;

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

/**
 * The glyph a bar draws without a glyph override where there are no measures,
 * as in Bars Only: a theseos for a subdivision, else a single bar.
 */
export function getPlainGlyph(role: BarRole, height: BarHeight) {
  return role === BarRole.Subdivision ? THESEOS[height] : SINGLE[height];
}

export function isDoubleGlyph(glyph: MeasureBar | null) {
  return glyph != null && doubles.has(glyph);
}

/** The glyph of the same shape at `height`. */
export function withGlyphHeight(glyph: MeasureBar, height: BarHeight) {
  const inline = toInlineMeasureBar(glyph);
  const shape = [SINGLE, DOUBLE, THESEOS].find((glyphs) =>
    Object.values(glyphs).includes(inline),
  )!;
  return shape[height];
}

/** Whether a glyph is full or half height. */
export function getGlyphHeight(glyph: MeasureBar) {
  return withGlyphHeight(glyph, BarHeight.Full) === toInlineMeasureBar(glyph)
    ? BarHeight.Full
    : BarHeight.Half;
}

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
 * Whether a measure gets double outer bars: only a measure with a
 * subdivision does. A long measure (see isLongMeasure) lists no
 * subdivisions, so it gets single bars. A bar typed as a double keeps its
 * glyph as an override.
 */
export function hasDoubleOuterBars(measure: Measure) {
  return measure.subdivisions.length > 0;
}

/**
 * The glyph a measure edge draws on the side of `measure` (the style glyph,
 * without overrides): double if the measure has double outer bars, else
 * single, at the style's bar height.
 */
export function getMeasureEdgeGlyph(
  measure: Measure,
  style: Pick<BarGlyphStyle, 'barHeight'>,
) {
  return hasDoubleOuterBars(measure)
    ? DOUBLE[style.barHeight]
    : SINGLE[style.barHeight];
}

function positionKey({ index, position }: BeatBoundary) {
  return `${index}:${position}`;
}

/**
 * Resolves the glyphs of every merged boundary from its bars' overrides, the
 * measures on each side, and the score's bar style.
 *
 * - A bar with a glyph override draws that glyph. Where bars were merged, the
 *   end side uses the first bar's override and the start side the last's.
 * - A subdivision draws a theseos.
 * - A measure edge draws, on each side, a double bar if the measure on that
 *   side has double outer bars (see hasDoubleOuterBars), otherwise a single
 *   bar. On one line the stronger of the two is drawn.
 * - The bar height option picks full or short glyphs, but a bar inside a
 *   neume, drawn above it, is always short unless the user chooses the types
 *   of bars (see barTypesAreChosen).
 */
export function resolveBarGlyphs(
  derivation: Pick<MeasureDerivation, 'boundaries' | 'measures'>,
  style: BarGlyphStyle,
): Map<MeasureBoundary, BoundaryGlyphs> {
  const result = new Map<MeasureBoundary, BoundaryGlyphs>();
  const height = style.barHeight;

  // The first measure ending and starting at each position.
  const measuresEnding = new Map<string, Measure>();
  const measuresStarting = new Map<string, Measure>();
  for (const measure of derivation.measures) {
    const end = positionKey(measure.end);
    const start = positionKey(measure.start);
    if (!measuresEnding.has(end)) {
      measuresEnding.set(end, measure);
    }
    if (!measuresStarting.has(start)) {
      measuresStarting.set(start, measure);
    }
  }

  for (const boundary of derivation.boundaries) {
    // Each side takes its override from the bar on that side: a bar written
    // at the end of one line and again at the start of the next keeps both.
    const sorted = [...boundary.bars].sort((a, b) =>
      compare(a.position, b.position),
    );
    const endOverride = sorted[0].bar.glyph;
    const startOverride = sorted[sorted.length - 1].bar.glyph;

    const styleGlyph = (measure: Measure | undefined) =>
      measure != null && boundary.role === BarRole.MeasureEdge
        ? getMeasureEdgeGlyph(measure, style)
        : getPlainGlyph(boundary.role, height);

    const key = positionKey(boundary.position);
    const end =
      endOverride != null
        ? toInlineMeasureBar(endOverride)
        : styleGlyph(measuresEnding.get(key));
    const start =
      startOverride != null
        ? toInlineMeasureBar(startOverride)
        : styleGlyph(measuresStarting.get(key));

    const glyphs = { inline: strongerGlyph(end, start), end, start };
    result.set(
      boundary,
      boundary.position.position === 'inside' &&
        !barTypesAreChosen(style.barStylePreset)
        ? {
            inline: withGlyphHeight(glyphs.inline!, BarHeight.Half),
            end: withGlyphHeight(end, BarHeight.Half),
            start: withGlyphHeight(start, BarHeight.Half),
          }
        : glyphs,
    );
  }

  return result;
}

/**
 * The glyph drawn at bar `i` of the `count` bars of a boundary when no line
 * breaks there. A boundary written as several bars across zero-beat elements
 * (a bar at the end of a section and again after the next drop cap) draws its
 * end glyph at the first bar and its start glyph at the last.
 */
export function getGlyphAtBar(
  { inline, end, start }: BoundaryGlyphs,
  i: number,
  count: number,
) {
  return count === 1
    ? inline
    : i === 0
      ? end
      : i === count - 1
        ? start
        : inline;
}

/**
 * The bars whose glyph override is what the style would draw there anyway on
 * one line, so that dropping the override changes nothing on that line. At a
 * line break, each side then follows the measure on that side.
 */
export function findMatchingOverrides(
  derivation: Pick<MeasureDerivation, 'boundaries' | 'measures'>,
  style: BarGlyphStyle,
): { position: BeatBoundary; bar: Bar }[] {
  const boundaries = derivation.boundaries.filter((boundary) =>
    boundary.bars.some(({ bar }) => bar.glyph != null),
  );
  return getGlyphsOnOneLine(
    { boundaries, measures: derivation.measures },
    style,
    (bar) => ({ ...bar, glyph: null }),
  ).filter(
    ({ bar, glyph }) =>
      bar.glyph != null && toInlineMeasureBar(bar.glyph) === glyph,
  );
}

/**
 * The bars without a glyph override that the style draws as doubles on one
 * line.
 */
export function findStyleDoubles(
  derivation: Pick<MeasureDerivation, 'boundaries' | 'measures'>,
  style: BarGlyphStyle,
): { position: BeatBoundary; bar: Bar }[] {
  return getGlyphsOnOneLine(derivation, style).filter(
    ({ bar, glyph }) =>
      bar.glyph == null && glyph != null && doubles.has(glyph),
  );
}

// Every bar with the glyph it would draw on one line if it and the other bars
// at its boundary were as `change` makes them.
function getGlyphsOnOneLine(
  { boundaries, measures }: Pick<MeasureDerivation, 'boundaries' | 'measures'>,
  style: BarGlyphStyle,
  change: (bar: Bar) => Bar = (bar) => bar,
) {
  const changed = boundaries.map((boundary) => ({
    ...boundary,
    bars: boundary.bars.map(({ position, bar }) => ({
      position,
      bar: change(bar),
    })),
  }));
  const resolved = resolveBarGlyphs({ boundaries: changed, measures }, style);
  return boundaries.flatMap(({ bars }, b) => {
    const glyphs = resolved.get(changed[b])!;
    return bars.map(({ position, bar }, i) => ({
      position,
      bar,
      glyph: getGlyphAtBar(glyphs, i, bars.length),
    }));
  });
}
