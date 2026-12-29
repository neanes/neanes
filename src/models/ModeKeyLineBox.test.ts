import { describe, expect, it } from 'vitest';

import { TextBoxAlignment } from './Element';
import {
  getModeKeyInkOverflow,
  getModeKeyLineBox,
  isModeKeyTooWide,
} from './ModeKeyLineBox';

const font = { ascent: 10, descent: 4 };

describe('getModeKeyLineBox', () => {
  it.each([
    { lineHeight: 1, top: -8, bottom: 2, halfLeading: -2 },
    { lineHeight: 1.5, top: -10.5, bottom: 4.5, halfLeading: 0.5 },
    { lineHeight: 2, top: -13, bottom: 7, halfLeading: 3 },
    // The font's own line height.
    { lineHeight: null, top: -10, bottom: 4, halfLeading: 0 },
  ])(
    'centers the font in a line height of $lineHeight',
    ({ lineHeight, ...box }) => {
      expect(getModeKeyLineBox(lineHeight, 10, font)).toEqual(box);
    },
  );

  it.each([1, 1.5, 2, null])(
    'scales the height and baseline with the font size at %s',
    (lineHeight) => {
      const box = getModeKeyLineBox(lineHeight, 10, font);

      expect(
        getModeKeyLineBox(lineHeight, 20, { ascent: 20, descent: 8 }),
      ).toEqual({
        top: box.top * 2,
        bottom: box.bottom * 2,
        halfLeading: box.halfLeading * 2,
      });
    },
  );
});

describe('isModeKeyTooWide', () => {
  it.each([
    { alignment: TextBoxAlignment.Left, fits: 80 },
    { alignment: TextBoxAlignment.Right, fits: 80 },
    { alignment: TextBoxAlignment.Center, fits: 60 },
  ])(
    'leaves room for the accessories when aligned $alignment',
    ({ alignment, fits }) => {
      const isTooWide = (mainWidth: number) =>
        isModeKeyTooWide(
          { mainWidth, rightAccessoryWidth: 20 },
          alignment,
          100,
        );

      expect(isTooWide(fits)).toBe(false);
      expect(isTooWide(fits + 1)).toBe(true);
    },
  );

  it.each(Object.values(TextBoxAlignment))(
    'uses the whole line without accessories when aligned %s',
    (alignment) => {
      const geometry = { mainWidth: 100, rightAccessoryWidth: 0 };

      expect(isModeKeyTooWide(geometry, alignment, 100)).toBe(false);
      expect(isModeKeyTooWide(geometry, alignment, 99)).toBe(true);
    },
  );
});

describe('getModeKeyInkOverflow', () => {
  it('measures only the ink outside the box', () => {
    const getOverflow = (inkBounds: { top: number; bottom: number }) =>
      getModeKeyInkOverflow({ top: -13, bottom: 7, layout: { inkBounds } });

    expect(getOverflow({ top: -15, bottom: 3 })).toEqual({
      top: 2,
      bottom: 0,
    });
    expect(getOverflow({ top: -5, bottom: 8 })).toEqual({
      top: 0,
      bottom: 1,
    });
  });
});
