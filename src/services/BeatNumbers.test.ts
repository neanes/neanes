import { describe, expect, it } from 'vitest';

import { NoteElement } from '@/models/Element';
import { MeasureNumber, QuantitativeNeume } from '@/models/Neumes';
import {
  BUILT_IN_PARAGRAPH_STYLE_IDS,
  createDefaultParagraphStyles,
} from '@/models/ParagraphStyle';
import { Unit } from '@/utils/Unit';

import {
  getBeatNumberAnchor,
  getBeatNumberBox,
  getBeatNumberFont,
  getBeatNumberPosition,
  getBeatNumberText,
} from './BeatNumbers';
import { fontService } from './FontService';

const fonts = ['Neanes', 'NeanesRTL', 'NeanesStathisSeries'];

describe('beat numbers', () => {
  it('writes each number in digits', () => {
    expect(Object.values(MeasureNumber).map(getBeatNumberText).sort()).toEqual([
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
    ]);
  });

  it.each(fonts)('has a place over every neume of %s', (font) => {
    for (const neume of Object.values(QuantitativeNeume)) {
      const { x, y } = getBeatNumberAnchor(neume, font);
      expect(Number.isFinite(x), neume).toBe(true);
      expect(y, neume).toBeLessThan(-0.4);
    }
  });

  it('uses the anchor of the font', () => {
    const [x, y] = fontService.getAnchor('Neanes', 'ison', 'measureNumber')!;

    expect(getBeatNumberAnchor(QuantitativeNeume.Ison, 'Neanes')).toEqual({
      x,
      y: -y,
    });
  });

  it('centers a number over a neume without an anchor, above its ink', () => {
    const { x, y } = getBeatNumberAnchor(QuantitativeNeume.Breath, 'Neanes');

    expect(fontService.getAnchor('Neanes', 'breath', 'measureNumber')).toBe(
      undefined,
    );
    expect(x).toBe(fontService.getAdvanceWidth('Neanes', 'breath') / 2);
    expect(-y).toBeGreaterThan(
      fontService.getGlyphBBox('Neanes', 'breath').bBoxNE[1],
    );
  });

  it('adds the offsets of the note', () => {
    const note = new NoteElement();
    note.quantitativeNeume = QuantitativeNeume.Ison;
    const base = getBeatNumberPosition(note, 'Neanes');
    note.measureNumberOffsetX = 0.5;
    note.measureNumberOffsetY = -0.25;

    const moved = getBeatNumberPosition(note, 'Neanes');

    expect(moved.x - base.x).toBeCloseTo(0.5);
    expect(moved.y - base.y).toBeCloseTo(-0.25);
  });

  it('centers the ink box by the advance width and widens it by the outline', () => {
    const ink = {
      advanceWidth: 10,
      inkLeft: 1,
      inkRight: 8,
      inkAscent: 7,
      inkDescent: 0,
    };

    expect(getBeatNumberBox({ x: 1, y: -2 }, 20, ink, 2)).toEqual({
      left: 15,
      right: 24,
      top: -48,
      bottom: -39,
    });
  });

  it('follows the Default Text font and has its own size', () => {
    const styles = createDefaultParagraphStyles();
    styles.find(
      (style) => style.id === BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText,
    )!.overrides = { fontFamily: 'GFS Didot', fontSize: Unit.fromPt(40) };

    const { css } = getBeatNumberFont(styles);

    expect(css).toContain('GFS Didot');
    expect(css).toContain(`${Unit.fromPt(9.5)}px`);
  });
});
