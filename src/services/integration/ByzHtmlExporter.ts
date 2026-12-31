import { replaceModeKeysInHtml } from '@/ckeditor-plugins/insertmodekey/modekeydata';
import {
  createTempoElementFromSign,
  type MusicSignData,
  replaceMusicSignsInHtml,
} from '@/ckeditor-plugins/musicsign/musicsigndata';
import type {
  DropCapElement,
  ImageBoxElement,
  MartyriaElement,
  ModeKeyElement,
  NoteElement,
  ResolvedMartyriaSign,
  RichTextBoxContentKey,
  RichTextBoxElement,
  ScoreElement,
  TempoElement,
  TextBoxElement,
} from '@/models/Element';
import {
  ElementType,
  isRightAlignedMartyria,
  LineBreakType,
} from '@/models/Element';
import {
  getModeKeyChipOrder,
  resolveAddedTextAppearance,
  resolveModeKeyInitialMartyriaStyle,
} from '@/models/InitialMartyriaResolver';
import type {
  InitialMartyriaAppearance,
  ResolvedInitialMartyriaStyle,
} from '@/models/InitialMartyriaStyle';
import {
  getPrintedModeKeyContent,
  type ModeKeyContentItem,
  type ModeKeyTextItem,
  orderModeKeyContent,
} from '@/models/ModeKeyContent';
import { getModeKeyTrailingGlyphGroups } from '@/models/ModeKeys';
import {
  splitTextItemsByDirection,
  type TextDirection,
} from '@/models/ModeKeyTextDirection';
import {
  isBarOnFthora,
  isMeasureBarAboveVariant,
} from '@/models/NeumeReplacements';
import type { Neume } from '@/models/Neumes';
import {
  MeasureBar,
  ModeSign,
  TimeNeume,
  VocalExpressionNeume,
} from '@/models/Neumes';
import type { PageSetup } from '@/models/PageSetup';
import {
  BUILT_IN_PARAGRAPH_STYLE_IDS,
  hasParagraphStyleOverrides,
  type ParagraphStyle,
  type ResolvedParagraphStyle,
  resolveParagraphStyle,
} from '@/models/ParagraphStyle';
import type { Score } from '@/models/Score';
import {
  getBeatNumberPosition,
  getBeatNumberText,
  resolveBeatNumberStyle,
  roundEm,
} from '@/services/BeatNumbers';
import { fontCatalog } from '@/services/FontCatalog';
import { fontService } from '@/services/FontService';
import { getInitialMartyriaNeumeBaselineCorrection } from '@/services/InitialMartyriaPitchMeasurementService';
import { GORTHMIKON, PELASTIKON } from '@/utils/constants';
import { escapeHtmlAttribute } from '@/utils/escapeHtmlAttribute';
import { resolveFontCss, resolveFontStyle } from '@/utils/fontStyle';
import {
  FONT_VARIANT_CSS_NAMES,
  FONT_VARIANT_PROPERTIES,
  fontVariantCssDeclarations,
} from '@/utils/fontVariants';
import {
  getFontFamilyWithFallback,
  getLegacyNeumeFontFamily,
} from '@/utils/getFontFamilyWithFallback';
import { resolvePageMargins } from '@/utils/PageMargins';
import { isRightHandPage } from '@/utils/PageNumbering';
import {
  getRichTextLanguage,
  getRichTextLanguageAttributes,
} from '@/utils/richTextLanguage';
import {
  buildRichTextNeumeCss,
  buildRichTextParagraphStyleCss,
} from '@/utils/richTextParagraphStyleCss';
import { Unit } from '@/utils/Unit';

import { LayoutService } from '../LayoutService';
import { MelismaHelperGreek } from '../MelismaHelperGreek';
import {
  getMusicSignBaselineOffset,
  getMusicSignRoom,
} from '../MusicSignMetrics';
import type { SbmuflGlyphName } from '../NeumeMappingService';
import { NeumeMappingService } from '../NeumeMappingService';
import { TextMeasurementService } from '../TextMeasurementService';

type InitialMartyriaStyles = Pick<
  Score,
  'initialMartyriaStyles' | 'defaultInitialMartyriaStyleId'
>;

/** What the text added to a mode key takes its look from. */
interface ModeKeyTextStyles {
  pageSetup: PageSetup;
  paragraphStyles: ParagraphStyle[];
  martyriaStyles: InitialMartyriaStyles;
}

function getInlineTextCss(
  style: Pick<
    ResolvedParagraphStyle,
    keyof InitialMartyriaAppearance | 'textDecoration'
  >,
) {
  const font = resolveFontStyle(style.fontFamily, style.fontStyle);
  return [
    `font-family: ${getFontFamilyWithFallback(font.cssFontFamily)};`,
    `font-size: ${Unit.toPt(style.fontSize)}pt;`,
    `font-weight: ${font.cssFontWeight};`,
    `font-style: ${font.cssFontStyle};`,
    ...fontVariantCssDeclarations(style),
    `color: ${style.color};`,
    `-webkit-text-stroke-width: ${Unit.toPt(style.strokeWidth)}pt;`,
    `-webkit-text-stroke-color: ${style.strokeColor};`,
    `text-decoration: ${style.textDecoration ?? 'none'};`,
  ];
}

/** A length for the page, or null for none. */
function toPtLength(length: number) {
  return length === 0 ? null : `${Unit.toPt(length)}pt`;
}

interface NeumeOffset {
  x: number | null;
  y: number | null;
}

const NoOffset: NeumeOffset = { x: null, y: null };
const byzhtmlVersion = import.meta.env.VITE_BYZHTML_VERSION;

interface TagInfo {
  tag: string;
  glyphName: string;
  salt: number | undefined;
}

interface ByzHtmlExporterConfig {
  classFthora: string;
  classGorgon: string;
  classIson: string;
  classNoteIndicator: string;
  classTempo: string;
  classTempoAbove: string;
  classMartyriaAlignRight: string;
  classTempoAlignRight: string;
  classNeumeParagraph: string;
  classNeumeParagraphCenter: string;
  classTextBox: string;
  classTextBoxInline: string;
  classTextBoxInlineBottom: string;
  classTextBoxInlineTop: string;
  classTextBoxMultipanel: string;
  classTextBoxMultipanelCenter: string;
  classTextBoxMultipanelLeft: string;
  classTextBoxMultipanelRight: string;
  classRichTextBox: string;
  classImageBox: string;
  classImageBoxInline: string;
  classModeKey: string;
  classModeKeyRightContainer: string;
  classModeKeyAmbitus: string;
  classModeKeyAmbitusText: string;
  classModeKeyAmbitusHigh: string;
  classModeKeyAmbitusLow: string;
  classMusicSign: string;
  classMusicSignGlyphs: string;
  classLineBreak: string;

  tagLyric: string;
  tagMelisma: string;
  tagNote: string;
  tagMartyria: string;
  tagDropCap: string;
  tagBeatNumber: string;

  attributeMelismaAuto: string;
  attributeMelismaHyphen: string;

  mapNeumeTag: Map<string, string>;
}

export function createByzHtmlDocument(
  style: string,
  body: string,
  melkiteRtl: boolean,
): string {
  const fontFaceCss = fontCatalog.getRegisteredFontFaceCss();
  const fontFeatureValuesCss = fontCatalog.getExportFontFeatureValuesCss();

  let injectRtl = '';

  if (melkiteRtl) {
    injectRtl = `<script>
  byzhtml.options.melkiteRtl = true;
</script>`;
  }

  return `<html>
  <head>
    <link
      rel="stylesheet"
      href="https://cdn.jsdelivr.net/gh/neanes/byzhtml@${byzhtmlVersion}/dist/Neanes.css"
    />

    <script src="https://cdn.jsdelivr.net/gh/neanes/byzhtml@${byzhtmlVersion}/dist/byzhtml.min.js"></script>

    ${injectRtl}

    <meta
      name="viewport"
      content="width=device-width, initial-scale=1.0, minimum-scale=1.0"
    />

    <meta charset="UTF-8">

    <style>
      ${fontFaceCss}
      ${fontFeatureValuesCss}
      ${style}
    </style>
  </head>
  <body>
    ${body}
  </body>
</html>`;
}

export class ByzHtmlExporter {
  neumeToTagMap: Map<Neume, TagInfo> = new Map<Neume, TagInfo>();

  // The built-in default styles are invariant for a given style list, so they
  // are resolved once per export instead of per element. The cache is keyed by
  // the style array reference.
  private resolvedDefaultStyles: {
    paragraphStyles: ParagraphStyle[];
    defaultTextBoxStyle: ResolvedParagraphStyle;
    lyricsStyle: ResolvedParagraphStyle;
    defaultDropCapStyle: ResolvedParagraphStyle;
    beatNumberStyle: ResolvedParagraphStyle;
  } | null = null;

  config: ByzHtmlExporterConfig = {
    classFthora: 'byz--f',
    classGorgon: 'byz--g',
    classIson: 'byz--ii',
    classNoteIndicator: 'byz--ni',
    classTempo: 'byz--t',
    classTempoAbove: 'byz--t-m',
    classMartyriaAlignRight: 'byz--m-align-right',
    classTempoAlignRight: 'byz--t-align-right',
    classNeumeParagraph: 'byz--neume-paragraph',
    classNeumeParagraphCenter: 'byz--neume-paragraph-center',
    classTextBox: 'byz--text-box',
    classRichTextBox: 'byz---rich-text-box',
    classTextBoxInline: 'byz--text-box-inline',
    classTextBoxInlineBottom: 'byz--text-box-inline-bottom',
    classTextBoxInlineTop: 'byz--text-box-inline-top',
    classTextBoxMultipanel: 'byz--text-box-multipanel',
    classTextBoxMultipanelCenter: 'byz--text-box-multipanel-center',
    classTextBoxMultipanelLeft: 'byz--text-box-multipanel-left',
    classTextBoxMultipanelRight: 'byz--text-box-multipanel-right',
    classImageBox: 'byz--image-box',
    classImageBoxInline: 'byz--image-box-inline',
    classModeKey: 'byz--mode-key',
    classModeKeyRightContainer: 'byz--mode-key-right-container',
    classModeKeyAmbitus: 'byz--mode-key-ambitus',
    classModeKeyAmbitusText: 'byz--mode-key-ambitus-text',
    classModeKeyAmbitusLow: 'byz--mode-key-ambitus-low',
    classModeKeyAmbitusHigh: 'byz--mode-key-ambitus-high',
    classMusicSign: 'byz--music-sign',
    classMusicSignGlyphs: 'byz--music-sign-glyphs',
    classLineBreak: 'byz--line-break',

    tagLyric: 'x-ly',
    tagMelisma: 'x-mel',
    tagNote: 'x-n',
    tagMartyria: 'x-m',
    tagDropCap: 'x-dc',
    tagBeatNumber: 'x-bn',

    attributeMelismaAuto: 'a',
    attributeMelismaHyphen: 'h',

    mapNeumeTag: this.createNeumeTagMap(),
  };

  private getResolvedDefaultStyles(paragraphStyles: ParagraphStyle[]) {
    if (this.resolvedDefaultStyles?.paragraphStyles !== paragraphStyles) {
      this.resolvedDefaultStyles = {
        paragraphStyles,
        defaultTextBoxStyle: resolveParagraphStyle(
          paragraphStyles,
          BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText,
        ),
        lyricsStyle: resolveParagraphStyle(
          paragraphStyles,
          BUILT_IN_PARAGRAPH_STYLE_IDS.Lyrics,
        ),
        defaultDropCapStyle: resolveParagraphStyle(
          paragraphStyles,
          BUILT_IN_PARAGRAPH_STYLE_IDS.DropCap,
        ),
        beatNumberStyle: resolveBeatNumberStyle(paragraphStyles),
      };
    }

    return this.resolvedDefaultStyles;
  }

  exportScore(score: Score) {
    const style = this.exportPageSetup(score.pageSetup, score.paragraphStyles);

    const body = this.exportElements(
      score.staff.elements,
      score.pageSetup,
      score.paragraphStyles,
      4,
      score,
    );

    return createByzHtmlDocument(style, body, score.pageSetup.melkiteRtl);
  }

  exportPageSetup(pageSetup: PageSetup, paragraphStyles: ParagraphStyle[]) {
    const modeKeyStyle = resolveParagraphStyle(
      paragraphStyles,
      BUILT_IN_PARAGRAPH_STYLE_IDS.InitialMartyriaGreek,
    );
    const orientation = pageSetup.landscape ? 'landscape' : 'portrait';
    const firstPageMargins = resolvePageMargins(pageSetup, 1);
    const secondPageMargins = resolvePageMargins(pageSetup, 2);
    const firstPageIsRight = isRightHandPage(pageSetup, 1);
    const leftPageMargins = firstPageIsRight
      ? secondPageMargins
      : firstPageMargins;
    const rightPageMargins = firstPageIsRight
      ? firstPageMargins
      : secondPageMargins;
    const pageProgressionCss = this.getPageProgressionCss(
      pageSetup,
      firstPageIsRight,
    );

    const lyricOffsetH = pageSetup.melkiteRtl ? '0' : '3.6pt';
    const { defaultTextBoxStyle, lyricsStyle, defaultDropCapStyle } =
      this.getResolvedDefaultStyles(paragraphStyles);
    const defaultTextBoxFont = resolveFontStyle(
      defaultTextBoxStyle.fontFamily,
      defaultTextBoxStyle.fontStyle,
    );
    const defaultDropCapFont = resolveFontStyle(
      defaultDropCapStyle.fontFamily,
      defaultDropCapStyle.fontStyle,
    );
    const defaultLyricsFont = resolveFontStyle(
      lyricsStyle.fontFamily,
      lyricsStyle.fontStyle,
    );
    const defaultLyricsFontFamily = getFontFamilyWithFallback(
      defaultLyricsFont.cssFontFamily,
      pageSetup.neumeDefaultFontFamily,
    ).replaceAll('"', "'");
    const defaultDropCapFontFamily = getFontFamilyWithFallback(
      defaultDropCapFont.cssFontFamily,
    ).replaceAll('"', "'");
    const defaultTextBoxFontFamily = getFontFamilyWithFallback(
      defaultTextBoxFont.cssFontFamily,
    ).replaceAll('"', "'");
    const defaultRichTextBoxFontFamily = getFontFamilyWithFallback(
      defaultTextBoxStyle.fontFamily,
    ).replaceAll('"', "'");
    const defaultInlineRichTextBoxFontFamily = getFontFamilyWithFallback(
      lyricsStyle.fontFamily,
    ).replaceAll('"', "'");

    const style = `:root {
        ${pageProgressionCss.root}
        --byz-neume-font-family: ${pageSetup.neumeDefaultFontFamily};
        --byz-neume-font-size: ${Unit.toPt(pageSetup.neumeDefaultFontSize)}pt;
        
        --byz-lyric-font-family: ${defaultLyricsFontFamily};
        --byz-lyric-font-size: ${Unit.toPt(lyricsStyle.fontSize)}pt;
        --byz-lyric-offset-h: ${lyricOffsetH};
        --byz-lyric-offset-v: ${Unit.toPt(pageSetup.lyricsVerticalOffset)}pt;

        --byz-drop-cap-font-family: ${defaultDropCapFontFamily};
        --byz-drop-cap-font-size: ${Unit.toPt(defaultDropCapStyle.fontSize)}pt;
        --byz-drop-cap-offset-v: ${Unit.toPt(
          this.getDropCapAdjustment(
            pageSetup,
            defaultDropCapStyle,
            lyricsStyle,
          ),
        )}pt;
        --byz-drop-cap-color: ${defaultDropCapStyle.color};

        --byz-color-accidental: ${pageSetup.accidentalDefaultColor};
        --byz-color-agogi: ${pageSetup.tempoDefaultColor};
        --byz-color-barline: ${pageSetup.measureBarDefaultColor};
        --byz-color-fthora: ${pageSetup.fthoraDefaultColor};
        --byz-color-gorgon: ${pageSetup.gorgonDefaultColor};
        --byz-color-heteron: ${pageSetup.heteronDefaultColor};
        --byz-color-ison-indicator: ${pageSetup.isonDefaultColor};
        --byz-color-koronis: ${pageSetup.koronisDefaultColor};
        --byz-color-martyria: ${pageSetup.martyriaDefaultColor};
        --byz-color-note-indicator: ${pageSetup.noteIndicatorDefaultColor};
      }
      
      body {
        ${pageProgressionCss.body}
        margin: ${Unit.toPt(pageSetup.topMargin)}pt ${Unit.toPt(
          firstPageMargins.right,
        )}pt ${Unit.toPt(pageSetup.bottomMargin)}pt ${Unit.toPt(
          firstPageMargins.left,
        )}pt;
      }

      ${pageProgressionCss.leadingBlankPage}

      @page {
        margin: ${Unit.toPt(pageSetup.topMargin)}pt ${Unit.toPt(
          firstPageMargins.right,
        )}pt ${Unit.toPt(pageSetup.bottomMargin)}pt ${Unit.toPt(
          firstPageMargins.left,
        )}pt;
        size: ${pageSetup.pageSize} ${orientation}
      }

      ${
        pageSetup.facingPages
          ? `
      @page :left {
        margin: ${Unit.toPt(pageSetup.topMargin)}pt ${Unit.toPt(
          leftPageMargins.right,
        )}pt ${Unit.toPt(pageSetup.bottomMargin)}pt ${Unit.toPt(
          leftPageMargins.left,
        )}pt;
      }

      @page :right {
        margin: ${Unit.toPt(pageSetup.topMargin)}pt ${Unit.toPt(
          rightPageMargins.right,
        )}pt ${Unit.toPt(pageSetup.bottomMargin)}pt ${Unit.toPt(
          rightPageMargins.left,
        )}pt;
      }`
          : ''
      }

      @media print {
        body {
          margin: 0;
        }
      }

      @media screen and (max-width: 768px) {
        body {
          margin: 24px;
        }
      }

      ${this.config.tagLyric} {
        color: ${lyricsStyle.color};
        font-weight: ${defaultLyricsFont.cssFontWeight};
        font-style: ${defaultLyricsFont.cssFontStyle};
        ${fontVariantCssDeclarations(lyricsStyle).join('\n        ')}
        -webkit-text-stroke-width: ${lyricsStyle.strokeWidth};
        -webkit-text-stroke-color: ${lyricsStyle.strokeColor};
        text-decoration: ${lyricsStyle.textDecoration ?? 'none'};
      }

      ${this.config.tagDropCap} {
        font-weight: ${defaultDropCapFont.cssFontWeight};
        font-style: ${defaultDropCapFont.cssFontStyle};
        ${fontVariantCssDeclarations(defaultDropCapStyle).join('\n        ')}
        -webkit-text-stroke-width: ${defaultDropCapStyle.strokeWidth};
        -webkit-text-stroke-color: ${defaultDropCapStyle.strokeColor};
      }

      ${this.getTag('gorthmikon')}, ${this.getTag('pelastikon')} {
        --byz-neume-font-size: ${Unit.toPt(lyricsStyle.fontSize)}pt;
        line-height: ${Unit.toPt(lyricsStyle.fontSize)}pt;
      }

      ${this.config.tagMartyria}.${this.config.classMartyriaAlignRight} {
        margin-left: auto;
      }

      .${this.config.classLineBreak} {
        margin-left: auto;
      }

      .${this.config.classTextBox} {
        white-space: break-spaces;
        font-family: ${defaultTextBoxFontFamily};
        font-size: ${Unit.toPt(defaultTextBoxStyle.fontSize)}pt;
        font-weight: ${defaultTextBoxFont.cssFontWeight};
        font-style: ${defaultTextBoxFont.cssFontStyle};
        ${fontVariantCssDeclarations(defaultTextBoxStyle).join('\n        ')}
        color: ${defaultTextBoxStyle.color};
        -webkit-text-stroke-width: ${defaultTextBoxStyle.strokeWidth};
        -webkit-text-stroke-color: ${defaultTextBoxStyle.strokeColor};
        text-decoration: ${defaultTextBoxStyle.textDecoration ?? 'none'};
      }

      .${this.config.classTextBoxInline} {
        display: flex;
        flex-direction: column;
        position: relative;
      }

      .${this.config.classTextBoxInlineTop} {
        display: flex;
        flex-direction: column;
        flex-shrink: 0;
        justify-content: center;
        white-space: nowrap;
      }

      .${this.config.classTextBoxInlineBottom} {
        position: relative;
        white-space: nowrap;
      }

      .${this.config.classRichTextBox}.${this.config.classTextBoxInline} > .${this.config.classTextBoxInlineTop},
      .${this.config.classRichTextBox}.${this.config.classTextBoxInline} > .${this.config.classTextBoxInlineBottom} {
        display: block;
        position: absolute;
        transform: translateY(-100%);
      }

      .${this.config.classTextBoxMultipanel} {
        display: flex;
        position: relative;
      }

      .${this.config.classTextBoxMultipanelCenter} {
        flex: 1;
        text-align: center;
      }

      .${this.config.classTextBoxMultipanelLeft} {
        left: 0;
        position: absolute;
        text-align: left;
      }

      .${this.config.classTextBoxMultipanelRight} {
        position: absolute;
        right: 0;
        text-align: right;
      }

      .${this.config.classRichTextBox}.${this.config.classTextBoxMultipanel} {
        align-items: first baseline;
        direction: ltr;
        display: grid;
        grid-template-columns: minmax(0, 1fr);
      }

      .${this.config.classRichTextBox}.${this.config.classTextBoxMultipanel}:has(> * :is(hr, table, img)) {
        align-items: start;
      }

      .${this.config.classRichTextBox}.${this.config.classTextBoxMultipanel} > * {
        grid-area: 1 / 1;
        /* As in the editor. A side panel with only a line has no width of its own. */
        min-width: 2.5rem;
        overflow-wrap: anywhere;
        position: static;
      }

      .${this.config.classRichTextBox} > .${this.config.classTextBoxMultipanelLeft} {
        justify-self: left;
        z-index: 1;
      }

      .${this.config.classRichTextBox} > .${this.config.classTextBoxMultipanelRight} {
        justify-self: right;
        z-index: 1;
      }

      .${this.config.classTextBox}.${this.config.classTextBoxInline} {
        font-family: ${defaultInlineRichTextBoxFontFamily};
        font-size: ${Unit.toPt(lyricsStyle.fontSize)}pt;
        font-weight: ${defaultLyricsFont.cssFontWeight};
        font-style: ${defaultLyricsFont.cssFontStyle};
        ${fontVariantCssDeclarations(lyricsStyle).join('\n        ')}
        color: ${lyricsStyle.color};
        -webkit-text-stroke-width: ${lyricsStyle.strokeWidth};
        -webkit-text-stroke-color: ${lyricsStyle.strokeColor};
        text-decoration: ${lyricsStyle.textDecoration ?? 'none'};
      }

      .${this.config.classRichTextBox} {
        font-family: ${defaultRichTextBoxFontFamily};
        font-size: ${Unit.toPt(defaultTextBoxStyle.fontSize)}pt;
        font-weight: 400;
        font-style: normal;
        color: ${defaultTextBoxStyle.color};
      }

      .${this.config.classRichTextBox}.${this.config.classTextBoxInline} {
        font-family: ${defaultInlineRichTextBoxFontFamily};
        font-size: ${Unit.toPt(lyricsStyle.fontSize)}pt;
        font-weight: 400;
        font-style: normal;
        color: ${lyricsStyle.color};
      }

      ${buildRichTextNeumeCss(
        `.${this.config.classRichTextBox}`,
        'var(--byz-neume-font-family)',
      )}

      ${this.getRichTextStyleCss(paragraphStyles)}

      .${this.config.classImageBox} {
        display: flex;
        align-items: center;
      }

      .${this.config.classModeKey} {
        position: relative;
        color: ${modeKeyStyle.color};
        -webkit-text-stroke-width: ${Unit.toPt(modeKeyStyle.strokeWidth)}pt;
      }

      .${this.config.classModeKeyRightContainer} {
        position: absolute;
        right: 0;
      } 

      .${this.config.classModeKeyAmbitus} {
        position: relative;
        top: -0.15em;
      }

      .${this.config.classModeKeyAmbitusText} {
        font-family: Arial, Helvetica, sans-serif;
      }

      .${this.config.classModeKeyAmbitusLow} {
        margin-right: 10px;
        position: relative;
        top: -0.45em;
      }

      .${this.config.classModeKeyAmbitusHigh} {
        margin-left: 2px;
        margin-right: 4px;
        position: relative;
        top: -0.45em;
      }

      .${this.config.classModeKey} .${this.config.classTempo} {
        position: relative;
        top: -0.45em;
        margin-left: 8px;
      }

      .${this.config.classModeKey} .${this.config.classTempoAlignRight} {
        position: absolute;
        right: 0;
      }

      ${this.getMusicSignCss()}

      .${this.config.classNeumeParagraph} {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        margin-bottom: ${Unit.toPt(pageSetup.neumeDefaultFontSize)}pt;
      }

      .${this.config.classNeumeParagraph}:last-child {
        margin-bottom: 0;
      }

      .${this.config.classNeumeParagraphCenter} {
        justify-content: center;
      }
`;

    return style;
  }

  private getRichTextStyleCss(paragraphStyles: ParagraphStyle[]) {
    return buildRichTextParagraphStyleCss(
      paragraphStyles,
      `.${this.config.classRichTextBox}`,
    );
  }

  private getPageProgressionCss(
    pageSetup: PageSetup,
    firstPageIsRight: boolean,
  ) {
    const rootDeclarations: string[] = [];
    const bodyDeclarations: string[] = [];
    let leadingBlankPage = '';

    if (pageSetup.facingPages) {
      // CSS :left/:right follows page progression, not displayed page numbers.
      const progression = pageSetup.direction;
      const defaultFirstPageSide = progression === 'rtl' ? 'left' : 'right';
      const firstPageSide = firstPageIsRight ? 'right' : 'left';

      if (progression === 'rtl') {
        rootDeclarations.push('direction: rtl;');
        bodyDeclarations.push('direction: ltr;');
      }

      if (firstPageSide !== defaultFirstPageSide) {
        leadingBlankPage = `body::before {
        content: '';
        display: block;
        break-after: page;
        page-break-after: always;
      }`;
      }
    }

    return {
      root: rootDeclarations.join('\n        '),
      body: bodyDeclarations.join('\n        '),
      leadingBlankPage,
    };
  }

  exportElements(
    elements: ScoreElement[],
    pageSetup: PageSetup,
    paragraphStyles: ParagraphStyle[],
    indentation: number,
    martyriaStyles: InitialMartyriaStyles,
    startInsidePage: boolean = false,
  ) {
    const textStyles = { pageSetup, paragraphStyles, martyriaStyles };
    let result = '';

    let insidePage = startInsidePage;
    let needLineBreak = true;

    for (let i = 0; i < elements.length; i++) {
      const element = elements[i];

      switch (element.elementType) {
        case ElementType.Note:
          if (!insidePage) {
            result += this.startPage(indentation + 2, i, elements);
            insidePage = true;
          }

          result += this.exportNote(
            element as NoteElement,
            pageSetup,
            paragraphStyles,
            indentation + 2,
          );
          needLineBreak = true;
          break;
        case ElementType.Martyria:
          if (!insidePage) {
            result += this.startPage(indentation + 2, i, elements);
            insidePage = true;
          }

          result += this.exportMartyria(
            element as MartyriaElement,
            pageSetup,
            indentation + 2,
          );

          if ((element as MartyriaElement).alignRight) {
            result += this.endPage(indentation + 2, false);
            insidePage = false;
            needLineBreak = false;
          } else {
            needLineBreak = true;
          }
          break;
        case ElementType.DropCap:
          if (!insidePage) {
            result += this.startPage(indentation + 2, i, elements);
            insidePage = true;
          }

          result += this.exportDropCap(
            element as DropCapElement,
            paragraphStyles,
            indentation + 2,
          );

          needLineBreak = true;
          break;
        case ElementType.Tempo:
          if (!insidePage) {
            result += this.startPage(indentation + 2, i, elements);
            insidePage = true;
          }

          result += this.exportTempo(
            element as TempoElement,
            indentation + 2,
            pageSetup.tempoVerticalOffset,
          );

          needLineBreak = true;
          break;
        case ElementType.TextBox:
          const textBox = element as TextBoxElement;

          if (textBox.inline && !textBox.multipanel && !insidePage) {
            result += this.startPage(indentation + 2, i, elements);
            insidePage = true;
          } else if (insidePage && (!textBox.inline || textBox.multipanel)) {
            result += this.endPage(indentation + 2, needLineBreak);
            insidePage = false;
            needLineBreak = false;
          }

          result += this.exportTextBox(
            textBox,
            pageSetup,
            paragraphStyles,
            insidePage ? indentation + 2 : indentation,
          );

          if (
            textBox.inline &&
            textBox.fillWidth &&
            !isRightAlignedMartyria(elements[i + 1])
          ) {
            result += this.endPage(indentation + 2, false);
            insidePage = false;
            needLineBreak = false;
          }
          break;
        case ElementType.RichTextBox:
          const richTextBox = element as RichTextBoxElement;

          if (richTextBox.inline && !richTextBox.multipanel && !insidePage) {
            result += this.startPage(indentation + 2, i, elements);
            insidePage = true;
          } else if (
            insidePage &&
            (!richTextBox.inline || richTextBox.multipanel)
          ) {
            result += this.endPage(indentation + 2, needLineBreak);
            insidePage = false;
            needLineBreak = false;
          }

          result += this.exportRichTextBox(
            richTextBox,
            pageSetup,
            insidePage ? indentation + 2 : indentation,
            textStyles,
          );

          if (
            richTextBox.inline &&
            richTextBox.customWidth == null &&
            !isRightAlignedMartyria(elements[i + 1])
          ) {
            result += this.endPage(indentation + 2, false);
            insidePage = false;
            needLineBreak = false;
          }
          break;
        case ElementType.ModeKey:
          if (insidePage) {
            result += this.endPage(indentation + 2, needLineBreak);
            insidePage = false;
          }

          result += this.exportModeKey(element as ModeKeyElement, indentation, {
            textStyles,
          });
          break;
        case ElementType.ImageBox:
          if (insidePage && !(element as ImageBoxElement).inline) {
            result += this.endPage(indentation + 2, needLineBreak);
            insidePage = false;
            needLineBreak = false;
          }

          result += this.exportImageBox(
            element as ImageBoxElement,
            indentation,
          );
          break;
      }

      if ((element.lineBreak || element.pageBreak) && insidePage) {
        result += this.endPage(
          indentation + 2,
          element.pageBreak || element.lineBreakType !== LineBreakType.Center,
        );
        insidePage = false;
      }
    }

    if (insidePage) {
      result += this.endPage(indentation + 2, needLineBreak);
    }

    return result;
  }

  // Inline typography for lyric overrides. Missing fields continue to inherit
  // from the x-ly defaults.
  private getCustomLyricStyleAttribute(
    element: NoteElement,
    paragraphStyles: ParagraphStyle[],
    pageSetup: PageSetup,
  ): string {
    const { lyricsStyle } = this.getResolvedDefaultStyles(paragraphStyles);
    const resolvedLyricsStyle = resolveParagraphStyle(
      paragraphStyles,
      element.lyricsParagraphStyleId,
      element.getParagraphStyleOverrides(),
    );
    let style = '';

    if (resolvedLyricsStyle.color !== lyricsStyle.color) {
      style += `color: ${resolvedLyricsStyle.color};`;
    }

    if (
      resolvedLyricsStyle.fontFamily !== lyricsStyle.fontFamily ||
      resolvedLyricsStyle.fontStyle !== lyricsStyle.fontStyle
    ) {
      const font = resolveFontStyle(
        resolvedLyricsStyle.fontFamily,
        resolvedLyricsStyle.fontStyle,
      );
      const fontFamily = getFontFamilyWithFallback(
        font.cssFontFamily,
        pageSetup.neumeDefaultFontFamily,
      ).replaceAll('"', "'");

      style += `font-family: ${fontFamily};`;
      style += `font-weight: ${font.cssFontWeight};`;
      style += `font-style: ${font.cssFontStyle};`;
    }

    if (resolvedLyricsStyle.fontSize !== lyricsStyle.fontSize) {
      style += `font-size: ${Unit.toPt(resolvedLyricsStyle.fontSize)}pt;`;
    }

    if (resolvedLyricsStyle.strokeWidth !== lyricsStyle.strokeWidth) {
      style += `-webkit-text-stroke-width: ${resolvedLyricsStyle.strokeWidth};`;
    }

    if (resolvedLyricsStyle.strokeColor !== lyricsStyle.strokeColor) {
      style += `-webkit-text-stroke-color: ${resolvedLyricsStyle.strokeColor};`;
    }

    if (resolvedLyricsStyle.lineHeight !== lyricsStyle.lineHeight) {
      style += `line-height: ${resolvedLyricsStyle.lineHeight ?? 'normal'};`;
    }

    if (resolvedLyricsStyle.textDecoration !== lyricsStyle.textDecoration) {
      style += `text-decoration: ${resolvedLyricsStyle.textDecoration ?? 'none'};`;
    }

    for (const property of FONT_VARIANT_PROPERTIES) {
      if (resolvedLyricsStyle[property] !== lyricsStyle[property]) {
        style += `${FONT_VARIANT_CSS_NAMES[property]}: ${resolvedLyricsStyle[property] ?? 'normal'};`;
      }
    }

    return style === '' ? '' : ` style="${style}"`;
  }

  exportNote(
    element: NoteElement,
    pageSetup: PageSetup,
    paragraphStyles: ParagraphStyle[],
    indentation: number,
  ) {
    let inner = '';

    const measureBarLeft = this.exportNeume(
      element.measureBarLeft,
      indentation + 2,
      { x: element.measureBarLeftOffsetX, y: element.measureBarLeftOffsetY },
    );
    const isBarAbove = isMeasureBarAboveVariant(element.measureBarLeft);
    const isOnFthora = isBarOnFthora(element.quantitativeNeume);

    if (!isBarAbove) {
      inner += measureBarLeft;
    }

    if (element.vareia) {
      inner += this.exportNeume(VocalExpressionNeume.Vareia, indentation + 2, {
        x: element.vareiaOffsetX,
        y: element.vareiaOffsetY,
      });
    }

    inner += this.exportBeatNumber(
      element,
      pageSetup,
      paragraphStyles,
      indentation + 2,
    );

    inner += this.exportNeume(element.quantitativeNeume, indentation + 2);

    if (element.stavros) {
      inner += this.exportNeume(
        VocalExpressionNeume.Cross_Top,
        indentation + 2,
        {
          x: element.stavrosOffsetX,
          y: element.stavrosOffsetY,
        },
      );
    }

    inner += this.exportNeume(element.vocalExpressionNeume, indentation + 2, {
      x: element.vocalExpressionNeumeOffsetX,
      y: element.vocalExpressionNeumeOffsetY,
    });

    inner += this.exportNeume(element.timeNeume, indentation + 2, {
      x: element.timeNeumeOffsetX,
      y: element.timeNeumeOffsetY,
    });

    inner += this.exportNeume(
      element.gorgonNeume,
      indentation + 2,
      { x: element.gorgonNeumeOffsetX, y: element.gorgonNeumeOffsetY },
      this.config.classGorgon,
    );

    inner += this.exportNeume(
      element.secondaryGorgonNeume,
      indentation + 2,
      {
        x: element.secondaryGorgonNeumeOffsetX,
        y: element.secondaryGorgonNeumeOffsetY,
      },
      this.config.classGorgon,
    );

    // A bar right after a fthora goes on top of it (see isBarOnFthora).
    if (isBarAbove && !isOnFthora) {
      inner += measureBarLeft;
    }

    inner += this.exportNeume(
      element.fthora,
      indentation + 2,
      { x: element.fthoraOffsetX, y: element.fthoraOffsetY },
      this.config.classFthora,
    );

    if (isBarAbove && isOnFthora) {
      inner += measureBarLeft;
    }

    inner += this.exportNeume(
      element.secondaryFthora,
      indentation + 2,
      { x: element.secondaryFthoraOffsetX, y: element.secondaryFthoraOffsetY },
      this.config.classFthora,
    );

    inner += this.exportNeume(
      element.tertiaryFthora,
      indentation + 2,
      { x: element.tertiaryFthoraOffsetX, y: element.tertiaryFthoraOffsetY },
      this.config.classFthora,
    );

    inner += this.exportNeume(element.accidental, indentation + 2, {
      x: element.accidentalOffsetX,
      y: element.accidentalOffsetY,
    });

    inner += this.exportNeume(element.secondaryAccidental, indentation + 2, {
      x: element.secondaryAccidentalOffsetX,
      y: element.secondaryAccidentalOffsetY,
    });

    inner += this.exportNeume(element.tertiaryAccidental, indentation + 2, {
      x: element.tertiaryAccidentalOffsetX,
      y: element.tertiaryAccidentalOffsetY,
    });

    if (element.noteIndicator) {
      inner += this.exportNeume(
        element.noteIndicatorNeume,
        indentation + 2,
        { x: element.noteIndicatorOffsetX, y: element.noteIndicatorOffsetY },
        this.config.classNoteIndicator,
      );
    }

    inner += this.exportNeume(
      element.ison,
      indentation + 2,
      { x: element.isonOffsetX, y: element.computedIsonOffsetY },
      this.config.classIson,
    );

    inner += this.exportNeume(element.tie, indentation + 2, {
      x: element.tieOffsetX,
      y: element.tieOffsetY,
    });

    if (element.koronis) {
      inner += this.exportNeume(TimeNeume.Koronis, indentation + 2, {
        x: element.koronisOffsetX,
        y: element.koronisOffsetY,
      });
    }

    if (element.measureBarRight) {
      inner += this.exportNeume(MeasureBar.MeasureBarRight, indentation + 2, {
        x: element.measureBarRightOffsetX,
        y: element.measureBarRightOffsetY,
      });
    }

    const lyricStyleAttribute =
      element.lyrics.trim() != '' || element.melismaText.trim() != ''
        ? this.getCustomLyricStyleAttribute(element, paragraphStyles, pageSetup)
        : '';

    if (element.lyrics.trim() != '') {
      const lyrics = element.lyrics
        .replaceAll(
          PELASTIKON,
          `<${this.getTag('pelastikon')}></${this.getTag('pelastikon')}>`,
        )
        .replaceAll(
          GORTHMIKON,
          `<${this.getTag('gorthmikon')}></${this.getTag('gorthmikon')}>`,
        );

      inner += `<${this.config.tagLyric}${lyricStyleAttribute}>${lyrics}</${
        this.config.tagLyric
      }\n${this.getIndentationString(indentation)}>`;

      if (
        !pageSetup.disableGreekMelismata &&
        element.isMelismaStart &&
        !MelismaHelperGreek.isGreek(element.lyrics)
      ) {
        const hyphenAttribute = element.isHyphen
          ? ` ${this.config.attributeMelismaHyphen}`
          : '';

        inner += `<${this.config.tagMelisma} ${
          this.config.attributeMelismaAuto
        }${hyphenAttribute}></${
          this.config.tagMelisma
        }\n${this.getIndentationString(indentation)}>`;
      }
    } else if (element.melismaText.trim() != '') {
      inner += `<${this.config.tagLyric}${lyricStyleAttribute}>${
        element.melismaText
      }</${this.config.tagLyric}\n${this.getIndentationString(indentation)}>`;
    }

    return `<${this.config.tagNote}\n${this.getIndentationString(
      indentation + 2,
    )}>${inner}</${this.config.tagNote}\n${this.getIndentationString(
      indentation,
    )}>`;
  }

  exportMartyria(
    element: MartyriaElement,
    pageSetup: PageSetup,
    indentation: number,
  ) {
    const inner = this.exportMartyriaGlyphs(element, indentation);

    let classAttribute = '';

    if (element.alignRight) {
      classAttribute = ` class="${this.config.classMartyriaAlignRight}"`;
    }

    let styleAttribute = '';

    const offset = pageSetup.martyriaVerticalOffset + element.verticalOffset;
    if (offset != 0) {
      let style = '';

      style += 'position: relative;';
      style += `top: ${Unit.toPt(offset)}pt;`;

      styleAttribute = ` style="${style}"`;
    }

    return `<${
      this.config.tagMartyria
    }${styleAttribute}${classAttribute}\n${this.getIndentationString(
      indentation + 2,
    )}>${inner}</${this.config.tagMartyria}\n${this.getIndentationString(
      indentation,
    )}>`;
  }

  private exportMartyriaGlyphs(
    element: MartyriaElement,
    indentation: number,
    toLength = toPtLength,
    noteSpacing?: string,
  ) {
    let inner = '';

    // The martyria's own bars. A bar that layout draws at the line end for the
    // next line belongs to the note there, which exports it.
    const measureBarAbove = isMeasureBarAboveVariant(element.measureBarLeft)
      ? element.measureBarLeft
      : null;
    const measureBarBefore =
      measureBarAbove == null ? element.measureBarLeft : null;
    const measureBarBeforeSpacing =
      measureBarBefore != null
        ? toLength(element.computedMeasureBarLeftLeadingSpacing)
        : undefined;

    inner += this.exportNeume(measureBarBefore, indentation + 2);
    inner += this.exportNeume(
      element.tempoLeft,
      indentation + 2,
      NoOffset,
      this.config.classTempo,
      measureBarBeforeSpacing,
    );
    inner += this.exportNeume(
      element.note,
      indentation + 2,
      undefined,
      undefined,
      noteSpacing ??
        (element.tempoLeft == null ? measureBarBeforeSpacing : undefined),
    );
    inner += this.exportNeume(element.rootSign, indentation + 2);
    inner += this.exportNeume(
      element.fthora,
      indentation + 2,
      NoOffset,
      this.config.classFthora,
    );
    inner += this.exportNeume(
      element.tempo,
      indentation + 2,
      NoOffset,
      this.config.classTempoAbove,
    );
    inner += this.exportNeume(measureBarAbove, indentation + 2);

    if (element.alignRight) {
      inner += this.exportNeume(
        element.quantitativeNeume,
        indentation + 2,
        undefined,
        undefined,
        toLength(element.quantitativeNeumeSpacing),
      );
      inner += this.exportNeume(
        element.quantitativeNeumeFthora,
        indentation + 2,
        NoOffset,
        this.config.classFthora,
      );
    }

    inner += this.exportNeume(
      element.tempoRight,
      indentation + 2,
      NoOffset,
      this.config.classTempo,
      toLength(element.tempoRightSpacing),
    );
    inner += this.exportNeume(
      element.measureBarRight,
      indentation + 2,
      undefined,
      undefined,
      toLength(element.computedMeasureBarRightTrailingSpacing),
    );

    return inner;
  }

  exportDropCap(
    element: DropCapElement,
    paragraphStyles: ParagraphStyle[],
    indentation: number,
  ) {
    let styleAttribute = '';
    const overrides = element.getParagraphStyleOverrides();

    if (
      hasParagraphStyleOverrides(overrides) ||
      element.paragraphStyleId !== BUILT_IN_PARAGRAPH_STYLE_IDS.DropCap
    ) {
      const resolvedDropCapStyle = resolveParagraphStyle(
        paragraphStyles,
        element.paragraphStyleId,
        overrides,
      );
      const resolvedDropCapFont = resolveFontStyle(
        resolvedDropCapStyle.fontFamily,
        resolvedDropCapStyle.fontStyle,
      );

      let style = '';

      style += `color: ${resolvedDropCapStyle.color};`;
      style += `font-family: ${getFontFamilyWithFallback(
        resolvedDropCapFont.cssFontFamily,
      ).replaceAll('"', "'")};`;
      style += `font-size: ${Unit.toPt(resolvedDropCapStyle.fontSize)}pt;`;
      style += `font-weight: ${resolvedDropCapFont.cssFontWeight};`;
      style += `font-style: ${resolvedDropCapFont.cssFontStyle};`;
      style += fontVariantCssDeclarations(resolvedDropCapStyle).join('');
      style += `line-height: ${resolvedDropCapStyle.lineHeight ?? 'normal'};`;
      style += `-webkit-text-stroke-width: ${resolvedDropCapStyle.strokeWidth};`;
      style += `-webkit-text-stroke-color: ${resolvedDropCapStyle.strokeColor};`;

      styleAttribute = ` style="${style}"`;
    }

    return `<${this.config.tagDropCap}${styleAttribute}>${element.content}</${
      this.config.tagDropCap
    }\n${this.getIndentationString(indentation)}>`;
  }

  // A tempo in rich text stays on the baseline of the text, without an offset.
  exportTempo(element: TempoElement, indentation: number, verticalOffset = 0) {
    return this.exportNeume(
      element.neume,
      indentation,
      NoOffset,
      this.config.classTempo,
      undefined,
      verticalOffset != 0 ? toPtLength(verticalOffset) : undefined,
    );
  }

  exportTextBox(
    element: TextBoxElement,
    pageSetup: PageSetup,
    paragraphStyles: ParagraphStyle[],
    indentation: number,
  ) {
    let className = this.config.classTextBox;

    const { defaultTextBoxStyle, lyricsStyle } =
      this.getResolvedDefaultStyles(paragraphStyles);
    const overrides = element.getParagraphStyleOverrides();
    const resolvedParagraphStyle = resolveParagraphStyle(
      paragraphStyles,
      element.paragraphStyleId,
      overrides,
    );

    let style = '';
    const defaultTextDecoration = element.inline
      ? lyricsStyle.textDecoration
      : defaultTextBoxStyle.textDecoration;

    if (
      !element.inline ||
      hasParagraphStyleOverrides(overrides) ||
      element.paragraphStyleId !== BUILT_IN_PARAGRAPH_STYLE_IDS.Lyrics
    ) {
      style += `color: ${element.computedColor};`;
      style += `font-family: ${getFontFamilyWithFallback(
        element.computedFontFamily,
      ).replaceAll('"', "'")};`;
      style += `font-size: ${Unit.toPt(element.computedFontSize)}pt;`;
      style += `font-weight: ${element.computedFontWeight};`;
      style += `font-style: ${element.computedFontStyle};`;
      style += fontVariantCssDeclarations({
        fontVariantCaps: element.computedFontVariantCaps,
        fontVariantNumeric: element.computedFontVariantNumeric,
        fontVariantLigatures: element.computedFontVariantLigatures,
        fontVariantAlternates: element.computedFontVariantAlternates,
      }).join('');
      style += `line-height: ${element.computedLineHeight ?? 'normal'};`;
      style += `-webkit-text-stroke-width: ${element.computedStrokeWidth};`;
      style += `-webkit-text-stroke-color: ${element.computedStrokeColor};`;
      //style += `width: ${element.width};`;
      //style += `height: ${element.height};`;
    }

    if (resolvedParagraphStyle.textDecoration !== defaultTextDecoration) {
      style += `text-decoration: ${resolvedParagraphStyle.textDecoration ?? 'none'};`;
    }

    style += `text-align: ${element.computedAlignment};`;

    if (element.multipanel) {
      className += ` ${this.config.classTextBoxMultipanel}`;
      style += `width: ${Unit.toPt(element.width)}pt;`;
    } else if (element.inline) {
      className += ` ${this.config.classTextBoxInline}`;
      style += `width: ${Unit.toPt(element.width)}pt;`;
      style += `height: ${Unit.toPt(element.height)}pt;`;
    }

    const styleAttribute = ` style="${style}"`;

    let content = element.content;

    if (element.multipanel) {
      content = `<div class="${this.config.classTextBoxMultipanelLeft}">${element.contentLeft}</div><div class="${this.config.classTextBoxMultipanelCenter}">${element.contentCenter}</div><div class="${this.config.classTextBoxMultipanelRight}">${element.contentRight}</div>`;
    } else if (element.inline) {
      content = `<div class="${this.config.classTextBoxInlineTop}" style="height: ${Unit.toPt(element.height)}pt;">${element.content}</div><div class="${this.config.classTextBoxInlineBottom}" style="top: ${Unit.toPt(pageSetup.lyricsVerticalOffset)}pt;">${element.contentBottom}</div>`;
    }

    return `<div dir="auto" class="${className}"${styleAttribute}>${content}</div\n${this.getIndentationString(indentation)}>`;
  }

  exportRichTextBox(
    element: RichTextBoxElement,
    pageSetup: PageSetup,
    indentation: number,
    textStyles?: ModeKeyTextStyles,
  ) {
    let className = this.config.classRichTextBox;
    let style = '';
    const exportContent = (contentKey: RichTextBoxContentKey) =>
      replaceMusicSignsInHtml(
        replaceModeKeysInHtml(element[contentKey], ({ element: modeKey }) =>
          this.exportModeKey(modeKey, indentation, {
            embedded: true,
            textStyles,
          }),
        ),
        (sign, index) =>
          this.exportMusicSign(
            sign,
            element.resolvedMusicSigns[contentKey]?.[index] ?? null,
            pageSetup,
            indentation,
          ),
      );
    let content: string;
    const languageAttributes = getRichTextLanguageAttributes(
      getRichTextLanguage(element),
    );

    if (element.multipanel) {
      className += ` ${this.config.classTextBoxMultipanel}`;
      style += `width: ${Unit.toPt(element.width)}pt;`;
      const exportPanel = (
        panelClass: string,
        contentKey: RichTextBoxContentKey,
      ) =>
        `<div class="${panelClass}"${languageAttributes}>${exportContent(contentKey)}</div>`;
      content = [
        exportPanel(this.config.classTextBoxMultipanelLeft, 'contentLeft'),
        exportPanel(this.config.classTextBoxMultipanelCenter, 'contentCenter'),
        exportPanel(this.config.classTextBoxMultipanelRight, 'contentRight'),
      ].join('');
    } else if (element.inline) {
      className += ` ${this.config.classTextBoxInline}`;
      style += `width: ${Unit.toPt(element.width)}pt;`;
      style += `height: ${Unit.toPt(element.height)}pt;`;

      const topAnchor =
        element.defaultNeumeFontAscent -
        pageSetup.neumeDefaultFontSize * element.oligonMidpoint +
        element.defaultLyricsFontHeight / 2 +
        element.offsetYTop;
      const bottomAnchor =
        element.height +
        pageSetup.lyricsVerticalOffset +
        element.defaultLyricsFontHeight +
        element.offsetYBottom;

      content = `<div class="${this.config.classTextBoxInlineTop}" style="top: ${Unit.toPt(topAnchor)}pt;">${exportContent('content')}</div><div class="${this.config.classTextBoxInlineBottom}" style="top: ${Unit.toPt(bottomAnchor)}pt;">${exportContent('contentBottom')}</div>`;
    } else {
      content = exportContent('content');
    }

    const styleAttribute = style === '' ? '' : ` style="${style}"`;
    // The panels of a multipanel box sit left to right in every language, so the
    // language goes on each panel instead of the row.
    const boxLanguageAttributes = element.multipanel ? '' : languageAttributes;

    return `<div class="${className}"${boxLanguageAttributes}${styleAttribute}>${content}</div\n${this.getIndentationString(indentation)}>`;
  }

  /**
   * A martyria or tempo in rich text, drawn as RichTextMusicSign does. Lengths
   * are in em of the glyphs.
   */
  private exportMusicSign(
    sign: MusicSignData,
    resolved: ResolvedMartyriaSign | null,
    pageSetup: PageSetup,
    indentation: number,
  ) {
    const lineBreak = `\n${this.getIndentationString(indentation)}`;
    // byzhtml draws the legacy neume fonts.
    const fontFamily = getLegacyNeumeFontFamily(
      pageSetup.neumeDefaultFontFamily,
    );
    const toEm = (length: number) => length / pageSetup.neumeDefaultFontSize;
    let inner: string;

    if (sign.kind === 'tempo') {
      inner = this.exportTempo(createTempoElementFromSign(sign), indentation);
    } else {
      const martyria = LayoutService.createDrawnMusicSignMartyria(
        sign,
        resolved,
        pageSetup,
      );
      // The legacy fonts have a wide space before a note. The app's do not.
      const noteSpacing =
        toEm(martyria.tempoLeftSpacing - martyria.computedTempoLeftOffsetX) -
        fontService.getGlyphBBox(
          fontFamily,
          NeumeMappingService.getMapping(martyria.note).glyphName,
        ).bBoxSW[0];
      const glyphs = martyria.error
        ? '?'
        : this.exportMartyriaGlyphs(
            martyria,
            indentation,
            (length) => (length === 0 ? null : `${roundEm(toEm(length))}em`),
            `${roundEm(noteSpacing)}em`,
          );
      inner = `<${this.config.tagMartyria}>${glyphs}</${this.config.tagMartyria}${lineBreak}>`;
    }

    const { size } = sign;
    const { capitalHeight } = fontService.getMetrics(fontFamily);
    const fontSize =
      size === undefined
        ? 'var(--byz-neume-font-size)'
        : size === 'text'
          ? // The size whose capitals are as tall as those of the text around it.
            `${roundEm(1 / capitalHeight)}cap`
          : `${Unit.toPt(size)}pt`;
    // The same for every sign, whatever is attached to it, as in the app.
    const { above, below } = getMusicSignRoom(fontFamily, null);
    // getMusicSignCss can take away the room below.
    const roomBelow = `var(--byz-music-sign-below, ${roundEm(below)}em)`;

    // The styles are inline because Copy as HTML leaves out the style sheet.
    const signStyle = [
      'display: inline-block;',
      `font-size: ${fontSize};`,
      'line-height: 0;',
      `color: ${pageSetup.neumeDefaultColor};`,
      'font-style: normal;',
      'font-weight: normal;',
      'letter-spacing: normal;',
      'text-indent: 0;',
      'white-space: nowrap;',
      '-webkit-text-stroke-width: 0;',
    ].join(' ');
    const roomStyle = [
      'display: inline-block;',
      `height: calc(${roundEm(above)}em + ${roomBelow});`,
      `vertical-align: calc(-1 * ${roomBelow});`,
    ].join(' ');
    // byzhtml sets the neume size on each glyph and again inside it. At 1em
    // both keep the size of the sign.
    const glyphsStyle = [
      '--byz-neume-font-size: 1em;',
      'display: inline-block;',
      `margin-inline: ${roundEm(LayoutService.getMusicSignMargin(pageSetup))}em;`,
      'position: relative;',
      `top: ${roundEm(getMusicSignBaselineOffset(fontFamily))}em;`,
    ].join(' ');

    return `<span class="${this.config.classMusicSign}" dir="ltr" style="${signStyle}"><span style="${roomStyle}"></span><span class="${this.config.classMusicSignGlyphs}" style="${glyphsStyle}">${inner}</span></span${lineBreak}>`;
  }

  private getMusicSignCss() {
    // An inline box is placed by its bottom edge, so the room below a sign must
    // not push the text up. exportMusicSign has the rest of the styles.
    return `.${this.config.classTextBoxInline} > * > :last-child .${this.config.classMusicSign} {
        --byz-music-sign-below: 0em;
      }`;
  }

  /**
   * The line of a mode key with added text. The mode name is always the Greek
   * signature here, which has no separate mode sign.
   */
  private exportModeKeyLine(
    element: ModeKeyElement,
    content: readonly ModeKeyContentItem[],
    resolvedStyle: ResolvedInitialMartyriaStyle,
    pageSetup: PageSetup,
    indentation: number,
  ) {
    // The glyphs of the music font sit above the baseline of the text.
    const raise = getInitialMartyriaNeumeBaselineCorrection({
      initialMartyriaBaseline: fontService.getMetrics(
        getLegacyNeumeFontFamily(pageSetup.neumeDefaultFontFamily),
      ).initialMartyriaBaseline,
      glyphFontSize: 1,
    });
    const line = getPrintedModeKeyContent(
      orderModeKeyContent(
        content,
        getModeKeyChipOrder(resolvedStyle.style.structure),
      ),
      ['modeName', 'startingNote'],
    );
    let inner = '';
    let stretch: ModeKeyTextItem[] = [];
    const addStretch = () => {
      // The glyphs keep their own distance, so a space alone between them or
      // at an end of the line adds nothing.
      if (stretch.some((item) => item.text.trim() !== '')) {
        inner += this.exportAddedText(
          stretch,
          resolvedStyle,
          raise,
          indentation,
        );
      }
      stretch = [];
    };
    for (const item of line) {
      if (item.kind === 'text') {
        stretch.push(item);
        continue;
      }
      addStretch();
      inner +=
        item.kind === 'modeName'
          ? this.exportModeKeyName(element, indentation)
          : this.exportModeKeyNotes(element, indentation);
    }
    addStretch();
    return inner;
  }

  /**
   * Neighboring texts of a mode key. Texts of one direction share an element,
   * so that a change of formatting within a phrase does not reorder it. They
   * are raised by `raise`, in ems of the glyphs.
   */
  private exportAddedText(
    items: readonly ModeKeyTextItem[],
    resolvedStyle: ResolvedInitialMartyriaStyle,
    raise: number,
    indentation: number,
  ) {
    const lineBreak = `\n${this.getIndentationString(indentation)}`;
    let result = '';
    let currentDirection: TextDirection | null = null;
    for (const { item, direction } of splitTextItemsByDirection(items, 'ltr')) {
      if (direction !== currentDirection) {
        if (currentDirection != null) {
          result += `</span${lineBreak}>`;
        }
        // The language of the text is not known, and it need not be Greek.
        result += `<span lang="" dir="${direction}" style="position: relative; top: ${roundEm(-raise)}em;">`;
        currentDirection = direction;
      }
      const { appearance, underline } = resolveAddedTextAppearance(
        item,
        resolvedStyle,
      );
      const css = [
        'white-space: pre;',
        ...getInlineTextCss({
          ...appearance,
          textDecoration: underline ? 'underline' : null,
        }),
      ]
        .join(' ')
        .replaceAll('"', "'");
      result += `<span style="${css}">${escapeHtmlAttribute(item.text)}</span${lineBreak}>`;
    }
    return `${result}</span${lineBreak}>`;
  }

  // BYZHTML's music fonts position marks on the original Greek glyphs.
  private exportModeKeyName(element: ModeKeyElement, indentation: number) {
    let inner = this.exportNeume(ModeSign.Ekhos, indentation);

    if (element.isPlagal) {
      inner += this.exportNeume(ModeSign.Plagal, indentation);
    }

    if (element.isVarys) {
      inner += this.exportNeume(ModeSign.Varys, indentation);
    }

    inner += this.exportNeume(element.martyria, indentation);
    return inner;
  }

  private exportModeKeyNotes(element: ModeKeyElement, indentation: number) {
    let inner = this.exportNeume(element.note, indentation);
    inner += this.exportNeume(
      element.fthoraAboveNote,
      indentation,
      NoOffset,
      this.config.classFthora,
    );
    inner += this.exportNeume(element.quantitativeNeumeAboveNote, indentation);
    inner += this.exportNeume(element.note2, indentation);
    inner += this.exportNeume(
      element.fthoraAboveNote2,
      indentation,
      NoOffset,
      this.config.classFthora,
    );
    inner += this.exportNeume(element.quantitativeNeumeAboveNote2, indentation);
    for (const group of getModeKeyTrailingGlyphGroups(element)) {
      for (const neume of group) {
        inner += this.exportNeume(neume, indentation);
      }
    }

    return inner;
  }

  exportModeKey(
    element: ModeKeyElement,
    indentation: number,
    {
      embedded = false,
      textStyles,
    }: { embedded?: boolean; textStyles?: ModeKeyTextStyles } = {},
  ) {
    const resolvedStyle =
      textStyles &&
      resolveModeKeyInitialMartyriaStyle({
        element,
        paragraphStyles: textStyles.paragraphStyles,
        initialMartyriaStyles: textStyles.martyriaStyles.initialMartyriaStyles,
        defaultInitialMartyriaStyleId:
          textStyles.martyriaStyles.defaultInitialMartyriaStyleId,
      });
    let inner =
      element.content == null || resolvedStyle == null
        ? this.exportModeKeyName(element, indentation + 2) +
          this.exportModeKeyNotes(element, indentation + 2)
        : this.exportModeKeyLine(
            element,
            element.content,
            resolvedStyle,
            textStyles!.pageSetup,
            indentation + 2,
          );

    let rightContainer = false;

    if (element.showAmbitus) {
      inner += `<span class="${this.config.classModeKeyRightContainer}">`;
      rightContainer = true;

      inner += `<span class="${this.config.classModeKeyAmbitus}">`;
      inner += `<span class="${this.config.classModeKeyAmbitusText}">(</span>`;
      inner += `<span class="${this.config.classModeKeyAmbitusLow}">`;
      inner += this.exportNeume(
        element.ambitusLowNote,
        indentation + 2,
        NoOffset,
      );

      inner += this.exportNeume(
        element.ambitusLowRootSign,
        indentation + 2,
        NoOffset,
      );
      inner += '</span>';
      inner += `<span class="${this.config.classModeKeyAmbitusText}">-</span>`;
      inner += `<span class="${this.config.classModeKeyAmbitusHigh}">`;
      inner += this.exportNeume(
        element.ambitusHighNote,
        indentation + 2,
        NoOffset,
      );

      inner += this.exportNeume(
        element.ambitusHighRootSign,
        indentation + 2,
        NoOffset,
      );
      inner += '</span>';
      inner += `<span class="${this.config.classModeKeyAmbitusText}">)</span>`;
      inner += '</span>';
    }

    if (element.tempo && element.tempoAlignRight && !rightContainer) {
      inner += `<span class="${this.config.classModeKeyRightContainer}">`;
      rightContainer = true;
    }

    inner += this.exportNeume(
      element.tempo,
      indentation + 2,
      NoOffset,
      this.config.classTempo,
    );

    if (rightContainer) {
      inner += `</span>`;
    }

    let style = `text-align: ${element.alignment};`;

    if (element.color != null) {
      style += `color: ${element.color};`;
    }

    if (element.strokeWidth != null) {
      style += `-webkit-text-stroke-width: ${Unit.toPt(element.strokeWidth)}pt;`;
    }

    if (resolvedStyle != null) {
      // As in the app, the capitals of the glyphs are as tall as those of the
      // text. The styles are inline because Copy as HTML leaves out the style
      // sheet. byzhtml sets the neume size on each glyph and again inside it,
      // and at 1em both keep the size.
      const { fontFamily, fontStyle, fontSize } =
        resolvedStyle.primaryAppearance;
      const { cssFontFamily } = resolveFontStyle(fontFamily, fontStyle);
      const { capitalHeight } = fontService.getMetrics(
        getLegacyNeumeFontFamily(textStyles!.pageSetup.neumeDefaultFontFamily),
      );
      style += `font-family: ${getFontFamilyWithFallback(cssFontFamily).replaceAll('"', "'")};`;
      style += `font-size: ${Unit.toPt(fontSize)}pt;`;
      inner = `<span style="font-size: ${roundEm(1 / capitalHeight)}cap; --byz-neume-font-size: 1em;">${inner}</span>`;
    }

    const className = this.config.classModeKey;

    const tag = embedded ? 'span' : 'div';

    return `<${tag} class="${className}" lang="el" dir="ltr" style="${style}"\n${this.getIndentationString(
      indentation + 2,
    )}>${inner}</${tag}\n${this.getIndentationString(indentation)}>`;
  }

  exportImageBox(element: ImageBoxElement, indentation: number) {
    let styleAttribute = '';

    let className = this.config.classImageBox;

    let style = '';

    if (!element.inline) {
      style += `justify-content: ${element.alignment};`;
    }

    style += `text-align: ${element.alignment};`;

    styleAttribute = ` style="${style}"`;

    if (element.inline) {
      className += ` ${this.config.classImageBoxInline}`;
    }

    const imgTag = `<img src="${element.data}" style="width: ${element.imageWidth}px; height: ${element.imageHeight}px" />`;

    return `<div class="${className}"${styleAttribute}>\n${this.getIndentationString(
      indentation + 4,
    )}${imgTag}\n${this.getIndentationString(
      indentation,
    )}</div\n${this.getIndentationString(indentation)}>`;
  }

  /**
   * A beat number: a point without width before the neume, moved to the neume's
   * anchor, with the text centered on it (as NeumeBoxSyllable draws it). The
   * styles are inline because byzhtml does not know this tag, and Copy as HTML
   * has no style sheet.
   */
  exportBeatNumber(
    element: NoteElement,
    pageSetup: PageSetup,
    paragraphStyles: ParagraphStyle[],
    indentation: number,
  ) {
    if (element.drawnMeasureNumber == null) {
      return '';
    }

    // byzhtml draws the legacy neume fonts, whose side bearings are different.
    const { x, y } = getBeatNumberPosition(
      element,
      getLegacyNeumeFontFamily(pageSetup.neumeDefaultFontFamily),
    );
    const tag = this.config.tagBeatNumber;

    const position = [
      'position: relative;',
      'display: inline-block;',
      `left: ${roundEm(x)}em;`,
      `top: ${roundEm(y)}em;`,
      'width: 0;',
      'font-size: var(--byz-neume-font-size);',
      'line-height: 0;',
      'white-space: nowrap;',
    ].join(' ');

    return `<${tag} style="${position}"><span style="${this.getBeatNumberTextCss(
      paragraphStyles,
    )}">${getBeatNumberText(
      element.drawnMeasureNumber,
    )}</span></${tag}\n${this.getIndentationString(indentation)}>`;
  }

  private getBeatNumberTextCss(paragraphStyles: ParagraphStyle[]) {
    const { beatNumberStyle: style } =
      this.getResolvedDefaultStyles(paragraphStyles);

    return [
      'display: inline-block;',
      'transform: translateX(-50%);',
      ...getInlineTextCss(style),
    ]
      .join(' ')
      .replaceAll('"', "'");
  }

  exportNeume(
    neume: Neume | null,
    indentation: number,
    offset?: NeumeOffset,
    classname?: string,
    marginLeft?: string | null,
    top?: string | null,
  ) {
    if (neume == null) {
      return '';
    }

    const tagInfo = this.getTagInfo(neume);

    let styleAttribute = '';
    let saltAttribute = '';
    let classAttribute = '';
    let nameAttribute = '';

    if (offset?.x != null) {
      styleAttribute = ` left="${offset.x}em"`;
    }

    if (offset?.y != null) {
      styleAttribute += ` top="${offset.y}em"`;
    }

    let style = '';

    if (marginLeft != null) {
      style += `margin-left: ${marginLeft};`;
    }

    if (top != null) {
      style += `position: relative;top: ${top};`;
    }

    if (style != '') {
      styleAttribute += ` style="${style}"`;
    }

    if (tagInfo.salt != null) {
      saltAttribute = ` salt="${tagInfo.salt}"`;
    }

    if (classname != null) {
      classAttribute = ` class="${classname}"`;
    }

    if (tagInfo.tag === 'x-neume') {
      nameAttribute = ` name=${tagInfo.glyphName}`;
    }

    return `<${
      tagInfo.tag
    }${classAttribute}${styleAttribute}${saltAttribute}${nameAttribute}></${
      tagInfo.tag
    }\n${this.getIndentationString(indentation)}>`;
  }

  startPage(indentation: number, index: number, elements: ScoreElement[]) {
    const center = this.shouldCenterParagraph(index, elements)
      ? ` ${this.config.classNeumeParagraphCenter}`
      : '';

    return `<div class="${
      this.config.classNeumeParagraph
    }${center}"\n${this.getIndentationString(indentation)}>`;
  }

  endPage(indentation: number, needLineBreak: boolean) {
    const lineBreak = needLineBreak
      ? `<div class="${
          this.config.classLineBreak
        }"></div\n${this.getIndentationString(indentation + 2)}>`
      : '';

    return `${lineBreak}</div\n${this.getIndentationString(indentation)}>`;
  }

  shouldCenterParagraph(index: number, elements: ScoreElement[]) {
    for (let i = index; i < elements.length; i++) {
      const element = elements[i];

      if (element.lineBreak && element.lineBreakType === LineBreakType.Center) {
        return true;
      }

      if (
        element.lineBreak ||
        element.pageBreak ||
        element.elementType === ElementType.ModeKey
      ) {
        return false;
      }

      if (
        element.elementType === ElementType.TextBox &&
        !(element as TextBoxElement).inline
      ) {
        return false;
      }

      if (
        element.elementType === ElementType.ImageBox &&
        !(element as ImageBoxElement).inline
      ) {
        return false;
      }

      if (isRightAlignedMartyria(element)) {
        return false;
      }
    }

    return false;
  }

  getTagInfo(neume: Neume) {
    if (!this.neumeToTagMap.has(neume)) {
      const mapping = NeumeMappingService.getMapping(neume);

      this.neumeToTagMap.set(neume, {
        tag: this.getTag(mapping.glyphName) ?? 'x-neume',
        glyphName: mapping.glyphName,
        salt: mapping.salt,
      });
    }

    return this.neumeToTagMap.get(neume)!;
  }

  getIndentationString(indentation: number) {
    let result = '';

    for (let i = 0; i < indentation; i++) {
      result += ' ';
    }

    return result;
  }

  getDropCapAdjustment(
    pageSetup: PageSetup,
    defaultDropCapStyle: ResolvedParagraphStyle,
    lyricsStyle: ResolvedParagraphStyle,
  ) {
    const neumeHeight = TextMeasurementService.getFontHeight(
      pageSetup.neumeDefaultFontCss,
    );
    // Line height does not affect canvas font metrics.
    const font = resolveFontCss(defaultDropCapStyle);

    const fontBoundingBoxDescent =
      TextMeasurementService.getFontBoundingBoxDescent(font);

    // TODO this doesn't work correctly for every font
    return (
      neumeHeight +
      lyricsStyle.fontSize +
      pageSetup.lyricsVerticalOffset -
      fontBoundingBoxDescent
    );
  }

  getTag(glyphName: SbmuflGlyphName) {
    return this.config.mapNeumeTag.get(glyphName);
  }

  createNeumeTagMap() {
    const map = new Map<string, string>();
    map.set('ison', 'x-i');
    map.set('oligon', 'x-o');
    map.set('oligonKentimaMiddle', 'x-o2-m');
    map.set('oligonKentimaBelow', 'x-o2');
    map.set('oligonKentimaAbove', 'x-o3');
    map.set('oligonYpsiliRight', 'x-o4');
    map.set('oligonYpsiliLeft', 'x-o5');
    map.set('oligonKentimaYpsiliRight', 'x-o6');
    map.set('oligonKentimaYpsiliMiddle', 'x-o7');
    map.set('oligonDoubleYpsili', 'x-o8');
    map.set('oligonKentimataDoubleYpsili', 'x-o9');
    map.set('oligonKentimaDoubleYpsiliRight', 'x-o10');
    map.set('oligonKentimaDoubleYpsiliLeft', 'x-o11');
    map.set('oligonTripleYpsili', 'x-o12');
    map.set('oligonKentimataTripleYpsili', 'x-o13');
    map.set('oligonKentimaTripleYpsili', 'x-o14');
    map.set('oligonIson', 'x-o-i');
    map.set('oligonApostrofos', 'x-o-a');
    map.set('oligonYporroi', 'x-o-y');
    map.set('oligonElafron', 'x-o-e');
    map.set('oligonElafronApostrofos', 'x-o-ea');
    map.set('oligonChamili', 'x-o-ch');
    map.set('isonApostrofos', 'x-i-a');
    map.set('apostrofos', 'x-a');
    map.set('apostrofosSyndesmos', 'x-aa');
    map.set('yporroi', 'x-y');
    map.set('elafron', 'x-e');
    map.set('runningElafron', 'x-re');
    map.set('elafronApostrofos', 'x-ea');
    map.set('chamili', 'x-ch');
    map.set('chamiliApostrofos', 'x-ch5');
    map.set('chamiliElafron', 'x-ch6');
    map.set('chamiliElafronApostrofos', 'x-ch7');
    map.set('doubleChamili', 'x-ch8');
    map.set('doubleChamiliApostrofos', 'x-ch9');
    map.set('doubleChamiliElafron', 'x-ch10');
    map.set('doubleChamiliElafronApostrofos', 'x-ch11');
    map.set('tripleChamili', 'x-ch12');
    map.set('petastiIson', 'x-p0');
    map.set('petasti', 'x-p');
    map.set('petastiOligon', 'x-p2');
    map.set('petastiKentima', 'x-p3');
    map.set('petastiYpsiliRight', 'x-p4');
    map.set('petastiYpsiliLeft', 'x-p5');
    map.set('petastiKentimaYpsiliRight', 'x-p6');
    map.set('petastiKentimaYpsiliMiddle', 'x-p7');
    map.set('petastiDoubleYpsili', 'x-p8');
    map.set('petastiKentimataDoubleYpsili', 'x-p9');
    map.set('petastiKentimaDoubleYpsiliRight', 'x-p10');
    map.set('petastiKentimaDoubleYpsiliLeft', 'x-p11');
    map.set('petastiTripleYpsili', 'x-p12');
    map.set('petastiKentimataTripleYpsili', 'x-p13');
    map.set('petastiKentimaTripleYpsili', 'x-p14');
    map.set('petastiApostrofos', 'x-p-a');
    map.set('petastiYporroi', 'x-p-y');
    map.set('petastiElafron', 'x-p-e');
    map.set('petastiRunningElafron', 'x-p-re');
    map.set('petastiElafronApostrofos', 'x-p-ea');
    map.set('petastiChamili', 'x-p-ch');
    map.set('petastiChamiliApostrofos', 'x-p-ch5');
    map.set('petastiChamiliElafron', 'x-p-ch6');
    map.set('petastiChamiliElafronApostrofos', 'x-p-ch7');
    map.set('petastiDoubleChamili', 'x-p-ch8');
    map.set('petastiDoubleChamiliApostrofos', 'x-p-ch9');
    map.set('kentima', 'x-kentima');
    map.set('kentimata', 'x-k');
    map.set('oligonKentimataBelow', 'x-ko');
    map.set('oligonKentimataAbove', 'x-ok');
    map.set('oligonIsonKentimata', 'x-o-i-k');
    map.set('oligonKentimaMiddleKentimata', 'x-o2-m-k');
    map.set('oligonYpsiliRightKentimata', 'x-o4-k');
    map.set('oligonYpsiliLeftKentimata', 'x-o5-k');
    map.set('oligonApostrofosKentimata', 'x-o-a-k');
    map.set('oligonYporroiKentimata', 'x-o-y-k');
    map.set('oligonElafronKentimata', 'x-o-e-k');
    map.set('oligonRunningElafronKentimata', 'x-o-re-k');
    map.set('oligonElafronApostrofosKentimata', 'x-o-ea-k');
    map.set('oligonChamiliKentimata', 'x-o-ch-k');
    map.set('vareia', 'x-var');
    map.set('psifiston', 'x-psi');
    map.set('antikenoma', 'x-anti');
    map.set('omalon', 'x-om');
    map.set('omalonConnecting', 'x-om-c');
    map.set('heteron', 'x-et');
    map.set('heteronConnecting', 'x-et-c');
    map.set('endofonon', 'x-endofonon');
    map.set('yfenAbove', 'x-yfen-above');
    map.set('yfenBelow', 'x-yfen-below');
    map.set('stavros', 'x-stavros');
    map.set('breath', 'x-breath');
    map.set('stavrosAbove', 'x-stavros-above');
    map.set('klasmaAbove', 'x-kl');
    map.set('klasmaBelow', 'x-kl-b');
    map.set('apli', 'x-apli');
    map.set('dipli', 'x-dipli');
    map.set('tripli', 'x-tripli');
    map.set('tetrapli', 'x-tetrapli');
    map.set('koronis', 'x-koronis');
    map.set('leimma1', 'x-l1');
    map.set('leimma2', 'x-l2');
    map.set('leimma3', 'x-l3');
    map.set('leimma4', 'x-l4');
    map.set('leimmaDot', 'x-leimma-dot');
    map.set('gorgonAbove', 'x-g');
    map.set('gorgonBelow', 'x-g-b');
    map.set('gorgonDottedLeft', 'x-dg');
    map.set('gorgonDottedRight', 'x-gd');
    map.set('digorgon', 'x-gg');
    map.set('digorgonDottedLeftBelow', 'x-dgg');
    map.set('digorgonDottedLeftAbove', 'x-gdg');
    map.set('digorgonDottedRight', 'x-ggd');
    map.set('trigorgon', 'x-ggg');
    map.set('trigorgonDottedLeftBelow', 'x-dggg');
    map.set('trigorgonDottedLeftAbove', 'x-ggdg');
    map.set('trigorgonDottedRight', 'x-gggd');
    map.set('argon', 'x-argon');
    map.set('diargon', 'x-diargon');
    map.set('triargon', 'x-triargon');
    map.set('gorgonSecondary', 'x-g-2');
    map.set('gorgonDottedLeftSecondary', 'x-dg-2');
    map.set('gorgonDottedRightSecondary', 'x-gd-2');
    map.set('digorgonSecondary', 'x-gg-2');
    map.set('digorgonDottedLeftBelowSecondary', 'x-dgg-2');
    map.set('digorgonDottedRightSecondary', 'x-ggd-2');
    map.set('digorgonDottedLeftSecondary', 'x-gdg-2');
    map.set('trigorgonSecondary', 'x-ggg-2');
    map.set('trigorgonDottedLeftBelowSecondary', 'x-dggg-2');
    map.set('trigorgonDottedLeftSecondary', 'x-ggdg-2');
    map.set('trigorgonDottedRightSecondary', 'x-gggd-2');
    map.set('agogiPoliArgi', 'x-t1');
    map.set('agogiArgoteri', 'x-t2');
    map.set('agogiArgi', 'x-t3');
    map.set('agogiMetria', 'x-t4');
    map.set('agogiMesi', 'x-t5');
    map.set('agogiGorgi', 'x-t6');
    map.set('agogiGorgoteri', 'x-t7');
    map.set('agogiPoliGorgi', 'x-t8');
    map.set('agogiPoliArgiAbove', 'x-t1-m');
    map.set('agogiArgoteriAbove', 'x-t2-m');
    map.set('agogiArgiAbove', 'x-t3-m');
    map.set('agogiMetriaAbove', 'x-t4-m');
    map.set('agogiMesiAbove', 'x-t5-m');
    map.set('agogiGorgiAbove', 'x-t6-m');
    map.set('agogiGorgoteriAbove', 'x-t7-m');
    map.set('agogiPoliGorgiAbove', 'x-t8-m');
    map.set('martyriaNoteZoLow', 'x-m-zo-low');
    map.set('martyriaNoteNiLow', 'x-m-ni-low');
    map.set('martyriaNotePaLow', 'x-m-pa-low');
    map.set('martyriaNoteVouLow', 'x-m-vou-low');
    map.set('martyriaNoteGaLow', 'x-m-ga-low');
    map.set('martyriaNoteDiLow', 'x-m-di-low');
    map.set('martyriaNoteKeLow', 'x-m-ke-low');
    map.set('martyriaNoteZo', 'x-m-zo');
    map.set('martyriaNoteNi', 'x-m-ni');
    map.set('martyriaNotePa', 'x-m-pa');
    map.set('martyriaNoteVou', 'x-m-vou');
    map.set('martyriaNoteGa', 'x-m-ga');
    map.set('martyriaNoteDi', 'x-m-di');
    map.set('martyriaNoteKe', 'x-m-ke');
    map.set('martyriaNoteZoHigh', 'x-m-zo-high');
    map.set('martyriaNoteNiHigh', 'x-m-ni-high');
    map.set('martyriaNotePaHigh', 'x-m-pa-high');
    map.set('martyriaNoteVouHigh', 'x-m-vou-high');
    map.set('martyriaNoteGaHigh', 'x-m-ga-high');
    map.set('martyriaNoteDiHigh', 'x-m-di-high');
    map.set('martyriaNoteKeHigh', 'x-m-ke-high');
    map.set('martyriaTick', 'x-m-tick');
    map.set('martyriaZoBelow', 'x-m-varys');
    map.set('martyriaDeltaBelow', 'x-m-delta');
    map.set('martyriaAlphaBelow', 'x-m-alpha');
    map.set('martyriaLegetosBelow', 'x-m-legetos');
    map.set('martyriaNanaBelow', 'x-m-nana');
    map.set('martyriaDeltaDottedBelow', 'x-m-delta-aa');
    map.set('martyriaAlphaDottedBelow', 'x-m-alpha-aa');
    map.set('martyriaHardChromaticPaBelow', 'x-m-hc-pa');
    map.set('martyriaHardChromaticDiBelow', 'x-m-hc-di');
    map.set('martyriaSoftChromaticDiBelow', 'x-m-sc-di');
    map.set('martyriaSoftChromaticKeBelow', 'x-m-sc-ke');
    map.set('martyriaZygosBelow', 'x-m-zygos');
    map.set('martyriaZoAbove', 'x-m-varys-a');
    map.set('martyriaDeltaAbove', 'x-m-delta-a');
    map.set('martyriaAlphaAbove', 'x-m-alpha-a');
    map.set('martyriaLegetosAbove', 'x-m-legetos-a');
    map.set('martyriaNanaAbove', 'x-m-nana-a');
    map.set('martyriaDeltaDottedAbove', 'x-m-delta-aa-a');
    map.set('martyriaAlphaDottedAbove', 'x-m-alpha-aa-a');
    map.set('martyriaHardChromaticPaAbove', 'x-m-hc-pa-a');
    map.set('martyriaHardChromaticDiAbove', 'x-m-hc-di-a');
    map.set('martyriaSoftChromaticDiAbove', 'x-m-sc-di-a');
    map.set('martyriaSoftChromaticKeAbove', 'x-m-sc-ke-a');
    map.set('martyriaZygosAbove', 'x-m-zygos-a');
    map.set('fthoraDiatonicNiLowAbove', 'x-f-d-ni-low');
    map.set('fthoraDiatonicPaAbove', 'x-f-d-pa');
    map.set('fthoraDiatonicVouAbove', 'x-f-d-vou');
    map.set('fthoraDiatonicGaAbove', 'x-f-d-ga');
    map.set('fthoraDiatonicDiAbove', 'x-f-d-di');
    map.set('fthoraDiatonicKeAbove', 'x-f-d-ke');
    map.set('fthoraDiatonicZoAbove', 'x-f-d-zo');
    map.set('fthoraDiatonicNiHighAbove', 'x-f-d-ni-high');
    map.set('fthoraHardChromaticPaAbove', 'x-f-hc-pa');
    map.set('fthoraHardChromaticDiAbove', 'x-f-hc-di');
    map.set('fthoraSoftChromaticDiAbove', 'x-f-sc-di');
    map.set('fthoraSoftChromaticKeAbove', 'x-f-sc-ke');
    map.set('fthoraEnharmonicAbove', 'x-f-agem');
    map.set('chroaZygosAbove', 'x-f-zygos');
    map.set('chroaKlitonAbove', 'x-f-kliton');
    map.set('chroaSpathiAbove', 'x-f-spathi');
    map.set('fthoraDiatonicNiLowSecondary', 'x-f-d-ni-low-2');
    map.set('fthoraDiatonicPaSecondary', 'x-f-d-pa-2');
    map.set('fthoraDiatonicVouSecondary', 'x-f-d-vou-2');
    map.set('fthoraDiatonicGaSecondary', 'x-f-d-ga-2');
    map.set('fthoraDiatonicDiSecondary', 'x-f-d-di-2');
    map.set('fthoraDiatonicKeSecondary', 'x-f-d-ke-2');
    map.set('fthoraDiatonicZoSecondary', 'x-f-d-zo-2');
    map.set('fthoraDiatonicNiHighSecondary', 'x-f-d-ni-high-2');
    map.set('fthoraHardChromaticPaSecondary', 'x-f-hc-pa-2');
    map.set('fthoraHardChromaticDiSecondary', 'x-f-hc-di-2');
    map.set('fthoraSoftChromaticDiSecondary', 'x-f-sc-di-2');
    map.set('fthoraSoftChromaticKeSecondary', 'x-f-sc-ke-2');
    map.set('fthoraEnharmonicSecondary', 'x-f-agem-2');
    map.set('chroaZygosSecondary', 'x-f-zygos-2');
    map.set('chroaKlitonSecondary', 'x-f-kliton-2');
    map.set('chroaSpathiSecondary', 'x-f-spathi-2');
    map.set('fthoraDiatonicNiLowTertiary', 'x-f-d-ni-low-3');
    map.set('fthoraDiatonicPaTertiary', 'x-f-d-pa-3');
    map.set('fthoraDiatonicVouTertiary', 'x-f-d-vou-3');
    map.set('fthoraDiatonicGaTertiary', 'x-f-d-ga-3');
    map.set('fthoraDiatonicDiTertiary', 'x-f-d-di-3');
    map.set('fthoraDiatonicKeTertiary', 'x-f-d-ke-3');
    map.set('fthoraDiatonicZoTertiary', 'x-f-d-zo-3');
    map.set('fthoraDiatonicNiHighTertiary', 'x-f-d-ni-high-3');
    map.set('fthoraHardChromaticPaTertiary', 'x-f-hc-pa-3');
    map.set('fthoraHardChromaticDiTertiary', 'x-f-hc-di-3');
    map.set('fthoraSoftChromaticDiTertiary', 'x-f-sc-di-3');
    map.set('fthoraSoftChromaticKeTertiary', 'x-f-sc-ke-3');
    map.set('fthoraEnharmonicTertiary', 'x-f-agem-3');
    map.set('chroaZygosTertiary', 'x-f-zygos-3');
    map.set('chroaKlitonTertiary', 'x-f-kliton-3');
    map.set('chroaSpathiTertiary', 'x-f-spathi-3');
    map.set('fthoraDiatonicNiLowBelow', 'x-f-d-ni-low-b');
    map.set('fthoraDiatonicPaBelow', 'x-f-d-pa-b');
    map.set('fthoraDiatonicVouBelow', 'x-f-d-vou-b');
    map.set('fthoraDiatonicGaBelow', 'x-f-d-ga-b');
    map.set('fthoraDiatonicDiBelow', 'x-f-d-di-b');
    map.set('fthoraDiatonicKeBelow', 'x-f-d-ke-b');
    map.set('fthoraDiatonicZoBelow', 'x-f-d-zo-b');
    map.set('fthoraDiatonicNiHighBelow', 'x-f-d-ni-high-b');
    map.set('fthoraHardChromaticPaBelow', 'x-f-hc-pa-b');
    map.set('fthoraHardChromaticDiBelow', 'x-f-hc-di-b');
    map.set('fthoraSoftChromaticDiBelow', 'x-f-sc-di-b');
    map.set('fthoraSoftChromaticKeBelow', 'x-f-sc-ke-b');
    map.set('fthoraEnharmonicBelow', 'x-f-agem-b');
    map.set('chroaZygosBelow', 'x-f-zygos-b');
    map.set('chroaKlitonBelow', 'x-f-kliton-b');
    map.set('chroaSpathiBelow', 'x-f-spathi-b');
    map.set('diesis2', 'x-di2');
    map.set('diesis4', 'x-di4');
    map.set('diesis6', 'x-di6');
    map.set('diesis8', 'x-di8');
    map.set('diesisGenikiAbove', 'x-di-g');
    map.set('diesisGenikiBelow', 'x-di-g-b');
    map.set('diesis2Secondary', 'x-di2-2');
    map.set('diesis4Secondary', 'x-di4-2');
    map.set('diesis6Secondary', 'x-di6-2');
    map.set('diesis8Secondary', 'x-di8-2');
    map.set('diesis2Tertiary', 'x-di2-3');
    map.set('diesis4Tertiary', 'x-di4-3');
    map.set('diesis6Tertiary', 'x-di6-3');
    map.set('diesis8Tertiary', 'x-di8-3');
    map.set('diesisGenikiSecondary', 'x-di-g-2');
    map.set('diesisGenikiTertiary', 'x-di-g-3');
    map.set('yfesis2', 'x-yf2');
    map.set('yfesis4', 'x-yf4');
    map.set('yfesis6', 'x-yf6');
    map.set('yfesis8', 'x-yf8');
    map.set('yfesisGenikiAbove', 'x-yf-g');
    map.set('yfesisGenikiBelow', 'x-yf-g-b');
    map.set('yfesis2Secondary', 'x-yf2-2');
    map.set('yfesis4Secondary', 'x-yf4-2');
    map.set('yfesis6Secondary', 'x-yf6-2');
    map.set('yfesis8Secondary', 'x-yf8-2');
    map.set('yfesis2Tertiary', 'x-yf2-3');
    map.set('yfesis4Tertiary', 'x-yf4-3');
    map.set('yfesis6Tertiary', 'x-yf6-3');
    map.set('yfesis8Tertiary', 'x-yf8-3');
    map.set('yfesisGenikiSecondary', 'x-yf-g-2');
    map.set('yfesisGenikiTertiary', 'x-yf-g-3');
    map.set('barlineSingle', 'x-bar');
    map.set('barlineDouble', 'x-bar2');
    map.set('barlineTheseos', 'x-bar-th');
    map.set('barlineShortSingle', 'x-bar-s');
    map.set('barlineShortDouble', 'x-bar2-s');
    map.set('barlineShortTheseos', 'x-bar-th-s');
    map.set('barlineSingleAbove', 'x-bar-a');
    map.set('barlineDoubleAbove', 'x-bar2-a');
    map.set('barlineTheseosAbove', 'x-bar-th-a');
    map.set('barlineShortSingleAbove', 'x-bar-s-a');
    map.set('barlineShortDoubleAbove', 'x-bar2-s-a');
    map.set('barlineShortTheseosAbove', 'x-bar-th-s-a');
    map.set('measureNumber2', 'x-mn2');
    map.set('measureNumber3', 'x-mn3');
    map.set('measureNumber4', 'x-mn4');
    map.set('measureNumber5', 'x-mn5');
    map.set('measureNumber6', 'x-mn6');
    map.set('measureNumber7', 'x-mn7');
    map.set('measureNumber8', 'x-mn8');
    map.set('noteIndicatorNi', 'x-ni-ni');
    map.set('noteIndicatorPa', 'x-ni-pa');
    map.set('noteIndicatorVou', 'x-ni-vou');
    map.set('noteIndicatorGa', 'x-ni-ga');
    map.set('noteIndicatorDi', 'x-ni-di');
    map.set('noteIndicatorKe', 'x-ni-ke');
    map.set('noteIndicatorZo', 'x-ni-zo');
    map.set('isonIndicatorUnison', 'x-ii-uni');
    map.set('isonIndicatorGaLow', 'x-ii-ga-low');
    map.set('isonIndicatorDiLow', 'x-ii-di-low');
    map.set('isonIndicatorKeLow', 'x-ii-ke-low');
    map.set('isonIndicatorZo', 'x-ii-zo');
    map.set('isonIndicatorNi', 'x-ii-ni');
    map.set('isonIndicatorPa', 'x-ii-pa');
    map.set('isonIndicatorVou', 'x-ii-vou');
    map.set('isonIndicatorGa', 'x-ii-ga');
    map.set('isonIndicatorDi', 'x-ii-di');
    map.set('isonIndicatorKe', 'x-ii-ke');
    map.set('isonIndicatorZoHigh', 'x-ii-zo-high');
    map.set('gorthmikon', 'x-gor');
    map.set('pelastikon', 'x-pel');
    map.set('modeFirst', 'x-mode-first');
    map.set('modeSecond', 'x-mode-second');
    map.set('modeThird', 'x-mode-third');
    map.set('modeThirdNana', 'x-mode-third-nana');
    map.set('modeFourth', 'x-mode-fourth');
    map.set('modeLegetos', 'x-mode-legetos');
    map.set('modePlagalFirst', 'x-mode-plagal-first');
    map.set('modePlagalSecond', 'x-mode-plagal-second');
    map.set('modeVarys', 'x-mode-varys');
    map.set('modeVarys2', 'x-mode-varys2');
    map.set('modePlagalFourth', 'x-mode-plagal-fourth');
    map.set('modeNi', 'x-mode-ni');
    map.set('modePa', 'x-mode-pa');
    map.set('modeVou', 'x-mode-vou');
    map.set('modeGa', 'x-mode-ga');
    map.set('modeDi', 'x-mode-di');
    map.set('modeKe', 'x-mode-ke');
    map.set('modeZo', 'x-mode-zo');
    map.set('modeOligonKentimaAbove', 'x-mode-oligon-kentima-above');
    map.set('modeOligonYpsili', 'x-mode-oligon-ypsili');
    map.set('modeElafron', 'x-mode-elafron');
    map.set('modeRunningElafron', 'x-mode-running-elafron');
    map.set('modePlagal', 'x-mode-plagal');
    map.set('modeWordEchos', 'x-mode-word-echos');
    map.set('modeWordVarys', 'x-mode-word-varys');
    map.set('modeAlpha', 'x-mode-alpha');
    map.set('modeBeta', 'x-mode-beta');
    map.set('modeGamma', 'x-mode-gamma');
    map.set('modeDelta', 'x-mode-delta');
    map.set('modeAlphaCapital', 'x-mode-alpha-capital');
    map.set('modeBetaCapital', 'x-mode-beta-capital');
    map.set('modeGammaCapital', 'x-mode-gamma-capital');
    map.set('modeDeltaCapital', 'x-mode-delta-capital');
    return map;
  }
}
