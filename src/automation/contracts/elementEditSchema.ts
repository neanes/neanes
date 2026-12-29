import { z } from 'zod';

import { MODE_KEY_MODEL_ATTRIBUTES } from '@/ckeditor-plugins/insertmodekey/modekeydata';
import { ElementType, RICH_TEXT_BOX_CONTENT_KEYS } from '@/models/Element';
import { normalizeFootnoteMarker } from '@/services/FootnoteMarker';

import { paragraphStyleOverridesSchema } from '../../services/documents/paragraphStyleSchema';
import { headerFooterVariants } from '../documents/elementDiscovery';
import { startBarSchema } from './barProperties';
import { elementPropertySchemas } from './elementPropertySchemas';
import {
  literalLyricsDescription,
  lyricParserDescription,
} from './lyricSyntax';
import { modeKeyEditIssue } from './modeKeyTemplates';
import { staffCollectionSchema } from './staffCollectionSchema';

const editReferenceSchema = z
  .union([
    z.string().uuid(),
    z.string().regex(/^@[A-Za-z][A-Za-z0-9_-]{0,63}$/),
  ])
  .describe(
    'An elementRef from discovery, or @clientId introduced earlier in this batch.',
  );
const clientId = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,63}$/);
const index = z.number().int().nonnegative();
const editCollectionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('staff') }),
  z.strictObject({
    kind: z.literal('footnote'),
    footnoteId: z.string().uuid(),
  }),
  z.strictObject({
    kind: z.enum(['headers', 'footers']),
    variant: z.enum(headerFooterVariants),
  }),
  z.strictObject({
    kind: z.literal('children'),
    parentRef: editReferenceSchema,
    collection: z.enum(['annotations', 'alternateLines', 'elements']),
  }),
]);

// Inspection fields define the allowed vocabulary, but edits need stricter
// value constraints and explicit nulls to clear nullable live-model fields.
function editPropertySchema(type: ElementType) {
  const shape: Record<string, z.ZodType> = {};
  for (const [key, inspected] of Object.entries(
    elementPropertySchemas[type].shape,
  )) {
    if (
      type === ElementType.RichTextBox &&
      [
        'footnoteReferences',
        'embeddedModeKeys',
        'embeddedMode',
        'embeddedMusicSigns',
      ].includes(key)
    ) {
      continue;
    }
    if (
      [ElementType.Note, ElementType.Martyria].includes(type) &&
      [
        'scaleNotes',
        'scaleNotesVirtual',
        'footnoteId',
        'footnoteNumber',
        'footnoteMarker',
      ].includes(key)
    ) {
      continue;
    }
    let value: z.ZodType = inspected;
    const optional = inspected.isOptional();
    if (optional) {
      value = (inspected as z.ZodOptional<z.ZodType>).unwrap();
    }
    const styleKey = key.startsWith('lyrics')
      ? key.slice(6, 7).toLowerCase() + key.slice(7)
      : key;
    const style =
      paragraphStyleOverridesSchema.shape[
        styleKey as keyof typeof paragraphStyleOverridesSchema.shape
      ];
    if (style && !['alignment', 'textDecoration'].includes(styleKey)) {
      value = style.unwrap();
    }
    if (
      [
        'fthora',
        'accidental',
        'gorgonNeume',
        'secondaryFthora',
        'secondaryAccidental',
        'secondaryGorgonNeume',
        'tertiaryFthora',
        'tertiaryAccidental',
      ].includes(key)
    ) {
      const role = key.startsWith('secondary')
        ? 'Secondary'
        : key.startsWith('tertiary')
          ? 'Tertiary'
          : null;
      const inspectedSchema = inspected as z.ZodOptional<
        z.ZodEnum<Record<string, string>>
      >;
      const choices = inspectedSchema
        .unwrap()
        .options.filter((option) =>
          role === null
            ? !option.endsWith('Secondary') && !option.endsWith('Tertiary')
            : option.endsWith(role),
        );
      value = z.enum(choices as [string, ...string[]]);
    }
    if (key === 'lyricsTextDecoration') {
      value = z.enum(['underline', 'none']);
    }
    if (key.endsWith('ParagraphStyleId') || key === 'paragraphStyleId') {
      value = z.string().min(1);
    }
    if (
      [
        'height',
        'imageHeight',
        'imageWidth',
        'fontSize',
        'lyricsFontSize',
        'customWidth',
        'customHeight',
        'bpm',
        'modeChangeBpm',
      ].includes(key)
    ) {
      value = z.number().positive();
    }
    if (key === 'mode') {
      value = z.number().int().min(1).max(8);
    }
    if (key === 'lineSpan') {
      value = z.number().int().min(1);
    }
    if (key === 'templateId') {
      value = z
        .number()
        .int()
        .nonnegative()
        .describe(
          'Apply a catalog template together with useOptionalDiatonicFthoras. Discover IDs with get_mode_key_templates.',
        );
    }
    if (optional && key !== 'templateId') {
      value = value.nullable();
    }
    if (
      (type === ElementType.Tempo && ['neume', 'bpm'].includes(key)) ||
      ([ElementType.Martyria, ElementType.ModeKey].includes(type) &&
        ['tempo', 'tempoLeft', 'tempoRight', 'bpm'].includes(key))
    ) {
      value = value.describe(
        'On creation/replacement, an omitted bpm defaults from the selected tempo sign using get_element_catalog.tempoBpmDefaults. Explicit bpm overrides that default. Partial updates preserve omitted bpm even when the sign changes.',
      );
    }
    if (
      type === ElementType.Martyria &&
      ['tempo', 'tempoLeft', 'tempoRight'].includes(key)
    ) {
      value = value.describe(
        'Martyria tempo, tempoLeft, and tempoRight are mutually exclusive in the final transaction state. Omitted fields stay unchanged; explicitly clear the other fields with null or reset when switching signs. On creation/replacement omitted bpm defaults from the selected sign using get_element_catalog.tempoBpmDefaults; partial updates preserve omitted bpm.',
      );
    }
    if (key === 'lyrics') {
      value = value.describe(
        'Literal note text; _ and - are stored verbatim. Omitted lyric flags remain unchanged. See shared actions guidance for direct lyric combinations.',
      );
    }
    if (key === 'isMelisma') {
      value = value.describe(
        'Whether the note participates in a lyric extension or hyphenated group.',
      );
    }
    if (key === 'isMelismaStart') {
      value = value.describe(
        'Whether the note starts a lyric extension or hyphenated group.',
      );
    }
    if (key === 'isHyphen') {
      value = value.describe(
        'Whether the lyric group uses hyphens instead of an extension line.',
      );
    }
    if (key === 'acceptsLyrics') {
      value = value.describe(
        'Parser token consumption: Yes consumes syllables/continuations; No skips the note; MelismaOnly continues the preceding syllable without consuming a new one; Default derives behavior from the quantitative neume and preceding tie.',
      );
    }
    if (key === 'modeKeyLine') {
      value = value.describe(
        'Supply the whole line: each generated part exactly once, even one the wording does not print, with text between them that includes the spaces and punctuation, for example [{"kind":"modeName"},{"kind":"text","text":" "},{"kind":"modeSign"},{"kind":"text","text":" "},{"kind":"startingNote"},{"kind":"text","text":" (Hicaz)"}]. Put a space on both sides of an unprinted part; only one is drawn. Null removes all added text.',
      );
    }
    if (
      [
        'fthora',
        'secondaryFthora',
        'tertiaryFthora',
        'quantitativeNeumeFthora',
      ].includes(key)
    ) {
      value = value.describe(
        'On creation or an actual fthora change, an omitted corresponding chromaticFthoraNote uses the UI default. Resending an unchanged fthora preserves its omitted interpretation. Supply the interpretation explicitly to override that default.',
      );
    }
    if (inspected.description && inspected.description !== value.description) {
      value = value.describe(
        [inspected.description, value.description].filter(Boolean).join(' '),
      );
    }
    shape[key] = value.optional();
  }
  if (type === ElementType.ImageBox) {
    shape.imagePath = z
      .string()
      .min(1)
      .optional()
      .describe(
        'Absolute path to a PNG, JPEG, GIF, WebP, SVG, BMP or ICO on the Neanes host. Read and embedded when the edit executes; no image bytes are sent through MCP.',
      );
  }
  if (type === ElementType.ModeKey) {
    shape.useOptionalDiatonicFthoras = z
      .boolean()
      .optional()
      .describe(
        'Operation input, not persisted. Required with templateId. Adds optional diatonic fthoras when supported; false preserves built-in fthoras. Does not change page setup.',
      );
  }
  return z.strictObject(shape);
}
export const elementEditPropertySchemas = Object.fromEntries(
  Object.values(ElementType).map((type) => [type, editPropertySchema(type)]),
) as Record<ElementType, z.ZodObject<Record<string, z.ZodType>>>;

const propertyValues = z
  .record(
    z.string(),
    z.union([
      z.string(),
      z.number(),
      z.boolean(),
      z.null(),
      z.array(z.unknown()),
    ]),
  )
  .default({})
  .describe(
    'Typed property values are fully validated for elementType at runtime. Query get_element_catalog with elementTypes/properties for permitted names and constraints. Direct lyrics are literal; omitted lyric flags remain unchanged.',
  );

function validateProperties(
  type: ElementType,
  values: Record<string, unknown>,
  ctx: z.RefinementCtx,
  creating = false,
  reset: string[] = [],
) {
  if (type === ElementType.ImageBox && creating && !values.imagePath) {
    ctx.addIssue({
      code: 'custom',
      path: ['properties', 'imagePath'],
      message: 'Image creation requires imagePath.',
    });
  }
  if (type === ElementType.ModeKey) {
    const issue = modeKeyEditIssue(values, creating, reset);
    if (issue) {
      ctx.addIssue({ code: 'custom', path: ['properties'], message: issue });
    }
  }
  const result = elementEditPropertySchemas[type].safeParse(values);
  if (result.success) {
    // Keep normalization at the boundary so planners can use validated values.
    Object.assign(values, result.data);
  } else {
    for (const issue of result.error.issues) {
      ctx.addIssue({ ...issue, path: ['properties', ...issue.path] });
    }
  }
}
// Keep full type-specific validation without expanding every element/property
// enum into the tools/list prompt. Detailed schemas are available on demand.
const elementDefinitionSchema = z
  .strictObject({
    elementType: z.enum(ElementType),
    properties: propertyValues,
    clientId: clientId.optional(),
  })
  .superRefine((element, ctx) =>
    validateProperties(element.elementType, element.properties, ctx, true),
  );
const embeddedModeKeyFields = new Set<string>([
  ...MODE_KEY_MODEL_ATTRIBUTES.filter((key) => key !== 'fontColor'),
  'color',
  'useOptionalDiatonicFthoras',
]);
const embeddedModeKeyChange = z
  .discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('insert'),
      htmlOffset: index.describe(
        'UTF-16 offset in the exact stored HTML inside a paragraph.',
      ),
      properties: propertyValues,
    }),
    z.strictObject({
      kind: z.literal('update'),
      index,
      properties: propertyValues,
      reset: z.array(z.string()).default([]),
    }),
    z.strictObject({ kind: z.literal('remove'), index }),
  ])
  .superRefine((change, ctx) => {
    if (change.kind === 'remove') {
      return;
    }
    const reset = change.kind === 'update' ? change.reset : [];
    if (
      [...Object.keys(change.properties), ...reset].some(
        (key) => !embeddedModeKeyFields.has(key),
      )
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Property applies only to standalone mode keys or is unknown.',
      });
    }
    validateProperties(
      ElementType.ModeKey,
      change.properties,
      ctx,
      change.kind === 'insert',
      reset,
    );
  });

const musicSignStyleShape = {
  size: z
    .union([z.number().positive(), z.literal('text')])
    .nullable()
    .optional(),
  lineHeight: z.number().positive().nullable().optional(),
};
const musicSignSchemas = {
  martyria: elementEditPropertySchemas[ElementType.Martyria]
    .pick({
      auto: true,
      note: true,
      scale: true,
      rootSignOverride: true,
      fthora: true,
      chromaticFthoraNote: true,
      quantitativeNeume: true,
      quantitativeNeumeFthora: true,
      quantitativeNeumeChromaticFthoraNote: true,
      tempoLeft: true,
      tempo: true,
      tempoRight: true,
      bpm: true,
    })
    .extend(musicSignStyleShape),
  tempo: elementEditPropertySchemas[ElementType.Tempo]
    .pick({ neume: true, bpm: true })
    .extend(musicSignStyleShape),
};
const musicSignType = z.enum(['martyria', 'tempo']);
const musicSignChange = z
  .discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('insert'),
      signType: musicSignType,
      htmlOffset: index.describe(
        'UTF-16 offset in the exact stored HTML inside a paragraph.',
      ),
      properties: propertyValues,
    }),
    z.strictObject({
      kind: z.literal('update'),
      signType: musicSignType,
      index,
      properties: propertyValues,
      reset: z.array(z.string()).default([]),
    }),
    z.strictObject({ kind: z.literal('remove'), index }),
  ])
  .superRefine((change, ctx) => {
    if (change.kind === 'remove') {
      return;
    }
    const schema = musicSignSchemas[change.signType];
    for (const issue of schema.safeParse(change.properties).error?.issues ??
      []) {
      ctx.addIssue({ ...issue, path: ['properties', ...issue.path] });
    }
    if (
      change.kind === 'update' &&
      change.reset.some((key) => !Object.hasOwn(schema.shape, key))
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['reset'],
        message: `Unknown property of an embedded ${change.signType}.`,
      });
    }
  });

const elementEditActionSchema = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('edit_rich_text_mode_key'),
    elementRef: editReferenceSchema,
    contentKey: z.enum(RICH_TEXT_BOX_CONTENT_KEYS),
    change: embeddedModeKeyChange,
  }),
  z.strictObject({
    action: z.literal('edit_rich_text_music_sign'),
    elementRef: editReferenceSchema,
    contentKey: z.enum(RICH_TEXT_BOX_CONTENT_KEYS),
    change: musicSignChange,
  }),
  z.strictObject({
    action: z.literal('update_footnote'),
    footnoteId: z.string().uuid(),
    marker: z
      .string()
      .nullable()
      .refine((value) => {
        try {
          normalizeFootnoteMarker(value);
          return true;
        } catch {
          return false;
        }
      }, 'Footnote markers require 1-16 characters without control characters.')
      .describe(
        'Null uses automatic numbering. A custom marker does not consume an automatic number.',
      ),
  }),
  z.strictObject({
    action: z.literal('insert_footnote'),
    elementRef: editReferenceSchema,
    contentKey: z
      .enum([
        'content',
        'contentBottom',
        'contentLeft',
        'contentCenter',
        'contentRight',
      ])
      .optional(),
    htmlOffset: z
      .number()
      .int()
      .nonnegative()
      .optional()
      .describe(
        'RichTextBox only: UTF-16 offset in stored HTML, within paragraph text or just after its opening tag.',
      ),
    elements: z.array(elementDefinitionSchema).max(1000).default([]),
  }),
  z.strictObject({
    action: z.literal('remove_footnote'),
    elementRef: editReferenceSchema,
  }),
  z.strictObject({
    action: z.literal('insert'),
    collection: editCollectionSchema.default({ kind: 'staff' }),
    index: index.optional(),
    elements: z.array(elementDefinitionSchema).min(1).max(1000),
  }),
  z
    .strictObject({
      action: z.literal('update'),
      elementRef: editReferenceSchema,
      elementType: z.enum(ElementType),
      properties: propertyValues,
      reset: z.array(z.string()).default([]),
    })
    .superRefine((element, ctx) =>
      validateProperties(
        element.elementType,
        element.properties,
        ctx,
        false,
        element.reset,
      ),
    ),
  z.strictObject({
    action: z.literal('replace'),
    elementRef: editReferenceSchema,
    element: elementDefinitionSchema,
  }),
  z.strictObject({
    action: z.literal('remove'),
    elementRef: editReferenceSchema,
  }),
  z.strictObject({
    action: z.literal('remove_range'),
    collection: editCollectionSchema.default({ kind: 'staff' }),
    start: index,
    end: index,
  }),
  z.strictObject({
    action: z.literal('set_start_bar'),
    collection: editCollectionSchema.default({ kind: 'staff' }),
    bar: startBarSchema
      .nullable()
      .describe(
        'Bar before the first Note or Martyria; null removes it. Subdivision needs the Manual style or every stretch a measure.',
      ),
  }),
  z.strictObject({
    action: z.literal('set_staff_lyrics'),
    collection: staffCollectionSchema.default({ kind: 'staff' }),
    text: z
      .string()
      .describe(
        'Complete main-staff or footnote lyrics parsed using the shared actions syntax. With locked=true, text stays authoritative for later structural edits and may retain excess input for future notes; direct lyric edits in that staff are rejected. With locked=false, staff text is derived from element lyrics during settlement.',
      ),
    locked: z.boolean(),
  }),
  z.strictObject({
    action: z.literal('assign_lyrics'),
    collection: editCollectionSchema.default({ kind: 'staff' }),
    start: index.default(0),
    end: index.optional(),
    text: z
      .string()
      .describe(
        'Lyrics parsed into collection[start,end) using the shared actions syntax; end defaults to collection size. Locked lyrics in the selected staff reject assignment with LYRICS_LOCKED; alternate lines remain editable. Include complete tied, melismatic, or hyphenated groups: cutting a group or leaving unconsumed input (including nonempty text for an empty range) raises INVALID_ELEMENT_RANGE. Expand the range or shorten the input; use direct note lyrics and flags for partial groups.',
      ),
  }),
]);
export const elementEditBatchSchema = z
  .array(elementEditActionSchema)
  .min(1)
  .max(1000)
  .describe(
    'Shared parser guidance for set_staff_lyrics.text and assign_lyrics.text: ' +
      lyricParserDescription +
      ' Direct lyric properties: ' +
      literalLyricsDescription,
  );
export type ElementDefinition = z.infer<typeof elementDefinitionSchema>;
export type ElementEditBatch = z.infer<typeof elementEditBatchSchema>;
