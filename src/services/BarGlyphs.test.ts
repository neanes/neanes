import { describe, expect, it } from 'vitest';

import { BarHeight, BarRole, BarStylePreset, createBar } from '@/models/Bar';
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
};

function glyphStyle(overrides: Partial<BarGlyphStyle> = {}): BarGlyphStyle {
  return {
    barHeight: BarHeight.Half,
    barStylePreset: BarStylePreset.Karas,
    ...overrides,
  };
}

const BARS_ONLY = glyphStyle({ barStylePreset: BarStylePreset.None });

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
  const derivation = deriveMeasures({ elements, startBar: null }, KARAS_STYLE);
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

  it('doubles bars only around a subdivided measure, whatever its beats', () => {
    // Measures: 2 | 3 | 2, then 2 | 3:2 | 2
    const inline = (pattern: string) =>
      glyphs(score(pattern), glyphStyle())
        .filter((g) => g.inline !== MeasureBarShortTheseos)
        .map((g) => g.inline);

    expect(inline('x x | x x x | x x')).toEqual([MeasureBarTop, MeasureBarTop]);
    expect(inline('x x | x x x : x x | x x')).toEqual([
      MeasureBarShortDouble,
      MeasureBarShortDouble,
    ]);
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

    expect(glyphs(elements, BARS_ONLY)).toEqual([
      {
        inline: MeasureBarShortDouble,
        end: MeasureBarShortDouble,
        start: MeasureBarTop,
      },
    ]);
  });

  it('draws a glyph override only in Bars Only', () => {
    const elements = score('x x | x x : x x | x x');
    elements[1].barAfter = createBar(BarRole.MeasureEdge, {
      glyph: MeasureBarRight,
    });

    expect(glyphs(elements, BARS_ONLY)[0]).toEqual({
      inline: MeasureBarRight,
      end: MeasureBarRight,
      start: MeasureBarRight,
    });
    expect(glyphs(elements)[0]).toEqual({
      inline: MeasureBarShortDouble,
      end: MeasureBarTop,
      start: MeasureBarShortDouble,
    });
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
