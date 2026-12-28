import { describe, expect, it } from 'vitest';

import type { Bar } from '@/models/Bar';
import {
  BarAutomaticNumbers,
  BarHeight,
  BarLineBreak,
  BarMartyriaPlacement,
  BarMeasureSides,
  BarRole,
  BarStylePreset,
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
import { migrateLegacyBars } from './BarMigration';
import { applyBarSlots } from './BarPass';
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

    expect(elements[0].barAfter).toEqual(
      bar(MeasureBarShortDouble, { onMartyria: true }),
    );
    expect(slots(elements)).toEqual([
      [null, null],
      [null, null],
    ]);
  });

  it('marks the left bar of a martyria, not the bar of the neume before it', () => {
    const load = (right: MeasureBar | null, left: MeasureBar | null) => {
      const elements = [note(undefined, null, right), martyria(left)];
      migrate(elements);
      return elements[0].barAfter;
    };

    expect(load(null, MeasureBarRight)).toEqual(
      bar(MeasureBarRight, { onMartyria: true }),
    );
    expect(load(MeasureBarTop, null)).toEqual(bar(MeasureBarTop));
    // One bar stays: the stronger, or the neume's on a tie.
    expect(load(MeasureBarTop, MeasureBarTop)).toEqual(bar(MeasureBarTop));
    expect(load(MeasureBarTop, MeasureBarDouble)).toEqual(
      bar(MeasureBarDouble, { onMartyria: true }),
    );

    const elements = [martyria(MeasureBarTop)];
    expect(migrate(elements)).toEqual(bar(MeasureBarTop, { onMartyria: true }));
  });

  it('draws loaded bars on a right-aligned martyria where they were', () => {
    const load = (left: MeasureBar | null, right: MeasureBar | null) => {
      const middle = martyria(left);
      middle.alignRight = true;
      middle.measureBarRight = right;
      const elements = [note(), middle, note()];
      migrate(elements);
      applyBarSlots(elements, style(BarHeight.Half));
      return slots(elements).slice(0, 2);
    };

    expect(load(MeasureBarTop, null)).toEqual([
      [null, null],
      [MeasureBarTopAbove, null],
    ]);
    expect(load(MeasureBarRight, null)).toEqual([
      [null, null],
      [MeasureBarRight, null],
    ]);
    expect(load(null, MeasureBarTop)).toEqual([
      [null, null],
      [null, MeasureBarTop],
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
    applyBarSlots(elements, style(BarHeight.Half));

    expect(slots(elements)).toEqual(slots(build()));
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
    third.barAfter = bar(MeasureBarShortTheseos, { offsetX: 1 });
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
    expect((elements[1] as NoteElement).barInside).toEqual(second.barInside);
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
      bar(MeasureBarShortDouble, { onMartyria: true }),
      bar(MeasureBarTheseos),
      null,
    ]);
    // Legacy bars were drawn at both ends of a line break.
    expect(loaded.pageSetup.barLineBreak).toBe(BarLineBreak.Both);
  });

  it('round-trips the marker of a bar on a martyria, and omits the default', () => {
    const score = new Score();
    score.staff.elements = [note(), martyria()];
    score.staff.elements[0].barAfter = createBar(BarRole.MeasureEdge);
    score.staff.startBar = createBar(BarRole.MeasureEdge);
    expect(JSON.stringify(save(score))).not.toContain('onMartyria');

    score.staff.elements[0].barAfter.onMartyria = true;
    score.staff.startBar.onMartyria = true;
    const loaded = SaveService.LoadScoreFromJson(
      JSON.parse(JSON.stringify(save(score))),
    );
    expect(loaded.staff.elements[0].barAfter?.onMartyria).toBe(true);
    expect(loaded.staff.startBar?.onMartyria).toBe(true);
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
    score.pageSetup.barHeight = BarHeight.Full;
    score.pageSetup.barLineBreak = BarLineBreak.Start;
    score.pageSetup.barAutomaticNumbers = BarAutomaticNumbers.MoreThanFour;
    score.pageSetup.barMeasureSides = BarMeasureSides.Both;
    score.pageSetup.barMartyriaPlacement = BarMartyriaPlacement.After;
    expect(JSON.stringify(save(score))).not.toContain('IncludesRightAligned');
    score.pageSetup.barMartyriaIncludesRightAligned = true;

    const loaded = SaveService.LoadScoreFromJson(save(score));

    expect(loaded.pageSetup).toMatchObject({
      barStylePreset: BarStylePreset.Karas,
      barHeight: BarHeight.Full,
      barLineBreak: BarLineBreak.Start,
      barAutomaticNumbers: BarAutomaticNumbers.MoreThanFour,
      barMeasureSides: BarMeasureSides.Both,
      barMartyriaPlacement: BarMartyriaPlacement.After,
      barMartyriaIncludesRightAligned: true,
    });
  });
});
