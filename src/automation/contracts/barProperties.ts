import { z } from 'zod';

import type { Bar } from '@/models/Bar';
import { BarRole } from '@/models/Bar';
import { measureBarAboveToLeft } from '@/models/NeumeReplacements';
import { MeasureBar } from '@/models/Neumes';

// Bars (barlines v2) are boundaries stored on the element they follow
// (barAfter) or at the split point inside a neume (barInside). The API
// exposes each as flat scalar fields, like other signs and their offsets.

export const barSlots = ['barAfter', 'barInside'] as const;
export type BarSlot = (typeof barSlots)[number];

export const barFields = [
  'Role',
  'Glyph',
  'StartsMeasure',
  'StartOnly',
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
        `A bar ${where}. MeasureEdge ends a measure; Subdivision (theseos) splits one. Null removes the bar with its overrides.`,
      ),
    [`${slot}Glyph`]: z
      .enum(inlineGlyphs)
      .optional()
      .describe(
        'Overrides the bar style glyph; null clears it. Set only when barStylePreset is None: theseos for Subdivision, others for MeasureEdge.',
      ),
    [`${slot}StartsMeasure`]: z
      .boolean()
      .optional()
      .describe(
        'NotPrinted or barUnbarredStretch Unmarked: a measure starts here.',
      ),
    [`${slot}StartOnly`]: z
      .boolean()
      .optional()
      .describe('Hidden when bars are only at the end.'),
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
      if (barFields.includes(field)) {
        return { slot, field };
      }
    }
  }
  return null;
}
