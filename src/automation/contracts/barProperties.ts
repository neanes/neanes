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
  'Hidden',
  'OffsetX',
  'OffsetY',
] as const;
export type BarField = (typeof barFields)[number];

/** The Bar key each flat field reads and writes. */
export const barFieldKeys = {
  Role: 'role',
  Glyph: 'glyph',
  Hidden: 'hidden',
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
        `A bar ${where}. MeasureEdge ends a measure; Subdivision (theseos) splits one. Null removes the bar with its overrides. Measures, beat counts and glyphs derive from bars and the page setup bar style.`,
      ),
    [`${slot}Glyph`]: z
      .enum(inlineGlyphs)
      .optional()
      .describe(
        'A glyph saved in an older score that the bar style would not draw; unset draws the bar style glyph. Edits can only clear it (null), not set it, and it clears itself once the style draws the same glyph.',
      ),
    [`${slot}Hidden`]: z
      .boolean()
      .optional()
      .describe('A hidden bar still divides measures but is not drawn.'),
    [`${slot}OffsetX`]: z.number().optional(),
    [`${slot}OffsetY`]: z.number().optional(),
  };
}

export const barAfterProperties = barShape('barAfter');
export const barInsideProperties = barShape('barInside');

/** Fields an edit can only clear (null): glyphs are never chosen. */
export const clearOnlyBarKeys: ReadonlySet<string> = new Set(
  barSlots.map((slot) => `${slot}Glyph`),
);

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
