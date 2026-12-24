import type { InputItem } from 'tex-linebreak';
import {
  adjustmentRatios,
  lineContentStart,
  MAX_COST,
  PARAGRAPH_START,
  positionItems,
} from 'tex-linebreak';

import { toUnscaledX } from '@/utils/glyphScale';

// Glyph scaling draws each justified line's music slightly narrower or wider,
// horizontally only, so the line breaker has more choice. Element positions
// stay in the line's unscaled coordinates; only drawing and export apply the
// scale (see GlyphScale).

/** The narrowest and widest a line's music may be drawn; 1 is normal. */
export interface GlyphScalingLimits {
  minimum: number;
  maximum: number;
}

/**
 * A copy of a paragraph's items in which the music can stretch and shrink
 * within the limits, as well as the glue. Items before `start` (a drop cap and
 * its gap) keep their own elasticity. `sources` maps each item of the copy to
 * the item it came from.
 */
export function createElasticItems(
  items: readonly InputItem[],
  { minimum, maximum }: GlyphScalingLimits,
  start: number,
) {
  const elastic: InputItem[] = [];
  const sources: number[] = [];
  const push = (item: InputItem, source: number) => {
    elastic.push(item);
    sources.push(source);
  };
  for (const [index, item] of items.entries()) {
    const width = index < start ? 0 : Math.max(0, item.width);
    const stretch = (maximum - 1) * width;
    const shrink = (1 - minimum) * width;
    if (item.type === 'glue') {
      push(
        {
          type: 'glue',
          width: item.width,
          stretch: item.stretch + stretch,
          shrink: item.shrink + shrink,
        },
        index,
      );
      continue;
    }
    push(item, index);
    if (item.type === 'box' && (stretch > 0 || shrink > 0)) {
      // Only glue is elastic, so give the box's elasticity to a glue that no
      // line can break at. The empty box keeps a following glue a legal break.
      push(
        { type: 'penalty', cost: MAX_COST, width: 0, flagged: false },
        index,
      );
      push({ type: 'glue', width: 0, stretch, shrink }, index);
      push({ type: 'box', width: 0 }, index);
    }
  }
  return { items: elastic, sources };
}

/**
 * The totals of a line's items, counted as the line breaker does: glue at
 * either end of the line does not count, nor does a penalty unless the line
 * breaks at it.
 */
export function measureLine(
  items: readonly InputItem[],
  previousBreakpoint: number,
  breakpoint: number,
) {
  const contentStart = lineContentStart(
    items as InputItem[],
    previousBreakpoint,
    breakpoint,
  );
  let width = 0;
  let stretch = 0;
  let shrink = 0;
  for (let index = contentStart; index <= breakpoint; index++) {
    const item = items[index];
    if (item.type === 'box') {
      width += item.width;
    } else if (item.type === 'glue') {
      if (index !== contentStart && index !== breakpoint) {
        width += item.width;
        stretch += item.stretch;
        shrink += item.shrink;
      }
    } else if (index === breakpoint) {
      width += item.width;
    }
  }
  return { contentStart, width, stretch, shrink };
}

/**
 * Positions the items of each line, like `positionItems`, but leaves a line
 * short of its length when it has no stretch to reach it. Such a line has an
 * infinite ratio, which `positionItems` cannot apply to its fixed glue.
 */
export function positionLines(
  items: InputItem[],
  lineLengths: number | number[],
  breakpoints: number[],
  ratios: number[],
  options?: Parameters<typeof positionItems>[3],
) {
  const lengths = ratios.map((ratio, line) => {
    if (ratio === Infinity) {
      return measureLine(
        items,
        line === 0 ? PARAGRAPH_START : breakpoints[line],
        breakpoints[line + 1],
      ).width;
    }
    return Array.isArray(lineLengths) ? lineLengths[line] : lineLengths;
  });
  return positionItems(items, lengths, breakpoints, options);
}

/**
 * Chooses the scale of each line once the breaks are known. The glyphs take
 * up the difference first: each line gets the scale within the limits that
 * leaves its glue closest to its normal width. A line that can stretch
 * without limit is not widened.
 *
 * `capWidth` is the width of a drop cap and its gap at the start of the first
 * line, which are not scaled. `elasticRatios` are the line breaker's ratios
 * for the elastic items. The returned line lengths are in the lines' unscaled
 * coordinates, for placing the original items.
 */
export function scaleLines(
  items: readonly InputItem[],
  breakpoints: number[],
  lineLengths: number | number[],
  elasticRatios: number[],
  { minimum, maximum }: GlyphScalingLimits,
  capWidth: number,
) {
  const scales: number[] = [];
  const lengths: number[] = [];
  for (let line = 0; line < breakpoints.length - 1; line++) {
    const length = Array.isArray(lineLengths) ? lineLengths[line] : lineLengths;
    const fixed = line === 0 ? capWidth : 0;
    const breakpoint = breakpoints[line + 1];
    const { width, shrink } = measureLine(
      items,
      line === 0 ? PARAGRAPH_START : breakpoints[line],
      breakpoint,
    );
    // Glue dropped at the start of the line counts too: it is all there is
    // before a right-aligned martyria that is alone on its line.
    const hasUnlimitedStretch = items
      .slice(breakpoints[line], breakpoint)
      .some((item) => item.type === 'glue' && item.stretch >= MAX_COST);
    const available = length - fixed;
    const natural = width - fixed;
    let scale = 1;
    let unscaledLength = length;
    if (natural > 0 && available > 0) {
      const idealScale = available / natural;
      scale = Math.min(
        Math.max(idealScale, minimum),
        hasUnlimitedStretch ? 1 : maximum,
      );
      // The line breaker adds the shrink of the glyphs and the glue, but the
      // scale also applies to the glue, so its tightest lines need a scale
      // slightly below the minimum to fit.
      const tightest = natural - shrink;
      if (
        minimum < 1 &&
        scale === minimum &&
        elasticRatios[line] >= -1 &&
        tightest * scale > available
      ) {
        scale = available / tightest;
      }
      // Keep an exact fit exact. Dividing back by the scale can introduce
      // a tiny gap, which is enough to give rigid glue an infinite ratio.
      unscaledLength =
        scale === idealScale
          ? width
          : toUnscaledX({ glyphScale: scale, glyphScaleOrigin: fixed }, length);
    }
    scales.push(scale);
    lengths.push(unscaledLength);
  }
  return {
    scales,
    lineLengths: lengths,
    ratios: adjustmentRatios(items as InputItem[], lengths, breakpoints),
  };
}
