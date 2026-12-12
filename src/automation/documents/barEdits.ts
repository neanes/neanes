import type { BarField } from '@/automation/contracts/barProperties';
import {
  barFieldKeys,
  barFields,
  barSlots,
} from '@/automation/contracts/barProperties';
import type { Bar, BarRole, BarStylePreset } from '@/models/Bar';
import { barTypesAreChosen, createBar, getBarRoleForGlyph } from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import type { MeasureBar } from '@/models/Neumes';
import {
  applyBarChanges,
  getRemovalChanges,
  withRole,
} from '@/services/BarEditing';
import type { MeasureNumberStyle } from '@/services/MeasureNumbers';

function withField(bar: Bar, field: BarField, value: unknown): Bar {
  if (field === 'Role') {
    return bar;
  }
  // Null (or a reset) restores the field's default.
  const key = barFieldKeys[field];
  return { ...bar, [key]: value ?? createBar(bar.role)[key] };
}

/**
 * Applies the flat bar fields of a property update (see barProperties) to
 * the element's Bar values and removes them from `update`. A Role of null
 * removes the bar; a different role keeps the offsets and drops the glyph
 * override, which belongs to the old role (as in the editor). Other fields
 * need an existing bar or a Role in the same update. A Glyph can be set only in
 * Bars Only, as in the editor, and must be one for the bar's role.
 */
export function applyBarProperties(
  element: ScoreElement,
  update: Record<string, unknown>,
  barStylePreset: BarStylePreset,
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
        bar = withRole(bar, role);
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
      if (field === 'Glyph' && value != null) {
        if (!barTypesAreChosen(barStylePreset)) {
          throw new Error(
            `INVALID_ELEMENT_EDIT: ${slot}Glyph can be set only when barStylePreset is None; in other styles the style chooses the glyph, and ${slot}Glyph can only be cleared.`,
          );
        }
        const role = getBarRoleForGlyph(value as MeasureBar);
        if (role !== bar.role) {
          throw new Error(
            `INVALID_ELEMENT_EDIT: ${slot}Glyph ${value as MeasureBar} needs ${slot}Role ${role}.`,
          );
        }
      }
      bar = withField(bar, field, value);
    }

    Reflect.set(element, slot, bar);
    for (const field of keys) {
      delete update[slot + field];
    }
  }
}

/** The editor's removal rules (see getRemovalChanges). Call before removing. */
export function removalBarEdits(
  collection: readonly ScoreElement[],
  removed: readonly ScoreElement[],
  style: MeasureNumberStyle,
) {
  const { bars, numbers } = getRemovalChanges(collection, removed, style);
  applyBarChanges(bars);
  for (const { note, values } of numbers) {
    Object.assign(note, values);
  }
}
