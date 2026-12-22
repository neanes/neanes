import { z } from 'zod';

import type { Bar } from '@/models/Bar';
import { BarRole } from '@/models/Bar';
import { measureBarAboveToLeft } from '@/models/NeumeReplacements';
import { MeasureBar } from '@/models/Neumes';

// Bars (barlines v2) are boundaries stored on the element they follow
// (barAfter) or at the split point inside a neume (barInside). The API
// exposes each as flat scalar fields, like other signs and their offsets.

export const barSlots = ['barAfter', 'barInside'] as const;
type BarSlot = (typeof barSlots)[number];

export const barFields = [
  'Role',
  'Glyph',
  'StartsMeasure',
  'StartOnly',
  'OnMartyria',
  'OffsetX',
  'OffsetY',
] as const;
export type BarField = (typeof barFields)[number];

/** The Bar key each flat field reads and writes. */
export const barFieldKeys = {
  Role: 'role',
  Glyph: 'glyph',
  StartsMeasure: 'startsMeasure',
  StartOnly: 'startOnly',
  OnMartyria: 'onMartyria',
  OffsetX: 'offsetX',
  OffsetY: 'offsetY',
} as const satisfies Record<BarField, keyof Bar>;

// Overrides are stored in the inline form; layout picks the form above a
// neume or martyria.
const inlineGlyphs = Object.values(MeasureBar).filter(
  (glyph) => !measureBarAboveToLeft.has(glyph),
) as [MeasureBar, ...MeasureBar[]];

function barShape(slot: BarSlot) {
  const where =
    slot === 'barAfter'
      ? 'after this element'
      : "at this neume's split point (only neumes such as Running Elaphron that have one)";
  return {
    [`${slot}Role`]: z
      .enum(BarRole)
      .optional()
      .describe(
        `Bar ${where}. Subdivision needs Bars Only or every stretch a measure. Null removes the bar.`,
      ),
    [`${slot}Glyph`]: z
      .enum(inlineGlyphs)
      .optional()
      .describe(
        'Required when barStylePreset is None, else not allowed. Theseos for Subdivision, others for MeasureEdge.',
      ),
    [`${slot}StartsMeasure`]: z
      .boolean()
      .optional()
      .describe('NotPrinted or SimonosPetras: a measure starts here.'),
    [`${slot}StartOnly`]: z
      .boolean()
      .optional()
      .describe('Hidden with bars only at the end.'),
    ...(slot === 'barAfter' && {
      barAfterOnMartyria: z
        .boolean()
        .optional()
        .describe('On the next martyria.'),
    }),
    [`${slot}OffsetX`]: z.number().optional(),
    [`${slot}OffsetY`]: z.number().optional(),
  };
}

// The bar before the first element of a staff or alternate line, which no
// element holds (see Staff.startBar).
export const startBarSchema = z.strictObject({
  role: z.enum(BarRole),
  glyph: z.enum(inlineGlyphs).nullable().default(null),
  startsMeasure: z.boolean().default(false),
  startOnly: z.boolean().default(false),
  onMartyria: z.boolean().default(false),
  offsetX: z.number().nullable().default(null),
  offsetY: z.number().nullable().default(null),
});

export const barAfterProperties = barShape('barAfter');
export const barInsideProperties = barShape('barInside');

export function parseBarPropertyKey(
  key: string,
): { slot: BarSlot; field: BarField } | null {
  for (const slot of barSlots) {
    if (key.startsWith(slot)) {
      const field = key.slice(slot.length) as BarField;
      // A bar inside a neume is not beside a martyria.
      if (
        barFields.includes(field) &&
        !(slot === 'barInside' && field === 'OnMartyria')
      ) {
        return { slot, field };
      }
    }
  }
  return null;
}
