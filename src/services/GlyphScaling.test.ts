import type { InputItem } from 'tex-linebreak';
import {
  adjustmentRatios,
  breakLines,
  forcedBreak,
  MAX_COST,
} from 'tex-linebreak';
import { describe, expect, it } from 'vitest';

import { toDrawnX, toUnscaledX } from '@/utils/glyphScale';

import type { GlyphScalingLimits } from './GlyphScaling';
import { createElasticItems, positionLines, scaleLines } from './GlyphScaling';

const limits: GlyphScalingLimits = { minimum: 0.98, maximum: 1.02 };

function box(width: number): InputItem {
  return { type: 'box', width };
}

function glue(width: number, stretch = 3, shrink = 2): InputItem {
  return { type: 'glue', width, stretch, shrink };
}

const noBreak: InputItem = {
  type: 'penalty',
  cost: MAX_COST,
  width: 0,
  flagged: false,
};

// A repeatable sequence of numbers from 0 to 1.
function createRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

// Notes separated by glue or, as after a neume, a penalty and glue.
function createParagraph(seed: number, justified: boolean) {
  const random = createRandom(seed);
  const items: InputItem[] = [];
  for (let i = 0; i < 90; i++) {
    items.push(box(15 + random() * 35));
    if (random() < 0.7) {
      items.push({
        type: 'penalty',
        cost: random() < 0.2 ? MAX_COST : random() * 500,
        width: 0,
        flagged: false,
      });
    }
    items.push(glue(4 + random() * 4));
  }
  items.pop();
  items.push(noBreak, glue(0, justified ? 0 : MAX_COST, 0), forcedBreak());
  return items;
}

function solve(
  items: InputItem[],
  lineLengths: number | number[],
  lineLimits = limits,
  start = 0,
  capWidth = 0,
) {
  const elastic = createElasticItems(items, lineLimits, start);
  const elasticBreakpoints = breakLines(elastic.items, lineLengths);
  const elasticRatios = adjustmentRatios(
    elastic.items,
    lineLengths,
    elasticBreakpoints,
  );
  const breakpoints = elasticBreakpoints.map((index) => elastic.sources[index]);
  const scaled = scaleLines(
    items,
    breakpoints,
    lineLengths,
    elasticRatios,
    lineLimits,
    capWidth,
  );
  // Where each line's last item ends when it is drawn.
  const ends = scaled.scales.map(() => 0);
  for (const position of positionLines(
    items,
    scaled.lineLengths,
    breakpoints,
    scaled.ratios,
    { includeGlue: true },
  )) {
    ends[position.line] = toDrawnX(
      {
        glyphScale: scaled.scales[position.line],
        glyphScaleOrigin: position.line === 0 ? capWidth : 0,
      },
      position.xOffset + position.width,
    );
  }
  return { ...scaled, breakpoints, elasticRatios, ends };
}

const seeds = Array.from({ length: 40 }, (_, index) => index + 1);

describe('createElasticItems', () => {
  it('leaves the items unchanged when neither direction may scale', () => {
    const items = createParagraph(1, true);
    const elastic = createElasticItems(items, { minimum: 1, maximum: 1 }, 0);

    expect(elastic.items).toEqual(items);
    expect(elastic.sources).toEqual(items.map((_, index) => index));
  });

  it('gives boxes and glue the elasticity of the limits, from the start', () => {
    const items = [box(50), glue(10), box(100), glue(10), forcedBreak()];
    const { items: elastic, sources } = createElasticItems(
      items,
      { minimum: 0.95, maximum: 1.01 },
      2,
    );

    expect(elastic.slice(0, 3)).toEqual(items.slice(0, 3));
    expect(sources).toEqual([0, 1, 2, 2, 2, 2, 3, 4]);
    const added = elastic[4] as Extract<InputItem, { type: 'glue' }>;
    expect(added.width).toBe(0);
    expect(added.stretch).toBeCloseTo(1);
    expect(added.shrink).toBeCloseTo(5);
    const spacing = elastic[6] as Extract<InputItem, { type: 'glue' }>;
    expect(spacing.stretch).toBeCloseTo(3.1);
    expect(spacing.shrink).toBeCloseTo(2.5);
  });

  it('never adds elasticity for an overlapping (negative) width', () => {
    const { items } = createElasticItems([box(-5), glue(-3)], limits, 0);

    expect(items).toEqual([box(-5), glue(-3)]);
  });

  it.each(seeds)('breaks only where the original items can (%i)', (seed) => {
    const items = createParagraph(seed, false);
    const { breakpoints } = solve(items, 620);

    expect(breakpoints.at(-1)).toBe(items.length - 1);
    for (const [line, index] of breakpoints.slice(1).entries()) {
      const item = items[index];
      expect(index).toBeGreaterThan(breakpoints[line]);
      expect(
        item.type === 'penalty'
          ? item.cost < MAX_COST
          : item.type === 'glue' && items[index - 1].type === 'box',
      ).toBe(true);
    }
  });
});

describe('positionLines', () => {
  it('leaves a line that cannot stretch at its natural width', () => {
    const items = [box(45), noBreak, glue(10, 0, 0), box(45), forcedBreak()];
    const positions = positionLines(items, 110, [0, 4], [Infinity], {
      includeGlue: true,
    });

    expect(positions.map(({ xOffset, width }) => [xOffset, width])).toEqual([
      [0, 45],
      [45, 10],
      [55, 45],
    ]);
  });
});

describe('scaleLines', () => {
  it.each([
    [110, 1.02, Infinity],
    [101.5, 1.015, 0],
  ])(
    'keeps a protected melisma at fixed spacing for target %s',
    (length, scale, ratio) => {
      const items = [box(45), noBreak, glue(10, 0, 0), box(45), forcedBreak()];
      const result = solve(items, length);
      expect(result.scales).toEqual([scale]);
      expect(result.ends[0]).toBeCloseTo(100 * scale);
      // The length stays at the margin, so a line left short is reported.
      expect(result.lineLengths[0]).toBeCloseTo(length / scale);
      expect(result.ratios).toEqual([ratio]);
    },
  );

  it.each(seeds)('ends justified lines at the margin (%i)', (seed) => {
    const { ends, elasticRatios } = solve(createParagraph(seed, true), 620);

    for (const [line, end] of ends.entries()) {
      // A line the breaker could not fit is too long with or without scaling.
      if (elasticRatios[line] >= -1) {
        expect(end).toBeCloseTo(620, 6);
      }
    }
  });

  it.each(seeds)('keeps to the limits (%i)', (seed) => {
    const { scales, ratios } = solve(createParagraph(seed, true), 620);

    for (const [line, scale] of scales.entries()) {
      expect(scale).toBeLessThanOrEqual(limits.maximum);
      // Only a line whose glue is at its tightest goes past the minimum.
      if (scale < limits.minimum) {
        expect(ratios[line]).toBeCloseTo(-1, 6);
        expect(scale).toBeGreaterThan(limits.minimum - 0.002);
      }
    }
  });

  it.each([
    [{ minimum: 1, maximum: 1.02 }, 'narrows'],
    [{ minimum: 0.98, maximum: 1 }, 'widens'],
  ])('with %o, never %s a line', (oneWay) => {
    let scaledLines = 0;
    for (const seed of seeds) {
      const { scales } = solve(createParagraph(seed, true), 620, oneWay);
      for (const scale of scales) {
        if (oneWay.minimum === 1) {
          expect(scale).toBeGreaterThanOrEqual(1);
        } else {
          expect(scale).toBeLessThanOrEqual(1);
        }
        scaledLines += scale === 1 ? 0 : 1;
      }
    }
    expect(scaledLines).toBeGreaterThan(0);
  });

  it('lets the glyphs take up the difference before the glue', () => {
    const items = [box(300), glue(10), box(290), glue(0, 0, 0), forcedBreak()];
    const scale = (length: number) =>
      scaleLines(items, [0, 4], length, [0], limits, 0);

    // Within the limits, the glue keeps its normal width.
    expect(scale(606).scales[0]).toBeCloseTo(1.01);
    expect(scale(606).ratios[0]).toBeCloseTo(0);
    // Past them, it takes the rest.
    expect(scale(615).scales).toEqual([1.02]);
    expect(scale(615).ratios[0]).toBeGreaterThan(0);
  });

  it('goes past the minimum only for a line the breaker fitted', () => {
    const items = [box(300), glue(10), box(290), glue(0, 0, 0), forcedBreak()];
    // The glyphs and glue shrink to 586 when added, but 586.04 when multiplied.
    const fitted = scaleLines(items, [0, 4], 586, [-1], limits, 0);
    const tooLong = scaleLines(items, [0, 4], 500, [-8], limits, 0);

    expect(fitted.scales[0]).toBeLessThan(0.98);
    expect(fitted.scales[0]).toBeCloseTo(586 / 598);
    expect(fitted.ratios[0]).toBeCloseTo(-1);
    expect(tooLong.scales).toEqual([0.98]);
  });

  it('narrows but does not widen a line with unlimited stretch', () => {
    const items = [box(600), glue(0, MAX_COST, 0), forcedBreak()];
    const scale = (length: number) =>
      scaleLines(items, [0, 2], length, [0], limits, 0);

    expect(scale(800)).toMatchObject({ scales: [1], lineLengths: [800] });
    expect(scale(594).scales[0]).toBeCloseTo(0.99);
  });

  it('does not widen a right-aligned martyria alone on its line', () => {
    const items = [
      box(600),
      glue(10, MAX_COST, 0),
      box(40),
      glue(0, 0, 0),
      forcedBreak(),
    ];

    expect(scaleLines(items, [0, 1, 4], 600, [0, 0], limits, 0).scales).toEqual(
      [1, 1],
    );
  });

  it.each(seeds)('does not scale a drop cap and its gap (%i)', (seed) => {
    const items = [box(40), glue(5), ...createParagraph(seed, true)];
    const lineLengths = [620, 575, ...Array<number>(items.length).fill(620)];
    const { scales, ends, elasticRatios } = solve(
      items,
      lineLengths,
      limits,
      2,
      45,
    );

    expect(scales.some((scale) => scale !== 1)).toBe(true);
    for (const [line, end] of ends.entries()) {
      if (elasticRatios[line] >= -1) {
        expect(end).toBeCloseTo(lineLengths[line], 6);
      }
    }
  });
});

describe('glyph scale coordinates', () => {
  it('converts between unscaled and drawn positions', () => {
    const line = { glyphScale: 1.02, glyphScaleOrigin: 96 };

    expect(toDrawnX(line, 96)).toBe(96);
    expect(toDrawnX(line, 196)).toBeCloseTo(198);
    expect(toUnscaledX(line, 198)).toBeCloseTo(196);
  });

  it('returns an unscaled position exactly', () => {
    const line = { glyphScale: 1, glyphScaleOrigin: 0.1 };

    expect(toDrawnX(line, 0.7)).toBe(0.7);
    expect(toUnscaledX(line, 0.7)).toBe(0.7);
  });
});
