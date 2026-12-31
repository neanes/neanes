import type { Box, Glue, InputItem, Penalty } from 'tex-linebreak';
import {
  breakLines,
  forcedBreak,
  MAX_COST,
  positionItems,
} from 'tex-linebreak';
import { describe, expect, it } from 'vitest';

import { BarStylePreset } from '../models/Bar';
import type { ScoreElement } from '../models/Element';
import {
  DropCapElement,
  MartyriaElement,
  MeasureBreak,
  ModeKeyElement,
  NoteElement,
  RichTextBoxElement,
  TempoElement,
  TextBoxElement,
} from '../models/Element';
import {
  Fthora,
  GorgonNeume,
  Ison,
  MeasureBar,
  MeasureNumber,
  Note,
  QuantitativeNeume,
  restNeumes,
  TempoSign,
  TimeNeume,
} from '../models/Neumes';
import { Line, Page } from '../models/Page';
import { PageSetup } from '../models/PageSetup';
import {
  getNoteValue,
  getScaleNoteFromValue,
  Scale,
  ScaleNote,
} from '../models/Scales';
import { resolvePageMargins } from '../utils/PageMargins';
import { fontService } from './FontService';
import { LayoutService } from './LayoutService';
import { NeumeMappingService } from './NeumeMappingService';

const itif = (condition: boolean) => (condition ? it : it.skip);

describe('reference marker layout geometry', () => {
  it.each([NoteElement, MartyriaElement])(
    'honors manual marker placement despite overlapping glyphs for %s',
    (Anchor) => {
      const anchor = new Anchor();
      const setup = new PageSetup();
      setup.neumeDefaultFontSize = 20;
      const base = [{ left: 0, right: 40, top: -20, bottom: 0 }];
      const obstacles = [{ left: 0, right: 40, top: -60, bottom: 0 }];
      const metrics = { width: 10, height: 10, strokeWidth: 0 };
      const position = () =>
        LayoutService['getFootnoteMarkerInkBox'](
          anchor,
          setup,
          base,
          obstacles,
          metrics,
        );
      const automatic = position();
      anchor.footnotePositionOverride = true;
      anchor.footnoteOffsetX = 0.25;
      anchor.footnoteOffsetY = 0.5;
      expect(position()).toEqual({ left: 20, right: 30, top: -15, bottom: -5 });
      anchor.footnotePositionOverride = false;
      expect(position().top).toBe(automatic.top);
    },
  );

  it('removes a left bar from the start of a line unless bars repeat', () => {
    const setup = new PageSetup();
    const note = new NoteElement();
    note.measureBarLeft = 'MeasureBarTop' as MeasureBar;
    note.computedMeasureBarLeftLeadingSpacing = 2;
    const bars = new Map<MeasureBar, number>([[note.measureBarLeft, 5]]);
    const reduction = () =>
      LayoutService['getLineStartBarReduction'](note, setup, bars);

    // Not at a boundary (a bar inside a neume, say): nothing changes.
    expect(reduction()).toBe(0);

    note.lineBreakBarEnd = note.measureBarLeft;
    expect(reduction()).toBe(7);

    // Repeated with the same glyph: the bar keeps its room.
    note.lineBreakBarStart = note.measureBarLeft;
    expect(reduction()).toBe(0);

    // Drawn at the line start, the note shows the start-of-line glyph.
    note.computedMeasureBarLeft = null;
    note.computedMeasureBarLeftAtLineStart = true;
    expect(note.drawnMeasureBarLeft).toBeNull();
  });

  it.each([false, true])(
    'excludes markers and their offsets from musical collision geometry (RTL=%s)',
    (rtl) => {
      const setup = new PageSetup();
      setup.melkiteRtl = rtl;
      setup.neumeDefaultFontFamily = rtl ? 'NeanesRTL' : 'Neanes';
      const note = new NoteElement();
      const bars = new Map<MeasureBar, number>();
      const boxes = () =>
        LayoutService['getNoteCollisionGlyphBoxes'](note, setup, bars);
      const original = boxes();
      note.footnoteMarker = '††';
      note.footnoteOffsetX = 0.5;
      note.footnoteOffsetY = 0.4;
      expect(boxes()).toEqual(original);
      note.footnoteMarker = null;
      expect(boxes()).toEqual(original);
    },
  );

  it('lowers a tempo and its obstacle to footnote markers with the martyriae', () => {
    const setup = new PageSetup();
    const tempo = new TempoElement();
    tempo.neumeWidth = 20;
    const measure = (offset: number) => {
      setup.martyriaVerticalOffset = offset;
      const bars = new Map<MeasureBar, number>();
      return {
        obstacles: LayoutService['getReferenceMarkerObstacles'](
          tempo,
          setup,
          bars,
        ),
        box: LayoutService.getElementOverlayDiagnostics(tempo, null, setup, {
          measureBarWidthMap: bars,
          neumeFontAscent: 20,
          neumeFontHeight: 30,
        }).advanceBox!,
      };
    };
    const before = measure(0);
    const after = measure(12);

    expect(after.box).toEqual({ ...before.box, top: before.box.top + 12 });
    expect(before.obstacles.length).toBeGreaterThan(0);
    after.obstacles.forEach((box, i) => {
      expect(box.left).toBe(before.obstacles[i].left);
      expect(box.right).toBe(before.obstacles[i].right);
      expect(box.top).toBeCloseTo(before.obstacles[i].top + 12);
      expect(box.bottom).toBeCloseTo(before.obstacles[i].bottom + 12);
    });
  });

  it.each([false, true])(
    'includes finished barline positions without adding them to musical collision geometry (RTL=%s)',
    (rtl) => {
      const setup = new PageSetup();
      setup.melkiteRtl = rtl;
      setup.neumeDefaultFontFamily = rtl ? 'NeanesRTL' : 'Neanes';
      const note = new NoteElement();
      note.x = 80;
      note.y = 100;
      note.neumeWidth = 35;
      note.measureBarRight = 'MeasureBarRight' as MeasureBar;
      note.computedMeasureBarRightOffsetX = 12;
      const bars = new Map<MeasureBar, number>([[note.measureBarRight, 5]]);
      const musical = LayoutService['getNoteCollisionGlyphBoxes'](
        note,
        setup,
        bars,
      );
      const finished = LayoutService['getReferenceMarkerObstacles'](
        note,
        setup,
        bars,
      );
      expect(finished.length).toBeGreaterThan(musical.length);
      const before = finished.at(-1)!;
      note.measureBarRightOffsetX = 0.25;
      note.measureBarRightOffsetY = -0.5;
      const after = LayoutService['getReferenceMarkerObstacles'](
        note,
        setup,
        bars,
      ).at(-1)!;
      expect(after.left - before.left).toBeCloseTo(
        setup.neumeDefaultFontSize * 0.25,
      );
      expect(after.top - before.top).toBeCloseTo(
        setup.neumeDefaultFontSize * -0.5,
      );
      expect(
        LayoutService['getNoteCollisionGlyphBoxes'](note, setup, bars),
      ).toEqual(musical);
    },
  );
});

describe('LayoutService.calculateMartyriae', () => {
  it('forks the pitch before a note and updates it without changing the main melody', () => {
    const setup = new PageSetup();
    const key = new ModeKeyElement();
    key.scaleNote = ScaleNote.Ga;
    const anchor = new NoteElement();
    anchor.footnoteId = 'body';
    const mainMartyria = new MartyriaElement();
    const bodyMartyria = new MartyriaElement();
    let contexts = LayoutService.calculateMartyriae(
      [key, anchor, mainMartyria],
      setup,
    );
    LayoutService.calculateMartyriae(
      [bodyMartyria],
      setup,
      contexts.get(anchor),
    );
    expect(bodyMartyria.note).toBe(Note.Ga);
    anchor.quantitativeNeume = QuantitativeNeume.Oligon;
    contexts = LayoutService.calculateMartyriae(
      [key, anchor, mainMartyria],
      setup,
    );
    LayoutService.calculateMartyriae(
      [bodyMartyria],
      setup,
      contexts.get(anchor),
    );
    expect(bodyMartyria.note).toBe(Note.Ga);
    expect(mainMartyria.note).toBe(Note.Thi);
    key.scaleNote = ScaleNote.Thi;
    contexts = LayoutService.calculateMartyriae(
      [key, anchor, mainMartyria],
      setup,
    );
    LayoutService.calculateMartyriae(
      [bodyMartyria],
      setup,
      contexts.get(anchor),
    );
    expect(bodyMartyria.note).toBe(Note.Thi);
    const bodyNote = new NoteElement();
    bodyNote.quantitativeNeume = QuantitativeNeume.Oligon;
    LayoutService.calculateMartyriae(
      [bodyNote, bodyMartyria],
      setup,
      contexts.get(anchor),
    );
    expect(bodyMartyria.note).toBe(Note.Ke);
    expect(mainMartyria.note).toBe(Note.Ke);
  });

  it('limits a pass to a mode-key span and records the checkpoint at its end', () => {
    const setup = new PageSetup();
    const first = new ModeKeyElement();
    const note = new NoteElement();
    const martyria = new MartyriaElement();
    const second = new ModeKeyElement();
    second.scaleNote = ScaleNote.Ga;
    const later = new MartyriaElement();
    const elements = [first, note, martyria, second, later];
    LayoutService.calculateMartyriae(elements, setup);
    expect(later.note).toBe(Note.Ga);
    note.quantitativeNeume = QuantitativeNeume.Oligon;
    later.note = Note.Pa;
    const musicalEntries = new Map();
    const changedAmbitus: ModeKeyElement[] = [];
    LayoutService.calculateMartyriae(
      elements,
      setup,
      undefined,
      { musicalEntries, changedAmbitus },
      { start: 0, end: 3 },
    );
    expect(martyria.note).toBe(Note.Vou);
    expect(first.ambitusHighNote).toBe(Note.Vou);
    expect(changedAmbitus).toEqual([]);
    expect(musicalEntries.get(second)).toEqual({
      note: getNoteValue(Note.Vou),
      scale: Scale.Diatonic,
      shift: 0,
    });
    expect(later.note).toBe(Note.Pa);
  });

  it('inherits scale and virtual pitch, while a manual body martyria can reset them', () => {
    const setup = new PageSetup();
    const note = new NoteElement();
    const automatic = new MartyriaElement();
    const initial = {
      note: getNoteValue(Note.Ga),
      scale: Scale.SoftChromatic,
      shift: 2,
    };
    LayoutService.calculateMartyriae([note, automatic], setup, initial);
    expect(automatic.note).toBe(Note.Ga);
    expect(automatic.scale).toBe(Scale.SoftChromatic);
    expect(note.scaleNotesVirtual).toEqual([
      getScaleNoteFromValue(initial.note + 2),
    ]);
    const manual = new MartyriaElement();
    manual.auto = false;
    manual.note = Note.Pa;
    LayoutService.calculateMartyriae([manual, automatic], setup, initial);
    expect(automatic.note).toBe(Note.Pa);
    expect(automatic.scale).toBe(Scale.Diatonic);
  });

  it('captures a note anchor before its interval and fthora', () => {
    const initial = {
      note: getNoteValue(Note.Ke),
      scale: Scale.SoftChromatic,
      shift: 1,
    };
    const anchor = new NoteElement();
    anchor.quantitativeNeume = QuantitativeNeume.Apostrophos;
    anchor.fthora = Fthora.HardChromaticThi_Top;
    anchor.footnoteId = 'body';
    const after = new MartyriaElement();
    const contexts = LayoutService.calculateMartyriae(
      [anchor, after],
      new PageSetup(),
      initial,
    );
    expect(anchor.fthora).toBe(Fthora.HardChromaticThi_Top);
    expect(after.note).toBe(Note.Thi);
    expect(contexts.get(anchor)).toEqual(initial);
  });

  it('captures a martyria anchor after its attached interval and fthora', () => {
    const anchor = new MartyriaElement();
    anchor.auto = false;
    anchor.alignRight = true;
    anchor.footnoteId = 'body';
    anchor.quantitativeNeume = QuantitativeNeume.OligonPlusKentimaAbove;
    anchor.quantitativeNeumeFthora = Fthora.Zygos_Top;
    const setup = new PageSetup();
    const main = new MartyriaElement();
    const contexts = LayoutService.calculateMartyriae([anchor, main], setup);
    const body = new MartyriaElement();
    LayoutService.calculateMartyriae([body], setup, contexts.get(anchor));
    expect(body.note).toBe(main.note);
    expect(body.scale).toBe(Scale.Zygos);
    expect(body.rootSign).toBe(main.rootSign);
  });

  it('starts a footnote at the pitch and scale of a plain rich-text anchor', () => {
    const setup = new PageSetup();
    const key = new ModeKeyElement();
    key.scaleNote = ScaleNote.Ga;
    key.scale = Scale.SoftChromatic;
    const anchor = new RichTextBoxElement();
    anchor.content =
      '<p>Text<span class="neanes-footnote" data-footnote-id="c281b011-5c49-42af-9e38-fdcdaddc5245"></span></p>';

    const contexts = LayoutService.calculateMartyriae([key, anchor], setup);
    const body = new MartyriaElement();
    LayoutService.calculateMartyriae([body], setup, contexts.get(anchor));

    expect(body.note).toBe(Note.Ga);
    expect(body.scale).toBe(Scale.SoftChromatic);
  });

  it('normalizes all fthora slots in one layout pass', () => {
    const note = new NoteElement();
    note.quantitativeNeume =
      QuantitativeNeume.OligonPlusRunningElaphronPlusKentemata;
    note.fthora = Fthora.Zygos_Bottom;
    note.secondaryFthora = Fthora.Kliton_TopSecondary;
    note.tertiaryFthora = Fthora.GeneralFlat_TopTertiary;
    const pageSetup = new PageSetup();

    LayoutService.calculateMartyriae([note], pageSetup);

    expect(note.fthora).toBeNull();
    expect(note.secondaryFthora).toBeNull();
    expect(note.tertiaryFthora).toBeNull();
    expect(note.fthoraCarry).toBe(Fthora.Zygos_Bottom);
    expect(note.secondaryFthoraCarry).toBe(Fthora.Kliton_TopSecondary);
    expect(note.tertiaryFthoraCarry).toBe(Fthora.GeneralFlat_TopTertiary);
    const normalized = note.captureNotationState();

    LayoutService.calculateMartyriae([note], pageSetup);
    expect(note.captureNotationState()).toEqual(normalized);
  });

  it('applies a valid secondary fthora when the primary fthora is invalid', () => {
    const note = new NoteElement();
    note.quantitativeNeume = QuantitativeNeume.OligonPlusKentemata;
    note.fthora = Fthora.Kliton_Bottom;
    note.secondaryFthora = Fthora.Enharmonic_TopSecondary;
    const martyria = new MartyriaElement();
    const pageSetup = new PageSetup();

    LayoutService.calculateMartyriae([note, martyria], pageSetup);

    expect(note.fthora).toBeNull();
    expect(note.fthoraCarry).toBe(Fthora.Kliton_Bottom);
    expect(note.secondaryFthora).toBe(Fthora.Enharmonic_TopSecondary);
    expect(martyria.scale).toBe(Scale.EnharmonicVou);
    const normalized = note.captureNotationState();
    const scale = martyria.scale;

    LayoutService.calculateMartyriae([note, martyria], pageSetup);
    expect(note.captureNotationState()).toEqual(normalized);
    expect(martyria.scale).toBe(scale);
  });

  it('applies an attached quantitative-neume fthora after its interval', () => {
    const martyria = new MartyriaElement();
    martyria.auto = false;
    martyria.alignRight = true;
    martyria.quantitativeNeume = QuantitativeNeume.OligonPlusKentimaAbove;
    martyria.quantitativeNeumeFthora = Fthora.Zygos_Top;

    const nextMartyria = new MartyriaElement();

    LayoutService.calculateMartyriae([martyria, nextMartyria], new PageSetup());

    expect(martyria.quantitativeNeumeFthora).toBe(Fthora.Zygos_Top);
    expect(martyria.quantitativeNeumeFthoraCarry).toBeNull();
    expect(nextMartyria.scale).toBe(Scale.Zygos);
  });
});

describe('Melisma continuation across line breaks', () => {
  it.each(['automatic', 'lineBreak', 'pageBreak'] as const)(
    'uses the next line only for an automatic wrap (%s)',
    (breakType) => {
      const start = new NoteElement();
      start.isMelisma = true;
      start.isMelismaStart = true;
      const continuation = new NoteElement();
      continuation.isMelisma = true;
      const tempo = new TempoElement();
      if (breakType !== 'automatic') {
        tempo[breakType] = true;
      }
      const following = new NoteElement();
      following.isMelisma = true;

      const { finalElement, nextElement } =
        LayoutService.findFinalAndNextElement(
          getLine(start, continuation, tempo),
          start,
          following,
          1,
        );

      expect(finalElement).toBe(
        breakType === 'automatic' ? tempo : continuation,
      );
      expect(nextElement).toBe(breakType === 'automatic' ? following : null);
    },
  );
});

describe('Melisma continuation across implicit paragraph breaks', () => {
  it.each(['right-aligned martyria', 'fill-width text box'] as const)(
    'ends the melisma before a line-ending %s',
    (boundaryType) => {
      const start = new NoteElement();
      start.isMelisma = true;
      start.isMelismaStart = true;
      const continuation = new NoteElement();
      continuation.isMelisma = true;
      let boundary: MartyriaElement | TextBoxElement;
      if (boundaryType === 'right-aligned martyria') {
        boundary = new MartyriaElement();
        boundary.alignRight = true;
      } else {
        boundary = new TextBoxElement();
        boundary.inline = true;
        boundary.fillWidth = true;
      }
      const following = new NoteElement();
      following.isMelisma = true;

      const { finalElement, nextElement } =
        LayoutService.findFinalAndNextElement(
          getLine(start, continuation, boundary),
          start,
          following,
          1,
        );

      expect(finalElement).toBe(continuation);
      expect(nextElement).toBeNull();
    },
  );
});

describe.each([true, false])(
  'LayoutService.findFinalAndNextElement',
  (isHyphen) => {
    it(`works for adjacent melismas (no next) [isHyphen=${isHyphen}]`, () => {
      const melismaStart = new NoteElement();
      melismaStart.isHyphen = isHyphen;
      melismaStart.isMelisma = true;
      melismaStart.isMelismaStart = true;

      const expectedFinalElement = new NoteElement();
      expectedFinalElement.isMelisma = true;

      const element = melismaStart;
      const line = getLine(melismaStart, expectedFinalElement);
      const firstElementOnNextLine = null;

      const { finalElement, nextElement } =
        LayoutService.findFinalAndNextElement(
          line,
          element,
          firstElementOnNextLine,
          1,
        );

      expect(finalElement).toBe(expectedFinalElement);
      expect(nextElement).toBeNull();
    });

    it(`works for adjacent melismas (with next) [isHyphen=${isHyphen}]`, () => {
      const melismaStart = new NoteElement();
      melismaStart.isHyphen = isHyphen;
      melismaStart.isMelisma = true;
      melismaStart.isMelismaStart = true;

      const expectedFinalElement = new NoteElement();
      expectedFinalElement.isMelisma = true;

      const expectedNextElement = new NoteElement();
      expectedNextElement.isMelisma = true;
      expectedNextElement.isMelismaStart = true;

      const element = melismaStart;
      const line = getLine(
        melismaStart,
        expectedFinalElement,
        expectedNextElement,
      );
      const firstElementOnNextLine = null;

      const { finalElement, nextElement } =
        LayoutService.findFinalAndNextElement(
          line,
          element,
          firstElementOnNextLine,
          1,
        );

      expect(finalElement).toBe(expectedFinalElement);
      expect(nextElement).toBe(expectedNextElement);
    });

    it.each([
      { type: 'martyria', expectedNextElement: new MartyriaElement() },
      { type: 'tempo', expectedNextElement: new TempoElement() },
      { type: 'inline text box', expectedNextElement: getInlineTextBox() },
    ])(`skips $type (no next) [isHyphen=${isHyphen}]`, () => {
      const melismaStart = new NoteElement();
      melismaStart.isHyphen = isHyphen;
      melismaStart.isMelisma = true;
      melismaStart.isMelismaStart = true;

      const expectedFinalElement = new NoteElement();
      expectedFinalElement.isMelisma = true;

      const martyria = new MartyriaElement();

      const element = melismaStart;
      const line = getLine(melismaStart, martyria, expectedFinalElement);
      const firstElementOnNextLine = null;

      const { finalElement, nextElement } =
        LayoutService.findFinalAndNextElement(
          line,
          element,
          firstElementOnNextLine,
          1,
        );

      expect(finalElement).toBe(expectedFinalElement);
      expect(nextElement).toBeNull();
    });

    it.each([
      { type: 'martyria', expectedNextElement: new MartyriaElement() },
      { type: 'tempo', expectedNextElement: new TempoElement() },
      { type: 'inline text box', expectedNextElement: getInlineTextBox() },
    ])(`skips $type (with next) [isHyphen=${isHyphen}]`, () => {
      const melismaStart = new NoteElement();
      melismaStart.isHyphen = isHyphen;
      melismaStart.isMelisma = true;
      melismaStart.isMelismaStart = true;

      const martyriaElement = new MartyriaElement();

      const expectedFinalElement = new NoteElement();
      expectedFinalElement.isMelisma = true;

      const expectedNextElement = new NoteElement();
      expectedNextElement.isMelisma = true;
      expectedNextElement.isMelismaStart = true;

      const element = melismaStart;
      const line = getLine(
        melismaStart,
        martyriaElement,
        expectedFinalElement,
        expectedNextElement,
      );
      const firstElementOnNextLine = null;

      const { finalElement, nextElement } =
        LayoutService.findFinalAndNextElement(
          line,
          element,
          firstElementOnNextLine,
          1,
        );

      expect(finalElement).toBe(expectedFinalElement);
      expect(nextElement).toBe(expectedNextElement);
    });

    it.each([
      { type: 'martyria', expectedNextElement: new MartyriaElement() },
      { type: 'tempo', expectedNextElement: new TempoElement() },
      { type: 'inline text box', expectedNextElement: getInlineTextBox() },
    ])(
      `skips $type (with next and consecutive continouous elements) [isHyphen=${isHyphen}]`,
      () => {
        const melismaStart = new NoteElement();
        melismaStart.isHyphen = isHyphen;
        melismaStart.isMelisma = true;
        melismaStart.isMelismaStart = true;

        const martyriaElement = new MartyriaElement();
        const tempoElement = new TempoElement();

        const expectedFinalElement = new NoteElement();
        expectedFinalElement.isMelisma = true;

        const expectedNextElement = new NoteElement();
        expectedNextElement.isMelisma = true;
        expectedNextElement.isMelismaStart = true;

        const element = melismaStart;
        const line = getLine(
          melismaStart,
          martyriaElement,
          tempoElement,
          expectedFinalElement,
          expectedNextElement,
        );
        const firstElementOnNextLine = null;

        const { finalElement, nextElement } =
          LayoutService.findFinalAndNextElement(
            line,
            element,
            firstElementOnNextLine,
            1,
          );

        expect(finalElement).toBe(expectedFinalElement);
        expect(nextElement).toBe(expectedNextElement);
      },
    );

    itif(!isHyphen).each([
      { type: 'martyria', expectedNextElement: new MartyriaElement() },
      { type: 'tempo', expectedNextElement: new TempoElement() },
      { type: 'inline text box', expectedNextElement: getInlineTextBox() },
    ])(
      `skips $type and ends in correct place (with next and consecutive continouous elements) [isHyphen=${isHyphen}]`,
      () => {
        const melismaStart = new NoteElement();
        melismaStart.isHyphen = isHyphen;
        melismaStart.isMelisma = true;
        melismaStart.isMelismaStart = true;

        const expectedNextElement = new TempoElement();
        const martyriaNote = new MartyriaElement();

        const expectedFinalElement = new NoteElement();
        expectedFinalElement.isMelisma = true;

        const newNote = new NoteElement();
        newNote.isMelisma = true;
        newNote.isMelismaStart = true;

        const element = melismaStart;
        const line = getLine(
          melismaStart,
          expectedFinalElement,
          expectedNextElement,
          martyriaNote,
          newNote,
        );
        const firstElementOnNextLine = null;

        const { finalElement, nextElement } =
          LayoutService.findFinalAndNextElement(
            line,
            element,
            firstElementOnNextLine,
            1,
          );

        expect(finalElement).toBe(expectedFinalElement);
        expect(nextElement).toBe(expectedNextElement);
      },
    );

    itif(!isHyphen).each([
      { type: 'martyria', expectedNextElement: new MartyriaElement() },
      { type: 'tempo', expectedNextElement: new TempoElement() },
      { type: 'inline text box', expectedNextElement: getInlineTextBox() },
    ])(`stops at $type [isHyphen=${isHyphen}]`, ({ expectedNextElement }) => {
      const melismaStart = new NoteElement();
      melismaStart.isHyphen = isHyphen;
      melismaStart.isMelisma = true;
      melismaStart.isMelismaStart = true;

      const expectedFinalElement = new NoteElement();
      expectedFinalElement.isMelisma = true;

      const element = melismaStart;
      const line = getLine(
        melismaStart,
        expectedFinalElement,
        expectedNextElement,
        new NoteElement(),
      );
      const firstElementOnNextLine = null;

      const { finalElement, nextElement } =
        LayoutService.findFinalAndNextElement(
          line,
          element,
          firstElementOnNextLine,
          1,
        );

      expect(finalElement).toBe(expectedFinalElement);
      expect(nextElement).toBe(expectedNextElement);
    });
  },
);

describe('LayoutService.addMeasureBreakCost', () => {
  const addCost = (cost: number, measureBreak = MeasureBreak.Split) => {
    const note = new NoteElement();
    note.measureBreak = measureBreak;
    return LayoutService['addMeasureBreakCost'](note, cost);
  };

  it('adds a cost only where a break splits a measure', () => {
    expect(addCost(0)).toBe(MAX_COST * 0.075);
    expect(addCost(MAX_COST * 0.5)).toBe(MAX_COST * 0.575);
    expect(addCost(MAX_COST * 0.5, MeasureBreak.None)).toBe(MAX_COST * 0.5);
  });

  it('never prohibits a break or weakens a cost', () => {
    expect(addCost(MAX_COST * 0.9)).toBe(MAX_COST * 0.95);
    expect(addCost(MAX_COST * 0.95)).toBe(MAX_COST * 0.95);
    expect(addCost(MAX_COST)).toBe(MAX_COST);
  });
});

function createLayoutWorkspace(
  setup = new PageSetup(),
): Parameters<(typeof LayoutService)['addBox']>[2] {
  return {
    pageSetup: setup,
    pendingParagraph: [],
    neumesEndPx: 0,
    lyricsEndPx: 0,
    melismaLyricsEndPx: null,
    completedParagraphs: [],
    pendingDropCapWidthPx: 0,
    pendingDropCapContinuationLines: 0,
    pendingMartyriaBarTransferWidth: 0,
    pendingLeadingLyricHyphen: null,
    diagnostics: null,
    loggingEnabled: false,
  };
}

describe('LayoutService.endParagraph', () => {
  it('preserves fixed spacing on a short justified line with glyph scaling off', () => {
    const workspace = createLayoutWorkspace();
    const { pageSetup } = workspace;
    pageSetup.glyphScaling = false;
    pageSetup.rightMargin = pageSetup.pageWidth - pageSetup.leftMargin - 110;

    // The two notes and their fixed gap fill only 100px of the 110px line.
    const gap: Glue = { type: 'glue', width: 10, stretch: 0, shrink: 0 };
    LayoutService['addBox'](45, new NoteElement(), workspace);
    LayoutService['preventBreak'](workspace);
    LayoutService['addGlue'](gap, workspace);
    LayoutService['addBox'](45, new NoteElement(), workspace);
    LayoutService['addGlue'](gap, workspace);

    LayoutService['endParagraph'](true, workspace, new Map(), 70, 50, null);

    const [paragraph] = workspace.completedParagraphs;
    expect(paragraph.ratios).toEqual([Infinity]);
    expect(paragraph.positions.map(({ xOffset }) => xOffset)).toEqual([0, 55]);
  });
});

describe('LayoutService.addGlueAfterElement', () => {
  const glue: Glue = { type: 'glue', width: 5, stretch: 2, shrink: 1 };
  const getItems = (
    element: ScoreElement,
    nextElement: ScoreElement | null,
    measureBreak = MeasureBreak.Split,
  ) => {
    element.measureBreak = measureBreak;
    const pendingParagraph: InputItem[] = [];
    LayoutService['addGlueAfterElement'](element, nextElement, glue, {
      pendingParagraph,
      neumesEndPx: 0,
      diagnostics: null,
    } as unknown as Parameters<
      (typeof LayoutService)['addGlueAfterElement']
    >[3]);
    return pendingParagraph;
  };
  const inlineBox = () => {
    const box = new TextBoxElement();
    box.inline = true;
    return box;
  };

  it.each([() => new TempoElement(), inlineBox])(
    'adds a cost only where a break splits a measure',
    (create) => {
      expect(getItems(create(), new NoteElement())).toEqual([
        { type: 'penalty', cost: MAX_COST * 0.075, width: 0, flagged: false },
        glue,
      ]);
      expect(getItems(create(), new NoteElement(), MeasureBreak.None)).toEqual([
        glue,
      ]);
    },
  );

  it('adds a free break at a subdivision, for the final measure rule', () => {
    expect(
      getItems(new TempoElement(), new NoteElement(), MeasureBreak.Division),
    ).toEqual([{ type: 'penalty', cost: 0, width: 0, flagged: false }, glue]);
  });

  it('adds no break at the end of a paragraph', () => {
    const tempo = new TempoElement();
    expect(getItems(tempo, null)).toEqual([glue]);
    expect(getItems(tempo, new ModeKeyElement())).toEqual([glue]);
    tempo.lineBreak = true;
    expect(getItems(tempo, new NoteElement())).toEqual([glue]);
  });
});

describe('LayoutService.applyFinalMeasurePenalty', () => {
  const { None, Division, Split } = MeasureBreak;

  // The costs after a paragraph of notes, whose breaks have the costs that
  // Phase 1 gives them, plus `cost`. A measure starts inside the note at
  // `startsInside`, if any.
  const getCosts = (
    measureBreaks: MeasureBreak[],
    cost = 0,
    startsInside?: number,
  ) => {
    const { items, notes, breakPenalties } = getRuntPenaltyItems(
      measureBreaks.length,
    );
    measureBreaks.forEach((measureBreak, i) => {
      notes[i].measureBreak = measureBreak;
      notes[i].startsMeasureInside = i === startsInside;
      breakPenalties[i].cost = LayoutService['addMeasureBreakCost'](
        notes[i],
        cost,
      );
    });
    LayoutService['applyFinalMeasurePenalty'](items, null);
    return breakPenalties.map((penalty) => penalty.cost / MAX_COST);
  };

  it('discourages breaks inside the final measure more than others', () => {
    expect(getCosts([Split, Split, None, Split, Split, None])).toEqual([
      0.075, 0.075, 0, 0.2, 0.2, 0,
    ]);
  });

  it('discourages breaks at subdivisions of the final measure only', () => {
    expect(getCosts([Division, Split, None, Split, Division, None])).toEqual([
      0, 0.075, 0, 0.2, 0.2, 0,
    ]);
  });

  it('applies where the final measure has no bar at its end', () => {
    expect(getCosts([Split, None, Split, Split])).toEqual([
      0.075, 0, 0.2, 0.075,
    ]);
  });

  it('applies to a whole paragraph inside one measure', () => {
    expect(getCosts([Split, Split, None])).toEqual([0.2, 0.2, 0]);
  });

  it('does not reach the measure before one that starts inside a neume', () => {
    // The break after the neume is in the final measure.
    expect(getCosts([Division, Split, Split, Split, None], 0, 2)).toEqual([
      0, 0.075, 0.2, 0.2, 0,
    ]);
  });

  it('does nothing where the final measure starts inside the last note', () => {
    expect(getCosts([Split, Split, None], 0, 2)).toEqual([0.075, 0.075, 0]);
    expect(getCosts([Split, Split, Split], 0, 2)).toEqual([
      0.075, 0.075, 0.075,
    ]);
  });

  it('does nothing where the final measure is not known', () => {
    expect(getCosts([None, None, None])).toEqual([0, 0, 0]);
    expect(getCosts([Split, None, None, None])).toEqual([0.075, 0, 0, 0]);
  });

  it('adds to other costs without prohibiting the break', () => {
    expect(getCosts([Split, None], MAX_COST * 0.5)[0]).toBe(0.7);
    expect(getCosts([Split, None], MAX_COST * 0.9)[0]).toBe(0.95);
    expect(getCosts([Split, None], MAX_COST)[0]).toBe(1);
  });

  it('leaves the break after a martyria free', () => {
    const martyria = new MartyriaElement();
    martyria.measureBreak = Division;
    const { items, notes, breakPenalties } = getRuntPenaltyItems(2);
    notes[0].measureBreak = Split;
    notes[1].measureBreak = None;
    const martyriaPenalty = penaltyItem(0);
    items.splice(
      3,
      0,
      elementBox(martyria),
      penaltyItem(MAX_COST),
      glueItem(0, 0, 0),
      martyriaPenalty,
      glueItem(5, 5, 5),
    );

    LayoutService['applyFinalMeasurePenalty'](items, null);

    expect(martyriaPenalty.cost).toBe(0);
    // The walk goes on past the martyria.
    expect(breakPenalties[0].cost).toBeGreaterThan(0);
  });
});

describe('LayoutService.applyRuntPenalty', () => {
  it.each(restNeumes)(
    'discourages a break that leaves one %s rest',
    (restNeume) => {
      const { items, notes, breakPenalties } = getRuntPenaltyItems(3);
      notes[2].quantitativeNeume = restNeume;

      LayoutService.applyRuntPenalty(items, null);

      expect(breakPenalties.map((penalty) => penalty.cost)).toEqual([
        0,
        MAX_COST * 0.15,
        0,
      ]);
    },
  );

  it('discourages a break that leaves two notes', () => {
    const { items, notes, breakPenalties } = getRuntPenaltyItems(4);
    notes[2].quantitativeNeume = QuantitativeNeume.VareiaDotted;

    LayoutService.applyRuntPenalty(items, null);

    expect(breakPenalties.map((penalty) => penalty.cost)).toEqual([
      0,
      MAX_COST * 0.15,
      0,
      0,
    ]);
  });

  it('applies the penalty to the end of a melisma', () => {
    const { items, notes, breakPenalties } = getRuntPenaltyItems(3);
    notes[0].isMelisma = true;
    notes[0].isMelismaStart = true;
    notes[1].isMelisma = true;
    notes[2].isMelisma = true;

    LayoutService.applyRuntPenalty(items, null);

    // Only the last note of the melisma qualifies. The two-note breakpoint
    // would begin the final line with notes[1], which is mid-melisma.
    expect(breakPenalties.map((penalty) => penalty.cost)).toEqual([
      0,
      MAX_COST * 0.15,
      0,
    ]);
  });

  it('does not apply the penalty to ordinary notes', () => {
    const { items, breakPenalties } = getRuntPenaltyItems(3);

    LayoutService.applyRuntPenalty(items, null);

    expect(breakPenalties.map((penalty) => penalty.cost)).toEqual([0, 0, 0]);
  });

  it('penalizes a two-note paragraph without reading past the first item', () => {
    const { items, notes, breakPenalties } = getRuntPenaltyItems(2);
    notes[1].quantitativeNeume = QuantitativeNeume.VareiaDotted;

    LayoutService.applyRuntPenalty(items, null);

    expect(breakPenalties.map((penalty) => penalty.cost)).toEqual([
      MAX_COST * 0.15,
      0,
    ]);
  });

  it('leaves a one-note paragraph alone', () => {
    const { items, notes, breakPenalties } = getRuntPenaltyItems(1);
    notes[0].quantitativeNeume = QuantitativeNeume.VareiaDotted;

    LayoutService.applyRuntPenalty(items, null);

    expect(breakPenalties.map((penalty) => penalty.cost)).toEqual([0]);
  });

  it('adds to an existing penalty', () => {
    const { items, notes, breakPenalties } = getRuntPenaltyItems(3);
    notes[2].quantitativeNeume = QuantitativeNeume.VareiaDotted;
    breakPenalties[1].cost = MAX_COST * 0.5;

    LayoutService.applyRuntPenalty(items, null);

    expect(breakPenalties[1].cost).toBe(MAX_COST * 0.65);
  });

  it('caps the total at the worst cost the break rules produce', () => {
    const { items, notes, breakPenalties } = getRuntPenaltyItems(3);
    notes[2].quantitativeNeume = QuantitativeNeume.VareiaDotted;
    breakPenalties[1].cost = MAX_COST * 0.85;

    LayoutService.applyRuntPenalty(items, null);

    expect(breakPenalties[1].cost).toBe(MAX_COST * 0.95);
  });

  it('leaves a breakpoint that is already at the cap alone', () => {
    const { items, notes, breakPenalties } = getRuntPenaltyItems(3);
    notes[2].quantitativeNeume = QuantitativeNeume.VareiaDotted;
    breakPenalties[1].cost = MAX_COST * 0.95;

    LayoutService.applyRuntPenalty(items, null);

    expect(breakPenalties[1].cost).toBe(MAX_COST * 0.95);
  });

  it('does not weaken a prohibited breakpoint', () => {
    const { items, notes, breakPenalties } = getRuntPenaltyItems(3);
    notes[2].quantitativeNeume = QuantitativeNeume.VareiaDotted;
    breakPenalties[1].cost = MAX_COST;

    LayoutService.applyRuntPenalty(items, null);

    expect(breakPenalties[1].cost).toBe(MAX_COST);
  });

  it('does not count a terminal non-note element as a tail element', () => {
    const { items, notes, breakPenalties } = getRuntPenaltyItems(
      3,
      new MartyriaElement(),
    );
    notes[1].quantitativeNeume = QuantitativeNeume.VareiaDotted;
    notes[2].quantitativeNeume = QuantitativeNeume.VareiaDotted;

    LayoutService.applyRuntPenalty(items, null);

    // Were the martyria counted, it would consume a tail slot and the
    // two-note breakpoint would fall one note earlier, leaving this one at 0.
    expect(breakPenalties.map((penalty) => penalty.cost)).toEqual([
      MAX_COST * 0.15,
      MAX_COST * 0.15,
      0,
    ]);
  });

  it('sees through a non-note box between the tail notes', () => {
    const { items, notes, breakPenalties } = getRuntPenaltyItems(
      3,
      undefined,
      new TempoElement(),
    );
    notes[1].quantitativeNeume = QuantitativeNeume.VareiaDotted;
    notes[2].quantitativeNeume = QuantitativeNeume.VareiaDotted;

    LayoutService.applyRuntPenalty(items, null);

    // Were the tempo counted, it would consume a tail slot and the walk would
    // stop one note earlier, leaving the two-note breakpoint at 0.
    expect(breakPenalties.map((penalty) => penalty.cost)).toEqual([
      MAX_COST * 0.15,
      MAX_COST * 0.15,
      0,
    ]);
  });

  it('leaves the martyria breakpoint itself unpenalized', () => {
    const { items, notes, terminalBreakPenalty } = getRuntPenaltyItems(
      3,
      new MartyriaElement(),
    );
    notes[2].quantitativeNeume = QuantitativeNeume.VareiaDotted;

    LayoutService.applyRuntPenalty(items, null);

    // The martyria's breakpoint is preceded by its pre-break glue rather than
    // a note box, so the rule does not reach it even though breaking there
    // would strand the trailing rest.
    expect(terminalBreakPenalty!.cost).toBe(0);
  });
});

describe('a note that starts a line at a reduced left bar', () => {
  // The inline double takes 8 px plus 2 px of leading spacing. Karas starts a
  // line with a single; a style that does not repeat bars starts it with none.
  const bars = new Map<MeasureBar, number>([
    [MeasureBar.MeasureBarDouble, 8],
    [MeasureBar.MeasureBarRight, 3],
  ]);
  const previousNoteWidth = 40;
  const previousPostBreakGlue = 12;
  const hyphenWidth = 4;

  function barredNote(lyricsWidth: number, start: MeasureBar | null) {
    const note = new NoteElement();
    note.measureBarLeft = MeasureBar.MeasureBarDouble;
    note.computedMeasureBarLeftLeadingSpacing = 2;
    note.lineBreakBarEnd = MeasureBar.MeasureBarDouble;
    note.lineBreakBarStart = start;
    // A 20 px body after the 10 px bar, with the lyric centered under it.
    note.neumeWidth = 30;
    note.lyricsHorizontalOffset = 10;
    note.lyricsWidth = lyricsWidth;
    return note;
  }

  // Encode the note as Phase 1 does after a previous note, or at the start of
  // a paragraph, then position it the way positionLine does. Positions are
  // relative to the start of the note's line.
  function layOut(
    note: NoteElement,
    {
      hyphen = false,
      lineBreak = true,
      startsParagraph = false,
      setup = new PageSetup(),
    } = {},
  ) {
    const geometry = hyphen
      ? LayoutService['getLeadingLyricHyphenGeometry'](note, setup, hyphenWidth)
      : null;
    note.leadingLyricHyphenOffset = geometry?.hyphenOffset ?? 0;
    const reservation = geometry?.reservationWidth ?? 0;
    const workspace = createLayoutWorkspace(setup);
    const items = workspace.pendingParagraph;
    if (!startsParagraph) {
      // The previous note, its breakpoint, and its post-break glue, which
      // gives up the room the spacer reserves.
      items.push(
        { type: 'box', width: previousNoteWidth },
        penaltyItem(0),
        glueItem(previousPostBreakGlue - reservation, 0, 0),
      );
    }
    const leftProjection = LayoutService['getLyricProjections'](
      note,
      note.alignLeft,
    ).leftProjection;
    LayoutService['addNoteLineStartItems'](
      note,
      workspace,
      reservation,
      leftProjection,
      LayoutService['getLineStartContentLeft'](
        note,
        undefined,
        geometry?.hyphenOffset,
      ),
      setup,
      bars,
    );
    if (leftProjection > 0) {
      items.push(penaltyItem(MAX_COST), glueItem(leftProjection, 0, 0));
    }
    const noteItem = items.length;
    items.push(
      { type: 'box', width: note.neumeWidth },
      penaltyItem(MAX_COST),
      glueItem(0, MAX_COST, 0),
      penaltyItem(-MAX_COST),
    );
    const breakpoints =
      lineBreak && !startsParagraph
        ? [0, 1, items.length - 1]
        : [0, items.length - 1];
    const position = positionItems(items, [1000], breakpoints).find(
      (p) => p.item === noteItem,
    )!;
    let x = position.xOffset;
    const startsLine = startsParagraph || lineBreak;
    if (startsLine && note.computedLineStartBarReduction !== 0) {
      x += LayoutService['applyLineStartBarReduction'](note, setup, bars);
    }
    const lyricLeft = x + LayoutService['getLyricTextLeft'](note);
    return {
      x,
      lyricLeft,
      hyphenLeft: x + note.leadingLyricHyphenOffset,
      hyphenGap: lyricLeft - (x + note.leadingLyricHyphenOffset + hyphenWidth),
      reservation,
      setup,
    };
  }

  it.each([MeasureBar.MeasureBarRight, null])(
    'draws the start-of-line bar after a leading hyphen (start bar %s)',
    (start) => {
      // The hyphen needs room before the note, so a spacer precedes it.
      const note = barredNote(24, start);
      const { lyricLeft, hyphenLeft, hyphenGap, reservation, setup } = layOut(
        note,
        { hyphen: true },
      );

      expect(reservation).toBeGreaterThan(0);
      expect(note.drawnMeasureBarLeft).toBe(start);
      expect(hyphenLeft).toBeGreaterThanOrEqual(-1e-6);
      expect(hyphenGap).toBeCloseTo(setup.lyricsMinimumSpacing, 6);
      expect(lyricLeft).toBeGreaterThan(hyphenLeft);
    },
  );

  it('draws the start-of-line bar without a leading hyphen', () => {
    const note = barredNote(12, MeasureBar.MeasureBarRight);
    layOut(note);

    expect(note.drawnMeasureBarLeft).toBe(MeasureBar.MeasureBarRight);
  });

  it('pulls a note as far left with a hyphen as without when the hyphen fits', () => {
    const withHyphen = layOut(barredNote(6, MeasureBar.MeasureBarRight), {
      hyphen: true,
    });
    const without = layOut(barredNote(6, MeasureBar.MeasureBarRight));

    expect(withHyphen.hyphenLeft).toBeGreaterThanOrEqual(0);
    expect(withHyphen.x).toBeCloseTo(without.x, 6);
  });

  it.each([MeasureBar.MeasureBarRight, null])(
    'keeps a wide lyric inside the line (start bar %s)',
    (start) => {
      for (const lyricsWidth of [24, 30, 50]) {
        const { lyricLeft } = layOut(barredNote(lyricsWidth, start));
        expect(lyricLeft).toBeGreaterThanOrEqual(-1e-6);
      }
    },
  );

  it('keeps a wide lyric inside the line at the start of a paragraph', () => {
    const { lyricLeft } = layOut(barredNote(30, null), {
      startsParagraph: true,
    });

    expect(lyricLeft).toBeGreaterThanOrEqual(-1e-6);
  });

  it.each([false, true])(
    'leaves a note where it was when no line starts there (hyphen=%s)',
    (hyphen) => {
      for (const lyricsWidth of [6, 12, 50]) {
        const note = barredNote(lyricsWidth, MeasureBar.MeasureBarRight);
        const leftProjection = Math.max(0, (lyricsWidth - 30 - 10) / 2);
        const { x } = layOut(note, { hyphen, lineBreak: false });

        expect(x).toBeCloseTo(
          previousNoteWidth + previousPostBreakGlue + leftProjection,
          6,
        );
        expect(note.drawnMeasureBarLeft).toBe(MeasureBar.MeasureBarDouble);
      }
    },
  );
});

describe('LayoutService.mayShowLeadingLyricHyphen', () => {
  it('suppresses Greek start hyphens when Greek melismata are enabled', () => {
    const pageSetup = getMockPageSetup();

    const note = new NoteElement();
    note.isHyphen = true;
    note.lyrics = 'τω';

    expect(LayoutService.mayShowLeadingLyricHyphen(note, pageSetup)).toBe(
      false,
    );
  });

  it('suppresses Greek continuation hyphens when Greek melismata are enabled', () => {
    const pageSetup = getMockPageSetup();

    const note = new NoteElement();
    note.isHyphen = true;
    note.isMelisma = true;
    note.lyrics = '';

    expect(LayoutService.mayShowLeadingLyricHyphen(note, pageSetup, true)).toBe(
      false,
    );
  });

  it('allows non-Greek hyphens', () => {
    const pageSetup = getMockPageSetup();

    const note = new NoteElement();
    note.isHyphen = true;
    note.lyrics = 'test';

    expect(LayoutService.mayShowLeadingLyricHyphen(note, pageSetup)).toBe(true);
  });

  it('allows Greek hyphens when Greek melismata are disabled', () => {
    const pageSetup = getMockPageSetup();
    pageSetup.disableGreekMelismata = true;

    const note = new NoteElement();
    note.isHyphen = true;
    note.lyrics = 'τω';

    expect(LayoutService.mayShowLeadingLyricHyphen(note, pageSetup)).toBe(true);
  });

  it('does not allow non-hyphen notes', () => {
    const pageSetup = getMockPageSetup();

    const note = new NoteElement();
    note.isHyphen = false;
    note.lyrics = 'τω';

    expect(LayoutService.mayShowLeadingLyricHyphen(note, pageSetup)).toBe(
      false,
    );
  });

  it('allows non-Greek continuation hyphens outside active Greek melismas', () => {
    const pageSetup = getMockPageSetup();

    const note = new NoteElement();
    note.isHyphen = true;
    note.isMelisma = true;
    note.lyrics = '';

    expect(
      LayoutService.mayShowLeadingLyricHyphen(note, pageSetup, false),
    ).toBe(true);
  });

  it('allows Greek continuation hyphens when Greek melismata are disabled', () => {
    const pageSetup = getMockPageSetup();
    pageSetup.disableGreekMelismata = true;

    const note = new NoteElement();
    note.isHyphen = true;
    note.isMelisma = true;
    note.lyrics = '';

    expect(LayoutService.mayShowLeadingLyricHyphen(note, pageSetup, true)).toBe(
      true,
    );
  });
});

describe('Greek melisma collision geometry', () => {
  it('suppresses a vowel overlapping a left-aligned starting syllable', () => {
    const start = new NoteElement();
    start.alignLeft = true;
    start.neumeWidth = 20;
    start.lyricsWidth = 40;

    const continuation = new NoteElement();
    continuation.x = 38;
    continuation.neumeWidth = 10;

    const previousEnd =
      start.x + LayoutService['getLyricTextRight'](start, false);
    expect(previousEnd).toBe(40);
    expect(
      LayoutService['getGreekMelismaTextEnd'](
        continuation,
        10,
        previousEnd,
        Infinity,
        4,
      ),
    ).toBeNull();
  });

  it('uses the full offset for a left-aligned syllable with a vareia', () => {
    const start = new NoteElement();
    start.alignLeft = true;
    start.x = 100;
    start.neumeWidth = 30;
    start.lyricsWidth = 40;
    start.lyricsHorizontalOffset = 10;

    expect(start.x + LayoutService['getLyricTextRight'](start, false)).toBe(
      150,
    );
  });

  it('retains the centered starting syllable geometry', () => {
    const start = new NoteElement();
    start.x = 100;
    start.neumeWidth = 30;
    start.lyricsWidth = 20;
    start.lyricsHorizontalOffset = 10;

    expect(start.x + LayoutService['getLyricTextRight'](start, false)).toBe(
      130,
    );
  });

  it('requires clearance from the previous visible repetition', () => {
    const first = new NoteElement();
    first.x = 40;
    first.neumeWidth = 10;
    const firstEnd = LayoutService['getGreekMelismaTextEnd'](
      first,
      20,
      30,
      Infinity,
      4,
    );
    expect(firstEnd).toBe(55);

    const second = new NoteElement();
    second.x = 58;
    second.neumeWidth = 10;
    expect(
      LayoutService['getGreekMelismaTextEnd'](
        second,
        20,
        firstEnd,
        Infinity,
        4,
      ),
    ).toBeNull();

    // A hidden repetition does not move the last visible text's boundary.
    second.x = 64;
    expect(
      LayoutService['getGreekMelismaTextEnd'](
        second,
        20,
        firstEnd,
        Infinity,
        4,
      ),
    ).toBe(79);
  });

  it('requires clearance before a following real syllable at a line start', () => {
    const continuation = new NoteElement();
    continuation.neumeWidth = 10;

    expect(
      LayoutService['getGreekMelismaTextEnd'](continuation, 20, null, 18, 4),
    ).toBeNull();
    expect(
      LayoutService['getGreekMelismaTextEnd'](continuation, 20, null, 19, 4),
    ).toBe(15);
  });

  it('includes a continuation offset when accepting exact clearance', () => {
    const continuation = new NoteElement();
    continuation.x = 40;
    continuation.neumeWidth = 10;
    continuation.lyricsHorizontalOffset = 10;

    expect(
      LayoutService['getGreekMelismaTextEnd'](continuation, 20, 36, 64, 4),
    ).toBe(60);
  });

  it('finds the following real lyric through inline elements', () => {
    const continuation = new NoteElement();
    const next = new NoteElement();
    next.x = 100;
    next.neumeWidth = 20;
    next.lyricsWidth = 40;
    next.lyricsHorizontalOffset = 10;
    const line = getLine(continuation, getInlineTextBox(), next);

    expect(
      LayoutService['getFollowingLyricStarts'](line).get(continuation),
    ).toBe(95);
    next.alignLeft = true;
    expect(
      LayoutService['getFollowingLyricStarts'](line).get(continuation),
    ).toBe(110);
  });

  it('does not carry following lyric bounds across block elements', () => {
    const continuation = new NoteElement();
    const next = new NoteElement();
    next.lyricsWidth = 40;
    const line = getLine(continuation, new TextBoxElement(), next);

    expect(
      LayoutService['getFollowingLyricStarts'](line).get(continuation),
    ).toBe(Infinity);
    expect(
      LayoutService['getFollowingLyricStarts'](getLine(continuation)).get(
        continuation,
      ),
    ).toBe(Infinity);
  });
});

describe('Greek apostrophos-hyporoe pairs', () => {
  function setup() {
    const setup = new PageSetup();
    setup.leftMargin = 0;
    setup.rightMargin = 0;
    setup.lyricsMinimumSpacing = 4;
    const start = new NoteElement();
    Object.assign(start, {
      x: 100,
      neumeWidth: 20,
      lyrics: 'ρου',
      lyricsWidth: 20,
      isMelismaStart: true,
      isMelisma: true,
    });
    const first = new NoteElement();
    Object.assign(first, {
      x: 130,
      neumeWidth: 10,
      isMelisma: true,
      quantitativeNeume: QuantitativeNeume.Apostrophos,
    });
    const apostrophos = new NoteElement();
    Object.assign(apostrophos, {
      x: 150,
      neumeWidth: 10,
      isMelisma: true,
      quantitativeNeume: QuantitativeNeume.Apostrophos,
    });
    const hyporoe = new NoteElement();
    Object.assign(hyporoe, {
      x: 164,
      neumeWidth: 10,
      isMelisma: true,
      quantitativeNeume: QuantitativeNeume.Hyporoe,
      gorgonNeume: GorgonNeume.Gorgon_Top,
    });
    const next = new NoteElement();
    Object.assign(next, {
      x: 188,
      neumeWidth: 10,
      lyrics: 'με',
      lyricsWidth: 10,
    });
    const line = getLine(start, first, apostrophos, hyporoe, next);
    const repetitions = new Map(
      [first, apostrophos, hyporoe].map(
        (note) => [note, { text: 'ου', width: 12 }] as const,
      ),
    );
    return {
      setup,
      start,
      first,
      apostrophos,
      hyporoe,
      next,
      line,
      repetitions,
    };
  }

  it('centers ου on apostrophos-hyporoe, not the preceding two apostrophos signs', () => {
    const data = setup();
    const texts = LayoutService['layoutGreekMelismaTextOnLine'](
      data.line,
      data.setup,
      new Map(),
      data.repetitions,
      resolvePageMargins(data.setup, 1),
    );
    expect(texts.get(data.first)).toBe('ου');
    expect(texts.get(data.apostrophos)).toBe('ου');
    expect(texts.get(data.hyporoe)).toBe('');
    expect(data.first.lyricsHorizontalOffset).toBe(0);
    const left =
      data.apostrophos.x +
      (data.apostrophos.neumeWidth +
        data.apostrophos.lyricsHorizontalOffset -
        12) /
        2;
    expect(left).toBe(156);
  });

  it('centers a starting syllable on the pair even when a second vowel fits', () => {
    const data = setup();
    data.apostrophos.lyrics = 'τη';
    data.apostrophos.lyricsWidth = 10;
    data.apostrophos.isMelismaStart = true;
    data.line.elements = [data.apostrophos, data.hyporoe, data.next];
    const texts = LayoutService['layoutGreekMelismaTextOnLine'](
      data.line,
      data.setup,
      new Map(),
      data.repetitions,
      resolvePageMargins(data.setup, 1),
    );
    expect(texts.get(data.hyporoe)).toBe('');
    expect(
      data.apostrophos.x + LayoutService['getLyricTextLeft'](data.apostrophos),
    ).toBe(157);
  });

  it.each([false, true])(
    'centers a complete consonant-ending lyric without splitting it (isHyphen=%s)',
    (isHyphen) => {
      const data = setup();
      Object.assign(data.apostrophos, {
        lyrics: 'μην',
        lyricsWidth: 30,
        isMelismaStart: true,
        isHyphen,
      });
      data.hyporoe.isHyphen = isHyphen;
      data.line.elements = [data.apostrophos, data.hyporoe, data.next];
      const pairs = LayoutService['prepareGreekMelismaPairs'](
        data.line.elements,
        data.setup,
        new Map(),
      );
      expect(pairs.get(data.apostrophos)).toBe(data.hyporoe);
      expect(
        LayoutService['getMelismaBreakConstraint'](
          data.apostrophos,
          data.hyporoe,
          false,
          pairs.has(data.apostrophos),
        ).cost,
      ).toBe(MAX_COST);
      const texts = LayoutService['layoutGreekMelismaTextOnLine'](
        data.line,
        data.setup,
        new Map(),
        data.repetitions,
        resolvePageMargins(data.setup, 1),
      );
      expect(texts.get(data.hyporoe)).toBe('');
      expect(
        data.apostrophos.x +
          LayoutService['getLyricTextLeft'](data.apostrophos),
      ).toBe(147);
      expect(data.apostrophos.lyrics).toBe('μην');
      expect(data.hyporoe.lyrics).toBe('');
    },
  );

  it('keeps separately entered opening and closing fragments separate', () => {
    const data = setup();
    Object.assign(data.apostrophos, {
      lyrics: 'μη',
      lyricsWidth: 10,
      isMelismaStart: true,
      isHyphen: true,
    });
    Object.assign(data.hyporoe, {
      lyrics: 'ην',
      lyricsWidth: 10,
      isMelisma: false,
    });
    data.line.elements = [data.apostrophos, data.hyporoe, data.next];
    expect(
      LayoutService['getGreekMelismaPairs'](data.line.elements, data.setup)
        .size,
    ).toBe(0);
    LayoutService['layoutGreekMelismaTextOnLine'](
      data.line,
      data.setup,
      new Map(),
      new Map(),
      resolvePageMargins(data.setup, 1),
    );
    expect(data.apostrophos.lyrics).toBe('μη');
    expect(data.hyporoe.lyrics).toBe('ην');
    expect(data.apostrophos.lyricsHorizontalOffset).toBe(0);
    expect(data.hyporoe.lyricsHorizontalOffset).toBe(0);
  });

  it('keeps a drop-cap syllable in place during both pair layout phases', () => {
    const data = setup();
    const dropCap = new DropCapElement();
    dropCap.content = 'Κ';
    data.apostrophos.lyrics = 'υ';
    data.apostrophos.lyricsWidth = 10;
    data.apostrophos.isMelismaStart = true;
    data.line.elements = [dropCap, data.apostrophos, data.hyporoe];

    // Without the drop-cap exclusion, Phase 1 would shift υ by seven pixels.
    const centered = LayoutService['getGreekMelismaPairTextBounds'](
      data.apostrophos,
      data.hyporoe,
      0,
      14,
      10,
      data.setup,
      new Map(),
    );
    expect(centered.left).toBe(7);
    const pairs = LayoutService['prepareGreekMelismaPairs'](
      data.line.elements,
      data.setup,
      new Map(),
    );
    expect(pairs.get(data.apostrophos)).toBe(data.hyporoe);
    expect(data.apostrophos.alignLeft).toBe(false);
    expect(data.apostrophos.lyricsHorizontalOffset).toBe(0);

    LayoutService['layoutGreekMelismaTextOnLine'](
      data.line,
      data.setup,
      new Map(),
      data.repetitions,
      resolvePageMargins(data.setup, 1),
    );
    expect(data.apostrophos.alignLeft).toBe(false);
    expect(data.apostrophos.lyricsHorizontalOffset).toBe(0);
  });

  it('does not extend the pair to further omitted repetitions', () => {
    const data = setup();
    const omitted = new NoteElement();
    Object.assign(omitted, { x: 170, neumeWidth: 4, isMelisma: true });
    data.line.elements.splice(4, 0, omitted);
    data.repetitions.set(omitted, { text: 'ου', width: 12 });
    const texts = LayoutService['layoutGreekMelismaTextOnLine'](
      data.line,
      data.setup,
      new Map(),
      data.repetitions,
      resolvePageMargins(data.setup, 1),
    );
    expect(texts.get(omitted)).toBe('');
    expect(data.apostrophos.lyricsHorizontalOffset).toBe(14);
  });

  it('prohibits an automatic line break inside the pair', () => {
    const data = setup();
    const pairs = LayoutService['getGreekMelismaPairs'](
      data.line.elements,
      data.setup,
    );
    const constraint = LayoutService['getMelismaBreakConstraint'](
      data.apostrophos,
      data.hyporoe,
      false,
      pairs.has(data.apostrophos),
    );
    expect(constraint.cost).toBe(MAX_COST);
    const items: InputItem[] = [
      { type: 'box', width: 20 },
      glueItem(0, 100, 0),
      { type: 'box', width: 20 },
      penaltyItem(constraint.cost),
      glueItem(0, 0, 0),
      { type: 'box', width: 20 },
      glueItem(0, 100, 0),
      { type: 'box', width: 20 },
      glueItem(0, 100, 0),
      forcedBreak(),
    ];
    const breaks = breakLines(items, 40);
    expect(breaks).not.toContain(3);
    const positions = positionItems(items, 40, breaks);
    expect(positions.find((position) => position.item === 2)!.line).toBe(
      positions.find((position) => position.item === 5)!.line,
    );
    expect(positions.find((position) => position.item === 7)!.line).not.toBe(
      positions.find((position) => position.item === 2)!.line,
    );
  });

  it.each(['lineBreak', 'pageBreak'] as const)('honors explicit %s', (flag) => {
    const data = setup();
    data.apostrophos[flag] = true;
    expect(
      LayoutService['getGreekMelismaPairs'](data.line.elements, data.setup)
        .size,
    ).toBe(0);
  });

  it('preserves explicit lyrics on the hyporoe', () => {
    const data = setup();
    data.hyporoe.lyrics = 'με';
    data.hyporoe.lyricsWidth = 10;
    expect(
      LayoutService['getGreekMelismaPairs'](data.line.elements, data.setup)
        .size,
    ).toBe(0);
  });

  it('does not pair across an inline element', () => {
    const data = setup();
    data.line.elements.splice(3, 0, getInlineTextBox());
    expect(
      LayoutService['getGreekMelismaPairs'](data.line.elements, data.setup)
        .size,
    ).toBe(0);
  });

  it('does not apply to an English melisma', () => {
    const data = setup();
    data.start.lyrics = 'word';
    expect(
      LayoutService['getGreekMelismaPairs'](data.line.elements, data.setup)
        .size,
    ).toBe(0);
  });

  it.each(['disableGreekMelismata', 'melkiteRtl'] as const)(
    'does not apply when %s is enabled',
    (flag) => {
      const data = setup();
      data.setup[flag] = true;
      expect(
        LayoutService['getGreekMelismaPairs'](data.line.elements, data.setup)
          .size,
      ).toBe(0);
    },
  );

  it('uses the same centered bounds for Phase 1 reservation and Phase 2 display', () => {
    const data = setup();
    const bounds = LayoutService['getGreekMelismaPairTextBounds'](
      data.apostrophos,
      data.hyporoe,
      150,
      164,
      12,
      data.setup,
      new Map(),
    );
    expect(bounds).toEqual({ left: 156, right: 168 });
    expect(
      LayoutService['getGreekMelismaBoundaryMinimumWidth'](
        bounds.right,
        data.next,
        174,
        4,
        0,
      ),
    ).toBe(-2);
  });
});

describe('Greek melisma syllable-boundary spacing', () => {
  const standardGlue: Glue = { type: 'glue', width: 0, stretch: 2, shrink: 2 };

  it.each([
    ['γλω', 'ω', 'σσα', true],
    ['κα', 'α', 'λλει', false],
    ['σμε', 'ε', 'νων', false],
  ] as const)(
    'keeps the final %s repetition before %s / %s visible',
    (lyric, vowel, followingLyric, followingStartsMelisma) => {
      const start = new NoteElement();
      Object.assign(start, {
        x: 100,
        neumeWidth: 10,
        lyrics: lyric,
        lyricsWidth: 20,
        alignLeft: true,
        isMelisma: true,
        isMelismaStart: true,
      });
      const tail = new NoteElement();
      Object.assign(tail, { x: 999, neumeWidth: 10, isMelisma: true });
      const next = new NoteElement();
      Object.assign(next, {
        neumeWidth: 10,
        lyrics: followingLyric,
        lyricsWidth: 20,
        alignLeft: followingStartsMelisma,
        isMelismaStart: followingStartsMelisma,
        isMelisma: followingStartsMelisma,
      });

      // Phase 1 uses its current cursor, not coordinates from a prior layout.
      const end = LayoutService['getGreekMelismaTextEnd'](
        tail,
        12,
        120,
        Infinity,
        4,
        140,
      );
      expect(end).toBe(151);
      const minimum = LayoutService['getGreekMelismaBoundaryMinimumWidth'](
        end,
        next,
        150,
        4,
        0,
      );
      expect(minimum).toBe(5);
      const glue = LayoutService['createNotePostBreakGlue'](
        standardGlue,
        5,
        minimum,
      );
      expect(glue.shrink).toBe(0);

      tail.x = 140;
      const projection = LayoutService['getLyricProjections'](
        next,
        next.alignLeft,
      ).leftProjection;
      next.x = 150 + glue.width - glue.shrink + projection;
      const setup = new PageSetup();
      setup.leftMargin = 0;
      setup.lyricsMinimumSpacing = 4;
      const line = getLine(start, tail, next);
      const texts = LayoutService['layoutGreekMelismaTextOnLine'](
        line,
        setup,
        new Map(),
        new Map([[tail, { text: vowel, width: 12 }]]),
        resolvePageMargins(setup, 1),
      );
      expect(texts.get(tail)).toBe(vowel);
      expect(start.lyricsHorizontalOffset).toBe(0);
      expect(next.x + LayoutService['getLyricTextLeft'](next) - end!).toBe(4);
    },
  );

  it('reserves clearance for every generated vowel, including one initially crowded by the starting syllable', () => {
    const setup = new PageSetup();
    setup.leftMargin = 0;
    setup.rightMargin = 0;
    setup.lyricsMinimumSpacing = 4;
    const start = new NoteElement();
    Object.assign(start, {
      x: 100,
      neumeWidth: 10,
      lyrics: 'σου',
      lyricsWidth: 22,
      alignLeft: true,
      isMelisma: true,
      isMelismaStart: true,
    });
    const notes = Array.from({ length: 7 }, () => {
      const note = new NoteElement();
      Object.assign(note, {
        neumeWidth: 10,
        isMelisma: true,
        quantitativeNeume: QuantitativeNeume.Apostrophos,
      });
      return note;
    });
    const following = new NoteElement();
    Object.assign(following, { neumeWidth: 10, lyrics: 'με', lyricsWidth: 14 });
    let previous = start;
    let previousEnd = 122;
    for (const note of notes) {
      const bounds = LayoutService['getGreekRepetitionBounds'](
        note,
        undefined,
        12,
        setup,
        new Map(),
      );
      const minimum = LayoutService['getGreekMelismaBoundaryMinimumWidth'](
        previousEnd,
        note,
        previous.x + previous.neumeWidth,
        4,
        0,
        bounds.left,
      )!;
      const glue = LayoutService['createNotePostBreakGlue'](
        standardGlue,
        Math.max(0, minimum),
        minimum,
      );
      // Even maximum permitted shrink must leave every vowel visible.
      note.x =
        previous.x +
        previous.neumeWidth +
        glue.width -
        glue.shrink +
        Math.max(0, -bounds.left);
      expect(note.x + bounds.left - previousEnd).toBeCloseTo(4);
      previousEnd = note.x + bounds.right;
      previous = note;
    }
    const minimum = LayoutService['getGreekMelismaBoundaryMinimumWidth'](
      previousEnd,
      following,
      previous.x + previous.neumeWidth,
      4,
      0,
    )!;
    following.x =
      previous.x +
      previous.neumeWidth +
      minimum +
      LayoutService['getLyricProjections'](following, false).leftProjection;
    const texts = LayoutService['layoutGreekMelismaTextOnLine'](
      getLine(start, ...notes, following),
      setup,
      new Map(),
      new Map(notes.map((note) => [note, { text: 'ου', width: 12 }])),
      resolvePageMargins(setup, 1),
    );
    expect([...texts.values()]).toEqual(Array(7).fill('ου'));
    expect(
      following.x + LayoutService['getLyricTextLeft'](following) - previousEnd,
    ).toBeCloseTo(4);
    expect(notes.every((note) => note.lyricsHorizontalOffset === 0)).toBe(true);
  });

  it('reserves incoming clearance for the single text of an apostrophos-hyporoe pair', () => {
    const setup = new PageSetup();
    const apostrophos = new NoteElement();
    const hyporoe = new NoteElement();
    Object.assign(apostrophos, {
      neumeWidth: 10,
      quantitativeNeume: QuantitativeNeume.Apostrophos,
    });
    Object.assign(hyporoe, {
      neumeWidth: 10,
      quantitativeNeume: QuantitativeNeume.Hyporoe,
    });
    const bounds = LayoutService['getGreekRepetitionBounds'](
      apostrophos,
      hyporoe,
      12,
      setup,
      new Map(),
    );
    const minimum = LayoutService['getGreekMelismaBoundaryMinimumWidth'](
      130,
      apostrophos,
      120,
      4,
      0,
      bounds.left,
    )!;
    const x = 120 + minimum + Math.max(0, -bounds.left);
    expect(x + bounds.left - 130).toBeCloseTo(4);
    expect(bounds.right - bounds.left).toBe(12);
  });

  it('does not reserve vowel clearance without generated geometry or at score end', () => {
    const next = new NoteElement();
    next.isMelisma = true;
    expect(
      LayoutService['getGreekMelismaBoundaryMinimumWidth'](
        151,
        next,
        150,
        4,
        0,
      ),
    ).toBeNull();
    expect(
      LayoutService['getGreekMelismaBoundaryMinimumWidth'](
        151,
        null,
        150,
        4,
        0,
      ),
    ).toBeNull();
  });

  it('counts existing fixed spacing toward the required clearance', () => {
    const next = new NoteElement();
    next.neumeWidth = 10;
    next.lyricsWidth = 20;
    next.alignLeft = true;
    expect(
      LayoutService['getGreekMelismaBoundaryMinimumWidth'](
        151,
        next,
        150,
        4,
        3,
      ),
    ).toBe(2);
    expect(
      LayoutService['getGreekMelismaBoundaryMinimumWidth'](
        151,
        next,
        150,
        4,
        -3,
      ),
    ).toBe(8);
  });

  it('allows shrink only in excess of the vowel clearance', () => {
    const glue = LayoutService['createNotePostBreakGlue'](standardGlue, 6, 5);
    expect(glue.width - glue.shrink).toBe(5);
    expect(glue.stretch).toBe(2);
    expect(
      LayoutService['createNotePostBreakGlue'](standardGlue, 6, null).shrink,
    ).toBe(2);
  });

  it('accepts exact fractional clearance despite floating-point rounding', () => {
    const tail = new NoteElement();
    tail.x = 144.3;
    tail.neumeWidth = 10;
    expect(
      LayoutService['getGreekMelismaTextEnd'](tail, 10, null, 159.1, 4.8),
    ).toBeCloseTo(154.3);
  });
});

describe('Greek melisma starts centered on their own note', () => {
  function setup(lyrics = 'ρρε') {
    const start = new NoteElement();
    Object.assign(start, {
      lyrics,
      lyricsWidth: 24,
      neumeWidth: 10,
      quantitativeNeume: QuantitativeNeume.Hyporoe,
      isMelisma: true,
      isMelismaStart: true,
    });
    const continuation = new NoteElement();
    continuation.isMelisma = true;
    const pageSetup = new PageSetup();
    const align = (previous: ScoreElement | null = null) => {
      start.alignLeft = LayoutService['shouldAlignLeft'](
        start,
        continuation,
        pageSetup,
        previous,
      );
    };
    return { start, continuation, pageSetup, align };
  }

  it('centers ρρε on the hyporoe and reserves both lyric projections', () => {
    const data = setup();
    data.align();
    expect(data.start.alignLeft).toBe(false);
    expect(LayoutService['getLyricTextLeft'](data.start)).toBe(-7);
    expect(LayoutService['getLyricTextRight'](data.start, false)).toBe(17);
    expect(LayoutService['getLyricProjections'](data.start, false)).toEqual({
      leftProjection: 7,
      rightProjection: 7,
    });
  });

  it('centers the syllable without centering its punctuation', () => {
    const data = setup('ρρε,');
    data.start.lyricsWidth = 28;
    data.start.lyricsTrailingPunctuationWidth = 4;
    data.align();
    LayoutService['applyPunctuationHorizontalOffset'](
      data.start,
      data.pageSetup,
    );
    expect(LayoutService['getLyricTextLeft'](data.start)).toBe(-7);
    expect(LayoutService['getLyricTextRight'](data.start, false)).toBe(21);
  });

  it('preserves the existing drop-cap syllable alignment', () => {
    const data = setup();
    data.align(new DropCapElement());
    expect(data.start.alignLeft).toBe(true);
  });

  it.each(['disableGreekMelismata', 'melkiteRtl'] as const)(
    'preserves existing alignment when %s is enabled',
    (option) => {
      const data = setup();
      data.pageSetup[option] = true;
      data.align();
      expect(data.start.alignLeft).toBe(true);
    },
  );

  it('preserves the English melisma alignment decision', () => {
    const data = setup('word');
    data.align();
    expect(data.start.alignLeft).toBe(true);
  });

  it('allows the shared apostrophos-hyporoe rule to override single-note centering', () => {
    const data = setup('μην');
    data.start.quantitativeNeume = QuantitativeNeume.Apostrophos;
    data.continuation.quantitativeNeume = QuantitativeNeume.Hyporoe;
    data.continuation.neumeWidth = 10;
    data.align();
    const pairs = LayoutService['prepareGreekMelismaPairs'](
      [data.start, data.continuation],
      data.pageSetup,
      new Map(),
    );
    expect(pairs.get(data.start)).toBe(data.continuation);
    expect(data.start.alignLeft).toBe(true);
    const bounds = LayoutService['getGreekMelismaPairTextBounds'](
      data.start,
      data.continuation,
      0,
      10 +
        LayoutService['getMelismaContinuationBoundaryWidth'](
          data.start,
          data.continuation,
          data.pageSetup,
          new Map(),
        ),
      24,
      data.pageSetup,
      new Map(),
    );
    expect(data.start.lyricsHorizontalOffset).toBe(bounds.left);
  });
});

describe('Greek melisma placement without general span centering', () => {
  function setup(lyricWidth = 20) {
    const start = new NoteElement();
    start.x = 100;
    start.neumeWidth = 10;
    start.lyrics = 'στη';
    start.lyricsWidth = lyricWidth;
    start.isMelisma = true;
    start.isMelismaStart = true;
    start.alignLeft = true;
    start.quantitativeNeume = QuantitativeNeume.Apostrophos;

    const continuation = new NoteElement();
    continuation.x = 114;
    continuation.neumeWidth = 10;
    continuation.isMelisma = true;
    continuation.quantitativeNeume = QuantitativeNeume.Apostrophos;

    const pageSetup = new PageSetup();
    pageSetup.leftMargin = 0;
    pageSetup.rightMargin = 0;
    pageSetup.lyricsMinimumSpacing = 4;
    const line = getLine(start, continuation);
    const widths = new Map([[continuation, { text: 'η', width: 6 }]]);
    const bars = new Map<MeasureBar, number>();
    return { start, continuation, pageSetup, line, widths, bars };
  }

  function layout(data: ReturnType<typeof setup>, physicalPageNumber = 1) {
    return LayoutService['layoutGreekMelismaTextOnLine'](
      data.line,
      data.pageSetup,
      data.bars,
      data.widths,
      resolvePageMargins(data.pageSetup, physicalPageNumber),
    );
  }

  it.each([
    { facing: false, page: 1, right: 160 },
    { facing: true, page: 1, right: 160 },
    { facing: true, page: 2, right: 180 },
  ])(
    'keeps generated vowels within the right margin (facing=$facing, page=$page)',
    ({ facing, page, right }) => {
      const data = setup();
      data.pageSetup.pageWidth = 200;
      data.pageSetup.leftMargin = 20;
      data.pageSetup.rightMargin = 40;
      data.pageSetup.facingPages = facing;
      data.widths.set(data.continuation, { text: 'ου', width: 12 });
      data.continuation.x = right - 11;

      // A vowel ending exactly at the margin remains visible; no extra
      // lyric clearance is required beyond the page's content boundary.
      expect(layout(data, page).get(data.continuation)).toBe('ου');
      data.continuation.x += 0.1;
      expect(layout(data, page).get(data.continuation)).toBe('');
      expect(data.continuation.lyricsHorizontalOffset).toBe(0);
    },
  );

  it('keeps a line-initial generated vowel inside the left margin and indentation', () => {
    const data = setup();
    data.line.elements = [data.continuation];
    data.line.indentation = 100;
    data.widths.set(data.continuation, { text: 'ου', width: 12 });
    data.continuation.x = 100;
    expect(layout(data).get(data.continuation)).toBe('');
    data.continuation.x = 101;
    expect(layout(data).get(data.continuation)).toBe('ου');
  });

  it.each(['μου', 'σσα'])(
    'keeps %s on its original neume when a vowel is omitted',
    (lyric) => {
      const data = setup();
      data.start.lyrics = lyric;
      const texts = layout(data);
      expect(texts.get(data.continuation)).toBe('');
      expect(data.start.alignLeft).toBe(true);
      expect(data.start.lyricsHorizontalOffset).toBe(0);
      expect(data.start.x + LayoutService['getLyricTextLeft'](data.start)).toBe(
        100,
      );
    },
  );

  it('preserves an initially centered syllable when its continuation is omitted', () => {
    const data = setup(6);
    data.start.alignLeft = false;
    data.widths.set(data.continuation, { text: 'η', width: 12 });
    const next = new NoteElement();
    Object.assign(next, {
      x: 132,
      neumeWidth: 10,
      lyricsWidth: 20,
      lyrics: 'σας',
    });
    data.line.elements.push(next);
    const texts = layout(data);
    expect(texts.get(data.continuation)).toBe('');
    expect(data.start.alignLeft).toBe(false);
    expect(data.start.lyricsHorizontalOffset).toBe(0);
    expect(data.start.x + LayoutService['getLyricTextLeft'](data.start)).toBe(
      102,
    );
  });

  it('keeps a surviving vowel on its original neume when the next repetition is omitted', () => {
    const data = setup();
    data.continuation.x = 140;
    data.widths.set(data.continuation, { text: 'ο', width: 12 });
    const omitted = new NoteElement();
    Object.assign(omitted, { x: 152, neumeWidth: 10, isMelisma: true });
    const next = new NoteElement();
    Object.assign(next, { x: 180, neumeWidth: 10, isMelisma: true });
    data.line.elements.push(omitted, next);
    data.widths.set(omitted, { text: 'ο', width: 12 });
    data.widths.set(next, { text: 'ο', width: 12 });
    const texts = layout(data);
    expect([...texts.values()]).toEqual(['ο', '', 'ο']);
    expect(data.continuation.lyricsHorizontalOffset).toBe(0);
    expect(next.lyricsHorizontalOffset).toBe(0);
    expect(data.line.elements.map((note) => note.x)).toEqual([
      100, 140, 152, 180,
    ]);
  });

  it('does not apply when Greek melismata are disabled', () => {
    const data = setup();
    data.pageSetup.disableGreekMelismata = true;
    const page = new Page();
    page.lines = [data.line];
    expect(
      LayoutService['layoutGreekMelismaText']([page], data.pageSetup, data.bars)
        .size,
    ).toBe(0);
    expect(data.start.alignLeft).toBe(true);
  });

  it('preserves Greek vowel generation in RTL scores', () => {
    const data = setup();
    data.pageSetup.melkiteRtl = true;
    data.continuation.x = 140;
    const texts = layout(data);
    expect(texts.get(data.continuation)).toBe('η');
    expect(data.start.alignLeft).toBe(true);
  });
});

function getInlineTextBox() {
  const inlineTextBox = new TextBoxElement();
  inlineTextBox.inline = true;
  return inlineTextBox;
}

function getLine(...elements: ScoreElement[]) {
  const line = new Line();
  line.elements = elements;
  return line;
}

function elementBox(element: ScoreElement): Box & { element: ScoreElement } {
  return { type: 'box', width: 10, element };
}

function penaltyItem(cost: number): Penalty {
  return { type: 'penalty', cost, width: 0, flagged: false };
}

function glueItem(width: number, stretch: number, shrink: number): InputItem {
  return { type: 'glue', width, stretch, shrink };
}

function getRuntPenaltyItems(
  noteCount: number,
  terminalElement?: ScoreElement,
  elementBeforeLastNote?: ScoreElement,
) {
  const items: InputItem[] = [];
  const notes: NoteElement[] = [];
  const breakPenalties: Penalty[] = [];
  // The martyria's own breakpoint, when a terminal element is present. It is
  // not preceded by a note box, so applyRuntPenalty never reaches it.
  let terminalBreakPenalty: Penalty | null = null;

  for (let i = 0; i < noteCount; i++) {
    if (elementBeforeLastNote != null && i === noteCount - 1) {
      // A tempo or inline text box between two notes: a box followed by
      // standard glue, contributing no penalty of its own.
      items.push(elementBox(elementBeforeLastNote), glueItem(5, 5, 5));
    }

    const note = new NoteElement();
    notes.push(note);
    items.push(elementBox(note));

    // Break opportunity after the neume: an unlabeled penalty immediately
    // after the box, then the post-break glue.
    const penalty = penaltyItem(0);
    breakPenalties.push(penalty);
    items.push(penalty, glueItem(5, 5, 5));
  }

  if (terminalElement != null) {
    // addProtectedBreakpointEncoding: the break must occur at the penalty
    // rather than before the pre-break glue, so the post-break glue is
    // skipped on the next line.
    terminalBreakPenalty = penaltyItem(0);
    items.push(
      elementBox(terminalElement),
      penaltyItem(MAX_COST),
      glueItem(0, 0, 0),
      terminalBreakPenalty,
      glueItem(5, 5, 5),
    );
  }

  // removeGlue strips the paragraph's trailing glue before the finishing glue
  // is applied.
  while (items[items.length - 1].type === 'glue') {
    items.pop();
  }

  // The paragraph terminator that endParagraph appends before the penalties
  // are applied: prevent-break, finishing glue, forced break.
  items.push(
    penaltyItem(MAX_COST),
    glueItem(0, MAX_COST, 0),
    penaltyItem(-MAX_COST),
  );

  return { items, notes, breakPenalties, terminalBreakPenalty };
}

function getMockPageSetup() {
  const pageSetup = new PageSetup();
  pageSetup.neumeDefaultFontFamily = 'MockFont';
  return pageSetup;
}

describe('a line break after an inline martyria', () => {
  function lines(martyria: MartyriaElement, note: NoteElement) {
    const previous = new Line();
    previous.elements = [new NoteElement(), martyria];
    const line = new Line();
    line.elements = [note];
    return { previous, line };
  }

  it('draws the end-of-line glyph of the next bar after the martyria', () => {
    const martyria = new MartyriaElement();
    const note = new NoteElement();
    note.measureBarLeft = MeasureBar.MeasureBarDouble;
    note.lineBreakBarEnd = MeasureBar.MeasureBarTop;
    const { previous, line } = lines(martyria, note);

    LayoutService['transferLineStartBar'](previous, line);

    expect(martyria.computedMeasureBarRight).toBe(MeasureBar.MeasureBarTop);
    expect(martyria.drawnMeasureBarRight).toBe(MeasureBar.MeasureBarTop);

    // Where bars are drawn only at the start of a line, nothing is added.
    note.lineBreakBarEnd = null;
    LayoutService['transferLineStartBar'](previous, line);

    expect(martyria.drawnMeasureBarRight).toBeNull();
  });

  it('leaves the bar to the next line after a right-aligned martyria', () => {
    const martyria = new MartyriaElement();
    martyria.alignRight = true;
    const note = new NoteElement();
    note.measureBarLeft = MeasureBar.MeasureBarDouble;
    note.lineBreakBarEnd = MeasureBar.MeasureBarTop;
    const { previous, line } = lines(martyria, note);

    LayoutService['transferLineStartBar'](previous, line);

    expect(martyria.drawnMeasureBarRight).toBeNull();
  });

  it('hides a bar above it when bars at a break start the next line only', () => {
    const martyria = new MartyriaElement();
    martyria.measureBarLeft = MeasureBar.MeasureBarShortDouble;
    martyria.lineBreakBarStart = MeasureBar.MeasureBarShortDouble;
    const note = new NoteElement();
    // Phase 2 moved the bar to the start of the next line.
    note.computedMeasureBarLeft = MeasureBar.MeasureBarShortDouble;
    const { previous, line } = lines(martyria, note);

    LayoutService['transferLineStartBar'](previous, line);

    expect(martyria.measureBarLeft).toBe(MeasureBar.MeasureBarShortDoubleAbove);
    expect(martyria.drawnMeasureBarLeft).toBeNull();

    // Drawn at the end of the line too, it stays above the martyria.
    martyria.lineBreakBarEnd = MeasureBar.MeasureBarShortDouble;
    LayoutService['transferLineStartBar'](previous, line);

    expect(martyria.drawnMeasureBarLeft).toBe(
      MeasureBar.MeasureBarShortDoubleAbove,
    );
  });
});

describe('the bar after an inline martyria that ends a line', () => {
  // The glyphs a line break draws, per Bar at a line break, as the bar slots
  // set them on the element that opens the next line.
  const styles = {
    end: { end: MeasureBar.MeasureBarTop, start: null },
    both: {
      end: MeasureBar.MeasureBarTop,
      start: MeasureBar.MeasureBarShortDouble,
    },
    start: { end: null, start: MeasureBar.MeasureBarShortDouble },
  } as const;
  type Style = keyof typeof styles;

  function opening(
    kind: 'neume' | 'above martyria' | 'full-height martyria',
    style: Style,
  ) {
    const element =
      kind === 'neume' ? new NoteElement() : new MartyriaElement();
    element.measureBarLeft =
      kind === 'full-height martyria'
        ? MeasureBar.MeasureBarDouble
        : MeasureBar.MeasureBarShortDouble;
    element.lineBreakBarEnd = styles[style].end;
    element.lineBreakBarStart = styles[style].start;
    return element;
  }

  const moved = (martyria: MartyriaElement, first: ScoreElement | null) =>
    LayoutService['getMovedLineEndBar'](martyria, first);

  it('is drawn where the opening element can drop its copy', () => {
    const expected: Record<
      Style,
      Record<Parameters<typeof opening>[0], MeasureBar | null>
    > = {
      end: {
        neume: MeasureBar.MeasureBarTop,
        'above martyria': MeasureBar.MeasureBarTop,
        // A full-height bar stays at the start of the next line alone.
        'full-height martyria': null,
      },
      both: {
        neume: MeasureBar.MeasureBarTop,
        'above martyria': MeasureBar.MeasureBarTop,
        'full-height martyria': MeasureBar.MeasureBarTop,
      },
      start: {
        neume: null,
        'above martyria': null,
        'full-height martyria': null,
      },
    };

    for (const style of Object.keys(styles) as Style[]) {
      for (const kind of [
        'neume',
        'above martyria',
        'full-height martyria',
      ] as const) {
        expect(
          moved(new MartyriaElement(), opening(kind, style)),
          `${style}, ${kind}`,
        ).toBe(expected[style][kind]);
      }
    }
  });

  it('gives way to the martyria own right bar', () => {
    const martyria = new MartyriaElement();
    martyria.measureBarRight = MeasureBar.MeasureBarDouble;

    for (const style of Object.keys(styles) as Style[]) {
      expect(moved(martyria, opening('neume', style))).toBeNull();
    }
  });

  it('is not drawn after a right-aligned martyria or at the score end', () => {
    const martyria = new MartyriaElement();
    expect(moved(martyria, null)).toBeNull();

    martyria.alignRight = true;
    expect(moved(martyria, opening('neume', 'both'))).toBeNull();
  });

  it('is drawn after a right-aligned martyria only from its own bar', () => {
    const martyria = new MartyriaElement();
    martyria.alignRight = true;
    const atLineEnd = (next: ScoreElement | null) =>
      LayoutService['getMartyriaLineEndBar'](martyria, next);
    expect(atLineEnd(opening('neume', 'both'))).toBeNull();

    martyria.measureBarRight = MeasureBar.MeasureBarDouble;
    for (const next of [null, opening('neume', 'both')]) {
      expect(atLineEnd(next)).toEqual({
        measureBar: MeasureBar.MeasureBarDouble,
        owned: true,
      });
    }
  });

  it('leaves the next line to the bar above, not the one before', () => {
    const transferred = (kind: Parameters<typeof opening>[0]) =>
      LayoutService['getMartyriaTransferBar'](
        opening(kind, 'both') as MartyriaElement,
      );
    expect(transferred('above martyria')).toBe(
      MeasureBar.MeasureBarShortDouble,
    );
    expect(transferred('full-height martyria')).toBeNull();
  });

  it('hides a bar before a martyria that starts a line, without its room', () => {
    const martyria = opening('full-height martyria', 'end') as MartyriaElement;
    const widths = new Map([[MeasureBar.MeasureBarDouble, 4]]);
    const hide = () =>
      LayoutService['applyMartyriaLineStartBarReduction'](martyria, widths);
    martyria.neumeWidth = 20;
    martyria.computedMeasureBarLeftLeadingSpacing = 3;

    // Phase 1 leaves the bar where another style draws it.
    martyria.computedLineStartBarReduction = 0;
    hide();
    expect(martyria.drawnMeasureBarLeft).toBe(MeasureBar.MeasureBarDouble);
    expect(martyria.neumeWidth).toBe(20);

    martyria.computedLineStartBarReduction = 7;
    // A line placed again does not lose the room twice.
    for (let pass = 0; pass < 2; pass++) {
      hide();
      expect(martyria.drawnMeasureBarLeft).toBeNull();
      expect(martyria.neumeWidth).toBe(16);
      expect(martyria.computedMeasureBarLeftLeadingSpacing).toBe(0);
    }
  });

  it('hides an opening Above bar only when the previous line drew it', () => {
    const line = (elements: ScoreElement[]) => {
      const result = new Line();
      result.elements = elements;
      return result;
    };
    const first = opening('above martyria', 'end') as MartyriaElement;
    const transfer = (previous: Line | null) => {
      LayoutService['transferLineStartBar'](previous, line([first]));
      return first.computedMeasureBarLeftAtLineStart;
    };

    expect(transfer(line([new NoteElement()]))).toBe(true);
    expect(transfer(line([new MartyriaElement()]))).toBe(true);
    // A martyria with its own right bar does not draw this one.
    const owning = new MartyriaElement();
    owning.measureBarRight = MeasureBar.MeasureBarDouble;
    expect(transfer(line([owning]))).toBe(false);
    const rightAligned = new MartyriaElement();
    rightAligned.alignRight = true;
    expect(transfer(line([rightAligned]))).toBe(false);
    expect(transfer(line([new TextBoxElement()]))).toBe(false);
    // Decided again on a reused line, and with no previous line.
    first.computedMeasureBarLeftAtLineStart = true;
    expect(transfer(null)).toBe(false);

    // Drawn at both ends, it stays.
    first.lineBreakBarStart = MeasureBar.MeasureBarShortDouble;
    expect(transfer(line([new NoteElement()]))).toBe(false);
  });
});

describe('beat number layout', () => {
  const setup = new PageSetup();
  const size = setup.neumeDefaultFontSize;
  const bars = new Map([
    [
      MeasureBar.MeasureBarTop,
      size *
        fontService.getAdvanceWidth(
          setup.neumeDefaultFontFamily,
          'barlineShortSingle',
        ),
    ],
  ]);

  // A note whose ison touches a number at its anchor.
  const touching = {
    quantitativeNeume: QuantitativeNeume.Apostrophos,
    ison: Ison.Thi,
  };

  function createNote(values: Partial<NoteElement>) {
    const note = new NoteElement();
    note.measureNumber = MeasureNumber.Four;
    Object.assign(note, values);
    return note;
  }

  // A digit about as large as in the default style.
  function place(
    note: NoteElement,
    digitWidth = size * 0.2,
    pageSetup = setup,
  ) {
    LayoutService['placeBeatNumber'](note, pageSetup, createFont(digitWidth));
  }

  function createFont(digitWidth: number) {
    return {
      css: '',
      fontVariantCaps: 'normal',
      strokeWidth: 0,
      inkBounds: new Map([
        [
          MeasureNumber.Four,
          {
            advanceWidth: digitWidth,
            fontAscent: 0,
            fontDescent: 0,
            inkAscent: size * 0.31,
            inkDescent: 0,
            inkLeft: 0,
            inkRight: digitWidth,
            inkWidth: digitWidth,
            leftOverhang: 0,
            rightOverhang: 0,
          },
        ],
      ]),
    };
  }

  const getBoxes = (note: NoteElement) =>
    LayoutService['getNoteCollisionGlyphBoxes'](note, setup, bars);

  function touchesOwnNeumes(note: NoteElement) {
    const boxes = getBoxes(note);
    const number = boxes.pop()!;
    expect(number.collisionKind).toBe('beatNumber');
    return boxes.some((box) =>
      LayoutService['noteGlyphBoxesOverlap'](number, box),
    );
  }

  it.each([
    { ison: Ison.Thi },
    { ison: Ison.Unison },
    { ison: Ison.Thi, measureBarLeft: MeasureBar.MeasureBarTop },
  ])('moves a number left of the ison of an apostrophos (%o)', (values) => {
    const note = createNote({
      quantitativeNeume: QuantitativeNeume.Apostrophos,
      ...values,
    });

    place(note);

    expect(note.computedMeasureNumberShift).toBeGreaterThan(0.2);
    expect(note.computedMeasureNumberShift).toBeLessThan(0.6);
    expect(touchesOwnNeumes(note)).toBe(false);
  });

  it('leaves a number that is clear, too large or placed by the user', () => {
    const clear = createNote({ quantitativeNeume: QuantitativeNeume.Ison });
    place(clear);
    expect(clear.computedMeasureNumberShift).toBe(0);

    const large = createNote(touching);
    place(large, size * 2);
    expect(large.computedMeasureNumberShift).toBe(0);
    expect(touchesOwnNeumes(large)).toBe(true);

    const placed = createNote({ ...touching, measureNumberOffsetX: 0.1 });
    place(placed);
    expect(touchesOwnNeumes(placed)).toBe(true);

    // It is drawn at its box.
    const boxes = getBoxes(placed);
    expect(LayoutService['getDrawnNoteBoxes'](placed, boxes, size)).toEqual(
      boxes,
    );

    // Resetting it shows where layout would put it.
    const automatic = createNote(touching);
    place(automatic);
    expect(placed.computedMeasureNumberShift).toBe(
      automatic.computedMeasureNumberShift,
    );
    expect(
      placed.computedMeasureNumberBox!.left -
        automatic.computedMeasureNumberBox!.left,
    ).toBeCloseTo((0.1 + automatic.computedMeasureNumberShift) * size);
  });

  describe('with a bar above the neume', () => {
    const neumes = [
      QuantitativeNeume.Hyporoe,
      QuantitativeNeume.KentemataPlusOligon,
      QuantitativeNeume.OligonPlusHyporoePlusKentemata,
      QuantitativeNeume.OligonPlusRunningElaphronPlusKentemata,
      QuantitativeNeume.OligonPlusHyporoe,
      QuantitativeNeume.PetastiPlusHyporoe,
      QuantitativeNeume.PetastiPlusRunningElaphron,
      QuantitativeNeume.RunningElaphron,
    ];
    // Marks, with the anchor a neume needs to have one.
    const marks: [string, Partial<NoteElement>][] = [
      ['measureNumber', {}],
      ['gorgonTop', { gorgonNeume: GorgonNeume.Gorgon_Top }],
      ['klasmaTop', { timeNeume: TimeNeume.Klasma_Top }],
      ['isonIndicator', { ison: Ison.Unison }],
    ];
    const boxOf = (note: NoteElement) => {
      const boxes = getBoxes(note);
      return {
        number: boxes.at(-1)!,
        bar: boxes.find((box) => box.isBarAbove)!,
      };
    };

    it('places the numbers of notes that are not laid out', () => {
      const values = {
        quantitativeNeume: QuantitativeNeume.KentemataPlusOligon,
        measureBarLeft: MeasureBar.MeasureBarTopAbove,
      };
      const laidOut = createNote(values);
      place(laidOut);
      const note = createNote(values);
      const placeAll = () =>
        LayoutService.placeBeatNumbers([note], setup, createFont(size * 0.2));

      expect(placeAll()).toBe(true);
      expect(note.computedMeasureNumberShift).toBeLessThan(0);
      expect(note.computedMeasureNumberShift).toBe(
        laidOut.computedMeasureNumberShift,
      );
      expect(note.computedMeasureNumberRise).toBe(
        laidOut.computedMeasureNumberRise,
      );
      expect(placeAll()).toBe(false);
      note.measureBarLeft = null;
      expect(placeAll()).toBe(true);
    });

    it.each(neumes)('puts a number right of the bar on %s', (neume) => {
      for (const width of [0.2, 0.45]) {
        for (const [anchor, mark] of marks) {
          const { glyphName } = NeumeMappingService.getMapping(neume);
          if (
            fontService.getAnchor(
              setup.neumeDefaultFontFamily,
              glyphName,
              anchor,
            ) === undefined
          ) {
            continue;
          }
          const note = createNote({
            quantitativeNeume: neume,
            measureBarLeft: MeasureBar.MeasureBarTopAbove,
            ...mark,
          });
          place(note, size * width);
          const { number, bar } = boxOf(note);
          expect(number.left - bar.right).toBeCloseTo(0.14 * size);
          expect(number.bottom).toBeLessThanOrEqual(
            bar.bottom + size * 0.1 + 1e-6,
          );
          expect(touchesOwnNeumes(note)).toBe(false);
        }
      }
    });

    it('puts a number under an ison where it fits just below the bar', () => {
      const placed = (values: Partial<NoteElement>) => {
        const note = createNote({
          measureBarLeft: MeasureBar.MeasureBarTopAbove,
          ison: Ison.Unison,
          ...values,
        });
        place(note);
        const ison = getBoxes(note).find((box) => box.top < -size * 1.2)!;
        return { ...boxOf(note), ison };
      };

      const under = placed({
        quantitativeNeume: QuantitativeNeume.KentemataPlusOligon,
      });
      expect(under.number.top).toBeGreaterThan(under.ison.bottom);
      expect(under.number.bottom).toBeGreaterThan(under.bar.bottom);

      // A gorgon takes the room.
      const over = placed({
        quantitativeNeume: QuantitativeNeume.KentemataPlusOligon,
        gorgonNeume: GorgonNeume.Gorgon_Top,
      });
      expect(over.number.bottom).toBeLessThan(over.ison.top);
    });

    // Positions as the font shapes the glyphs in the order they are drawn.
    it.each([
      [QuantitativeNeume.Hyporoe, 0.234, 1.205],
      [QuantitativeNeume.OligonPlusHyporoe, 0.906, 1.52],
      [QuantitativeNeume.PetastiPlusHyporoe, 0.611, 1.377],
      [QuantitativeNeume.KentemataPlusOligon, 0.194, 0.59],
      [QuantitativeNeume.OligonPlusHyporoePlusKentemata, 0.424, 0.862],
      [QuantitativeNeume.OligonPlusRunningElaphronPlusKentemata, 0.467, 0.856],
      [QuantitativeNeume.PetastiPlusRunningElaphron, 0.473, 0.94],
      [QuantitativeNeume.RunningElaphron, 0.535, 0.59],
    ])('puts the bar on %s with a fthora at %d, %d', (neume, x, y) => {
      for (const mark of [{}, { ison: Ison.Unison }, { fthoraOffsetX: 1 }]) {
        const note = createNote({
          quantitativeNeume: neume,
          measureBarLeft: MeasureBar.MeasureBarTopAbove,
          fthora: Fthora.DiatonicPa_Top,
          ...mark,
        });
        place(note);
        const { number, bar } = boxOf(note);
        expect((bar.left + bar.right) / 2 / size).toBeCloseTo(x, 2);
        expect(-bar.bottom / size).toBeCloseTo(y, 2);
        expect(number.left - bar.right).toBeCloseTo(0.14 * size);
        expect(touchesOwnNeumes(note)).toBe(false);
      }
    });

    it('moves a number that only the editor shows, without room for it', () => {
      const hidden = new PageSetup();
      hidden.barStylePreset = BarStylePreset.SimonosPetras;
      hidden.barPrintBeatNumbers = false;
      const values = {
        quantitativeNeume: QuantitativeNeume.RunningElaphron,
        measureBarLeft: MeasureBar.MeasureBarTopAbove,
      };
      const printed = createNote(values);
      place(printed);
      const unprinted = createNote({ ...values, computedMeasureNumber: null });
      place(unprinted, size * 0.2, hidden);

      expect(printed.computedMeasureNumberShift).toBeLessThan(0);
      expect(unprinted.computedMeasureNumberShift).toBe(
        printed.computedMeasureNumberShift,
      );
      expect(unprinted.computedMeasureNumberRise).toBe(
        printed.computedMeasureNumberRise,
      );
      expect(unprinted.computedMeasureNumberBox).toBeNull();
    });

    it('moves a number that only the editor shows clear of an ison aligned higher', () => {
      const hidden = new PageSetup();
      hidden.barStylePreset = BarStylePreset.SimonosPetras;
      hidden.barPrintBeatNumbers = false;
      const align = (values: Partial<NoteElement>, pageSetup: PageSetup) => {
        const note = createNote({
          quantitativeNeume: QuantitativeNeume.RunningElaphron,
          measureBarLeft: MeasureBar.MeasureBarTopAbove,
          ison: Ison.Unison,
          ...values,
        });
        place(note, size * 0.45, pageSetup);
        const rise = note.computedMeasureNumberRise;
        const high = new NoteElement();
        high.quantitativeNeume = QuantitativeNeume.Ison;
        high.ison = Ison.Unison;
        high.isonOffsetY = -0.3;
        const line = new Line();
        line.elements = [note, high];
        const page = new Page();
        page.lines = [line];
        LayoutService.alignIsonIndicators([page], pageSetup);
        expect(note.computedMeasureNumberRise).not.toBe(rise);
        return note;
      };

      const printed = align({}, setup);
      const unprinted = align({ computedMeasureNumber: null }, hidden);
      expect(unprinted.computedMeasureNumberShift).toBe(
        printed.computedMeasureNumberShift,
      );
      expect(unprinted.computedMeasureNumberRise).toBe(
        printed.computedMeasureNumberRise,
      );
      expect(unprinted.computedMeasureNumberBox).toBeNull();
    });

    it('stays clear of an ison that is aligned higher', () => {
      const line = new Line();
      const page = new Page();
      page.lines = [line];
      const note = createNote({
        quantitativeNeume: QuantitativeNeume.RunningElaphron,
        measureBarLeft: MeasureBar.MeasureBarTopAbove,
        ison: Ison.Unison,
      });
      place(note, size * 0.45);
      const reserved = getBoxes(note).at(-1)!;
      const high = new NoteElement();
      high.quantitativeNeume = QuantitativeNeume.Ison;
      high.ison = Ison.Unison;
      high.isonOffsetY = -0.3;
      line.elements = [note, high];
      LayoutService.alignIsonIndicators([page], setup);

      const boxes = getBoxes(note);
      expect(boxes.at(-1)).toEqual(reserved);
      const drawn = LayoutService['getDrawnNoteBoxes'](note, boxes, size);
      const number = drawn.pop()!;
      expect(
        drawn.some((box) =>
          LayoutService['noteGlyphBoxesOverlap'](number, box),
        ),
      ).toBe(false);
    });
  });

  it('leaves a number in a Melkite RTL score', () => {
    const rtl = new PageSetup();
    rtl.melkiteRtl = true;
    const note = createNote(touching);
    place(note, undefined, rtl);
    expect(note.computedMeasureNumberShift).toBe(0);
  });

  it('drops the shift when aligning lifts the ison clear of the number', () => {
    const align = (...notes: NoteElement[]) => {
      const line = new Line();
      line.elements = notes;
      const page = new Page();
      page.lines = [line];
      LayoutService.alignIsonIndicators([page], setup);
    };
    const note = createNote(touching);
    place(note);
    const { computedMeasureNumberShift: shift, computedMeasureNumberBox: box } =
      note;

    align(note);
    expect(note.computedMeasureNumberShift).toBeCloseTo(shift);

    const high = new NoteElement();
    high.quantitativeNeume = QuantitativeNeume.Ison;
    high.ison = Ison.Thi;
    high.isonOffsetY = -1;
    align(note, high);
    expect(note.computedMeasureNumberShift).toBe(0);
    // Spacing still has the room it reserved.
    expect(note.computedMeasureNumberBox).toEqual(box);
    const reserved = getBoxes(note);
    const drawn = LayoutService['getDrawnNoteBoxes'](note, reserved, size);
    expect(drawn.at(-1)!.left - reserved.at(-1)!.left).toBeCloseTo(
      shift * size,
    );
    expect(drawn.slice(0, -1)).toEqual(reserved.slice(0, -1));

    // Aligned again without the high ison, as after an edit.
    align(note);
    expect(note.computedMeasureNumberShift).toBeCloseTo(shift);
  });

  it('forgets the shift of a number that is no longer drawn', () => {
    const note = createNote(touching);
    place(note);
    note.measureNumber = null;
    place(note);

    expect(note.computedMeasureNumberShift).toBe(0);
    expect(note.computedMeasureNumberBox).toBeNull();
  });

  it('makes room for a number beside a left bar only once', () => {
    const left = new NoteElement();
    left.neumeWidth = size * 1.3;
    const note = createNote({
      ...touching,
      measureBarLeft: MeasureBar.MeasureBarTop,
    });
    const measure = () => {
      note.computedMeasureBarLeftLeadingSpacing = LayoutService[
        'getMeasureBarLeftLeadingSpacing'
      ](note, setup, bars);
      return {
        after: note.computedMeasureBarLeftLeadingSpacing,
        before: LayoutService['getMeasureBarMinimumGlueWidth'](
          left,
          note,
          setup,
          bars,
        ),
      };
    };
    const plain = measure();

    place(note);
    const numbered = measure();

    // After the bar the neume makes room for the number that sticks out.
    expect(numbered.after - plain.after).toBeCloseTo(
      -note.computedMeasureNumberBox!.left,
    );
    expect(numbered.before).toBeCloseTo(plain.before);
  });
});

describe('Lyrics beside a standalone tempo', () => {
  const setup = new PageSetup();
  const inlineSpacing = LayoutService.getInlineSpacing(setup);
  const neumeWidth = 40;

  const createTempo = (neume: TempoSign) => {
    const tempo = new TempoElement();
    tempo.neume = neume;
    return tempo;
  };

  // A centered lyric that projects this far on each side of its neume.
  const createNote = (projection: number) => {
    const note = new NoteElement();
    note.neumeWidth = neumeWidth;
    note.lyricsWidth = neumeWidth + 2 * projection;
    return note;
  };

  const chiEdges = (tempo: TempoElement) => {
    const { glyphName } = NeumeMappingService.getMapping(tempo.neume);
    const chi = fontService.getTempoChiBounds('Neanes', glyphName)!;
    const size = setup.neumeDefaultFontSize;
    const width = fontService.getAdvanceWidth('Neanes', glyphName) * size;
    return { left: chi.left * size, afterRight: width - chi.right * size };
  };

  const createWorkspace = () =>
    ({
      pageSetup: setup,
      pendingParagraph: [{ type: 'box', width: 0 }],
      neumesEndPx: 0,
      lyricsEndPx: 0,
      melismaLyricsEndPx: null,
      diagnostics: null,
    }) as unknown as Parameters<
      (typeof LayoutService)['addLyricReservation']
    >[2];

  const getSpacingBefore = (tempo: TempoElement, projection: number) =>
    LayoutService['calculateInterNoteSpacing'](
      createNote(projection),
      projection,
      tempo,
      null,
      false,
      false,
      createWorkspace(),
      setup.lyricsMinimumSpacing,
      new Map(),
      () => [],
    );

  it('keeps the previous lyric clear of the chi only', () => {
    const tempo = createTempo(TempoSign.VerySlow);
    const { left } = chiEdges(tempo);
    expect(left).toBeGreaterThan(10);

    // The lyric fits under the gorgons, so the usual gap is enough.
    expect(getSpacingBefore(tempo, 0)).toBeCloseTo(inlineSpacing);
    expect(getSpacingBefore(tempo, left)).toBeCloseTo(inlineSpacing);
    // Past that, the usual gap is between the lyric and the chi.
    expect(getSpacingBefore(tempo, left + 5)).toBeCloseTo(inlineSpacing + 5);
  });

  it('clears the whole sign when it starts with the chi', () => {
    const tempo = createTempo(TempoSign.VeryQuick);
    expect(getSpacingBefore(tempo, 12)).toBeCloseTo(inlineSpacing + 12);
  });

  it('lets the next lyric go under the gorgons as far as the chi', () => {
    const tempo = createTempo(TempoSign.VeryQuick);
    const { afterRight } = chiEdges(tempo);
    expect(afterRight).toBeGreaterThan(5);
    const tuck = (projection: number) =>
      LayoutService['getLyricTuckAfterTempo'](
        tempo,
        createNote(projection),
        setup,
      );

    // No more than the lyric projects, so the neume never moves closer.
    expect(tuck(0)).toBe(0);
    expect(tuck(5)).toBe(5);
    expect(tuck(afterRight + 20)).toBeCloseTo(afterRight);
    expect(LayoutService['getLyricTuckAfterTempo'](tempo, null, setup)).toBe(0);
  });

  it('moves the tempo only as far as a long melisma lyric reaches the chi', () => {
    const tempo = createTempo(TempoSign.VerySlow);
    const { left } = chiEdges(tempo);
    const getSpacer = (overhang: number) => {
      const workspace = createWorkspace();
      workspace.neumesEndPx = inlineSpacing;
      workspace.melismaLyricsEndPx = overhang;
      LayoutService['addLyricReservation'](
        20,
        tempo,
        workspace,
        undefined,
        undefined,
        undefined,
        LayoutService['getTempoLyricTucks'](tempo, setup).before,
      );
      return workspace.neumesEndPx - inlineSpacing;
    };

    expect(getSpacer(left - 1)).toBe(0);
    expect(getSpacer(left + 30)).toBeCloseTo(30);
  });

  it('swaps the sides in RTL, where the glyphs are not mirrored', () => {
    const rtl = new PageSetup();
    rtl.melkiteRtl = true;
    rtl.neumeDefaultFontFamily = 'NeanesRTL';
    const tempo = createTempo(TempoSign.VerySlow);
    const ltrTucks = LayoutService['getTempoLyricTucks'](tempo, setup);
    const rtlTucks = LayoutService['getTempoLyricTucks'](tempo, rtl);

    expect(rtlTucks.before).toBeCloseTo(ltrTucks.after);
    expect(rtlTucks.after).toBeCloseTo(ltrTucks.before);
  });
});
