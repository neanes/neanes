import { describe, expect, it } from 'vitest';

import type { Bar } from '@/models/Bar';
import {
  BarHeight,
  BarLineBreak,
  BarMartyriaPlacement,
  BarRole,
  BarStylePreset,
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

import { cycleBarType } from './BarEditing';
import { applyStaffBarSlots } from './BarPass';
import { applyBarStylePreset, getBarStyle } from './BarStyles';
import { updatePageSetup } from './documents/pageSetup';
import { createBarChangeCommands } from './elementEditing';
import { createFootnote } from './FootnoteService';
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
const edgeOnMartyria = () =>
  createBar(BarRole.MeasureEdge, { onMartyria: true });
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

  it('keeps the type of every bar, in each list', () => {
    const glyphs = {
      staff: [
        MeasureBarRight,
        MeasureBarTop,
        MeasureBarDouble,
        MeasureBarShortDouble,
        MeasureBarTheseos,
        MeasureBarShortTheseos,
      ],
      footnote: [MeasureBarRight, MeasureBarTop],
      alternateLine: [MeasureBarRight, MeasureBarDouble],
    };
    const loaded = load(glyphs);

    expect(loaded).toMatchObject(glyphs);
    expect(loaded.pageSetup.barStylePreset).toBe(BarStylePreset.None);
    expect(loaded.pageSetup.barLineBreak).toBe(BarLineBreak.Both);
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
    expect(bars).toEqual([null, null, saved(MeasureBarRight)]);
  });

  it('keeps bars inside neumes, roles and offsets', () => {
    const score = new Score();
    score.staff.elements = [note(QuantitativeNeume.RunningElaphron), note()];
    const json = SaveService.SaveScoreToJson(score);
    const [first, second] = json.staff.elements as NoteElement_v1[];
    first.measureBarLeft = MeasureBar.MeasureBarTheseosAbove;
    second.measureBarRight = MeasureBarRight;
    second.measureBarRightOffsetY = 0.25;

    const loaded = SaveService.LoadScoreFromJson(json);

    const elements = loaded.staff.elements as NoteElement[];
    expect(elements[0].barInside).toEqual(saved(MeasureBarTheseos));
    expect(elements[1].barAfter).toEqual({
      ...saved(MeasureBarRight),
      offsetY: 0.25,
    });
  });

  it('still draws a theseos that shares a boundary with a bar', () => {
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

    const { elements } = loaded.staff;
    expect(elements.map(({ barAfter }) => barAfter)).toEqual([
      saved(MeasureBarShortTheseos),
      null,
      saved(MeasureBarTop),
      null,
      null,
    ]);
    applyStaffBarSlots(loaded.staff, loaded.pageSetup);
    expect([
      (elements[1] as MartyriaElement).measureBarLeft,
      (elements[3] as NoteElement).measureBarLeft,
    ]).toEqual([MeasureBarShortTheseos, MeasureBarTop]);
  });

  it('adds types that test versions left out at the bar height', () => {
    const { Full, Half } = BarHeight;
    for (const [height, plain, theseos] of [
      [Half, MeasureBarTop, MeasureBarShortTheseos],
      [Full, MeasureBarRight, MeasureBarTheseos],
    ] as const) {
      const score = new Score();
      const owner = note(QuantitativeNeume.RunningElaphron);
      const line = new AlternateLineElement();
      line.elements = notes(1);
      line.elements[0].barAfter = edge();
      owner.alternateLines = [line];
      owner.barInside = edge();
      owner.barAfter = subdivision();
      const body = createFootnote(owner, false);
      owner.footnoteId = body.id;
      body.staff.elements = notes(1);
      body.staff.elements[0].barAfter = edge();
      score.footnotes = [body];
      score.staff.elements = [owner, note()];
      score.staff.elements[1].barAfter = saved(MeasureBarDouble);
      score.staff.startBar = edge();
      score.pageSetup.barHeight = height;
      const reload = () =>
        SaveService.LoadScoreFromJson(
          JSON.parse(JSON.stringify(SaveService.SaveScoreToJson(score))),
        );

      const { staff, footnotes } = reload();
      const loaded = staff.elements[0] as NoteElement;
      expect(staff.startBar).toEqual(saved(plain));
      expect(loaded.barInside).toEqual(saved(plain));
      expect(glyphsOf(staff.elements)).toEqual([theseos, MeasureBarDouble]);
      expect(glyphsOf(loaded.alternateLines[0].elements)).toEqual([plain]);
      expect(glyphsOf(footnotes[0].staff.elements)).toEqual([plain]);

      // The other styles have no types.
      score.pageSetup.barStylePreset = BarStylePreset.Karas;
      expect(reload().staff.startBar).toEqual(edge());
    }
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
    line.startBar = saved(MeasureBarShortTheseos);
    owner.alternateLines = [line];
    const score = new Score();
    const body = createFootnote(owner, false);
    body.staff.elements = notes(1);
    body.staff.startBar = { ...saved(MeasureBarTop), offsetX: 2 };
    owner.footnoteId = body.id;
    score.staff.elements = [owner];
    score.staff.startBar = { ...saved(MeasureBarTop), offsetX: 1 };
    score.footnotes = [body];

    const loaded = reload(score);

    expect(loaded.staff.startBar).toEqual(score.staff.startBar);
    expect(loaded.footnotes[0].staff.startBar).toEqual(body.staff.startBar);
    const [loadedLine] = (loaded.staff.elements[0] as NoteElement)
      .alternateLines;
    expect(loadedLine.startBar).toEqual(line.startBar);
    expect(loadedLine.clone().startBar).toEqual(line.startBar);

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
    applyStaffBarSlots(loaded.staff, loaded.pageSetup);
    expect((loaded.staff.elements[0] as NoteElement).measureBarLeft).toBe(
      MeasureBarDouble,
    );
  });

  it('starts a Karas measure', () => {
    const { staff, pageSetup } = new Score();
    staff.elements = notes(4);
    staff.startBar = edge();
    applyBarStylePreset(pageSetup, BarStylePreset.Karas);
    applyStaffBarSlots(staff, pageSetup);
    const { measures } = deriveMeasures(staff, pageSetup);
    expect(measures).toMatchObject([
      { startBar: true, endBar: false, start: { index: -1 } },
    ]);
  });
});

describe('saved glyphs when the style changes', () => {
  function workspaceWith(elements: ScoreElement[], preset: BarStylePreset) {
    const workspace = new Workspace();
    workspace.score.staff.elements = elements;
    applyBarStylePreset(workspace.score.pageSetup, preset);
    return workspace;
  }

  // Layout's bar pass, which later edits start from.
  function layOut({ score }: Workspace) {
    for (const staff of score.staves) {
      applyStaffBarSlots(staff, score.pageSetup);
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

  it('go when leaving Bars Only, in one undo step', () => {
    const elements = notes(6);
    const glyphs = [MeasureBarRight, MeasureBarDouble, MeasureBarTheseos];
    glyphs.forEach((glyph, i) => (elements[2 * i].barAfter = saved(glyph)));
    const before = glyphsOf(elements);
    const workspace = workspaceWith(elements, BarStylePreset.None);
    workspace.score.staff.startBar = saved(MeasureBarDouble);
    layOut(workspace);

    switchStyle(workspace, BarStylePreset.Karas);
    expect([0, 2, 4].map((i) => elements[i].barAfter)).toEqual([
      edge(),
      edge(),
      subdivision(),
    ]);
    expect(workspace.score.staff.startBar).toEqual(edge());

    workspace.commandService.undo();
    expect(glyphsOf(elements)).toEqual(before);
    expect(workspace.score.staff.startBar).toEqual(saved(MeasureBarDouble));
  });

  it('stay when the bar height changes in Bars Only', () => {
    const elements = notes(2);
    elements[0].barAfter = saved(MeasureBarShortDouble);
    const workspace = workspaceWith(elements, BarStylePreset.None);

    updatePageSetup(workspace, { barHeight: BarHeight.Full }, 'page');

    expect(elements[0].barAfter).toEqual(saved(MeasureBarShortDouble));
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
    const barsOnly = [
      double,
      saved(MeasureBarShortTheseos),
      double,
      saved(MeasureBarTop),
    ];
    expect(bars()).toEqual(barsOnly);
    expect(elements[8].measureBarLeft).toBe(MeasureBarShortDouble);
    expect(workspace.score.pageSetup).toMatchObject({
      barHeight: BarHeight.Half,
      barLineBreak: BarLineBreak.Both,
      barMartyriaPlacement: BarMartyriaPlacement.Above,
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
    expect(bars()).toEqual([
      double,
      saved(MeasureBarShortTheseos),
      { ...double, onMartyria: true },
      null,
    ]);
    expect(slots()).toEqual(drawn);

    switchStyle(workspace, BarStylePreset.Karas);
    expect(bars()).toEqual([edge(), subdivision(), edgeOnMartyria(), null]);
    expect(slots()).toEqual(drawn);

    workspace.commandService.undo();
    workspace.commandService.undo();
    expect(bars()).toEqual([edge(), subdivision(), subdivision(), edge()]);
  });

  it('get the types that were drawn, in every list, whatever the new height', () => {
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
        glyph: MeasureBarShortDouble,
        offsetX: 0.5,
      }),
    );
    for (const list of [line.elements, body.staff.elements]) {
      expect([3, 5, 7, 11].map((i) => list[i].barAfter)).toEqual([
        saved(MeasureBarShortDouble),
        saved(MeasureBarShortTheseos),
        saved(MeasureBarShortDouble),
        saved(MeasureBarTop),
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

  it('go in Not Printed, with the subdivisions', () => {
    const elements = twoMeasures();
    elements[9].barAfter = subdivision();
    const workspace = workspaceWith(elements, BarStylePreset.None);
    layOut(workspace);
    const bars = () => elements.map(({ barAfter }) => barAfter);
    const edges = bars().map((bar) =>
      bar?.role === BarRole.MeasureEdge ? edge() : null,
    );
    const slots = () =>
      elements.flatMap((element) => {
        const { measureBarLeft, measureBarRight } = element as NoteElement;
        return [measureBarLeft, measureBarRight].filter((bar) => bar != null);
      });
    expect(slots()).toHaveLength(4);

    switchStyle(workspace, BarStylePreset.NotPrinted);
    expect(slots()).toEqual([]);
    setBar(workspace, elements[0], edge());
    layOut(workspace);
    expect(slots()).toEqual([]);
    setBar(workspace, elements[0], null);
    expect(bars()).toEqual(edges);

    switchStyle(workspace, BarStylePreset.None);
    expect(bars()).toEqual(edges.map((bar) => bar && saved(MeasureBarTop)));
    expect(slots()).toEqual(Array(3).fill(MeasureBarTop));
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
      saved(MeasureBarRight),
      null,
      null,
      saved(MeasureBarRight),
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

  describe('beside a right-aligned martyria, to Bars Only', () => {
    const { Above, After } = BarMartyriaPlacement;
    const { End, Start, Both } = BarLineBreak;
    const { MeasureBarTopAbove } = MeasureBar;

    interface Case {
      placement: BarMartyriaPlacement;
      from: BarLineBreak;
      to: BarLineBreak;
      height?: BarHeight;
      included?: boolean;
      /** Whether nothing follows the martyria. */
      isLast?: boolean;
    }

    // Two neumes, the martyria and a neume, with a bar after one of them:
    // what the old style draws, what Bars Only draws, and where it is stored.
    function switched(
      stored: 'before' | 'after',
      {
        placement,
        from,
        to,
        height = BarHeight.Half,
        included = true,
        isLast = false,
      }: Case,
    ) {
      const martyria = new MartyriaElement();
      martyria.alignRight = true;
      const elements = [...notes(2), martyria, ...notes(isLast ? 0 : 1)];
      elements[stored === 'before' ? 1 : 2].barAfter = edge();
      const workspace = workspaceWith(elements, BarStylePreset.Karas);
      Object.assign(workspace.score.pageSetup, {
        barMartyriaPlacement: placement,
        barMartyriaIncludesRightAligned: included,
        barLineBreak: from,
        barHeight: height,
      });
      layOut(workspace);
      const draw = () => {
        const [, last, middle, next] = elements as NoteElement[];
        return [
          last.measureBarRight,
          middle.measureBarLeft,
          middle.measureBarRight,
          next?.measureBarLeft ?? null,
        ];
      };
      const before = draw();
      updatePageSetup(
        workspace,
        { barStylePreset: BarStylePreset.None, barLineBreak: to },
        'page',
      );
      layOut(workspace);
      return {
        before,
        after: draw(),
        bars: elements.slice(1, 3).map(({ barAfter }) => barAfter),
      };
    }

    const modes = Object.values(BarLineBreak);

    it('marks a bar drawn above the martyria', () => {
      for (const height of Object.values(BarHeight)) {
        for (const from of modes) {
          for (const to of modes) {
            const { before, after, bars } = switched('before', {
              placement: Above,
              from,
              to,
              height,
            });
            expect(before).toEqual([null, MeasureBarTopAbove, null, null]);
            expect(after).toEqual(before);
            expect(bars[0]?.onMartyria).toBe(true);
            expect(bars[1]).toBeNull();
          }
        }
      }
    });

    it('moves a bar before the martyria if it was drawn only above it', () => {
      for (const height of Object.values(BarHeight)) {
        const cases = [
          { from: End },
          ...modes.map((from) => ({ from, isLast: true })),
        ];
        for (const options of cases) {
          const { before, after, bars } = switched('after', {
            placement: Above,
            to: Both,
            height,
            ...options,
          });
          expect(before).toEqual([null, MeasureBarTopAbove, null, null]);
          expect(after).toEqual(before);
          expect(bars[0]?.onMartyria).toBe(true);
          expect(bars[1]).toBeNull();
        }
      }
    });

    it('keeps the bar that starts the next line, at its height', () => {
      for (const from of [Start, Both]) {
        const { after, bars } = switched('after', {
          placement: Above,
          from,
          to: from,
          height: BarHeight.Full,
        });
        expect(bars).toEqual([null, saved(MeasureBarRight)]);
        expect(after).toEqual([
          null,
          null,
          from === Both ? MeasureBarRight : null,
          MeasureBarRight,
        ]);
      }
    });

    it('keeps a bar drawn after the martyria at the end of the line', () => {
      for (const height of Object.values(BarHeight)) {
        const glyph =
          height === BarHeight.Full ? MeasureBarRight : MeasureBarTop;
        for (const from of modes) {
          const options = { placement: After, from, height };
          const drawn = [null, null, glyph, null];
          const toEnd = switched('before', { ...options, to: End });
          expect(toEnd.before).toEqual(drawn);
          expect(toEnd.after).toEqual(drawn);
          expect(toEnd.bars).toEqual([null, saved(glyph)]);
          // Elsewhere a bar after the martyria would be on the next line.
          for (const to of [Start, Both]) {
            const { after, bars } = switched('before', { ...options, to });
            expect(after).toEqual([glyph, null, null, null]);
            expect(bars).toEqual([saved(glyph), null]);
          }
        }
      }
    });

    it('leaves a bar stored after the martyria, drawn after it', () => {
      for (const from of modes) {
        for (const to of modes) {
          const { bars } = switched('after', { placement: After, from, to });
          expect(bars).toEqual([null, saved(MeasureBarTop)]);
        }
      }
    });

    it('leaves bars where they are stored if the style leaves those out', () => {
      for (const placement of Object.values(BarMartyriaPlacement)) {
        const options = { placement, from: End, to: End, included: false };
        expect(switched('before', options).bars).toEqual([
          saved(MeasureBarTop),
          null,
        ]);
        const { before, after, bars } = switched('after', options);
        expect(before).toEqual([MeasureBarTop, null, null, null]);
        expect(after).toEqual([null, null, MeasureBarTop, null]);
        expect(bars).toEqual([null, saved(MeasureBarTop)]);
      }
    });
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
    expect(workspace.score.staff.startBar).toEqual({
      ...saved(MeasureBarTop),
      onMartyria: true,
    });
  });

  it('are stored for every type, and undo', () => {
    const elements = notes(3);
    const workspace = workspaceWith(elements, BarStylePreset.None);
    const { staff } = workspace.score;
    layOut(workspace);
    const choose = (glyph: MeasureBar) =>
      workspace.commandService.executeAsBatch(
        createBarChangeCommands(cycleBarType(staff, elements[0], glyph)),
      );

    choose(MeasureBarTop);
    expect(staff.startBar).toEqual(saved(MeasureBarTop));
    choose(MeasureBarShortTheseos);
    expect(staff.startBar).toEqual(saved(MeasureBarShortTheseos));
    choose(MeasureBarRight);
    expect(staff.startBar).toEqual(saved(MeasureBarRight));
    choose(MeasureBarRight);
    expect(staff.startBar).toBeNull();
    expect(elements[0].barAfter).toEqual(saved(MeasureBarRight));

    workspace.commandService.undo();
    expect(elements[0].barAfter).toBeNull();
    expect(staff.startBar).toEqual(saved(MeasureBarRight));
    workspace.commandService.undo();
    expect(staff.startBar).toEqual(saved(MeasureBarShortTheseos));
    workspace.commandService.undo();
    expect(staff.startBar).toEqual(saved(MeasureBarTop));
    workspace.commandService.undo();
    expect(staff.startBar).toBeNull();
  });
});
