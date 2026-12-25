import { describe, expect, it } from 'vitest';

import { DropCapElement, TextBoxElement } from '@/models/Element';

import { resolveFontCss } from './fontStyle';
import { getFontFamilyWithFallback } from './getFontFamilyWithFallback';

describe('getFontFamilyWithFallback', () => {
  it('puts the bundled text family before any extra fallbacks', () => {
    expect(getFontFamilyWithFallback('GFS Porson')).toBe(
      '"GFS Porson", "Source Serif"',
    );
    expect(getFontFamilyWithFallback('GFS Porson', 'Neanes')).toBe(
      '"GFS Porson", "Source Serif", "Neanes"',
    );
    expect(getFontFamilyWithFallback('Source Serif', 'Neanes')).toBe(
      '"Source Serif", "Neanes"',
    );
  });

  it('escapes family names', () => {
    expect(getFontFamilyWithFallback('A "B" \\ C')).toBe(
      '"A \\"B\\" \\\\ C", "Source Serif"',
    );
  });
});

// Text is drawn with getFontFamilyWithFallback. A measuring font that names
// different families gives wrong widths for characters the face does not cover.
describe('measuring fonts', () => {
  it.each(['GFS Porson', 'Source Serif'])(
    'use the family list that %s text is drawn with',
    (fontFamily) => {
      const expected = `normal normal 400 20px ${getFontFamilyWithFallback(fontFamily)}`;

      expect(
        resolveFontCss({ fontFamily, fontStyle: 'Regular', fontSize: 20 }),
      ).toBe(expected);

      for (const element of [new TextBoxElement(), new DropCapElement()]) {
        element.computedFontFamily = fontFamily;
        element.computedFontStyle = 'normal';
        element.computedFontWeight = '400';
        element.computedFontSize = 20;
        expect(element.computedFont).toBe(expected);
      }
    },
  );
});
