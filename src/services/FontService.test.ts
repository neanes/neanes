import { describe, expect, it } from 'vitest';

import { TempoSign } from '../models/Neumes';
import { fontService } from './FontService';
import { NeumeMappingService } from './NeumeMappingService';

describe('FontService.getLyricsHorizontalOffset', () => {
  it.each([
    ['Neanes', 'runningElafron', 0.544],
    ['Neanes', 'petastiRunningElafron', 0.504],
    ['NeanesLegacy', 'runningElafron', 0.534],
    ['NeanesLegacy', 'petastiRunningElafron', 0.342],
    ['NeanesRTL', 'runningElafron', -0.389],
    ['NeanesRTL', 'petastiRunningElafron', -0.32],
    ['NeanesRTLLegacy', 'runningElafron', -0.487],
    ['NeanesRTLLegacy', 'petastiRunningElafron', -0.338],
    ['NeanesStathisSeries', 'runningElafron', 0.72],
    ['NeanesStathisSeries', 'petastiRunningElafron', 0.721],
    ['NeanesStathisSeriesLegacy', 'runningElafron', 0.74],
    ['NeanesStathisSeriesLegacy', 'petastiRunningElafron', 0.39],
  ] as const)('derives the offset for %s %s', (font, glyph, offset) => {
    expect(fontService.getLyricsHorizontalOffset(font, glyph)).toBeCloseTo(
      offset,
      3,
    );
  });
});

describe('FontService.getElafronBounds', () => {
  it.each([
    ['NeanesStathisSeries', 'runningElafron', 0.72, 1.772],
    ['NeanesStathisSeries', 'petastiRunningElafron', 0.721, 1.847],
    ['NeanesRTL', 'runningElafron', -0.002, 1.104],
    ['NeanesRTL', 'petastiRunningElafron', 0.019, 1.024],
  ] as const)(
    'returns the generated bounds for %s %s',
    (font, glyph, left, right) => {
      expect(fontService.getElafronBounds(font, glyph)).toEqual({
        left,
        right,
      });
    },
  );
});

describe('FontService.resolveContextualSubstitutions', () => {
  it('applies a yporroi gorgon substitution across an unrelated mark', () => {
    expect(
      fontService.resolveContextualSubstitutions('Neanes', [
        'yporroi',
        'apli',
        'gorgonAbove',
      ]),
    ).toEqual(['yporroi.gorgon', 'apli', 'gorgonAbove']);
  });

  it('does not skip a mark in the gorgon attachment class', () => {
    expect(
      fontService.resolveContextualSubstitutions('Neanes', [
        'yporroi',
        'digorgon',
        'gorgonAbove',
      ]),
    ).toEqual(['yporroi.digorgon', 'digorgon', 'gorgonAbove']);
  });

  it('keeps marks significant for lookups without a mark attachment type', () => {
    expect(
      fontService.resolveContextualSubstitutions('Neanes', [
        'yporroi',
        'apli',
        'antikenoma',
      ]),
    ).toEqual(['yporroi', 'apli', 'antikenoma']);
  });
});

describe('FontService.getTempoChiBounds', () => {
  it.each([
    ['Neanes', 'agogiPoliArgi', 0.431, 0.8868],
    ['Neanes', 'agogiPoliGorgi', -0.0005, 0.4552],
    ['NeanesLegacy', 'agogiPoliArgi', 0.2732, 0.729],
    ['NeanesRTL', 'agogiPoliArgi', 0.431, 0.8868],
    ['NeanesRTLLegacy', 'agogiPoliArgi', 0.2732, 0.729],
    ['NeanesStathisSeries', 'agogiPoliArgi', 0.42, 0.674],
    ['NeanesStathisSeriesLegacy', 'agogiPoliArgi', 0.368, 0.622],
  ] as const)('returns the chi for %s %s', (font, glyph, left, right) => {
    expect(fontService.getTempoChiBounds(font, glyph)).toEqual({ left, right });
  });

  it.each(Object.values(TempoSign).filter((sign) => !sign.endsWith('Above')))(
    'has a chi in every font for %s',
    (sign) => {
      const { glyphName } = NeumeMappingService.getMapping(sign);
      for (const font of ['Neanes', 'NeanesRTL', 'NeanesStathisSeries']) {
        for (const family of [font, `${font}Legacy`]) {
          expect(
            fontService.getTempoChiBounds(family, glyphName),
          ).not.toBeNull();
        }
      }
    },
  );

  it('has no bounds for other glyphs', () => {
    expect(fontService.getTempoChiBounds('Neanes', 'oligon')).toBeNull();
  });
});
