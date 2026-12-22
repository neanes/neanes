import { describe, expect, it } from 'vitest';

import type { LineEndBarBox } from '@/services/MartyriaLineEndBar';
import {
  getLeadingBarGap,
  getLineEndBarGap,
  getLineEndBarReservation,
  getLineEndBarSnapOffset,
} from '@/services/MartyriaLineEndBar';

// Default page setup: terminal spacing and bar clearance are both the inline
// spacing.
const spacing = 3.47;

const box = (
  left: number,
  right: number,
  top: number,
  bottom: number,
): LineEndBarBox => ({ left, right, top, bottom });

// A martyria box 10 px wide: Pa from 0 to 10, its root sign below it.
const boxWidth = 10;
const pa = box(0.2, 9.8, -8, 0);
const rootSign = box(2, 8, 0, 6);
// A fthora above the note, reaching 7.07 px past the box.
const fthora = box(4, boxWidth + 7.07, -20, -9);
// A full-height single bar, advance 0.85.
const single = [box(0, 0.85, -22, 8)];
const singleAdvance = 0.85;
// A theseos: a full-height stem within its advance, and a flourish at the top
// reaching 5.12 px back and 5.73 px forward, above the note's ink.
const theseos = [box(0, 0.85, -22, 8), box(-5.12, 5.73, -30, -22)];
const gap = (
  martyria: LineEndBarBox[],
  bar: LineEndBarBox[],
  contentEnd = boxWidth,
) => getLineEndBarGap(martyria, contentEnd, bar, spacing, spacing);

describe('the gap before a bar after a martyria that ends a line', () => {
  it('is the terminal spacing without marks past the box', () => {
    expect(gap([pa, rootSign], single)).toBeCloseTo(spacing);
  });

  it('keeps the clearance from a fthora past the box', () => {
    expect(gap([pa, rootSign, fthora], single)).toBeCloseTo(7.07 + spacing);
  });

  it('keeps the clearance when the martyria is moved up or down', () => {
    // The vertical offset moves the martyria and its bar together.
    const shift = (b: LineEndBarBox) => ({
      ...b,
      top: b.top - 8,
      bottom: b.bottom - 8,
    });

    expect(gap([pa, rootSign, fthora].map(shift), single.map(shift))).toBe(
      gap([pa, rootSign, fthora], single),
    );
  });

  it('leaves out an Above bar that is hidden at the break', () => {
    // An Above bar over the end of the note.
    const above = box(6, boxWidth + 7.33, -26, -18);

    expect(gap([pa, rootSign, above], single)).toBeCloseTo(7.33 + spacing);
    expect(gap([pa, rootSign], single)).toBeCloseTo(spacing);
  });

  it('pairs regions at the same height without adding their overhangs', () => {
    // The theseos reaches back only above the note, so a plain Pa keeps the
    // terminal spacing rather than Pa's overhang plus the theseos's.
    expect(gap([pa, rootSign], theseos)).toBeCloseTo(spacing);
    // A fthora at the theseos's height keeps clear of its flourish.
    const highFthora = box(4, boxWidth + 1, -28, -21);
    expect(gap([pa, highFthora], theseos)).toBeCloseTo(1 + spacing + 5.12);
  });

  it('measures from the end of the content before an own bar', () => {
    // The own bar's advance is in the box.
    expect(
      gap([pa, rootSign, fthora], single, boxWidth - singleAdvance),
    ).toBeCloseTo(7.07 + singleAdvance + spacing);
  });
});

describe('the room reserved for a bar after a martyria', () => {
  it('counts an own bar once and adds the next line bar after the box', () => {
    const owned = getLineEndBarReservation(
      boxWidth,
      boxWidth - singleAdvance,
      boxWidth,
      spacing,
      singleAdvance,
    );
    const moved = getLineEndBarReservation(
      boxWidth,
      boxWidth,
      boxWidth,
      spacing,
      singleAdvance,
    );

    expect(owned).toBeCloseTo(spacing);
    expect(moved).toBeCloseTo(spacing + singleAdvance);
  });

  it('reserves ink past the bar advance outside the gap', () => {
    const theseosGap = gap([pa, rootSign], theseos);
    const reservation = getLineEndBarReservation(
      boxWidth,
      boxWidth,
      boxWidth,
      theseosGap,
      5.73,
    );

    expect(theseosGap).toBeCloseTo(spacing);
    expect(reservation).toBeCloseTo(spacing + 5.73);
  });

  it('reserves the martyria ink that reaches past the bar', () => {
    expect(
      getLineEndBarReservation(boxWidth, boxWidth, boxWidth + 8, 3, 0.85),
    ).toBeCloseTo(8);
  });
});

describe('moving an end-of-line glyph to the right margin', () => {
  it('moves it outward to end at the margin', () => {
    expect(getLineEndBarSnapOffset(100, 104)).toBe(4);
  });

  it('keeps the clearance on an overfull line', () => {
    expect(getLineEndBarSnapOffset(100, 97)).toBe(0);
  });
});

describe('the gap after a bar directly before a martyria', () => {
  const leadingGap = (martyria: LineEndBarBox[], bar: LineEndBarBox[]) =>
    getLeadingBarGap(martyria, bar, singleAdvance, spacing, spacing);
  // A fthora above the note, reaching 6.99 px before the box.
  const leftFthora = box(-6.99, 6, -20, -9);

  it('is the terminal spacing without marks before the box', () => {
    expect(leadingGap([pa, rootSign], single)).toBeCloseTo(spacing);
  });

  it('keeps the clearance from a fthora before the box', () => {
    expect(leadingGap([pa, rootSign, leftFthora], single)).toBeCloseTo(
      6.99 + spacing,
    );
  });

  it('adds the overhang of a theseos only at the height of the mark', () => {
    const overhang = 5.73 - singleAdvance;
    expect(leadingGap([pa, leftFthora], theseos)).toBeCloseTo(6.99 + spacing);
    const highFthora = { ...leftFthora, top: -28 };
    expect(leadingGap([pa, highFthora], theseos)).toBeCloseTo(
      6.99 + overhang + spacing,
    );
  });
});
