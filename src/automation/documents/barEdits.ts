import type { BarField } from '@/automation/contracts/barProperties';
import {
  barFieldKeys,
  barFields,
  barSlots,
} from '@/automation/contracts/barProperties';
import type { Bar, BarStylePreset } from '@/models/Bar';
import {
  BarRole,
  barTypesAreChosen,
  createBar,
  getBarRoleForGlyph,
} from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import type { MeasureBar } from '@/models/Neumes';
import type { BarList } from '@/services/BarEditing';
import {
  applyBarChanges,
  getBarChangesForInsertion,
  holdsBars,
  withRole,
} from '@/services/BarEditing';
import { getRemovalChanges } from '@/services/elementRemoval';
import type { MeasureNumberStyle } from '@/services/MeasureNumbers';
import { numbersStartMeasures } from '@/services/MeasureNumbers';
import { getNumberedInsertionChanges } from '@/services/NumberedMeasures';

// A Glyph can be set only in Bars Only, as in the editor, and must be one for
// the bar's role. The names are those of the fields, for the message.
function checkGlyph(
  name: string,
  roleName: string,
  glyph: MeasureBar,
  bar: Bar,
  barStylePreset: BarStylePreset,
) {
  if (!barTypesAreChosen(barStylePreset)) {
    throw new Error(
      `INVALID_ELEMENT_EDIT: ${name} can be set only when barStylePreset is None; in other styles the style chooses the glyph, and ${name} can only be cleared.`,
    );
  }
  const role = getBarRoleForGlyph(glyph);
  if (role !== bar.role) {
    throw new Error(
      `INVALID_ELEMENT_EDIT: ${name} ${glyph} needs ${roleName} ${role}.`,
    );
  }
}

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
 * need an existing bar or a Role in the same update. See checkGlyph for Glyph.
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
      if (
        field === 'StartsMeasure' &&
        value === true &&
        bar.role !== BarRole.MeasureEdge
      ) {
        throw new Error(
          `INVALID_ELEMENT_EDIT: ${slot}StartsMeasure needs ${slot}Role MeasureEdge.`,
        );
      }
      if (field === 'Glyph' && value != null) {
        checkGlyph(
          `${slot}Glyph`,
          `${slot}Role`,
          value as MeasureBar,
          bar,
          barStylePreset,
        );
      }
      bar = withField(bar, field, value);
    }
    if (bar?.startOnly && !bar.startsMeasure) {
      if (update[`${slot}StartOnly`] === true) {
        throw new Error(
          `INVALID_ELEMENT_EDIT: ${slot}StartOnly needs ${slot}StartsMeasure.`,
        );
      }
      bar = { ...bar, startOnly: false };
    }

    Reflect.set(element, slot, bar);
    for (const field of keys) {
      delete update[slot + field];
    }
  }
}

/**
 * Sets the bar before the first element of a list (see Staff.startBar), which
 * must be a neume or martyria; null removes it.
 */
export function setStartBar(
  list: BarList,
  bar: Bar | null,
  barStylePreset: BarStylePreset,
) {
  if (bar !== null && !holdsBars(list.elements[0])) {
    throw new Error(
      'INVALID_ELEMENT_EDIT: A start bar needs a Note or Martyria as the first element; elsewhere use barAfter on the element before the bar.',
    );
  }
  if (bar?.glyph != null) {
    checkGlyph('glyph', 'role', bar.glyph, bar, barStylePreset);
  }
  if (bar?.startsMeasure && bar.role !== BarRole.MeasureEdge) {
    throw new Error(
      'INVALID_ELEMENT_EDIT: startsMeasure needs role MeasureEdge.',
    );
  }
  if (bar?.startOnly && !bar.startsMeasure) {
    throw new Error('INVALID_ELEMENT_EDIT: startOnly needs startsMeasure.');
  }
  list.startBar = bar;
}

/**
 * The bars that elements inserted at `index` move, as in the editor when
 * nothing is selected there: they go after the bar before them.
 */
export function getInsertionChanges(
  list: BarList,
  index: number,
  inserted: readonly ScoreElement[],
  style: MeasureNumberStyle,
) {
  return numbersStartMeasures(style)
    ? getNumberedInsertionChanges(list, index, inserted, false)
    : getBarChangesForInsertion(list, index, inserted);
}

/** The editor's removal rules (see getRemovalChanges). Call before removing. */
export function removalBarEdits(
  list: BarList,
  removed: readonly ScoreElement[],
  style: MeasureNumberStyle,
) {
  const { bars, numbers } = getRemovalChanges(list, removed, style);
  applyBarChanges(bars);
  for (const { note, values } of numbers) {
    Object.assign(note, values);
  }
}
