import type {
  Accidental,
  Fthora,
  GorgonNeume,
  Ison,
  MeasureBar,
  MeasureNumber,
  Neume,
  NoteIndicator,
  StoredMeasureNumber,
  TimeNeume,
} from '@/models/Neumes';
import {
  COUNTED_NUMBER,
  ModeSign,
  Note,
  QuantitativeNeume,
  RootSign,
  TempoSign,
  Tie,
  VocalExpressionNeume,
} from '@/models/Neumes';
import { isFontVariantNormal } from '@/utils/fontVariants';
import { composeFontCss } from '@/utils/getFontFamilyWithFallback';
import { toDrawnX } from '@/utils/glyphScale';
import { Unit } from '@/utils/Unit';

import type { Bar } from './Bar';
import { cloneBar } from './Bar';
import type { InitialMartyriaLayout } from './InitialMartyriaLayout';
import { cloneModeKeyContent, type ModeKeyContentItem } from './ModeKeyContent';
import type { ModeKeyTemplate } from './ModeKeys';
import {
  getFthoraReplacements,
  getGorgonReplacements,
  getQuantitativeReplacements,
  getSecondaryNeume,
  getTertiaryNeume,
  getTimeReplacements,
  getVocalExpressionReplacements,
  isMeasureBarAbove,
  measureBarAboveToLeft,
  measureBarLeftToAbove,
} from './NeumeReplacements';
import {
  BUILT_IN_PARAGRAPH_STYLE_IDS,
  type ParagraphStyleOverrides,
  TextBoxAlignment,
} from './ParagraphStyle';
import { Scale, ScaleNote } from './Scales';

export enum ElementType {
  Note = 'Note',
  Martyria = 'Martyria',
  Tempo = 'Tempo',
  TextBox = 'TextBox',
  RichTextBox = 'RichTextBox',
  DropCap = 'DropCap',
  ModeKey = 'ModeKey',
  ImageBox = 'ImageBox',
  Annotation = 'Annotation',
  AlternateLine = 'AlternateLine',
}

// A left-aligned break is the default and is represented by a null
// lineBreakType, matching the save format, which omits the field entirely.
export enum LineBreakType {
  Center = 'Center',
}

export interface ElementCloneArgs {
  includeLyrics?: boolean;
}

// An element-level font-variant field stores the CSS property value verbatim:
// null inherits from the element's paragraph style, and 'normal' is an
// explicit reset, which the override model represents as null (see
// ParagraphStyleOverrides).
function toFontVariantOverride(
  value: string | null,
): string | null | undefined {
  if (value == null) {
    return undefined;
  }

  return isFontVariantNormal(value) ? null : value;
}

/** Where in a measure a line break falls (see ScoreElement.measureBreak). */
export enum MeasureBreak {
  /**
   * Not inside a measure: at its start or end, in no measure, or in one whose
   * beats are not known, such as a long one.
   */
  None = 'None',
  /**
   * Inside a measure where a break is welcome: at a subdivision, or after a
   * martyria, which usually ends a phrase, so that what follows it in the
   * measure is the pickup to the next one.
   */
  Division = 'Division',
  /** Anywhere else inside a measure. */
  Split = 'Split',
}

export abstract class ScoreElement {
  abstract elementType: ElementType;
  abstract clone(args?: ElementCloneArgs): ScoreElement;
  public id: number | null = null;
  public lineBreak: boolean = false;
  public lineBreakType: LineBreakType | null = null;
  public pageBreak: boolean = false;

  public x: number = 0;
  public y: number = 0;
  public width: number = 0;

  public index: number = 0;

  // This is used to help force components to re-render
  public keyHelper: number = 0;
  public updated: boolean = false;

  public widthPrevious = 0;

  // Used internally, not saved
  public line: number = 0;
  public page: number = 0;

  // How the element's line is drawn (see GlyphScale). x and width are
  // unscaled; drawnX is where the element is drawn.
  public glyphScale: number = 1;
  public glyphScaleOrigin: number = 0;

  public get drawnX() {
    return toDrawnX(this, this.x);
  }

  // Where in a measure a line break after this element would fall, which sets
  // how much layout discourages it. Set by applyBarSlots (see
  // markMeasureBreaks).
  public measureBreak: MeasureBreak = MeasureBreak.None;

  // Whether a measure starts at the split point inside this neume, with or
  // without a bar there. The breaks on its two sides are then in different
  // measures. Set along with measureBreak.
  public startsMeasureInside: boolean = false;

  // Break state belongs to the position, so it transfers when one element
  // replaces another at the same position.
  public copyBreakStateFrom(source: ScoreElement) {
    this.pageBreak = source.pageBreak;
    this.lineBreak = source.lineBreak;
    this.lineBreakType = source.lineBreakType;
    this.barAfter = cloneBar(source.barAfter);
  }

  /**
   * The boundary after this element (see Bar). Bars belong to the position
   * between neumes, so replacing an element keeps it.
   */
  public barAfter: Bar | null = null;

  public copyBarsTo(target: ScoreElement) {
    target.barAfter = cloneBar(this.barAfter);
  }

  public static isShort(measureBar: MeasureBar): boolean {
    return (
      measureBar.startsWith('MeasureBarTop') ||
      measureBar.startsWith('MeasureBarShort')
    );
  }
}

export enum AcceptsLyricsOption {
  Default = 'Default',
  Yes = 'Yes',
  No = 'No',
  MelismaOnly = 'MelismaOnly',
}

// Musical input and the state layout can move or overwrite during an edit.
export type NoteNotationState = Pick<
  NoteElement,
  | 'quantitativeNeume'
  | 'timeNeume'
  | 'gorgonNeume'
  | 'secondaryGorgonNeume'
  | 'vocalExpressionNeume'
  | 'vareia'
  | 'accidental'
  | 'secondaryAccidental'
  | 'tertiaryAccidental'
  | 'fthora'
  | 'secondaryFthora'
  | 'tertiaryFthora'
  | 'measureBarLeft'
  | 'measureBarRight'
  | 'chromaticFthoraNote'
  | 'secondaryChromaticFthoraNote'
  | 'tertiaryChromaticFthoraNote'
  | 'fthoraCarry'
  | 'secondaryFthoraCarry'
  | 'tertiaryFthoraCarry'
>;

// Musical anchors share stable footnote identity and derived marker geometry.
export abstract class FootnoteAnchorElement extends ScoreElement {
  public footnoteId: string | null = null;
  public footnotePositionOverride = false;
  public footnoteOffsetX = 0;
  public footnoteOffsetY = 0;
  // Derived after pagination; identity is independent of the displayed number.
  public footnoteNumber: number | null = null;
  public footnoteMarker: string | null = null;
  public footnoteMarkerOffset = 0;
  public footnoteMarkerTop = 0;
}

export class NoteElement extends FootnoteAnchorElement {
  public readonly elementType: ElementType = ElementType.Note;
  public keepWithNext: boolean = false;
  public measureNumber: StoredMeasureNumber | null = null;
  public tie: Tie | null = null;
  public noteIndicator: boolean = false;
  public ison: Ison | null = null;
  public koronis: boolean = false;
  public stavros: boolean = false;
  public lyrics: string = '';
  public lyricsColor: string | null = null;
  public lyricsFontFamily: string | null = null;
  public lyricsFontSize: number | null = null;
  public lyricsStrokeWidth: number | null = null;
  public lyricsStrokeColor: string | null = null;
  public lyricsParagraphStyleId: string = BUILT_IN_PARAGRAPH_STYLE_IDS.Lyrics;
  public lyricsFontStyle: string | null = null;
  public lyricsTextDecoration: string | null = null;
  public lyricsFontVariantCaps: string | null = null;
  public lyricsFontVariantNumeric: string | null = null;
  public lyricsFontVariantLigatures: string | null = null;
  public lyricsFontVariantAlternates: string | null = null;
  public acceptsLyrics: AcceptsLyricsOption = AcceptsLyricsOption.Default;
  public isMelisma: boolean = false;
  public isMelismaStart: boolean = false;
  public isHyphen: boolean = false;
  public spaceAfter: number = 0;
  public ignoreAttractions: boolean = false;

  public annotations: AnnotationElement[] = [];
  public alternateLines: AlternateLineElement[] = [];

  public chromaticFthoraNote: ScaleNote | null = null;
  public secondaryChromaticFthoraNote: ScaleNote | null = null;
  public tertiaryChromaticFthoraNote: ScaleNote | null = null;

  public accidentalOffsetX: number | null = null;
  public accidentalOffsetY: number | null = null;
  public fthoraOffsetX: number | null = null;
  public fthoraOffsetY: number | null = null;
  public gorgonNeumeOffsetX: number | null = null;
  public gorgonNeumeOffsetY: number | null = null;
  public isonOffsetX: number | null = null;
  public isonOffsetY: number | null = null;
  public koronisOffsetX: number | null = null;
  public koronisOffsetY: number | null = null;
  public measureBarLeftOffsetX: number | null = null;
  public measureBarLeftOffsetY: number | null = null;
  public measureBarRightOffsetX: number | null = null;
  public measureBarRightOffsetY: number | null = null;
  public measureNumberOffsetX: number | null = null;
  public measureNumberOffsetY: number | null = null;
  public noteIndicatorOffsetX: number | null = null;
  public noteIndicatorOffsetY: number | null = null;
  public secondaryAccidentalOffsetX: number | null = null;
  public secondaryAccidentalOffsetY: number | null = null;
  public secondaryFthoraOffsetX: number | null = null;
  public secondaryFthoraOffsetY: number | null = null;
  public secondaryGorgonNeumeOffsetX: number | null = null;
  public secondaryGorgonNeumeOffsetY: number | null = null;
  public stavrosOffsetX: number | null = null;
  public stavrosOffsetY: number | null = null;
  public tertiaryAccidentalOffsetX: number | null = null;
  public tertiaryAccidentalOffsetY: number | null = null;
  public tertiaryFthoraOffsetX: number | null = null;
  public tertiaryFthoraOffsetY: number | null = null;
  public tieOffsetX: number | null = null;
  public tieOffsetY: number | null = null;
  public timeNeumeOffsetX: number | null = null;
  public timeNeumeOffsetY: number | null = null;
  public vareiaOffsetX: number | null = null;
  public vareiaOffsetY: number | null = null;
  public vocalExpressionNeumeOffsetX: number | null = null;
  public vocalExpressionNeumeOffsetY: number | null = null;

  // Re-render helpers
  public fthoraPrevious: Fthora | null = null;
  public secondaryFthoraPrevious: Fthora | null = null;
  public tertiaryFthoraPrevious: Fthora | null = null;
  public computedMeasureBarLeftPrevious: MeasureBar | null = null;
  public computedMeasureBarRightPrevious: MeasureBar | null = null;
  public computedMeasureBarLeftOffsetXPrevious: number = 0;
  public computedMeasureBarRightOffsetXPrevious: number = 0;
  public computedMeasureBarLeftLeadingSpacingPrevious: number = 0;
  public computedMeasureBarRightTrailingSpacingPrevious: number = 0;
  public computedIsonOffsetYPrevious: number | null = null;
  public computedMeasureNumberShiftPrevious: number = 0;
  public computedMeasureNumberRisePrevious: number = 0;
  public vareiaInternalSpacingPrevious: number = 0;

  // Fthora helper
  public fthoraCarry: Fthora | null = null;
  public secondaryFthoraCarry: Fthora | null = null;
  public tertiaryFthoraCarry: Fthora | null = null;

  /**
   * The boundary at this neume's split point. Only neumes with a split point
   * (isMeasureBarAbove) hold one.
   */
  public barInside: Bar | null = null;

  public override copyBarsTo(target: NoteElement) {
    super.copyBarsTo(target);
    target.barInside = cloneBar(this.barInside);
  }

  public clone(args?: ElementCloneArgs) {
    const clone = new NoteElement();

    Object.assign(
      clone,
      this.getClipboardProperties(args?.includeLyrics ?? true),
    );
    this.copyBarsTo(clone);

    return clone;
  }

  public override copyBreakStateFrom(source: ScoreElement) {
    super.copyBreakStateFrom(source);
    this.keepWithNext = supportsKeepWithNext(source) && source.keepWithNext;
  }

  public getClipboardProperties(includeLyrics: boolean) {
    return {
      footnoteId: this.footnoteId,
      footnotePositionOverride: this.footnotePositionOverride,
      footnoteOffsetX: this.footnoteOffsetX,
      footnoteOffsetY: this.footnoteOffsetY,
      ...(includeLyrics
        ? {
            lyrics: this.lyrics,
            isHyphen: this.isHyphen,
            isMelismaStart: this.isMelismaStart,
            isMelisma: this.isMelisma,
            lyricsParagraphStyleId: this.lyricsParagraphStyleId,
            lyricsColor: this.lyricsColor,
            lyricsFontFamily: this.lyricsFontFamily,
            lyricsFontSize: this.lyricsFontSize,
            lyricsFontStyle: this.lyricsFontStyle,
            lyricsTextDecoration: this.lyricsTextDecoration,
            lyricsStrokeWidth: this.lyricsStrokeWidth,
            lyricsStrokeColor: this.lyricsStrokeColor,
            lyricsFontVariantCaps: this.lyricsFontVariantCaps,
            lyricsFontVariantNumeric: this.lyricsFontVariantNumeric,
            lyricsFontVariantLigatures: this.lyricsFontVariantLigatures,
            lyricsFontVariantAlternates: this.lyricsFontVariantAlternates,
          }
        : null),
      quantitativeNeume: this.quantitativeNeume,
      acceptsLyrics: this.acceptsLyrics,
      ignoreAttractions: this.ignoreAttractions,
      spaceAfter: this.spaceAfter,
      measureBarLeft: this.measureBarLeft,
      measureBarLeftOffsetX: this.measureBarLeftOffsetX,
      measureBarLeftOffsetY: this.measureBarLeftOffsetY,
      measureBarRight: this.measureBarRight,
      measureBarRightOffsetX: this.measureBarRightOffsetX,
      measureBarRightOffsetY: this.measureBarRightOffsetY,
      measureNumber: this.measureNumber,
      measureNumberOffsetX: this.measureNumberOffsetX,
      measureNumberOffsetY: this.measureNumberOffsetY,
      noteIndicator: this.noteIndicator,
      noteIndicatorOffsetX: this.noteIndicatorOffsetX,
      noteIndicatorOffsetY: this.noteIndicatorOffsetY,
      ison: this.ison,
      isonOffsetX: this.isonOffsetX,
      isonOffsetY: this.isonOffsetY,
      accidental: this.accidental,
      accidentalOffsetX: this.accidentalOffsetX,
      accidentalOffsetY: this.accidentalOffsetY,
      secondaryAccidental: this.secondaryAccidental,
      secondaryAccidentalOffsetX: this.secondaryAccidentalOffsetX,
      secondaryAccidentalOffsetY: this.secondaryAccidentalOffsetY,
      tertiaryAccidental: this.tertiaryAccidental,
      tertiaryAccidentalOffsetX: this.tertiaryAccidentalOffsetX,
      tertiaryAccidentalOffsetY: this.tertiaryAccidentalOffsetY,
      fthora: this.fthora,
      fthoraOffsetX: this.fthoraOffsetX,
      fthoraOffsetY: this.fthoraOffsetY,
      secondaryFthora: this.secondaryFthora,
      secondaryFthoraOffsetX: this.secondaryFthoraOffsetX,
      secondaryFthoraOffsetY: this.secondaryFthoraOffsetY,
      tertiaryFthora: this.tertiaryFthora,
      tertiaryFthoraOffsetX: this.tertiaryFthoraOffsetX,
      tertiaryFthoraOffsetY: this.tertiaryFthoraOffsetY,
      chromaticFthoraNote: this.chromaticFthoraNote,
      secondaryChromaticFthoraNote: this.secondaryChromaticFthoraNote,
      tertiaryChromaticFthoraNote: this.tertiaryChromaticFthoraNote,
      gorgonNeume: this.gorgonNeume,
      gorgonNeumeOffsetX: this.gorgonNeumeOffsetX,
      gorgonNeumeOffsetY: this.gorgonNeumeOffsetY,
      secondaryGorgonNeume: this.secondaryGorgonNeume,
      secondaryGorgonNeumeOffsetX: this.secondaryGorgonNeumeOffsetX,
      secondaryGorgonNeumeOffsetY: this.secondaryGorgonNeumeOffsetY,
      koronis: this.koronis,
      koronisOffsetX: this.koronisOffsetX,
      koronisOffsetY: this.koronisOffsetY,
      stavros: this.stavros,
      stavrosOffsetX: this.stavrosOffsetX,
      stavrosOffsetY: this.stavrosOffsetY,
      tie: this.tie,
      tieOffsetX: this.tieOffsetX,
      tieOffsetY: this.tieOffsetY,
      timeNeume: this.timeNeume,
      timeNeumeOffsetX: this.timeNeumeOffsetX,
      timeNeumeOffsetY: this.timeNeumeOffsetY,
      vocalExpressionNeume: this.vocalExpressionNeume,
      vocalExpressionNeumeOffsetX: this.vocalExpressionNeumeOffsetX,
      vocalExpressionNeumeOffsetY: this.vocalExpressionNeumeOffsetY,
      vareia: this.vareia,
      vareiaOffsetX: this.vareiaOffsetX,
      vareiaOffsetY: this.vareiaOffsetY,
      alternateLines: this.alternateLines.map((x) => x.clone()),
      annotations: this.annotations.map((x) => x.clone()),
    } as Partial<NoteElement>;
  }

  public cloneFormat() {
    return {
      lyricsColor: this.lyricsColor,
      lyricsFontFamily: this.lyricsFontFamily,
      lyricsFontSize: this.lyricsFontSize,
      lyricsStrokeWidth: this.lyricsStrokeWidth,
      lyricsStrokeColor: this.lyricsStrokeColor,
      lyricsParagraphStyleId: this.lyricsParagraphStyleId,
      lyricsFontStyle: this.lyricsFontStyle,
      lyricsTextDecoration: this.lyricsTextDecoration,
      lyricsFontVariantCaps: this.lyricsFontVariantCaps,
      lyricsFontVariantNumeric: this.lyricsFontVariantNumeric,
      lyricsFontVariantLigatures: this.lyricsFontVariantLigatures,
      lyricsFontVariantAlternates: this.lyricsFontVariantAlternates,
    };
  }

  public getParagraphStyleOverrides(): ParagraphStyleOverrides {
    return {
      fontFamily: this.lyricsFontFamily ?? undefined,
      fontSize: this.lyricsFontSize ?? undefined,
      fontStyle: this.lyricsFontStyle ?? undefined,
      color: this.lyricsColor ?? undefined,
      strokeWidth: this.lyricsStrokeWidth ?? undefined,
      strokeColor: this.lyricsStrokeColor ?? undefined,
      textDecoration:
        this.lyricsTextDecoration != null
          ? this.lyricsTextDecoration === 'underline'
            ? 'underline'
            : null
          : undefined,
      fontVariantCaps: toFontVariantOverride(this.lyricsFontVariantCaps),
      fontVariantNumeric: toFontVariantOverride(this.lyricsFontVariantNumeric),
      fontVariantLigatures: toFontVariantOverride(
        this.lyricsFontVariantLigatures,
      ),
      fontVariantAlternates: toFontVariantOverride(
        this.lyricsFontVariantAlternates,
      ),
    };
  }

  public get quantitativeNeume() {
    return this._quantitativeNeume;
  }

  public set quantitativeNeume(neume: QuantitativeNeume) {
    this._quantitativeNeume = neume;
    this.replaceNeumes();

    if (getSecondaryNeume(this.quantitativeNeume) == null) {
      this._secondaryGorgonNeume = null;
      this._secondaryFthora = null;
      this._secondaryAccidental = null;
    }

    if (getTertiaryNeume(this.quantitativeNeume) == null) {
      this._tertiaryFthora = null;
      this._tertiaryAccidental = null;
    }
  }

  public get timeNeume() {
    return this._timeNeume;
  }

  public set timeNeume(neume: TimeNeume | null) {
    this._timeNeume = neume;
    this.replaceNeumes();
  }

  public get gorgonNeume() {
    return this._gorgonNeume;
  }

  public set gorgonNeume(neume: GorgonNeume | null) {
    this._gorgonNeume = neume;
    this.replaceNeumes();
  }

  public get secondaryGorgonNeume() {
    return this._secondaryGorgonNeume;
  }

  public set secondaryGorgonNeume(neume: GorgonNeume | null) {
    this._secondaryGorgonNeume = neume;
    this.replaceNeumes();
  }

  public get vocalExpressionNeume() {
    return this._vocalExpressionNeume;
  }

  public set vocalExpressionNeume(neume: VocalExpressionNeume | null) {
    this._vocalExpressionNeume = neume;
    this.replaceNeumes();
  }

  public get vareia() {
    return this._vareia;
  }

  public set vareia(vareia: boolean | false) {
    this._vareia = vareia;
    this.replaceNeumes();
  }

  public get accidental() {
    return this._accidental;
  }

  public set accidental(neume: Accidental | null) {
    this._accidental = neume;
    this.replaceNeumes();
  }

  public get secondaryAccidental() {
    return this._secondaryAccidental;
  }

  public set secondaryAccidental(neume: Accidental | null) {
    this._secondaryAccidental = neume;
    this.replaceNeumes();
  }

  public get tertiaryAccidental() {
    return this._tertiaryAccidental;
  }

  public set tertiaryAccidental(neume: Accidental | null) {
    this._tertiaryAccidental = neume;
    this.replaceNeumes();
  }

  public get fthora() {
    return this._fthora;
  }

  public set fthora(neume: Fthora | null) {
    this._fthora = neume;
    this.replaceNeumes();
  }

  public get secondaryFthora() {
    return this._secondaryFthora;
  }

  public set secondaryFthora(neume: Fthora | null) {
    this._secondaryFthora = neume;
    this.replaceNeumes();
  }

  public get tertiaryFthora() {
    return this._tertiaryFthora;
  }

  public set tertiaryFthora(neume: Fthora | null) {
    this._tertiaryFthora = neume;
    this.replaceNeumes();
  }

  public get measureBarLeft() {
    return this._measureBarLeft;
  }

  public set measureBarLeft(measureBar: MeasureBar | null) {
    this._measureBarLeft = measureBar;
    this.replaceNeumes();
  }

  public get measureBarRight() {
    return this._measureBarRight;
  }

  public set measureBarRight(measureBar: MeasureBar | null) {
    this._measureBarRight = measureBar;
    this.replaceNeumes();
  }

  /** The left bar as drawn, after layout's line-start choice. */
  public get drawnMeasureBarLeft() {
    return this.computedMeasureBarLeftAtLineStart
      ? this.computedMeasureBarLeft
      : (this.measureBarLeft ?? this.computedMeasureBarLeft);
  }

  // Used for display
  public melismaText: string = '';
  public lyricsFontHeight: number = 0;
  public lyricsFontCss: string = '';
  // Resolved alongside lyricsFontCss because the CSS font shorthand cannot
  // carry all-small-caps and canvas measurement needs it separately.
  public computedLyricsFontVariantCaps: string = 'normal';
  public hyphenOffsets: number[] = [];
  public showLeadingLyricHyphen: boolean = false;
  public leadingLyricHyphenOffset: number = 0;
  public leadingLyricHyphenReservationWidth: number = 0;
  public isFullMelisma: boolean = false;
  // An orphaned continuation after a melisma break whose stored lyric is the
  // lone joining tatweel. The glyph is not drawn; the lyric is kept, so
  // removing the break restores the continuation.
  public hidesOrphanedTatweel: boolean = false;
  public melismaWidth: number = 0;
  public lyricsVerticalOffset: number = 0;
  public lyricsHorizontalOffset: number = 0;
  public neumeWidth: number = 0;
  public lyricsWidth: number = 0;
  public lyricsLeadingPunctuationWidth: number = 0;
  public lyricsTrailingPunctuationWidth: number = 0;
  public alignLeft: boolean = false;
  public vareiaInternalSpacing: number = 0;
  public noteIndicatorNeume: NoteIndicator | null = null;
  public scaleNotes: ScaleNote[] = [];
  public scaleNotesVirtual: ScaleNote[] = [];
  // The bars drawn in the left and right slots (set by applyBarSlots), so the
  // editor can select and highlight a bar from its glyph.
  public measureBarLeftSource: Bar | null = null;
  public measureBarRightSource: Bar | null = null;
  // Barlines v2: the glyphs drawn at a line break at the bar in the left
  // slot, at the end of the previous line and at the start of this one
  // (null when the style draws bars at a break only at the end of the
  // line). Set by applyBarSlots.
  public lineBreakBarEnd: MeasureBar | null = null;
  public lineBreakBarStart: MeasureBar | null = null;
  // Whether the editor shows that a number is missing here: the marked measure
  // this note starts needs one that its beats do not give (see
  // Measure.needsNumber), or the note's count has no number or no
  // measure. Set by applyBarSlots.
  public needsMeasureNumber: boolean = false;
  // The measure number drawn above the note: typed or counted, by the bar
  // style (set by applyBarSlots; see getDrawnMeasureNumbers).
  // Undefined until set: notes that layout never sees (previews) draw their
  // typed number.
  public computedMeasureNumber: MeasureNumber | null | undefined = undefined;

  // The ink of the drawn number, from the left of the neume and down from its
  // baseline (set by layout). Null when no number is drawn. It is where spacing
  // reserves room: at the user's offsets, or else moved by the reserved shift
  // and rise.
  public computedMeasureNumberBox: {
    left: number;
    right: number;
    top: number;
    bottom: number;
  } | null = null;
  // The same ink at the number's anchor, before any move. Also set for a number
  // that only the editor shows, which takes no room.
  public computedMeasureNumberAnchorBox: NoteElement['computedMeasureNumberBox'] =
    null;
  // How far left of its anchor the drawn number moves to clear the note's own
  // neumes, in em (set by layout; see getBeatNumberOffset). Negative for a
  // number to the right of a bar above the neume. Also set for a number the
  // user placed, which does not use it until it is reset.
  public computedMeasureNumberShift: number = 0;
  // How far above its anchor the number moves, in the same way. Only a number
  // beside a bar above the neume does.
  public computedMeasureNumberRise: number = 0;
  // The shift and rise before ison indicators are aligned. Aligning can only
  // reduce the shift.
  public computedMeasureNumberReservedShift: number = 0;
  public computedMeasureNumberReservedRise: number = 0;

  /** The number typed on the note, if any. A counted one has no value. */
  public get typedMeasureNumber(): MeasureNumber | null {
    return this.measureNumber === COUNTED_NUMBER ? null : this.measureNumber;
  }

  public get drawnMeasureNumber(): MeasureNumber | null {
    // Without a style there is nothing to count.
    return this.computedMeasureNumber === undefined
      ? this.typedMeasureNumber
      : this.computedMeasureNumber;
  }
  public computedMeasureBarLeft: MeasureBar | null = null;
  public computedMeasureBarRight: MeasureBar | null = null;
  // Set by layout when the note starts a line at its left bar: the bar then
  // draws computedMeasureBarLeft, its start-of-line glyph or nothing.
  public computedMeasureBarLeftAtLineStart: boolean = false;
  public computedMeasureBarLeftAtLineStartPrevious: boolean = false;
  // The bar computedMeasureBarRight draws for the line that follows.
  public computedMeasureBarRightSource: Bar | null = null;
  // How much narrower the left bar is at a line start (see LayoutService).
  public computedLineStartBarReduction: number = 0;
  public computedMeasureBarLeftOffsetX: number = 0;
  public computedMeasureBarRightOffsetX: number = 0;
  public computedMeasureBarLeftLeadingSpacing: number = 0;
  public computedMeasureBarRightTrailingSpacing: number = 0;
  public computedIsonOffsetY: number | null = null;
  public isonOffsetYBeforeAdjustment: number = 0;

  private _quantitativeNeume: QuantitativeNeume = QuantitativeNeume.Ison;
  private _timeNeume: TimeNeume | null = null;
  private _gorgonNeume: GorgonNeume | null = null;
  private _secondaryGorgonNeume: GorgonNeume | null = null;
  private _vocalExpressionNeume: VocalExpressionNeume | null = null;
  private _vareia: boolean = false;
  private _fthora: Fthora | null = null;
  private _secondaryFthora: Fthora | null = null;
  private _tertiaryFthora: Fthora | null = null;
  private _accidental: Accidental | null = null;
  private _secondaryAccidental: Accidental | null = null;
  private _tertiaryAccidental: Accidental | null = null;
  private _measureBarLeft: MeasureBar | null = null;
  private _measureBarRight: MeasureBar | null = null;

  public captureNotationState(): NoteNotationState {
    return {
      quantitativeNeume: this._quantitativeNeume,
      timeNeume: this._timeNeume,
      gorgonNeume: this._gorgonNeume,
      secondaryGorgonNeume: this._secondaryGorgonNeume,
      vocalExpressionNeume: this._vocalExpressionNeume,
      vareia: this._vareia,
      accidental: this._accidental,
      secondaryAccidental: this._secondaryAccidental,
      tertiaryAccidental: this._tertiaryAccidental,
      fthora: this._fthora,
      secondaryFthora: this._secondaryFthora,
      tertiaryFthora: this._tertiaryFthora,
      measureBarLeft: this._measureBarLeft,
      measureBarRight: this._measureBarRight,
      chromaticFthoraNote: this.chromaticFthoraNote,
      secondaryChromaticFthoraNote: this.secondaryChromaticFthoraNote,
      tertiaryChromaticFthoraNote: this.tertiaryChromaticFthoraNote,
      fthoraCarry: this.fthoraCarry,
      secondaryFthoraCarry: this.secondaryFthoraCarry,
      tertiaryFthoraCarry: this.tertiaryFthoraCarry,
    };
  }

  // Restore together without re-running setters that normalize one another.
  public restoreNotationState(state: NoteNotationState) {
    this._quantitativeNeume = state.quantitativeNeume;
    this._timeNeume = state.timeNeume;
    this._gorgonNeume = state.gorgonNeume;
    this._secondaryGorgonNeume = state.secondaryGorgonNeume;
    this._vocalExpressionNeume = state.vocalExpressionNeume;
    this._vareia = state.vareia;
    this._accidental = state.accidental;
    this._secondaryAccidental = state.secondaryAccidental;
    this._tertiaryAccidental = state.tertiaryAccidental;
    this._fthora = state.fthora;
    this._secondaryFthora = state.secondaryFthora;
    this._tertiaryFthora = state.tertiaryFthora;
    this._measureBarLeft = state.measureBarLeft;
    this._measureBarRight = state.measureBarRight;
    this.chromaticFthoraNote = state.chromaticFthoraNote;
    this.secondaryChromaticFthoraNote = state.secondaryChromaticFthoraNote;
    this.tertiaryChromaticFthoraNote = state.tertiaryChromaticFthoraNote;
    this.fthoraCarry = state.fthoraCarry;
    this.secondaryFthoraCarry = state.secondaryFthoraCarry;
    this.tertiaryFthoraCarry = state.tertiaryFthoraCarry;
  }

  private replaceNeumes() {
    this.replaceQuantitativeNeumes();
    this.replaceGorgons();
    this.replaceTimeNeumes();
    this.replaceVocalExpressions();
    this.replaceVareia();
    this.replaceFthora();
    this.replaceMeasureBars();
  }

  private replaceGorgons() {
    if (this.gorgonNeume) {
      const replacements = getGorgonReplacements(this.gorgonNeume);

      if (replacements) {
        const replacement =
          replacements.find(
            (x) =>
              x.isPairedWith && x.isPairedWith.includes(this.quantitativeNeume),
          ) ||
          replacements.find(
            (x) =>
              x.isNotPairedWith &&
              !x.isNotPairedWith.includes(this.quantitativeNeume),
          );

        if (replacement) {
          this.gorgonNeume = replacement.replaceWith;
        }
      }
    }
  }

  private replaceTimeNeumes() {
    if (this.timeNeume) {
      const replacements = getTimeReplacements(this.timeNeume);

      if (replacements) {
        const replacement =
          replacements.find(
            (x) =>
              x.isPairedWith && x.isPairedWith.includes(this.quantitativeNeume),
          ) ||
          replacements.find(
            (x) =>
              x.isNotPairedWith &&
              !x.isNotPairedWith.includes(this.quantitativeNeume),
          );

        if (replacement) {
          this.timeNeume = replacement.replaceWith;
        }
      }
    }
  }

  private replaceFthora() {
    if (this.fthora) {
      const replacements = getFthoraReplacements(this.fthora);

      if (replacements) {
        const replacement =
          replacements.find(
            (x) =>
              x.isPairedWith && x.isPairedWith.includes(this.quantitativeNeume),
          ) ||
          replacements.find(
            (x) =>
              x.isNotPairedWith &&
              !x.isNotPairedWith.includes(this.quantitativeNeume),
          );

        if (replacement) {
          this.fthora = replacement.replaceWith;
        }
      }
    }
  }

  private replaceVocalExpressions() {
    if (this.vocalExpressionNeume) {
      const replacements = getVocalExpressionReplacements(
        this.vocalExpressionNeume,
      );

      if (replacements) {
        const replacement =
          replacements.find(
            (x) =>
              x.isPairedWith && x.isPairedWith.includes(this.quantitativeNeume),
          ) ||
          replacements.find(
            (x) =>
              x.isNotPairedWith &&
              !x.isNotPairedWith.includes(this.quantitativeNeume),
          );

        if (replacement) {
          this.vocalExpressionNeume = replacement.replaceWith;
        }
      }
    }
  }

  private replaceVareia() {
    if (this.vareia) {
      const replacements = getVocalExpressionReplacements(
        VocalExpressionNeume.Vareia,
      );

      if (replacements) {
        const replacement =
          replacements.find(
            (x) =>
              x.isPairedWith && x.isPairedWith.includes(this.quantitativeNeume),
          ) ||
          replacements.find(
            (x) =>
              x.isNotPairedWith &&
              !x.isNotPairedWith.includes(this.quantitativeNeume),
          );

        if (replacement) {
          this.vareia = replacement.replaceWith != null;
        }
      }
    }
  }

  private replaceQuantitativeNeumes() {
    const replacements = getQuantitativeReplacements(this.quantitativeNeume);

    if (replacements) {
      if (this.vocalExpressionNeume) {
        const replacement =
          replacements.find(
            (x) =>
              x.isPairedWithVocalExpression &&
              x.isPairedWithVocalExpression.includes(
                this.vocalExpressionNeume!,
              ),
          ) ||
          replacements.find(
            (x) =>
              x.isNotPairedWithVocalExpression &&
              !x.isNotPairedWithVocalExpression.includes(
                this.vocalExpressionNeume!,
              ),
          );

        if (replacement) {
          this.quantitativeNeume = replacement.replaceWith!;
        }
      }
    }
  }

  private replaceMeasureBars() {
    if (
      this.measureBarLeft &&
      ScoreElement.isShort(this.measureBarLeft) &&
      isMeasureBarAbove(this.quantitativeNeume) &&
      measureBarLeftToAbove.has(this.measureBarLeft)
    ) {
      this.measureBarLeft = measureBarLeftToAbove.get(this.measureBarLeft)!;
    } else if (
      this.measureBarLeft &&
      ScoreElement.isShort(this.measureBarLeft) &&
      !isMeasureBarAbove(this.quantitativeNeume) &&
      measureBarAboveToLeft.has(this.measureBarLeft)
    ) {
      this.measureBarLeft = measureBarAboveToLeft.get(this.measureBarLeft)!;
    }
  }
}

// Musical input and the state layout can move or overwrite during an edit.
export type MartyriaNotationState = Pick<
  MartyriaElement,
  | 'auto'
  | 'note'
  | 'scale'
  | 'alignRight'
  | 'quantitativeNeume'
  | 'fthora'
  | 'chromaticFthoraNote'
  | 'fthoraCarry'
  | 'quantitativeNeumeFthora'
  | 'quantitativeNeumeChromaticFthoraNote'
  | 'quantitativeNeumeFthoraCarry'
  | 'measureBarLeft'
  | 'measureBarRight'
>;

export class MartyriaElement extends FootnoteAnchorElement {
  public readonly elementType: ElementType = ElementType.Martyria;
  public auto: boolean = true;
  public note: Note = Note.Pa;
  public rootSign: RootSign = RootSign.Alpha;
  public rootSignOverride: RootSign | null = null;
  public scale: Scale = Scale.Diatonic;
  public fthora: Fthora | null = null;
  public chromaticFthoraNote: ScaleNote | null = null;
  public quantitativeNeumeFthora: Fthora | null = null;
  public quantitativeNeumeChromaticFthoraNote: ScaleNote | null = null;
  public tempoLeft: TempoSign | null = null;
  public tempo: TempoSign | null = null;
  public tempoRight: TempoSign | null = null;
  public quantitativeNeume: QuantitativeNeume | null = null;
  public alignRight: boolean = false;
  public bpm: number = 0;
  public spaceAfter: number = 0;
  public verticalOffset: number = 0;

  public error: boolean = false;

  // Fthora helper
  public quantitativeNeumeFthoraCarry: Fthora | null = null;

  public get measureBarLeft() {
    return this._measureBarLeft;
  }

  public set measureBarLeft(measureBar: MeasureBar | null) {
    this._measureBarLeft = measureBar;
    this.replaceMeasureBars();
  }

  public get measureBarRight() {
    return this._measureBarRight;
  }

  public set measureBarRight(measureBar: MeasureBar | null) {
    this._measureBarRight = measureBar;
    this.replaceMeasureBars();
  }

  /**
   * The left bar as drawn: it is hidden when the martyria starts a line and the
   * style draws bars at a break only at the end of the line. An Above bar is
   * also hidden when the martyria ends a line and the style draws them only at
   * the start.
   */
  public get drawnMeasureBarLeft() {
    return this.computedMeasureBarLeftAtLineStart ||
      this.computedMeasureBarLeftAtLineEnd
      ? null
      : this.measureBarLeft;
  }

  /** The right bar as drawn: its own, or the one layout adds at a line end. */
  public get drawnMeasureBarRight() {
    return this.measureBarRight ?? this.computedMeasureBarRight;
  }

  /** The bar drawnMeasureBarRight draws, for selecting it from its glyph. */
  public get drawnMeasureBarRightSource() {
    return this.measureBarRightSource ?? this.computedMeasureBarRightSource;
  }

  /**
   * Whether the right bar drawn is the end-of-line glyph of a bar that starts
   * the next line, which takes no room in the martyria's box.
   */
  public get isMeasureBarRightTransferred() {
    return this.measureBarRight == null && this.computedMeasureBarRight != null;
  }

  // Used for display
  public neumeWidth: number = 0;
  public quantitativeNeumeSpacing: number = 0;
  public tempoLeftSpacing: number = 0;
  public tempoRightSpacing: number = 0;
  public computedTempoLeftOffsetX: number = 0;
  // Set by layout when the left bar is hidden at a line start (see
  // drawnMeasureBarLeft).
  public computedMeasureBarLeftAtLineStart: boolean = false;
  // The room a left bar that takes any gives back when it is hidden at a line
  // start (see LayoutService).
  public computedLineStartBarReduction: number = 0;
  public computedMeasureBarLeftAtLineStartPrevious: boolean = false;
  // Set by layout when an Above left bar is hidden at a line end because the
  // next line starts with it (see drawnMeasureBarLeft).
  public computedMeasureBarLeftAtLineEnd: boolean = false;
  public computedMeasureBarLeftAtLineEndPrevious: boolean = false;
  // The end-of-line glyph of the bar that starts the next line, when this
  // martyria ends a line (set by layout; see drawnMeasureBarRight). It takes
  // no room in the martyria's box.
  public computedMeasureBarRight: MeasureBar | null = null;
  public computedMeasureBarRightPrevious: MeasureBar | null = null;
  // The bar computedMeasureBarRight draws for the line that follows.
  public computedMeasureBarRightSource: Bar | null = null;
  // The bars drawn in the left and right slots (set by applyBarSlots), so the
  // editor can select and highlight a bar from its glyph.
  public measureBarLeftSource: Bar | null = null;
  public measureBarRightSource: Bar | null = null;
  // Barlines v2: the glyphs drawn at a line break at the bar in the left
  // slot, at the end of the previous line and at the start of this one
  // (null when the style draws bars at a break only at the end of the
  // line). Set by applyBarSlots.
  public lineBreakBarEnd: MeasureBar | null = null;
  public lineBreakBarStart: MeasureBar | null = null;
  public computedMeasureBarLeftOffsetX: number = 0;
  public computedMeasureBarRightOffsetX: number = 0;
  public computedMeasureBarLeftLeadingSpacing: number = 0;
  public computedMeasureBarRightTrailingSpacing: number = 0;

  private _measureBarLeft: MeasureBar | null = null;
  private _measureBarRight: MeasureBar | null = null;

  public captureNotationState(): MartyriaNotationState {
    return {
      auto: this.auto,
      note: this.note,
      scale: this.scale,
      alignRight: this.alignRight,
      quantitativeNeume: this.quantitativeNeume,
      fthora: this.fthora,
      chromaticFthoraNote: this.chromaticFthoraNote,
      fthoraCarry: this.fthoraCarry,
      quantitativeNeumeFthora: this.quantitativeNeumeFthora,
      quantitativeNeumeChromaticFthoraNote:
        this.quantitativeNeumeChromaticFthoraNote,
      quantitativeNeumeFthoraCarry: this.quantitativeNeumeFthoraCarry,
      measureBarLeft: this._measureBarLeft,
      measureBarRight: this._measureBarRight,
    };
  }

  // Restore together without re-running setters that normalize one another.
  public restoreNotationState(state: MartyriaNotationState) {
    this.auto = state.auto;
    this.note = state.note;
    this.scale = state.scale;
    this.alignRight = state.alignRight;
    this.quantitativeNeume = state.quantitativeNeume;
    this.fthora = state.fthora;
    this.chromaticFthoraNote = state.chromaticFthoraNote;
    this.fthoraCarry = state.fthoraCarry;
    this.quantitativeNeumeFthora = state.quantitativeNeumeFthora;
    this.quantitativeNeumeChromaticFthoraNote =
      state.quantitativeNeumeChromaticFthoraNote;
    this.quantitativeNeumeFthoraCarry = state.quantitativeNeumeFthoraCarry;
    this._measureBarLeft = state.measureBarLeft;
    this._measureBarRight = state.measureBarRight;
  }

  private replaceMeasureBars() {
    if (
      this.measureBarLeft &&
      ScoreElement.isShort(this.measureBarLeft) &&
      measureBarLeftToAbove.has(this.measureBarLeft)
    ) {
      this.measureBarLeft = measureBarLeftToAbove.get(this.measureBarLeft)!;
    } else if (
      this.measureBarLeft &&
      !ScoreElement.isShort(this.measureBarLeft) &&
      measureBarAboveToLeft.has(this.measureBarLeft)
    ) {
      this.measureBarLeft = measureBarAboveToLeft.get(this.measureBarLeft)!;
    }
  }

  // Re-render helpers
  public errorPrevious: boolean = false;
  public notePrevious: Note = Note.Pa;
  public rootSignPrevious: RootSign = RootSign.Alpha;
  public computedTempoLeftOffsetXPrevious: number = 0;
  public computedMeasureBarLeftOffsetXPrevious: number = 0;
  public computedMeasureBarRightOffsetXPrevious: number = 0;
  public tempoLeftSpacingPrevious: number = 0;
  public tempoRightSpacingPrevious: number = 0;
  public computedMeasureBarLeftLeadingSpacingPrevious: number = 0;
  public computedMeasureBarRightTrailingSpacingPrevious: number = 0;

  // Fthora helper
  public fthoraCarry: Fthora | null = null;

  public clone() {
    const clone = new MartyriaElement();

    Object.assign(clone, this.getClipboardProperties());
    this.copyBarsTo(clone);

    return clone;
  }

  public getClipboardProperties() {
    return {
      footnoteId: this.footnoteId,
      footnotePositionOverride: this.footnotePositionOverride,
      footnoteOffsetX: this.footnoteOffsetX,
      footnoteOffsetY: this.footnoteOffsetY,
      auto: this.auto,
      note: this.note,
      rootSign: this.rootSign,
      rootSignOverride: this.rootSignOverride,
      scale: this.scale,
      alignRight: this.alignRight,
      measureBarLeft: this.measureBarLeft,
      measureBarRight: this.measureBarRight,
      fthora: this.fthora,
      chromaticFthoraNote: this.chromaticFthoraNote,
      quantitativeNeume: this.quantitativeNeume,
      quantitativeNeumeFthora: this.quantitativeNeumeFthora,
      quantitativeNeumeChromaticFthoraNote:
        this.quantitativeNeumeChromaticFthoraNote,
      tempoLeft: this.tempoLeft,
      tempo: this.tempo,
      tempoRight: this.tempoRight,
      bpm: this.bpm,
      spaceAfter: this.spaceAfter,
      verticalOffset: this.verticalOffset,
    } as Partial<MartyriaElement>;
  }
}

export class TempoElement extends ScoreElement {
  public readonly elementType: ElementType = ElementType.Tempo;
  public neume: TempoSign = TempoSign.Moderate;
  public bpm: number = TempoElement.getDefaultBpm(TempoSign.Moderate);
  public spaceAfter: number = 0;

  // Used for display
  public neumeWidth: number = 0;

  public clone() {
    const clone = new TempoElement();

    Object.assign(clone, this.getClipboardProperties());
    this.copyBarsTo(clone);

    return clone;
  }

  public getClipboardProperties() {
    return {
      neume: this.neume,
      bpm: this.bpm,
      spaceAfter: this.spaceAfter,
    } as Partial<TempoElement>;
  }

  public static tempoToBpmMap = new Map<TempoSign, number>([
    [TempoSign.VerySlow, 40], // < 56 triargon?
    [TempoSign.Slower, 56], // 56 - 80 diargon
    [TempoSign.Slow, 80], // 80 - 100 hemiolion
    [TempoSign.Moderate, 100], // 100 - 168 argon
    [TempoSign.Medium, 130], // 130 argon + gorgon
    [TempoSign.Quick, 168], // 168 - 208 gorgon
    [TempoSign.Quicker, 208], // 208+ digorgon
    [TempoSign.VeryQuick, 250], // unattested? trigorgon

    [TempoSign.VerySlowAbove, 40], // < 56 triargon?
    [TempoSign.SlowerAbove, 56], // 56 - 80 diargon
    [TempoSign.SlowAbove, 80], // 80 - 100 hemiolion
    [TempoSign.ModerateAbove, 100], // 100 - 168 argon
    [TempoSign.MediumAbove, 130], // 130 argon + gorgon
    [TempoSign.QuickAbove, 168], // 168 - 208 gorgon
    [TempoSign.QuickerAbove, 208], // 208+ digorgon
    [TempoSign.VeryQuickAbove, 250], // unattested? trigorgon
  ]);

  public static getDefaultBpm(neume: TempoSign) {
    return TempoElement.tempoToBpmMap.get(neume)!;
  }
}

export { TextBoxAlignment };

export type RunningMarkerRole = 'chapter' | 'section';

function computedFontCss(
  element: TextBoxElement | DropCapElement,
  fontSize: number,
) {
  return composeFontCss(
    {
      cssFontFamily: element.computedFontFamily,
      cssFontStyle: element.computedFontStyle,
      cssFontWeight: element.computedFontWeight,
    },
    fontSize,
  );
}

export class TextBoxElement extends ScoreElement {
  public readonly elementType: ElementType = ElementType.TextBox;
  public paragraphStyleId: string = BUILT_IN_PARAGRAPH_STYLE_IDS.DefaultText;
  public alignment: TextBoxAlignment | null = null;
  public color: string | null = null;
  public content: string = '';
  public contentBottom: string = '';
  public contentLeft: string = '';
  public contentCenter: string = '';
  public contentRight: string = '';
  public fontSize: number | null = null;
  public fontFamily: string | null = null;
  public strokeWidth: number | null = null;
  public strokeColor: string | null = null;
  public multipanel: boolean = false;
  public inline: boolean = false;
  public fontStyle: string | null = null;
  public underline: boolean | null = null;
  public lineHeight: number | null | undefined = undefined;
  public fontVariantCaps: string | null = null;
  public fontVariantNumeric: string | null = null;
  public fontVariantLigatures: string | null = null;
  public fontVariantAlternates: string | null = null;
  public height: number = 20;
  public customWidth: number | null = null;
  public customHeight: number | null = null;
  public marginTop: number = 0;
  public marginBottom: number = 0;
  public fillWidth: boolean = false;
  public runningMarkerRole: RunningMarkerRole | null = null;
  public runningMarkerText: string | null = null;

  // Values computed by the layout service
  public computedFontFamily: string = '';
  public computedFontSize: number = Unit.fromPt(20);
  public computedFontWeight: string = '400';
  public computedFontStyle: string = 'normal';
  public computedColor: string = '#000000';
  public computedStrokeWidth: number = 0;
  public computedStrokeColor: string = 'currentcolor';
  public computedLineHeight: number | null = null;
  public computedUnderline: boolean = false;
  public computedAlignment: TextBoxAlignment = TextBoxAlignment.Left;
  public computedFontVariantCaps: string = 'normal';
  public computedFontVariantNumeric: string = 'normal';
  public computedFontVariantLigatures: string = 'normal';
  public computedFontVariantAlternates: string = 'normal';
  public minHeight: number = 10;

  // Re-render helpers
  public computedFontFamilyPrevious: string = '';
  public computedFontSizePrevious: number = Unit.fromPt(20);
  public computedFontWeightPrevious: string = '400';
  public computedFontStylePrevious: string = 'normal';
  public computedColorPrevious: string = '#000000';
  public computedStrokeWidthPrevious: number = 0;
  public computedStrokeColorPrevious: string = 'currentcolor';
  public computedLineHeightPrevious: number | null = null;
  public computedUnderlinePrevious: boolean = false;
  public computedAlignmentPrevious: TextBoxAlignment = TextBoxAlignment.Left;
  public computedFontVariantCapsPrevious: string = 'normal';
  public computedFontVariantNumericPrevious: string = 'normal';
  public computedFontVariantLigaturesPrevious: string = 'normal';
  public computedFontVariantAlternatesPrevious: string = 'normal';

  public get computedFont() {
    return computedFontCss(this, this.computedFontSize);
  }

  public clone() {
    const clone = new TextBoxElement();

    Object.assign(clone, this.getClipboardProperties());
    this.copyBarsTo(clone);

    return clone;
  }

  public getClipboardProperties() {
    return {
      paragraphStyleId: this.paragraphStyleId,
      alignment: this.alignment,
      color: this.color,
      content: this.content,
      contentBottom: this.contentBottom,
      contentLeft: this.contentLeft,
      contentCenter: this.contentCenter,
      contentRight: this.contentRight,
      fontSize: this.fontSize,
      fontFamily: this.fontFamily,
      strokeWidth: this.strokeWidth,
      strokeColor: this.strokeColor,
      customWidth: this.customWidth,
      customHeight: this.customHeight,
      fillWidth: this.fillWidth,
      marginTop: this.marginTop,
      marginBottom: this.marginBottom,
      inline: this.inline,
      fontStyle: this.fontStyle,
      underline: this.underline,
      lineHeight: this.lineHeight,
      fontVariantCaps: this.fontVariantCaps,
      fontVariantNumeric: this.fontVariantNumeric,
      fontVariantLigatures: this.fontVariantLigatures,
      fontVariantAlternates: this.fontVariantAlternates,
      multipanel: this.multipanel,
      runningMarkerRole: this.runningMarkerRole,
      runningMarkerText: this.runningMarkerText,
    } as Partial<TextBoxElement>;
  }

  public cloneFormat() {
    const format = this.getClipboardProperties();
    // The text stays, and so does the kind of box, which decides which of the
    // texts are shown and saved.
    delete format.content;
    delete format.contentBottom;
    delete format.contentLeft;
    delete format.contentCenter;
    delete format.contentRight;
    delete format.multipanel;
    delete format.inline;
    delete format.runningMarkerRole;
    delete format.runningMarkerText;
    return format;
  }

  public getParagraphStyleOverrides(): ParagraphStyleOverrides {
    return {
      fontFamily: this.fontFamily ?? undefined,
      fontSize: this.fontSize ?? undefined,
      fontStyle: this.fontStyle ?? undefined,
      color: this.color ?? undefined,
      strokeWidth: this.strokeWidth ?? undefined,
      strokeColor: this.strokeColor ?? undefined,
      lineHeight: this.lineHeight,
      alignment: this.alignment ?? undefined,
      textDecoration:
        this.underline != null
          ? this.underline
            ? 'underline'
            : null
          : undefined,
      fontVariantCaps: toFontVariantOverride(this.fontVariantCaps),
      fontVariantNumeric: toFontVariantOverride(this.fontVariantNumeric),
      fontVariantLigatures: toFontVariantOverride(this.fontVariantLigatures),
      fontVariantAlternates: toFontVariantOverride(this.fontVariantAlternates),
    };
  }
}

export const RICH_TEXT_BOX_CONTENT_KEYS = [
  'content',
  'contentBottom',
  'contentLeft',
  'contentCenter',
  'contentRight',
] as const;

export type RichTextBoxContentKey = (typeof RICH_TEXT_BOX_CONTENT_KEYS)[number];

export interface RichTextFootnoteMarker {
  label: string;
  width: number;
}

/** The parts of a martyria that depend on the music before it. */
export type ResolvedMartyriaSign = Pick<
  MartyriaElement,
  | 'error'
  | 'note'
  | 'scale'
  | 'rootSign'
  // Null when the chosen fthora is not valid on the note reached.
  | 'fthora'
  | 'quantitativeNeumeFthora'
>;

export type ResolvedMusicSigns = Partial<
  Record<RichTextBoxContentKey, (ResolvedMartyriaSign | null)[]>
>;

export class RichTextBoxElement extends ScoreElement {
  public readonly elementType: ElementType = ElementType.RichTextBox;
  public content: string = '';
  public contentBottom: string = '';
  public contentLeft: string = '';
  public contentRight: string = '';
  public contentCenter: string = '';
  public scrollable: boolean = false;
  public multipanel: boolean = false;
  public languageCode: string | null = null;
  public textDirection: 'ltr' | 'rtl' | null = null;
  public inline: boolean = false;
  public centerOnPage: boolean = false;
  public modeChange: boolean = false;
  public modeChangePhysicalNote: ScaleNote = ScaleNote.Pa;
  public modeChangeScale: Scale = Scale.Diatonic;
  public modeChangeVirtualNote: ScaleNote | null = null;
  public modeChangeIgnoreAttractions: boolean = false;
  public modeChangePermanentEnharmonicZo: boolean = false;
  public modeChangeBpm: number = 120;

  public height: number = 20;
  public customWidth: number | null = null;
  public marginTop: number = 0;
  public marginBottom: number = 0;
  public offsetYTop: number = 0;
  public offsetYBottom: number = 0;
  public runningMarkerRole: RunningMarkerRole | null = null;
  public runningMarkerText: string | null = null;

  // Values computed by the layout service
  public footnoteMarkers: Record<string, RichTextFootnoteMarker> = {};
  // For each panel with martyrias or tempos in its text, one entry per sign:
  // what a martyria shows, or null for a tempo. Replaced, never changed.
  public resolvedMusicSigns: ResolvedMusicSigns = {};
  public defaultLyricsFontHeight: number = 0;
  public defaultNeumeFontAscent: number = 0;
  public oligonMidpoint: number = 0;

  public clone() {
    const clone = new RichTextBoxElement();

    Object.assign(clone, this.getClipboardProperties());
    this.copyBarsTo(clone);

    return clone;
  }

  public getClipboardProperties() {
    return {
      content: this.content,
      contentBottom: this.contentBottom,
      contentLeft: this.contentLeft,
      contentRight: this.contentRight,
      contentCenter: this.contentCenter,
      languageCode: this.languageCode,
      textDirection: this.textDirection,
      scrollable: this.scrollable,
      multipanel: this.multipanel,
      inline: this.inline,
      centerOnPage: this.centerOnPage,
      height: this.height,
      customWidth: this.customWidth,
      marginBottom: this.marginBottom,
      marginTop: this.marginTop,
      offsetYBottom: this.offsetYBottom,
      offsetYTop: this.offsetYTop,
      modeChange: this.modeChange,
      modeChangePhysicalNote: this.modeChangePhysicalNote,
      modeChangeScale: this.modeChangeScale,
      modeChangeVirtualNote: this.modeChangeVirtualNote,
      modeChangeIgnoreAttractions: this.modeChangeIgnoreAttractions,
      modeChangePermanentEnharmonicZo: this.modeChangePermanentEnharmonicZo,
      modeChangeBpm: this.modeChangeBpm,
      runningMarkerRole: this.runningMarkerRole,
      runningMarkerText: this.runningMarkerText,
    } as Partial<RichTextBoxElement>;
  }
}

export class ModeKeyElement extends ScoreElement {
  public readonly elementType: ElementType = ElementType.ModeKey;
  public templateId: number | null = null;
  public alignment: TextBoxAlignment = TextBoxAlignment.Center;
  public mode: number = 1;
  public scale: Scale = Scale.Diatonic;
  public scaleNote: ScaleNote = ScaleNote.Pa;
  public fthora: Fthora | null = null;
  public tempo: TempoSign | null = null;
  public tempoAlignRight: boolean = false;
  public martyria: ModeSign = ModeSign.Alpha;
  public note: ModeSign | null = null;
  public note2: ModeSign | null = null;
  public fthoraAboveNote: Fthora | null = null;
  public fthoraAboveNote2: Fthora | null = null;
  public fthoraAboveQuantitativeNeumeRight: Fthora | null = null;
  public quantitativeNeumeRight: QuantitativeNeume | null = null;
  public timeNeumeAboveQuantitativeNeumeRight: TimeNeume | null = null;
  public quantitativeNeumeRight2: QuantitativeNeume | null = null;
  public gorgonAboveQuantitativeNeumeRight2: GorgonNeume | null = null;
  public quantitativeNeumeAboveNote: ModeSign | null = null;
  public quantitativeNeumeAboveNote2: ModeSign | null = null;
  // Typography overrides on top of the initial martyria style; null inherits
  // unless noted.
  public color: string | null = null;
  public fontSize: number | null = null;
  // undefined inherits; null is the font's own line height.
  public lineHeight: number | null | undefined = undefined;
  public strokeWidth: number | null = null;
  public bpm: number = 120;
  /** The element's own initial martyria style; null follows the score's. */
  public initialMartyriaStyleId: string | null = null;
  /**
   * The line with the text the user added around the generated parts; null
   * prints the generated line.
   */
  public content: ModeKeyContentItem[] | null = null;
  public ignoreAttractions: boolean = false;
  public permanentEnharmonicZo: boolean = false;
  public ambitusLowNote: Note = Note.Pa;
  public ambitusLowRootSign: RootSign = RootSign.Alpha;
  public ambitusHighNote: Note = Note.Pa;
  public ambitusHighRootSign: RootSign = RootSign.Alpha;
  public showAmbitus: boolean = false;
  public height: number = Unit.fromPt(37);
  public marginTop: number = 0;
  public marginBottom: number = 0;

  // Values computed by the layout service
  public computedFontFamily: string = '';
  /** The text size of the resolved style. */
  public computedFontSize: number = Unit.fromPt(14.5);
  /** The size the music font glyphs are drawn at to match the text. */
  public computedNeumeFontSize: number = Unit.fromPt(20);
  public computedColor: string = '#000000';
  public computedStrokeWidth: number = 0;
  public computedTop: number = 0;
  public computedFlowTop: number = 0;
  /** The measured signature the renderer draws from; null until laid out. */
  public computedInitialMartyriaLayout: InitialMartyriaLayout | null = null;

  // Re-render helpers
  public computedFontFamilyPrevious: string = '';
  public computedFontSizePrevious: number = Unit.fromPt(14.5);
  public computedNeumeFontSizePrevious: number = Unit.fromPt(20);
  public computedColorPrevious: string = '#000000';
  public computedStrokeWidthPrevious: number = 0;
  public computedTopPrevious: number = 0;
  public computedFlowTopPrevious: number = 0;
  public heightPrevious: number = 0;
  public computedInitialMartyriaLayoutPrevious: InitialMartyriaLayout | null =
    null;
  public ambitusLowNotePrevious: Note = Note.Pa;
  public ambitusLowRootSignPrevious: RootSign = RootSign.Alpha;
  public ambitusHighNotePrevious: Note = Note.Pa;
  public ambitusHighRootSignPrevious: RootSign = RootSign.Alpha;

  public get isPlagal() {
    return this.mode > 4 && this.mode !== 7;
  }

  public get isVarys() {
    return this.mode === 7;
  }

  public static createFromTemplate(
    template: ModeKeyTemplate,
    useOptionalDiatonicFthoras?: boolean,
    alignment?: TextBoxAlignment,
  ) {
    const element = new ModeKeyElement();

    element.templateId = template.id;
    element.mode = template.mode;
    element.scale = template.scale;
    element.scaleNote = template.scaleNote;
    element.fthora = template.fthora ?? null;
    element.martyria = template.martyria;
    element.fthoraAboveNote = template.fthoraAboveNote || null;
    element.fthoraAboveNote2 = template.fthoraAboveNote2 || null;
    element.fthoraAboveQuantitativeNeumeRight =
      template.fthoraAboveQuantitativeNeumeRight || null;
    element.note = template.note || null;
    element.note2 = template.note2 || null;
    element.quantitativeNeumeAboveNote =
      template.quantitativeNeumeAboveNote || null;
    element.quantitativeNeumeAboveNote2 =
      template.quantitativeNeumeAboveNote2 || null;
    element.quantitativeNeumeRight = template.quantitativeNeumeRight || null;
    element.timeNeumeAboveQuantitativeNeumeRight =
      template.timeNeumeAboveQuantitativeNeumeRight ?? null;
    element.quantitativeNeumeRight2 = template.quantitativeNeumeRight2 ?? null;
    element.gorgonAboveQuantitativeNeumeRight2 =
      template.gorgonAboveQuantitativeNeumeRight2 ?? null;
    element.alignment = alignment || TextBoxAlignment.Center;

    if (
      useOptionalDiatonicFthoras &&
      template.optionalFthoras?.fthoraAboveNote != null
    ) {
      element.fthoraAboveNote = template.optionalFthoras.fthoraAboveNote;
    }

    element.ignoreAttractions = false;
    element.permanentEnharmonicZo = false;

    return element;
  }

  public clone() {
    const clone = new ModeKeyElement();

    Object.assign(clone, this.getClipboardProperties());
    this.copyBarsTo(clone);

    return clone;
  }

  public getClipboardProperties() {
    return {
      alignment: this.alignment,
      color: this.color,
      templateId: this.templateId,
      mode: this.mode,
      scale: this.scale,
      scaleNote: this.scaleNote,
      fthora: this.fthora,
      tempo: this.tempo,
      tempoAlignRight: this.tempoAlignRight,
      bpm: this.bpm,
      martyria: this.martyria,
      fthoraAboveNote: this.fthoraAboveNote,
      fthoraAboveNote2: this.fthoraAboveNote2,
      fthoraAboveQuantitativeNeumeRight: this.fthoraAboveQuantitativeNeumeRight,
      note: this.note,
      note2: this.note2,
      quantitativeNeumeAboveNote: this.quantitativeNeumeAboveNote,
      quantitativeNeumeAboveNote2: this.quantitativeNeumeAboveNote2,
      quantitativeNeumeRight: this.quantitativeNeumeRight,
      timeNeumeAboveQuantitativeNeumeRight:
        this.timeNeumeAboveQuantitativeNeumeRight,
      quantitativeNeumeRight2: this.quantitativeNeumeRight2,
      gorgonAboveQuantitativeNeumeRight2:
        this.gorgonAboveQuantitativeNeumeRight2,
      fontSize: this.fontSize,
      lineHeight: this.lineHeight,
      strokeWidth: this.strokeWidth,
      marginBottom: this.marginBottom,
      marginTop: this.marginTop,
      initialMartyriaStyleId: this.initialMartyriaStyleId,
      content: cloneModeKeyContent(this.content),
      ignoreAttractions: this.ignoreAttractions,
      permanentEnharmonicZo: this.permanentEnharmonicZo,
      showAmbitus: this.showAmbitus,
    } as Partial<ModeKeyElement>;
  }

  public getParagraphStyleOverrides(): ParagraphStyleOverrides {
    return {
      fontSize: this.fontSize ?? undefined,
      lineHeight: this.lineHeight,
      color: this.color ?? undefined,
      strokeWidth: this.strokeWidth ?? undefined,
    };
  }
}

export class AnnotationElement extends ScoreElement {
  public readonly elementType: ElementType = ElementType.Annotation;
  public text: string = '';
  public languageCode: string | null = null;
  public textDirection: 'ltr' | 'rtl' | null = null;

  public clone() {
    const clone = new AnnotationElement();

    Object.assign(clone, this.getClipboardProperties());
    this.copyBarsTo(clone);

    return clone;
  }

  public getClipboardProperties() {
    return {
      text: this.text,
      x: this.x,
      y: this.y,
      languageCode: this.languageCode,
      textDirection: this.textDirection,
    } as Partial<AnnotationElement>;
  }
}

export class AlternateLineElement extends ScoreElement {
  public readonly elementType: ElementType = ElementType.AlternateLine;
  public elements: ScoreElement[] = [];
  // The bar before the first neume (see Staff.startBar).
  public startBar: Bar | null = null;

  public clone() {
    const clone = new AlternateLineElement();

    Object.assign(clone, this.getClipboardProperties());
    this.copyBarsTo(clone);
    clone.startBar = cloneBar(this.startBar);

    return clone;
  }

  public getClipboardProperties() {
    return {
      elements: this.elements.map((note) => note.clone()),
      x: this.x,
      y: this.y,
    } as Partial<AlternateLineElement>;
  }
}
export class DropCapElement extends ScoreElement {
  public readonly elementType: ElementType = ElementType.DropCap;
  public content: string = 'A';
  public paragraphStyleId: string = BUILT_IN_PARAGRAPH_STYLE_IDS.DropCap;
  public fontFamily: string | null = null;
  public fontSize: number | null = null;
  public fontStyle: string | null = null;
  public lineHeight: number | null | undefined = undefined;
  public strokeWidth: number | null = null;
  public strokeColor: string | null = null;
  public color: string | null = null;
  public fontVariantCaps: string | null = null;
  public fontVariantNumeric: string | null = null;
  public fontVariantLigatures: string | null = null;
  public fontVariantAlternates: string | null = null;
  public customWidth: number | null = null;
  public lineSpan: number = 1;

  // Values computed by the layout service
  public computedFontFamily: string = '';
  public computedFontSize: number = Unit.fromPt(60);
  public computedFontWeight: string = '400';
  public computedFontStyle: string = 'normal';
  public computedColor: string = '#000000';
  public computedStrokeWidth: number = 0;
  public computedStrokeColor: string = 'currentcolor';
  public computedLineHeight: number | null = null;
  public computedFontVariantCaps: string = 'normal';
  public computedFontVariantNumeric: string = 'normal';
  public computedFontVariantLigatures: string = 'normal';
  public computedFontVariantAlternates: string = 'normal';
  public computedLineSpan: number = 1;
  public contentWidth: number = 0;

  // Re-render helpers
  public computedFontFamilyPrevious: string = '';
  public computedFontSizePrevious: number = Unit.fromPt(60);
  public computedFontWeightPrevious: string = '400';
  public computedFontStylePrevious: string = 'normal';
  public computedColorPrevious: string = '#000000';
  public computedStrokeWidthPrevious: number = 0;
  public computedStrokeColorPrevious: string = 'currentcolor';
  public computedLineHeightPrevious: number | null = null;
  public computedFontVariantCapsPrevious: string = 'normal';
  public computedFontVariantNumericPrevious: string = 'normal';
  public computedFontVariantLigaturesPrevious: string = 'normal';
  public computedFontVariantAlternatesPrevious: string = 'normal';

  public get computedFont() {
    return this.getComputedFont(this.computedFontSize);
  }

  // The same font at an arbitrary size, so that the rendered (zoomed) font can
  // be measured instead of scaling metrics measured at the canonical size.
  public getComputedFont(fontSize: number) {
    return computedFontCss(this, fontSize);
  }

  public clone() {
    const clone = new DropCapElement();

    Object.assign(clone, this.getClipboardProperties());
    this.copyBarsTo(clone);

    return clone;
  }

  public getClipboardProperties() {
    return {
      paragraphStyleId: this.paragraphStyleId,
      color: this.color,
      content: this.content,
      fontSize: this.fontSize,
      fontFamily: this.fontFamily,
      fontStyle: this.fontStyle,
      lineHeight: this.lineHeight,
      strokeWidth: this.strokeWidth,
      strokeColor: this.strokeColor,
      fontVariantCaps: this.fontVariantCaps,
      fontVariantNumeric: this.fontVariantNumeric,
      fontVariantLigatures: this.fontVariantLigatures,
      fontVariantAlternates: this.fontVariantAlternates,
      customWidth: this.customWidth,
      lineSpan: this.lineSpan,
    } as Partial<DropCapElement>;
  }

  public getParagraphStyleOverrides(): ParagraphStyleOverrides {
    return {
      fontFamily: this.fontFamily ?? undefined,
      fontSize: this.fontSize ?? undefined,
      fontStyle: this.fontStyle ?? undefined,
      color: this.color ?? undefined,
      strokeWidth: this.strokeWidth ?? undefined,
      strokeColor: this.strokeColor ?? undefined,
      lineHeight: this.lineHeight,
      fontVariantCaps: toFontVariantOverride(this.fontVariantCaps),
      fontVariantNumeric: toFontVariantOverride(this.fontVariantNumeric),
      fontVariantLigatures: toFontVariantOverride(this.fontVariantLigatures),
      fontVariantAlternates: toFontVariantOverride(this.fontVariantAlternates),
    };
  }
}

export class ImageBoxElement extends ScoreElement {
  public readonly elementType: ElementType = ElementType.ImageBox;

  public data: string = '';

  public imageHeight: number = 100;
  public imageWidth: number = 100;
  public inline: boolean = false;
  public lockAspectRatio: boolean = true;
  public alignment: TextBoxAlignment = TextBoxAlignment.Center;

  public get aspectRatio() {
    return this.imageWidth / this.imageHeight;
  }

  public clone() {
    const clone = new ImageBoxElement();

    Object.assign(clone, this.getClipboardProperties());
    this.copyBarsTo(clone);

    return clone;
  }

  public getClipboardProperties() {
    return {
      data: this.data,
      imageHeight: this.imageHeight,
      imageWidth: this.imageWidth,
      inline: this.inline,
      lockAspectRatio: this.lockAspectRatio,
      alignment: this.alignment,
    } as Partial<ImageBoxElement>;
  }
}

export function isBlockElement(element: ScoreElement | null): boolean {
  return (
    (element?.elementType === ElementType.TextBox &&
      !(element as TextBoxElement).inline) ||
    (element?.elementType === ElementType.RichTextBox &&
      !(element as RichTextBoxElement).inline) ||
    (element?.elementType === ElementType.ImageBox &&
      !(element as ImageBoxElement).inline) ||
    element?.elementType === ElementType.ModeKey
  );
}

export function isRightAlignedMartyria(
  element: ScoreElement | null | undefined,
): boolean {
  return (
    element?.elementType === ElementType.Martyria &&
    (element as MartyriaElement).alignRight
  );
}

export function isInlineMartyria(element: ScoreElement | null | undefined) {
  return (
    element?.elementType === ElementType.Martyria &&
    !(element as MartyriaElement).alignRight
  );
}

// These marks tie two notes together. Automatic breaks across them are
// prohibited, and collisions with them should not add space between the neumes
// because that would ruin the position of the ties.
const tieSet = new Set<Neume>([
  VocalExpressionNeume.HeteronConnecting,
  VocalExpressionNeume.HeteronConnectingLong,
  VocalExpressionNeume.HomalonConnecting,
  Tie.YfenAbove,
  Tie.YfenBelow,
]);

export function isTieNeume(neume: Neume | null): boolean {
  return neume != null && tieSet.has(neume);
}

function isTiedToNext(element: NoteElement): boolean {
  return isTieNeume(element.vocalExpressionNeume) || isTieNeume(element.tie);
}

// The boundaries the layout refuses to break at on its own, regardless of the
// graded penalties that apply elsewhere.
export function isAutomaticBreakProhibited(
  element: ScoreElement,
  nextElement: ScoreElement | null,
): boolean {
  if (element.elementType !== ElementType.Note) {
    return false;
  }

  // A martyria belongs with the notes it summarizes.
  if (nextElement?.elementType === ElementType.Martyria) {
    return true;
  }

  // A tie spans both notes, so a break would strand the mark at the line end.
  // An explicit break is not subject to the automatic prohibition.
  return (
    nextElement?.elementType === ElementType.Note &&
    !element.lineBreak &&
    !element.pageBreak &&
    isTiedToNext(element as NoteElement)
  );
}

export function supportsKeepWithNext(
  element: ScoreElement,
): element is NoteElement {
  return element.elementType === ElementType.Note;
}

export function canKeepWithNext(
  element: ScoreElement,
  nextElement: ScoreElement | null,
): element is NoteElement {
  return (
    supportsKeepWithNext(element) &&
    !element.lineBreak &&
    !element.pageBreak &&
    nextElement !== null &&
    !isBlockElement(nextElement) &&
    !isAutomaticBreakProhibited(element, nextElement)
  );
}

// A stored keep only takes effect where there is an optional breakpoint to
// constrain. An inactive keep is retained rather than cleared, so that it
// becomes active again once the obstruction is removed.
export function isKeepWithNextActive(
  element: ScoreElement,
  nextElement: ScoreElement | null,
): boolean {
  return canKeepWithNext(element, nextElement) && element.keepWithNext;
}

export class ScoreElementOffset {
  public x: number = 0;
  public y: number = 0;
}
