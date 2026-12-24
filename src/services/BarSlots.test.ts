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
import { MeasureBar, QuantitativeNeume, TempoSign } from '@/models/Neumes';
import { PageSetup } from '@/models/PageSetup';

import { applyBarSlots, getBarGeneration } from './BarPass';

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

describe('applyBarSlots', () => {
  it('draws a boundary before a note as its left bar', () => {
    const elements = [note(), note()];
    elements[0].barAfter = bar(MeasureBarShortDouble);

    applyBarSlots(elements, style(BarHeight.Half));

    expect(slots(elements)).toEqual([
      [null, null],
      [MeasureBarShortDouble, null],
    ]);
  });

  it('draws a boundary before a martyria above the martyria', () => {
    const elements = [note(), martyria()];
    elements[0].barAfter = bar(MeasureBarTop);

    applyBarSlots(elements, placingStyle(BarMartyriaPlacement.Above));

    expect(slots(elements)).toEqual([
      [null, null],
      [MeasureBarTopAbove, null],
    ]);
  });

  it('draws a boundary after a martyria above the martyria when asked', () => {
    const elements = [note(), martyria(), note()];
    elements[1].barAfter = bar(MeasureBarTop);

    applyBarSlots(elements, placingStyle(BarMartyriaPlacement.Above));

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

    applyBarSlots(elements, placingStyle(BarMartyriaPlacement.Above));

    expect(slots(elements)[1]).toEqual([MeasureBarTopAbove, null]);
  });

  it.each(Object.values(BarMartyriaPlacement))(
    'draws bars on their own side of a martyria in Bars Only (%s)',
    (placement) => {
      const pageSetup = style(BarHeight.Half);
      pageSetup.barMartyriaPlacement = placement;
      const draw = (before: MeasureBar | null, after: MeasureBar | null) => {
        const elements = [note(), martyria(), note()];
        elements[0].barAfter = before && bar(before, { onMartyria: true });
        elements[1].barAfter = after && bar(after);
        applyBarSlots(elements, pageSetup);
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
      applyBarSlots(elements, pageSetup);
      expect(slots(elements)[1]).toEqual([null, MeasureBarTop]);
    },
  );

  it('draws bars on either side of a martyria after it when asked', () => {
    const elements = [note(), martyria(), note()];
    elements[0].barAfter = createBar(BarRole.Subdivision);
    const pageSetup = placingStyle(BarMartyriaPlacement.After);

    applyBarSlots(elements, pageSetup);

    expect(slots(elements)).toEqual([
      [null, null],
      [null, null],
      [MeasureBarShortTheseos, null],
    ]);

    // Bars on both sides merge after the martyria, keeping the stronger.
    elements[1].barAfter = createBar(BarRole.MeasureEdge);
    applyBarSlots(elements, pageSetup);

    expect(slots(elements)[2]).toEqual([MeasureBarTop, null]);
  });

  it('draws a bar after a martyria at the end of a staff on its right', () => {
    const elements = [note(), martyria()];
    elements[0].barAfter = bar(MeasureBarTop);
    const pageSetup = placingStyle(BarMartyriaPlacement.After);

    applyBarSlots(elements, pageSetup);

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

    applyBarSlots(elements, placingStyle(BarMartyriaPlacement.Above));

    // The stronger of the two ends the line.
    expect(slots(elements)).toEqual([
      [null, MeasureBarTop],
      [null, null],
      [null, null],
    ]);

    // In Bars Only, the one before the martyria still goes after the neume.
    elements[0].barAfter = createBar(BarRole.MeasureEdge);
    elements[1].barAfter = null;
    applyBarSlots(elements, style(BarHeight.Half));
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
      applyBarSlots(elements, pageSetup);
      const [before, , after = null] = slots(elements);
      return [before![1], after?.[0] ?? null];
    };
    const { Karas } = BarStylePreset;

    expect(drawn(Karas, BarLineBreak.End)).toEqual([MeasureBarTop, null]);
    expect(drawn(Karas, BarLineBreak.Start)).toEqual([null, MeasureBarTop]);
    expect(drawn(Karas, BarLineBreak.Both)).toEqual([
      MeasureBarTop,
      MeasureBarTop,
    ]);

    elements.pop();
    expect(slots(elements).length).toBe(2);
    expect(drawn(Karas, BarLineBreak.Start)).toEqual([MeasureBarTop, null]);
  });

  describe('with right-aligned martyriae included', () => {
    const { Above, After } = BarMartyriaPlacement;
    const { End, Start, Both } = BarLineBreak;

    function including(placement: BarMartyriaPlacement, lineBreak = End) {
      const pageSetup = placingStyle(placement);
      pageSetup.barMartyriaIncludesRightAligned = true;
      pageSetup.barLineBreak = lineBreak;
      return pageSetup;
    }

    function rightAligned(tempo: TempoSign | null = null) {
      const element = martyria();
      element.alignRight = true;
      element.tempo = tempo;
      return element;
    }

    it('draws a bar before one at the martyria', () => {
      const elements = [note(), rightAligned(), note()];
      elements[0].barAfter = createBar(BarRole.MeasureEdge);
      for (const lineBreak of Object.values(BarLineBreak)) {
        applyBarSlots(elements, including(Above, lineBreak));
        expect(slots(elements)).toEqual([
          [null, null],
          [MeasureBarTopAbove, null],
          [null, null],
        ]);
        applyBarSlots(elements, including(After, lineBreak));
        expect(slots(elements)).toEqual([
          [null, null],
          [null, MeasureBarTop],
          [null, null],
        ]);
      }
    });

    it('draws a bar after one at the line break', () => {
      const elements = [note(), rightAligned(), note()];
      elements[1].barAfter = createBar(BarRole.MeasureEdge);
      const drawn = (
        placement: BarMartyriaPlacement,
        lineBreak: BarLineBreak,
      ) => {
        applyBarSlots(elements, including(placement, lineBreak));
        const { lineBreakBarEnd, lineBreakBarStart } =
          elements[1] as MartyriaElement;
        expect([lineBreakBarEnd, lineBreakBarStart]).toEqual([null, null]);
        const [first, middle, last] = slots(elements);
        expect(first).toEqual([null, null]);
        return [...middle!, last![0]];
      };

      expect(drawn(Above, End)).toEqual([MeasureBarTopAbove, null, null]);
      expect(drawn(Above, Start)).toEqual([null, null, MeasureBarTop]);
      expect(drawn(Above, Both)).toEqual([
        MeasureBarTopAbove,
        null,
        MeasureBarTop,
      ]);
      expect(drawn(After, End)).toEqual([null, MeasureBarTop, null]);
      expect(drawn(After, Start)).toEqual([null, null, MeasureBarTop]);
      expect(drawn(After, Both)).toEqual([null, MeasureBarTop, MeasureBarTop]);

      // With nothing after it to draw the bar, the martyria does.
      elements.pop();
      applyBarSlots(elements, including(Above, Start));
      expect(slots(elements)[1]).toEqual([MeasureBarTopAbove, null]);
      elements.push(rightAligned());
      applyBarSlots(elements, including(After, Start));
      expect(slots(elements).slice(1)).toEqual([
        [null, MeasureBarTop],
        [null, null],
      ]);
    });

    it('draws a full-height bar above a martyria at half height', () => {
      const elements = [note(), rightAligned()];
      elements[0].barAfter = createBar(BarRole.MeasureEdge);
      const pageSetup = including(Above);
      pageSetup.barHeight = BarHeight.Full;

      applyBarSlots(elements, pageSetup);
      expect(slots(elements)[1]).toEqual([MeasureBarTopAbove, null]);
      expect((elements[1] as MartyriaElement).measureBarLeftSource).toBe(
        elements[0].barAfter,
      );
    });

    it('keeps the stronger of bars on both sides', () => {
      const elements = [note(), rightAligned(), note()];
      elements[0].barAfter = createBar(BarRole.Subdivision);
      elements[1].barAfter = createBar(BarRole.MeasureEdge);

      applyBarSlots(elements, including(Above));
      expect(slots(elements)[1]).toEqual([MeasureBarTopAbove, null]);
      applyBarSlots(elements, including(After));
      expect(slots(elements)[1]).toEqual([null, MeasureBarTop]);
    });

    it('leaves a bar between two martyriae on the inline one', () => {
      const elements = [note(), martyria(), rightAligned()];
      elements[1].barAfter = createBar(BarRole.MeasureEdge);

      applyBarSlots(elements, including(Above));
      expect(slots(elements).slice(1)).toEqual([
        [MeasureBarTopAbove, null],
        [null, null],
      ]);
    });

    it('draws a bar before one that follows text', () => {
      const elements = [new TextBoxElement(), rightAligned()];
      elements[0].barAfter = createBar(BarRole.MeasureEdge);

      applyBarSlots(elements, including(Above));
      expect(slots(elements)[1]).toEqual([MeasureBarTopAbove, null]);
    });

    it('draws the bar after a martyria with a tempo above it', () => {
      const elements = [note(), rightAligned(TempoSign.VerySlowAbove), note()];
      const [, middle] = elements as [NoteElement, MartyriaElement];
      elements[0].barAfter = createBar(BarRole.MeasureEdge);
      const pageSetup = including(Above);
      const drawAfterEdit = () => {
        applyBarSlots(elements, pageSetup, {
          generation: getBarGeneration(elements)!,
          objects: [middle],
        });
        return slots(elements)[1];
      };

      applyBarSlots(elements, pageSetup);
      expect(slots(elements)[1]).toEqual([null, MeasureBarTop]);
      middle.tempo = null;
      expect(drawAfterEdit()).toEqual([MeasureBarTopAbove, null]);
      middle.tempo = TempoSign.VerySlowAbove;
      expect(drawAfterEdit()).toEqual([null, MeasureBarTop]);
    });

    it('draws a bar at the line end before a neume with a bar inside', () => {
      const elements = [
        note(),
        rightAligned(),
        note(QuantitativeNeume.Hyporoe),
      ];
      const [first, middle, last] = elements as [
        NoteElement,
        MartyriaElement,
        NoteElement,
      ];
      middle.barAfter = createBar(BarRole.MeasureEdge);
      last.barInside = createBar(BarRole.Subdivision);
      const optionOff = placingStyle(Above);
      const barsOnly = style(BarHeight.Half);

      for (const lineBreak of Object.values(BarLineBreak)) {
        optionOff.barLineBreak = lineBreak;
        barsOnly.barLineBreak = lineBreak;
        for (const [pageSetup, expected] of [
          [optionOff, [first, 'measureBarRight', MeasureBarTop]],
          [
            including(Above, lineBreak),
            [middle, 'measureBarLeft', MeasureBarTopAbove],
          ],
          [
            including(After, lineBreak),
            [middle, 'measureBarRight', MeasureBarTop],
          ],
          [barsOnly, [middle, 'measureBarRight', MeasureBarTop]],
        ] as const) {
          applyBarSlots(elements, pageSetup);
          const [holder, side, glyph] = expected;
          expect(holder[side]).toBe(glyph);
          expect(holder[`${side}Source`]).toBe(middle.barAfter);
          expect(slots(elements).flat().filter(Boolean)).toHaveLength(2);
          expect(last.measureBarLeft).toBe(MeasureBarShortTheseosAbove);
          expect(last.measureBarLeftSource).toBe(last.barInside);
        }
      }
    });
  });

  describe('beside a martyria in Bars Only', () => {
    // The slots of a neume, a martyria and a neume.
    function draw(
      before: Bar | null,
      after: Bar | null,
      { alignRight = true, tempo = null as TempoSign | null } = {},
      pageSetup = style(BarHeight.Half),
    ) {
      const middle = martyria();
      Object.assign(middle, { alignRight, tempo });
      const elements = [note(), middle, note()];
      elements[0].barAfter = before;
      middle.barAfter = after;
      applyBarSlots(elements, pageSetup);
      return slots(elements).map((slot) => slot!.map((glyph) => glyph ?? ''));
    }
    const onMartyria = { onMartyria: true };

    it('draws a bar on a right-aligned martyria where it was placed', () => {
      expect(draw(bar(MeasureBarTop, onMartyria), null)).toEqual([
        ['', ''],
        [MeasureBarTopAbove, ''],
        ['', ''],
      ]);
      expect(draw(bar(MeasureBarRight, onMartyria), null)).toEqual([
        ['', ''],
        [MeasureBarRight, ''],
        ['', ''],
      ]);
      expect(draw(bar(MeasureBarTop), null)).toEqual([
        ['', MeasureBarTop],
        ['', ''],
        ['', ''],
      ]);
      expect(draw(bar(MeasureBarRight), null)[0]).toEqual([
        '',
        MeasureBarRight,
      ]);
    });

    it('draws a bar after a right-aligned martyria at the line break', () => {
      const drawn = (barLineBreak: BarLineBreak) => {
        const pageSetup = style(BarHeight.Half);
        pageSetup.barLineBreak = barLineBreak;
        const [, middle, last] = draw(
          bar(MeasureBarTop, onMartyria),
          bar(MeasureBarRight),
          {},
          pageSetup,
        );
        return [...middle, last[0]];
      };
      expect(drawn(BarLineBreak.End)).toEqual([
        MeasureBarTopAbove,
        MeasureBarRight,
        '',
      ]);
      expect(drawn(BarLineBreak.Start)).toEqual([
        MeasureBarTopAbove,
        '',
        MeasureBarRight,
      ]);
      expect(drawn(BarLineBreak.Both)).toEqual([
        MeasureBarTopAbove,
        MeasureBarRight,
        MeasureBarRight,
      ]);
    });

    it('draws a short bar after a martyria with a tempo above it', () => {
      const tempo = { tempo: TempoSign.VerySlowAbove };
      expect(draw(bar(MeasureBarTop, onMartyria), null, tempo)[1]).toEqual([
        '',
        MeasureBarTop,
      ]);
      expect(draw(bar(MeasureBarRight, onMartyria), null, tempo)[1]).toEqual([
        MeasureBarRight,
        '',
      ]);
      // With a bar there already, the stronger is drawn.
      expect(
        draw(
          bar(MeasureBarShortDouble, onMartyria),
          bar(MeasureBarTop),
          tempo,
        )[1],
      ).toEqual(['', MeasureBarShortDouble]);
    });

    it('draws a short bar of the neume before an inline martyria between them', () => {
      const inline = { alignRight: false };
      expect(draw(bar(MeasureBarTop), null, inline)[1]).toEqual([
        MeasureBarTop,
        '',
      ]);
      expect(draw(bar(MeasureBarTop, onMartyria), null, inline)[1]).toEqual([
        MeasureBarTopAbove,
        '',
      ]);
      expect(draw(bar(MeasureBarRight), null, inline)).toEqual(
        draw(bar(MeasureBarRight, onMartyria), null, inline),
      );
    });

    it('ignores the marker in the other styles', () => {
      for (const alignRight of [false, true]) {
        for (const included of [false, true]) {
          for (const placement of Object.values(BarMartyriaPlacement)) {
            const pageSetup = placingStyle(placement);
            pageSetup.barMartyriaIncludesRightAligned = included;
            const plain = createBar(BarRole.MeasureEdge);
            expect(
              draw(
                { ...plain, ...onMartyria },
                null,
                { alignRight },
                pageSetup,
              ),
            ).toEqual(draw(plain, null, { alignRight }, pageSetup));
          }
        }
      }
    });

    it('draws bars on both sides of an inline martyria at a break after it', () => {
      const elements = [note(), martyria(), note()];
      elements[0].barAfter = bar(MeasureBarRight);
      elements[1].barAfter = bar(MeasureBarShortDouble);
      applyBarSlots(elements, style(BarHeight.Half));
      const last = elements[2] as NoteElement;
      expect(last.lineBreakBarEnd).toBe(MeasureBarShortDouble);
      expect(last.lineBreakBarStart).toBe(MeasureBarShortDouble);
    });
  });

  it('records which bar each slot draws', () => {
    const elements = [note(), note(), new TextBoxElement()];
    elements[0].barAfter = bar(MeasureBarShortDouble);
    elements[1].barAfter = bar(MeasureBarTop);

    applyBarSlots(elements, style(BarHeight.Half));

    const [first, second] = elements as NoteElement[];
    expect(first.measureBarLeftSource).toBeNull();
    expect(first.measureBarRightSource).toBeNull();
    expect(second.measureBarLeftSource).toBe(first.barAfter);
    expect(second.measureBarRightSource).toBe(second.barAfter);

    first.barAfter = null;
    applyBarSlots(elements, style(BarHeight.Half));

    expect(second.measureBarLeftSource).toBeNull();
  });

  it('draws a boundary before text as a right bar', () => {
    const elements = [note(), new TextBoxElement()];
    elements[0].barAfter = bar(MeasureBarTop);

    applyBarSlots(elements, style(BarHeight.Half));

    expect(slots(elements)).toEqual([[null, MeasureBarTop], null]);
  });

  it('draws a boundary after a drop cap on the next note', () => {
    const elements = [new DropCapElement(), note()];
    elements[0].barAfter = bar(MeasureBarShortTheseos);

    applyBarSlots(elements, style(BarHeight.Half));

    expect(slots(elements)).toEqual([null, [MeasureBarShortTheseos, null]]);
  });

  it('draws a boundary inside a neume as its Above bar', () => {
    const elements = [note(QuantitativeNeume.RunningElaphron)];
    (elements[0] as NoteElement).barInside = bar(MeasureBarShortTheseos);

    applyBarSlots(elements, style(BarHeight.Half));

    expect(slots(elements)).toEqual([[MeasureBarShortTheseosAbove, null]]);
  });

  it('keeps a short bar before a split-point neume outside it', () => {
    const elements = [note(), note(QuantitativeNeume.RunningElaphron)];
    elements[0].barAfter = bar(MeasureBarShortDouble);

    applyBarSlots(elements, style(BarHeight.Half));

    expect(slots(elements)[1]).toEqual([MeasureBarShortDouble, null]);
  });

  it('moves a boundary before a neume with an inside bar to the right', () => {
    const elements = [note(), note(QuantitativeNeume.Hyporoe)];
    elements[0].barAfter = bar(MeasureBarShortDouble);
    (elements[1] as NoteElement).barInside = bar(MeasureBarShortTheseos);

    applyBarSlots(elements, style(BarHeight.Half));

    expect(slots(elements)).toEqual([
      [null, MeasureBarShortDouble],
      [MeasureBarShortTheseosAbove, null],
    ]);
  });

  it('carries offsets', () => {
    const elements = [note(), note(), note()];
    elements[0].barAfter = bar(MeasureBarTop, { offsetX: 1, offsetY: 2 });

    applyBarSlots(elements, style(BarHeight.Half));

    const second = elements[1] as NoteElement;
    expect([
      second.measureBarLeftOffsetX,
      second.measureBarLeftOffsetY,
    ]).toEqual([1, 2]);
  });

  it('gives bars the glyph for the bar height where the style decides', () => {
    const karas = (height: BarHeight) =>
      Object.assign(style(height), { barStylePreset: BarStylePreset.Karas });
    const elements = [note(), note(), note()];
    elements[0].barAfter = createBar(BarRole.MeasureEdge);
    elements[1].barAfter = createBar(BarRole.Subdivision);

    applyBarSlots(elements, karas(BarHeight.Full));
    expect(slots(elements).map((s) => s![0])).toEqual([
      null,
      MeasureBarDouble,
      MeasureBarTheseos,
    ]);

    applyBarSlots(elements, karas(BarHeight.Half));
    expect(slots(elements).map((s) => s![0])).toEqual([
      null,
      MeasureBarShortDouble,
      MeasureBarShortTheseos,
    ]);
  });

  it('clears slots whose boundary was removed', () => {
    const elements = [note(), note()];
    elements[0].barAfter = bar(MeasureBarTop);
    applyBarSlots(elements, style(BarHeight.Half));

    elements[0].barAfter = null;
    applyBarSlots(elements, style(BarHeight.Half));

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

    applyBarSlots(elements, pageSetup);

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

    applyBarSlots(elements, pageSetup);

    expect(lineBreak(elements[2])).toEqual([MeasureBarTop, null]);
  });

  it('draws a bar at a break only at the start of the next line', () => {
    const { elements, pageSetup } = measures(BarLineBreak.Start);

    applyBarSlots(elements, pageSetup);

    expect(lineBreak(elements[2])).toEqual([null, MeasureBarShortDouble]);
  });

  it('draws a bar after an inline martyria at a break as after a neume', () => {
    const expected = {
      [BarLineBreak.End]: [MeasureBarTop, null],
      [BarLineBreak.Start]: [null, MeasureBarShortDouble],
      [BarLineBreak.Both]: [MeasureBarTop, MeasureBarShortDouble],
    };
    for (const lineBreakMode of Object.values(BarLineBreak)) {
      const { elements: notes, pageSetup } = measures(lineBreakMode);
      pageSetup.barMartyriaPlacement = BarMartyriaPlacement.After;
      const elements = [...notes.slice(0, 2), martyria(), ...notes.slice(2)];

      applyBarSlots(elements, pageSetup);

      expect((elements[3] as NoteElement).measureBarLeft).toBe(
        MeasureBarShortDouble,
      );
      expect((elements[2] as MartyriaElement).measureBarRight).toBeNull();
      expect(lineBreak(elements[3])).toEqual(expected[lineBreakMode]);
    }
  });

  it('reports the elements whose drawn bars or line breaks changed', () => {
    const { elements, pageSetup } = measures(BarLineBreak.Both);

    // Those with bars, and the first, where a break would split a measure.
    expect(applyBarSlots(elements, pageSetup)).toEqual(
      new Set([elements[0], elements[2], elements[4], elements[6]]),
    );
    expect(applyBarSlots(elements, pageSetup).size).toBe(0);

    // Removing the subdivision turns the outer double bars single, and a break
    // where it was now splits the measure.
    elements[3].barAfter = null;

    expect(applyBarSlots(elements, pageSetup)).toEqual(
      new Set([elements[2], elements[3], elements[4], elements[6]]),
    );
  });
});
