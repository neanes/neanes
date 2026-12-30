import { z } from 'zod';

import {
  AcceptsLyricsOption,
  ElementType,
  LineBreakType,
  RICH_TEXT_BOX_CONTENT_KEYS,
} from '@/models/Element';
import { MODE_KEY_CHIP_KINDS } from '@/models/ModeKeyContent';
import * as Neumes from '@/models/Neumes';
import { TextBoxAlignment } from '@/models/ParagraphStyle';
import { Scale, ScaleNote } from '@/models/Scales';

import { barAfterProperties, barInsideProperties } from './barProperties';
import { dropCapLyricsDescription } from './lyricSyntax';

// Read-only live content projections. These are not edit validation schemas.
// Layout caches are excluded except the explicitly exposed calculated pitches.
// Rendering state and saved IDs are excluded; rich reference identities are computed.
// Unset values are omitted, except lineHeight: null explicitly resets to normal.
// False, zero and empty strings remain.
const breaks = {
  lineBreak: z
    .boolean()
    .describe(
      'Force a line break after this element. For a break before a passage, set this on its preceding element.',
    ),
  lineBreakType: z
    .enum(LineBreakType)
    .optional()
    .describe(
      'Center centers the line ending at this element; also set lineBreak:true or pageBreak:true. Unset means a left-aligned break; clear with null to restore that alignment.',
    ),
  pageBreak: z
    .boolean()
    .describe(
      'Force a page break after this element, also ending its line. For a new page before a passage, set this on its preceding element.',
    ),
};
const lineHeightSchema = z
  .number()
  .nullable()
  .optional()
  .describe(
    'Omitted (undefined in the live model) inherits the paragraph style. Null explicitly resets line height to normal. A number overrides line height with a unitless multiplier.',
  );

const richTextContent = z
  .string()
  .describe(
    'CKEditor HTML: <p class="neanes-paragraph-style-default-text">Hello</p>. Every p needs a paragraph-style class; use adjacent p elements for new lines. See get_rich_text_format; styles: get_paragraph_styles.',
  );
const annotationContent = z
  .string()
  .describe(
    'CKEditor HTML: <p class="neanes-paragraph-style-annotation">Sing softly</p>. Every p needs a paragraph-style class. See get_rich_text_format.',
  );
const modeKeyLineSchema = z
  .array(
    z.discriminatedUnion('kind', [
      z.strictObject({ kind: z.enum(MODE_KEY_CHIP_KINDS) }),
      z.strictObject({
        kind: z.literal('text'),
        text: z.string(),
        paragraphStyleId: z
          .string()
          .min(1)
          .optional()
          .describe('Omitted for the paragraph style that sets the mode name.'),
        fontFamily: z.string().min(1).optional(),
        fontStyle: z.string().min(1).optional(),
        fontSize: z.number().positive().optional().describe('CSS pixels.'),
        color: z.string().min(1).optional(),
      }),
    ]),
  )
  .refine(
    (items) =>
      MODE_KEY_CHIP_KINDS.every(
        (kind) => items.filter((item) => item.kind === kind).length === 1,
      ),
    'Include each of modeName, modeSign and startingNote exactly once.',
  )
  .describe(
    'The line of a mode key with text added around its generated parts. Omitted when nothing is added.',
  );
const plainTextContent = z
  .string()
  .describe('Plain text, not HTML or Markdown.');

const footnotePosition = {
  footnotePositionOverride: z
    .boolean()
    .describe(
      'True disables automatic collision clearance and uses the offsets from the default marker position directly.',
    ),
  footnoteOffsetX: z
    .number()
    .describe(
      'Neume-font em units, not CSS pixels; positive moves right. Automatic clearance may still raise the marker unless footnotePositionOverride is true.',
    ),
  footnoteOffsetY: z
    .number()
    .describe(
      'Neume-font em units, not CSS pixels; positive moves down. Automatic clearance may still raise the marker unless footnotePositionOverride is true.',
    ),
};

export const elementPropertySchemas = {
  [ElementType.Note]: z.strictObject({
    footnoteId: z.string().uuid().optional(),
    footnoteNumber: z.number().int().positive().optional(),
    footnoteMarker: z.string().optional(),
    ...footnotePosition,
    ...breaks,
    ...barAfterProperties,
    ...barInsideProperties,
    lyrics: z.string(),
    isHyphen: z.boolean(),
    isMelismaStart: z.boolean(),
    isMelisma: z.boolean(),
    lyricsParagraphStyleId: z.string(),
    lyricsColor: z.string().optional(),
    lyricsFontFamily: z.string().optional(),
    lyricsFontSize: z.number().optional(),
    lyricsFontStyle: z.string().optional(),
    lyricsTextDecoration: z.string().optional(),
    lyricsStrokeWidth: z.number().optional(),
    lyricsStrokeColor: z.string().optional(),
    lyricsFontVariantCaps: z.string().optional(),
    lyricsFontVariantNumeric: z.string().optional(),
    lyricsFontVariantLigatures: z.string().optional(),
    lyricsFontVariantAlternates: z.string().optional(),
    scaleNotes: z
      .array(z.enum(ScaleNote).nullable())
      .describe(
        'Read-only calculated physical pitches in neume order, including octave. A multi-note neume has multiple entries. Null entries indicate pitches outside the supported range.',
      ),
    scaleNotesVirtual: z
      .array(z.enum(ScaleNote).nullable())
      .describe(
        'Read-only calculated virtual pitches in neume order, including octave, using the active fthora shift. Null entries indicate pitches outside the supported range.',
      ),
    quantitativeNeume: z
      .enum(Neumes.QuantitativeNeume)
      .describe(
        'Compound mark targets: get_element_catalog includeNeumeComponents:true. Roles follow the application mapping, not the order of names in this enum.',
      ),
    acceptsLyrics: z.enum(AcceptsLyricsOption),
    measureNumber: z
      .enum([...Object.values(Neumes.MeasureNumber), Neumes.COUNTED_NUMBER])
      .optional()
      .describe(
        'Beat count. With page setup barStylePreset SimonosPetras it starts a measure of that many beats here, and Neanes adds its bars. Removing this note moves it to the next note. With Karas use Counted, which draws the beats of the measure the note starts in; any other value is stored as Counted. While barAutomaticNumbers is not Off, stored numbers are not drawn and only null can be set. With the None preset it is drawn as typed.',
      ),
    measureNumberOffsetX: z.number().optional(),
    measureNumberOffsetY: z.number().optional(),
    noteIndicator: z.boolean(),
    noteIndicatorOffsetX: z.number().optional(),
    noteIndicatorOffsetY: z.number().optional(),
    ison: z.enum(Neumes.Ison).optional(),
    isonOffsetX: z.number().optional(),
    isonOffsetY: z.number().optional(),
    accidental: z
      .enum(Neumes.Accidental)
      .optional()
      .describe(
        'Primary component mark; use unsuffixed enum values. Resolve targets with get_element_catalog includeNeumeComponents:true.',
      ),
    accidentalOffsetX: z.number().optional(),
    accidentalOffsetY: z.number().optional(),
    secondaryAccidental: z
      .enum(Neumes.Accidental)
      .optional()
      .describe(
        'Secondary component mark; use Secondary-suffixed enum values. Resolve targets with get_element_catalog includeNeumeComponents:true.',
      ),
    secondaryAccidentalOffsetX: z
      .number()
      .optional()
      .describe(
        'CSS-pixel adjustment of secondaryAccidental; does not select a component.',
      ),
    secondaryAccidentalOffsetY: z
      .number()
      .optional()
      .describe(
        'CSS-pixel adjustment of secondaryAccidental; does not select a component.',
      ),
    tertiaryAccidental: z
      .enum(Neumes.Accidental)
      .optional()
      .describe(
        'Tertiary component mark; use Tertiary-suffixed enum values. Resolve targets with get_element_catalog includeNeumeComponents:true.',
      ),
    tertiaryAccidentalOffsetX: z
      .number()
      .optional()
      .describe(
        'CSS-pixel adjustment of tertiaryAccidental; does not select a component.',
      ),
    tertiaryAccidentalOffsetY: z
      .number()
      .optional()
      .describe(
        'CSS-pixel adjustment of tertiaryAccidental; does not select a component.',
      ),
    fthora: z
      .enum(Neumes.Fthora)
      .optional()
      .describe(
        'Primary component mark; use unsuffixed enum values. Resolve targets with get_element_catalog includeNeumeComponents:true.',
      ),
    fthoraOffsetX: z.number().optional(),
    fthoraOffsetY: z.number().optional(),
    secondaryFthora: z
      .enum(Neumes.Fthora)
      .optional()
      .describe(
        'Secondary component mark; use Secondary-suffixed enum values. Resolve targets with get_element_catalog includeNeumeComponents:true.',
      ),
    secondaryFthoraOffsetX: z
      .number()
      .optional()
      .describe(
        'CSS-pixel adjustment of secondaryFthora; does not select a component.',
      ),
    secondaryFthoraOffsetY: z
      .number()
      .optional()
      .describe(
        'CSS-pixel adjustment of secondaryFthora; does not select a component.',
      ),
    tertiaryFthora: z
      .enum(Neumes.Fthora)
      .optional()
      .describe(
        'Tertiary component mark; use Tertiary-suffixed enum values. Resolve targets with get_element_catalog includeNeumeComponents:true.',
      ),
    tertiaryFthoraOffsetX: z
      .number()
      .optional()
      .describe(
        'CSS-pixel adjustment of tertiaryFthora; does not select a component.',
      ),
    tertiaryFthoraOffsetY: z
      .number()
      .optional()
      .describe(
        'CSS-pixel adjustment of tertiaryFthora; does not select a component.',
      ),
    chromaticFthoraNote: z
      .enum(ScaleNote)
      .optional()
      .describe(
        'Primary component chromatic interpretation; pairs with fthora. Resolve targets with get_element_catalog includeNeumeComponents:true.',
      ),
    secondaryChromaticFthoraNote: z
      .enum(ScaleNote)
      .optional()
      .describe(
        'Secondary component chromatic interpretation; pairs with secondaryFthora. Resolve targets with get_element_catalog includeNeumeComponents:true.',
      ),
    tertiaryChromaticFthoraNote: z
      .enum(ScaleNote)
      .optional()
      .describe(
        'Tertiary component chromatic interpretation; pairs with tertiaryFthora. Resolve targets with get_element_catalog includeNeumeComponents:true.',
      ),
    gorgonNeume: z
      .enum(Neumes.GorgonNeume)
      .optional()
      .describe(
        'Primary component mark; use unsuffixed enum values. Resolve targets with get_element_catalog includeNeumeComponents:true.',
      ),
    gorgonNeumeOffsetX: z.number().optional(),
    gorgonNeumeOffsetY: z.number().optional(),
    secondaryGorgonNeume: z
      .enum(Neumes.GorgonNeume)
      .optional()
      .describe(
        'Secondary component mark; use Secondary-suffixed enum values. Resolve targets with get_element_catalog includeNeumeComponents:true.',
      ),
    secondaryGorgonNeumeOffsetX: z
      .number()
      .optional()
      .describe(
        'CSS-pixel adjustment of secondaryGorgonNeume; does not select a component.',
      ),
    secondaryGorgonNeumeOffsetY: z
      .number()
      .optional()
      .describe(
        'CSS-pixel adjustment of secondaryGorgonNeume; does not select a component.',
      ),
    koronis: z.boolean(),
    koronisOffsetX: z.number().optional(),
    koronisOffsetY: z.number().optional(),
    stavros: z.boolean(),
    stavrosOffsetX: z.number().optional(),
    stavrosOffsetY: z.number().optional(),
    tie: z.enum(Neumes.Tie).optional(),
    tieOffsetX: z.number().optional(),
    tieOffsetY: z.number().optional(),
    timeNeume: z.enum(Neumes.TimeNeume).optional(),
    timeNeumeOffsetX: z.number().optional(),
    timeNeumeOffsetY: z.number().optional(),
    vocalExpressionNeume: z.enum(Neumes.VocalExpressionNeume).optional(),
    vocalExpressionNeumeOffsetX: z.number().optional(),
    vocalExpressionNeumeOffsetY: z.number().optional(),
    vareia: z.boolean(),
    vareiaOffsetX: z.number().optional(),
    vareiaOffsetY: z.number().optional(),
    spaceAfter: z.number(),
    keepWithNext: z.boolean(),
    ignoreAttractions: z.boolean(),
  }),
  [ElementType.Martyria]: z.strictObject({
    footnoteId: z.string().uuid().optional(),
    footnoteNumber: z.number().int().positive().optional(),
    footnoteMarker: z.string().optional(),
    ...footnotePosition,
    ...breaks,
    ...barAfterProperties,
    auto: z
      .boolean()
      .describe(
        'True derives note and scale from preceding music. Set false to assign note and scale manually; rootSign is still recomputed by layout.',
      ),
    note: z
      .enum(Neumes.Note)
      .describe(
        'Martyria pitch; derived from preceding music when auto:true. Set auto:false for a manual pitch.',
      ),
    rootSign: z
      .enum(Neumes.RootSign)
      .describe(
        'Layout-computed root sign, including rootSignOverride. Use rootSignOverride for a persistent display override.',
      ),
    rootSignOverride: z
      .enum(Neumes.RootSign)
      .optional()
      .describe(
        'Override the displayed root sign without changing pitch or scale. Null clears the override and restores calculation.',
      ),
    scale: z
      .enum(Scale)
      .describe(
        'Martyria scale; derived from preceding music when auto:true. Set auto:false for a manual scale.',
      ),
    alignRight: z
      .boolean()
      .describe(
        'Place at the end of the line. Changing this clears quantitativeNeume unless the same patch explicitly supplies it; an unchanged value preserves it.',
      ),
    fthora: z.enum(Neumes.Fthora).optional(),
    chromaticFthoraNote: z.enum(ScaleNote).optional(),
    quantitativeNeume: z
      .enum(Neumes.QuantitativeNeume)
      .optional()
      .describe(
        'Attached neume, active when alignRight:true; changes the pitch for subsequent music. When changing alignment, explicitly supply this field to retain or replace it.',
      ),
    quantitativeNeumeFthora: z.enum(Neumes.Fthora).optional(),
    quantitativeNeumeChromaticFthoraNote: z.enum(ScaleNote).optional(),
    tempo: z.enum(Neumes.TempoSign).optional(),
    bpm: z.number(),
    tempoLeft: z.enum(Neumes.TempoSign).optional(),
    tempoRight: z.enum(Neumes.TempoSign).optional(),
    spaceAfter: z.number(),
    verticalOffset: z.number(),
  }),
  [ElementType.Tempo]: z.strictObject({
    ...breaks,
    ...barAfterProperties,
    neume: z.enum(Neumes.TempoSign),
    bpm: z.number(),
    spaceAfter: z.number(),
  }),
  [ElementType.TextBox]: z.strictObject({
    ...breaks,
    ...barAfterProperties,
    paragraphStyleId: z.string(),
    alignment: z.enum(TextBoxAlignment).optional(),
    color: z.string().optional(),
    content: plainTextContent,
    contentBottom: plainTextContent,
    contentLeft: plainTextContent,
    contentCenter: plainTextContent,
    contentRight: plainTextContent,
    fontSize: z.number().optional(),
    fontFamily: z.string().optional(),
    strokeWidth: z.number().optional(),
    strokeColor: z.string().optional(),
    customWidth: z.number().optional(),
    customHeight: z.number().optional(),
    fillWidth: z.boolean(),
    marginTop: z.number(),
    marginBottom: z.number(),
    inline: z.boolean(),
    fontStyle: z.string().optional(),
    underline: z.boolean().optional(),
    lineHeight: lineHeightSchema,
    fontVariantCaps: z.string().optional(),
    fontVariantNumeric: z.string().optional(),
    fontVariantLigatures: z.string().optional(),
    fontVariantAlternates: z.string().optional(),
    multipanel: z.boolean(),
    runningMarkerRole: z.enum(['chapter', 'section']).optional(),
    runningMarkerText: z.string().optional(),
    height: z.number(),
  }),
  [ElementType.RichTextBox]: z.strictObject({
    embeddedMode: z
      .number()
      .optional()
      .describe(
        'Mode of the final embedded initial martyria when it controls the following music. Omitted if absent or the box enables Mode Change Override.',
      ),
    embeddedModeKeys: z
      .array(
        z.strictObject({
          contentKey: z.enum(RICH_TEXT_BOX_CONTENT_KEYS),
          index: z.number().int().nonnegative(),
          templateId: z.number().nullable(),
          mode: z.number(),
          scale: z.enum(Scale),
          scaleNote: z.enum(ScaleNote),
          initialMartyriaStyleId: z.string().nullable(),
          fontSize: z.number().nullable(),
          lineHeight: lineHeightSchema,
          color: z.string().nullable(),
          strokeWidth: z.number().nullable(),
        }),
      )
      .optional()
      .describe(
        'Embedded initial martyriae in active panel order. The zero-based index is within contentKey and is used by edit_rich_text_mode_key. A null style or typography value inherits, except lineHeight, which inherits when omitted.',
      ),
    // Plain strings keep the complete catalog within its budget.
    embeddedMusicSigns: z
      .array(
        z.strictObject({
          contentKey: z.enum(RICH_TEXT_BOX_CONTENT_KEYS),
          index: z.number().int().nonnegative(),
          signType: z.enum(['martyria', 'tempo']),
          neume: z.string().optional(),
          auto: z.boolean().optional(),
          note: z.string().optional(),
          scale: z.string().optional(),
          rootSign: z.string().optional(),
          rootSignOverride: z.string().optional(),
          fthora: z.string().optional(),
          chromaticFthoraNote: z.string().optional(),
          quantitativeNeume: z.string().optional(),
          quantitativeNeumeFthora: z.string().optional(),
          quantitativeNeumeChromaticFthoraNote: z.string().optional(),
          tempoLeft: z.string().optional(),
          tempo: z.string().optional(),
          tempoRight: z.string().optional(),
          bpm: z.number().optional(),
          size: z.union([z.number(), z.literal('text')]).optional(),
          lineHeight: z.number().nullable().optional(),
        }),
      )
      .optional()
      .describe(
        'Embedded martyriae and tempos in active panel order, with the values of Martyria and Tempo elements. They affect the music like score elements. The zero-based index is within contentKey and is used by edit_rich_text_music_sign. note, scale and rootSign are what the martyria shows, derived from preceding music when auto:true and omitted when no note fits it. Omitted size is the page setup neume size; "text" matches the surrounding text. Omitted lineHeight is 2; null is normal.',
      ),
    footnoteReferences: z
      .array(
        z.strictObject({
          footnoteId: z.string().uuid(),
          contentKey: z.enum([
            'content',
            'contentBottom',
            'contentLeft',
            'contentCenter',
            'contentRight',
          ]),
        }),
      )
      .min(1)
      .optional()
      .describe(
        'Read-only references in active panel and source order, without HTML. Omitted when none. Use footnoteId as the footnote collection selector.',
      ),
    ...breaks,
    ...barAfterProperties,
    content: richTextContent,
    contentBottom: richTextContent,
    contentLeft: richTextContent,
    contentRight: richTextContent,
    contentCenter: richTextContent,
    languageCode: z.string().optional(),
    textDirection: z.enum(['ltr', 'rtl']).optional(),
    multipanel: z.boolean(),
    inline: z.boolean(),
    scrollable: z
      .boolean()
      .describe(
        'Enables scrolling in main-score rich-text boxes. Footnote bodies always expand to their natural height.',
      ),
    centerOnPage: z.boolean(),
    height: z.number(),
    customWidth: z.number().optional(),
    marginBottom: z.number(),
    marginTop: z.number(),
    offsetYBottom: z.number(),
    offsetYTop: z.number(),
    modeChange: z
      .boolean()
      .describe(
        'When true, use modeChange* fields for subsequent music. Otherwise the final embedded initial martyria, if present, sets the musical context.',
      ),
    modeChangePhysicalNote: z
      .enum(ScaleNote)
      .describe(
        'Starting physical pitch, including octave, for subsequent music when modeChange:true.',
      ),
    modeChangeScale: z
      .enum(Scale)
      .describe('Scale for subsequent music when modeChange:true.'),
    modeChangeVirtualNote: z
      .enum(ScaleNote)
      .optional()
      .describe(
        'Virtual pitch corresponding to modeChangePhysicalNote; establishes the scale shift when modeChange:true. Unset means no shift. Null clears it.',
      ),
    modeChangeIgnoreAttractions: z
      .boolean()
      .describe(
        'Disable automatic pitch attractions in the new musical context when modeChange:true.',
      ),
    modeChangePermanentEnharmonicZo: z
      .boolean()
      .describe(
        'Enable permanent enharmonic Zo in the new musical context when modeChange:true.',
      ),
    modeChangeBpm: z
      .number()
      .describe(
        'Playback tempo in beats per minute for subsequent music when modeChange:true.',
      ),
    runningMarkerRole: z.enum(['chapter', 'section']).optional(),
    runningMarkerText: z.string().optional(),
  }),
  [ElementType.DropCap]: z.strictObject({
    ...breaks,
    ...barAfterProperties,
    paragraphStyleId: z.string(),
    color: z.string().optional(),
    content: z.string().describe(dropCapLyricsDescription),
    fontSize: z.number().optional(),
    fontFamily: z.string().optional(),
    fontStyle: z.string().optional(),
    lineHeight: lineHeightSchema,
    strokeWidth: z.number().optional(),
    strokeColor: z.string().optional(),
    fontVariantCaps: z.string().optional(),
    fontVariantNumeric: z.string().optional(),
    fontVariantLigatures: z.string().optional(),
    fontVariantAlternates: z.string().optional(),
    customWidth: z.number().optional(),
    lineSpan: z.number(),
  }),
  [ElementType.ModeKey]: z.strictObject({
    ...breaks,
    ...barAfterProperties,
    alignment: z.enum(TextBoxAlignment),
    color: z.string().optional(),
    templateId: z.number().optional(),
    mode: z.number(),
    scale: z.enum(Scale),
    scaleNote: z.enum(ScaleNote),
    fthora: z.enum(Neumes.Fthora).optional(),
    martyria: z.enum(Neumes.ModeSign),
    fthoraAboveNote: z.enum(Neumes.Fthora).optional(),
    fthoraAboveNote2: z.enum(Neumes.Fthora).optional(),
    fthoraAboveQuantitativeNeumeRight: z.enum(Neumes.Fthora).optional(),
    note: z.enum(Neumes.ModeSign).optional(),
    note2: z.enum(Neumes.ModeSign).optional(),
    quantitativeNeumeAboveNote: z.enum(Neumes.ModeSign).optional(),
    quantitativeNeumeAboveNote2: z.enum(Neumes.ModeSign).optional(),
    quantitativeNeumeRight: z.enum(Neumes.QuantitativeNeume).optional(),
    timeNeumeAboveQuantitativeNeumeRight: z.enum(Neumes.TimeNeume).optional(),
    quantitativeNeumeRight2: z.enum(Neumes.QuantitativeNeume).optional(),
    gorgonAboveQuantitativeNeumeRight2: z.enum(Neumes.GorgonNeume).optional(),
    fontSize: z.number().optional(),
    lineHeight: lineHeightSchema,
    strokeWidth: z.number().optional(),
    marginBottom: z.number(),
    marginTop: z.number(),
    initialMartyriaStyleId: z
      .string()
      .optional()
      .describe(
        'ID from get_initial_martyria_styles. Omitted on read when following the score default. On edit, null or reset restores the default.',
      ),
    modeKeyLine: modeKeyLineSchema.optional(),
    ignoreAttractions: z.boolean(),
    permanentEnharmonicZo: z.boolean(),
    showAmbitus: z.boolean(),
    tempo: z.enum(Neumes.TempoSign).optional(),
    tempoAlignRight: z.boolean(),
    bpm: z.number(),
    height: z.number(),
    ambitusLowNote: z.enum(Neumes.Note),
    ambitusLowRootSign: z.enum(Neumes.RootSign),
    ambitusHighNote: z.enum(Neumes.Note),
    ambitusHighRootSign: z.enum(Neumes.RootSign),
  }),
  [ElementType.ImageBox]: z.strictObject({
    ...breaks,
    ...barAfterProperties,
    imageHeight: z.number(),
    imageWidth: z.number(),
    inline: z.boolean(),
    lockAspectRatio: z.boolean(),
    alignment: z.enum(TextBoxAlignment).optional(),
  }),
  [ElementType.Annotation]: z.strictObject({
    ...breaks,
    text: annotationContent,
    x: z.number(),
    y: z.number(),
    languageCode: z.string().optional(),
    textDirection: z.enum(['ltr', 'rtl']).optional(),
  }),
  [ElementType.AlternateLine]: z.strictObject({
    ...breaks,
    x: z.number(),
    y: z.number(),
  }),
} as const;
