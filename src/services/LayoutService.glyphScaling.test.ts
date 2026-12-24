import type { InputItem } from 'tex-linebreak';
import { forcedBreak, MAX_COST } from 'tex-linebreak';
import { describe, expect, it } from 'vitest';

import {
  DropCapElement,
  LineBreakType,
  MartyriaElement,
  NoteElement,
  type ScoreElement,
  TempoElement,
  TextBoxElement,
} from '@/models/Element';
import type { Line } from '@/models/Page';
import { PageSetup } from '@/models/PageSetup';
import { resolvePageMargins } from '@/utils/PageMargins';

import { footnotePageSetup } from './FootnoteLayout';
import { positionLines } from './GlyphScaling';
import { LayoutService } from './LayoutService';

const gapWidth = 5;

function createPageSetup() {
  const setup = new PageSetup();
  setup.glyphScaling = true;
  return setup;
}

function elementBox(element: ScoreElement, width: number) {
  return { type: 'box', width, element } as InputItem;
}

const noBreak: InputItem = {
  type: 'penalty',
  cost: MAX_COST,
  width: 0,
  flagged: false,
};

function glue(width: number, stretch = 0, shrink = 0): InputItem {
  return { type: 'glue', width, stretch, shrink };
}

function createNotes(count: number) {
  return Array.from({ length: count }, () => new NoteElement());
}

// The items of a justified paragraph, with boxes of different widths.
function createParagraph(elements: ScoreElement[]) {
  const items: InputItem[] = elements.flatMap((element, index) => [
    elementBox(element, 20 + ((index * 7) % 23)),
    glue(gapWidth, 2.5, 1.5),
  ]);
  items.pop();
  items.push(noBreak, glue(0), forcedBreak());
  return items;
}

function breakParagraph(
  items: InputItem[],
  setup: PageSetup,
  dropCapWidthPx = 0,
  lineLengths: number | number[] = setup.innerPageWidth,
) {
  return LayoutService['breakParagraph'](
    items,
    lineLengths,
    setup,
    dropCapWidthPx,
  );
}

function isScaled(items: InputItem[], setup: PageSetup) {
  return breakParagraph(items, setup).scales.some((scale) => scale !== 1);
}

// Places a paragraph's lines on one page, as processPages does.
function placeLines(
  items: InputItem[],
  setup: PageSetup,
  dropCapWidthPx: number,
  dropCapContinuationLines: number,
  pageNumber: number,
) {
  const lineLengths = Array.from({ length: items.length + 1 }, (_, line) =>
    line > 0 && line <= dropCapContinuationLines
      ? setup.innerPageWidth - dropCapWidthPx
      : setup.innerPageWidth,
  );
  const scaled = breakParagraph(items, setup, dropCapWidthPx, lineLengths);
  const { ratios, breakpoints } = scaled.solution;
  const paragraph = {
    diagnostics: null,
    paragraph: items,
    positions: positionLines(items, scaled.lineLengths, breakpoints, ratios),
    ratios,
    lineHeights: ratios.map(() => 70),
    lineScales: scaled.scales,
    dropCapWidthPx,
    dropCapContinuationLines,
  };
  const elements = items.flatMap((item) =>
    'element' in item ? [item.element as ScoreElement] : [],
  );
  const lines: Line[] = [];
  for (const candidate of LayoutService['getContentLines']([paragraph])) {
    // Placing a drop cap measures its font, which needs a browser.
    candidate.positions = candidate.positions.filter(({ position }) => {
      const item = items[position.item];
      return !('element' in item && item.element instanceof DropCapElement);
    });
    lines.push(
      LayoutService['positionContentLine'](
        candidate,
        setup,
        resolvePageMargins(setup, pageNumber),
        lines.length * 70,
        pageNumber,
        lines.length + 1,
        lines.at(-1) ?? null,
        70,
        50,
        '',
        new Map(),
        elements,
      ).line,
    );
  }
  return lines;
}

describe('glyph scaling in layout', () => {
  it('places wide centered lyrics when the first line cannot stretch enough', () => {
    const setup = createPageSetup();
    setup.rightMargin = setup.pageWidth - setup.leftMargin - 110;
    const notes = createNotes(2);
    // Each 100px lyric projects 30px on either side of its 40px neume.
    const items = notes.flatMap((note, index) => {
      note.neumeWidth = 40;
      note.lyricsWidth = 100;
      const { leftProjection, rightProjection } = LayoutService[
        'getLyricProjections'
      ](note, false);
      const end: InputItem[] =
        index === 0
          ? [
              { ...noBreak, cost: 0, width: rightProjection } as InputItem,
              glue(rightProjection + gapWidth, 2, 1),
            ]
          : [noBreak, glue(rightProjection, MAX_COST), forcedBreak()];
      return [
        noBreak,
        glue(leftProjection),
        elementBox(note, note.neumeWidth),
        ...end,
      ];
    });
    const lines = placeLines(items, setup, 0, 0, 1);
    expect(lines.map((line) => line.glyphScale)).toEqual([1.02, 1]);
    for (const note of notes) {
      expect(note.x).toBeCloseTo(setup.leftMargin + 30);
      expect(note.drawnX).toBeCloseTo(setup.leftMargin + 30 * note.glyphScale);
      expect(note.width).toBe(40);
    }
  });

  it.each([
    { width: 110, scale: 1.02, ratio: Infinity },
    { width: 90, scale: 0.98, ratio: -Infinity },
  ])(
    'reports the actual width of a rigid line at target $width',
    ({ width, scale, ratio }) => {
      const setup = createPageSetup();
      const [first, second] = createNotes(2);
      const items: InputItem[] = [
        elementBox(first, 45),
        noBreak,
        glue(10),
        elementBox(second, 45),
        forcedBreak(),
      ];
      const { solution, lineLengths } = breakParagraph(items, setup, 0, width);
      const [line] = LayoutService['computeLineDiagnostics'](
        items,
        [],
        lineLengths,
        solution.breakpoints,
        solution.ratios,
        0,
        positionLines(
          items,
          lineLengths,
          solution.breakpoints,
          solution.ratios,
        ),
      );

      expect(line.targetWidth).toBeCloseTo(width / scale);
      expect(line).toMatchObject({
        naturalContentWidth: 100,
        actualContentWidth: 100,
        stretchUsed: 0,
        shrinkUsed: 0,
        adjustmentRatio: ratio,
        recomputedBadness: null,
      });
    },
  );

  it('applies only when the setting is on', () => {
    const items = createParagraph(createNotes(60));

    expect(isScaled(items, new PageSetup())).toBe(false);
    expect(isScaled(items, createPageSetup())).toBe(true);
  });

  it('does not change the paragraph items', () => {
    const items = createParagraph(createNotes(60));
    const before = structuredClone(
      items.map(({ type, width }) => ({ type, width })),
    );
    breakParagraph(items, createPageSetup());

    expect(items.map(({ type, width }) => ({ type, width }))).toEqual(before);
  });

  it('gives the usual breaks and spacing when both limits are 100%', () => {
    const setup = createPageSetup();
    setup.glyphScalingMinimum = 1;
    setup.glyphScalingMaximum = 1;
    const items = createParagraph(createNotes(60));
    const scaled = breakParagraph(items, setup);

    expect(scaled.solution).toEqual(
      LayoutService['breakParagraphOptimally'](items, setup.innerPageWidth),
    );
    expect(new Set(scaled.scales)).toEqual(new Set([1]));
    expect(new Set([scaled.lineLengths].flat())).toEqual(
      new Set([setup.innerPageWidth]),
    );
  });

  it('applies to paragraphs of notes, martyriae and tempos after a drop cap', () => {
    const canScale = (...elements: ScoreElement[]) =>
      LayoutService['canScaleParagraph'](
        createParagraph(elements),
        createPageSetup(),
      );
    const centered = new NoteElement();
    centered.lineBreak = true;
    centered.lineBreakType = LineBreakType.Center;
    const textBox = new TextBoxElement();
    textBox.inline = true;

    expect(
      canScale(
        new DropCapElement(),
        new NoteElement(),
        new MartyriaElement(),
        new TempoElement(),
      ),
    ).toBe(true);
    expect(canScale(new NoteElement(), new DropCapElement())).toBe(false);
    expect(canScale(new NoteElement(), centered)).toBe(false);
    expect(canScale(new NoteElement(), textBox)).toBe(false);
  });

  it('does not apply right to left or to footnote text', () => {
    const items = createParagraph(createNotes(60));
    const setup = createPageSetup();

    expect(isScaled(items, footnotePageSetup(setup, 10, 1))).toBe(false);
    setup.melkiteRtl = true;
    expect(isScaled(items, setup)).toBe(false);
  });

  it.each([1, 2])(
    'draws justified lines from margin to margin on page %i',
    (pageNumber) => {
      const setup = createPageSetup();
      setup.facingPages = true;
      setup.leftMargin = 120;
      const margins = resolvePageMargins(setup, pageNumber);
      const lines = placeLines(
        createParagraph(createNotes(90)),
        setup,
        0,
        0,
        pageNumber,
      );

      expect(lines.some((line) => line.glyphScale !== 1)).toBe(true);
      for (const line of lines) {
        const last = line.elements.at(-1)!;
        expect(line.elements[0].drawnX).toBeCloseTo(margins.contentLeft, 6);
        expect(last.drawnX + last.width * last.glyphScale).toBeCloseTo(
          margins.contentRight,
          6,
        );
      }
    },
  );

  it('scales lines beside a drop cap from after its gap', () => {
    const setup = createPageSetup();
    const margins = resolvePageMargins(setup, 1);
    const items = createParagraph([new DropCapElement(), ...createNotes(90)]);
    const dropCapWidth = items[0].width + gapWidth;
    const lines = placeLines(items, setup, dropCapWidth, 1, 1);

    expect(lines[0].glyphScaleOrigin).toBe(margins.contentLeft + dropCapWidth);
    expect(lines[1].elements[0].drawnX).toBeCloseTo(
      margins.contentLeft + dropCapWidth,
    );
    expect(lines[2].elements[0].drawnX).toBeCloseTo(margins.contentLeft);
    for (const line of lines) {
      const last = line.elements.at(-1)!;
      expect(last.glyphScale).toBe(line.glyphScale);
      expect(last.drawnX + last.width * last.glyphScale).toBeCloseTo(
        margins.contentRight,
        6,
      );
    }
  });

  it('clears the scale of an element when scaling is turned off', () => {
    const setup = createPageSetup();
    const notes = createNotes(90);
    const items = createParagraph(notes);
    placeLines(items, setup, 0, 0, 1);
    expect(notes.some((note) => note.glyphScale !== 1)).toBe(true);
    setup.glyphScalingMinimum = 1;
    setup.glyphScalingMaximum = 1;
    placeLines(items, setup, 0, 0, 1);

    for (const note of notes) {
      expect(note).toMatchObject({ glyphScale: 1, glyphScaleOrigin: 0 });
      expect(note.drawnX).toBe(note.x);
    }
  });
});
