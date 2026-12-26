import { describe, expect, it } from 'vitest';

import {
  ModeKeyElement,
  NoteElement,
  RichTextBoxElement,
  type ScoreElement,
  TextBoxElement,
} from '@/models/Element';

import { LayoutService } from './LayoutService';

function withGap<
  T extends TextBoxElement | RichTextBoxElement | ModeKeyElement,
>(element: T, marginBottom: number) {
  element.height = 30;
  element.marginBottom = marginBottom;
  return element;
}

function overhang(...elements: ScoreElement[]) {
  return LayoutService['getLineOverhang'](elements);
}

// Lines of one block element each, as a footnote body has.
function drawnHeight(
  ...elements: (TextBoxElement | RichTextBoxElement | ModeKeyElement)[]
) {
  const paragraphs = elements.map((element) => ({
    diagnostics: null,
    paragraph: [{ type: 'box' as const, width: 10, element }],
    positions: [{ item: 0, line: 0, xOffset: 0, width: 10 }],
    ratios: [0],
    lineHeights: [LayoutService['getLineHeight']([element], 0, 0, 0)],
    lineScales: [1],
    dropCapWidthPx: 0,
    dropCapContinuationLines: 0,
  }));
  return LayoutService['getDrawnHeight'](
    LayoutService['getContentLines'](paragraphs),
  );
}

describe('negative gaps', () => {
  it('counts a negative gap below as overhang', () => {
    for (const element of [
      new TextBoxElement(),
      new RichTextBoxElement(),
      new ModeKeyElement(),
    ]) {
      expect(overhang(withGap(element, -20))).toBe(20);
    }
  });

  it('has no overhang without a negative gap below', () => {
    const box = withGap(new TextBoxElement(), 0);
    // A gap above moves the box and its bottom together.
    box.marginTop = -20;
    expect(overhang(box)).toBe(0);
    expect(overhang(withGap(new TextBoxElement(), 20))).toBe(0);
    expect(overhang(new NoteElement())).toBe(0);
  });

  it('ignores the gaps of inline boxes', () => {
    const text = withGap(new TextBoxElement(), -20);
    text.inline = true;
    const richText = withGap(new RichTextBoxElement(), -20);
    richText.inline = true;
    expect(overhang(text, richText)).toBe(0);
  });

  it('measures lines to their lowest drawn bottom', () => {
    const box = (gap: number) => withGap(new RichTextBoxElement(), gap);
    expect(drawnHeight(box(0), box(5))).toBe(65);
    expect(drawnHeight(box(-20))).toBe(30);
    expect(drawnHeight(box(-20), box(0))).toBe(40);
    expect(drawnHeight(box(-50), box(0))).toBe(30);
  });
});
