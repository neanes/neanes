import { describe, expect, it } from 'vitest';

import type { Bar } from '@/models/Bar';
import {
  BarHeight,
  BarLineBreak,
  BarMartyriaPlacement,
  BarMeasureSides,
  BarRole,
  BarStylePreset,
  BarUnbarredStretch,
  createBar,
} from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import {
  AlternateLineElement,
  DropCapElement,
  MartyriaElement,
  NoteElement,
  TextBoxElement,
} from '@/models/Element';
import { MeasureBar, QuantitativeNeume } from '@/models/Neumes';
import { PageSetup } from '@/models/PageSetup';
import type { Bar as Bar_v1 } from '@/models/save/v1/Bar';
import type {
  MartyriaElement as MartyriaElement_v1,
  NoteElement as NoteElement_v1,
} from '@/models/save/v1/Element';
import { Score } from '@/models/Score';

import type { BarList } from './BarEditing';
import { applyLegacyBarFields, migrateLegacyBars } from './LegacyBars';
import { SaveService } from './SaveService';

const {
  MeasureBarDouble,
  MeasureBarRight,
  MeasureBarShortDouble,
  MeasureBarShortDoubleAbove,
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
  pageSetup.barStylePreset = BarStylePreset.Custom;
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

function migrate(elements: ScoreElement[]) {
  const list: BarList = { elements, startBar: null };
  migrateLegacyBars(list);
  return list.startBar;
}

describe('migrateLegacyBars', () => {
  it('moves a left bar to the boundary after the previous element', () => {
    const elements = [note(), note(undefined, MeasureBarShortDouble)];

    migrate(elements);

    expect(elements[0].barAfter).toEqual(bar(MeasureBarShortDouble));
    expect(elements[1].barAfter).toBeNull();
    expect(slots(elements)).toEqual([
      [null, null],
      [null, null],
    ]);
  });

  it('moves a right bar to the boundary after its own element', () => {
    const elements = [note(undefined, null, MeasureBarTop), martyria()];

    migrate(elements);

    expect(elements[0].barAfter).toEqual(bar(MeasureBarTop));
  });

  it('turns a theseos into a subdivision and keeps the glyph', () => {
    const elements = [note(), note(undefined, MeasureBarTheseos)];

    migrate(elements);

    expect(elements[0].barAfter).toMatchObject({
      role: BarRole.Subdivision,
      glyph: MeasureBarTheseos,
    });
  });

  it('puts an Above bar on a split-point neume inside it', () => {
    const elements = [
      note(),
      note(QuantitativeNeume.RunningElaphron, MeasureBarShortTheseos),
    ];
    expect((elements[1] as NoteElement).measureBarLeft).toBe(
      MeasureBarShortTheseosAbove,
    );

    migrate(elements);

    expect(elements[0].barAfter).toBeNull();
    expect((elements[1] as NoteElement).barInside).toEqual(
      bar(MeasureBarShortTheseos),
    );
  });

  it('puts an Above bar on a martyria before the martyria', () => {
    const elements = [note(), martyria(MeasureBarShortDouble)];
    expect((elements[1] as MartyriaElement).measureBarLeft).toBe(
      MeasureBarShortDoubleAbove,
    );

    migrate(elements);

    expect(elements[0].barAfter).toEqual(bar(MeasureBarShortDouble));
    expect(slots(elements)).toEqual([
      [null, null],
      [null, null],
    ]);
  });

  it('moves offsets to the boundary', () => {
    const second = note(undefined, MeasureBarTop);
    second.measureBarLeftOffsetY = 0.25;
    const elements = [note(), second];

    migrate(elements);

    expect(elements[0].barAfter).toEqual(bar(MeasureBarTop, { offsetY: 0.25 }));
    expect(second.measureBarLeftOffsetY).toBeNull();
  });

  it('keeps the stronger of two bars on one boundary', () => {
    const elements = [
      note(undefined, null, MeasureBarTheseos),
      note(undefined, MeasureBarDouble),
      note(undefined, null, MeasureBarDouble),
      note(undefined, MeasureBarRight),
    ];

    migrate(elements);

    expect(elements[0].barAfter).toEqual(bar(MeasureBarDouble));
    expect(elements[2].barAfter).toEqual(bar(MeasureBarDouble));
  });

  it('keeps bars separated by zero-beat elements apart', () => {
    const elements = [
      note(undefined, null, MeasureBarShortTheseos),
      martyria(),
      new DropCapElement(),
      note(undefined, MeasureBarShortTheseos),
    ];

    migrate(elements);

    expect(elements.map((element) => element.barAfter)).toEqual([
      bar(MeasureBarShortTheseos),
      null,
      bar(MeasureBarShortTheseos),
      null,
    ]);
  });

  it('makes a left bar on the first element the start bar', () => {
    const elements = [note(undefined, MeasureBarTop)];

    expect(migrate(elements)).toEqual(bar(MeasureBarTop));

    expect(elements[0].barAfter).toBeNull();
    expect(slots(elements)).toEqual([[null, null]]);
  });
});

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
    elements[0].barAfter = bar(MeasureBarShortTheseos);
    elements[1].barAfter = bar(MeasureBarShortDouble);

    applyLegacyBarFields(elements, placingStyle(BarMartyriaPlacement.Above));

    expect(slots(elements)[1]).toEqual([MeasureBarShortDoubleAbove, null]);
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
    elements[0].barAfter = bar(MeasureBarTop);
    const pageSetup = placingStyle(BarMartyriaPlacement.After);

    applyLegacyBarFields(elements, pageSetup);

    expect(slots(elements)).toEqual([
      [null, null],
      [null, null],
      [MeasureBarTop, null],
    ]);

    // Bars on both sides merge after the martyria, keeping the stronger.
    elements[1].barAfter = bar(MeasureBarShortDouble);
    applyLegacyBarFields(elements, pageSetup);

    expect(slots(elements)[2]).toEqual([MeasureBarShortDouble, null]);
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
    elements[0].barAfter = bar(MeasureBarTop);
    elements[1].barAfter = bar(MeasureBarShortDouble);

    applyLegacyBarFields(elements, placingStyle(BarMartyriaPlacement.Above));

    // The stronger of the two ends the line.
    expect(slots(elements)).toEqual([
      [null, MeasureBarShortDouble],
      [null, null],
      [null, null],
    ]);

    // In Bars Only, the one before the martyria still goes after the neume.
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

  it('restores the legacy slots that migrateLegacyBars consumed', () => {
    const build = () => [
      note(QuantitativeNeume.Oligon),
      note(QuantitativeNeume.Ison, MeasureBarShortDouble),
      note(QuantitativeNeume.RunningElaphron, MeasureBarShortTheseos),
      note(QuantitativeNeume.Apostrophos, MeasureBarShortTheseos),
      martyria(MeasureBarShortDouble),
      new DropCapElement(),
      note(QuantitativeNeume.Oligon, MeasureBarTop),
      note(QuantitativeNeume.Ison, null, MeasureBarTop),
      new TextBoxElement(),
    ];
    const elements = build();

    migrate(elements);
    applyLegacyBarFields(elements, style(BarHeight.Half));

    expect(slots(elements)).toEqual(slots(build()));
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
    pageSetup.barUnbarredStretch = BarUnbarredStretch.Measure;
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

describe('element bars', () => {
  it('clones bars without sharing them', () => {
    const original = note(QuantitativeNeume.Hyporoe);
    original.barAfter = bar(MeasureBarTop);
    original.barInside = bar(MeasureBarShortTheseos);

    const clone = original.clone();

    expect(clone.barAfter).toEqual(original.barAfter);
    expect(clone.barAfter).not.toBe(original.barAfter);
    expect(clone.barInside).toEqual(original.barInside);
    expect(clone.barInside).not.toBe(original.barInside);
  });

  it('keeps the bar after a position when an element replaces another', () => {
    const original = note();
    original.barAfter = bar(MeasureBarTop);
    const replacement = martyria();

    replacement.copyBreakStateFrom(original);

    expect(replacement.barAfter).toEqual(original.barAfter);
  });
});

describe('bar serialization', () => {
  function save(score: Score) {
    (globalThis as { APP_VERSION?: string }).APP_VERSION = 'test';
    return SaveService.SaveScoreToJson(score);
  }

  it('saves boundaries and no legacy slots, and loads them back', () => {
    const score = new Score();
    const first = note(QuantitativeNeume.Oligon);
    first.barAfter = bar(MeasureBarShortDouble, { offsetY: 0.5 });
    const second = note(QuantitativeNeume.RunningElaphron);
    second.barInside = bar(MeasureBarShortTheseos);
    const third = martyria();
    third.barAfter = createBar(BarRole.Subdivision, { offsetX: 1 });
    score.staff.elements = [first, second, third];

    const saved = save(score);
    const text = JSON.stringify(saved);

    expect(text).not.toMatch(/"measureBar(Left|Right)?"/);
    expect((saved.staff.elements[0] as NoteElement_v1).barAfter).toEqual({
      role: 'MeasureEdge',
      glyph: MeasureBarShortDouble,
      offsetX: undefined,
      offsetY: 0.5,
    });

    const loaded = SaveService.LoadScoreFromJson(JSON.parse(text));
    const elements = loaded.staff.elements;
    expect(elements[0].barAfter).toEqual(first.barAfter);
    // The style draws this glyph anyway, so it goes.
    expect((elements[1] as NoteElement).barInside).toEqual(
      createBar(BarRole.Subdivision),
    );
    expect(elements[2].barAfter).toEqual(third.barAfter);
  });

  it('migrates legacy slots when loading', () => {
    const score = new Score();
    score.staff.elements = [note(), martyria(), note()];
    const saved = save(score);
    const elements = saved.staff.elements;
    (elements[1] as MartyriaElement_v1).measureBarLeft =
      MeasureBarShortDoubleAbove;
    (elements[2] as NoteElement_v1).measureBarLeft = MeasureBarTheseos;

    const loaded = SaveService.LoadScoreFromJson(saved);

    expect(loaded.staff.elements.map((e) => e.barAfter)).toEqual([
      bar(MeasureBarShortDouble),
      bar(MeasureBarTheseos),
      null,
    ]);
    // Legacy bars were drawn at both ends of a line break.
    expect(loaded.pageSetup.barLineBreak).toBe(BarLineBreak.Both);
  });

  it('migrates and keeps bars on alternate lines', () => {
    const score = new Score();
    const owner = note();
    const alternateLine = new AlternateLineElement();
    alternateLine.elements = [note(), note()];
    owner.alternateLines = [alternateLine];
    score.staff.elements = [owner];
    const saved = save(score);
    const savedLine = (saved.staff.elements[0] as NoteElement_v1)
      .alternateLines![0];
    (savedLine.elements[0] as NoteElement_v1).measureBarRight =
      MeasureBarShortDouble;

    const loaded = SaveService.LoadScoreFromJson(saved);
    const loadedLine = (loaded.staff.elements[0] as NoteElement)
      .alternateLines[0];
    expect(loadedLine.elements[0].barAfter).toEqual(bar(MeasureBarShortDouble));

    const reloaded = SaveService.LoadScoreFromJson(
      JSON.parse(JSON.stringify(save(loaded))),
    );
    const reloadedLine = (reloaded.staff.elements[0] as NoteElement)
      .alternateLines[0];
    expect(reloadedLine.elements[0].barAfter).toEqual(
      bar(MeasureBarShortDouble),
    );
  });

  it('loads only inline bar glyphs', () => {
    const load = (glyph: string) =>
      SaveService.LoadBar_v1({
        role: 'MeasureEdge',
        glyph,
      } as Bar_v1)?.glyph;

    expect(load(MeasureBarTopAbove)).toBe(MeasureBarTop);
    expect(load('NotAGlyph')).toBeNull();
  });

  it('round-trips the bar style and omits defaults', () => {
    const score = new Score();
    expect(save(score).pageSetup.barStylePreset).toBeUndefined();

    score.pageSetup.barStylePreset = BarStylePreset.Karas;
    score.pageSetup.barUnbarredStretch = BarUnbarredStretch.Measure;
    score.pageSetup.barHeight = BarHeight.Full;
    score.pageSetup.barLineBreak = BarLineBreak.Start;
    score.pageSetup.barMeasureSides = BarMeasureSides.Both;
    score.pageSetup.barMartyriaPlacement = BarMartyriaPlacement.After;

    const loaded = SaveService.LoadScoreFromJson(save(score));

    expect(loaded.pageSetup).toMatchObject({
      barStylePreset: BarStylePreset.Karas,
      barUnbarredStretch: BarUnbarredStretch.Measure,
      barHeight: BarHeight.Full,
      barLineBreak: BarLineBreak.Start,
      barMeasureSides: BarMeasureSides.Both,
      barMartyriaPlacement: BarMartyriaPlacement.After,
    });
  });
});
