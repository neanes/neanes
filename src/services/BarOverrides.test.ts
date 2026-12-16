import { describe, expect, it } from 'vitest';

import type { Bar } from '@/models/Bar';
import {
  BarHeight,
  BarLineBreak,
  BarMartyriaPlacement,
  BarRole,
  BarStylePreset,
  BarUnbarredStretch,
  createBar,
  getBarRoleForGlyph,
} from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import {
  AlternateLineElement,
  DropCapElement,
  MartyriaElement,
  NoteElement,
} from '@/models/Element';
import { MeasureBar, QuantitativeNeume } from '@/models/Neumes';
import type { NoteElement as NoteElement_v1 } from '@/models/save/v1/Element';
import { Score } from '@/models/Score';
import { Workspace } from '@/models/Workspace';

import { cycleBarType, withRole } from './BarEditing';
import { applyBarStylePreset, getBarStyle } from './BarStyles';
import { updatePageSetup } from './documents/pageSetup';
import { createBarChangeCommands } from './elementEditing';
import { createFootnote } from './FootnoteService';
import { CommandFactory } from './history/CommandService';
import { applyStaffBarFields } from './LegacyBars';
import { deriveMeasures } from './MeasureDerivation';
import { SaveService } from './SaveService';

(globalThis as { APP_VERSION?: string }).APP_VERSION = 'test';

const {
  MeasureBarDouble,
  MeasureBarRight,
  MeasureBarShortDouble,
  MeasureBarShortTheseos,
  MeasureBarTheseos,
  MeasureBarTop,
} = MeasureBar;

function note(neume: QuantitativeNeume = QuantitativeNeume.Ison) {
  const element = new NoteElement();
  element.quantitativeNeume = neume;
  return element;
}

function notes(count: number) {
  return Array.from({ length: count }, () => note());
}

function saved(glyph: MeasureBar) {
  return createBar(getBarRoleForGlyph(glyph), { glyph });
}

const edge = () => createBar(BarRole.MeasureEdge);
const subdivision = () => createBar(BarRole.Subdivision);
const glyphsOf = (elements: readonly ScoreElement[]) =>
  elements.map((element) => element.barAfter?.glyph);

describe('loading legacy bars', () => {
  // Saves one note per glyph, with the glyph as its legacy right bar.
  function legacyNotes(glyphs: readonly MeasureBar[]) {
    const score = new Score();
    score.staff.elements = notes(glyphs.length);
    const elements = SaveService.SaveScoreToJson(score).staff.elements;
    elements.forEach((element, i) => {
      (element as NoteElement_v1).measureBarRight = glyphs[i];
    });
    return elements;
  }

  function load({
    staff = [] as readonly MeasureBar[],
    footnote = [] as readonly MeasureBar[],
    alternateLine = [] as readonly MeasureBar[],
  }) {
    const score = new Score();
    const owner = note();
    if (alternateLine.length > 0) {
      const line = new AlternateLineElement();
      line.elements = notes(1);
      owner.alternateLines = [line];
    }
    const anchor = note();
    score.staff.elements = [owner, anchor];
    if (footnote.length > 0) {
      const body = createFootnote(anchor, false);
      anchor.footnoteId = body.id;
      score.footnotes = [body];
    }
    const json = SaveService.SaveScoreToJson(score);
    json.staff.elements.push(...legacyNotes(staff));
    if (footnote.length > 0) {
      json.footnotes![0].staff.elements = legacyNotes(footnote);
    }
    if (alternateLine.length > 0) {
      (json.staff.elements[0] as NoteElement_v1).alternateLines![0].elements =
        legacyNotes(alternateLine) as NoteElement_v1[];
    }
    const loaded = SaveService.LoadScoreFromJson(json);
    return {
      height: loaded.pageSetup.barHeight,
      pageSetup: loaded.pageSetup,
      staff: glyphsOf(loaded.staff.elements.slice(2)),
      footnote: loaded.footnotes.flatMap((f) => glyphsOf(f.staff.elements)),
      alternateLine: glyphsOf(
        (loaded.staff.elements[0] as NoteElement).alternateLines.flatMap(
          (line) => line.elements,
        ),
      ),
    };
  }

  it('reads full height from full bars and keeps only doubles', () => {
    const loaded = load({
      staff: [MeasureBarRight, MeasureBarTheseos, MeasureBarDouble],
    });

    expect(loaded.height).toBe(BarHeight.Full);
    expect(loaded.staff).toEqual([null, null, MeasureBarDouble]);
    expect(loaded.pageSetup.barStylePreset).toBe(BarStylePreset.None);
    expect(loaded.pageSetup.barLineBreak).toBe(BarLineBreak.Both);
  });

  it('reads half height from half bars and keeps only doubles', () => {
    const loaded = load({
      staff: [MeasureBarTop, MeasureBarShortTheseos, MeasureBarShortDouble],
    });

    expect(loaded.height).toBe(BarHeight.Half);
    expect(loaded.staff).toEqual([null, null, MeasureBarShortDouble]);
  });

  it('takes the height of most bars and keeps the others', () => {
    const loaded = load({
      staff: [MeasureBarRight, MeasureBarTop, MeasureBarDouble],
    });

    expect(loaded.height).toBe(BarHeight.Full);
    expect(loaded.staff).toEqual([null, MeasureBarTop, MeasureBarDouble]);
  });

  it('reads a tie as half height', () => {
    const loaded = load({ staff: [MeasureBarRight, MeasureBarTop] });

    expect(loaded.height).toBe(BarHeight.Half);
    expect(loaded.staff).toEqual([MeasureBarRight, null]);
  });

  it('keeps the default height without bars', () => {
    expect(load({}).height).toBe(BarHeight.Half);
  });

  it('counts and clears footnotes and alternate lines too', () => {
    const loaded = load({
      staff: [MeasureBarTop, MeasureBarRight],
      footnote: [MeasureBarRight, MeasureBarTop],
      alternateLine: [MeasureBarRight, MeasureBarDouble],
    });

    expect(loaded.height).toBe(BarHeight.Full);
    expect(loaded.staff).toEqual([MeasureBarTop, null]);
    expect(loaded.footnote).toEqual([null, MeasureBarTop]);
    expect(loaded.alternateLine).toEqual([null, MeasureBarDouble]);
  });

  it('ignores glyphs it does not know', () => {
    const score = new Score();
    score.staff.elements = [note(), new MartyriaElement(), note()];
    const json = SaveService.SaveScoreToJson(score);
    const unknown = {
      measureBarLeft: '',
      measureBar: 'x',
      measureBarRight: 'x',
    };
    Object.assign(json.staff.elements[0], unknown);
    Object.assign(json.staff.elements[1], unknown);
    Object.assign(json.staff.elements[2], { measureBarRight: MeasureBarRight });

    const loaded = SaveService.LoadScoreFromJson(json);

    const bars = loaded.staff.elements.map((element) => element.barAfter);
    expect(loaded.pageSetup.barHeight).toBe(BarHeight.Full);
    expect(bars).toEqual([null, null, edge()]);
  });

  it('clears bars inside neumes and keeps roles and offsets', () => {
    const score = new Score();
    score.staff.elements = [note(QuantitativeNeume.RunningElaphron), note()];
    const json = SaveService.SaveScoreToJson(score);
    const [first, second] = json.staff.elements as NoteElement_v1[];
    first.measureBarLeft = MeasureBar.MeasureBarTheseosAbove;
    second.measureBarRight = MeasureBarRight;
    second.measureBarRightOffsetY = 0.25;

    const loaded = SaveService.LoadScoreFromJson(json);

    const elements = loaded.staff.elements as NoteElement[];
    expect(loaded.pageSetup.barHeight).toBe(BarHeight.Full);
    expect(elements[0].barInside).toEqual(subdivision());
    expect(elements[1].barAfter).toEqual(
      createBar(BarRole.MeasureEdge, { offsetY: 0.25 }),
    );
  });

  it('keeps a subdivision glyph that the style would draw as a bar', () => {
    // The theseos and the bar are one boundary, and a bar wins over a
    // subdivision there.
    const score = new Score();
    score.staff.elements = [
      note(),
      new MartyriaElement(),
      new DropCapElement(),
      note(),
      note(),
    ];
    const json = SaveService.SaveScoreToJson(score);
    (json.staff.elements[0] as NoteElement_v1).measureBarRight =
      MeasureBarShortTheseos;
    (json.staff.elements[3] as NoteElement_v1).measureBarLeft = MeasureBarTop;

    const loaded = SaveService.LoadScoreFromJson(json);

    expect(glyphsOf(loaded.staff.elements)).toEqual([
      MeasureBarShortTheseos,
      undefined,
      null,
      undefined,
      undefined,
    ]);
  });

  it('drops only glyphs that the style draws from a score in the current format', () => {
    const score = new Score();
    const elements = notes(3);
    elements[0].barAfter = saved(MeasureBarRight);
    elements[1].barAfter = saved(MeasureBarTop);
    score.staff.elements = elements;
    const reload = () =>
      SaveService.LoadScoreFromJson(
        JSON.parse(JSON.stringify(SaveService.SaveScoreToJson(score))),
      );

    // Half height is the default, which is not stored.
    expect(reload().pageSetup.barHeight).toBe(BarHeight.Half);
    const expected = [MeasureBarRight, null, undefined];
    expect(glyphsOf(reload().staff.elements)).toEqual(expected);

    applyBarStylePreset(score.pageSetup, BarStylePreset.SimonosPetras);
    expect(reload().pageSetup).toMatchObject({
      barStylePreset: BarStylePreset.SimonosPetras,
      barHeight: BarHeight.Full,
    });
    expect(glyphsOf(reload().staff.elements)).toEqual([
      null,
      MeasureBarTop,
      undefined,
    ]);
  });
});

describe('the start bar', () => {
  const reload = (score: Score) =>
    SaveService.LoadScoreFromJson(
      JSON.parse(JSON.stringify(SaveService.SaveScoreToJson(score))),
    );

  it('is saved for the staff, footnotes and alternate lines', () => {
    const owner = note();
    const line = new AlternateLineElement();
    line.elements = notes(1);
    line.startBar = subdivision();
    owner.alternateLines = [line];
    const score = new Score();
    const body = createFootnote(owner, false);
    body.staff.elements = notes(1);
    body.staff.startBar = createBar(BarRole.MeasureEdge, { offsetX: 2 });
    owner.footnoteId = body.id;
    score.staff.elements = [owner];
    score.staff.startBar = createBar(BarRole.MeasureEdge, { offsetX: 1 });
    score.footnotes = [body];

    const loaded = reload(score);

    expect(loaded.staff.startBar).toEqual(score.staff.startBar);
    expect(loaded.footnotes[0].staff.startBar).toEqual(body.staff.startBar);
    const [loadedLine] = (loaded.staff.elements[0] as NoteElement)
      .alternateLines;
    expect(loadedLine.startBar).toEqual(subdivision());
    expect(loadedLine.clone().startBar).toEqual(subdivision());

    const empty = SaveService.SaveScoreToJson(new Score());
    expect(JSON.stringify(empty)).not.toContain('startBar');
  });

  it('comes from the left bar of the first neume in older files', () => {
    const score = new Score();
    score.staff.elements = notes(2);
    const json = SaveService.SaveScoreToJson(score);
    (json.staff.elements[0] as NoteElement_v1).measureBarLeft =
      MeasureBarDouble;

    const loaded = SaveService.LoadScoreFromJson(json);

    expect(loaded.staff.startBar).toEqual(saved(MeasureBarDouble));
    applyStaffBarFields(loaded.staff, loaded.pageSetup);
    expect((loaded.staff.elements[0] as NoteElement).measureBarLeft).toBe(
      MeasureBarDouble,
    );
  });

  it('follows the bar height and starts a Karas measure', () => {
    const workspace = new Workspace();
    const { staff, pageSetup } = workspace.score;
    const elements = notes(4);
    staff.elements = elements;
    staff.startBar = saved(MeasureBarShortDouble);
    applyStaffBarFields(staff, pageSetup);

    updatePageSetup(workspace, { barHeight: BarHeight.Full }, 'page');
    expect(staff.startBar).toEqual(saved(MeasureBarDouble));

    staff.startBar = edge();
    applyBarStylePreset(pageSetup, BarStylePreset.Karas);
    const { measures } = deriveMeasures(staff, pageSetup);
    expect(measures).toMatchObject([
      { startBar: true, endBar: false, start: { index: -1 } },
    ]);
  });
});

describe('saved glyphs that match the style', () => {
  function workspaceWith(elements: ScoreElement[], preset: BarStylePreset) {
    const workspace = new Workspace();
    workspace.score.staff.elements = elements;
    applyBarStylePreset(workspace.score.pageSetup, preset);
    return workspace;
  }

  // Layout's bar pass, which later edits start from.
  function layOut({ score }: Workspace) {
    for (const staff of score.staves) {
      applyStaffBarFields(staff, score.pageSetup);
    }
  }

  function setBar(
    workspace: Workspace,
    element: ScoreElement,
    value: Bar | null,
  ) {
    workspace.commandService.executeAsBatch(
      createBarChangeCommands([{ element, key: 'barAfter', value }]),
    );
  }

  // Two measures of four beats; the second bar is a saved double.
  function twoMeasures() {
    const elements = notes(12);
    elements[3].barAfter = edge();
    elements[7].barAfter = saved(MeasureBarShortDouble);
    elements[11].barAfter = edge();
    return elements;
  }

  it('stay when an edit makes the style draw them', () => {
    const elements = twoMeasures();
    const workspace = workspaceWith(elements, BarStylePreset.Karas);
    layOut(workspace);

    setBar(workspace, elements[5], subdivision());
    expect(elements[7].barAfter).toEqual(saved(MeasureBarShortDouble));
  });

  it('go inside neumes, footnotes and alternate lines', () => {
    const filled = () => {
      const elements = twoMeasures();
      elements[5].barAfter = subdivision();
      return elements;
    };
    const owner = note();
    const line = new AlternateLineElement();
    line.elements = filled();
    owner.alternateLines = [line];
    const anchor = note();
    const inside = note(QuantitativeNeume.RunningElaphron);
    inside.barInside = saved(MeasureBarShortDouble);
    const elements = [owner, anchor, note(), note(), inside, note(), note()];
    elements[2].barAfter = subdivision();
    elements.at(-1)!.barAfter = edge();
    const workspace = workspaceWith(elements, BarStylePreset.None);
    const body = createFootnote(anchor, false);
    anchor.footnoteId = body.id;
    body.staff.elements = filled();
    workspace.score.footnotes = [body];
    layOut(workspace);

    switchStyle(workspace, BarStylePreset.Karas);
    const bars = () => [
      inside.barInside,
      line.elements[7].barAfter,
      body.staff.elements[7].barAfter,
    ];
    expect(bars()).toEqual([edge(), edge(), edge()]);

    workspace.commandService.undo();
    expect(bars()).toEqual(Array(3).fill(saved(MeasureBarShortDouble)));
  });

  it('go when Page Setup changes the style, in one undo step', () => {
    const elements = notes(9);
    elements[1].barAfter = saved(MeasureBarRight);
    elements[3].barAfter = saved(MeasureBarDouble);
    elements[5].barAfter = saved(MeasureBarShortTheseos);
    const before = glyphsOf(elements);
    const workspace = workspaceWith(elements, BarStylePreset.None);
    layOut(workspace);

    updatePageSetup(workspace, { barHeight: BarHeight.Full }, 'page');

    expect(glyphsOf(elements)).toEqual([
      undefined,
      null,
      undefined,
      MeasureBarDouble,
      undefined,
      // Switched to full height, which the style draws.
      null,
      undefined,
      undefined,
      undefined,
    ]);

    workspace.commandService.undo();
    expect(glyphsOf(elements)).toEqual(before);
    expect(workspace.score.pageSetup.barHeight).toBe(BarHeight.Half);
  });

  it('go from a double next to a plain measure', () => {
    const elements = notes(12);
    elements[3].barAfter = saved(MeasureBarShortDouble);
    elements[5].barAfter = subdivision();
    elements[7].barAfter = edge();
    const workspace = workspaceWith(elements, BarStylePreset.None);
    layOut(workspace);

    updatePageSetup(
      workspace,
      {
        barStylePreset: BarStylePreset.Karas,
        barUnbarredStretch: BarUnbarredStretch.Measure,
      },
      'page',
    );
    expect(elements[3].barAfter).toEqual(edge());

    // At a line break, each side draws its own measure's bar.
    layOut(workspace);
    expect(elements[4].measureBarLeft).toBe(MeasureBarShortDouble);
    expect(elements[4].lineBreakBarEnd).toBe(MeasureBarTop);
  });

  function switchStyle(workspace: Workspace, preset: BarStylePreset) {
    const next = { ...getBarStyle(workspace.score.pageSetup) };
    applyBarStylePreset(next, preset);
    updatePageSetup(workspace, next, 'page');
    layOut(workspace);
  }

  it('keep doubles when Karas is switched to Bars Only and back', () => {
    const elements = twoMeasures();
    elements[5].barAfter = subdivision();
    const workspace = workspaceWith(elements, BarStylePreset.None);
    layOut(workspace);

    switchStyle(workspace, BarStylePreset.Karas);
    const bars = () => [3, 5, 7, 11].map((i) => elements[i].barAfter);
    const karas = [edge(), subdivision(), edge(), edge()];
    expect(bars()).toEqual(karas);
    expect(elements[8].measureBarLeft).toBe(MeasureBarShortDouble);

    switchStyle(workspace, BarStylePreset.None);
    const double = saved(MeasureBarShortDouble);
    const barsOnly = [double, subdivision(), double, edge()];
    expect(bars()).toEqual(barsOnly);
    expect(elements[8].measureBarLeft).toBe(MeasureBarShortDouble);
    expect(workspace.score.pageSetup).toMatchObject({
      barHeight: BarHeight.Half,
      barLineBreak: BarLineBreak.Both,
      barMartyriaPlacement: BarMartyriaPlacement.Above,
      barUnbarredStretch: BarUnbarredStretch.Unmarked,
    });

    workspace.commandService.undo();
    expect(bars()).toEqual(karas);
    expect(workspace.score.pageSetup.barStylePreset).toBe(BarStylePreset.Karas);
    workspace.commandService.redo();
    expect(bars()).toEqual(barsOnly);

    switchStyle(workspace, BarStylePreset.Karas);
    expect(bars()).toEqual(karas);
  });

  it('make a subdivision that shares a double boundary a measure edge', () => {
    const elements = [...notes(6), new MartyriaElement(), ...notes(2)];
    elements[0].barAfter = edge();
    elements[2].barAfter = subdivision();
    elements[5].barAfter = subdivision();
    elements[6].barAfter = edge();
    const workspace = workspaceWith(elements, BarStylePreset.Karas);
    layOut(workspace);
    const bars = () => [0, 2, 5, 6].map((i) => elements[i].barAfter);
    const slots = () =>
      elements.map((element) => {
        const { measureBarLeft, measureBarRight } = element as NoteElement;
        return [measureBarLeft, measureBarRight];
      });
    const drawn = slots();

    switchStyle(workspace, BarStylePreset.None);
    const double = saved(MeasureBarShortDouble);
    // The two bars drawn as one above the martyria become one before it.
    expect(bars()).toEqual([double, subdivision(), double, null]);
    expect(slots()).toEqual(drawn);

    switchStyle(workspace, BarStylePreset.Karas);
    expect(bars()).toEqual([edge(), subdivision(), edge(), null]);
    expect(slots()).toEqual(drawn);

    workspace.commandService.undo();
    workspace.commandService.undo();
    expect(bars()).toEqual([edge(), subdivision(), subdivision(), edge()]);
  });

  it('keep doubles at the new height in every list', () => {
    const owner = note();
    const line = new AlternateLineElement();
    line.elements = twoMeasures();
    line.elements[5].barAfter = subdivision();
    owner.alternateLines = [line];
    const inside = note(QuantitativeNeume.RunningElaphron);
    inside.barInside = createBar(BarRole.MeasureEdge, {
      offsetX: 0.5,
    });
    const elements = [owner, note(), inside, note(), note(), note(), note()];
    elements[1].barAfter = subdivision();
    // Typed at the other height, so it keeps its glyph.
    elements[6].barAfter = saved(MeasureBarDouble);
    const workspace = workspaceWith(elements, BarStylePreset.Karas);
    const body = createFootnote(owner, false);
    owner.footnoteId = body.id;
    body.staff.elements = twoMeasures();
    body.staff.elements[5].barAfter = subdivision();
    body.staff.elements[7].barAfter = edge();
    line.elements[7].barAfter = edge();
    workspace.score.footnotes = [body];
    layOut(workspace);

    updatePageSetup(
      workspace,
      { barStylePreset: BarStylePreset.None, barHeight: BarHeight.Full },
      'page',
    );

    expect(inside.barInside).toEqual(
      createBar(BarRole.MeasureEdge, {
        // Above a neume, so it stays short.
        glyph: MeasureBarShortDouble,
        offsetX: 0.5,
      }),
    );
    expect(elements[6].barAfter).toEqual(saved(MeasureBarDouble));
    for (const list of [line.elements, body.staff.elements]) {
      expect([3, 5, 7, 11].map((i) => list[i].barAfter)).toEqual([
        saved(MeasureBarDouble),
        subdivision(),
        saved(MeasureBarDouble),
        edge(),
      ]);
    }
  });

  it('keep bars above neumes and martyriae short in Bars Only', () => {
    const inside = note(QuantitativeNeume.RunningElaphron);
    inside.barInside = edge();
    const martyria = new MartyriaElement();
    const elements = [note(), inside, note(), martyria, note(), note()];
    elements[2].barAfter = edge();
    elements[4].barAfter = edge();
    const workspace = workspaceWith(elements, BarStylePreset.Karas);
    updatePageSetup(workspace, { barHeight: BarHeight.Full }, 'page');
    layOut(workspace);
    const drawn = () =>
      [inside, martyria, elements[5]].map(
        (element) => (element as NoteElement).measureBarLeft,
      );
    const expected = [
      MeasureBar.MeasureBarTopAbove,
      MeasureBar.MeasureBarTopAbove,
      MeasureBar.MeasureBarRight,
    ];
    expect(drawn()).toEqual(expected);

    switchStyle(workspace, BarStylePreset.None);
    expect(drawn()).toEqual(expected);
    expect(inside.barInside).toEqual(saved(MeasureBarTop));

    switchStyle(workspace, BarStylePreset.SimonosPetras);
    expect(inside.barInside).toEqual(edge());

    // In Bars Only the user can still choose a full bar there.
    switchStyle(workspace, BarStylePreset.None);
    inside.barInside = saved(MeasureBar.MeasureBarRight);
    layOut(workspace);
    expect(inside.measureBarLeft).toBe(MeasureBar.MeasureBarRightAbove);
  });

  it('keeps measure edge overrides and drops subdivisions in Not Printed', () => {
    const elements = twoMeasures();
    elements[9].barAfter = subdivision();
    const workspace = workspaceWith(elements, BarStylePreset.None);
    layOut(workspace);
    const bars = () => elements.map(({ barAfter }) => barAfter);
    const edges = bars().map((bar) =>
      bar?.role === BarRole.Subdivision ? null : bar,
    );
    const slots = () =>
      elements.flatMap((element) => {
        const { measureBarLeft, measureBarRight } = element as NoteElement;
        return [measureBarLeft, measureBarRight].filter((bar) => bar != null);
      });
    const drawn = slots();
    expect(drawn).toHaveLength(4);

    switchStyle(workspace, BarStylePreset.NotPrinted);
    expect(slots()).toEqual([]);
    setBar(workspace, elements[0], edge());
    layOut(workspace);
    expect(slots()).toEqual([]);
    setBar(workspace, elements[0], null);
    expect(bars()).toEqual(edges);

    switchStyle(workspace, BarStylePreset.None);
    expect(bars()).toEqual(edges);
    expect(slots()).toEqual(
      drawn.filter(
        (glyph) => getBarRoleForGlyph(glyph) === BarRole.MeasureEdge,
      ),
    );
  });

  it('stay full and after the martyria from Simonos Petras to Bars Only', () => {
    const martyriae = [new MartyriaElement(), new MartyriaElement()];
    const elements = [...notes(2), martyriae[0], ...notes(2), martyriae[1]];
    elements[1].barAfter = edge();
    elements[4].barAfter = edge();
    const workspace = workspaceWith(elements, BarStylePreset.SimonosPetras);
    layOut(workspace);
    const drawn = () => [
      (elements[2] as MartyriaElement).measureBarLeft,
      (elements[3] as NoteElement).measureBarLeft,
      (elements[5] as MartyriaElement).measureBarRight,
    ];
    const { MeasureBarRight } = MeasureBar;
    expect(drawn()).toEqual([null, MeasureBarRight, MeasureBarRight]);

    switchStyle(workspace, BarStylePreset.None);
    expect(drawn()).toEqual([null, MeasureBarRight, MeasureBarRight]);
    expect(elements.map(({ barAfter }) => barAfter)).toEqual([
      null,
      null,
      edge(),
      null,
      null,
      edge(),
    ]);

    expect(workspace.score.pageSetup).toMatchObject({
      barStylePreset: BarStylePreset.None,
      barHeight: BarHeight.Full,
      barLineBreak: BarLineBreak.Both,
    });

    workspace.commandService.undo();
    expect(elements[1].barAfter).toEqual(edge());
    expect(elements[2].barAfter).toBeNull();
  });

  it('go before the martyria they were above, to the start bar too', () => {
    const elements = [new MartyriaElement(), ...notes(2)];
    elements[0].barAfter = edge();
    const workspace = workspaceWith(elements, BarStylePreset.Karas);
    layOut(workspace);
    const martyria = elements[0] as MartyriaElement;
    expect(martyria.measureBarLeft).toBe(MeasureBar.MeasureBarTopAbove);

    switchStyle(workspace, BarStylePreset.None);

    expect(martyria.measureBarLeft).toBe(MeasureBar.MeasureBarTopAbove);
    expect(martyria.barAfter).toBeNull();
    expect(workspace.score.staff.startBar).toEqual(edge());
  });

  it('are stored only for types Bars Only would not draw, and undo', () => {
    const elements = notes(3);
    const workspace = workspaceWith(elements, BarStylePreset.None);
    const { staff } = workspace.score;
    layOut(workspace);
    const choose = (glyph: MeasureBar) =>
      workspace.commandService.executeAsBatch(
        createBarChangeCommands(
          cycleBarType(staff, elements[0], {
            glyph,
            barHeight: BarHeight.Half,
          }),
        ),
      );

    choose(MeasureBarTop);
    expect(staff.startBar).toEqual(edge());
    choose(MeasureBarShortTheseos);
    expect(staff.startBar).toEqual(subdivision());
    choose(MeasureBarRight);
    expect(staff.startBar).toEqual(saved(MeasureBarRight));
    choose(MeasureBarRight);
    expect(staff.startBar).toBeNull();
    expect(elements[0].barAfter).toEqual(saved(MeasureBarRight));

    workspace.commandService.undo();
    expect(elements[0].barAfter).toBeNull();
    expect(staff.startBar).toEqual(saved(MeasureBarRight));
    workspace.commandService.undo();
    expect(staff.startBar).toEqual(subdivision());
    workspace.commandService.undo();
    expect(staff.startBar).toEqual(edge());
    workspace.commandService.undo();
    expect(staff.startBar).toBeNull();
  });

  // One bar of each kind in the staff, with the same double in a footnote, an
  // alternate line and a neume.
  function everywhere(glyphs: MeasureBar[], double: MeasureBar) {
    const owner = note();
    const line = new AlternateLineElement();
    line.elements = notes(2);
    line.elements[0].barAfter = saved(double);
    owner.alternateLines = [line];
    const inside = note(QuantitativeNeume.RunningElaphron);
    inside.barInside = createBar(BarRole.MeasureEdge, {
      glyph: double,
      offsetX: 0.5,
    });
    const bars = glyphs.map((glyph) => {
      const element = note();
      element.barAfter = saved(glyph);
      return element;
    });
    const workspace = workspaceWith(
      [owner, inside, ...bars, note()],
      BarStylePreset.None,
    );
    const body = createFootnote(owner, false);
    owner.footnoteId = body.id;
    body.staff.elements = notes(2);
    body.staff.elements[0].barAfter = saved(double);
    workspace.score.footnotes = [body];
    const read = () => ({
      staff: bars.map((element) => element.barAfter!.glyph),
      footnote: body.staff.elements[0].barAfter,
      alternateLine: line.elements[0].barAfter,
      inside: inside.barInside,
    });
    return { workspace, read };
  }

  it.each([
    {
      name: 'full to half',
      from: BarHeight.Full,
      to: BarHeight.Half,
      double: MeasureBarDouble,
      converted: MeasureBarShortDouble,
      // The minority half bar keeps its glyph, which the style now draws.
      minority: MeasureBarTop,
      minorityDouble: MeasureBarShortDouble,
    },
    {
      name: 'half to full',
      from: BarHeight.Half,
      to: BarHeight.Full,
      double: MeasureBarShortDouble,
      converted: MeasureBarDouble,
      minority: MeasureBarRight,
      minorityDouble: MeasureBarDouble,
    },
  ])(
    'follow the bar height from $name, in one undo step',
    ({ from, to, double, converted, minority, minorityDouble }) => {
      const { workspace, read } = everywhere(
        [double, minority, minorityDouble],
        double,
      );
      workspace.score.pageSetup.barHeight = from;
      layOut(workspace);
      const before = read();

      updatePageSetup(workspace, { barHeight: to }, 'page');

      expect(read()).toEqual({
        staff: [converted, null, minorityDouble],
        footnote: saved(converted),
        alternateLine: saved(converted),
        inside: { ...before.inside, glyph: converted },
      });

      workspace.commandService.undo();
      expect(read()).toEqual(before);
      expect(workspace.score.pageSetup.barHeight).toBe(from);
      workspace.commandService.redo();
      expect(read().staff).toEqual([converted, null, minorityDouble]);
    },
  );

  it('change height and go when a style draws them at the new height', () => {
    const elements = notes(12);
    elements[3].barAfter = saved(MeasureBarDouble);
    elements[5].barAfter = subdivision();
    elements[7].barAfter = saved(MeasureBarDouble);
    // Not beside a measure with a subdivision, so it stays.
    elements[9].barAfter = saved(MeasureBarDouble);
    const workspace = workspaceWith(elements, BarStylePreset.None);
    workspace.score.pageSetup.barHeight = BarHeight.Full;
    layOut(workspace);

    updatePageSetup(
      workspace,
      {
        barStylePreset: BarStylePreset.Karas,
        barUnbarredStretch: BarUnbarredStretch.Measure,
        barHeight: BarHeight.Half,
      },
      'page',
    );

    expect([3, 7, 9].map((i) => elements[i].barAfter)).toEqual([
      edge(),
      edge(),
      saved(MeasureBarShortDouble),
    ]);
  });

  it('stay on an edit that does not read bars', () => {
    const elements = twoMeasures();
    elements[5].barAfter = subdivision();
    const workspace = workspaceWith(elements, BarStylePreset.Karas);
    layOut(workspace);

    // A file can hold a matching glyph; only bars near an edit are checked.
    workspace.commandService.execute(
      new CommandFactory<NoteElement>().create('update-properties', {
        target: elements[6],
        newValues: { lyrics: 'a' },
      }),
    );

    expect(elements[7].barAfter).toEqual(saved(MeasureBarShortDouble));
  });

  it('do not survive a role change', () => {
    const elements = twoMeasures();
    const workspace = workspaceWith(elements, BarStylePreset.Karas);
    layOut(workspace);

    setBar(
      workspace,
      elements[7],
      withRole(elements[7].barAfter!, BarRole.Subdivision),
    );

    expect(elements[7].barAfter).toEqual(subdivision());
  });
});
