import { describe, expect, it } from 'vitest';

import {
  getModeKeyModelAttributes,
  replaceModeKeysInHtml,
  serializeModeKeyAttributes,
} from '@/ckeditor-plugins/insertmodekey/modekeydata';
import {
  type MusicSignData,
  musicSignHtml,
} from '@/ckeditor-plugins/musicsign/musicsigndata';
import {
  MartyriaElement,
  ModeKeyElement,
  NoteElement,
  RichTextBoxElement,
  TempoElement,
  TextBoxAlignment,
  TextBoxElement,
} from '@/models/Element';
import { styleFromWording } from '@/models/InitialMartyriaStyle.testHelpers';
import { modeKeyTemplates } from '@/models/ModeKeys';
import {
  Fthora,
  GorgonNeume,
  Ison,
  MeasureBar,
  MeasureNumber,
  ModeSign,
  Note,
  QuantitativeNeume,
  TempoSign,
  TimeNeume,
} from '@/models/Neumes';
import { PageSetup } from '@/models/PageSetup';
import {
  BUILT_IN_PARAGRAPH_STYLE_IDS,
  createDefaultParagraphStyles,
  ParagraphStyle,
} from '@/models/ParagraphStyle';
import { Scale } from '@/models/Scales';
import { Score } from '@/models/Score';
import { fontCatalog } from '@/services/FontCatalog';
import { LayoutService } from '@/services/LayoutService';
import { setRichTextLanguage } from '@/utils/richTextLanguage';
import { Unit } from '@/utils/Unit';

import glyphnames from '../../assets/fonts/sbmufl/glyphnames.json';
import type { SbmuflGlyphName } from './../NeumeMappingService';
import { ByzHtmlExporter, createByzHtmlDocument } from './ByzHtmlExporter';

function createComputedTextBox(overrides: Partial<TextBoxElement> = {}) {
  const element = new TextBoxElement();

  element.computedAlignment = TextBoxAlignment.Left;
  element.computedColor = '#000000';
  element.computedFontFamily = 'Source Serif';
  element.computedFontSize = Unit.fromPt(12);
  element.computedFontWeight = '400';
  element.computedFontStyle = 'normal';
  element.computedStrokeWidth = 0;
  element.computedLineHeight = null;

  return Object.assign(element, overrides);
}

function embeddedModeKeyHtml(element = new ModeKeyElement(), content = '') {
  const payload = serializeModeKeyAttributes(
    getModeKeyModelAttributes(element),
  );
  return `<span class="neanes-ck-mode-key" data-neanes-mode-key="${payload}">${content}</span>`;
}

describe('ByzHtmlExporter', () => {
  it('exports the low Ga ison indicator', () => {
    const exporter = new ByzHtmlExporter();
    const note = new NoteElement();
    note.ison = Ison.GaLow;

    const html = exporter.exportNote(note, new PageSetup(), [], 0);

    expect(html).toContain('<x-ii-ga-low');
    expect(html).not.toContain('undefined');
  });

  it('exports a beat number as text before its neume', () => {
    const exporter = new ByzHtmlExporter();
    const note = new NoteElement();
    note.quantitativeNeume = QuantitativeNeume.Ison;
    note.measureNumber = MeasureNumber.Four;
    note.measureNumberOffsetY = -0.5;

    const styles = createDefaultParagraphStyles();
    styles.find(
      (style) => style.id === BUILT_IN_PARAGRAPH_STYLE_IDS.BeatNumber,
    )!.overrides = { color: '#123456', fontSize: Unit.fromPt(11) };

    // Copy as HTML exports only the elements, without the page's style sheet.
    const html = exporter.exportElements(
      [note],
      new PageSetup(),
      styles,
      0,
      new Score(),
      true,
    );
    const [, position, text] = html.match(
      /<x-bn style="([^"]*)"><span style="([^"]*)">4<\/span><\/x-bn\s*><x-i>/,
    )!;

    // The anchor of the legacy font, which byzhtml draws.
    expect(position).toContain('left: 0.172em; top: -1.253em; width: 0;');
    expect(position).toContain('position: relative;');
    expect(text).toContain('transform: translateX(-50%);');
    expect(text).toContain("font-family: 'Source Serif';");
    expect(text).toContain('font-size: 11pt;');
    expect(text).toContain('color: #123456;');
  });

  it('exports the beat numbers without a glyph in the neume fonts', () => {
    const { Nine, Ten, Eleven, Twelve } = MeasureNumber;
    const notes = [Nine, Ten, Eleven, Twelve].map((number) => {
      const note = new NoteElement();
      note.quantitativeNeume = QuantitativeNeume.Ison;
      note.measureNumber = number;
      return note;
    });

    const html = new ByzHtmlExporter().exportElements(
      notes,
      new PageSetup(),
      createDefaultParagraphStyles(),
      0,
      new Score(),
      true,
    );

    expect(
      [...html.matchAll(/>(\d+)<\/span><\/x-bn/g)].map((match) => match[1]),
    ).toEqual(['9', '10', '11', '12']);
    expect(html).not.toContain('undefined');
  });

  it('exports a right-aligned martyria fthora after its quantitative neume', () => {
    const exporter = new ByzHtmlExporter();
    const martyria = new MartyriaElement();
    martyria.alignRight = true;
    martyria.quantitativeNeume = QuantitativeNeume.OligonPlusKentimaAbove;
    martyria.quantitativeNeumeFthora = Fthora.Zygos_Top;
    martyria.quantitativeNeumeSpacing = Unit.fromPt(6);

    const html = exporter.exportMartyria(martyria, new PageSetup(), 0);
    const quantitativeNeumeIndex = html.indexOf('<x-o3');
    const fthoraIndex = html.indexOf('<x-f-zygos');

    expect(quantitativeNeumeIndex).toBeGreaterThan(-1);
    expect(fthoraIndex).toBeGreaterThan(quantitativeNeumeIndex);
    expect(html).toContain('style="margin-left: 6pt;"');
  });

  it.each([
    // On top of the fthora.
    [
      QuantitativeNeume.Hyporoe,
      MeasureBar.MeasureBarTopAbove,
      ['number', 'neume', 'gorgon', 'fthora', 'bar', 'ison'],
    ],
    // At the split point.
    [
      QuantitativeNeume.RunningElaphron,
      MeasureBar.MeasureBarTopAbove,
      ['number', 'neume', 'gorgon', 'bar', 'fthora', 'ison'],
    ],
    [
      QuantitativeNeume.Ison,
      MeasureBar.MeasureBarTop,
      ['bar', 'number', 'neume', 'gorgon', 'fthora', 'ison'],
    ],
  ])('exports the bar of %s where the editor draws it', (neume, bar, order) => {
    const exporter = new ByzHtmlExporter();
    const note = new NoteElement();
    note.quantitativeNeume = neume;
    note.measureNumber = MeasureNumber.Four;
    note.measureBarLeft = bar;
    note.gorgonNeume = GorgonNeume.Gorgon_Top;
    note.fthora = Fthora.DiatonicPa_Top;
    note.ison = Ison.Unison;

    const names = new Map([
      [exporter.config.tagBeatNumber, 'number'],
      [exporter.getTagInfo(neume).tag, 'neume'],
      [exporter.getTagInfo(bar).tag, 'bar'],
      [exporter.getTagInfo(note.gorgonNeume).tag, 'gorgon'],
      [exporter.getTagInfo(note.fthora).tag, 'fthora'],
      [exporter.getTagInfo(note.ison).tag, 'ison'],
    ]);
    const html = exporter.exportNote(
      note,
      new PageSetup(),
      createDefaultParagraphStyles(),
      0,
    );
    const drawn = [...html.matchAll(/<(x-[\w-]+)/g)]
      .map(([, tag]) => names.get(tag))
      .filter((name) => name !== undefined);
    expect(drawn).toEqual(order);
  });

  it.each([false, true])(
    'exports the bars of a martyria, with Align Right %s',
    (alignRight) => {
      const exporter = new ByzHtmlExporter();
      const martyria = new MartyriaElement();
      martyria.alignRight = alignRight;
      martyria.fthora = Fthora.HardChromaticPa_Top;
      martyria.measureBarLeft = MeasureBar.MeasureBarTheseos;
      martyria.computedMeasureBarLeftLeadingSpacing = Unit.fromPt(5);
      martyria.measureBarRight = MeasureBar.MeasureBarShortDouble;
      martyria.computedMeasureBarRightTrailingSpacing = Unit.fromPt(7);
      const pageSetup = new PageSetup();
      const tags = () => {
        const html = exporter.exportMartyria(martyria, pageSetup, 0);
        // The first is the martyria's own.
        return [...html.matchAll(/<(x-[\w-]+)([^>]*)/g)]
          .map(
            ([, tag, attributes]) =>
              tag + (/margin-left: (\d+)pt/.exec(attributes)?.[1] ?? ''),
          )
          .slice(1);
      };

      let drawn = tags();
      expect(drawn[0]).toBe('x-bar-th');
      expect(drawn[1]).toMatch(/^x-m.*5$/);
      expect(drawn.at(-1)).toBe('x-bar2-s7');

      // The gap is before the first sign after the bar.
      martyria.tempoLeft = TempoSign.Moderate;
      drawn = tags();
      expect(drawn[1]).toMatch(/^x-t.*5$/);
      expect(drawn[2]).not.toMatch(/5$/);

      // A bar above takes no room and follows the signs below it.
      martyria.tempoLeft = null;
      martyria.measureBarLeft = MeasureBar.MeasureBarTopAbove;
      martyria.measureBarRight = null;
      drawn = tags();
      expect(drawn[0]).not.toMatch(/5$/);
      expect(drawn.at(-1)).toBe('x-bar-s-a');
    },
  );

  it('lowers a tempo by the offset of the martyriae', () => {
    const exportScore = (offset: number) => {
      const score = new Score();
      score.pageSetup.martyriaVerticalOffset = offset;
      score.staff.elements.unshift(new TempoElement());
      return new ByzHtmlExporter().exportElements(
        score.staff.elements,
        score.pageSetup,
        score.paragraphStyles,
        0,
        score,
      );
    };

    expect(exportScore(Unit.fromPt(4))).toMatch(
      /class="byz--t" style="position: relative;top: 4pt;"/,
    );
    expect(exportScore(0)).toMatch(/class="byz--t"><\/x-t/);
  });

  it('exports a bar that starts the next line once', () => {
    const martyria = new MartyriaElement();
    // The end-of-line copy that layout adds for the next neume's bar.
    martyria.computedMeasureBarRight = MeasureBar.MeasureBarTop;

    const html = new ByzHtmlExporter().exportMartyria(
      martyria,
      new PageSetup(),
      0,
    );

    expect(html).not.toContain('<x-bar');
  });

  it('exports spacing before the right martyria tempo', () => {
    const exporter = new ByzHtmlExporter();
    const martyria = new MartyriaElement();
    martyria.tempoRight = TempoSign.Moderate;
    martyria.tempoRightSpacing = Unit.fromPt(4);

    const html = exporter.exportMartyria(martyria, new PageSetup(), 0);

    expect(html).toContain('style="margin-left: 4pt;"');
  });

  it('should have a tag mapping for every glyphname', () => {
    const exporter = new ByzHtmlExporter();

    const exceptions: SbmuflGlyphName[] = [
      'fthoraDiatonicNiLow',
      'fthoraDiatonicPa',
      'fthoraDiatonicVou',
      'fthoraDiatonicGa',
      'fthoraDiatonicDi',
      'fthoraDiatonicKe',
      'fthoraDiatonicZo',
      'fthoraDiatonicNiHigh',
      'fthoraHardChromaticPa',
      'fthoraHardChromaticDi',
      'fthoraSoftChromaticDi',
      'fthoraSoftChromaticKe',
      'fthoraEnharmonic',
      'chroaZygos',
      'chroaKliton',
      'chroaSpathi',
    ];

    expect(
      Object.keys(glyphnames)
        .filter((x) => !exceptions.includes(x as SbmuflGlyphName))
        .every((x) => exporter.getTag(x as SbmuflGlyphName) !== undefined),
    ).toBe(true);
  });

  it('exports rich text box language from element metadata', () => {
    const exporter = new ByzHtmlExporter();
    const element = new RichTextBoxElement();

    element.content = '<p><span lang="ar" dir="rtl">Hello</span></p>';
    setRichTextLanguage(element, 'ar', 'rtl');

    expect(exporter.exportRichTextBox(element, new PageSetup(), 0)).toBe(
      '<div class="byz---rich-text-box" lang="ar" dir="rtl"><p><span lang="ar" dir="rtl">Hello</span></p></div\n>',
    );
  });

  it('replaces an embedded mode key containing the CKEditor filler', () => {
    const modeKey = ModeKeyElement.createFromTemplate(modeKeyTemplates[0]);
    const html = `<p>Before ${embeddedModeKeyHtml(modeKey, '&nbsp;')} after</p>`;

    const replaced = replaceModeKeysInHtml(
      html,
      ({ attributes }) =>
        `<converted data-mode="${attributes.mode}"></converted>`,
    );

    expect(replaced).toBe(
      `<p>Before <converted data-mode="${modeKey.mode}"></converted> after</p>`,
    );
  });

  it('exports both active fields of an inline rich text box', () => {
    const exporter = new ByzHtmlExporter();
    const element = new RichTextBoxElement();

    element.inline = true;
    element.content = '<p>Top content</p>';
    element.contentBottom = `<p>Bottom content ${embeddedModeKeyHtml()}</p>`;

    const html = exporter.exportRichTextBox(element, new PageSetup(), 0);

    expect(html).toContain('byz--text-box-inline-top');
    expect(html).toContain('<p>Top content</p>');
    expect(html).toContain('byz--text-box-inline-bottom');
    expect(html).toContain('<p>Bottom content');
    expect(html).toContain('<span class="byz--mode-key" lang="el" dir="ltr"');
    expect(html).toContain('<x-mode-word-echos');
    expect(html).not.toContain('data-neanes-mode-key=');
  });

  it('exports all active fields of a multipanel rich text box', () => {
    const exporter = new ByzHtmlExporter();
    const element = new RichTextBoxElement();

    element.multipanel = true;
    element.contentLeft = `<p>Left content ${embeddedModeKeyHtml()}</p>`;
    element.contentCenter = `<p>Center content ${embeddedModeKeyHtml()}</p>`;
    element.contentRight = `<p>Right content ${embeddedModeKeyHtml()}</p>`;

    const html = exporter.exportRichTextBox(element, new PageSetup(), 0);

    expect(html).toContain('byz--text-box-multipanel');
    expect(html).toContain(
      'class="byz--text-box-multipanel-left"><p>Left content',
    );
    expect(html).toContain(
      'class="byz--text-box-multipanel-center"><p>Center content',
    );
    expect(html).toContain(
      'class="byz--text-box-multipanel-right"><p>Right content',
    );
    expect(html.match(/<x-mode-word-echos/gu)).toHaveLength(3);
    expect(html).not.toContain('data-neanes-mode-key=');
  });

  function exportSigns(
    signs: MusicSignData[],
    change: (box: RichTextBoxElement) => void = () => {},
  ) {
    const box = new RichTextBoxElement();
    box.content = `<p>Verse ${signs.map(musicSignHtml).join(' ')} end</p>`;
    change(box);
    const pageSetup = new PageSetup();
    LayoutService.calculateMartyriae([box], pageSetup);
    return new ByzHtmlExporter().exportRichTextBox(box, pageSetup, 0);
  }
  const getTags = (html: string) => html.match(/<x-[a-z0-9-]+/gu);

  it('exports the size of a sign that has its own', () => {
    const html = exportSigns([
      { kind: 'tempo', neume: TempoSign.Quick },
      { kind: 'martyria', auto: true, size: Unit.fromPt(24) },
      { kind: 'martyria', auto: true, size: 'text' },
    ]);

    // Copy as HTML has no style sheet, so the size has to be inline.
    expect(
      [
        ...html.matchAll(/class="byz--music-sign"[^>]* font-size: ([^;]+);/gu),
      ].map(([, size]) => size),
    ).toEqual(['var(--byz-neume-font-size)', '24pt', '2cap']);
    expect(
      html.match(
        /class="byz--music-sign-glyphs" style="--byz-neume-font-size: 1em;[^"]* margin-inline: [\d.]+em;[^"]* top: -?[\d.]+em;"/gu,
      ),
    ).toHaveLength(3);
  });

  it('exports the martyrias and tempos in rich text with the BYZHTML tags', () => {
    const html = exportSigns([
      { kind: 'martyria', auto: true },
      { kind: 'tempo', neume: TempoSign.Quick },
      {
        kind: 'martyria',
        auto: false,
        note: Note.Ke,
        scale: Scale.Diatonic,
        fthora: Fthora.DiatonicKe_Top,
        tempo: TempoSign.QuickAbove,
      },
    ]);

    expect(getTags(html)).toEqual([
      '<x-m',
      '<x-m-pa',
      '<x-m-alpha',
      '<x-t6',
      '<x-m',
      '<x-m-ke',
      '<x-m-alpha-aa',
      '<x-f-d-ke',
      '<x-t6-m',
    ]);
    expect(html).toMatch(/^<div[^>]*><p>Verse <span class="byz--music-sign"/);
    expect(html).toContain('end</p>');
    expect(html).not.toContain('byz--m-align-right');
    expect(html).not.toContain('data-neanes-music-sign=');
  });

  it('exports what each panel shows', () => {
    const auto = musicSignHtml({ kind: 'martyria', auto: true });
    const html = exportSigns([], (box) => {
      box.multipanel = true;
      box.contentLeft = `<p>${auto} ${embeddedModeKeyHtml()}</p>`;
      box.contentCenter = `<p>${musicSignHtml({ kind: 'martyria', auto: false, note: Note.Ke, scale: Scale.Diatonic })}</p>`;
      box.contentRight = `<p>${auto}</p>`;
    });

    const [left, center, right] = html
      .split('byz--text-box-multipanel-')
      .slice(1);
    expect(getTags(left)).toContain('<x-m-pa');
    expect(getTags(left)).toContain('<x-mode-word-echos');
    expect(getTags(center)).toContain('<x-m-ke');
    expect(getTags(right)).toContain('<x-m-ke');
  });

  it('exports a question mark where a martyria has no note', () => {
    const box = new RichTextBoxElement();
    box.content = musicSignHtml({ kind: 'martyria', auto: true });
    const html = new ByzHtmlExporter().exportRichTextBox(
      box,
      new PageSetup(),
      0,
    );
    expect(html).toMatch(/<x-m>\?<\/x-m/);
  });

  it('exports standalone and embedded mode keys with the original Greek BYZHTML tags', () => {
    const exporter = new ByzHtmlExporter();
    const score = new Score();
    const style = {
      ...styleFromWording('englishModeNames'),
      id: 'custom-english',
    };
    score.initialMartyriaStyles = [style];
    score.defaultInitialMartyriaStyleId = style.id;

    const modeKey = ModeKeyElement.createFromTemplate(modeKeyTemplates[0]);
    modeKey.initialMartyriaStyleId = style.id;
    modeKey.fthoraAboveNote = Fthora.DiatonicPa_Top;
    modeKey.quantitativeNeumeAboveNote = ModeSign.OligonPlusKentima;
    modeKey.note2 = ModeSign.Thi;
    modeKey.fthoraAboveNote2 = Fthora.SoftChromaticThi_Top;
    modeKey.quantitativeNeumeRight = QuantitativeNeume.OligonPlusKentimaAbove;
    modeKey.fthoraAboveQuantitativeNeumeRight = Fthora.Zygos_Top;
    modeKey.timeNeumeAboveQuantitativeNeumeRight = TimeNeume.Klasma_Top;
    modeKey.quantitativeNeumeRight2 = QuantitativeNeume.Ison;
    modeKey.gorgonAboveQuantitativeNeumeRight2 = GorgonNeume.Argon;

    const richText = new RichTextBoxElement();
    richText.content = `<p>Before ${embeddedModeKeyHtml(modeKey, '&nbsp;')} after</p>`;
    score.staff.elements = [modeKey, richText];

    const html = exporter.exportElements(
      score.staff.elements,
      score.pageSetup,
      score.paragraphStyles,
      0,
      score,
    );

    expect(html).toContain('<div class="byz--mode-key" lang="el" dir="ltr"');
    expect(html).toContain(
      'Before <span class="byz--mode-key" lang="el" dir="ltr"',
    );
    const tags = [
      '<x-mode-word-echos',
      '<x-mode-first',
      '<x-mode-pa',
      '<x-f-d-pa',
      '<x-mode-oligon-kentima-above',
      '<x-mode-di',
      '<x-f-sc-di',
      '<x-o3',
      '<x-kl',
      '<x-f-zygos',
      '<x-i',
      '<x-argon',
    ];
    expect(html.match(/<x-[a-z0-9-]+/gu)).toEqual([...tags, ...tags]);
    expect(html).not.toContain('byz--initial-martyria-');
    expect(html).not.toContain('data-neanes-mode-key=');
  });

  it('exports the text added to a mode key around its Greek signature', () => {
    const score = new Score();
    const modeKey = ModeKeyElement.createFromTemplate(modeKeyTemplates[0]);
    modeKey.content = [
      { kind: 'text', text: 'A & B ', fontStyle: 'Bold' },
      { kind: 'modeName' },
      { kind: 'text', text: ' (soft) ', color: '#123456', fontSize: 16 },
      { kind: 'modeSign' },
      { kind: 'text', text: ' ' },
      { kind: 'startingNote' },
      {
        kind: 'text',
        text: ' end',
        paragraphStyleId: BUILT_IN_PARAGRAPH_STYLE_IDS.Title,
      },
    ];

    const html = new ByzHtmlExporter().exportElements(
      [modeKey],
      score.pageSetup,
      score.paragraphStyles,
      0,
      score,
    );

    expect(html.match(/<x-[a-z-]+|>[^<>]*[a-zA-Z)][^<>]*<\/span/gu)).toEqual([
      '>A &amp; B </span',
      '<x-mode-word-echos',
      '<x-mode-first',
      '> (soft) </span',
      '<x-mode-pa',
      '> end</span',
    ]);
    const styles = [
      ...html.matchAll(/<span lang="" dir="ltr"[^>]*><span style="([^"]*)"/g),
    ];
    expect(styles[0][1]).toContain('font-weight: 700;');
    expect(styles[1][1]).toContain('font-size: 12pt; ');
    expect(styles[1][1]).toContain('color: #123456;');
    expect(styles[2][1]).toContain('font-size: 28pt; ');
  });

  it('exports the text added to an embedded mode key around its Greek signature', () => {
    const score = new Score();
    const modeKey = ModeKeyElement.createFromTemplate(modeKeyTemplates[0]);
    modeKey.content = [
      { kind: 'modeName' },
      { kind: 'text', text: ' (A & B) ', color: '#123456' },
      { kind: 'modeSign' },
      { kind: 'startingNote' },
      { kind: 'text', text: ' end' },
    ];
    const box = new RichTextBoxElement();
    box.content = `<p>Before ${embeddedModeKeyHtml(modeKey)} after</p>`;

    const html = new ByzHtmlExporter().exportElements(
      [box],
      score.pageSetup,
      score.paragraphStyles,
      0,
      score,
    );

    expect(html.match(/<x-[a-z-]+|>[^<>]*[a-zA-Z)][^<>]*<\/span/gu)).toEqual([
      '<x-mode-word-echos',
      '<x-mode-first',
      '> (A &amp; B) </span',
      '<x-mode-pa',
      '> end</span',
    ]);
    expect(html).toContain('color: #123456');
  });

  it.each(['standalone', 'embedded'])(
    'sizes the signature of a mode key with its text: %s',
    (kind) => {
      const score = new Score();
      const modeKey = ModeKeyElement.createFromTemplate(modeKeyTemplates[0]);
      modeKey.fontSize = Unit.fromPt(45);
      modeKey.content = [
        { kind: 'modeName' },
        { kind: 'modeSign' },
        { kind: 'startingNote' },
        { kind: 'text', text: ' end' },
      ];
      const box = new RichTextBoxElement();
      box.content = `<p>${embeddedModeKeyHtml(modeKey)}</p>`;

      const html = new ByzHtmlExporter().exportElements(
        [kind === 'embedded' ? box : modeKey],
        score.pageSetup,
        score.paragraphStyles,
        0,
        score,
      );

      // The glyphs take their size from the capitals of the 45pt text around
      // them, and the text is raised in ems of the glyphs.
      expect(html).toMatch(
        /class="byz--mode-key"[^>]* style="[^"]*font-size: 45pt;"\s*><span style="font-size: 2cap; --byz-neume-font-size: 1em;"><x-/,
      );
      expect(html).toMatch(
        /<span lang="" dir="ltr" style="position: relative; top: -[\d.]+em;"><span style="[^"]*font-size: 45pt;[^"]*"> end</,
      );
    },
  );

  it('keeps the spaces and the direction of text across its formatting', () => {
    const psalm = '\u0627\u0644\u0645\u0632\u0645\u0648\u0631';
    const hijaz = '\u062d\u062c\u0627\u0632';
    const score = new Score();
    const modeKey = ModeKeyElement.createFromTemplate(modeKeyTemplates[0]);
    modeKey.content = [
      { kind: 'text', text: 'When', color: '#ff0000' },
      { kind: 'text', text: ' ' },
      { kind: 'text', text: 'he ', color: '#0000ff' },
      { kind: 'modeName' },
      { kind: 'modeSign' },
      { kind: 'text', text: `. (${psalm} ` },
      { kind: 'text', text: hijaz, color: '#ff0000' },
      { kind: 'text', text: ') ' },
      { kind: 'startingNote' },
    ];

    const html = new ByzHtmlExporter().exportElements(
      [modeKey],
      score.pageSetup,
      score.paragraphStyles,
      0,
      score,
    );

    const texts = html
      .replace(/<\/?x-[^>]*>/g, '')
      .replace(/ style="[^"]*"/g, '')
      .replace(/<\/span\s*>/g, '</span>');
    const nest = (direction: string, ...parts: string[]) =>
      `<span lang="" dir="${direction}">${parts
        .map((part) => `<span>${part}</span>`)
        .join('')}</span>`;
    expect(texts).toContain(nest('ltr', 'When', ' ', 'he '));
    expect(texts).toContain(
      nest('ltr', '. ') +
        nest('rtl', `(${psalm} `, hijaz, ')') +
        nest('ltr', ' '),
    );
  });

  it('exports paragraph-style text boxes with inline underline text decoration', () => {
    const exporter = new ByzHtmlExporter();
    const element = createComputedTextBox({
      content: 'Styled text',
      paragraphStyleId: 'custom-style',
    });

    const customStyle = new ParagraphStyle();
    customStyle.id = 'custom-style';
    customStyle.overrides.textDecoration = 'underline';

    expect(
      exporter.exportTextBox(element, new PageSetup(), [customStyle], 0),
    ).toContain('text-decoration: underline;');
  });

  it('exports explicit underline clears against an underlined default as none', () => {
    const exporter = new ByzHtmlExporter();
    const style = new ParagraphStyle();

    style.id = BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText;
    style.overrides.textDecoration = 'underline';

    const element = createComputedTextBox({
      content: 'Styled text',
      underline: false,
    });

    expect(
      exporter.exportTextBox(element, new PageSetup(), [style], 0),
    ).toContain('text-decoration: none;');
  });

  it('exports both lines of an inline text box', () => {
    const exporter = new ByzHtmlExporter();
    const element = new TextBoxElement();

    element.inline = true;
    element.content = 'Inline text';
    element.contentBottom = 'Inline bottom';
    element.paragraphStyleId = BUILT_IN_PARAGRAPH_STYLE_IDS.Lyrics;
    element.computedAlignment = TextBoxAlignment.Center;

    const html = exporter.exportTextBox(element, new PageSetup(), [], 0);

    expect(html).toContain(
      '<div class="byz--text-box-inline-top" style="height: 15pt;">Inline text</div>',
    );
    expect(html).toContain(
      '<div class="byz--text-box-inline-bottom" style="top: -3.6pt;">Inline bottom</div>',
    );
  });

  it('exports computed styles for inline text boxes with explicit paragraph-style overrides', () => {
    const exporter = new ByzHtmlExporter();
    const element = createComputedTextBox({
      inline: true,
      content: 'Inline override',
      fontSize: Unit.fromPt(16),
      color: '#abcdef',
      fontFamily: 'Alegreya',
      fontStyle: 'Bold Italic',
      strokeWidth: 1.5,
      computedAlignment: TextBoxAlignment.Right,
      computedColor: '#123456',
      computedFontFamily: 'Alegreya',
      computedFontSize: Unit.fromPt(18),
      computedFontWeight: '700',
      computedFontStyle: 'italic',
      computedStrokeWidth: 2,
      computedLineHeight: 1.4,
    });

    expect(exporter.exportTextBox(element, new PageSetup(), [], 0)).toContain(
      `color: #123456;font-family: 'Alegreya', 'Source Serif';font-size: 18pt;font-weight: 700;font-style: italic;`,
    );
  });

  it('exports all panels of a multipanel rich text box', () => {
    const exporter = new ByzHtmlExporter();
    const element = new RichTextBoxElement();

    element.multipanel = true;
    element.contentLeft = '<p>Left</p>';
    element.contentCenter = '<p>Center</p>';
    element.contentRight = '<p>Right</p>';

    const html = exporter.exportRichTextBox(element, new PageSetup(), 0);

    expect(html).toContain(
      '<div class="byz--text-box-multipanel-left"><p>Left</p></div>',
    );
    expect(html).toContain(
      '<div class="byz--text-box-multipanel-center"><p>Center</p></div>',
    );
    expect(html).toContain(
      '<div class="byz--text-box-multipanel-right"><p>Right</p></div>',
    );
  });

  it('keeps the panels of a right-to-left rich text box in place', () => {
    const element = new RichTextBoxElement();
    element.multipanel = true;
    element.languageCode = 'ar';
    element.textDirection = 'rtl';
    element.contentLeft = '<p>Left</p>';

    const html = new ByzHtmlExporter().exportRichTextBox(
      element,
      new PageSetup(),
      0,
    );

    expect(html).toMatch(/^<div class="[^"]*" style="/);
    expect(html).toContain(
      '<div class="byz--text-box-multipanel-left" lang="ar" dir="rtl"><p>Left</p></div>',
    );
  });

  it('keeps fixed-width inline rich text boxes inside the active neume paragraph', () => {
    const exporter = new ByzHtmlExporter();
    const inline = new RichTextBoxElement();

    inline.inline = true;
    inline.customWidth = 100;
    inline.content = '<p>Top</p>';
    inline.contentBottom = '<p>Bottom</p>';

    const html = exporter.exportElements(
      [new NoteElement(), inline, new NoteElement()],
      new PageSetup(),
      [],
      0,
      new Score(),
    );

    expect(html.match(/class="byz--neume-paragraph/g)).toHaveLength(1);
    expect(html.indexOf('<p>Top</p>')).toBeLessThan(html.lastIndexOf('</div'));
    expect(html).toContain('<p>Bottom</p>');
  });

  it('ends the line after a full-width inline rich text box', () => {
    const exporter = new ByzHtmlExporter();
    const inline = new RichTextBoxElement();

    inline.inline = true;
    inline.content = '<p>Top</p>';
    inline.contentBottom = '<p>Bottom</p>';

    const html = exporter.exportElements(
      [inline, new NoteElement()],
      new PageSetup(),
      [],
      0,
      new Score(),
    );

    expect(html.match(/class="byz--neume-paragraph/g)).toHaveLength(2);
  });

  it('lets a following right-aligned martyria end the full-width line', () => {
    const exporter = new ByzHtmlExporter();
    const inline = new RichTextBoxElement();
    const martyria = new MartyriaElement();

    inline.inline = true;
    inline.content = '<p>Top</p>';
    martyria.alignRight = true;

    const html = exporter.exportElements(
      [new NoteElement(), inline, martyria, new NoteElement()],
      new PageSetup(),
      [],
      0,
      new Score(),
    );

    expect(html.match(/class="byz--neume-paragraph/g)).toHaveLength(2);
  });

  it('exports all registered exact faces and alternate mappings', () => {
    const registeredFamily = 'Previously Registered Export Family';
    const registeredFace = fontCatalog.resolveFace(registeredFamily, 'Caption');
    const unregisteredFamily = 'Unregistered Regular Export Family';

    fontCatalog.resolveFace(unregisteredFamily, 'Regular');

    const html = createByzHtmlDocument(
      "body { font-family: 'Source Serif'; }",
      '<p>Text</p>',
      false,
    );

    expect(html).toContain(
      `@font-face { font-family: "${registeredFace.cssFamily}"`,
    );
    expect(html).toMatch(
      new RegExp(`@font-feature-values [^{]*"${registeredFace.cssFamily}"`),
    );
    expect(html).not.toContain(unregisteredFamily);
  });
});
