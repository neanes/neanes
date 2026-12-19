import { describe, expect, it } from 'vitest';

import type { Bar } from '@/models/Bar';
import {
  BarHeight,
  BarLineBreak,
  BarMartyriaPlacement,
  BarRole,
  BarStylePreset,
  createBar,
} from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import {
  DropCapElement,
  MartyriaElement,
  NoteElement,
  TextBoxElement,
} from '@/models/Element';
import { MeasureBar, QuantitativeNeume } from '@/models/Neumes';
import { PageSetup } from '@/models/PageSetup';

import { applyLegacyBarFields } from './BarPass';

const {
  MeasureBarDouble,
  MeasureBarRight,
  MeasureBarShortDouble,
  MeasureBarShortTheseos,
  MeasureBarShortTheseosAbove,
  MeasureBarTheseos,
  MeasureBarTop,
  MeasureBarTopAbove,
} = MeasureBar;

function note(
  neume: QuantitativeNeume = QuantitativeNeume.Ison,
  left: MeasureBar | null = null,
  right: MeasureBar | null = null,
) {
  const element = new NoteElement();
  element.quantitativeNeume = neume;
  element.measureBarLeft = left;
  element.measureBarRight = right;
  return element;
}

function martyria(left: MeasureBar | null = null) {
  const element = new MartyriaElement();
  element.measureBarLeft = left;
  return element;
}

function bar(glyph: MeasureBar, overrides: Partial<Bar> = {}) {
  const role =
    glyph === MeasureBarTheseos || glyph === MeasureBarShortTheseos
      ? BarRole.Subdivision
      : BarRole.MeasureEdge;
  return createBar(role, { glyph, ...overrides });
}

function style(barHeight: BarHeight) {
  const pageSetup = new PageSetup();
  pageSetup.barHeight = barHeight;
  return pageSetup;
}

// A style that places bars beside martyriae itself, as Bars Only does not.
function placingStyle(barMartyriaPlacement: BarMartyriaPlacement) {
  const pageSetup = style(BarHeight.Half);
  pageSetup.barStylePreset = BarStylePreset.SimonosPetras;
  pageSetup.barMartyriaPlacement = barMartyriaPlacement;
  pageSetup.barLineBreak = BarLineBreak.End;
  return pageSetup;
}

function slots(elements: ScoreElement[]) {
  return elements.map((element) =>
    element instanceof NoteElement || element instanceof MartyriaElement
      ? [element.measureBarLeft, element.measureBarRight]
      : null,
  );
}

describe('applyLegacyBarFields', () => {
  it('draws a boundary before a note as its left bar', () => {
    const elements = [note(), note()];
    elements[0].barAfter = bar(MeasureBarShortDouble);

    applyLegacyBarFields(elements, style(BarHeight.Half));

    expect(slots(elements)).toEqual([
      [null, null],
      [MeasureBarShortDouble, null],
    ]);
  });

  it('draws a boundary before a martyria above the martyria', () => {
    const elements = [note(), martyria()];
    elements[0].barAfter = bar(MeasureBarTop);

    applyLegacyBarFields(elements, style(BarHeight.Half));

    expect(slots(elements)).toEqual([
      [null, null],
      [MeasureBarTopAbove, null],
    ]);
  });

  it('draws a boundary after a martyria above the martyria when asked', () => {
    const elements = [note(), martyria(), note()];
    elements[1].barAfter = bar(MeasureBarTop);

    applyLegacyBarFields(elements, placingStyle(BarMartyriaPlacement.Above));

    expect(slots(elements)).toEqual([
      [null, null],
      [MeasureBarTopAbove, null],
      [null, null],
    ]);
  });

  it('merges bars on both sides of a martyria into the stronger', () => {
    const elements = [note(), martyria(), note()];
    elements[0].barAfter = createBar(BarRole.Subdivision);
    elements[1].barAfter = createBar(BarRole.MeasureEdge);

    applyLegacyBarFields(elements, placingStyle(BarMartyriaPlacement.Above));

    expect(slots(elements)[1]).toEqual([MeasureBarTopAbove, null]);
  });

  it.each(Object.values(BarMartyriaPlacement))(
    'draws bars on their own side of a martyria in Bars Only (%s)',
    (placement) => {
      const pageSetup = style(BarHeight.Half);
      pageSetup.barMartyriaPlacement = placement;
      const draw = (before: MeasureBar | null, after: MeasureBar | null) => {
        const elements = [note(), martyria(), note()];
        elements[0].barAfter = before && bar(before);
        elements[1].barAfter = after && bar(after);
        applyLegacyBarFields(elements, pageSetup);
        const [first, middle, last] = slots(elements);
        expect(first).toEqual([null, null]);
        return [middle![0], middle![1], last![0]];
      };

      expect(draw(MeasureBarTop, null)).toEqual([
        MeasureBarTopAbove,
        null,
        null,
      ]);
      expect(draw(null, MeasureBarTop)).toEqual([null, null, MeasureBarTop]);
      expect(draw(MeasureBarTop, MeasureBarShortDouble)).toEqual([
        MeasureBarTopAbove,
        null,
        MeasureBarShortDouble,
      ]);
      expect(draw(MeasureBarRight, MeasureBarDouble)).toEqual([
        MeasureBarRight,
        null,
        MeasureBarDouble,
      ]);

      // With nothing after it, the martyria draws the bar.
      const elements = [note(), martyria()];
      elements[1].barAfter = bar(MeasureBarTop);
      applyLegacyBarFields(elements, pageSetup);
      expect(slots(elements)[1]).toEqual([null, MeasureBarTop]);
    },
  );

  it('draws bars on either side of a martyria after it when asked', () => {
    const elements = [note(), martyria(), note()];
    elements[0].barAfter = createBar(BarRole.Subdivision);
    const pageSetup = placingStyle(BarMartyriaPlacement.After);

    applyLegacyBarFields(elements, pageSetup);

    expect(slots(elements)).toEqual([
      [null, null],
      [null, null],
      [MeasureBarShortTheseos, null],
    ]);

    // Bars on both sides merge after the martyria, keeping the stronger.
    elements[1].barAfter = createBar(BarRole.MeasureEdge);
    applyLegacyBarFields(elements, pageSetup);

    expect(slots(elements)[2]).toEqual([MeasureBarTop, null]);
  });

  it('draws a bar after a martyria at the end of a staff on its right', () => {
    const elements = [note(), martyria()];
    elements[0].barAfter = bar(MeasureBarTop);
    const pageSetup = placingStyle(BarMartyriaPlacement.After);

    applyLegacyBarFields(elements, pageSetup);

    expect(slots(elements)).toEqual([
      [null, null],
      [null, MeasureBarTop],
    ]);
  });

  it('draws bars beside a right-aligned martyria, not above it', () => {
    const elements = [note(), martyria(), note()];
    (elements[1] as MartyriaElement).alignRight = true;
    elements[0].barAfter = createBar(BarRole.Subdivision);
    elements[1].barAfter = createBar(BarRole.MeasureEdge);

    applyLegacyBarFields(elements, placingStyle(BarMartyriaPlacement.Above));

    // The stronger of the two ends the line.
    expect(slots(elements)).toEqual([
      [null, MeasureBarTop],
      [null, null],
      [null, null],
    ]);

    // In Bars Only, the one before the martyria still goes after the neume.
    elements[0].barAfter = createBar(BarRole.MeasureEdge);
    elements[1].barAfter = null;
    applyLegacyBarFields(elements, style(BarHeight.Half));
    expect(slots(elements)).toEqual([
      [null, MeasureBarTop],
      [null, null],
      [null, null],
    ]);
  });

  it('draws a bar after a right-aligned martyria at the line break', () => {
    const elements = [note(), martyria(), note()];
    (elements[1] as MartyriaElement).alignRight = true;
    elements[1].barAfter = createBar(BarRole.MeasureEdge);
    const drawn = (preset: BarStylePreset, barLineBreak: BarLineBreak) => {
      const pageSetup = style(BarHeight.Half);
      Object.assign(pageSetup, { barStylePreset: preset, barLineBreak });
      applyLegacyBarFields(elements, pageSetup);
      const [before, , after] = slots(elements);
      return [before![1], after![0]];
    };
    const { Karas, None } = BarStylePreset;

    expect(drawn(Karas, BarLineBreak.End)).toEqual([MeasureBarTop, null]);
    expect(drawn(Karas, BarLineBreak.Start)).toEqual([null, MeasureBarTop]);
    expect(drawn(Karas, BarLineBreak.Both)).toEqual([
      MeasureBarTop,
      MeasureBarTop,
    ]);
    // Older scores open like this, and drew it only at the start.
    expect(drawn(None, BarLineBreak.Both)).toEqual([null, MeasureBarTop]);

    elements.pop();
    expect(slots(elements).length).toBe(2);
    applyLegacyBarFields(elements, style(BarHeight.Half));
    expect(slots(elements)).toEqual([
      [null, MeasureBarTop],
      [null, null],
    ]);
  });

  it('records which bar each slot draws', () => {
    const elements = [note(), note(), new TextBoxElement()];
    elements[0].barAfter = bar(MeasureBarShortDouble);
    elements[1].barAfter = bar(MeasureBarTop);

    applyLegacyBarFields(elements, style(BarHeight.Half));

    const [first, second] = elements as NoteElement[];
    expect(first.measureBarLeftSource).toBeNull();
    expect(first.measureBarRightSource).toBeNull();
    expect(second.measureBarLeftSource).toBe(first.barAfter);
    expect(second.measureBarRightSource).toBe(second.barAfter);

    first.barAfter = null;
    applyLegacyBarFields(elements, style(BarHeight.Half));

    expect(second.measureBarLeftSource).toBeNull();
  });

  it('draws a boundary before text as a right bar', () => {
    const elements = [note(), new TextBoxElement()];
    elements[0].barAfter = bar(MeasureBarTop);

    applyLegacyBarFields(elements, style(BarHeight.Half));

    expect(slots(elements)).toEqual([[null, MeasureBarTop], null]);
  });

  it('draws a boundary after a drop cap on the next note', () => {
    const elements = [new DropCapElement(), note()];
    elements[0].barAfter = bar(MeasureBarShortTheseos);

    applyLegacyBarFields(elements, style(BarHeight.Half));

    expect(slots(elements)).toEqual([null, [MeasureBarShortTheseos, null]]);
  });

  it('draws a boundary inside a neume as its Above bar', () => {
    const elements = [note(QuantitativeNeume.RunningElaphron)];
    (elements[0] as NoteElement).barInside = bar(MeasureBarShortTheseos);

    applyLegacyBarFields(elements, style(BarHeight.Half));

    expect(slots(elements)).toEqual([[MeasureBarShortTheseosAbove, null]]);
  });

  it('keeps a short bar before a split-point neume outside it', () => {
    const elements = [note(), note(QuantitativeNeume.RunningElaphron)];
    elements[0].barAfter = bar(MeasureBarShortDouble);

    applyLegacyBarFields(elements, style(BarHeight.Half));

    expect(slots(elements)[1]).toEqual([MeasureBarShortDouble, null]);
  });

  it('moves a boundary before a neume with an inside bar to the right', () => {
    const elements = [note(), note(QuantitativeNeume.Hyporoe)];
    elements[0].barAfter = bar(MeasureBarShortDouble);
    (elements[1] as NoteElement).barInside = bar(MeasureBarShortTheseos);

    applyLegacyBarFields(elements, style(BarHeight.Half));

    expect(slots(elements)).toEqual([
      [null, MeasureBarShortDouble],
      [MeasureBarShortTheseosAbove, null],
    ]);
  });

  it('carries offsets', () => {
    const elements = [note(), note(), note()];
    elements[0].barAfter = bar(MeasureBarTop, { offsetX: 1, offsetY: 2 });

    applyLegacyBarFields(elements, style(BarHeight.Half));

    const second = elements[1] as NoteElement;
    expect([
      second.measureBarLeftOffsetX,
      second.measureBarLeftOffsetY,
    ]).toEqual([1, 2]);
  });

  it('gives bars without a glyph a default glyph for the bar height', () => {
    const elements = [note(), note(), note()];
    elements[0].barAfter = createBar(BarRole.MeasureEdge);
    elements[1].barAfter = createBar(BarRole.Subdivision);

    applyLegacyBarFields(elements, style(BarHeight.Full));
    expect(slots(elements).map((s) => s![0])).toEqual([
      null,
      MeasureBarRight,
      MeasureBarTheseos,
    ]);

    applyLegacyBarFields(elements, style(BarHeight.Half));
    expect(slots(elements).map((s) => s![0])).toEqual([
      null,
      MeasureBarTop,
      MeasureBarShortTheseos,
    ]);
  });

  it('clears slots whose boundary was removed', () => {
    const elements = [note(), note()];
    elements[0].barAfter = bar(MeasureBarTop);
    applyLegacyBarFields(elements, style(BarHeight.Half));

    elements[0].barAfter = null;
    applyLegacyBarFields(elements, style(BarHeight.Half));

    expect(slots(elements)[1]).toEqual([null, null]);
  });
});

describe('line-break glyphs', () => {
  // Measures 2 | 2:2 | 2 in the Karas style, with half-height bars.
  function measures(lineBreakMode: BarLineBreak) {
    const elements = [note(), note(), note(), note(), note(), note(), note()];
    elements[1].barAfter = createBar(BarRole.MeasureEdge);
    elements[3].barAfter = createBar(BarRole.Subdivision);
    elements[5].barAfter = createBar(BarRole.MeasureEdge);
    const pageSetup = style(BarHeight.Half);
    pageSetup.barStylePreset = BarStylePreset.Karas;
    pageSetup.barLineBreak = lineBreakMode;
    return { elements, pageSetup };
  }

  const lineBreak = (element: ScoreElement) => {
    const holder = element as NoteElement;
    return [holder.lineBreakBarEnd, holder.lineBreakBarStart];
  };

  it('gives each side of a break the glyph of the measure on that side', () => {
    const { elements, pageSetup } = measures(BarLineBreak.Both);

    applyLegacyBarFields(elements, pageSetup);

    expect(slots(elements).map((slot) => slot![0])).toEqual([
      null,
      null,
      MeasureBarShortDouble,
      null,
      MeasureBarShortTheseos,
      null,
      MeasureBarShortDouble,
    ]);
    expect(lineBreak(elements[2])).toEqual([
      MeasureBarTop,
      MeasureBarShortDouble,
    ]);
    expect(lineBreak(elements[4])).toEqual([
      MeasureBarShortTheseos,
      MeasureBarShortTheseos,
    ]);
    expect(lineBreak(elements[6])).toEqual([
      MeasureBarShortDouble,
      MeasureBarTop,
    ]);
    expect(lineBreak(elements[0])).toEqual([null, null]);
  });

  it('draws a bar at a break only at the end of the line', () => {
    const { elements, pageSetup } = measures(BarLineBreak.End);

    applyLegacyBarFields(elements, pageSetup);

    expect(lineBreak(elements[2])).toEqual([MeasureBarTop, null]);
  });

  it('draws a bar at a break only at the start of the next line', () => {
    const { elements, pageSetup } = measures(BarLineBreak.Start);

    applyLegacyBarFields(elements, pageSetup);

    expect(lineBreak(elements[2])).toEqual([null, MeasureBarShortDouble]);
  });

  it('starts the next line with the bar after an inline martyria', () => {
    for (const lineBreakMode of Object.values(BarLineBreak)) {
      const { elements: notes, pageSetup } = measures(lineBreakMode);
      pageSetup.barMartyriaPlacement = BarMartyriaPlacement.After;
      const elements = [...notes.slice(0, 2), martyria(), ...notes.slice(2)];

      applyLegacyBarFields(elements, pageSetup);

      // Nothing for the end of the line, so the bar stays on the note.
      expect((elements[3] as NoteElement).measureBarLeft).toBe(
        MeasureBarShortDouble,
      );
      expect((elements[3] as NoteElement).lineBreakBarEnd).toBeNull();
      expect((elements[2] as MartyriaElement).measureBarRight).toBeNull();
    }
  });

  it('reports the elements whose drawn bars changed', () => {
    const { elements, pageSetup } = measures(BarLineBreak.Both);

    expect(applyLegacyBarFields(elements, pageSetup).size).toBe(3);
    expect(applyLegacyBarFields(elements, pageSetup).size).toBe(0);

    // Removing the subdivision turns the outer double bars single.
    elements[3].barAfter = null;

    expect([...applyLegacyBarFields(elements, pageSetup)]).toEqual([
      elements[2],
      elements[4],
      elements[6],
    ]);
  });
});
