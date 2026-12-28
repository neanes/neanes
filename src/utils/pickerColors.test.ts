import { describe, expect, it } from 'vitest';

import {
  isSameColor,
  mergeRecentColors,
  toHexColor,
  withRecentColor,
} from './pickerColors';

describe('pickerColors', () => {
  it('compares colors however they are written', () => {
    expect(isSameColor('#ed0000', '#ED0000')).toBe(true);
    expect(isSameColor('#f00', '#FF0000')).toBe(true);
    expect(isSameColor('#ed0000', '#ed0001')).toBe(false);
  });

  it('writes hex colors in full, without transparency', () => {
    expect(toHexColor('#f00')).toBe('#FF0000');
    expect(toHexColor('#12345680')).toBe('#123456');
  });

  it('puts a recent color first without repeating it', () => {
    expect(withRecentColor(['#000000', '#FF0000'], '#ff0000')).toEqual([
      '#ff0000',
      '#000000',
    ]);
  });

  it('keeps the eight most recent colors', () => {
    const colors = Array.from({ length: 8 }, (_, i) => `#00000${i}`);

    expect(withRecentColor(colors, '#FFFFFF')).toEqual([
      '#FFFFFF',
      ...colors.slice(0, 7),
    ]);
  });

  it('adds the defaults to the saved colors and skips invalid entries', () => {
    expect(mergeRecentColors(['#123456', 5], ['#000000'])).toEqual([
      '#123456',
      '#000000',
    ]);
    expect(mergeRecentColors({ a: 1 }, ['#000000'])).toEqual(['#000000']);
  });

  it('lists a color once however it is written', () => {
    expect(mergeRecentColors(['#f00', '#ff0000'], ['#FF0000'])).toEqual([
      '#FF0000',
    ]);
  });
});
