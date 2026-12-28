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
  getBeatNumberMoveBesideBar,
  getBeatNumberPosition,
  getBeatNumberShift,
  getBeatNumberText,
} from './BeatNumbers';
import { fontService } from './FontService';

const fonts = ['Neanes', 'NeanesRTL', 'NeanesStathisSeries'];

describe('beat numbers', () => {
  it('writes each number in digits', () => {
    expect(Object.values(MeasureNumber).map(getBeatNumberText)).toEqual([
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
      '10',
      '11',
      '12',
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

  it('uses the shift from layout until the note has an offset', () => {
    const note = new NoteElement();
    note.quantitativeNeume = QuantitativeNeume.Ison;
    const base = getBeatNumberPosition(note, 'Neanes');
    note.computedMeasureNumberShift = 0.3;

    expect(getBeatNumberPosition(note, 'Neanes').x).toBeCloseTo(base.x - 0.3);

    // Placed by hand, on either axis.
    note.measureNumberOffsetY = 0.1;
    expect(getBeatNumberPosition(note, 'Neanes')).toEqual({
      x: base.x,
      y: base.y + 0.1,
    });

    // Placed at the anchor.
    note.measureNumberOffsetX = 0;
    note.measureNumberOffsetY = 0;
    expect(getBeatNumberPosition(note, 'Neanes')).toEqual(base);

    // Reset in the dialog.
    note.measureNumberOffsetX = null;
    note.measureNumberOffsetY = null;
    expect(getBeatNumberPosition(note, 'Neanes').x).toBeCloseTo(base.x - 0.3);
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

describe('getBeatNumberMoveBesideBar', () => {
  // A neume size of 100 px, so that 1 px is 0.01 em.
  const number = { left: 0, right: 20, top: -100, bottom: -70 };
  const bar = { left: 25, right: 29, top: -90, bottom: -60 };
  const move = (boxes: (typeof number)[] = [], from = number, isRtl = false) =>
    getBeatNumberMoveBesideBar(from, bar, boxes, 100, isRtl);

  it('goes to the side of the bar where the measure is', () => {
    expect(move().shift).toBeCloseTo(-0.43);
    expect(move().rise).toBe(0);
    expect(move([], number, true).shift).toBeCloseTo(0.09);
    expect(move([], number, true).rise).toBe(0);
  });

  it('goes no lower than the bar', () => {
    const low = { ...number, top: -80, bottom: -50 };
    expect(move([], low).rise).toBeCloseTo(0.1);
  });

  it('moves up to clear marks, also one that the move reaches', () => {
    const klasma = { left: 40, right: 80, top: -80, bottom: -60 };
    const above = { left: 45, right: 60, top: -130, bottom: -110 };

    expect(move([above]).rise).toBe(0);
    expect(move([klasma]).rise).toBeCloseTo(0.14);
    expect(move([above, klasma]).rise).toBeCloseTo(0.64);
  });

  it('stays beside the bar if it would move too far', () => {
    const tall = { left: 40, right: 80, top: -200, bottom: -60 };
    expect(move([tall]).rise).toBe(0);
  });
});

describe('getBeatNumberShift', () => {
  // A neume size of 100 px, so that 1 px is 0.01 em.
  const number = { left: 0, right: 20, top: -100, bottom: -70 };
  const shift = (...boxes: (typeof number)[]) =>
    getBeatNumberShift(number, boxes, 100);

  it('is 0 for a number that is clear of the neumes', () => {
    expect(shift()).toBe(0);
    expect(shift({ left: 23, right: 60, top: -100, bottom: -70 })).toBe(0);
    expect(shift({ left: 0, right: 60, top: -67, bottom: 0 })).toBe(0);
  });

  it('moves a number that touches or nearly touches a neume', () => {
    expect(shift({ left: 10, right: 60, top: -90, bottom: 0 })).toBeCloseTo(
      0.14,
    );
    expect(shift({ left: 21, right: 60, top: -90, bottom: 0 })).toBeCloseTo(
      0.03,
    );
  });

  it('clears a second neume that the move reaches, in any order', () => {
    const near = { left: 10, right: 60, top: -90, bottom: 0 };
    const left = { left: -20, right: -12, top: -90, bottom: 0 };

    expect(shift(left)).toBe(0);
    expect(shift(near, left)).toBeCloseTo(0.44);
    expect(shift(left, near)).toBeCloseTo(0.44);
  });

  it('leaves a number that would move too far', () => {
    expect(shift({ left: -35, right: 60, top: -90, bottom: 0 })).toBeCloseTo(
      0.59,
    );
    expect(shift({ left: -37, right: 60, top: -90, bottom: 0 })).toBe(0);
  });
});
