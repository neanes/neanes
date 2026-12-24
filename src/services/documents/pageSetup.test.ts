import { describe, expect, it } from 'vitest';

import {
  BarLineBreak,
  BarMartyriaPlacement,
  BarRole,
  BarStylePreset,
  createBar,
} from '@/models/Bar';
import { AlternateLineElement, NoteElement } from '@/models/Element';
import { Footnote } from '@/models/Footnote';
import { MeasureNumber, QuantitativeNeume } from '@/models/Neumes';
import { PageSetup } from '@/models/PageSetup';
import { Workspace } from '@/models/Workspace';
import { applyBarStylePreset } from '@/services/BarStyles';
import { fontService } from '@/services/FontService';
import { footnoteStartMax } from '@/services/FootnoteMarker';
import { SaveService } from '@/services/SaveService';
import { NEUME_FONT_FAMILIES } from '@/utils/fontConstants';

import {
  readHeaderFooterSettings,
  readPageSetup,
  updatePageSetup,
} from './pageSetup';
import {
  headerFooterSettingsSchema,
  pageSetupChangesSchema,
  pageSetupSchema,
  projectSettings,
} from './pageSetupSchema';

(globalThis as { APP_VERSION?: string }).APP_VERSION = 'test';

describe('focused page and header/footer settings', () => {
  it('rejects unsafe starts before changing content or history, including partial updates and format overrides', () => {
    const workspace = new Workspace();
    const setup = workspace.score.pageSetup;
    const maximum = footnoteStartMax('symbols', 'standard');
    const original = { ...setup };
    const revision = workspace.contentRevision;
    expect(() =>
      updatePageSetup(
        workspace,
        { firstFootnoteNumber: 1_000_000_000_000 },
        'page',
      ),
    ).toThrow();
    expect(() =>
      updatePageSetup(
        workspace,
        { footnoteFormat: 'symbols', firstFootnoteNumber: maximum + 1 },
        'page',
      ),
    ).toThrow('INVALID_PAGE_SETUP');
    expect({ ...setup }).toEqual(original);
    expect(workspace.contentRevision).toBe(revision);
    updatePageSetup(
      workspace,
      { footnoteFormat: 'symbols', firstFootnoteNumber: maximum },
      'page',
    );
    const accepted = workspace.contentRevision;
    expect(() =>
      updatePageSetup(workspace, { firstFootnoteNumber: maximum + 1 }, 'page'),
    ).toThrow('INVALID_PAGE_SETUP');
    expect(workspace.contentRevision).toBe(accepted);
    expect(setup.firstFootnoteNumber).toBe(maximum);
    workspace.commandService.undo();
    expect({ ...setup }).toEqual(original);
    updatePageSetup(workspace, { firstFootnoteNumber: 1_000_000 }, 'page');
    expect(() =>
      updatePageSetup(workspace, { footnoteFormat: 'symbols' }, 'page'),
    ).toThrow('INVALID_PAGE_SETUP');
    expect(setup.footnoteFormat).toBe('numbers');
    expect(setup.firstFootnoteNumber).toBe(1_000_000);
  });

  it('covers every persisted setting exactly once and excludes content, getters and transient settings', () => {
    const setup = new PageSetup();
    const page = readPageSetup(setup);
    const headerFooter = readHeaderFooterSettings(setup);
    expect(Object.keys(page).filter((key) => key in headerFooter)).toEqual([]);
    const persisted = { ...setup } as Partial<PageSetup>;
    delete persisted.lyricsMelismaSpacing;
    delete persisted.lyricsMelismaThickness;
    expect({ ...page, ...headerFooter }).toEqual(persisted);
    expect(projectSettings(page, ['pageSize', 'topMargin'])).toEqual({
      pageSize: 'Letter',
      topMargin: 96,
    });
    expect(projectSettings(headerFooter, [])).toEqual({});
    expect(Object.keys(page)).toEqual(Object.keys(pageSetupSchema.shape));
    expect(Object.keys(headerFooter)).toEqual(
      Object.keys(headerFooterSettingsSchema.shape),
    );
  });

  it('preserves numbering and start across format changes and undoes explicit changes together', () => {
    const workspace = new Workspace();
    const setup = workspace.score.pageSetup;
    updatePageSetup(workspace, { firstFootnoteNumber: 20 }, 'page');
    updatePageSetup(workspace, { footnoteFormat: 'symbols' }, 'page');
    expect([
      setup.footnoteFormat,
      setup.footnoteNumbering,
      setup.firstFootnoteNumber,
    ]).toEqual(['symbols', 'continuous', 20]);
    workspace.commandService.undo();
    expect([
      setup.footnoteFormat,
      setup.footnoteNumbering,
      setup.firstFootnoteNumber,
    ]).toEqual(['numbers', 'continuous', 20]);
    workspace.commandService.redo();
    updatePageSetup(
      workspace,
      { footnoteNumbering: 'section', firstFootnoteNumber: 8 },
      'page',
    );
    updatePageSetup(
      workspace,
      { footnoteFormat: 'symbols', leftMargin: 80 },
      'page',
    );
    expect([setup.footnoteNumbering, setup.firstFootnoteNumber]).toEqual([
      'section',
      8,
    ]);
    updatePageSetup(
      workspace,
      {
        footnoteFormat: 'numbers',
        footnoteNumbering: 'section',
        firstFootnoteNumber: 3,
      },
      'page',
    );
    expect([
      setup.footnoteFormat,
      setup.footnoteNumbering,
      setup.firstFootnoteNumber,
    ]).toEqual(['numbers', 'section', 3]);
    updatePageSetup(workspace, { footnoteFormat: 'symbols' }, 'page');
    updatePageSetup(workspace, { footnoteFormat: 'numbers' }, 'page');
    expect([setup.footnoteNumbering, setup.firstFootnoteNumber]).toEqual([
      'section',
      3,
    ]);
    updatePageSetup(workspace, { footnoteSymbolSequence: 'asterisks' }, 'page');
    expect(readPageSetup(setup).footnoteSymbolSequence).toBe('asterisks');
    expect([setup.footnoteNumbering, setup.firstFootnoteNumber]).toEqual([
      'section',
      3,
    ]);
    workspace.commandService.undo();
    expect(setup.footnoteSymbolSequence).toBe('standard');
    expect(() =>
      updatePageSetup(
        workspace,
        { footnoteSymbolSequence: 'unknown' } as never,
        'page',
      ),
    ).toThrow();
  });

  it('applies partial updates with derived custom geometry in a single undo step', () => {
    const workspace = new Workspace();
    const setup = workspace.score.pageSetup;
    const original = { ...setup };
    updatePageSetup(
      workspace,
      {
        pageSize: 'Custom',
        landscape: true,
        pageWidthCustom: 576,
        pageHeightCustom: 864,
        topMargin: 50,
      },
      'page',
    );
    expect(setup.pageWidth).toBe(864);
    expect(setup.pageHeight).toBe(576);
    expect(setup.topMargin).toBe(50);
    expect(setup.bottomMargin).toBe(original.bottomMargin);
    expect(workspace.hasUnsavedChanges).toBe(true);
    workspace.commandService.undo();
    expect({ ...setup }).toEqual(original);
    workspace.commandService.redo();
    expect(setup.pageWidth).toBe(864);
    expect(setup.topMargin).toBe(50);
    updatePageSetup(workspace, { pageSize: 'A4', landscape: false }, 'page');
    expect(setup.pageWidth).toBeCloseTo(793.700787);
    expect(setup.pageHeight).toBeCloseTo(1122.519685);
  });

  it('validates before mutation and rejects derived fields, cross-tool fields, nulls and invalid geometry', () => {
    for (const changes of [
      { pageWidth: 1 },
      { showHeader: true },
      { topMargin: -1 },
      { lineHeight: 0 },
      { pageWidthCustom: null },
      { direction: 'invalid' },
      { topMargin: Number.POSITIVE_INFINITY },
      { leftMargin: 10000 },
      { neumeDefaultFontFamily: 'Arial', topMargin: 50 },
    ]) {
      const workspace = new Workspace();
      const before = { ...workspace.score.pageSetup };
      expect(() => updatePageSetup(workspace, changes, 'page')).toThrow();
      expect({ ...workspace.score.pageSetup }).toEqual(before);
      expect(workspace.hasUnsavedChanges).toBe(false);
    }
    const workspace = new Workspace();
    expect(() =>
      updatePageSetup(workspace, { firstPageNumber: 0 }, 'headerFooter'),
    ).toThrow();
    expect(() =>
      updatePageSetup(workspace, { landscape: true }, 'headerFooter'),
    ).toThrow();
  });

  it('accepts every supported notation font with usable metrics', () => {
    const workspace = new Workspace();
    for (const family of NEUME_FONT_FAMILIES) {
      updatePageSetup(workspace, { neumeDefaultFontFamily: family }, 'page');
      expect(workspace.score.pageSetup.neumeDefaultFontFamily).toBe(family);
      expect(fontService.getMetrics(family).ascent).toBeGreaterThan(0);
    }
  });

  it.each([0, -1])(
    'reads saved first page number %i, including projected reads',
    (firstPageNumber) => {
      const workspace = new Workspace();
      workspace.score.pageSetup.firstPageNumber = firstPageNumber;
      const loaded = SaveService.LoadScoreFromJson(
        JSON.parse(
          JSON.stringify(SaveService.SaveScoreToJson(workspace.score)),
        ),
      );
      const settings = readHeaderFooterSettings(loaded.pageSetup);
      expect(settings.firstPageNumber).toBe(firstPageNumber);
      expect(projectSettings(settings, [])).toEqual({});
      expect(projectSettings(settings, ['showHeader'])).toEqual({
        showHeader: false,
      });
    },
  );

  it('preserves all header/footer template identities and content across settings edits and undo', () => {
    const workspace = new Workspace();
    const elements = [...workspace.score.headersAndFooters];
    const original = readHeaderFooterSettings(workspace.score.pageSetup);
    updatePageSetup(
      workspace,
      {
        showHeader: true,
        richHeaderFooter: true,
        headerDifferentOddEven: true,
        firstPageNumber: 12,
      },
      'headerFooter',
    );
    expect(workspace.score.pageSetup.showHeader).toBe(true);
    for (const [
      index,
      element,
    ] of workspace.score.headersAndFooters.entries()) {
      expect(element).toBe(elements[index]);
    }
    workspace.commandService.undo();
    expect(readHeaderFooterSettings(workspace.score.pageSetup)).toEqual(
      original,
    );
    workspace.commandService.redo();
    expect(workspace.score.pageSetup.firstPageNumber).toBe(12);
  });

  it('does not record no-op updates and persists both kinds of settings through save/load', () => {
    const workspace = new Workspace();
    expect(updatePageSetup(workspace, {}, 'page')).toBe(false);
    expect(
      updatePageSetup(workspace, { showHeader: false }, 'headerFooter'),
    ).toBe(false);
    expect(workspace.hasUnsavedChanges).toBe(false);
    updatePageSetup(
      workspace,
      { pageSize: 'A5', landscape: true, topMargin: 20 },
      'page',
    );
    updatePageSetup(
      workspace,
      {
        showHeader: true,
        headerMargin: 15,
        numerals: 'easternArabic',
        firstPageNumber: 3,
      },
      'headerFooter',
    );
    const loaded = SaveService.LoadScoreFromJson(
      JSON.parse(JSON.stringify(SaveService.SaveScoreToJson(workspace.score))),
    );
    expect(readPageSetup(loaded.pageSetup)).toEqual(
      readPageSetup(workspace.score.pageSetup),
    );
    expect(readHeaderFooterSettings(loaded.pageSetup)).toEqual(
      readHeaderFooterSettings(workspace.score.pageSetup),
    );
  });
});

describe('glyph scaling', () => {
  it('is off by default and saves only changed values', () => {
    const workspace = new Workspace();
    const save = () =>
      JSON.parse(
        JSON.stringify(SaveService.SaveScoreToJson(workspace.score)),
      ) as ReturnType<typeof SaveService.SaveScoreToJson>;
    const isGlyphScalingKey = (key: string) => key.startsWith('glyphScaling');

    expect(Object.keys(save().pageSetup).filter(isGlyphScalingKey)).toEqual([]);
    expect(SaveService.LoadScoreFromJson(save()).pageSetup).toMatchObject({
      glyphScaling: false,
      glyphScalingMinimum: 0.98,
      glyphScalingMaximum: 1.02,
    });

    updatePageSetup(
      workspace,
      { glyphScaling: true, glyphScalingMaximum: 1.03 },
      'page',
    );
    expect(Object.keys(save().pageSetup).filter(isGlyphScalingKey)).toEqual([
      'glyphScaling',
      'glyphScalingMaximum',
    ]);
    expect(SaveService.LoadScoreFromJson(save()).pageSetup).toMatchObject({
      glyphScaling: true,
      glyphScalingMinimum: 0.98,
      glyphScalingMaximum: 1.03,
    });
  });

  it.each([
    { glyphScalingMinimum: 0.94 },
    { glyphScalingMinimum: 1.01 },
    { glyphScalingMaximum: 0.99 },
    { glyphScalingMaximum: 1.06 },
  ])('rejects %o', (changes) => {
    expect(pageSetupChangesSchema.safeParse(changes).success).toBe(false);
  });
});

describe('bar style changes', () => {
  it('removes subdivisions in Simonos Petras, with undo', () => {
    const workspace = new Workspace();
    const { score } = workspace;
    const subdivision = createBar(BarRole.Subdivision);
    const edge = createBar(BarRole.MeasureEdge);
    const note = new NoteElement();
    note.quantitativeNeume = QuantitativeNeume.RunningElaphron;
    note.barInside = subdivision;
    note.barAfter = edge;
    const line = new AlternateLineElement();
    line.elements = [new NoteElement()];
    line.startBar = subdivision;
    note.alternateLines = [line];
    const footnote = new Footnote();
    footnote.staff.elements = [new NoteElement()];
    footnote.staff.startBar = subdivision;
    note.footnoteId = footnote.id;
    score.footnotes = [footnote];
    score.staff.startBar = subdivision;
    score.staff.elements = [note];
    applyBarStylePreset(score.pageSetup, BarStylePreset.Karas);
    const changes = { barStylePreset: BarStylePreset.SimonosPetras };
    const barsOf = (current: typeof score) => {
      const first = current.staff.elements[0] as NoteElement;
      return [
        current.staff.startBar,
        first.barInside,
        first.alternateLines[0].startBar,
        current.footnotes[0].staff.startBar,
      ];
    };

    updatePageSetup(workspace, changes, 'page');
    expect(barsOf(score)).toEqual([null, null, null, null]);
    expect(note.barAfter).toEqual(edge);
    workspace.commandService.undo();
    expect(score.pageSetup.barStylePreset).toBe(BarStylePreset.Karas);
    expect(barsOf(score)).toEqual(Array(4).fill(subdivision));
  });

  it('set the options of the new style, except those given, in one undo step', () => {
    const workspace = new Workspace();
    const setup = workspace.score.pageSetup;
    const original = { ...setup };
    updatePageSetup(
      workspace,
      { barStylePreset: BarStylePreset.SimonosPetras },
      'page',
    );
    expect(setup).toMatchObject({
      barLineBreak: BarLineBreak.End,
      barMartyriaPlacement: BarMartyriaPlacement.After,
    });

    updatePageSetup(workspace, { barStylePreset: BarStylePreset.None }, 'page');
    expect(setup.barLineBreak).toBe(BarLineBreak.Both);
    workspace.commandService.undo();
    expect(setup.barLineBreak).toBe(BarLineBreak.End);
    workspace.commandService.undo();
    expect({ ...setup }).toEqual(original);

    updatePageSetup(
      workspace,
      { barStylePreset: BarStylePreset.None, barLineBreak: BarLineBreak.Start },
      'page',
    );
    expect(setup.barLineBreak).toBe(BarLineBreak.Start);
    updatePageSetup(
      workspace,
      {
        barStylePreset: BarStylePreset.Karas,
        barMartyriaIncludesRightAligned: true,
      },
      'page',
    );
    expect(setup.barMartyriaIncludesRightAligned).toBe(true);
    workspace.commandService.undo();
    expect(setup.barMartyriaIncludesRightAligned).toBe(false);
    // The style the score already has keeps the score's own options.
    updatePageSetup(workspace, { barStylePreset: BarStylePreset.None }, 'page');
    expect(setup.barLineBreak).toBe(BarLineBreak.Start);
  });
});

describe('counted beat numbers', () => {
  it('keeps counted numbers in one undo step when counting stops', () => {
    const workspace = new Workspace();
    const setup = workspace.score.pageSetup;
    setup.barStylePreset = BarStylePreset.Karas;
    const notes = [0, 1].map(() => {
      const note = new NoteElement();
      note.quantitativeNeume = QuantitativeNeume.Ison;
      return note;
    });
    notes[0].measureNumber = MeasureNumber.Five;
    notes[1].barAfter = createBar(BarRole.MeasureEdge);
    workspace.score.staff.elements.unshift(...notes);

    updatePageSetup(
      workspace,
      { barStylePreset: BarStylePreset.SimonosPetras },
      'page',
    );

    expect(notes[0].measureNumber).toBe(MeasureNumber.Two);
    expect(setup.barStylePreset).toBe(BarStylePreset.SimonosPetras);

    workspace.commandService.undo();

    expect(notes[0].measureNumber).toBe(MeasureNumber.Five);
    expect(setup.barStylePreset).toBe(BarStylePreset.Karas);
  });
});
