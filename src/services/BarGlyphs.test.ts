import { describe, expect, it } from 'vitest';

import {
  BarHeight,
  BarOddMeasureDoubleBars,
  BarRole,
  BarStylePreset,
  BarUnbarredStretch,
  createBar,
} from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import { MartyriaElement, NoteElement } from '@/models/Element';
import { MeasureBar } from '@/models/Neumes';

import type { BarGlyphStyle } from './BarGlyphs';
import { resolveBarGlyphs, strongerGlyph } from './BarGlyphs';
import { deriveMeasures } from './MeasureDerivation';

const {
  MeasureBarDouble,
  MeasureBarRight,
  MeasureBarShortDouble,
  MeasureBarShortTheseos,
  MeasureBarTheseos,
  MeasureBarTop,
} = MeasureBar;

const KARAS_STYLE = {
  barStylePreset: BarStylePreset.Karas,
  barUnbarredStretch: BarUnbarredStretch.Measure,
};

function glyphStyle(overrides: Partial<BarGlyphStyle> = {}): BarGlyphStyle {
  return {
    barHeight: BarHeight.Half,
    barOddMeasureDoubleBars: BarOddMeasureDoubleBars.WithSubdivision,
    ...overrides,
  };
}

/** Ison notes and bars, e.g. "x x | x : x |" ('|' edge, ':' subdivision). */
function score(pattern: string) {
  const elements: ScoreElement[] = [];
  for (const token of pattern.split(' ')) {
    if (token === 'x') {
      elements.push(new NoteElement());
    } else {
      elements.at(-1)!.barAfter = createBar(
        token === ':' ? BarRole.Subdivision : BarRole.MeasureEdge,
      );
    }
  }
  elements.forEach((element, index) => (element.index = index));
  return elements;
}

function glyphs(elements: ScoreElement[], style = glyphStyle()) {
  const derivation = deriveMeasures(elements, KARAS_STYLE);
  const resolved = resolveBarGlyphs(derivation, style);
  return derivation.boundaries.map((boundary) => resolved.get(boundary)!);
}

describe('resolveBarGlyphs', () => {
  it('draws single bars around plain measures and theseis inside', () => {
    expect(glyphs(score('x x | x x | x x'))).toEqual([
      { inline: MeasureBarTop, end: MeasureBarTop, start: MeasureBarTop },
      { inline: MeasureBarTop, end: MeasureBarTop, start: MeasureBarTop },
    ]);
  });

  it('doubles the outer bars of a subdivided measure on its side only', () => {
    // Measures: 2 | 2:2:2 | 2
    const [first, sub1, sub2, last] = glyphs(
      score('x x | x x : x x : x x | x x'),
    );

    expect(first).toEqual({
      inline: MeasureBarShortDouble,
      end: MeasureBarTop,
      start: MeasureBarShortDouble,
    });
    expect([sub1.inline, sub2.inline]).toEqual([
      MeasureBarShortTheseos,
      MeasureBarShortTheseos,
    ]);
    expect(last).toEqual({
      inline: MeasureBarShortDouble,
      end: MeasureBarShortDouble,
      start: MeasureBarTop,
    });
  });

  it('applies the odd-measure option', () => {
    // Measures: 2 | 3 | 2, then 2 | 3:2 | 2
    const plainOdd = 'x x | x x x | x x';
    const subdividedOdd = 'x x | x x x : x x | x x';
    const inline = (pattern: string, option: BarOddMeasureDoubleBars) =>
      glyphs(score(pattern), glyphStyle({ barOddMeasureDoubleBars: option }))
        .filter((g) => g.inline !== MeasureBarShortTheseos)
        .map((g) => g.inline);

    expect(inline(plainOdd, BarOddMeasureDoubleBars.Always)).toEqual([
      MeasureBarShortDouble,
      MeasureBarShortDouble,
    ]);
    expect(inline(plainOdd, BarOddMeasureDoubleBars.WithSubdivision)).toEqual([
      MeasureBarTop,
      MeasureBarTop,
    ]);
    expect(inline(subdividedOdd, BarOddMeasureDoubleBars.Never)).toEqual([
      MeasureBarTop,
      MeasureBarTop,
    ]);
    expect(
      inline(subdividedOdd, BarOddMeasureDoubleBars.WithSubdivision),
    ).toEqual([MeasureBarShortDouble, MeasureBarShortDouble]);
  });

  it('uses full-height glyphs for the full bar height', () => {
    const full = glyphStyle({ barHeight: BarHeight.Full });

    expect(
      glyphs(score('x x | x x : x x | x x'), full).map((g) => g.inline),
    ).toEqual([MeasureBarDouble, MeasureBarTheseos, MeasureBarDouble]);
  });

  it('keeps a different override on each side of a merged boundary', () => {
    const elements: ScoreElement[] = [
      ...score('x x'),
      new MartyriaElement(),
      ...score('x x'),
    ];
    elements[1].barAfter = createBar(BarRole.MeasureEdge, {
      glyph: MeasureBarShortDouble,
    });
    elements[2].barAfter = createBar(BarRole.MeasureEdge, {
      glyph: MeasureBarTop,
    });
    elements.forEach((element, index) => (element.index = index));

    expect(glyphs(elements)).toEqual([
      {
        inline: MeasureBarShortDouble,
        end: MeasureBarShortDouble,
        start: MeasureBarTop,
      },
    ]);
  });

  it('draws a glyph override everywhere', () => {
    const elements = score('x x | x x : x x | x x');
    elements[1].barAfter = createBar(BarRole.MeasureEdge, {
      glyph: MeasureBarRight,
    });

    expect(glyphs(elements)[0]).toEqual({
      inline: MeasureBarRight,
      end: MeasureBarRight,
      start: MeasureBarRight,
    });
  });

  it('draws nothing for a hidden bar', () => {
    const elements = score('x x | x x');
    elements[1].barAfter = createBar(BarRole.MeasureEdge, { hidden: true });

    expect(glyphs(elements)).toEqual([
      { inline: null, end: null, start: null },
    ]);
  });
});

describe('strongerGlyph', () => {
  it('prefers double over single over theseos', () => {
    expect(strongerGlyph(MeasureBarTop, MeasureBarShortDouble)).toBe(
      MeasureBarShortDouble,
    );
    expect(strongerGlyph(MeasureBarShortTheseos, MeasureBarTop)).toBe(
      MeasureBarTop,
    );
    expect(strongerGlyph(MeasureBarTop, null)).toBe(MeasureBarTop);
  });
});
