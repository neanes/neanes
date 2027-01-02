import type {
  DropCapElement,
  MartyriaElement,
  ModeKeyElement,
  NoteElement,
  RichTextBoxElement,
  TempoElement,
  TextBoxElement,
} from '@/models/Element';
import { ElementType, TextBoxAlignment } from '@/models/Element';
import { resolveScoreInitialMartyriaStyle } from '@/models/InitialMartyriaResolver';
import type { InitialMartyriaAppearance } from '@/models/InitialMartyriaStyle';
import { getInitialMartyriaNoteAppearance } from '@/models/InitialMartyriaStyle';
import type { Neume } from '@/models/Neumes';
import { TimeNeume, VocalExpressionNeume } from '@/models/Neumes';
import type { Page } from '@/models/Page';
import type { PageSetup } from '@/models/PageSetup';
import {
  BUILT_IN_PARAGRAPH_STYLE_IDS,
  type ParagraphStyle,
  type ParagraphStyleOverrides,
  type ResolvedParagraphStyle,
  resolveParagraphStyle,
} from '@/models/ParagraphStyle';
import type { ScoreInitialMartyriaStyles } from '@/models/Score';
import {
  getBeatNumberPosition,
  getBeatNumberText,
  roundEm,
} from '@/services/BeatNumbers';
import { getInitialMartyriaGlyphFontSize } from '@/services/InitialMartyriaPitchMeasurementService';
import { resolveFontCss } from '@/utils/fontStyle';
import {
  type OpenTypeFeatures,
  resolveOpenTypeFeatures,
} from '@/utils/fontVariants';
import { resolvePageMargins } from '@/utils/PageMargins';
import { resolveRunningMarkerText } from '@/utils/runningMarkers';
import { Unit } from '@/utils/Unit';

import { fontCatalog } from '../FontCatalog';
import { fontService } from '../FontService';
import type { SbmuflGlyphName } from '../NeumeMappingService';
import { NeumeMappingService } from '../NeumeMappingService';
import { TextMeasurementService } from '../TextMeasurementService';

// Only increment this version for breaking changes that require consumers to
// change how they interpret the schema. Additive optional fields do not require
// a version bump.
export const LATEX_SCHEMA_VERSION = 4;

// Schema changes
// 1 to 2: Positive lyricsVerticalOffset now moves lyrics down, making it consistent with other offsets in the schema
// 2 to 3: Glyph positioning includes layout-resolved spacing, offsets,
// transferred measure-bar placement, and leading lyric hyphens. Text typography
// moved from page setup and element-specific font fields to an interned table of
// fully resolved text styles. Elements reference the final style they render
// with. Exact font face names and structured OpenType feature settings are
// preserved. Alignment is spelled out everywhere it appears, including on mode
// keys, which used to abbreviate it to a single letter. Every text style carries
// the exact PostScript name; export fails if Neanes cannot resolve one.
// Lines retain the paragraph boundaries used by LayoutService when it runs
// Knuth-Plass, allowing consumers to distinguish paragraph ends from ordinary
// automatic line breaks.
// 3 to 4: Beat numbers are text in a text style (measureNumberText,
// measureNumberPosition and measureNumberStyleId) instead of a glyph name with
// an offset and a color in page setup.

export class LatexExporterOptions {
  includeModeKeys: boolean = false;
  includeTextBoxes: boolean = false;
}

function glyphName(neume: Neume | null) {
  if (neume == null) {
    return undefined;
  }

  const mapping = NeumeMappingService.getMapping(neume);

  return mapping.salt == null
    ? mapping.glyphName
    : `${mapping.glyphName}.salt${String(mapping.salt).padStart(2, '0')}`;
}

function getOffset(
  markNeume: Neume | null,
  x: number | null,
  y: number | null,
) {
  if (markNeume == null) {
    return undefined;
  }

  x = x ?? 0;
  y = y ?? 0;

  if (x == 0 && y == 0) {
    return undefined;
  }

  return { x, y };
}

function getMeasureNumber(
  note: NoteElement,
  neumeFont: string,
  textStyles: LatexTextStyleRegistry,
) {
  if (note.drawnMeasureNumber == null) {
    return {};
  }
  const { x, y } = getBeatNumberPosition(note, neumeFont);
  return {
    measureNumberText: getBeatNumberText(note.drawnMeasureNumber),
    measureNumberPosition: { x: roundEm(x), y: roundEm(y) },
    measureNumberStyleId: textStyles.getStyleId(
      BUILT_IN_PARAGRAPH_STYLE_IDS.BeatNumber,
      {},
    ),
  };
}

function convertFontName(fontFamily: string) {
  return fontFamily === 'Source Serif' ? 'Source Serif 4' : fontFamily;
}

function toPt(value: number) {
  return Number(Unit.toPt(value).toFixed(4));
}

export function getLatexNeumeFont(fontFamily: string) {
  const metadata = fontService.getMetadata(fontFamily);

  return {
    fontFamily,
    fontVersion: metadata.fontVersion,
  };
}

function convertColor(color: string) {
  return color.startsWith('#') ? color.substring(1) : color;
}

export class LatexFontFaceResolutionError extends Error {
  constructor(
    readonly fontFamily: string,
    readonly fontStyle: string,
  ) {
    super('latex-font-face-resolution-failed');
    this.name = 'LatexFontFaceResolutionError';
  }
}

export function convertResolvedTextStyle(
  style: ResolvedParagraphStyle,
): LatexTextStyle {
  return convertTextAppearance(style, style);
}

function convertTextAppearance(
  appearance: InitialMartyriaAppearance | ResolvedParagraphStyle,
  paragraphStyle?: ResolvedParagraphStyle,
): LatexTextStyle {
  const face = fontCatalog.resolveExportFace(
    appearance.fontFamily,
    appearance.fontStyle,
  );

  if (face.postscriptName == null) {
    throw new LatexFontFaceResolutionError(
      appearance.fontFamily,
      appearance.fontStyle,
    );
  }

  return {
    alignment: paragraphStyle?.alignment ?? TextBoxAlignment.Left,
    fontFamily: convertFontName(appearance.fontFamily),
    fontSize: toPt(appearance.fontSize),
    fontStyle: face.style,
    postscriptName: face.postscriptName,
    syntheticBold: face.syntheticBold,
    syntheticItalic: face.syntheticItalic,
    color: convertColor(appearance.color),
    strokeWidth: toPt(appearance.strokeWidth),
    strokeColor: convertColor(appearance.strokeColor),
    lineHeight: paragraphStyle?.lineHeight ?? 'normal',
    textDecoration: paragraphStyle?.textDecoration ?? 'none',
    fontFeatures: resolveOpenTypeFeatures(appearance),
  };
}

export class LatexTextStyleRegistry {
  readonly styles: LatexTextStyleDefinition[] = [];

  // The document's own paragraph style ids, and every id handed out so far. A
  // resolved style keeps the id of the paragraph style it came from when it is
  // that style unmodified, so the exported ids stay readable; everything else
  // gets a generated id that must not collide with either set.
  private readonly paragraphStyleIds: Set<string>;
  private readonly usedStyleIds: Set<string>;
  private readonly styleIdByValue = new Map<string, string>();
  private readonly styleIdBySource = new Map<string, string>();
  private readonly baseStyleValueByParagraphStyleId = new Map<string, string>();
  private nextGeneratedId = 1;

  constructor(private readonly paragraphStyles: ParagraphStyle[]) {
    this.paragraphStyleIds = new Set(paragraphStyles.map((style) => style.id));
    this.usedStyleIds = new Set(this.paragraphStyleIds);
  }

  getStyleId(
    paragraphStyleId: string,
    overrides: ParagraphStyleOverrides,
  ): string {
    const source = JSON.stringify([paragraphStyleId, overrides]);
    const existingSourceStyleId = this.styleIdBySource.get(source);
    if (existingSourceStyleId != null) {
      return existingSourceStyleId;
    }

    const style = convertResolvedTextStyle(
      resolveParagraphStyle(this.paragraphStyles, paragraphStyleId, overrides),
    );
    const styleId = this.registerStyle(style, paragraphStyleId);
    this.styleIdBySource.set(source, styleId);
    return styleId;
  }

  getAppearanceStyleId(appearance: InitialMartyriaAppearance) {
    return this.registerStyle(convertTextAppearance(appearance));
  }

  private registerStyle(style: LatexTextStyle, paragraphStyleId?: string) {
    const value = JSON.stringify(style);
    const existingStyleId = this.styleIdByValue.get(value);
    if (existingStyleId != null) {
      return existingStyleId;
    }

    const styleId =
      paragraphStyleId != null &&
      this.paragraphStyleIds.has(paragraphStyleId) &&
      value === this.baseStyleValue(paragraphStyleId)
        ? paragraphStyleId
        : this.nextStyleId();

    this.styles.push({ id: styleId, ...style });
    this.usedStyleIds.add(styleId);
    this.styleIdByValue.set(value, styleId);

    return styleId;
  }

  // What a paragraph style resolves to with no element overrides applied.
  private baseStyleValue(paragraphStyleId: string): string {
    let value = this.baseStyleValueByParagraphStyleId.get(paragraphStyleId);

    if (value == null) {
      value = JSON.stringify(
        convertResolvedTextStyle(
          resolveParagraphStyle(this.paragraphStyles, paragraphStyleId),
        ),
      );
      this.baseStyleValueByParagraphStyleId.set(paragraphStyleId, value);
    }

    return value;
  }

  private nextStyleId() {
    let styleId: string;
    do {
      styleId = `resolved-${this.nextGeneratedId++}`;
    } while (this.usedStyleIds.has(styleId));

    return styleId;
  }
}

function getSectionMarkerName(element: LatexExporterElement): string | null {
  if (
    element.elementType !== ElementType.TextBox &&
    element.elementType !== ElementType.RichTextBox
  ) {
    return null;
  }

  const runningMarkerElement = element as TextBoxElement | RichTextBoxElement;

  if (runningMarkerElement.runningMarkerRole !== 'section') {
    return null;
  }

  return resolveRunningMarkerText(runningMarkerElement);
}

export class LatexExporter {
  public export(
    pages: Page[],
    pageSetup: PageSetup,
    paragraphStyles: ParagraphStyle[],
    martyriaStyles: ScoreInitialMartyriaStyles,
    options: LatexExporterOptions,
  ) {
    const { ascent: neumeAscent, descent: neumeDescent } =
      TextMeasurementService.getFontVerticalMetrics(
        pageSetup.neumeDefaultFontCss,
      );

    /* 
**Calculating Lyrics Vertical Offset**
Latex and Electron align adjacent characters in different ways.
  - The browser aligns adjacent divs of different sizes by aligning the tops of the divs.
  - Latex aligns by font baseline. 

Below is a diagram that shows how pageSetup.lyricsVerticalOffset affects
the lyrics position in Neanes. To translate to Latex, we must measure
the distance between the neume and lyrics baselines.
-----------------------------------------------------------------------
                     +----------------+
                     |     Neume      |
                     |                |
                     |                |
Neume Baseline -->   |----------------|  ---
                     |                |   |   <-- Neume Descent
                     +----------------+  ---
                                         ---
                                          |
                                          |   <-- Lyrics Vertical Offset (Neanes)
                                          |
                                         ---                       
                     +----------------+  ---
                     |     Lyrics     |   |  <-- Lyrics Ascent
                     |                |   |
Lyrics Baseline -->  |----------------|  ---
                     |                |   
                     +----------------+ 

Distance Between Baselines = Lyrics Vertical Offset + Neume Descent + Lyrics Ascent 
*/
    const lyricsStyle = resolveParagraphStyle(
      paragraphStyles,
      BUILT_IN_PARAGRAPH_STYLE_IDS.Lyrics,
    );

    const lyricsFont = resolveFontCss(lyricsStyle);

    const lyricAscent =
      TextMeasurementService.getFontBoundingBoxAscent(lyricsFont);

    const lyricsVerticalOffset =
      pageSetup.lyricsVerticalOffset + neumeDescent + lyricAscent;
    const neumeFont = getLatexNeumeFont(pageSetup.neumeDefaultFontFamily);
    const textStyleRegistry = new LatexTextStyleRegistry(paragraphStyles);
    // The typography every mode key inherits unless it overrides it: the
    // score's initial martyria style resolved through the paragraph styles.
    const defaultModeKeyStyle = resolveScoreInitialMartyriaStyle({
      paragraphStyles,
      ...martyriaStyles,
    });
    const defaultModeKeyAppearance = defaultModeKeyStyle.primaryAppearance;
    // Mode keys are drawn in the neume font at the size matched to their
    // text, so the default size is that glyph size, as each element's is.
    const defaultModeKeyFontSize = getInitialMartyriaGlyphFontSize(
      defaultModeKeyStyle,
      pageSetup.neumeDefaultFontFamily,
    );

    const result: LatexScore = {
      appVersion: APP_VERSION,
      schemaVersion: LATEX_SCHEMA_VERSION,
      sectionNames: [],
      fontVersions: {
        [neumeFont.fontFamily]: neumeFont.fontVersion,
      },
      textStyles: textStyleRegistry.styles,
      pageSetup: {
        lineHeight: toPt(pageSetup.lineHeight),
        martyriaVerticalOffset:
          pageSetup.martyriaVerticalOffset != 0
            ? toPt(pageSetup.martyriaVerticalOffset)
            : undefined,
        tempoVerticalOffset:
          pageSetup.tempoVerticalOffset != 0
            ? toPt(pageSetup.tempoVerticalOffset)
            : undefined,
        fontFamilies: {
          neume: neumeFont.fontFamily,
        },
        fontSizes: {
          modeKey: toPt(defaultModeKeyFontSize),
          neume: toPt(pageSetup.neumeDefaultFontSize),
        },
        lyricsVerticalOffset: toPt(lyricsVerticalOffset),
        lyricsMelismaSpacing: toPt(pageSetup.lyricsMelismaSpacing),
        lyricsMelismaThickness: toPt(pageSetup.lyricsMelismaThickness),
        colors: {
          accidental: convertColor(pageSetup.accidentalDefaultColor),
          breath: convertColor(pageSetup.breathDefaultColor),
          cross: convertColor(pageSetup.crossDefaultColor),
          fthora: convertColor(pageSetup.fthoraDefaultColor),
          gorgon: convertColor(pageSetup.gorgonDefaultColor),
          heteron: convertColor(pageSetup.heteronDefaultColor),
          ison: convertColor(pageSetup.isonDefaultColor),
          koronis: convertColor(pageSetup.koronisDefaultColor),
          martyria: convertColor(pageSetup.martyriaDefaultColor),
          measureBar: convertColor(pageSetup.measureBarDefaultColor),
          modeKey: convertColor(defaultModeKeyAppearance.color),
          neume: convertColor(pageSetup.neumeDefaultColor),
          noteIndicator: convertColor(pageSetup.noteIndicatorDefaultColor),
          tempo: convertColor(pageSetup.tempoDefaultColor),
        },
      },
      sections: [],
    };

    let section: LatexSection = { default: true, lines: [] };
    let pendingSectionName: string | null = null;
    let lastExportedLine: LatexLine | null = null;
    // Laid-out baselines of exported mode keys and music elements, used to
    // resolve the distance from a key to the music row that follows it.
    const laidOutBaselines = new WeakMap<
      LatexElement,
      { page: Page; y: number }
    >();

    for (const page of pages) {
      const resolvedMargins = resolvePageMargins(
        pageSetup,
        page.physicalPageNumber,
      );
      for (const line of page.lines) {
        // x is where an element is drawn. Everything measured inside a note,
        // martyria or tempo is unscaled.
        const createLine = (): LatexLine => ({
          elements: [],
          horizontalScale:
            line.glyphScale !== 1
              ? Number(line.glyphScale.toFixed(6))
              : undefined,
        });
        let resultLine = createLine();

        const pushCurrentLine = () => {
          if (resultLine.elements.length > 0) {
            const exportedLine = resultLine;
            section.lines.push(resultLine);
            lastExportedLine = resultLine;
            resultLine = createLine();
            return exportedLine;
          }

          return null;
        };

        const startSection = (name: string) => {
          pushCurrentLine();

          if (section.lines.length > 0) {
            result.sections.push(section);
          }

          section = { name, lines: [] };
        };

        const pushExportedElement = (
          latexElement: LatexElement,
          baselineY?: number,
        ) => {
          if (pendingSectionName != null) {
            startSection(pendingSectionName);
            pendingSectionName = null;
          }

          resultLine.elements.push(latexElement);
          if (baselineY != null) {
            laidOutBaselines.set(latexElement, { page, y: baselineY });
          }
        };

        for (const element of line.elements) {
          const sectionMarkerName = getSectionMarkerName(
            element as LatexExporterElement,
          );
          const emitsTextBox =
            element.elementType === ElementType.TextBox &&
            options.includeTextBoxes;

          if (sectionMarkerName != null) {
            if (emitsTextBox) {
              startSection(sectionMarkerName);
              pendingSectionName = null;
            } else {
              pendingSectionName = sectionMarkerName;
            }
          }

          if (element.elementType === ElementType.Note) {
            const note = element as NoteElement;
            const noteInfo = {
              type: 'note',
              x: toPt(element.drawnX - resolvedMargins.left),
              width: toPt(note.neumeWidth),
              quantitativeNeume: glyphName(note.quantitativeNeume),
              vareia: note.vareia || undefined,
              vareiaOffset: getOffset(
                VocalExpressionNeume.Vareia,
                note.vareiaOffsetX,
                note.vareiaOffsetY,
              ),
              vareiaInternalSpacing:
                note.vareiaInternalSpacing != 0
                  ? toPt(note.vareiaInternalSpacing)
                  : undefined,
              stavros: note.stavros || undefined,
              stavrosOffset: note.stavros
                ? getOffset(
                    VocalExpressionNeume.Cross_Top,
                    note.stavrosOffsetX,
                    note.stavrosOffsetY,
                  )
                : undefined,
              time: glyphName(note.timeNeume),
              timeOffset: getOffset(
                note.timeNeume,
                note.timeNeumeOffsetX,
                note.timeNeumeOffsetY,
              ),
              koronis: note.koronis || undefined,
              koronisOffset: note.koronis
                ? getOffset(
                    TimeNeume.Koronis,
                    note.koronisOffsetX,
                    note.koronisOffsetY,
                  )
                : undefined,
              tie: glyphName(note.tie),
              tieOffset: getOffset(note.tie, note.tieOffsetX, note.tieOffsetY),
              gorgon: glyphName(note.gorgonNeume),
              gorgonOffset: getOffset(
                note.gorgonNeume,
                note.gorgonNeumeOffsetX,
                note.gorgonNeumeOffsetY,
              ),
              gorgonSecondary: glyphName(note.secondaryGorgonNeume),
              gorgonSecondaryOffset: getOffset(
                note.secondaryGorgonNeume,
                note.secondaryGorgonNeumeOffsetX,
                note.secondaryGorgonNeumeOffsetY,
              ),
              fthora: glyphName(note.fthora),
              fthoraOffset: getOffset(
                note.fthora,
                note.fthoraOffsetX,
                note.fthoraOffsetY,
              ),
              fthoraSecondary: glyphName(note.secondaryFthora),
              fthoraSecondaryOffset: getOffset(
                note.secondaryFthora,
                note.secondaryFthoraOffsetX,
                note.secondaryFthoraOffsetY,
              ),
              fthoraTertiary: glyphName(note.tertiaryFthora),
              fthoraTertiaryOffset: getOffset(
                note.tertiaryFthora,
                note.tertiaryFthoraOffsetX,
                note.tertiaryFthoraOffsetY,
              ),
              vocalExpression: glyphName(note.vocalExpressionNeume),
              vocalExpressionOffset: getOffset(
                note.vocalExpressionNeume,
                note.vocalExpressionNeumeOffsetX,
                note.vocalExpressionNeumeOffsetY,
              ),
              accidental: glyphName(note.accidental),
              accidentalOffset: getOffset(
                note.accidental,
                note.accidentalOffsetX,
                note.accidentalOffsetY,
              ),
              accidentalSecondary: glyphName(note.secondaryAccidental),
              accidentalSecondaryOffset: getOffset(
                note.secondaryAccidental,
                note.secondaryAccidentalOffsetX,
                note.secondaryAccidentalOffsetY,
              ),
              accidentalTertiary: glyphName(note.tertiaryAccidental),
              accidentalTertiaryOffset: getOffset(
                note.tertiaryAccidental,
                note.tertiaryAccidentalOffsetX,
                note.tertiaryAccidentalOffsetY,
              ),
              ison: glyphName(note.ison),
              isonOffset: getOffset(
                note.ison,
                note.isonOffsetX,
                note.computedIsonOffsetY,
              ),
              noteIndicator: glyphName(
                note.noteIndicator ? note.noteIndicatorNeume : null,
              ),
              noteIndicatorOffset: getOffset(
                note.noteIndicator ? note.noteIndicatorNeume : null,
                note.noteIndicatorOffsetX,
                note.noteIndicatorOffsetY,
              ),
              ...getMeasureNumber(
                note,
                pageSetup.neumeDefaultFontFamily,
                textStyleRegistry,
              ),
              measureBarLeft: glyphName(note.drawnMeasureBarLeft),
              measureBarRight:
                glyphName(note.measureBarRight) ??
                glyphName(note.computedMeasureBarRight),
              measureBarLeftOffset: getOffset(
                note.drawnMeasureBarLeft,
                note.measureBarLeftOffsetX,
                note.measureBarLeftOffsetY,
              ),
              measureBarRightOffset: getOffset(
                note.measureBarRight ?? note.computedMeasureBarRight,
                note.measureBarRightOffsetX,
                note.measureBarRightOffsetY,
              ),
              measureBarRightIsTransferred:
                (note.measureBarRight == null &&
                  note.computedMeasureBarRight != null) ||
                undefined,
              computedMeasureBarLeftOffsetX:
                note.computedMeasureBarLeftOffsetX != 0
                  ? toPt(note.computedMeasureBarLeftOffsetX)
                  : undefined,
              computedMeasureBarRightOffsetX:
                note.computedMeasureBarRightOffsetX != 0
                  ? toPt(note.computedMeasureBarRightOffsetX)
                  : undefined,
              computedMeasureBarLeftLeadingSpacing:
                note.computedMeasureBarLeftLeadingSpacing != 0
                  ? toPt(note.computedMeasureBarLeftLeadingSpacing)
                  : undefined,
              computedMeasureBarRightTrailingSpacing:
                note.computedMeasureBarRightTrailingSpacing != 0
                  ? toPt(note.computedMeasureBarRightTrailingSpacing)
                  : undefined,
              melismaWidth:
                note.melismaWidth > 0 ? toPt(note.melismaWidth) : undefined,
              isFullMelisma: note.isFullMelisma || undefined,
              isHyphen:
                (note.hyphenOffsets.length > 0 && note.isHyphen) || undefined,
              hyphenOffsets:
                note.hyphenOffsets.length > 0
                  ? note.hyphenOffsets.map((x) => toPt(x))
                  : undefined,
              leadingLyricHyphenOffset: note.showLeadingLyricHyphen
                ? toPt(note.leadingLyricHyphenOffset)
                : undefined,
            } as LatexNoteElement;

            const lyrics = note.hidesOrphanedTatweel ? '' : note.lyrics;
            const hasLyrics = lyrics != '' || note.melismaText != '';

            if (hasLyrics) {
              noteInfo.lyrics = lyrics != '' ? lyrics : note.melismaText;
              noteInfo.lyricsLeftAlign = note.alignLeft || undefined;
              noteInfo.lyricsHorizontalOffset =
                note.lyricsHorizontalOffset != 0
                  ? toPt(note.lyricsHorizontalOffset)
                  : undefined;
            }

            if (hasLyrics || note.isFullMelisma) {
              noteInfo.lyricsStyleId = textStyleRegistry.getStyleId(
                note.lyricsParagraphStyleId,
                note.getParagraphStyleOverrides(),
              );
            }

            pushExportedElement(noteInfo, element.y + neumeAscent);
          } else if (element.elementType === ElementType.Martyria) {
            const martyria = element as MartyriaElement;

            const martyriaInfo = {
              type: 'martyria',
              x: toPt(element.drawnX - resolvedMargins.left),
              width: toPt(
                martyria.neumeWidth +
                  martyria.computedMeasureBarLeftLeadingSpacing +
                  (martyria.isMeasureBarRightTransferred
                    ? 0
                    : martyria.computedMeasureBarRightTrailingSpacing) +
                  martyria.quantitativeNeumeSpacing,
              ),
              verticalOffset:
                martyria.verticalOffset != 0
                  ? toPt(martyria.verticalOffset)
                  : undefined,
              note: glyphName(martyria.note),
              rootSign: glyphName(martyria.rootSign),
              fthora: glyphName(martyria.fthora),
              measureBarLeft: glyphName(martyria.drawnMeasureBarLeft),
              measureBarRight: glyphName(martyria.drawnMeasureBarRight),
              measureBarRightIsTransferred:
                martyria.isMeasureBarRightTransferred || undefined,
              computedMeasureBarLeftOffsetX:
                martyria.computedMeasureBarLeftOffsetX != 0
                  ? toPt(martyria.computedMeasureBarLeftOffsetX)
                  : undefined,
              computedMeasureBarRightOffsetX:
                martyria.computedMeasureBarRightOffsetX != 0
                  ? toPt(martyria.computedMeasureBarRightOffsetX)
                  : undefined,
              computedMeasureBarLeftLeadingSpacing:
                martyria.computedMeasureBarLeftLeadingSpacing != 0
                  ? toPt(martyria.computedMeasureBarLeftLeadingSpacing)
                  : undefined,
              computedMeasureBarRightTrailingSpacing:
                martyria.computedMeasureBarRightTrailingSpacing != 0
                  ? toPt(martyria.computedMeasureBarRightTrailingSpacing)
                  : undefined,
              tempoLeft: glyphName(martyria.tempoLeft),
              tempoLeftOffsetX:
                martyria.computedTempoLeftOffsetX != 0
                  ? toPt(martyria.computedTempoLeftOffsetX)
                  : undefined,
              tempoLeftSpacing:
                martyria.tempoLeftSpacing != 0
                  ? toPt(martyria.tempoLeftSpacing)
                  : undefined,
              tempo: glyphName(martyria.tempo),
              tempoRight: glyphName(martyria.tempoRight),
              tempoRightSpacing:
                martyria.tempoRightSpacing != 0
                  ? toPt(martyria.tempoRightSpacing)
                  : undefined,
              quantitativeNeume:
                martyria.alignRight && martyria.quantitativeNeume != null
                  ? glyphName(martyria.quantitativeNeume)
                  : undefined,
              quantitativeNeumeFthora:
                martyria.alignRight && martyria.quantitativeNeume != null
                  ? glyphName(martyria.quantitativeNeumeFthora)
                  : undefined,
              quantitativeNeumeSpacing:
                martyria.quantitativeNeumeSpacing != 0
                  ? toPt(martyria.quantitativeNeumeSpacing)
                  : undefined,
            } as LatexMartyriaElement;

            pushExportedElement(martyriaInfo, element.y + neumeAscent);
          } else if (element.elementType === ElementType.Tempo) {
            const tempo = element as TempoElement;
            const tempoInfo = {
              type: 'tempo',
              x: toPt(element.drawnX - resolvedMargins.left),
              width: toPt(tempo.neumeWidth),
              neume: glyphName(tempo.neume),
            } as LatexTempoElement;

            pushExportedElement(tempoInfo, element.y + neumeAscent);
          } else if (element.elementType === ElementType.DropCap) {
            const dropCap = element as DropCapElement;
            const dropCapOverrides = dropCap.getParagraphStyleOverrides();
            const resolvedDropCapStyle = resolveParagraphStyle(
              paragraphStyles,
              dropCap.paragraphStyleId,
              dropCapOverrides,
            );
            let verticalAdjustment = 0;

            if (resolvedDropCapStyle.lineHeight != null) {
              const fontHeight = TextMeasurementService.getFontHeight(
                dropCap.computedFont,
              );

              const originalLineHeight = fontHeight / dropCap.computedFontSize;

              verticalAdjustment =
                ((resolvedDropCapStyle.lineHeight - originalLineHeight) *
                  dropCap.computedFontSize) /
                2;
            }

            pushExportedElement({
              type: 'dropcap',
              x: toPt(element.drawnX - resolvedMargins.left),
              width: toPt(dropCap.contentWidth),
              verticalAdjustment:
                verticalAdjustment != 0 ? toPt(verticalAdjustment) : undefined,
              content: dropCap.content,
              styleId: textStyleRegistry.getStyleId(
                dropCap.paragraphStyleId,
                dropCapOverrides,
              ),
            } as LatexDropCapElement);
          } else if (
            element.elementType === ElementType.ModeKey &&
            options.includeModeKeys
          ) {
            const modeKey = element as ModeKeyElement;
            const modeKeyInfo = {
              type: 'modekey',
              width: toPt(modeKey.width),
              height: toPt(modeKey.height),
              rendering: exportModeKeyRendering(
                modeKey,
                pageSetup,
                textStyleRegistry,
              ),
              marginTop:
                modeKey.marginTop != 0 ? toPt(modeKey.marginTop) : undefined,
              marginBottom:
                modeKey.marginBottom != 0
                  ? toPt(modeKey.marginBottom)
                  : undefined,
              alignment: modeKey.alignment,
              color:
                modeKey.computedColor !== defaultModeKeyAppearance.color
                  ? convertColor(modeKey.computedColor)
                  : undefined,
              fontSize:
                modeKey.computedNeumeFontSize !== defaultModeKeyFontSize
                  ? toPt(modeKey.computedNeumeFontSize)
                  : undefined,
              isPlagal: modeKey.isPlagal || undefined,
              isVarys: modeKey.isVarys || undefined,
              martyria: glyphName(modeKey.martyria),
              note: glyphName(modeKey.note),
              fthoraAboveNote: glyphName(modeKey.fthoraAboveNote),
              quantitativeNeumeAboveNote: glyphName(
                modeKey.quantitativeNeumeAboveNote,
              ),
              note2: glyphName(modeKey.note2),
              fthoraAboveNote2: glyphName(modeKey.fthoraAboveNote2),
              quantitativeNeumeAboveNote2: glyphName(
                modeKey.quantitativeNeumeAboveNote2,
              ),
              quantitativeNeumeRight: glyphName(modeKey.quantitativeNeumeRight),
              timeNeumeAboveQuantitativeNeumeRight: glyphName(
                modeKey.timeNeumeAboveQuantitativeNeumeRight,
              ),
              quantitativeNeumeRight2: glyphName(
                modeKey.quantitativeNeumeRight2,
              ),
              gorgonAboveQuantitativeNeumeRight2: glyphName(
                modeKey.gorgonAboveQuantitativeNeumeRight2,
              ),
              fthoraAboveQuantitativeNeumeRight: glyphName(
                modeKey.fthoraAboveQuantitativeNeumeRight,
              ),
              tempo: glyphName(modeKey.tempo),
              tempoAlignRight: modeKey.tempoAlignRight || undefined,
              showAmbitus: modeKey.showAmbitus || undefined,
              ambitusHighNote: modeKey.showAmbitus
                ? glyphName(modeKey.ambitusHighNote)
                : undefined,
              ambitusHighRootSign: modeKey.showAmbitus
                ? glyphName(modeKey.ambitusHighRootSign)
                : undefined,
              ambitusLowNote: modeKey.showAmbitus
                ? glyphName(modeKey.ambitusLowNote)
                : undefined,
              ambitusLowRootSign: modeKey.showAmbitus
                ? glyphName(modeKey.ambitusLowRootSign)
                : undefined,
            } as LatexModeKeyElement;

            pushExportedElement(modeKeyInfo, modeKey.y - modeKey.computedTop);
          } else if (
            element.elementType === ElementType.TextBox &&
            options.includeTextBoxes
          ) {
            const textBox = element as TextBoxElement;
            pushExportedElement({
              type: 'textbox',
              x: toPt(element.drawnX - resolvedMargins.left),
              width: toPt(textBox.width),
              height: toPt(textBox.height),
              inline: textBox.inline || undefined,
              content: textBox.content,
              contentBottom: textBox.inline ? textBox.contentBottom : undefined,
              multipanel: textBox.multipanel || undefined,
              contentLeft: textBox.multipanel ? textBox.contentLeft : undefined,
              contentCenter: textBox.multipanel
                ? textBox.contentCenter
                : undefined,
              contentRight: textBox.multipanel
                ? textBox.contentRight
                : undefined,
              marginTop:
                textBox.marginTop != 0 ? toPt(textBox.marginTop) : undefined,
              marginBottom:
                textBox.marginBottom != 0
                  ? toPt(textBox.marginBottom)
                  : undefined,
              styleId: textStyleRegistry.getStyleId(
                textBox.paragraphStyleId,
                textBox.getParagraphStyleOverrides(),
              ),
            } as LatexTextBoxElement);
          }
        }

        const exportedLine = pushCurrentLine();

        if (line.paragraphEnd) {
          const paragraphEndLine = exportedLine ?? lastExportedLine;
          if (paragraphEndLine != null) {
            paragraphEndLine.paragraphEnd = true;
          }
          lastExportedLine = null;
        }
      }
    }

    // Add the last section
    if (section.lines.length > 0) {
      result.sections.push(section);
    }

    // Resolve the distance from each standalone mode key's baseline to the
    // music baseline of the row after it, as the layout placed them. The
    // full score can be included in neanestex, so adjacent rows may straddle
    // a section boundary when the section marker was omitted.
    const lines = result.sections.flatMap((section) => section.lines);
    for (let i = 1; i < lines.length; i++) {
      const previous = lines[i - 1];
      const [element] = previous.elements;
      if (previous.elements.length !== 1 || element.type !== 'modekey') {
        continue;
      }

      const modeKey = element as LatexModeKeyElement;
      const keyBaseline = laidOutBaselines.get(modeKey);
      const music = lines[i].elements.find(
        ({ type }) =>
          type === 'note' || type === 'martyria' || type === 'tempo',
      );
      const musicBaseline =
        music != null ? laidOutBaselines.get(music) : undefined;

      // Positions on different pages say nothing about the distance between
      // them, so the key then keeps its bottom margin.
      if (
        modeKey.rendering != null &&
        keyBaseline != null &&
        musicBaseline != null &&
        keyBaseline.page === musicBaseline.page
      ) {
        modeKey.nextLineBaselineGap = Number(
          toPt(musicBaseline.y - keyBaseline.y).toFixed(4),
        );
      }
    }

    result.sectionNames = result.sections
      .filter((x) => x.name != null)
      .map((x) => x.name!);

    return result;
  }
}

interface LatexScore {
  appVersion: string;
  schemaVersion: number;
  sectionNames: string[];
  fontVersions: Record<string, string>;
  textStyles: LatexTextStyleDefinition[];
  pageSetup: LatexPageSetup;
  sections: LatexSection[];
}

interface LatexSection {
  name?: string;
  default?: boolean;
  lines: LatexLine[];
}

interface LatexPageSetup {
  lineHeight: number;
  martyriaVerticalOffset?: number;
  // Lowers tempo elements, but not the tempos of a martyria.
  tempoVerticalOffset?: number;
  fontFamilies: {
    neume: string;
  };
  fontSizes: {
    modeKey: number;
    neume: number;
  };
  lyricsVerticalOffset: number;
  lyricsMelismaSpacing: number;
  lyricsMelismaThickness: number;
  colors: {
    accidental: string;
    breath: string;
    cross: string;
    fthora: string;
    gorgon: string;
    heteron: string;
    ison: string;
    koronis: string;
    martyria: string;
    measureBar: string;
    modeKey: string;
    neume: string;
    noteIndicator: string;
    tempo: string;
  };
}

interface LatexLine {
  elements: LatexElement[];
  // The width notes, martyriae and tempos are drawn at; omitted at 1.
  horizontalScale?: number;
  paragraphEnd?: boolean;
}

interface LatexOffset {
  x: number;
  y: number;
}

type LatexExporterElement =
  | NoteElement
  | MartyriaElement
  | TempoElement
  | DropCapElement
  | ModeKeyElement
  | TextBoxElement
  | RichTextBoxElement;

type LatexElement =
  | LatexNoteElement
  | LatexMartyriaElement
  | LatexTempoElement
  | LatexDropCapElement
  | LatexTextBoxElement
  | LatexModeKeyElement;

interface LatexBaseElement {
  type: 'note' | 'martyria' | 'tempo' | 'dropcap' | 'modekey' | 'textbox';
  width: number;
}

interface LatexNoteElement extends LatexBaseElement {
  x: number;
  quantitativeNeume: SbmuflGlyphName;
  vareia?: boolean;
  vareiaOffset?: LatexOffset;
  vareiaInternalSpacing?: number;
  stavros?: boolean;
  stavrosOffset?: LatexOffset;
  time?: SbmuflGlyphName;
  timeOffset?: LatexOffset;
  koronis?: boolean;
  koronisOffset?: LatexOffset;
  tie?: SbmuflGlyphName;
  tieOffset?: LatexOffset;
  gorgon?: SbmuflGlyphName;
  gorgonOffset?: LatexOffset;
  gorgonSecondary?: SbmuflGlyphName;
  gorgonSecondaryOffset?: LatexOffset;
  fthora?: SbmuflGlyphName;
  fthoraOffset?: LatexOffset;
  fthoraSecondary?: SbmuflGlyphName;
  fthoraSecondaryOffset?: LatexOffset;
  fthoraTertiary?: SbmuflGlyphName;
  fthoraTertiaryOffset?: LatexOffset;
  vocalExpression?: SbmuflGlyphName;
  vocalExpressionOffset?: LatexOffset;
  accidental?: SbmuflGlyphName;
  accidentalOffset?: LatexOffset;
  accidentalSecondary?: SbmuflGlyphName;
  accidentalSecondaryOffset?: LatexOffset;
  accidentalTertiary?: SbmuflGlyphName;
  accidentalTertiaryOffset?: LatexOffset;
  ison?: SbmuflGlyphName;
  isonOffset?: LatexOffset;
  noteIndicator?: SbmuflGlyphName;
  noteIndicatorOffset?: LatexOffset;
  // A beat number: text centered at a point from the left of the neume and down
  // from its baseline, in em of the neume size, including the note's offsets.
  measureNumberText?: string;
  measureNumberPosition?: LatexOffset;
  measureNumberStyleId?: string;
  measureBarLeft?: SbmuflGlyphName;
  measureBarRight?: SbmuflGlyphName;
  measureBarLeftOffset?: LatexOffset;
  measureBarRightOffset?: LatexOffset;
  measureBarRightIsTransferred?: boolean;
  computedMeasureBarLeftOffsetX?: number;
  computedMeasureBarRightOffsetX?: number;
  computedMeasureBarLeftLeadingSpacing?: number;
  computedMeasureBarRightTrailingSpacing?: number;
  melismaWidth?: number;
  isFullMelisma?: boolean;
  isHyphen?: boolean;
  hyphenOffsets?: number[];
  leadingLyricHyphenOffset?: number;
  lyrics?: string;
  lyricsLeftAlign?: boolean;
  lyricsHorizontalOffset?: number;
  lyricsStyleId?: string;
}

interface LatexMartyriaElement extends LatexBaseElement {
  x: number;
  verticalOffset?: number;
  note: SbmuflGlyphName;
  rootSign: SbmuflGlyphName;
  fthora?: SbmuflGlyphName;
  measureBarLeft?: SbmuflGlyphName;
  measureBarRight?: SbmuflGlyphName;
  // The end-of-line glyph of a bar that starts the next line, drawn past the
  // box (which its width and trailing spacing are not part of).
  measureBarRightIsTransferred?: boolean;
  computedMeasureBarLeftOffsetX?: number;
  computedMeasureBarRightOffsetX?: number;
  computedMeasureBarLeftLeadingSpacing?: number;
  computedMeasureBarRightTrailingSpacing?: number;
  tempoLeft?: SbmuflGlyphName;
  tempoLeftOffsetX?: number;
  tempoLeftSpacing?: number;
  tempo?: SbmuflGlyphName;
  tempoRight?: SbmuflGlyphName;
  tempoRightSpacing?: number;
  quantitativeNeume?: SbmuflGlyphName;
  quantitativeNeumeFthora?: SbmuflGlyphName;
  quantitativeNeumeSpacing?: number;
}

interface LatexTempoElement extends LatexBaseElement {
  x: number;
  neume: SbmuflGlyphName;
}

interface LatexDropCapElement extends LatexBaseElement {
  x: number;
  content: string;
  verticalAdjustment?: number;
  styleId: string;
}

interface LatexTextBoxElement extends LatexBaseElement {
  x: number;
  height: number;
  inline?: boolean;
  content: string;
  contentBottom?: string;
  multipanel?: boolean;
  contentLeft?: string;
  contentCenter?: string;
  contentRight?: string;
  marginTop?: number;
  marginBottom?: number;
  styleId: string;
}

export interface LatexTextStyle {
  alignment: TextBoxAlignment;
  fontFamily: string;
  fontSize: number;
  fontStyle: string;
  postscriptName: string;
  syntheticBold?: boolean;
  syntheticItalic?: boolean;
  color: string;
  strokeWidth: number;
  strokeColor: string;
  lineHeight: number | 'normal';
  textDecoration: 'underline' | 'none';
  fontFeatures: OpenTypeFeatures;
}

export interface LatexTextStyleDefinition extends LatexTextStyle {
  id: string;
}

// Dimensions in bp. A fixed-width group overlays children relative to its
// left edge. An unmeasured group lays them out in sequence, in its direction.
type LatexModeKeyPart =
  | { gap: number }
  | ((
      | { text: string; styleId: string; languageTag?: string }
      | {
          glyphs: string[];
          fontSize: number;
          color: string;
          strokeWidth: number;
          strokeColor: string;
        }
      | { parts: LatexModeKeyPart[]; width?: number }
    ) & {
      direction?: 'ltr' | 'rtl';
      x?: number;
      y?: number;
      center?: boolean;
    });

interface LatexModeKeyRendering {
  ascent: number;
  descent: number;
  signature: LatexModeKeyPart;
  accessories: LatexModeKeyPart[];
}

function exportModeKeyRendering(
  element: ModeKeyElement,
  pageSetup: PageSetup,
  styles: LatexTextStyleRegistry,
): LatexModeKeyRendering | undefined {
  const layout = element.computedInitialMartyriaLayout;
  if (layout == null) {
    return undefined;
  }

  const { resolution, accessory, ambitus, primaryAppearance } = layout;
  const parts: LatexModeKeyPart[] = [];
  const accessories: LatexModeKeyPart[] = [];
  const gap = (width: number) => ({ gap: toPt(width) });
  const text = (
    content: string,
    appearance: InitialMartyriaAppearance,
    direction: 'ltr' | 'rtl' = 'ltr',
    languageTag?: string,
  ) => ({
    text: content,
    styleId: styles.getAppearanceStyleId(appearance),
    direction,
    languageTag,
  });
  const glyphs = (
    neumes: Neume[],
    fontSize: number,
    paint: Pick<
      InitialMartyriaAppearance,
      'color' | 'strokeWidth' | 'strokeColor'
    >,
  ) => ({
    glyphs: neumes.map((neume) => glyphName(neume)!),
    fontSize: toPt(fontSize),
    color: convertColor(paint.color),
    strokeWidth: toPt(paint.strokeWidth),
    strokeColor: convertColor(paint.strokeColor),
  });

  for (const [index, run] of resolution.runs.entries()) {
    const runLayout = layout.runs[index];
    parts.push(gap(runLayout.separatorBefore.width));

    if (run.kind === 'glyph') {
      parts.push({
        ...glyphs(run.glyphs, runLayout.fontSize, run.appearance),
        y: toPt(-runLayout.baselineShift),
      });
    } else if (run.kind === 'text') {
      const textPart = (content: string) =>
        text(content, run.appearance, run.direction, run.languageTag);
      if (run.content.layout === 'inline') {
        parts.push(textPart(run.content.text));
      } else {
        const { geometry } = runLayout.stackedCharacters!;
        parts.push({
          width: toPt(geometry.width),
          parts: [
            {
              ...textPart(run.content.topCharacter),
              y: toPt(geometry.topRow.baseline),
              center: true,
            },
            {
              ...textPart(run.content.bottomCharacter),
              y: toPt(geometry.bottomRow.baseline),
              center: true,
            },
          ],
        });
      }
    } else {
      const pitch = runLayout.pitch!;
      const pitchParts: LatexModeKeyPart[] = [];
      const pitchGlyphs = (neumes: Neume[]) =>
        glyphs(neumes, runLayout.fontSize, run.appearance);
      for (const role of ['primary', 'secondary'] as const) {
        const note = run.cluster[role];
        if (note == null) {
          continue;
        }
        if (pitchParts.length > 0) {
          pitchParts.push(gap(pitch.clusterSeparatorWidth));
        }
        const geometry = pitch[role]!;
        const cell: LatexModeKeyPart[] = [];
        for (const [neume, placement] of [
          [note.fthoraAbove, geometry.fthora],
          [note.quantitativeNeumeAbove, geometry.quantitative],
        ] as const) {
          if (neume != null && placement != null) {
            cell.push({
              ...pitchGlyphs([neume]),
              x: toPt(placement.left),
              y: toPt(placement.baseline),
            });
          }
        }
        const notePart =
          run.noteText == null
            ? pitchGlyphs([note.note])
            : text(
                run.noteText.names[note.note],
                getInitialMartyriaNoteAppearance(run),
                run.noteText.direction,
                run.noteText.languageTag,
              );
        cell.push({ ...notePart, x: toPt(geometry.text.left) });
        pitchParts.push({
          parts: cell,
          width: toPt(geometry.width),
          y: toPt(-pitch.noteBaselineShift),
        });
      }
      if (run.cluster.trailingGlyphGroups.length > 0) {
        if (pitchParts.length > 0) {
          pitchParts.push(gap(pitch.noteToTrailingWidth));
        }
        const trailing: LatexModeKeyPart[] = [];
        for (const [i, group] of run.cluster.trailingGlyphGroups.entries()) {
          if (i > 0) {
            trailing.push(gap(pitch.trailingGlueWidth));
          }
          trailing.push({
            ...pitchGlyphs(group),
            y: toPt(pitch.trailingGlyphTopOffsets[i]),
          });
        }
        pitchParts.push({ parts: trailing });
      }
      parts.push({ parts: pitchParts, direction: run.direction });
    }
  }
  parts.push(gap(layout.trailingSeparator.width));
  const signature: LatexModeKeyPart[] = [
    { parts, direction: resolution.flowDirection },
  ];

  if (ambitus != null) {
    const ambitusGlyphs = (neumes: Neume[]) => ({
      ...glyphs(neumes, accessory.fontSize, {
        color: pageSetup.martyriaDefaultColor,
        strokeWidth: pageSetup.martyriaDefaultStrokeWidth,
        strokeColor: 'currentcolor',
      }),
      y: toPt(accessory.baselineOffset),
    });
    accessories.push(
      text('(', primaryAppearance),
      gap(ambitus.lowMarginLeft),
      ambitusGlyphs([element.ambitusLowNote, element.ambitusLowRootSign]),
      gap(10),
      text('-', primaryAppearance),
      gap(10),
      ambitusGlyphs([element.ambitusHighNote, element.ambitusHighRootSign]),
      gap(ambitus.highMarginRight),
      text(')', primaryAppearance),
    );
  }
  if (element.tempo != null) {
    (element.tempoAlignRight ? accessories : signature).push(
      gap(accessory.tempoMarginLeft),
      {
        ...glyphs([element.tempo], accessory.fontSize, {
          color: pageSetup.tempoDefaultColor,
          strokeWidth: pageSetup.tempoDefaultStrokeWidth,
          strokeColor: 'currentcolor',
        }),
        y: toPt(accessory.baselineOffset),
      },
    );
  }

  return {
    ascent: toPt(-element.computedTop),
    descent: toPt(element.height + element.computedTop),
    signature: { parts: signature },
    accessories,
  };
}

interface LatexModeKeyElement extends LatexBaseElement {
  height: number;
  rendering?: LatexModeKeyRendering;
  marginTop?: number;
  marginBottom?: number;
  /**
   * Distance in bp from the key's baseline to the next exported row's music
   * baseline, as laid out. Present only when that row contains music on the
   * same page.
   */
  nextLineBaselineGap?: number;
  alignment: TextBoxAlignment;
  color?: string;
  fontSize?: number;
  isPlagal?: boolean;
  isVarys?: boolean;
  martyria?: SbmuflGlyphName;
  note?: SbmuflGlyphName;
  fthoraAboveNote?: SbmuflGlyphName;
  note2?: SbmuflGlyphName;
  fthoraAboveNote2?: SbmuflGlyphName;
  quantitativeNeumeAboveNote2?: SbmuflGlyphName;
  quantitativeNeumeRight?: SbmuflGlyphName;
  timeNeumeAboveQuantitativeNeumeRight?: SbmuflGlyphName;
  quantitativeNeumeRight2?: SbmuflGlyphName;
  gorgonAboveQuantitativeNeumeRight2?: SbmuflGlyphName;
  fthoraAboveQuantitativeNeumeRight?: SbmuflGlyphName;
  tempo?: SbmuflGlyphName;
  tempoAlignRight?: boolean;
  showAmbitus?: boolean;
  ambitusHighNote?: SbmuflGlyphName;
  ambitusHighRootSign?: SbmuflGlyphName;
  ambitusLowNote?: SbmuflGlyphName;
  ambitusLowRootSign?: SbmuflGlyphName;
}
