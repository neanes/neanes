import { Unit } from '../utils/Unit';
import {
  BarAutomaticNumbers,
  BarHeight,
  BarLineBreak,
  BarMartyriaPlacement,
  BarMeasureSides,
  BarStylePreset,
} from './Bar';
import type {
  FootnoteFormat,
  FootnoteLocation,
  FootnoteNumbering,
  FootnoteSymbolSequence,
} from './FootnoteNumbering';

export type PageSize =
  | 'A3'
  | 'A4'
  | 'A5'
  | 'Legal'
  | 'Letter'
  | 'Tabloid'
  | 'Half-Letter'
  | 'Half-Legal'
  | 'Custom';
export const pageSizeUnits = ['pc', 'pt', 'cm', 'mm', 'in'] as const;
export type PageSizeUnit = (typeof pageSizeUnits)[number];

export interface PageSizeOption {
  name: PageSize;
  height: number;
  width: number;
}

export const pageSizes: PageSizeOption[] = [
  {
    name: 'Letter',
    width: Unit.fromInch(8.5),
    height: Unit.fromInch(11),
  },
  {
    name: 'Tabloid',
    width: Unit.fromInch(11),
    height: Unit.fromInch(17),
  },
  {
    name: 'Legal',
    width: Unit.fromInch(8.5),
    height: Unit.fromInch(14),
  },
  {
    name: 'Half-Letter',
    width: Unit.fromInch(5.5),
    height: Unit.fromInch(8.5),
  },
  {
    name: 'Half-Legal',
    width: Unit.fromInch(7),
    height: Unit.fromInch(8.5),
  },
  {
    name: 'A3',
    width: Unit.fromMm(297),
    height: Unit.fromMm(420),
  },
  {
    name: 'A4',
    width: Unit.fromMm(210),
    height: Unit.fromMm(297),
  },
  {
    name: 'A5',
    width: Unit.fromMm(148),
    height: Unit.fromMm(210),
  },
  {
    name: 'Custom',
    width: 0,
    height: 0,
  },
];

// Page width and height are derived from the selected size, the custom
// dimensions when the size is Custom, and the orientation.
export function resolvePageDimensions(setup: {
  pageSize: PageSize;
  landscape: boolean;
  pageWidthCustom: number;
  pageHeightCustom: number;
}) {
  const size = pageSizes.find((size) => size.name === setup.pageSize)!;
  const width =
    setup.pageSize === 'Custom' ? setup.pageWidthCustom : size.width;
  const height =
    setup.pageSize === 'Custom' ? setup.pageHeightCustom : size.height;
  return setup.landscape
    ? { pageWidth: height, pageHeight: width }
    : { pageWidth: width, pageHeight: height };
}

export class PageSetup {
  public pageSize: PageSize = 'Letter';
  public pageSizeUnit: PageSizeUnit = 'in';

  public landscape: boolean = false;

  public pageWidth = Unit.fromInch(8.5);
  public pageHeight = Unit.fromInch(11);

  public pageWidthCustom = Unit.fromInch(8.5);
  public pageHeightCustom = Unit.fromInch(11);

  public topMargin = Unit.fromInch(1);
  public bottomMargin = Unit.fromInch(1);
  public leftMargin = Unit.fromInch(1);
  public rightMargin = Unit.fromInch(1);
  public facingPages = false;
  public direction: 'ltr' | 'rtl' = 'ltr';

  public headerMargin = Unit.fromInch(0.5);
  public footerMargin = Unit.fromInch(0.5);
  public headerDifferentFirstPage = false;
  public headerDifferentOddEven = false;
  public headerFooterDifferentChapterOpening = true;
  public showHeader = false;
  public showFooter = false;
  public richHeaderFooter = false;
  public firstPageNumber = 1;
  public footnoteFormat: FootnoteFormat = 'numbers';
  public footnoteNumbering: FootnoteNumbering = 'continuous';
  public footnoteLocation: FootnoteLocation = 'bottomOfPage';
  public footnoteSymbolSequence: FootnoteSymbolSequence = 'standard';
  public firstFootnoteNumber = 1;
  public footnoteReferenceParentheses = true;
  public showFootnoteHorizontalRule = true;
  public footnoteHorizontalRuleLength = 40;
  public footnoteSpaceAboveRule = Unit.fromPt(6);
  public footnoteSpaceBelowRule = Unit.fromPt(2.6);
  public footnoteRuleThickness = Unit.fromPt(1);
  public footnoteRuleColor = '#000000';
  public numerals: 'westernArabic' | 'easternArabic' = 'westernArabic';

  public showHeaderHorizontalRule = false;
  public excludeHeaderHorizontalRuleFirstPage = false;
  public excludeHeaderHorizontalRuleEvenPage = false;
  public excludeHeaderHorizontalRuleOddPage = false;
  public excludeHeaderHorizontalRuleChapterOpening = false;
  public headerHorizontalRuleMarginTop = 0;
  public headerHorizontalRuleMarginBottom = 0;
  public headerHorizontalRuleThickness = Unit.fromPt(1);
  public headerHorizontalRuleColor = '#000000';

  public showFooterHorizontalRule = false;
  public excludeFooterHorizontalRuleFirstPage = false;
  public excludeFooterHorizontalRuleEvenPage = false;
  public excludeFooterHorizontalRuleOddPage = false;
  public excludeFooterHorizontalRuleChapterOpening = false;
  public footerHorizontalRuleMarginTop = 0;
  public footerHorizontalRuleMarginBottom = 0;
  public footerHorizontalRuleThickness = Unit.fromPt(1);
  public footerHorizontalRuleColor = '#000000';

  public lineHeight = Unit.fromInch(0.76);

  public melkiteRtl = false;

  public lyricsVerticalOffset = -Unit.fromInch(0.05);
  public lyricsMinimumSpacing = Unit.fromInch(0.05);
  public lyricsMelismaCutoffWidth = Unit.fromPt(5);

  // These properties are currently not exposed in the UI or saved as part of the byzx format.
  public lyricsMelismaSpacing = Unit.fromInch(0.025);
  public lyricsMelismaThickness = 1;

  public neumeDefaultFontFamily = 'Neanes';
  public neumeDefaultFontSize = Unit.fromPt(20);
  public neumeDefaultColor = '#000000';
  public neumeDefaultSpacing = 0;
  public neumeDefaultStrokeWidth = 0;

  // Glyph scaling: each justified line's music may be drawn between these
  // widths (1 is normal), horizontally only (see GlyphScaling).
  public glyphScaling = false;
  public glyphScalingMinimum = 0.98;
  public glyphScalingMaximum = 1.02;

  public alternateLineDefaultFontSize = Unit.fromPt(12);
  public alternateLineDefaultColor = '#ED0000';

  public accidentalDefaultColor = '#ED0000';
  public accidentalDefaultStrokeWidth = 0;
  public fthoraDefaultColor = '#ED0000';
  public fthoraDefaultStrokeWidth = 0;
  public heteronDefaultColor = '#ED0000';
  public heteronDefaultStrokeWidth = 0;
  public gorgonDefaultColor = '#ED0000';
  public gorgonDefaultStrokeWidth = 0;
  public measureBarDefaultColor = '#ED0000';
  public measureBarDefaultStrokeWidth = 0;

  // Bar style (Barlines v2). Glyphs for bars without an override are derived
  // from these. Legacy scores load with the None preset; their bars keep the
  // glyphs they were drawn with as overrides.
  public barStylePreset: BarStylePreset = BarStylePreset.None;
  public barHeight: BarHeight = BarHeight.Half;
  // Whether typed beat numbers are drawn where they start measures (see
  // numbersStartMeasures). Otherwise only the editor shows them.
  public barPrintBeatNumbers = true;
  // Which measures get a beat number without a typed one, where numbers are
  // counted (see beatNumbersAreCounted).
  public barAutomaticNumbers: BarAutomaticNumbers = BarAutomaticNumbers.Off;
  public barLineBreak: BarLineBreak = BarLineBreak.Both;
  public barMeasureSides: BarMeasureSides = BarMeasureSides.End;
  public barMartyriaPlacement: BarMartyriaPlacement =
    BarMartyriaPlacement.Above;
  // Whether barMartyriaPlacement applies to right-aligned martyriae too.
  // Otherwise a bar beside one is drawn after the last neume.
  public barMartyriaIncludesRightAligned = false;
  public noteIndicatorDefaultColor = '#ED0000';
  public noteIndicatorDefaultStrokeWidth = 0;
  public isonDefaultColor = '#ED0000';
  public isonDefaultStrokeWidth = 0;
  public breathDefaultColor = '#000000';
  public breathDefaultStrokeWidth = 0;
  public crossDefaultColor = '#000000';
  public crossDefaultStrokeWidth = 0;
  public koronisDefaultColor = '#ED0000';
  public koronisDefaultStrokeWidth = 0;
  public martyriaDefaultColor = '#ED0000';
  public martyriaDefaultStrokeWidth = 0;
  public tempoDefaultColor = '#ED0000';
  public tempoDefaultStrokeWidth = 0;

  public dropCapDefaultLineSpan = 1;

  public hyphenSpacing: number = Unit.fromMm(13.125);
  public minimumSyllableToHyphenClearance: number = Unit.fromMm(3.5);

  public martyriaVerticalOffset: number = Unit.fromPt(3);

  public chrysanthineAccidentals: boolean = true;
  public noFthoraRestrictions: boolean = false;
  public disableGreekMelismata: boolean = false;
  public alignIsonIndicators: boolean = true;
  public ignorePunctuationWhenPositioningLyrics: boolean = true;

  public useOptionalDiatonicFthoras: boolean = false;

  /**
   * How far standalone tempo signs are lowered. They follow the martyriae, so
   * that they line up with the tempo signs beside a martyria. Everything that
   * places a standalone tempo reads this, not the martyria offset.
   */
  public get tempoVerticalOffset() {
    return this.martyriaVerticalOffset;
  }

  public get innerPageWidth() {
    return this.pageWidth - this.leftMargin - this.rightMargin;
  }

  public get neumeDefaultFontCss() {
    return `${this.neumeDefaultFontSize}px ${this.neumeDefaultFontFamily}`;
  }

  public get innerPageHeight() {
    return this.pageHeight - this.topMargin - this.bottomMargin;
  }
}
