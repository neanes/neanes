import type { BarField } from '@/automation/contracts/barProperties';
import { barFields, barSlots } from '@/automation/contracts/barProperties';
import type { Bar, BarRole } from '@/models/Bar';
import { createBar } from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import type { MeasureBar } from '@/models/Neumes';
import {
  applyBarChanges,
  getBarChangesForRemoval,
} from '@/services/BarEditing';
import type { MeasureNumberStyle } from '@/services/MeasureNumbers';
import { getMeasureNumberMovesForRemoval } from '@/services/MeasureNumbers';

function withField(bar: Bar, field: BarField, value: unknown): Bar {
  // Null (or a reset) restores the field's default.
  switch (field) {
    case 'Glyph':
      return { ...bar, glyph: (value ?? null) as MeasureBar | null };
    case 'Hidden':
      return { ...bar, hidden: (value ?? false) as boolean };
    case 'OffsetX':
      return { ...bar, offsetX: (value ?? null) as number | null };
    case 'OffsetY':
      return { ...bar, offsetY: (value ?? null) as number | null };
    case 'Role':
      return bar;
  }
}

/**
 * Applies the flat bar fields of a property update (see barProperties) to
 * the element's Bar values and removes them from `update`. A Role of null
 * removes the bar; a different role keeps the offsets and drops the glyph
 * override, which belongs to the old role (as in the editor). Other fields
 * need an existing bar or a Role in the same update.
 */
export function applyBarProperties(
  element: ScoreElement,
  update: Record<string, unknown>,
) {
  for (const slot of barSlots) {
    const keys = barFields.filter((field) =>
      Object.hasOwn(update, slot + field),
    );
    if (keys.length === 0) {
      continue;
    }

    let bar = (Reflect.get(element, slot) as Bar | null | undefined) ?? null;
    if (keys.includes('Role')) {
      const role = update[`${slot}Role`] as BarRole | null | undefined;
      if (role == null) {
        bar = null;
      } else if (bar == null) {
        bar = createBar(role);
      } else if (bar.role !== role) {
        bar = { ...bar, role, glyph: null };
      }
    }
    for (const field of keys) {
      if (field === 'Role') {
        continue;
      }
      const value = update[slot + field];
      if (bar == null) {
        if (value == null) {
          continue;
        }
        throw new Error(
          `INVALID_ELEMENT_EDIT: ${slot}${field} needs a bar; set ${slot}Role.`,
        );
      }
      bar = withField(bar, field, value);
    }

    Reflect.set(element, slot, bar);
    for (const field of keys) {
      delete update[slot + field];
    }
  }
}

/**
 * The editor's removal rules: bars stay in place (see
 * getBarChangesForRemoval) and a typed measure number moves to the next
 * neume (see getMeasureNumberMovesForRemoval). Call before removing.
 */
export function removalBarEdits(
  collection: readonly ScoreElement[],
  removed: readonly ScoreElement[],
  style: MeasureNumberStyle,
) {
  const set = new Set(removed);
  applyBarChanges(getBarChangesForRemoval(collection, set));
  for (const move of getMeasureNumberMovesForRemoval(collection, set, style)) {
    move.note.measureNumber = move.measureNumber;
    move.note.measureNumberOffsetX = move.offsetX;
    move.note.measureNumberOffsetY = move.offsetY;
  }
}
