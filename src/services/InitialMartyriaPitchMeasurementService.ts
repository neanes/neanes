import type { InitialMartyriaAccessoryLayout } from '@/models/InitialMartyriaLayout';
import { getInitialMartyriaLexicon } from '@/models/InitialMartyriaLexicon';
import type {
  InitialMartyriaPitchGeometry,
  PitchAtomBounds,
} from '@/models/InitialMartyriaPitchGeometry';
import { getInitialMartyriaPitchGeometry } from '@/models/InitialMartyriaPitchGeometry';
import type {
  InitialMartyriaPitchNote,
  ResolvedInitialMartyriaStyle,
} from '@/models/InitialMartyriaStyle';
import type { Neume } from '@/models/Neumes';
import { fontService } from '@/services/FontService';
import { NeumeMappingService } from '@/services/NeumeMappingService';
import { TextMeasurementService } from '@/services/TextMeasurementService';
import { resolveFontCss } from '@/utils/fontStyle';

export interface InitialMartyriaPitchMeasurementOptions {
  textFontFamily: string;
  textFontStyle: string;
  textFontSize: number;
  textFontVariantCaps: string;
  glyphFontFamily: string;
  glyphFontStyle: string;
  glyphFontSize: number;
  textStrokeWidth: number;
  glyphStrokeWidth: number;
  /** Let the note's left overhang hang into the gap before it. */
  hangsLeft: boolean;
  /** Let the note's right overhang hang over the text after it. */
  hangsRight: boolean;
}

/** Ink and advance bounds of one measured run, relative to its baseline. */
export function measureInitialMartyriaAtomBounds(
  text: string,
  cssFont: string,
  fontVariantCaps: string,
  strokeWidth: number | undefined,
): PitchAtomBounds {
  const metrics = TextMeasurementService.getTextMetrics(
    text,
    cssFont,
    fontVariantCaps,
  );
  return {
    advanceWidth: metrics.width,
    inkLeft: -metrics.actualBoundingBoxLeft,
    inkRight: metrics.actualBoundingBoxRight,
    inkTop: -metrics.actualBoundingBoxAscent,
    inkBottom: metrics.actualBoundingBoxDescent,
    lineAscent: metrics.fontBoundingBoxAscent,
    lineDescent: metrics.fontBoundingBoxDescent,
    strokeWidth,
  };
}

function atomBounds(
  text: string,
  fontFamily: string,
  fontStyle: string,
  fontSize: number,
  strokeWidth: number,
  fontVariantCaps: string,
): PitchAtomBounds {
  return measureInitialMartyriaAtomBounds(
    text,
    resolveFontCss({ fontFamily, fontStyle, fontSize }),
    fontVariantCaps,
    strokeWidth,
  );
}

/** Measure the same salt alternate that NeumeGlyph renders with CSS. */
export function glyphText(neume: Neume, fontFamily: string) {
  const mapping = NeumeMappingService.getMapping(neume);
  if (mapping == null) {
    return '?';
  }
  if (mapping.salt == null) {
    return mapping.text;
  }
  const alternateName = `${mapping.glyphName}.salt${String(mapping.salt).padStart(2, '0')}`;
  const alternate = fontService
    .getMetadata(fontFamily)
    .glyphsWithAlternates[mapping.glyphName]?.alternates.find(
      (glyph: { name: string; codepoint: string }) =>
        glyph.name === alternateName,
    );
  return alternate == null
    ? mapping.text
    : String.fromCodePoint(Number.parseInt(alternate.codepoint.slice(2), 16));
}

export function measureInitialMartyriaPitchGeometry(
  note: InitialMartyriaPitchNote,
  noteText: string,
  options: InitialMartyriaPitchMeasurementOptions,
): InitialMartyriaPitchGeometry {
  const text = atomBounds(
    noteText,
    options.textFontFamily,
    options.textFontStyle,
    options.textFontSize,
    options.textStrokeWidth,
    options.textFontVariantCaps,
  );
  const fthora =
    note.fthoraAbove == null
      ? undefined
      : atomBounds(
          glyphText(note.fthoraAbove, options.glyphFontFamily),
          options.glyphFontFamily,
          options.glyphFontStyle,
          options.glyphFontSize,
          options.glyphStrokeWidth,
          'normal',
        );
  const quantitative =
    note.quantitativeNeumeAbove == null
      ? undefined
      : atomBounds(
          glyphText(note.quantitativeNeumeAbove, options.glyphFontFamily),
          options.glyphFontFamily,
          options.glyphFontStyle,
          options.glyphFontSize,
          options.glyphStrokeWidth,
          'normal',
        );
  return getInitialMartyriaPitchGeometry(
    text,
    fthora,
    quantitative,
    Math.max(options.textStrokeWidth, options.glyphStrokeWidth) / 2,
    options.hangsLeft,
    options.hangsRight,
  );
}

export function getInitialMartyriaPitchTrailingGlueWidth(
  neumeFontFamily: string,
  glyphFontSize: number,
) {
  return fontService.getStandardGlue(neumeFontFamily).width * glyphFontSize;
}

// Canvas reports ink bounds in whole pixels, which at text sizes is off by up
// to a pixel. Measuring at a large size and scaling down keeps the error to a
// small fraction of a pixel.
const CAPITAL_HEIGHT_MEASUREMENT_FONT_SIZE = 1000;

/**
 * The music font size whose capital height matches the text's, or null when
 * either font has no usable capital height.
 */
function getMatchedNeumeFontSize(options: {
  textCapital: string;
  textFontFamily: string;
  textFontStyle: string;
  textFontSize: number;
  textFontVariantCaps: string;
  neumeFontFamily: string;
}) {
  const textCapitalHeight =
    (TextMeasurementService.getTextHeight(
      options.textCapital,
      resolveFontCss({
        fontFamily: options.textFontFamily,
        fontStyle: options.textFontStyle,
        fontSize: CAPITAL_HEIGHT_MEASUREMENT_FONT_SIZE,
      }),
      options.textFontVariantCaps,
    ) *
      options.textFontSize) /
    CAPITAL_HEIGHT_MEASUREMENT_FONT_SIZE;
  const capitalHeight = fontService.getMetrics(
    options.neumeFontFamily,
  ).capitalHeight;
  return Number.isFinite(textCapitalHeight) &&
    Number.isFinite(capitalHeight) &&
    capitalHeight > 0
    ? textCapitalHeight / capitalHeight
    : null;
}

/**
 * The size an initial martyria draws its music-font glyphs at: the size whose
 * capital height matches the style's primary text, or the text size itself
 * when no match exists.
 *
 * The capital is one of the primary text's own script, because a face can cover
 * one script and leave the other to the fallback family: GFS Porson has Greek
 * letters but no Latin ones. Iota stands for Greek because Porson's eta would
 * come out too tall: it dips just below the baseline, and canvas rounds bounds
 * outward.
 */
export function getInitialMartyriaGlyphFontSize(
  resolvedStyle: Pick<
    ResolvedInitialMartyriaStyle,
    'style' | 'primaryAppearance'
  >,
  neumeFontFamily: string,
) {
  const { style, primaryAppearance } = resolvedStyle;
  return (
    getMatchedNeumeFontSize({
      textCapital: getInitialMartyriaLexicon(style.structure).usesGreekScript
        ? '\u0399'
        : 'H',
      textFontFamily: primaryAppearance.fontFamily,
      textFontStyle: primaryAppearance.fontStyle,
      textFontSize: primaryAppearance.fontSize,
      textFontVariantCaps: primaryAppearance.fontVariantCaps,
      neumeFontFamily,
    }) ?? primaryAppearance.fontSize
  );
}

/** How far music-font glyphs are raised to sit on the text baseline. */
export function getInitialMartyriaNeumeBaselineCorrection(options: {
  initialMartyriaBaseline: number;
  glyphFontSize: number;
}) {
  return options.initialMartyriaBaseline * options.glyphFontSize;
}

const TEMPO_MARGIN_LEFT = 8;

/** The tempo and ambitus glyphs share the signature's glyph size. */
export function resolveInitialMartyriaAccessoryLayout(options: {
  glyphFontSize: number;
  neumeBaselineCorrection: number;
}): InitialMartyriaAccessoryLayout {
  return {
    fontSize: options.glyphFontSize,
    baselineOffset:
      options.neumeBaselineCorrection - 0.45 * options.glyphFontSize,
    tempoMarginLeft: TEMPO_MARGIN_LEFT,
  };
}
