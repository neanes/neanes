import { describe, expect, it } from 'vitest';
import { effect, reactive, stop } from 'vue';

import {
  AcceptsLyricsOption,
  DropCapElement,
  ElementType,
  LineBreakType,
  MartyriaElement,
  ModeKeyElement,
  NoteElement,
  RichTextBoxElement,
  TextBoxAlignment,
  TextBoxElement,
} from '@/models/Element';
import { getCommonInitialMartyriaWording } from '@/models/InitialMartyriaCommonWordings';
import { createInitialMartyriaStyle } from '@/models/InitialMartyriaGrammar';
import { resolveScoreInitialMartyriaStyle } from '@/models/InitialMartyriaResolver';
import {
  INITIAL_MARTYRIA_LABEL_VARIANTS,
  INITIAL_MARTYRIA_LETTERINGS,
  INITIAL_MARTYRIA_MODE_IDENTIFICATION_METHODS,
  INITIAL_MARTYRIA_NUMERAL_KINDS,
  INITIAL_MARTYRIA_NUMERAL_QUALIFIERS,
  INITIAL_MARTYRIA_NUMERAL_STYLES,
  type InitialMartyriaStyle,
} from '@/models/InitialMartyriaStyle';
import { attestedStructures } from '@/models/InitialMartyriaStyle.testData';
import { styleFromWording } from '@/models/InitialMartyriaStyle.testHelpers';
import {
  COUNTED_NUMBER,
  Fthora,
  Ison,
  MeasureNumber,
  QuantitativeNeume,
} from '@/models/Neumes';
import { PageSetup } from '@/models/PageSetup';
import {
  BUILT_IN_PARAGRAPH_STYLE_IDS,
  type BuiltInParagraphStyleId,
  createDefaultParagraphStyles,
  ParagraphStyle,
  type ParagraphStyleOverrides,
  resolveParagraphStyle,
} from '@/models/ParagraphStyle';
import {
  DropCapElement as DropCapElement_v1,
  LineBreakType as LineBreakType_v1,
  MartyriaElement as MartyriaElement_v1,
  ModeKeyElement as ModeKeyElement_v1,
  NoteElement as NoteElement_v1,
  RichTextBoxElement as RichTextBoxElement_v1,
  type ScoreElement as ScoreElement_v1,
  TextBoxElement as TextBoxElement_v1,
} from '@/models/save/v1/Element';
import { Footnote as Footnote_v1 } from '@/models/save/v1/Footnote';
import { PageSetup as PageSetup_v1 } from '@/models/save/v1/PageSetup';
import { ParagraphStyle as ParagraphStyle_v1 } from '@/models/save/v1/Style';
import { ScaleNote } from '@/models/Scales';
import { Score } from '@/models/Score';
import { getRichTextLanguage } from '@/utils/richTextLanguage';
import { Unit } from '@/utils/Unit';

import { SaveService } from './SaveService';

function createLegacyScore(pageSetupOverrides: Partial<PageSetup_v1> = {}) {
  return {
    version: '1.1',
    appVersion: 'test',
    pageSetup: Object.assign(new PageSetup_v1(), pageSetupOverrides),
    headers: {
      default: { elements: [new TextBoxElement_v1()] },
      chapterOpening: { elements: [new TextBoxElement_v1()] },
      even: { elements: [new TextBoxElement_v1()] },
      odd: { elements: [new TextBoxElement_v1()] },
      firstPage: { elements: [new TextBoxElement_v1()] },
    },
    footers: {
      default: { elements: [new TextBoxElement_v1()] },
      chapterOpening: { elements: [new TextBoxElement_v1()] },
      even: { elements: [new TextBoxElement_v1()] },
      odd: { elements: [new TextBoxElement_v1()] },
      firstPage: { elements: [new TextBoxElement_v1()] },
    },
    staff: { elements: [], lyrics: { text: '' } },
  } as any;
}

function loadLegacyDefaultParagraphStyle(
  pageSetupOverrides: Partial<PageSetup_v1> = {},
) {
  return loadLegacyBuiltInStyle(
    BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText,
    pageSetupOverrides,
  );
}

function loadLegacyBuiltInStyle(
  styleId: string,
  pageSetupOverrides: Partial<PageSetup_v1> = {},
) {
  const score = SaveService.LoadScoreFromJson(
    createLegacyScore(pageSetupOverrides),
  );

  return resolveParagraphStyle(score.paragraphStyles, styleId);
}

function createParagraphStylesWithBuiltInOverrides(
  overridesByStyleId: Partial<
    Record<BuiltInParagraphStyleId, ParagraphStyleOverrides>
  >,
) {
  const styles = createDefaultParagraphStyles();

  for (const style of styles) {
    const overrides = overridesByStyleId[style.id as BuiltInParagraphStyleId];

    if (overrides != null) {
      style.overrides = { ...style.overrides, ...overrides };
    }
  }

  return styles;
}

// Files used to end every staff with this sentinel element.
function legacyEmptyElement(lineBreak?: boolean, pageBreak?: boolean) {
  return {
    elementType: 'Empty',
    lineBreak,
    pageBreak,
  } as unknown as ScoreElement_v1;
}

function loadLegacyElements(...legacyElements: ScoreElement_v1[]) {
  const saved = createLegacyScore();

  saved.staff.elements = legacyElements;

  return SaveService.LoadScore_v1(saved);
}

describe('inline text box serialization', () => {
  it('defaults an omitted bottom line and preserves saved bottom text', () => {
    const saved = createLegacyScore();
    saved.version = '1.0';
    const inlineTextBox = {
      elementType: 'TextBox',
      inline: true,
      content: 'Top line',
    };
    saved.staff.elements = [
      inlineTextBox,
      { ...inlineTextBox, contentBottom: 'Bottom line' },
    ];

    const loaded = SaveService.LoadScoreFromJson(
      JSON.parse(JSON.stringify(saved)),
    );

    expect(loaded.staff.elements[0]).toMatchObject({
      inline: true,
      content: 'Top line',
      contentBottom: '',
    });
    expect(loaded.staff.elements[1]).toMatchObject({
      contentBottom: 'Bottom line',
    });
  });
});

describe('stable lyric acceptance serialization', () => {
  it.each([QuantitativeNeume.Hyporoe, QuantitativeNeume.KentemataPlusOligon])(
    'preserves empty Default notes and explicit settings on %s',
    (neume) => {
      (globalThis as { APP_VERSION?: string }).APP_VERSION = 'test';
      const score = new Score();
      const settings = [
        AcceptsLyricsOption.Default,
        AcceptsLyricsOption.Yes,
        AcceptsLyricsOption.No,
        AcceptsLyricsOption.MelismaOnly,
      ];
      score.staff.elements = settings.map((acceptsLyrics) => {
        const note = new NoteElement();
        note.quantitativeNeume = neume;
        note.acceptsLyrics = acceptsLyrics;
        return note;
      });

      const saved = SaveService.SaveScoreToJson(score);
      expect(
        (saved.staff.elements[0] as NoteElement_v1).acceptsLyrics,
      ).toBeUndefined();
      const loaded = SaveService.LoadScoreFromJson(saved);
      expect(
        loaded.staff.elements.map(
          (element) => (element as NoteElement).acceptsLyrics,
        ),
      ).toEqual(settings);
      expect(
        loaded.staff.elements.map((element) => (element as NoteElement).lyrics),
      ).toEqual(['', '', '', '']);
    },
  );
});

describe('beat number offset serialization', () => {
  it.each([
    [MeasureNumber.Four, 0, 0],
    [MeasureNumber.Four, null, null],
    [MeasureNumber.Four, 0.5, null],
    // A number that the bar style draws is not stored.
    [null, 0, -0.5],
  ])('round-trips a number %s with offsets %s and %s', (number, x, y) => {
    const score = new Score();
    const note = new NoteElement();
    note.measureNumber = number;
    note.measureNumberOffsetX = x;
    note.measureNumberOffsetY = y;
    score.staff.elements = [note];

    const saved = JSON.parse(
      JSON.stringify(SaveService.SaveScoreToJson(score)),
    );
    const loaded = SaveService.LoadScoreFromJson(saved).staff
      .elements[0] as NoteElement;

    expect(loaded.measureNumberOffsetX).toBe(x);
    expect(loaded.measureNumberOffsetY).toBe(y);
  });
});

describe('reactive score serialization', () => {
  function createScore() {
    (globalThis as { APP_VERSION?: string }).APP_VERSION = 'test';
    const score = new Score();
    const note = new NoteElement();
    note.quantitativeNeume = QuantitativeNeume.Oligon;
    note.lyrics = 'a';
    score.staff.elements.unshift(note);
    return score;
  }

  it('serializes a reactive score like its raw score', () => {
    const score = createScore();

    expect(SaveService.SaveScoreToJson(reactive(score))).toEqual(
      SaveService.SaveScoreToJson(score),
    );
  });

  it('does not track the score as a dependency', () => {
    const score = reactive(createScore());
    let runs = 0;
    const runner = effect(() => {
      runs++;
      SaveService.SaveScoreToJson(score);
    });

    (score.staff.elements[0] as NoteElement).lyrics = 'b';

    expect(runs).toBe(1);
    stop(runner);
  });

  it('does not track styles merged from a reactive array', () => {
    const score = reactive(createScore());
    // Pasting a format merges imported styles by spreading the score's
    // reactive array, so the raw array holds proxies for existing styles.
    score.paragraphStyles = [...score.paragraphStyles, new ParagraphStyle()];
    let runs = 0;
    const runner = effect(() => {
      runs++;
      SaveService.SaveScoreToJson(score);
    });

    score.paragraphStyles[0].displayName = 'Renamed';

    expect(runs).toBe(1);
    stop(runner);
  });
});

describe('martyria quantitative-neume fthora serialization', () => {
  it('round trips the fthora and its chromatic note', () => {
    const martyria = new MartyriaElement();
    martyria.alignRight = true;
    martyria.quantitativeNeume = QuantitativeNeume.OligonPlusKentimaAbove;
    martyria.quantitativeNeumeFthora = Fthora.SoftChromaticThi_Top;
    martyria.quantitativeNeumeChromaticFthoraNote = ScaleNote.Thi;

    const saved = new MartyriaElement_v1();
    SaveService.SaveMartyria(saved, martyria);

    const loaded = new MartyriaElement();
    SaveService.LoadMartyria_v1(loaded, saved);

    expect(loaded.quantitativeNeumeFthora).toBe(Fthora.SoftChromaticThi_Top);
    expect(loaded.quantitativeNeumeChromaticFthoraNote).toBe(ScaleNote.Thi);
  });
});

function loadLegacyElement(
  legacyElement: DropCapElement_v1 | NoteElement_v1 | TextBoxElement_v1,
  paragraphStyles?: ParagraphStyle[],
) {
  const saved = createLegacyScore({
    textBoxDefaultFontFamily: 'Source Serif',
  });

  saved.staff.elements = [legacyElement];

  if (paragraphStyles != null) {
    saved.paragraphStyles = paragraphStyles.map((style) =>
      SaveService.SaveParagraphStyle(style),
    );
  }

  return SaveService.LoadScore_v1(saved).staff.elements[0];
}

function loadLegacyTextBox(
  legacy: TextBoxElement_v1,
  paragraphStyles?: ParagraphStyle[],
) {
  return loadLegacyElement(legacy, paragraphStyles) as TextBoxElement;
}

function loadLegacyNote(
  legacy: NoteElement_v1,
  paragraphStyles?: ParagraphStyle[],
) {
  return loadLegacyElement(legacy, paragraphStyles) as NoteElement;
}

function loadLegacyDropCap(
  legacy: DropCapElement_v1,
  paragraphStyles?: ParagraphStyle[],
) {
  return loadLegacyElement(legacy, paragraphStyles) as DropCapElement;
}

function resolveElementParagraphStyle(
  paragraphStyles: ParagraphStyle[],
  element: TextBoxElement | DropCapElement,
) {
  return resolveParagraphStyle(
    paragraphStyles,
    element.paragraphStyleId,
    element.getParagraphStyleOverrides(),
  );
}

describe('SaveService break constraints', () => {
  (globalThis as { APP_VERSION?: string }).APP_VERSION = 'test';

  function withLegacyJustifiedBreak<T extends ScoreElement_v1>(element: T) {
    element.lineBreak = true;
    element.lineBreakType = LineBreakType_v1.Justify;

    return element;
  }

  it('migrates a legacy justified line break to the following element', () => {
    const loaded = loadLegacyElements(
      withLegacyJustifiedBreak(new NoteElement_v1()),
      new NoteElement_v1(),
      legacyEmptyElement(),
    );

    expect(loaded.staff.elements[0].lineBreak).toBe(false);
    expect(loaded.staff.elements[1]).toMatchObject({ keepWithNext: true });
  });

  it('writes only the migrated keep-with-next representation', () => {
    const loaded = loadLegacyElements(
      withLegacyJustifiedBreak(new NoteElement_v1()),
      new NoteElement_v1(),
      legacyEmptyElement(),
    );

    const resaved = SaveService.SaveScoreToJson(loaded);
    const reloaded = SaveService.LoadScore_v1(resaved);

    expect(resaved.staff.elements[0].lineBreak).toBeUndefined();
    expect(resaved.staff.elements[0].lineBreakType).toBeUndefined();
    expect(resaved.staff.elements[1]).toMatchObject({ keepWithNext: true });
    expect(reloaded.staff.elements[1]).toMatchObject({ keepWithNext: true });
  });

  it('drops a legacy justified break before the trailing empty element', () => {
    const loaded = loadLegacyElements(
      new NoteElement_v1(),
      withLegacyJustifiedBreak(new NoteElement_v1()),
      legacyEmptyElement(),
    );

    expect(loaded.staff.elements).toHaveLength(2);
    expect(loaded.staff.elements[1].lineBreak).toBe(false);
  });

  it('drops the legacy empty element and its breaks from every staff', () => {
    const saved = createLegacyScore();
    saved.staff.elements = [new NoteElement_v1(), legacyEmptyElement(true)];
    const footnote = new Footnote_v1();
    footnote.id = 'footnote';
    footnote.staff.elements = [legacyEmptyElement(false, true)];
    saved.footnotes = [footnote];

    const loaded = SaveService.LoadScore_v1(saved);

    expect(loaded.staff.elements.map((element) => element.elementType)).toEqual(
      [ElementType.Note],
    );
    expect(loaded.footnotes[0].staff.elements).toEqual([]);

    const resaved = SaveService.SaveScoreToJson(loaded);

    expect(resaved.staff.elements).toHaveLength(1);
    expect(resaved.footnotes?.[0].staff.elements).toEqual([]);
  });

  it('does not carry a legacy justified break onto an unsupported element', () => {
    const textBox = new TextBoxElement_v1();
    textBox.inline = true;

    const loaded = loadLegacyElements(
      withLegacyJustifiedBreak(new NoteElement_v1()),
      textBox,
      legacyEmptyElement(),
    );

    expect(loaded.staff.elements[0].lineBreak).toBe(false);
    expect(loaded.staff.elements[1]).not.toHaveProperty('keepWithNext');
  });

  it('does not write keep-with-next when disabled or unsupported', () => {
    const score = new Score();
    const martyria = new MartyriaElement();
    const textBox = new TextBoxElement();

    score.staff.elements = [new NoteElement(), martyria, textBox];

    const saved = SaveService.SaveScoreToJson(score);

    expect(saved.staff.elements[0]).toHaveProperty('keepWithNext', undefined);
    expect(saved.staff.elements[1]).not.toHaveProperty('keepWithNext');
    expect(saved.staff.elements[2]).not.toHaveProperty('keepWithNext');
  });

  // An inactive keep on a supported element is still the author's stated
  // intent, so the serializer stores it and it becomes active again once the
  // obstruction is removed.
  it('preserves a keep that is currently inactive', () => {
    const score = new Score();
    const note = new NoteElement();

    note.keepWithNext = true;
    note.lineBreak = true;
    score.staff.elements = [note, new NoteElement()];

    const saved = SaveService.SaveScoreToJson(score);
    const loaded = SaveService.LoadScore_v1(saved);

    expect(saved.staff.elements[0]).toMatchObject({ keepWithNext: true });
    expect(loaded.staff.elements[0]).toMatchObject({ keepWithNext: true });
  });

  it('round-trips centered and plain line breaks', () => {
    const score = new Score();
    const centered = new NoteElement();
    const plain = new NoteElement();

    centered.lineBreak = true;
    centered.lineBreakType = LineBreakType.Center;
    plain.lineBreak = true;
    score.staff.elements = [centered, plain];
    const saved = SaveService.SaveScoreToJson(score);
    const loaded = SaveService.LoadScore_v1(saved);

    // Only a centered break writes an alignment; a left-aligned break is the
    // default and omits the field, in the file and in memory alike.
    expect(saved.staff.elements[0].lineBreak).toBe(true);
    expect(saved.staff.elements[0].lineBreakType).toBe('Center');
    expect(saved.staff.elements[1].lineBreak).toBe(true);
    expect(saved.staff.elements[1].lineBreakType).toBeUndefined();

    expect(loaded.staff.elements[0].lineBreak).toBe(true);
    expect(loaded.staff.elements[0].lineBreakType).toBe(LineBreakType.Center);
    expect(loaded.staff.elements[1].lineBreak).toBe(true);
    expect(loaded.staff.elements[1].lineBreakType).toBeNull();
  });
});

/** The score owns exactly one style, a copy of Neume Font, as its default. */
function expectDefaultNeumeFontStyle(score: Score) {
  expect(score.initialMartyriaStyles).toHaveLength(1);
  const [style] = score.initialMartyriaStyles;
  expect(style.structure).toEqual(
    getCommonInitialMartyriaWording('classic').structure,
  );
  expect(style.lettering).toBe(INITIAL_MARTYRIA_LETTERINGS.MusicFont);
  expect(style.displayName).toBe('Neume Font');
  expect(score.defaultInitialMartyriaStyleId).toBe(style.id);
}

describe('SaveService font styles', () => {
  it('loads legacy text box bold/italic booleans as a font style', () => {
    const legacy = new TextBoxElement_v1();

    legacy.useDefaultStyle = false;
    legacy.bold = true;
    legacy.italic = true;

    const element = loadLegacyTextBox(legacy);

    expect(element.fontStyle).toBe('Bold Italic');
  });

  it('loads legacy page setup weight/style pairs as font styles', () => {
    const lyricsStyle = loadLegacyBuiltInStyle(
      BUILT_IN_PARAGRAPH_STYLE_IDS.Lyrics,
      {
        lyricsDefaultFontWeight: '600',
      },
    );
    const dropCapStyle = loadLegacyBuiltInStyle(
      BUILT_IN_PARAGRAPH_STYLE_IDS.DropCap,
      {
        dropCapDefaultFontWeight: '700',
        dropCapDefaultFontStyle: 'italic',
      },
    );
    const defaultParagraphStyle = loadLegacyDefaultParagraphStyle({
      textBoxDefaultFontStyle: 'italic',
    });

    expect(dropCapStyle.fontStyle).toBe('Bold Italic');
    expect(lyricsStyle.fontStyle).toBe('Semibold');
    expect(defaultParagraphStyle.fontStyle).toBe('Italic');
  });

  it('keeps every beat number', () => {
    const numbers = [...Object.values(MeasureNumber), COUNTED_NUMBER];
    const score = new Score();
    score.staff.elements = numbers.map((number) => {
      const note = new NoteElement();
      note.quantitativeNeume = QuantitativeNeume.Ison;
      note.measureNumber = number;
      return note;
    });

    const loaded = SaveService.LoadScoreFromJson(
      JSON.parse(JSON.stringify(SaveService.SaveScoreToJson(score))),
    );

    expect(
      loaded.staff.elements.map((note) => (note as NoteElement).measureNumber),
    ).toEqual(numbers);
  });

  it('gives scores without the Beat Number style one like the old glyphs', () => {
    const plain = loadLegacyBuiltInStyle(
      BUILT_IN_PARAGRAPH_STYLE_IDS.BeatNumber,
      {
        neumeDefaultFontSize: Unit.fromPt(20),
        measureNumberDefaultColor: '#000000',
        measureNumberDefaultStrokeWidth: 0,
      },
    );
    const styled = loadLegacyBuiltInStyle(
      BUILT_IN_PARAGRAPH_STYLE_IDS.BeatNumber,
      {
        neumeDefaultFontSize: Unit.fromPt(30),
        measureNumberDefaultColor: '#123456',
        measureNumberDefaultStrokeWidth: 0.5,
      },
    );

    expect(Unit.toPt(plain.fontSize)).toBeCloseTo(9.5);
    expect(plain.color).toBe('#000000');
    expect(Unit.toPt(styled.fontSize)).toBeCloseTo(14.25);
    expect(styled.color).toBe('#123456');
    expect(styled.strokeWidth).toBe(0.5);
  });

  it('carries old page setup defaults over to the Beat Number style', () => {
    const savedDefault = new PageSetup_v1();
    savedDefault.neumeDefaultFontSize = Unit.fromPt(40);
    savedDefault.measureNumberDefaultColor = '#123456';

    const style = resolveParagraphStyle(
      SaveService.CreateDefaultParagraphStylesForPageSetupDefault(savedDefault),
      BUILT_IN_PARAGRAPH_STYLE_IDS.BeatNumber,
    );

    expect(Unit.toPt(style.fontSize)).toBeCloseTo(19);
    expect(style.color).toBe('#123456');
  });

  it('keeps old beat number defaults when page setup defaults are saved again', () => {
    const previous = new PageSetup_v1();
    previous.measureNumberDefaultColor = '#123456';
    previous.measureNumberDefaultStrokeWidth = 0.5;
    const pageSetup = new PageSetup();
    pageSetup.neumeDefaultFontSize = Unit.fromPt(40);

    const style = resolveParagraphStyle(
      SaveService.CreateDefaultParagraphStylesForPageSetupDefault(
        SaveService.CreatePageSetupDefault(pageSetup, previous),
      ),
      BUILT_IN_PARAGRAPH_STYLE_IDS.BeatNumber,
    );
    const fresh = SaveService.CreatePageSetupDefault(pageSetup, null);

    expect(Unit.toPt(style.fontSize)).toBeCloseTo(19);
    expect(style.color).toBe('#123456');
    expect(style.strokeWidth).toBe(0.5);
    expect(fresh.measureNumberDefaultColor).toBeUndefined();
  });

  it('does not give old beat numbers the effects of Default Text', () => {
    const score = new Score();
    score.paragraphStyles = createParagraphStylesWithBuiltInOverrides({
      [BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText]: {
        fontStyle: 'Bold Italic',
        strokeColor: '#0000ff',
        textDecoration: 'underline',
        fontVariantNumeric: 'oldstyle-nums',
      },
    });
    const saved = SaveService.SaveScoreToJson(score);
    saved.paragraphStyles = saved.paragraphStyles!.filter(
      (style) => style.id !== BUILT_IN_PARAGRAPH_STYLE_IDS.BeatNumber,
    );

    const loaded = SaveService.LoadScoreFromJson(
      JSON.parse(JSON.stringify(saved)),
    );

    expect(
      resolveParagraphStyle(
        loaded.paragraphStyles,
        BUILT_IN_PARAGRAPH_STYLE_IDS.BeatNumber,
      ),
    ).toMatchObject({
      fontStyle: 'Regular',
      strokeColor: 'currentcolor',
      textDecoration: null,
      fontVariantNumeric: null,
    });
  });

  it('keeps a saved Beat Number style and drops the old page setup fields', () => {
    const score = new Score();
    const style = score.paragraphStyles.find(
      (x) => x.id === BUILT_IN_PARAGRAPH_STYLE_IDS.BeatNumber,
    )!;
    style.overrides = { fontSize: 30, color: '#abcdef' };
    score.pageSetup.neumeDefaultFontSize = 50;

    const saved = SaveService.SaveScoreToJson(score);
    const loaded = SaveService.LoadScoreFromJson(
      JSON.parse(JSON.stringify(saved)),
    );

    expect(saved.pageSetup.measureNumberDefaultColor).toBeUndefined();
    expect(saved.pageSetup.measureNumberDefaultStrokeWidth).toBeUndefined();
    expect(
      loaded.paragraphStyles.find((x) => x.id === style.id)!.overrides,
    ).toEqual({ fontSize: 30, color: '#abcdef' });
  });

  it('loads legacy page setup face names as base families and styles', () => {
    const lyricsStyle = loadLegacyBuiltInStyle(
      BUILT_IN_PARAGRAPH_STYLE_IDS.Lyrics,
      {
        lyricsDefaultFontFamily: 'Minion Pro Semibold',
      },
    );
    const dropCapStyle = loadLegacyBuiltInStyle(
      BUILT_IN_PARAGRAPH_STYLE_IDS.DropCap,
      {
        dropCapDefaultFontFamily: 'Minion Pro Semibold',
      },
    );
    const defaultParagraphStyle = loadLegacyDefaultParagraphStyle({
      textBoxDefaultFontFamily: 'Minion Pro Semibold',
    });

    expect(lyricsStyle.fontFamily).toBe('Minion Pro');
    expect(lyricsStyle.fontStyle).toBe('Semibold');
    expect(dropCapStyle.fontFamily).toBe('Minion Pro');
    expect(dropCapStyle.fontStyle).toBe('Semibold');
    expect(defaultParagraphStyle.fontFamily).toBe('Minion Pro');
    expect(defaultParagraphStyle.fontStyle).toBe('Semibold');
  });

  it('merges legacy page setup numeric weights into face-name styles', () => {
    const defaultParagraphStyle = loadLegacyDefaultParagraphStyle({
      textBoxDefaultFontFamily: 'Source Serif Caption',
      textBoxDefaultFontWeight: '600',
    });

    expect(defaultParagraphStyle.fontFamily).toBe('Source Serif');
    expect(defaultParagraphStyle.fontStyle).toBe('Caption Semibold');
  });

  it('remaps legacy numeric weights to the catalog face spelling', () => {
    const defaultParagraphStyle = loadLegacyDefaultParagraphStyle({
      textBoxDefaultFontFamily: 'Source Serif',
      textBoxDefaultFontWeight: '200',
    });

    expect(defaultParagraphStyle.fontStyle).toBe('ExtraLight');
  });

  it('loads legacy lyrics weight/style pairs as a font style', () => {
    const legacy = new NoteElement_v1();

    legacy.lyricsUseDefaultStyle = false;
    legacy.lyricsFontWeight = '700';
    legacy.lyricsFontStyle = 'italic';

    const element = loadLegacyNote(legacy);

    expect(element.lyricsFontStyle).toBe('Bold Italic');
  });

  it('loads legacy lyrics face names as base families and styles', () => {
    const legacy = new NoteElement_v1();

    legacy.lyricsUseDefaultStyle = false;
    legacy.lyricsFontFamily = 'Minion Pro Semibold';

    const element = loadLegacyNote(legacy);

    expect(element.lyricsFontFamily).toBe('Minion Pro');
    expect(element.lyricsFontStyle).toBe('Semibold');
  });

  it('loads legacy drop-cap face names as base families and styles', () => {
    const legacy = new DropCapElement_v1();

    legacy.fontFamily = 'Minion Pro Semibold';

    const element = loadLegacyDropCap(legacy);

    expect(element.fontFamily).toBe('Minion Pro');
    expect(element.fontStyle).toBe('Semibold');
  });

  it('loads legacy text box face names as base families and styles', () => {
    const legacy = new TextBoxElement_v1();

    legacy.useDefaultStyle = false;
    legacy.fontFamily = 'Minion Pro Semibold';

    const element = loadLegacyTextBox(legacy);

    expect(element.fontFamily).toBe('Minion Pro');
    expect(element.fontStyle).toBe('Semibold');
  });

  it('loads current font face style fields', () => {
    const pageSetup = new PageSetup();
    const dropCap = new DropCapElement();
    const dropCapSave = new DropCapElement_v1();
    const note = new NoteElement();
    const noteSave = new NoteElement_v1();
    const textBox = new TextBoxElement();
    const textBoxSave = new TextBoxElement_v1();

    dropCapSave.fontSubfamily = 'Semibold';
    noteSave.lyricsUseDefaultStyle = false;
    noteSave.lyricsFontSubfamily = 'Bold Italic';
    textBoxSave.useDefaultStyle = false;
    textBoxSave.fontSubfamily = 'Caption Semibold';

    const lyricsStyle = loadLegacyBuiltInStyle(
      BUILT_IN_PARAGRAPH_STYLE_IDS.Lyrics,
      {
        lyricsDefaultFontSubfamily: 'Semibold',
      },
    );
    const dropCapStyle = loadLegacyBuiltInStyle(
      BUILT_IN_PARAGRAPH_STYLE_IDS.DropCap,
      {
        dropCapDefaultFontSubfamily: 'Caption',
      },
    );
    SaveService.LoadDropCap_v1(dropCap, dropCapSave, pageSetup);
    SaveService.LoadNote_v1(note, noteSave);
    SaveService.LoadTextBox_v1(textBox, textBoxSave);
    const defaultParagraphStyle = loadLegacyDefaultParagraphStyle({
      textBoxDefaultFontSubfamily: 'Bold Italic',
    });

    expect(lyricsStyle.fontStyle).toBe('Semibold');
    expect(dropCapStyle.fontStyle).toBe('Caption');
    expect(defaultParagraphStyle.fontStyle).toBe('Bold Italic');
    expect(dropCap.fontStyle).toBe('Semibold');
    expect(note.lyricsFontStyle).toBe('Bold Italic');
    expect(textBox.fontStyle).toBe('Caption Semibold');
  });

  it('saves font face styles instead of legacy text box booleans', () => {
    const element = new TextBoxElement();
    const saved = new TextBoxElement_v1();

    element.fontStyle = 'Semibold';

    SaveService.SaveTextBox(saved, element);

    expect(saved.fontSubfamily).toBe('Semibold');
    expect(saved.bold).toBeUndefined();
    expect(saved.italic).toBeUndefined();
  });

  it('omits the default lyrics paragraph style id when saving notes', () => {
    const element = new NoteElement();
    const saved = new NoteElement_v1();

    SaveService.SaveNote(saved, element);

    expect(saved.lyricsParagraphStyleId).toBeUndefined();
  });

  it('saves non-default note lyrics paragraph style ids explicitly', () => {
    const element = new NoteElement();
    const saved = new NoteElement_v1();

    element.lyricsParagraphStyleId = 'custom-lyrics';

    SaveService.SaveNote(saved, element);

    expect(saved.lyricsParagraphStyleId).toBe('custom-lyrics');
  });

  it('loads explicit and omitted text-box line height values as-is', () => {
    const omitted = new TextBoxElement_v1();
    const explicit = new TextBoxElement_v1();
    const omittedElement = new TextBoxElement();
    const explicitElement = new TextBoxElement();

    explicit.lineHeight = null;

    SaveService.LoadTextBox_v1(omittedElement, omitted);
    SaveService.LoadTextBox_v1(explicitElement, explicit);

    expect(omittedElement.lineHeight).toBeUndefined();
    expect(explicitElement.lineHeight).toBeNull();
  });

  it('round-trips explicit normal text-box line height through inherited numeric paragraph styles', () => {
    const paragraphStyles = createParagraphStylesWithBuiltInOverrides({
      [BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText]: {
        lineHeight: 1.7,
      },
    });
    const element = new TextBoxElement();
    const saved = new TextBoxElement_v1();

    element.lineHeight = null;

    SaveService.SaveTextBox(saved, element);

    const loaded = new TextBoxElement();
    SaveService.LoadTextBox_v1(loaded, saved);

    expect(saved.lineHeight).toBeNull();
    expect(loaded.lineHeight).toBeNull();
    expect(
      resolveElementParagraphStyle(paragraphStyles, loaded).lineHeight,
    ).toBeNull();
  });

  it('loads legacy rich text rtl as persisted language metadata', () => {
    const element = new RichTextBoxElement();
    const legacy = new RichTextBoxElement_v1();

    (legacy as RichTextBoxElement_v1 & { rtl?: boolean }).rtl = true;

    SaveService.LoadRichTextBox_v1(element, legacy);

    expect(getRichTextLanguage(element)).toBe('ar:rtl');
    expect(element.languageCode).toBe('ar');
    expect(element.textDirection).toBe('rtl');
  });

  it('loads sparse current notes without legacy page setup defaults as Lyrics', () => {
    const legacy = createLegacyScore();
    const note = new NoteElement_v1();

    note.lyricsFontFamily = 'Minion Pro';
    note.lyricsFontSubfamily = 'Regular';

    legacy.staff.elements = [note];

    const loaded = SaveService.LoadScore_v1(legacy);
    const element = loaded.staff.elements[0] as NoteElement;

    expect(element.lyricsParagraphStyleId).toBe('lyrics');
    expect(element.lyricsFontFamily).toBe('Minion Pro');
    expect(element.lyricsFontStyle).toBe('Regular');
  });

  it('migrates legacy note lyric overrides when page setup defaults are present', () => {
    const legacy = createLegacyScore({
      lyricsDefaultFontFamily: 'Minion Pro',
    });
    const note = new NoteElement_v1();

    note.lyricsFontFamily = 'Minion Pro';
    note.lyricsFontSubfamily = 'Regular';

    legacy.staff.elements = [note];

    const loaded = SaveService.LoadScore_v1(legacy);
    const element = loaded.staff.elements[0] as NoteElement;

    expect(element.lyricsParagraphStyleId).toBe('lyrics');
    expect(element.lyricsFontFamily).toBeNull();
    expect(element.lyricsFontStyle).toBeNull();
  });

  it('assigns built-in style ids when loading legacy text boxes', () => {
    const legacyBody = new TextBoxElement_v1();
    const legacyInline = new TextBoxElement_v1();

    legacyInline.inline = true;

    const body = loadLegacyTextBox(legacyBody);
    const inline = loadLegacyTextBox(legacyInline);

    expect(body.paragraphStyleId).toBe('default-text');
    expect(inline.paragraphStyleId).toBe('lyrics');
  });

  it('omits default paragraph style ids when saving text boxes and drop caps', () => {
    const body = new TextBoxElement();
    const inline = new TextBoxElement();
    const dropCap = new DropCapElement();
    const savedBody = new TextBoxElement_v1();
    const savedInline = new TextBoxElement_v1();
    const savedDropCap = new DropCapElement_v1();

    inline.inline = true;
    inline.paragraphStyleId = BUILT_IN_PARAGRAPH_STYLE_IDS.Lyrics;

    SaveService.SaveTextBox(savedBody, body);
    SaveService.SaveTextBox(savedInline, inline);
    SaveService.SaveDropCap(savedDropCap, dropCap);

    expect(savedBody.paragraphStyleId).toBeUndefined();
    expect(savedInline.paragraphStyleId).toBeUndefined();
    expect(savedDropCap.paragraphStyleId).toBeUndefined();
  });

  it('saves non-default text box and drop-cap paragraph style ids explicitly', () => {
    const body = new TextBoxElement();
    const dropCap = new DropCapElement();
    const savedBody = new TextBoxElement_v1();
    const savedDropCap = new DropCapElement_v1();

    body.paragraphStyleId = BUILT_IN_PARAGRAPH_STYLE_IDS.Header;
    dropCap.paragraphStyleId = 'custom-drop-cap';

    SaveService.SaveTextBox(savedBody, body);
    SaveService.SaveDropCap(savedDropCap, dropCap);

    expect(savedBody.paragraphStyleId).toBe(
      BUILT_IN_PARAGRAPH_STYLE_IDS.Header,
    );
    expect(savedDropCap.paragraphStyleId).toBe('custom-drop-cap');
  });

  it('loads old scores without paragraphStyles by seeding defaults', () => {
    const loaded = SaveService.LoadScoreFromJson(createLegacyScore());

    expect(loaded.paragraphStyles.length).toBeGreaterThan(0);
  });

  it('keeps the first custom paragraph style when a duplicate id is saved', () => {
    const saved = createLegacyScore();
    const first = new ParagraphStyle();

    first.id = 'custom-style';
    first.displayName = 'Custom Style';
    first.parentStyleId = BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText;
    first.overrides.fontSize = 11;

    const duplicate = new ParagraphStyle();

    duplicate.id = 'custom-style';
    duplicate.displayName = 'Duplicate Style';
    duplicate.parentStyleId = BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText;
    duplicate.overrides.fontSize = 22;

    saved.paragraphStyles = [
      SaveService.SaveParagraphStyle(first),
      SaveService.SaveParagraphStyle(duplicate),
    ];

    const loaded = SaveService.LoadScore_v1(saved);
    const customStyles = loaded.paragraphStyles.filter(
      (style) => style.id === 'custom-style',
    );

    expect(customStyles).toHaveLength(1);
    expect(customStyles[0].overrides.fontSize).toBe(11);
  });

  it('loads a saved default paragraph style collection against factory built-ins', () => {
    const title = new ParagraphStyle();
    title.id = BUILT_IN_PARAGRAPH_STYLE_IDS.Title;
    title.displayName = 'Title';
    title.parentStyleId = BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText;
    title.overrides.fontSize = 77;
    title.overrides.lineHeight = null;
    title.overrides.fontVariantCaps = null;
    title.overrides.fontVariantNumeric = 'oldstyle-nums';

    const custom = new ParagraphStyle();
    custom.id = 'custom-style';
    custom.displayName = 'Custom Style';
    custom.parentStyleId = BUILT_IN_PARAGRAPH_STYLE_IDS.Title;
    custom.overrides.fontVariantLigatures = 'no-common-ligatures';
    custom.overrides.fontVariantAlternates = 'historical-forms';

    const duplicate = custom.clone();
    duplicate.displayName = 'Duplicate Style';

    const loaded = SaveService.LoadParagraphStyles_v1(
      [title, custom, duplicate].map(SaveService.SaveParagraphStyle),
      createDefaultParagraphStyles(),
    );
    const builtInIds = Object.values(BUILT_IN_PARAGRAPH_STYLE_IDS);

    expect(loaded.slice(0, builtInIds.length).map((style) => style.id)).toEqual(
      builtInIds,
    );
    expect(loaded).toHaveLength(builtInIds.length + 1);

    const loadedTitle = loaded.find(
      (style) => style.id === BUILT_IN_PARAGRAPH_STYLE_IDS.Title,
    );
    expect(loadedTitle?.overrides).toMatchObject({
      fontSize: 77,
      lineHeight: null,
      fontVariantCaps: null,
      fontVariantNumeric: 'oldstyle-nums',
    });

    const loadedCustom = loaded.at(-1);
    expect(loadedCustom?.displayName).toBe('Custom Style');
    expect(loadedCustom?.parentStyleId).toBe(
      BUILT_IN_PARAGRAPH_STYLE_IDS.Title,
    );
    expect(loadedCustom?.overrides).toMatchObject({
      fontVariantLigatures: 'no-common-ligatures',
      fontVariantAlternates: 'historical-forms',
    });
  });

  it('does not save the derived builtIn flag', () => {
    const style = new ParagraphStyle();

    style.id = BUILT_IN_PARAGRAPH_STYLE_IDS.Title;
    style.displayName = 'Title';

    expect(SaveService.SaveParagraphStyle(style)).not.toHaveProperty('builtIn');
  });

  it('fills missing built-in paragraph styles when only custom styles are saved', () => {
    const saved = createLegacyScore();
    const customStyle = new ParagraphStyle();

    customStyle.id = 'custom-style';
    customStyle.displayName = 'Custom Style';
    customStyle.parentStyleId = BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText;
    customStyle.overrides.fontSize = 99;

    saved.paragraphStyles = [SaveService.SaveParagraphStyle(customStyle)];

    const loaded = SaveService.LoadScore_v1(saved);
    const builtInIds = Object.values(BUILT_IN_PARAGRAPH_STYLE_IDS);

    expect(
      loaded.paragraphStyles
        .slice(0, builtInIds.length)
        .map((style) => style.id),
    ).toEqual(builtInIds);
    expect(loaded.paragraphStyles.at(-1)?.id).toBe('custom-style');
  });

  it('fills missing built-in paragraph styles when only one built-in style is saved', () => {
    const saved = createLegacyScore();
    const titleStyle = new ParagraphStyle();

    titleStyle.id = BUILT_IN_PARAGRAPH_STYLE_IDS.Title;
    titleStyle.displayName = 'Custom Title';
    titleStyle.parentStyleId = BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText;
    titleStyle.overrides.fontSize = 77;

    saved.paragraphStyles = [SaveService.SaveParagraphStyle(titleStyle)];

    const loaded = SaveService.LoadScore_v1(saved);
    const builtInIds = Object.values(BUILT_IN_PARAGRAPH_STYLE_IDS);

    expect(
      loaded.paragraphStyles
        .slice(0, builtInIds.length)
        .map((style) => style.id),
    ).toEqual(builtInIds);
    expect(
      resolveParagraphStyle(
        loaded.paragraphStyles,
        BUILT_IN_PARAGRAPH_STYLE_IDS.Title,
      ).fontSize,
    ).toBe(77);
  });

  it('fills a missing default-text style from legacy page setup text box defaults', () => {
    const saved = createLegacyScore({
      textBoxDefaultFontFamily: 'Minion Pro Semibold',
      textBoxDefaultFontStyle: 'italic',
      textBoxDefaultFontSize: 42,
      textBoxDefaultColor: '#123456',
      textBoxDefaultStrokeWidth: 3,
      textBoxDefaultLineHeight: 1.7,
    });
    const chapterStyle = new ParagraphStyle();

    chapterStyle.id = BUILT_IN_PARAGRAPH_STYLE_IDS.Chapter;
    chapterStyle.displayName = 'Chapter';
    chapterStyle.parentStyleId = BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText;

    saved.paragraphStyles = [SaveService.SaveParagraphStyle(chapterStyle)];

    const loaded = SaveService.LoadScore_v1(saved);
    const defaultParagraphStyle = resolveParagraphStyle(
      loaded.paragraphStyles,
      BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText,
    );

    expect(defaultParagraphStyle.fontFamily).toBe('Minion Pro');
    expect(defaultParagraphStyle.fontStyle).toBe('Semibold Italic');
    expect(defaultParagraphStyle.fontSize).toBe(42);
    expect(defaultParagraphStyle.color).toBe('#123456');
    expect(defaultParagraphStyle.strokeWidth).toBe(3);
    expect(defaultParagraphStyle.strokeColor).toBe('currentcolor');
    expect(defaultParagraphStyle.lineHeight).toBe(1.7);
  });

  it('keeps a saved built-in paragraph style instead of overwriting it with generated defaults', () => {
    const saved = createLegacyScore({
      textBoxDefaultFontFamily: 'Source Serif',
      textBoxDefaultFontStyle: 'italic',
      textBoxDefaultFontSize: 42,
    });
    const defaultParagraphStyle = new ParagraphStyle();

    defaultParagraphStyle.id = BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText;
    defaultParagraphStyle.displayName = 'Default Text';
    defaultParagraphStyle.overrides.fontFamily = 'Alegreya';
    defaultParagraphStyle.overrides.fontSize = 64;
    defaultParagraphStyle.overrides.fontStyle = 'Semibold';

    saved.paragraphStyles = [
      SaveService.SaveParagraphStyle(defaultParagraphStyle),
    ];

    const loaded = SaveService.LoadScore_v1(saved);
    const resolvedDefaultText = resolveParagraphStyle(
      loaded.paragraphStyles,
      BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText,
    );

    expect(resolvedDefaultText.fontFamily).toBe('Alegreya');
    expect(resolvedDefaultText.fontSize).toBe(64);
    expect(resolvedDefaultText.fontStyle).toBe('Semibold');
  });

  it('saves and loads paragraph-style stroke color', () => {
    const style = new ParagraphStyle();
    style.id = 'custom';
    style.displayName = 'Custom';
    style.overrides.strokeColor = 'currentcolor';

    const saved = SaveService.SaveParagraphStyle(style);
    const loaded = SaveService.LoadParagraphStyle_v1(saved);

    expect(saved.strokeColor).toBe('currentcolor');
    expect(loaded.overrides.strokeColor).toBe('currentcolor');
    expect(resolveParagraphStyle([loaded], loaded.id).strokeColor).toBe(
      'currentcolor',
    );
  });

  it('preserves legacy non-default text box styling as element overrides', () => {
    const legacy = new TextBoxElement_v1();

    legacy.useDefaultStyle = false;
    legacy.fontFamily = 'Minion Pro';
    legacy.fontSubfamily = 'Semibold';
    legacy.fontSize = 18;
    legacy.color = '#123456';
    legacy.strokeWidth = 2;
    legacy.strokeColor = '#223344';
    legacy.lineHeight = 1.5;

    const element = loadLegacyTextBox(legacy);

    expect(element.fontFamily).toBe('Minion Pro');
    expect(element.fontStyle).toBe('Semibold');
    expect(element.fontSize).toBe(18);
    expect(element.color).toBe('#123456');
    expect(element.strokeWidth).toBe(2);
    expect(element.strokeColor).toBe('#223344');
    expect(element.lineHeight).toBe(1.5);
  });

  it('keeps a legacy regular font style as an explicit override', () => {
    const paragraphStyles = createParagraphStylesWithBuiltInOverrides({
      [BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText]: { fontStyle: 'Italic' },
    });
    const legacy = new TextBoxElement_v1();

    legacy.useDefaultStyle = false;
    legacy.fontSubfamily = 'Regular';

    const element = loadLegacyTextBox(legacy, paragraphStyles);

    expect(element.fontStyle).toBe('Regular');
    expect(
      resolveElementParagraphStyle(paragraphStyles, element).fontStyle,
    ).toBe('Regular');
  });

  it('defaults legacy non-default text boxes to an explicit regular override', () => {
    const paragraphStyles = createParagraphStylesWithBuiltInOverrides({
      [BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText]: { fontStyle: 'Italic' },
    });
    const legacy = new TextBoxElement_v1();

    legacy.useDefaultStyle = false;

    const element = loadLegacyTextBox(legacy, paragraphStyles);

    expect(element.paragraphStyleId).toBe('default-text');
    expect(element.fontStyle).toBe('Regular');
    expect(
      resolveElementParagraphStyle(paragraphStyles, element).fontStyle,
    ).toBe('Regular');
  });

  it('keeps legacy css normal font style as an explicit regular override', () => {
    const paragraphStyles = createParagraphStylesWithBuiltInOverrides({
      [BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText]: { fontStyle: 'Italic' },
    });
    const legacy = new TextBoxElement_v1() as TextBoxElement_v1 & {
      fontStyle?: string;
    };

    legacy.useDefaultStyle = false;
    legacy.fontStyle = 'normal';

    const element = loadLegacyTextBox(legacy, paragraphStyles);

    expect(element.fontStyle).toBe('Regular');
    expect(
      resolveElementParagraphStyle(paragraphStyles, element).fontStyle,
    ).toBe('Regular');
  });

  it('keeps legacy css italic font style as an explicit italic override', () => {
    const paragraphStyles = createParagraphStylesWithBuiltInOverrides({
      [BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText]: { fontStyle: 'Regular' },
    });
    const legacy = new TextBoxElement_v1() as TextBoxElement_v1 & {
      fontStyle?: string;
    };

    legacy.useDefaultStyle = false;
    legacy.fontStyle = 'italic';

    const element = loadLegacyTextBox(legacy, paragraphStyles);

    expect(element.fontStyle).toBe('Italic');
    expect(
      resolveElementParagraphStyle(paragraphStyles, element).fontStyle,
    ).toBe('Italic');
  });

  it('combines legacy css font style with bold text box flags', () => {
    const paragraphStyles = createParagraphStylesWithBuiltInOverrides({
      [BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText]: { fontStyle: 'Italic' },
    });
    const legacyNormalBold = new TextBoxElement_v1() as TextBoxElement_v1 & {
      fontStyle?: string;
    };
    const legacyItalicBold = new TextBoxElement_v1() as TextBoxElement_v1 & {
      fontStyle?: string;
    };

    legacyNormalBold.useDefaultStyle = false;
    legacyNormalBold.fontStyle = 'normal';
    legacyNormalBold.bold = true;
    legacyItalicBold.useDefaultStyle = false;
    legacyItalicBold.fontStyle = 'italic';
    legacyItalicBold.bold = true;

    const normalBold = loadLegacyTextBox(legacyNormalBold, paragraphStyles);
    const italicBold = loadLegacyTextBox(legacyItalicBold, paragraphStyles);

    expect(normalBold.fontStyle).toBe('Bold');
    expect(italicBold.fontStyle).toBe('Bold Italic');
  });

  it('preserves legacy non-default text box styling when false was omitted', () => {
    const legacy = new TextBoxElement_v1();

    legacy.fontFamily = 'Minion Pro';
    legacy.fontSubfamily = 'Semibold';
    legacy.fontSize = 18;
    legacy.color = '#123456';
    legacy.strokeWidth = 2;
    legacy.strokeColor = '#223344';
    legacy.lineHeight = 1.5;

    const element = loadLegacyTextBox(legacy);

    expect(element.fontFamily).toBe('Minion Pro');
    expect(element.fontStyle).toBe('Semibold');
    expect(element.fontSize).toBe(18);
    expect(element.color).toBe('#123456');
    expect(element.strokeWidth).toBe(2);
    expect(element.strokeColor).toBe('#223344');
    expect(element.lineHeight).toBe(1.5);
  });

  it('loads only saved legacy text box overrides', () => {
    const legacy = new TextBoxElement_v1();

    legacy.useDefaultStyle = false;
    legacy.fontSize = 18;

    const element = loadLegacyTextBox(legacy);

    expect(element.fontFamily).toBeNull();
    expect(element.fontStyle).toBeNull();
    expect(element.fontSize).toBe(18);
    expect(element.color).toBeNull();
    expect(element.strokeWidth).toBeNull();
    expect(element.strokeColor).toBeNull();
    expect(element.lineHeight).toBeUndefined();
  });

  it('keeps legacy default-styled text boxes inherited', () => {
    const paragraphStyles = createParagraphStylesWithBuiltInOverrides({
      [BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText]: {
        fontFamily: 'Minion Pro',
        fontSize: 42,
        fontStyle: 'Semibold',
        color: '#654321',
        strokeWidth: 3,
        lineHeight: 1.7,
      },
    });
    const legacy = new TextBoxElement_v1();

    legacy.useDefaultStyle = true;
    legacy.fontFamily = 'Source Serif';
    legacy.fontSize = 16;
    legacy.color = '#000000';
    legacy.strokeWidth = 0;
    legacy.strokeColor = '#000000';

    const element = loadLegacyTextBox(legacy, paragraphStyles);

    expect(element.fontFamily).toBeNull();
    expect(element.fontSize).toBeNull();
    expect(element.fontStyle).toBeNull();
    expect(element.strokeWidth).toBeNull();
    expect(element.strokeColor).toBe('#000000');
    expect(element.color).toBeNull();
    expect(element.lineHeight).toBeUndefined();
  });

  it('loads saved paragraph-style text box overrides without useDefaultStyle', () => {
    const element = new TextBoxElement();
    const saved = new TextBoxElement_v1();

    saved.paragraphStyleId = 'title';
    saved.fontFamily = 'Minion Pro';
    saved.fontSubfamily = 'Semibold';
    saved.fontSize = 18;
    saved.color = '#123456';
    saved.strokeWidth = 2;
    saved.strokeColor = '#223344';
    saved.lineHeight = 1.5;

    SaveService.LoadTextBox_v1(element, saved);

    expect(element.paragraphStyleId).toBe('title');
    expect(element.fontFamily).toBe('Minion Pro');
    expect(element.fontStyle).toBe('Semibold');
    expect(element.fontSize).toBe(18);
    expect(element.color).toBe('#123456');
    expect(element.strokeWidth).toBe(2);
    expect(element.strokeColor).toBe('#223344');
    expect(element.lineHeight).toBe(1.5);
  });

  it('loads only saved paragraph-style text box overrides', () => {
    const element = new TextBoxElement();
    const saved = new TextBoxElement_v1();

    saved.paragraphStyleId = 'title';
    saved.fontSize = 18;

    SaveService.LoadTextBox_v1(element, saved);

    expect(element.paragraphStyleId).toBe('title');
    expect(element.fontFamily).toBeNull();
    expect(element.fontStyle).toBeNull();
    expect(element.fontSize).toBe(18);
    expect(element.color).toBeNull();
    expect(element.strokeWidth).toBeNull();
    expect(element.lineHeight).toBeUndefined();
  });

  it('keeps saved paragraph-style text boxes inherited when no overrides exist', () => {
    const element = new TextBoxElement();
    const saved = new TextBoxElement_v1();

    saved.paragraphStyleId = 'title';

    SaveService.LoadTextBox_v1(element, saved);

    expect(element.paragraphStyleId).toBe('title');
    expect(element.fontFamily).toBeNull();
    expect(element.fontSize).toBeNull();
    expect(element.fontStyle).toBeNull();
    expect(element.strokeWidth).toBeNull();
    expect(element.strokeColor).toBeNull();
    expect(element.color).toBeNull();
    expect(element.lineHeight).toBeUndefined();
  });

  it('saves and loads paragraph-style alignment', () => {
    const style = new ParagraphStyle();
    style.id = 'custom';
    style.displayName = 'Custom';
    style.overrides.alignment = TextBoxAlignment.Right;

    const saved = SaveService.SaveParagraphStyle(style);
    const loaded = SaveService.LoadParagraphStyle_v1(saved);

    expect(saved.alignment).toBe(TextBoxAlignment.Right);
    expect(loaded.overrides.alignment).toBe(TextBoxAlignment.Right);
  });

  it('saves and loads paragraph-style text decoration', () => {
    const style = new ParagraphStyle();
    style.id = 'custom';
    style.displayName = 'Custom';
    style.overrides.textDecoration = 'underline';

    const saved = SaveService.SaveParagraphStyle(style);
    const loaded = SaveService.LoadParagraphStyle_v1(saved);

    expect(saved.textDecoration).toBe('underline');
    expect(loaded.overrides.textDecoration).toBe('underline');
    expect(resolveParagraphStyle([loaded], loaded.id).textDecoration).toBe(
      'underline',
    );
  });

  it('loads old paragraph styles without text decoration as null', () => {
    const saved = new ParagraphStyle_v1();
    saved.id = 'legacy';
    saved.displayName = 'Legacy';

    const loaded = SaveService.LoadParagraphStyle_v1(saved);

    expect(
      resolveParagraphStyle([loaded], loaded.id).textDecoration,
    ).toBeNull();
    expect(resolveParagraphStyle([loaded], loaded.id).strokeColor).toBe(
      'currentcolor',
    );
  });

  it('saves and loads paragraph-style font variants, including explicit normal', () => {
    const style = new ParagraphStyle();
    style.id = 'custom';
    style.displayName = 'Custom';
    style.overrides.fontVariantCaps = 'all-small-caps';
    style.overrides.fontVariantNumeric = 'oldstyle-nums proportional-nums';
    // An explicit normal that defeats an inherited value.
    style.overrides.fontVariantLigatures = null;
    // The styleset/character-variant idents are raw feature tags and the
    // single-alternate idents are alternate indices, stored verbatim.
    style.overrides.fontVariantAlternates =
      'stylistic(stylistic-1) historical-forms styleset(ss01, ss06) character-variant(cv03, cv27) swash(swash-1) ornaments(ornaments-2) annotation(annotation-3)';

    const saved = SaveService.SaveParagraphStyle(style);
    const loaded = SaveService.LoadParagraphStyle_v1(saved);

    expect(saved.fontVariantCaps).toBe('all-small-caps');
    expect(saved.fontVariantNumeric).toBe('oldstyle-nums proportional-nums');
    expect(saved.fontVariantLigatures).toBeNull();
    expect(saved.fontVariantAlternates).toBe(
      'stylistic(stylistic-1) historical-forms styleset(ss01, ss06) character-variant(cv03, cv27) swash(swash-1) ornaments(ornaments-2) annotation(annotation-3)',
    );
    expect(loaded.overrides.fontVariantCaps).toBe('all-small-caps');
    expect(loaded.overrides.fontVariantNumeric).toBe(
      'oldstyle-nums proportional-nums',
    );
    expect(loaded.overrides.fontVariantLigatures).toBeNull();
    expect(loaded.overrides.fontVariantAlternates).toBe(
      'stylistic(stylistic-1) historical-forms styleset(ss01, ss06) character-variant(cv03, cv27) swash(swash-1) ornaments(ornaments-2) annotation(annotation-3)',
    );

    const unset = SaveService.LoadParagraphStyle_v1(new ParagraphStyle_v1());

    expect(unset.overrides.fontVariantCaps).toBeUndefined();
    expect(unset.overrides.fontVariantNumeric).toBeUndefined();
    expect(unset.overrides.fontVariantLigatures).toBeUndefined();
    expect(unset.overrides.fontVariantAlternates).toBeUndefined();
  });

  it('saves and loads text-box font variants', () => {
    const element = new TextBoxElement();
    element.fontVariantCaps = 'small-caps';
    element.fontVariantNumeric = 'normal';
    element.fontVariantAlternates = 'historical-forms';

    const saved = new TextBoxElement_v1();
    SaveService.SaveTextBox(saved, element);

    expect(saved.fontVariantCaps).toBe('small-caps');
    expect(saved.fontVariantNumeric).toBe('normal');
    expect(saved.fontVariantLigatures).toBeUndefined();
    expect(saved.fontVariantAlternates).toBe('historical-forms');

    const loaded = new TextBoxElement();
    SaveService.LoadTextBox_v1(loaded, saved);

    expect(loaded.fontVariantCaps).toBe('small-caps');
    expect(loaded.fontVariantNumeric).toBe('normal');
    expect(loaded.fontVariantLigatures).toBeNull();
    expect(loaded.fontVariantAlternates).toBe('historical-forms');
  });

  it('saves and loads drop-cap font variants', () => {
    const element = new DropCapElement();
    element.fontVariantCaps = 'small-caps';
    element.fontVariantNumeric = 'normal';
    element.fontVariantAlternates = 'historical-forms';

    const saved = new DropCapElement_v1();
    SaveService.SaveDropCap(saved, element);

    expect(saved.fontVariantCaps).toBe('small-caps');
    expect(saved.fontVariantNumeric).toBe('normal');
    expect(saved.fontVariantLigatures).toBeUndefined();
    expect(saved.fontVariantAlternates).toBe('historical-forms');

    const loaded = new DropCapElement();
    SaveService.LoadDropCap_v1(loaded, saved, new PageSetup());

    expect(loaded.fontVariantCaps).toBe('small-caps');
    expect(loaded.fontVariantNumeric).toBe('normal');
    expect(loaded.fontVariantLigatures).toBeNull();
    expect(loaded.fontVariantAlternates).toBe('historical-forms');
  });

  it('saves and loads per-note lyric font variants', () => {
    const element = new NoteElement();
    element.lyricsFontVariantCaps = 'small-caps';
    element.lyricsFontVariantNumeric = 'normal';
    element.lyricsFontVariantAlternates = 'historical-forms';

    const saved = new NoteElement_v1();
    SaveService.SaveNote(saved, element);

    expect(saved.lyricsFontVariantCaps).toBe('small-caps');
    expect(saved.lyricsFontVariantNumeric).toBe('normal');
    expect(saved.lyricsFontVariantLigatures).toBeUndefined();
    expect(saved.lyricsFontVariantAlternates).toBe('historical-forms');

    const loaded = new NoteElement();
    SaveService.LoadNote_v1(loaded, saved);

    expect(loaded.lyricsFontVariantCaps).toBe('small-caps');
    expect(loaded.lyricsFontVariantNumeric).toBe('normal');
    expect(loaded.lyricsFontVariantLigatures).toBeNull();
    expect(loaded.lyricsFontVariantAlternates).toBe('historical-forms');
  });

  it('defaults missing text-box alignment to the paragraph style', () => {
    const element = new TextBoxElement();
    const saved = new TextBoxElement_v1();
    const paragraphStyles = [new ParagraphStyle()];

    paragraphStyles[0].id = BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText;
    paragraphStyles[0].overrides.alignment = TextBoxAlignment.Center;
    saved.paragraphStyleId = BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText;
    saved.alignment = undefined;

    SaveService.LoadTextBox_v1(element, saved);

    expect(element.alignment).toBeNull();
    expect(
      resolveElementParagraphStyle(paragraphStyles, element).alignment,
    ).toBe(TextBoxAlignment.Center);
  });

  it('round-trips note, text box, and drop cap stroke colors', () => {
    (globalThis as { APP_VERSION?: string }).APP_VERSION = 'test';
    const score = new Score();
    const note = new NoteElement();
    const textBox = new TextBoxElement();
    const dropCap = new DropCapElement();

    note.lyrics = 'la';
    note.lyricsStrokeColor = 'currentcolor';
    textBox.strokeColor = '#123456';
    dropCap.strokeColor = '#654321';

    score.staff.elements.push(note, textBox, dropCap);

    const saved = SaveService.SaveScoreToJson(score);
    const loaded = SaveService.LoadScore_v1(saved);
    const loadedNote = loaded.staff.elements[0] as NoteElement;
    const loadedTextBox = loaded.staff.elements[1] as TextBoxElement;
    const loadedDropCap = loaded.staff.elements[2] as DropCapElement;
    const savedNote = saved.staff.elements[0] as NoteElement_v1;
    const savedTextBox = saved.staff.elements[1] as TextBoxElement_v1;
    const savedDropCap = saved.staff.elements[2] as DropCapElement_v1;

    expect(savedNote.lyricsStrokeColor).toBe('currentcolor');
    expect(savedTextBox.strokeColor).toBe('#123456');
    expect(savedDropCap.strokeColor).toBe('#654321');
    expect(loadedNote.lyricsStrokeColor).toBe('currentcolor');
    expect(loadedTextBox.strokeColor).toBe('#123456');
    expect(loadedDropCap.strokeColor).toBe('#654321');
    expect(
      resolveElementParagraphStyle(loaded.paragraphStyles, loadedTextBox)
        .strokeColor,
    ).toBe('#123456');
    expect(
      resolveElementParagraphStyle(loaded.paragraphStyles, loadedDropCap)
        .strokeColor,
    ).toBe('#654321');
  });

  it('round-trips custom Initial Martyria styles and style references', () => {
    const score = new Score();
    const base = styleFromWording('englishModeNamesWithSign');
    if (
      base.structure.modeIdentificationMethod ===
      INITIAL_MARTYRIA_MODE_IDENTIFICATION_METHODS.ModeSign
    ) {
      throw new Error('Expected a text style');
    }
    const customStyle = createInitialMartyriaStyle({
      displayName: 'Parish books',
      structure: {
        ...base.structure,
        numeralKind: INITIAL_MARTYRIA_NUMERAL_KINDS.Cardinal,
        numeralStyle: INITIAL_MARTYRIA_NUMERAL_STYLES.RomanNumerals,
        numeralQualifier: INITIAL_MARTYRIA_NUMERAL_QUALIFIERS.Postnominal,
        transliterateNoteNames: true,
      },
      paragraphStyleId: BUILT_IN_PARAGRAPH_STYLE_IDS.Title,
      greekParagraphStyleId: BUILT_IN_PARAGRAPH_STYLE_IDS.Subtitle,
      useOrdinalForms: false,
      lettering: INITIAL_MARTYRIA_LETTERINGS.Text,
    });
    score.initialMartyriaStyles = [customStyle];
    score.defaultInitialMartyriaStyleId = customStyle.id;

    const inherited = new ModeKeyElement();
    const overridden = new ModeKeyElement();
    overridden.fontSize = 30;
    overridden.color = '#abcdef';
    overridden.strokeWidth = 0.5;
    const unknown = new ModeKeyElement();
    unknown.initialMartyriaStyleId = 'deleted';
    score.staff.elements = [inherited, overridden, unknown];

    const saved = SaveService.SaveScoreToJson(score);
    const loaded = SaveService.LoadScore_v1(saved);
    const savedModeKeys = saved.staff.elements as ModeKeyElement_v1[];
    const loadedModeKeys = loaded.staff.elements as ModeKeyElement[];

    expect(saved.initialMartyriaStyles).toHaveLength(1);
    expect(saved.initialMartyriaStyles![0]).toEqual({
      id: customStyle.id,
      displayName: 'Parish books',
      structure: customStyle.structure,
      paragraphStyleId: BUILT_IN_PARAGRAPH_STYLE_IDS.Title,
      greekParagraphStyleId: BUILT_IN_PARAGRAPH_STYLE_IDS.Subtitle,
      useOrdinalForms: false,
      lettering: INITIAL_MARTYRIA_LETTERINGS.Text,
    });
    expect(saved.defaultInitialMartyriaStyleId).toBe(customStyle.id);
    // The default is the score's, not a page setting.
    expect(saved.pageSetup).not.toHaveProperty('initialMartyriaStyleId');
    expect(saved.pageSetup.modeKeyDefaultColor).toBeUndefined();
    expect(saved.pageSetup.modeKeyDefaultFontSize).toBeUndefined();
    expect(savedModeKeys[0].initialMartyriaStyleId).toBeUndefined();
    expect(savedModeKeys[0].color).toBeUndefined();
    expect(savedModeKeys[0].fontSize).toBeUndefined();
    expect(savedModeKeys[0].strokeWidth).toBeUndefined();
    expect(savedModeKeys[1]).toMatchObject({
      color: '#abcdef',
      fontSize: 30,
      strokeWidth: 0.5,
    });
    expect(savedModeKeys[2].initialMartyriaStyleId).toBe('deleted');

    expect(loaded.initialMartyriaStyles).toEqual([customStyle]);
    expect(loaded.defaultInitialMartyriaStyleId).toBe(customStyle.id);
    expect(loadedModeKeys[0].initialMartyriaStyleId).toBeNull();
    expect(loadedModeKeys[0].color).toBeNull();
    expect(loadedModeKeys[0].fontSize).toBeNull();
    expect(loadedModeKeys[0].strokeWidth).toBeNull();
    expect(loadedModeKeys[1]).toMatchObject({
      color: '#abcdef',
      fontSize: 30,
      strokeWidth: 0.5,
    });
    // A mode key naming no style of the score follows its default instead.
    expect(loadedModeKeys[2].initialMartyriaStyleId).toBeNull();
  });

  it('round-trips an Initial Martyria style with an independent Greek paragraph style', () => {
    const score = new Score();
    const greekParagraphStyle = new ParagraphStyle();
    greekParagraphStyle.displayName = 'Greek Martyria';
    greekParagraphStyle.overrides = {
      fontFamily: 'GFS Porson',
      fontSize: 16,
    };
    score.paragraphStyles.push(greekParagraphStyle);
    const base = styleFromWording('englishModeNamesWithSign');
    const customStyle = createInitialMartyriaStyle({
      displayName: 'Greek typography',
      structure: base.structure,
      paragraphStyleId: base.paragraphStyleId,
      greekParagraphStyleId: greekParagraphStyle.id,
      useOrdinalForms: true,
      lettering: INITIAL_MARTYRIA_LETTERINGS.Text,
    });
    score.initialMartyriaStyles = [customStyle];
    score.defaultInitialMartyriaStyleId = customStyle.id;

    const saved = SaveService.SaveScoreToJson(score);
    const loaded = SaveService.LoadScore_v1(saved);

    expect(saved.initialMartyriaStyles![0]).toMatchObject({
      greekParagraphStyleId: greekParagraphStyle.id,
    });
    expect(loaded.initialMartyriaStyles).toEqual([customStyle]);
  });

  it('round-trips sign-only Initial Martyria styles without printed-number fields', () => {
    const score = new Score();
    const base = styleFromWording('romanianTraditionalSign');
    const customStyle = createInitialMartyriaStyle({
      ...base,
      displayName: 'Parish sign',
    });
    score.initialMartyriaStyles = [customStyle];
    score.defaultInitialMartyriaStyleId = customStyle.id;

    const saved = SaveService.SaveScoreToJson(score);
    const loaded = SaveService.LoadScore_v1(saved);
    const savedStructure = saved.initialMartyriaStyles![0].structure;

    expect(savedStructure).not.toHaveProperty('numeralStyle');
    expect(savedStructure).not.toHaveProperty('numberingSystem');
    expect(loaded.initialMartyriaStyles).toEqual([customStyle]);
  });

  it('round-trips the sign group alone without mode-name axes', () => {
    const score = new Score();
    const customStyle = createInitialMartyriaStyle({
      ...styleFromWording('classic'),
      displayName: 'Bare neume font',
      structure: attestedStructures['greek-mode-sign-alone'],
    });
    score.initialMartyriaStyles = [customStyle];
    score.defaultInitialMartyriaStyleId = customStyle.id;

    const saved = SaveService.SaveScoreToJson(score);
    const loaded = SaveService.LoadScore_v1(saved);
    const savedStructure = saved.initialMartyriaStyles![0].structure;

    expect(customStyle.lettering).toBe(INITIAL_MARTYRIA_LETTERINGS.MusicFont);
    for (const axis of [
      'labelVariant',
      'numeralKind',
      'numeralQualifier',
      'modeNamingScheme',
    ]) {
      expect(savedStructure).not.toHaveProperty(axis);
    }
    expect(loaded.initialMartyriaStyles).toEqual([customStyle]);
  });

  it('round-trips the label variant', () => {
    const score = new Score();
    const base = styleFromWording('englishToneNumberWithSign');
    const customStyle = createInitialMartyriaStyle({
      ...base,
      displayName: 'Tone with sign',
    });
    score.initialMartyriaStyles = [customStyle];
    score.defaultInitialMartyriaStyleId = customStyle.id;

    const saved = SaveService.SaveScoreToJson(score);
    const loaded = SaveService.LoadScore_v1(saved);

    expect(saved.initialMartyriaStyles![0].structure).toMatchObject({
      labelVariant: INITIAL_MARTYRIA_LABEL_VARIANTS.Tone,
    });
    expect(loaded.initialMartyriaStyles).toEqual([customStyle]);
  });

  it('drops a style whose label variant its language does not offer', () => {
    const score = new Score();
    const base = styleFromWording('spanishTonoNumber');
    const customStyle = createInitialMartyriaStyle({
      ...base,
      displayName: 'Unknown word',
    });
    score.initialMartyriaStyles = [customStyle];
    score.defaultInitialMartyriaStyleId = customStyle.id;

    const saved = SaveService.SaveScoreToJson(score);
    saved.initialMartyriaStyles![0].structure.labelVariant =
      INITIAL_MARTYRIA_LABEL_VARIANTS.Tone;
    const loaded = SaveService.LoadScore_v1(saved);

    expect(
      loaded.initialMartyriaStyles.some((style) => style.id === customStyle.id),
    ).toBe(false);
  });

  it('drops known but unsupported saved Initial Martyria styles', () => {
    const score = new Score();
    const base = styleFromWording('englishModeNamesWithSign');
    const customStyle = createInitialMartyriaStyle({
      ...base,
      displayName: 'Invalid custom style',
    });
    score.initialMartyriaStyles = [customStyle];
    score.defaultInitialMartyriaStyleId = customStyle.id;

    const saved = SaveService.SaveScoreToJson(score);
    const savedStyle = saved.initialMartyriaStyles![0];
    savedStyle.structure.numeralKind = INITIAL_MARTYRIA_NUMERAL_KINDS.Cardinal;
    savedStyle.structure.numeralQualifier =
      INITIAL_MARTYRIA_NUMERAL_QUALIFIERS.Prenominal;

    const loaded = SaveService.LoadScore_v1(saved);

    expectDefaultNeumeFontStyle(loaded);
  });

  it('loads clipboard Initial Martyria styles as a file load does', () => {
    const base = styleFromWording('englishModeNamesWithSign');
    const sourceParagraphStyle = new ParagraphStyle();
    sourceParagraphStyle.id = 'source-initial-martyria';
    sourceParagraphStyle.displayName = 'Source';
    const supported = createInitialMartyriaStyle({
      ...base,
      displayName: 'Supported',
      paragraphStyleId: sourceParagraphStyle.id,
    });
    const unsupported = createInitialMartyriaStyle({
      ...base,
      displayName: 'Unsupported',
    });
    const savedUnsupported = SaveService.SaveInitialMartyriaStyle(unsupported);
    savedUnsupported.structure.numeralKind =
      INITIAL_MARTYRIA_NUMERAL_KINDS.Cardinal;
    savedUnsupported.structure.numeralQualifier =
      INITIAL_MARTYRIA_NUMERAL_QUALIFIERS.Prenominal;

    const loaded = SaveService.LoadInitialMartyriaStyles_v1(
      JSON.parse(
        JSON.stringify([
          SaveService.SaveInitialMartyriaStyle(supported),
          savedUnsupported,
        ]),
      ),
      [...createDefaultParagraphStyles(), sourceParagraphStyle],
    );

    expect(loaded).toEqual([supported]);
  });

  it('loads only the first Initial Martyria style with a given id', () => {
    const score = new Score();
    const base = styleFromWording('englishModeNames');
    const first = createInitialMartyriaStyle({
      ...base,
      displayName: 'Parish books',
    });
    const duplicateId = createInitialMartyriaStyle({
      ...base,
      displayName: 'Other books',
    });
    duplicateId.id = first.id;
    score.initialMartyriaStyles = [first, duplicateId];
    score.defaultInitialMartyriaStyleId = first.id;
    const saved = SaveService.SaveScoreToJson(score);

    const loaded = SaveService.LoadScore_v1(saved);

    expect(loaded.initialMartyriaStyles).toEqual([first]);
  });

  it('gives a score whose default names none of its styles a Neume Font default', () => {
    const score = new Score();
    score.initialMartyriaStyles = [];
    score.defaultInitialMartyriaStyleId = 'deleted';

    const saved = SaveService.SaveScoreToJson(score);

    expect(saved.initialMartyriaStyles).toBeUndefined();
    expectDefaultNeumeFontStyle(SaveService.LoadScore_v1(saved));
  });

  it('gives new scores a Neume Font style of their own as the default', () => {
    const score = new Score();
    expectDefaultNeumeFontStyle(score);

    const loaded = SaveService.LoadScore_v1(SaveService.SaveScoreToJson(score));

    expect(loaded.initialMartyriaStyles).toEqual(score.initialMartyriaStyles);
    expect(loaded.defaultInitialMartyriaStyleId).toBe(
      score.defaultInitialMartyriaStyleId,
    );
  });

  it('loads scores without Initial Martyria style references as Neume Font', () => {
    const score = new Score();
    score.staff.elements = [new ModeKeyElement()];
    const saved = SaveService.SaveScoreToJson(score);
    delete saved.initialMartyriaStyles;
    delete saved.defaultInitialMartyriaStyleId;
    delete (saved.staff.elements[0] as ModeKeyElement_v1)
      .initialMartyriaStyleId;

    const loaded = SaveService.LoadScore_v1(saved);

    expectDefaultNeumeFontStyle(loaded);
    expect(
      (loaded.staff.elements[0] as ModeKeyElement).initialMartyriaStyleId,
    ).toBeNull();
  });

  it('drops Initial Martyria styles and references this version cannot resolve', () => {
    const score = new Score();
    const element = new ModeKeyElement();
    score.staff.elements = [element];
    const base = styleFromWording('englishModeNames');
    const futureStyle: InitialMartyriaStyle = {
      ...base,
      id: 'future',
      displayName: 'Future',
    };
    score.initialMartyriaStyles = [futureStyle];
    score.defaultInitialMartyriaStyleId = futureStyle.id;
    const saved = SaveService.SaveScoreToJson(score);
    saved.initialMartyriaStyles![0].structure.numeralStyle = 'binary';
    (saved.staff.elements[0] as ModeKeyElement_v1).initialMartyriaStyleId =
      'deleted';

    const loaded = SaveService.LoadScore_v1(saved);

    expectDefaultNeumeFontStyle(loaded);
    expect(
      (loaded.staff.elements[0] as ModeKeyElement).initialMartyriaStyleId,
    ).toBeNull();
  });

  it('falls back to the built-in Initial Martyria paragraph style for an unknown paragraph style', () => {
    const score = new Score();
    const base = styleFromWording('englishModeNames');
    const customStyle = createInitialMartyriaStyle({
      ...base,
      displayName: 'Orphaned',
      paragraphStyleId: 'deleted-paragraph-style',
      greekParagraphStyleId: 'deleted-greek-paragraph-style',
    });
    score.initialMartyriaStyles = [customStyle];

    const loaded = SaveService.LoadScore_v1(SaveService.SaveScoreToJson(score));

    expect(loaded.initialMartyriaStyles[0].paragraphStyleId).toBe(
      BUILT_IN_PARAGRAPH_STYLE_IDS.InitialMartyria,
    );
    expect(loaded.initialMartyriaStyles[0].greekParagraphStyleId).toBe(
      BUILT_IN_PARAGRAPH_STYLE_IDS.InitialMartyriaGreek,
    );
  });

  it('loads a legacy score without mode key styling as Neume Font', () => {
    const modeKey = new ModeKeyElement_v1();
    modeKey.useDefaultStyle = true;
    modeKey.color = '#ED0000';
    modeKey.fontSize = Unit.fromPt(20);
    modeKey.strokeWidth = 0;
    modeKey.heightAdjustment = 0;
    const saved = createLegacyScore({
      modeKeyDefaultColor: '#ED0000',
      modeKeyDefaultFontSize: Unit.fromPt(20),
      modeKeyDefaultStrokeWidth: 0,
      modeKeyDefaultHeightAdjustment: 0,
    });
    saved.staff.elements = [modeKey];

    const loaded = SaveService.LoadScore_v1(saved);
    const loadedModeKey = loaded.staff.elements[0] as ModeKeyElement;

    expectDefaultNeumeFontStyle(loaded);
    expect(
      loaded.paragraphStyles
        .filter(
          (style) =>
            style.id === BUILT_IN_PARAGRAPH_STYLE_IDS.InitialMartyria ||
            style.id === BUILT_IN_PARAGRAPH_STYLE_IDS.InitialMartyriaGreek,
        )
        .map((style) => ({
          id: style.id,
          parentStyleId: style.parentStyleId,
          overrides: style.overrides,
        })),
    ).toEqual([
      {
        id: BUILT_IN_PARAGRAPH_STYLE_IDS.InitialMartyria,
        parentStyleId: BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText,
        overrides: {
          color: '#ED0000',
          fontSize: Unit.fromPt(14.5),
          lineHeight: 2,
        },
      },
      {
        id: BUILT_IN_PARAGRAPH_STYLE_IDS.InitialMartyriaGreek,
        parentStyleId: BUILT_IN_PARAGRAPH_STYLE_IDS.InitialMartyria,
        overrides: { fontFamily: 'GFS Didot' },
      },
    ]);
    expect(loadedModeKey.initialMartyriaStyleId).toBeNull();
    expect(loadedModeKey.color).toBeNull();
    expect(loadedModeKey.fontSize).toBeNull();
    expect(loadedModeKey.strokeWidth).toBeNull();
  });

  it.each(['NeanesStathisSeries', 'NeanesStathisSeriesLegacy'])(
    'migrates the legacy %s music font to GFS Porson for Greek initial martyria text',
    (neumeDefaultFontFamily) => {
      const greekInitialMartyriaStyle = loadLegacyBuiltInStyle(
        BUILT_IN_PARAGRAPH_STYLE_IDS.InitialMartyriaGreek,
        { neumeDefaultFontFamily },
      );

      expect(greekInitialMartyriaStyle.fontFamily).toBe('GFS Porson');
    },
  );

  it('migrates legacy color, size, and outline to Initial Martyria', () => {
    const initialMartyriaStyle = loadLegacyBuiltInStyle(
      BUILT_IN_PARAGRAPH_STYLE_IDS.InitialMartyria,
      {
        modeKeyDefaultColor: '#000000',
        modeKeyDefaultFontSize: Unit.fromPt(24),
        modeKeyDefaultStrokeWidth: 2,
        modeKeyDefaultHeightAdjustment: 5,
      },
    );

    expect(initialMartyriaStyle.color).toBe('#000000');
    expect(initialMartyriaStyle.fontSize).toBeCloseTo(
      (Unit.fromPt(24) * 14.5) / 20,
    );
    expect(initialMartyriaStyle.strokeWidth).toBe(2);
    expect(initialMartyriaStyle.fontFamily).toBe('Source Serif');

    const greekInitialMartyriaStyle = loadLegacyBuiltInStyle(
      BUILT_IN_PARAGRAPH_STYLE_IDS.InitialMartyriaGreek,
      {
        modeKeyDefaultColor: '#000000',
        modeKeyDefaultFontSize: Unit.fromPt(24),
        modeKeyDefaultStrokeWidth: 2,
        modeKeyDefaultHeightAdjustment: 5,
      },
    );

    expect(greekInitialMartyriaStyle).toMatchObject({
      fontFamily: 'GFS Didot',
      fontSize: expect.closeTo((Unit.fromPt(24) * 14.5) / 20),
      color: '#000000',
      strokeWidth: 2,
    });

    const score = SaveService.LoadScore_v1(
      createLegacyScore({
        modeKeyDefaultColor: '#000000',
        modeKeyDefaultFontSize: Unit.fromPt(24),
        modeKeyDefaultStrokeWidth: 2,
        modeKeyDefaultHeightAdjustment: 5,
      }),
    );
    expect(
      score.paragraphStyles.find(
        (style) => style.id === BUILT_IN_PARAGRAPH_STYLE_IDS.InitialMartyria,
      )!.overrides,
    ).toEqual({
      fontSize: expect.closeTo((Unit.fromPt(24) * 14.5) / 20),
      lineHeight: 2,
      strokeWidth: 2,
    });
    expect(
      score.paragraphStyles.find(
        (style) =>
          style.id === BUILT_IN_PARAGRAPH_STYLE_IDS.InitialMartyriaGreek,
      )!.overrides,
    ).toEqual({ fontFamily: 'GFS Didot' });
    expect(
      resolveScoreInitialMartyriaStyle({
        paragraphStyles: score.paragraphStyles,
        initialMartyriaStyles: score.initialMartyriaStyles,
        defaultInitialMartyriaStyleId: score.defaultInitialMartyriaStyleId,
      }).primaryAppearance,
    ).toMatchObject({
      fontSize: expect.closeTo((Unit.fromPt(24) * 14.5) / 20),
      color: '#000000',
      strokeWidth: 2,
    });
  });

  it('migrates legacy mode key element styling to element overrides', () => {
    const custom = new ModeKeyElement_v1();
    custom.useDefaultStyle = undefined;
    custom.color = '#123456';
    custom.fontSize = Unit.fromPt(20);
    custom.strokeWidth = 0;
    custom.heightAdjustment = 3;
    const customMatchingDefaults = new ModeKeyElement_v1();
    customMatchingDefaults.useDefaultStyle = undefined;
    customMatchingDefaults.color = '#ED0000';
    customMatchingDefaults.fontSize = Unit.fromPt(30);
    customMatchingDefaults.strokeWidth = 1;
    const usingDefaults = new ModeKeyElement_v1();
    usingDefaults.useDefaultStyle = true;
    usingDefaults.color = '#123456';
    usingDefaults.fontSize = Unit.fromPt(40);
    usingDefaults.strokeWidth = 3;
    const saved = createLegacyScore({
      modeKeyDefaultColor: '#ED0000',
      modeKeyDefaultFontSize: Unit.fromPt(30),
      modeKeyDefaultStrokeWidth: 0,
      modeKeyDefaultHeightAdjustment: 0,
    });
    saved.staff.elements = [custom, customMatchingDefaults, usingDefaults];

    const loaded = SaveService.LoadScore_v1(saved);
    const [loadedCustom, loadedMatching, loadedUsingDefaults] = loaded.staff
      .elements as ModeKeyElement[];

    expect(loadedCustom.color).toBe('#123456');
    expect(loadedCustom.fontSize).toBeCloseTo((Unit.fromPt(20) * 14.5) / 20);
    expect(loadedCustom.strokeWidth).toBeNull();

    expect(loadedMatching.color).toBeNull();
    expect(loadedMatching.fontSize).toBeNull();
    expect(loadedMatching.strokeWidth).toBe(1);

    expect(loadedUsingDefaults.color).toBeNull();
    expect(loadedUsingDefaults.fontSize).toBeNull();
    expect(loadedUsingDefaults.strokeWidth).toBeNull();

    const resaved = SaveService.SaveScoreToJson(loaded);
    const resavedCustom = resaved.staff.elements[0] as ModeKeyElement_v1;
    expect(resavedCustom.useDefaultStyle).toBeUndefined();
    expect(resavedCustom.heightAdjustment).toBeUndefined();
    expect(resaved.pageSetup.modeKeyDefaultColor).toBeUndefined();
  });

  it('migrates legacy mode key element styling without legacy page setup defaults', () => {
    const custom = new ModeKeyElement_v1();
    custom.color = '#123456';
    custom.fontSize = Unit.fromPt(30);
    const usingDefaults = new ModeKeyElement_v1();
    usingDefaults.useDefaultStyle = true;
    usingDefaults.color = '#123456';
    usingDefaults.fontSize = Unit.fromPt(40);
    const saved = createLegacyScore();
    saved.staff.elements = [custom, usingDefaults];

    const loaded = SaveService.LoadScore_v1(saved);
    const [loadedCustom, loadedUsingDefaults] = loaded.staff
      .elements as ModeKeyElement[];

    expect(loadedCustom.color).toBe('#123456');
    expect(loadedCustom.fontSize).toBeCloseTo((Unit.fromPt(30) * 14.5) / 20);
    expect(loadedUsingDefaults.color).toBeNull();
    expect(loadedUsingDefaults.fontSize).toBeNull();
  });

  it('migrates legacy mode key element styling in footnotes', () => {
    const custom = new ModeKeyElement_v1();
    custom.color = '#123456';
    custom.fontSize = Unit.fromPt(40);
    const usingDefaults = new ModeKeyElement_v1();
    usingDefaults.useDefaultStyle = true;
    usingDefaults.color = '#123456';
    usingDefaults.fontSize = Unit.fromPt(40);
    const footnote = new Footnote_v1();
    footnote.id = 'footnote';
    footnote.staff.elements = [custom, usingDefaults];
    const saved = createLegacyScore();
    saved.footnotes = [footnote];

    const loaded = SaveService.LoadScore_v1(saved);
    const [loadedCustom, loadedUsingDefaults] = loaded.footnotes[0].staff
      .elements as ModeKeyElement[];

    expect(loadedCustom.color).toBe('#123456');
    expect(loadedCustom.fontSize).toBeCloseTo((Unit.fromPt(40) * 14.5) / 20);
    expect(loadedUsingDefaults.color).toBeNull();
    expect(loadedUsingDefaults.fontSize).toBeNull();
  });

  it('carries legacy mode key typography from saved page setup defaults', () => {
    const savedDefault = new PageSetup_v1();
    savedDefault.modeKeyDefaultColor = '#123456';
    savedDefault.modeKeyDefaultFontSize = Unit.fromPt(40);
    savedDefault.modeKeyDefaultStrokeWidth = 2;

    const styles =
      SaveService.CreateDefaultParagraphStylesForPageSetupDefault(savedDefault);

    expect(
      resolveParagraphStyle(
        styles,
        BUILT_IN_PARAGRAPH_STYLE_IDS.InitialMartyriaGreek,
      ),
    ).toMatchObject({
      color: '#123456',
      fontSize: expect.closeTo((Unit.fromPt(40) * 14.5) / 20),
      strokeWidth: 2,
    });
    expect(
      SaveService.CreateDefaultParagraphStylesForPageSetupDefault(
        new PageSetup_v1(),
      ),
    ).toEqual(createDefaultParagraphStyles());
  });

  it('saves rich text language fields instead of legacy rtl', () => {
    const element = new RichTextBoxElement();
    const saved = new RichTextBoxElement_v1();

    element.languageCode = 'ar';
    element.textDirection = 'rtl';

    SaveService.SaveRichTextBox(saved, element);

    expect(saved.languageCode).toBe('ar');
    expect(saved.textDirection).toBe('rtl');
    expect((saved as RichTextBoxElement_v1 & { rtl?: boolean }).rtl).toBe(
      undefined,
    );
  });

  it('keeps the side panels of a rich text box while multipanel is off', () => {
    const element = new RichTextBoxElement();
    element.content = '<p>Center</p>';
    element.contentRight = '<p>Right</p>';
    const saved = new RichTextBoxElement_v1();
    const loaded = new RichTextBoxElement();

    SaveService.SaveRichTextBox(saved, element);
    SaveService.LoadRichTextBox_v1(loaded, saved);

    expect(loaded.multipanel).toBe(false);
    expect(loaded.content).toBe('<p>Center</p>');
    expect(loaded.contentLeft).toBe('');
    expect(loaded.contentRight).toBe('<p>Right</p>');
  });

  it('does not save an object-level paragraph style for rich text boxes', () => {
    const element = new RichTextBoxElement();
    const saved = new RichTextBoxElement_v1();

    SaveService.SaveRichTextBox(saved, element);

    expect('paragraphStyleId' in saved).toBe(false);
  });

  it('saves document properties and omits default chapter-opening headers/footers flag', () => {
    const score = new Score();
    const savedPageSetup = new PageSetup_v1();
    const savedDocumentProperties = {
      title: undefined as string | undefined,
      author: undefined as string | undefined,
    };

    score.documentProperties.title = 'Great Canon';
    score.documentProperties.author = 'St. Andrew of Crete';

    SaveService.SaveDocumentProperties(
      savedDocumentProperties,
      score.documentProperties,
    );
    SaveService.SavePageSetup(savedPageSetup, score.pageSetup);

    expect(savedDocumentProperties.title).toBe('Great Canon');
    expect(savedDocumentProperties.author).toBe('St. Andrew of Crete');
    expect(savedPageSetup.headerFooterDifferentChapterOpening).toBeUndefined();
  });

  it('loads and saves running marker fields and chapter-opening headers/footers flag', () => {
    const pageSetup = new PageSetup();
    const legacyPageSetup = new PageSetup_v1();
    const textBox = new TextBoxElement();
    const textBoxSave = new TextBoxElement_v1();
    const richTextBox = new RichTextBoxElement();
    const richTextBoxSave = new RichTextBoxElement_v1();

    legacyPageSetup.headerFooterDifferentChapterOpening = false;
    textBoxSave.runningMarkerRole = 'chapter';
    textBoxSave.runningMarkerText = ' Chapter 1 ';
    richTextBoxSave.runningMarkerRole = 'section';
    richTextBoxSave.runningMarkerText = ' Section A ';

    SaveService.LoadPageSetup_v1(pageSetup, legacyPageSetup);
    SaveService.LoadTextBox_v1(textBox, textBoxSave);
    SaveService.LoadRichTextBox_v1(richTextBox, richTextBoxSave);

    expect(pageSetup.headerFooterDifferentChapterOpening).toBe(false);
    expect(textBox.runningMarkerRole).toBe('chapter');
    expect(textBox.runningMarkerText).toBe('Chapter 1');
    expect(richTextBox.runningMarkerRole).toBe('section');
    expect(richTextBox.runningMarkerText).toBe('Section A');

    const savedTextBox = new TextBoxElement_v1();
    const savedRichTextBox = new RichTextBoxElement_v1();
    const savedPageSetup = new PageSetup_v1();

    SaveService.SaveTextBox(savedTextBox, textBox);
    SaveService.SaveRichTextBox(savedRichTextBox, richTextBox);
    SaveService.SavePageSetup(savedPageSetup, pageSetup);

    expect(savedTextBox.runningMarkerRole).toBe('chapter');
    expect(savedTextBox.runningMarkerText).toBe('Chapter 1');
    expect(savedRichTextBox.runningMarkerRole).toBe('section');
    expect(savedRichTextBox.runningMarkerText).toBe('Section A');
    expect(savedPageSetup.headerFooterDifferentChapterOpening).toBe(false);
  });

  it('loads and saves chapter-opening horizontal-rule exclusions', () => {
    const pageSetup = new PageSetup();
    const legacyPageSetup = new PageSetup_v1();

    legacyPageSetup.showHeaderHorizontalRule = true;
    legacyPageSetup.excludeHeaderHorizontalRuleChapterOpening = true;
    legacyPageSetup.showFooterHorizontalRule = true;
    legacyPageSetup.excludeFooterHorizontalRuleChapterOpening = true;

    SaveService.LoadPageSetup_v1(pageSetup, legacyPageSetup);

    expect(pageSetup.excludeHeaderHorizontalRuleChapterOpening).toBe(true);
    expect(pageSetup.excludeFooterHorizontalRuleChapterOpening).toBe(true);

    const savedPageSetup = new PageSetup_v1();

    SaveService.SavePageSetup(savedPageSetup, pageSetup);

    expect(savedPageSetup.excludeHeaderHorizontalRuleChapterOpening).toBe(true);
    expect(savedPageSetup.excludeFooterHorizontalRuleChapterOpening).toBe(true);
  });

  it('loads and saves chapter-opening header and footer variants', () => {
    const score = new Score();
    const chapterHeader = new TextBoxElement();
    const chapterFooter = new RichTextBoxElement();

    (globalThis as { APP_VERSION?: string }).APP_VERSION = 'test';

    chapterHeader.multipanel = true;
    chapterHeader.contentCenter = '$:chapter';
    chapterFooter.multipanel = true;
    chapterFooter.contentCenter = '<p style="text-align:center;">$p</p>';

    score.headers.chapterOpening.elements[0] = chapterHeader;
    score.footers.chapterOpening.elements[0] = chapterFooter;

    const saved = SaveService.SaveScoreToJson(score);
    const loaded = SaveService.LoadScore_v1(saved);

    expect(
      (saved.headers.chapterOpening.elements[0] as TextBoxElement_v1)
        .contentCenter,
    ).toBe('$:chapter');
    expect(
      (saved.footers.chapterOpening.elements[0] as RichTextBoxElement_v1)
        .contentCenter,
    ).toBe('<p style="text-align:center;">$p</p>');
    expect(
      (loaded.headers.chapterOpening.elements[0] as TextBoxElement)
        .contentCenter,
    ).toBe('$:chapter');
    expect(
      (loaded.footers.chapterOpening.elements[0] as RichTextBoxElement)
        .contentCenter,
    ).toBe('<p style="text-align:center;">$p</p>');
  });

  it('falls back to default header/footer when chapter-opening save data has no element', () => {
    const score = new Score();

    (globalThis as { APP_VERSION?: string }).APP_VERSION = 'test';

    (score.headers.default.elements[0] as TextBoxElement).contentCenter =
      'Default Header';
    (score.footers.default.elements[0] as TextBoxElement).contentCenter =
      'Default Footer';

    const saved = SaveService.SaveScoreToJson(score);

    saved.headers.chapterOpening.elements = [];
    saved.footers.chapterOpening.elements = [];

    const loaded = SaveService.LoadScore_v1(saved);

    expect(
      (loaded.headers.chapterOpening.elements[0] as TextBoxElement)
        .contentCenter,
    ).toBe('Default Header');
    expect(
      (loaded.footers.chapterOpening.elements[0] as TextBoxElement)
        .contentCenter,
    ).toBe('Default Footer');
  });

  it('loads legacy lyrics defaults into the built-in Lyrics style', () => {
    const lyricsStyle = loadLegacyBuiltInStyle(
      BUILT_IN_PARAGRAPH_STYLE_IDS.Lyrics,
      {
        lyricsDefaultFontFamily: 'Minion Pro Semibold',
        lyricsDefaultFontSize: 33,
        lyricsDefaultColor: '#123456',
        lyricsDefaultStrokeWidth: 2,
      },
    );

    expect(lyricsStyle.fontFamily).toBe('Minion Pro');
    expect(lyricsStyle.fontStyle).toBe('Semibold');
    expect(lyricsStyle.fontSize).toBe(33);
    expect(lyricsStyle.color).toBe('#123456');
    expect(lyricsStyle.strokeWidth).toBe(2);
    expect(lyricsStyle.strokeColor).toBe('currentcolor');
  });

  it('loads the legacy lyrics size into the built-in Annotation style', () => {
    const saved = createLegacyScore({
      textBoxDefaultFontSize: 42,
      lyricsDefaultFontSize: 33,
    });

    const loaded = SaveService.LoadScore_v1(saved);
    const annotationStyle = loaded.paragraphStyles.find(
      (style) => style.id === BUILT_IN_PARAGRAPH_STYLE_IDS.Annotation,
    );

    expect(annotationStyle?.overrides.fontSize).toBe(33);
  });

  it('prunes a redundant annotation size override when the legacy lyrics and text box sizes match', () => {
    const saved = createLegacyScore({
      textBoxDefaultFontSize: 42,
      lyricsDefaultFontSize: 42,
    });

    const loaded = SaveService.LoadScore_v1(saved);
    const annotationStyle = loaded.paragraphStyles.find(
      (style) => style.id === BUILT_IN_PARAGRAPH_STYLE_IDS.Annotation,
    );

    expect(annotationStyle?.overrides.fontSize).toBeUndefined();
    expect(
      resolveParagraphStyle(
        loaded.paragraphStyles,
        BUILT_IN_PARAGRAPH_STYLE_IDS.Annotation,
      ).fontSize,
    ).toBe(42);
  });

  it('loads legacy drop-cap defaults into the built-in Drop Cap style', () => {
    const dropCapStyle = loadLegacyBuiltInStyle(
      BUILT_IN_PARAGRAPH_STYLE_IDS.DropCap,
      {
        dropCapDefaultFontFamily: 'Minion Pro Semibold',
        dropCapDefaultFontSize: 72,
        dropCapDefaultColor: '#654321',
        dropCapDefaultStrokeWidth: 4,
        dropCapDefaultLineHeight: 1.5,
      },
    );

    expect(dropCapStyle.fontFamily).toBe('Minion Pro');
    expect(dropCapStyle.fontStyle).toBe('Semibold');
    expect(dropCapStyle.fontSize).toBe(72);
    expect(dropCapStyle.color).toBe('#654321');
    expect(dropCapStyle.strokeWidth).toBe(4);
    expect(dropCapStyle.strokeColor).toBe('currentcolor');
    expect(dropCapStyle.lineHeight).toBe(1.5);
  });

  it('loads omitted and explicit drop-cap line height values as-is', () => {
    const pageSetup = new PageSetup();
    const omitted = new DropCapElement_v1();
    const explicit = new DropCapElement_v1();
    const omittedElement = new DropCapElement();
    const explicitElement = new DropCapElement();

    explicit.lineHeight = null;

    SaveService.LoadDropCap_v1(omittedElement, omitted, pageSetup);
    SaveService.LoadDropCap_v1(explicitElement, explicit, pageSetup);

    expect(omittedElement.lineHeight).toBeUndefined();
    expect(omittedElement.strokeColor).toBeNull();
    expect(explicitElement.lineHeight).toBeNull();
    expect(explicitElement.strokeColor).toBeNull();
  });

  it('uses built-in Lyrics style as the fallback for legacy note overrides', () => {
    const paragraphStyles = createParagraphStylesWithBuiltInOverrides({
      [BUILT_IN_PARAGRAPH_STYLE_IDS.Lyrics]: {
        fontFamily: 'Minion Pro',
        fontStyle: 'Semibold',
        fontSize: 15,
        color: '#abcdef',
        strokeWidth: 3,
        strokeColor: '#fedcba',
      },
    });
    const legacy = new NoteElement_v1();

    legacy.lyricsUseDefaultStyle = false;
    legacy.lyricsFontSubfamily = 'Italic';
    legacy.lyricsStrokeColor = '#123456';

    const element = loadLegacyNote(legacy, paragraphStyles);

    const resolvedLyricsStyle = resolveParagraphStyle(
      paragraphStyles,
      element.lyricsParagraphStyleId,
      element.getParagraphStyleOverrides(),
    );

    expect(element.lyricsFontFamily).toBeNull();
    expect(element.lyricsFontStyle).toBe('Italic');
    expect(element.lyricsFontSize).toBeNull();
    expect(element.lyricsColor).toBeNull();
    expect(element.lyricsStrokeWidth).toBeNull();
    expect(element.lyricsStrokeColor).toBe('#123456');
    expect(resolvedLyricsStyle.fontFamily).toBe('Minion Pro');
    expect(resolvedLyricsStyle.fontStyle).toBe('Italic');
    expect(resolvedLyricsStyle.fontSize).toBe(15);
    expect(resolvedLyricsStyle.color).toBe('#abcdef');
    expect(resolvedLyricsStyle.strokeWidth).toBe(3);
    expect(resolvedLyricsStyle.strokeColor).toBe('#123456');
  });

  it('uses built-in Drop Cap style as the fallback for legacy drop-cap overrides', () => {
    const paragraphStyles = createParagraphStylesWithBuiltInOverrides({
      [BUILT_IN_PARAGRAPH_STYLE_IDS.DropCap]: {
        fontFamily: 'Minion Pro',
        fontStyle: 'Semibold',
        fontSize: 80,
        color: '#fedcba',
        strokeWidth: 5,
        strokeColor: '#123456',
        lineHeight: 1.25,
      },
    });
    const legacy = new DropCapElement_v1();

    legacy.fontFamily = undefined as unknown as string;
    legacy.fontSize = undefined as unknown as number;
    legacy.color = undefined as unknown as string;
    legacy.strokeWidth = undefined as unknown as number;
    legacy.strokeColor = '#abcdef';
    legacy.fontSubfamily = 'Italic';
    legacy.lineHeight = undefined;

    const element = loadLegacyDropCap(legacy, paragraphStyles);

    const resolvedDropCapStyle = resolveElementParagraphStyle(
      paragraphStyles,
      element,
    );

    expect(element.fontFamily).toBeNull();
    expect(element.fontStyle).toBe('Italic');
    expect(element.fontSize).toBeNull();
    expect(element.color).toBeNull();
    expect(element.strokeWidth).toBeNull();
    expect(element.strokeColor).toBe('#abcdef');
    expect(element.lineHeight).toBeUndefined();
    expect(resolvedDropCapStyle.fontFamily).toBe('Minion Pro');
    expect(resolvedDropCapStyle.fontStyle).toBe('Italic');
    expect(resolvedDropCapStyle.fontSize).toBe(80);
    expect(resolvedDropCapStyle.color).toBe('#fedcba');
    expect(resolvedDropCapStyle.strokeWidth).toBe(5);
    expect(resolvedDropCapStyle.strokeColor).toBe('#abcdef');
    expect(resolvedDropCapStyle.lineHeight).toBe(1.25);
  });

  it('keeps legacy explicit normal drop-cap line height as an override', () => {
    const paragraphStyles = createParagraphStylesWithBuiltInOverrides({
      [BUILT_IN_PARAGRAPH_STYLE_IDS.DropCap]: {
        lineHeight: 1.7,
      },
    });
    const legacy = new DropCapElement_v1();

    legacy.lineHeight = null;

    const element = loadLegacyDropCap(legacy, paragraphStyles);

    expect(element.lineHeight).toBeNull();
    expect(
      resolveElementParagraphStyle(paragraphStyles, element).lineHeight,
    ).toBeNull();
  });

  it('round-trips explicit normal drop-cap line height through inherited numeric paragraph styles', () => {
    const paragraphStyles = createParagraphStylesWithBuiltInOverrides({
      [BUILT_IN_PARAGRAPH_STYLE_IDS.DropCap]: {
        lineHeight: 1.7,
      },
    });
    const element = new DropCapElement();
    const saved = new DropCapElement_v1();

    element.lineHeight = null;

    SaveService.SaveDropCap(saved, element);

    const loaded = new DropCapElement();
    SaveService.LoadDropCap_v1(loaded, saved, new PageSetup());

    expect(saved.lineHeight).toBeNull();
    expect(loaded.lineHeight).toBeNull();
    expect(
      resolveElementParagraphStyle(paragraphStyles, loaded).lineHeight,
    ).toBeNull();
  });

  it('round-trips drop-cap line span through page setup', () => {
    const score = new Score();

    (globalThis as { APP_VERSION?: string }).APP_VERSION = 'test';

    score.pageSetup.dropCapDefaultLineSpan = 4;

    const saved = SaveService.SaveScoreToJson(score);
    const loaded = SaveService.LoadScore_v1(saved);

    expect(saved.pageSetup.dropCapDefaultLineSpan).toBe(4);
    expect(loaded.pageSetup.dropCapDefaultLineSpan).toBe(4);
  });
});

describe('ison indicator serialization', () => {
  it('preserves the low Ga indicator when saving and loading a score', () => {
    (globalThis as { APP_VERSION?: string }).APP_VERSION = 'test';
    const score = new Score();
    const note = new NoteElement();
    note.ison = Ison.GaLow;
    score.staff.elements = [note];

    const saved = SaveService.SaveScoreToJson(score);
    expect((saved.staff.elements[0] as NoteElement_v1).ison).toBe('Ison.GaLow');

    const loaded = SaveService.LoadScoreFromJson(saved);
    expect((loaded.staff.elements[0] as NoteElement).ison).toBe(Ison.GaLow);
  });
});

describe('malformed alternate lines', () => {
  it('opens a score with an alternate line that has no elements', () => {
    (globalThis as { APP_VERSION?: string }).APP_VERSION = 'test';
    const score = new Score();
    score.staff.elements = [new NoteElement()];
    const saved = SaveService.SaveScoreToJson(score);
    Object.assign(saved.staff.elements[0], {
      alternateLines: [{ x: 0, y: 0 }],
    });

    const loaded = SaveService.LoadScoreFromJson(saved);
    expect((loaded.staff.elements[0] as NoteElement).alternateLines).toEqual(
      [],
    );
  });
});
