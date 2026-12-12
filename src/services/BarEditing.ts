import type { Bar, BarHeight } from '@/models/Bar';
import {
  BarRole,
  createBar,
  getBarRoleForGlyph,
  getBarStrength,
} from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import { ElementType, NoteElement } from '@/models/Element';
import { isMeasureBarAbove } from '@/models/NeumeReplacements';
import type { MeasureBar, QuantitativeNeume } from '@/models/Neumes';

import { getPlainGlyph } from './BarGlyphs';
import type { BeatBoundary } from './BeatCounting';
import type { MeasureNumberStyle } from './MeasureNumbers';
import { getMeasureNumberMovesForRemoval } from './MeasureNumbers';

/**
 * One bar edit: the new value of an element's `barAfter` or a note's
 * `barInside`. Bars are values, so every edit replaces the whole bar.
 */
export type BarChange =
  | { element: ScoreElement; key: 'barAfter'; value: Bar | null }
  | { element: NoteElement; key: 'barInside'; value: Bar | null };

/** The change that puts `value` after or inside an element. */
export function toBarChange(
  element: ScoreElement,
  position: BeatBoundary['position'],
  value: Bar | null,
): BarChange {
  return position === 'inside'
    ? { element: element as NoteElement, key: 'barInside', value }
    : { element, key: 'barAfter', value };
}

/** Applies changes directly; the editor wraps them in undoable commands. */
export function applyBarChanges(changes: readonly BarChange[]) {
  for (const change of changes) {
    if (change.key === 'barAfter') {
      change.element.barAfter = change.value;
    } else {
      change.element.barInside = change.value;
    }
  }
}

export function hasSplitPoint(element: ScoreElement): element is NoteElement {
  return (
    element.elementType === ElementType.Note &&
    isMeasureBarAbove((element as NoteElement).quantitativeNeume)
  );
}

// A bar with the other role. A glyph override belongs to the old role, so it
// is dropped.
export function withRole(bar: Bar, role: BarRole): Bar {
  return { ...bar, role, glyph: null };
}

// A bar with another glyph override and the role it implies.
export function withGlyph(bar: Bar, glyph: MeasureBar): Bar {
  return { ...bar, role: getBarRoleForGlyph(glyph), glyph };
}

/**
 * One of the six bar types (full or half height single, double or theseos) to
 * choose in Bars Only, where the user decides how each bar looks. `barHeight`
 * is the score's, at which Bars Only draws bars without a glyph override.
 */
export interface BarType {
  glyph: MeasureBar;
  barHeight: BarHeight;
}

function isBarType(bar: Bar, { glyph, barHeight }: BarType) {
  return (
    bar.role === getBarRoleForGlyph(glyph) &&
    (bar.glyph ?? getPlainGlyph(bar.role, barHeight)) === glyph
  );
}

/**
 * The keep-the-stronger rule where two bars meet at one boundary: a measure
 * edge beats a subdivision, a double bar beats a single one, and the existing
 * bar wins a tie.
 */
export function mergeBars(existing: Bar | null, incoming: Bar | null) {
  if (existing == null || incoming == null) {
    return existing ?? incoming;
  }
  return getBarStrength(incoming) > getBarStrength(existing)
    ? incoming
    : existing;
}

/**
 * The Bar (Ctrl/Cmd+B) and Subdivision (Ctrl/Cmd+Shift+B) cycle on a selected
 * element.
 *
 * - No bar: adds one with the given role after the element.
 * - A bar with the other role (after, or else inside): switches its role.
 * - A bar after a neume with a split point: moves it inside the neume.
 * - Otherwise removes the bar.
 */
export function cycleBar(element: ScoreElement, role: BarRole): BarChange[] {
  return cycle(element, {
    added: createBar(role),
    matches: (bar) => bar.role === role,
    change: (bar) => withRole(bar, role),
  });
}

/**
 * The same cycle for a bar type in Bars Only: a bar of another type changes to
 * it. The glyph is always written; one that Bars Only draws anyway clears
 * itself in the same undo step (see Workspace).
 */
export function cycleBarType(
  element: ScoreElement,
  type: BarType,
): BarChange[] {
  const { glyph } = type;
  return cycle(element, {
    added: createBar(getBarRoleForGlyph(glyph), { glyph }),
    matches: (bar) => isBarType(bar, type),
    change: (bar) => withGlyph(bar, glyph),
  });
}

// `matches` says whether a bar is already the chosen kind, and `change` makes
// it that kind.
function cycle(
  element: ScoreElement,
  {
    added,
    matches,
    change,
  }: {
    added: Bar;
    matches: (bar: Bar) => boolean;
    change: (bar: Bar) => Bar;
  },
): BarChange[] {
  const after = element.barAfter;
  const inside = hasSplitPoint(element) ? element.barInside : null;

  if (after != null) {
    if (!matches(after)) {
      return [{ element, key: 'barAfter', value: change(after) }];
    }
    if (hasSplitPoint(element) && inside == null) {
      return [
        { element, key: 'barAfter', value: null },
        { element, key: 'barInside', value: after },
      ];
    }
    return [{ element, key: 'barAfter', value: null }];
  }

  if (inside != null) {
    return [
      {
        element: element as NoteElement,
        key: 'barInside',
        value: matches(inside) ? null : change(inside),
      },
    ];
  }

  return [{ element, key: 'barAfter', value: added }];
}

/** Changes the type of the bar after an element. */
export function changeBarType(
  element: ScoreElement,
  type: BarType,
): BarChange[] {
  const bar = element.barAfter;
  if (bar == null || isBarType(bar, type)) {
    return [];
  }
  return [{ element, key: 'barAfter', value: withGlyph(bar, type.glyph) }];
}

/** Switches a bar between measure edge and subdivision. */
export function switchBarRole(element: ScoreElement): BarChange[] {
  const bar = element.barAfter;
  if (bar == null) {
    return [];
  }
  const role =
    bar.role === BarRole.MeasureEdge
      ? BarRole.Subdivision
      : BarRole.MeasureEdge;
  return [{ element, key: 'barAfter', value: withRole(bar, role) }];
}

/**
 * Makes elements start..end (inclusive) a measure: a measure edge at both
 * ends, keeping an edge that is already there and turning a subdivision into
 * an edge. The start of the staff needs no bar.
 */
export function groupAsMeasure(
  elements: readonly ScoreElement[],
  start: number,
  end: number,
): BarChange[] {
  const changes: BarChange[] = [];
  for (const index of [start - 1, end]) {
    const element = elements[index];
    if (element === undefined) {
      continue;
    }
    const bar = element.barAfter;
    if (bar == null) {
      changes.push({
        element,
        key: 'barAfter',
        value: createBar(BarRole.MeasureEdge),
      });
    } else if (bar.role !== BarRole.MeasureEdge) {
      changes.push({
        element,
        key: 'barAfter',
        value: withRole(bar, BarRole.MeasureEdge),
      });
    }
  }
  return changes;
}

/**
 * Keeps bars in place when elements are removed: deleting neumes never moves
 * bars. For each run of removed elements, the bar after the run moves to the
 * element before it, merging with any bar there (so deleting every neume of a
 * measure merges its two bars, keeping the stronger). Bars between removed
 * elements and inside removed neumes go with them. A bar after a run at the
 * start of the staff has nowhere to go and is dropped.
 */
export function getBarChangesForRemoval(
  elements: readonly ScoreElement[],
  removed: ReadonlySet<ScoreElement>,
): BarChange[] {
  const changes: BarChange[] = [];

  for (let index = 0; index < elements.length; index++) {
    const element = elements[index];
    if (!removed.has(element) || removed.has(elements[index + 1])) {
      continue;
    }

    // `element` ends a run of removed elements.
    const bar = element.barAfter;
    let first = index;
    while (first > 0 && removed.has(elements[first - 1])) {
      first--;
    }
    const survivor = elements[first - 1];
    if (bar == null || survivor === undefined) {
      continue;
    }

    const merged = mergeBars(survivor.barAfter, bar);
    if (merged !== survivor.barAfter) {
      changes.push({ element: survivor, key: 'barAfter', value: merged });
    }
  }

  return changes;
}

/**
 * Replacing a neume with one without a split point turns the bar inside it
 * into a bar before it, merging with any bar there. At the start of the staff
 * the bar is dropped.
 */
export function getBarChangesForNeumeChange(
  elements: readonly ScoreElement[],
  note: NoteElement,
  quantitativeNeume: QuantitativeNeume,
): BarChange[] {
  const inside = note.barInside;
  if (inside == null || isMeasureBarAbove(quantitativeNeume)) {
    return [];
  }

  return [
    { element: note, key: 'barInside', value: null },
    ...moveBarBefore(elements, note, inside),
  ];
}

// Merges a bar into the bar before `element`. At the start of the staff the
// bar is dropped.
function moveBarBefore(
  elements: readonly ScoreElement[],
  element: ScoreElement,
  bar: Bar,
): BarChange[] {
  const previous = elements[elements.indexOf(element) - 1];
  if (previous === undefined) {
    return [];
  }
  const merged = mergeBars(previous.barAfter, bar);
  return merged === previous.barAfter
    ? []
    : [{ element: previous, key: 'barAfter', value: merged }];
}

/**
 * Bar changes when a new element replaces another in place (switching a
 * neume to a martyria, say). The bar after it moves with copyBreakStateFrom;
 * a bar inside the replaced neume stays inside if the replacement has a split
 * point and otherwise becomes the bar before it.
 */
export function getBarChangesForReplacement(
  elements: readonly ScoreElement[],
  replaced: ScoreElement,
  replacement: ScoreElement,
): BarChange[] {
  if (!(replaced instanceof NoteElement) || replaced.barInside == null) {
    return [];
  }
  if (hasSplitPoint(replacement)) {
    return [
      { element: replacement, key: 'barInside', value: replaced.barInside },
    ];
  }
  return moveBarBefore(elements, replaced, replaced.barInside);
}

/**
 * What removing elements does to bars and typed measure numbers: bars stay
 * in place (see getBarChangesForRemoval) and a typed number moves to the next
 * neume (see getMeasureNumberMovesForRemoval). Compute before removing.
 */
export function getRemovalChanges(
  collection: readonly ScoreElement[],
  removed: readonly ScoreElement[],
  style: MeasureNumberStyle,
) {
  const removedSet = new Set(removed);
  return {
    bars: getBarChangesForRemoval(collection, removedSet),
    numbers: getMeasureNumberMovesForRemoval(collection, removedSet, style).map(
      (move) => ({
        note: move.note,
        values: {
          measureNumber: move.measureNumber,
          measureNumberOffsetX: move.offsetX,
          measureNumberOffsetY: move.offsetY,
        },
      }),
    ),
  };
}
