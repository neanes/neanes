import { toRaw } from 'vue';

import type { Bar } from '@/models/Bar';
import {
  BarHeight,
  BarRole,
  barTypesAreChosen,
  createBar,
  getBarRoleForGlyph,
  getBarStrength,
} from '@/models/Bar';
import type { MartyriaElement, ScoreElement } from '@/models/Element';
import { ElementType, NoteElement } from '@/models/Element';
import { isMeasureBarAbove } from '@/models/NeumeReplacements';
import type { MeasureBar, QuantitativeNeume } from '@/models/Neumes';
import type { Score } from '@/models/Score';
import { Staff } from '@/models/Staff';

import type { BarGlyphStyle } from './BarGlyphs';
import { getBarTypeGlyph, getGlyphHeight, getPlainGlyph } from './BarGlyphs';
import type { BeatBoundary } from './BeatCounting';

/**
 * A list of elements and the bar before the first of them: a staff or an
 * alternate line.
 */
export interface BarList {
  readonly elements: readonly ScoreElement[];
  startBar: Bar | null;
}

/** A bar and where it is in a list. */
export interface PlacedBar {
  position: BeatBoundary;
  bar: Bar;
}

/**
 * One bar edit: the new value of an element's `barAfter`, a note's
 * `barInside` or a list's `startBar`. Bars are values, so every edit replaces
 * the whole bar.
 */
export type BarChange =
  | { element: ScoreElement; key: 'barAfter'; value: Bar | null }
  | { element: NoteElement; key: 'barInside'; value: Bar | null }
  | { list: BarList; key: 'startBar'; value: Bar | null };

/** The change that puts `value` after or inside an element. */
function toElementBarChange(
  element: ScoreElement,
  position: BeatBoundary['position'],
  value: Bar | null,
): BarChange {
  return position === 'inside'
    ? { element: element as NoteElement, key: 'barInside', value }
    : { element, key: 'barAfter', value };
}

/** The change that puts `value` at a position; index -1 is the start bar. */
export function toBarChange(
  list: BarList,
  { index, position }: BeatBoundary,
  value: Bar | null,
): BarChange {
  return index < 0
    ? { list, key: 'startBar', value }
    : toElementBarChange(list.elements[index], position, value);
}

/** The bar after or inside an element. */
function getElementBar(
  element: ScoreElement,
  position: BeatBoundary['position'],
): Bar | null {
  return position === 'inside'
    ? (element as NoteElement).barInside
    : element.barAfter;
}

/** The bar at a position; index -1 is the start bar. */
export function getBarAt(
  { elements, startBar }: BarList,
  { index, position }: BeatBoundary,
): Bar | null {
  return index < 0 ? startBar : getElementBar(elements[index], position);
}

// The bars that the last pass over them did not draw, because they only start
// a measure (see Bar.startOnly and recordHiddenBar).
const hiddenBars = new WeakSet<Bar>();

/** Records whether the style hides a bar that only starts a measure. */
export function recordHiddenBar(bar: Bar, hidden: boolean) {
  if (hidden) {
    hiddenBars.add(toRaw(bar));
  } else {
    hiddenBars.delete(toRaw(bar));
  }
}

/**
 * A bar as the user sees it: null for one that the style hides. Takes a bar
 * read through reactive state too, as layout records the raw one.
 */
export function visibleBar(bar: Bar | null): Bar | null {
  return bar != null && hiddenBars.has(toRaw(bar)) ? null : bar;
}

/**
 * The bar after an element that the editor can select (see visibleBar), or
 * the start bar of a staff.
 */
export function getOwnedBar(owner: ScoreElement | Staff): Bar | null {
  return visibleBar(owner instanceof Staff ? owner.startBar : owner.barAfter);
}

/**
 * The bar to store when `bar` is added where the user sees none. A hidden bar
 * there, `existing`, still starts its measure.
 */
export function withHiddenStart(existing: Bar | null, bar: Bar): Bar {
  return isMeasureEdge(bar) && existing?.startsMeasure
    ? { ...bar, startsMeasure: true }
    : bar;
}

// The change that puts a bar where the user sees none.
function toAddedBar(list: BarList, position: BeatBoundary, bar: Bar) {
  return toBarChange(
    list,
    position,
    withHiddenStart(getBarAt(list, position), bar),
  );
}

/** Applies changes directly; the editor wraps them in undoable commands. */
export function applyBarChanges(changes: readonly BarChange[]) {
  for (const change of changes) {
    if (change.key === 'startBar') {
      change.list.startBar = change.value;
    } else if (change.key === 'barAfter') {
      change.element.barAfter = change.value;
    } else {
      change.element.barInside = change.value;
    }
  }
}

export function isNote(
  element: ScoreElement | undefined,
): element is NoteElement {
  return element?.elementType === ElementType.Note;
}

/** The first note from `index` to `last`, both included, going by `step`. */
export function findNote(
  elements: readonly ScoreElement[],
  index: number,
  last: number,
  step: 1 | -1,
) {
  for (let i = index; step > 0 ? i <= last : i >= last; i += step) {
    if (isNote(elements[i])) {
      return i;
    }
  }
  return null;
}

export function isMartyria(
  element: ScoreElement | undefined,
): element is MartyriaElement {
  return element?.elementType === ElementType.Martyria;
}

/** The bar with its marker (see Bar.onMartyria) set or cleared. */
export function withOnMartyria<T extends Bar | null>(
  bar: T,
  value: boolean,
): T {
  return bar == null || bar.onMartyria === value
    ? bar
    : { ...bar, onMartyria: value };
}

export function isMeasureEdge(bar: Bar | null): bar is Bar {
  return bar?.role === BarRole.MeasureEdge;
}

/** The measure edge to store where `bar` is, or where there is no bar. */
function toMeasureEdge(bar: Bar | null): Bar {
  return bar === null
    ? createBar(BarRole.MeasureEdge)
    : withRole(bar, BarRole.MeasureEdge);
}

export function hasSplitPoint(element: ScoreElement): element is NoteElement {
  return (
    element.elementType === ElementType.Note &&
    isMeasureBarAbove((element as NoteElement).quantitativeNeume)
  );
}

// A bar with the other role. A glyph override belongs to the old role, so it
// is dropped, and only a measure edge starts a measure.
export function withRole(bar: Bar, role: BarRole): Bar {
  const isEdge = role === BarRole.MeasureEdge;
  return {
    ...bar,
    role,
    glyph: null,
    startsMeasure: bar.startsMeasure && isEdge,
    startOnly: bar.startOnly && isEdge,
  };
}

/** A bar that only starts a measure. */
export function createStartBar(): Bar {
  return createBar(BarRole.MeasureEdge, {
    startsMeasure: true,
    startOnly: true,
  });
}

/** What is left of a bar when the measure it starts goes, if anything. */
export function withoutStart(bar: Bar): Bar | null {
  return bar.startOnly ? null : { ...bar, startsMeasure: false };
}

/** What is left of a bar when the measure it ends goes, if anything. */
export function withoutEnd(bar: Bar | null): Bar | null {
  return bar?.startsMeasure ? { ...bar, startOnly: true } : null;
}

/**
 * A bar changed to a type to choose in Bars Only, which its glyph names: single,
 * double or theseos, at full or half height.
 */
export function withType(bar: Bar, glyph: MeasureBar): Bar {
  return { ...withRole(bar, getBarRoleForGlyph(glyph)), glyph };
}

function isBarType(bar: Bar, glyph: MeasureBar) {
  return (
    bar.role === getBarRoleForGlyph(glyph) && getBarTypeGlyph(bar) === glyph
  );
}

/**
 * Whether a bar goes above a neume with a split point rather than directly
 * before it. The first note of such a neume is never a downbeat, so no measure
 * starts with it. In Bars Only, where the user chooses the types of bars and
 * there are no measures, only a half-height bar goes above.
 */
export function goesAboveSplitPoints(
  bar: Bar,
  { barStylePreset }: Pick<BarGlyphStyle, 'barStylePreset'>,
) {
  return (
    !barTypesAreChosen(barStylePreset) ||
    getGlyphHeight(getBarTypeGlyph(bar)) === BarHeight.Half
  );
}

export type BarHolder = NoteElement | MartyriaElement;

/** Whether bars can be drawn on an element: a neume or a martyria. */
export function holdsBars(
  element: ScoreElement | undefined,
): element is BarHolder {
  return isNote(element) || isMartyria(element);
}

/**
 * The position of a bar between element `index` and the next neume or
 * martyria. A bar is drawn only beside one of those, so after a text box that
 * precedes a mode key, say, it goes after the mode key. Null when `index` is
 * no neume or martyria and none follows it.
 */
export function getDrawnPosition(
  elements: readonly ScoreElement[],
  index: number,
): number | null {
  if (holdsBars(elements[index])) {
    return index;
  }
  for (let next = index + 1; next < elements.length; next++) {
    if (holdsBars(elements[next])) {
      return next - 1;
    }
  }
  return null;
}

/**
 * Whether a bar after element `index` that goes above split points (see
 * goesAboveSplitPoints) belongs above the next neume. A bar on a martyria
 * stays with the martyria.
 */
function goesAboveNext(elements: readonly ScoreElement[], index: number) {
  const next = elements[index + 1];
  return (
    next !== undefined && hasSplitPoint(next) && !isMartyria(elements[index])
  );
}

/**
 * Where a bar goes whose drawn position (see getDrawnPosition) is after
 * element `drawn`: above the next neume if goesAboveNext, else right there.
 * `goesAbove` tells whether the bar goes above split points (see
 * goesAboveSplitPoints).
 */
export function getSettledPosition(
  elements: readonly ScoreElement[],
  drawn: number,
  goesAbove: boolean,
): BeatBoundary {
  return goesAbove && goesAboveNext(elements, drawn)
    ? { index: drawn + 1, position: 'inside' }
    : { index: drawn, position: 'after' };
}

// Where the bar before a neume or martyria goes: above a neume with a split
// point if it goes above those, else after the previous element.
export function positionBefore(
  elements: readonly ScoreElement[],
  index: number,
  goesAbove = true,
): BeatBoundary {
  return goesAbove && hasSplitPoint(elements[index])
    ? { index, position: 'inside' }
    : { index: index - 1, position: 'after' };
}

/**
 * Where Bar Before puts a bar on an element: before a neume or martyria, and
 * else just before the next one. A bar already directly before a neume with a
 * split point stays where it is, unless it is on a martyria, whose bar is not
 * the neume's. Null when it could not be drawn.
 */
function getBarBeforePosition(
  list: BarList,
  element: ScoreElement,
): BeatBoundary | null {
  const { elements } = list;
  const index = elements.indexOf(element);
  if (!holdsBars(element)) {
    return positionAfter(list, index);
  }
  const position = positionBefore(elements, index);
  const directlyBefore: BeatBoundary = { index: index - 1, position: 'after' };
  return visibleBar(getBarAt(list, position)) == null &&
    visibleBar(getBarAt(list, directlyBefore)) != null &&
    !isMartyria(elements[index - 1])
    ? directlyBefore
    : position;
}

// Where the bar after an element goes, or null when it could not be drawn.
// A bar already stored there stays where it is.
function positionAfter(
  list: BarList,
  index: number,
  goesAbove = true,
): BeatBoundary | null {
  const drawn = getDrawnPosition(list.elements, index);
  if (drawn === null) {
    return null;
  }
  const position: BeatBoundary = { index: drawn, position: 'after' };
  return visibleBar(getBarAt(list, position)) == null
    ? getSettledPosition(list.elements, drawn, goesAbove)
    : position;
}

/**
 * The keep-the-stronger rule where two bars meet at one boundary: a measure
 * edge beats a subdivision, a double bar beats a single one, and the existing
 * bar wins a tie. It starts a measure if either did, and only that if both
 * did only that.
 */
export function mergeBars(existing: Bar | null, incoming: Bar | null) {
  if (existing == null || incoming == null) {
    return existing ?? incoming;
  }
  const [stronger, weaker] =
    getBarStrength(incoming) > getBarStrength(existing)
      ? [incoming, existing]
      : [existing, incoming];
  const startsMeasure = weaker.startsMeasure || stronger.startsMeasure;
  const startOnly =
    stronger.startOnly && (weaker.startOnly || !isMeasureEdge(weaker));
  return startsMeasure === stronger.startsMeasure &&
    startOnly === stronger.startOnly
    ? stronger
    : { ...stronger, startsMeasure, startOnly };
}

/**
 * Bar (Ctrl/Cmd+B) and Subdivision (Ctrl/Cmd+Shift+B) on a selected element,
 * where bars form measures (not in Bars Only).
 *
 * - No bar: adds one with the given role after the element.
 * - A bar with the other role (after, or else inside): switches its role.
 * - A bar after a neume with a split point: moves it inside the neume.
 * - Otherwise removes the bar.
 */
export function cycleBar(
  list: BarList,
  element: ScoreElement,
  role: BarRole,
): BarChange[] {
  const position = positionAfter(list, list.elements.indexOf(element));
  if (position === null) {
    return [];
  }
  const after = visibleBar(getBarAt(list, position));
  const inside = hasSplitPoint(element) ? element.barInside : null;

  if (after != null) {
    if (after.role !== role) {
      return [toBarChange(list, position, withRole(after, role))];
    }
    return [
      toBarChange(list, position, null),
      ...(hasSplitPoint(element) && inside == null
        ? [toElementBarChange(element, 'inside', withOnMartyria(after, false))]
        : []),
    ];
  }

  if (inside != null) {
    return [
      toElementBarChange(
        element,
        'inside',
        inside.role === role ? null : withRole(inside, role),
      ),
    ];
  }

  return [toAddedBar(list, position, createBar(role))];
}

/**
 * Bar Before and Subdivision Before on a selected element: adds a bar before
 * it, switches one with the other role, or removes one with the same role.
 * Before a text box, mode key and the like, the bar goes just before the next
 * neume or martyria.
 */
export function toggleBarBefore(
  list: BarList,
  element: ScoreElement,
  role: BarRole,
): BarChange[] {
  const position = getBarBeforePosition(list, element);
  if (position === null) {
    return [];
  }
  const bar = visibleBar(getBarAt(list, position));
  return [
    bar == null
      ? toAddedBar(list, position, createBar(role))
      : toBarChange(
          list,
          position,
          bar.role === role ? null : withRole(bar, role),
        ),
  ];
}

/**
 * The cycle for a bar type in Bars Only: before the element, after it, none.
 *
 * - A bar after the element: removes it, or changes it to the type.
 * - Else a bar before it: moves it after, or changes it to the type.
 * - Else adds one before.
 *
 * Before means above for a half-height type on a neume with a split point; a
 * bar directly before such a neume belongs to the previous one. A full-height
 * type chosen for a bar above moves it to before the neume. On an element
 * that cannot hold bars, adds, changes or removes the one just before the
 * next neume or martyria.
 *
 * A bar between a martyria and the element before it belongs to the one it was
 * placed on (see Bar.onMartyria), and the cycle of the other leaves it alone:
 * the martyria's starts after it, and a neume's own bar replaces it.
 */
export function cycleBarType(
  list: BarList,
  element: ScoreElement,
  type: MeasureBar,
): BarChange[] {
  const { elements } = list;
  const index = elements.indexOf(element);
  const half = getGlyphHeight(type) === BarHeight.Half;
  const onMartyria = isMartyria(element);
  const added = withType(createBar(BarRole.MeasureEdge, { onMartyria }), type);

  const after = positionAfter(list, index, half);
  if (after === null) {
    return [];
  }
  const barAfter = visibleBar(getBarAt(list, after));
  const isNextOnes =
    holdsBars(element) && barAfter != null && isPlacedOnNext(list, after);
  if (barAfter != null && !isNextOnes) {
    return [
      toBarChange(
        list,
        after,
        isBarType(barAfter, type) ? null : withType(barAfter, type),
      ),
    ];
  }
  if (!holdsBars(element)) {
    return [toAddedBar(list, after, added)];
  }

  const inside = hasSplitPoint(element) ? visibleBar(element.barInside) : null;
  if (!half && hasSplitPoint(element) && inside != null) {
    return [
      { element, key: 'barInside', value: null },
      ...mergeBarBefore(list, index, withType(inside, type)),
    ];
  }
  const before = positionBefore(elements, index, half);
  const barBefore = visibleBar(getBarAt(list, before));
  if (barBefore == null) {
    return [toAddedBar(list, before, added)];
  }
  if (
    onMartyria &&
    !barBefore.onMartyria &&
    holdsBars(elements[before.index])
  ) {
    return [
      toAddedBar(list, after, withType(createBar(BarRole.MeasureEdge), type)),
    ];
  }
  return isBarType(barBefore, type)
    ? [
        toBarChange(list, before, null),
        toBarChange(list, after, withOnMartyria(barBefore, false)),
      ]
    : [toBarChange(list, before, withType(barBefore, type))];
}

// Whether the bar at a position was placed on the martyria after it.
function isPlacedOnNext(list: BarList, position: BeatBoundary) {
  return (
    position.position === 'after' &&
    getBarAt(list, position)?.onMartyria === true &&
    isMartyria(list.elements[position.index + 1])
  );
}

/** Changes the type of the bar at a position. */
export function changeBarType(
  list: BarList,
  position: BeatBoundary,
  type: MeasureBar,
): BarChange[] {
  const bar = getBarAt(list, position);
  return bar == null || isBarType(bar, type)
    ? []
    : [toBarChange(list, position, withType(bar, type))];
}

/** Switches the bar at a position between measure edge and subdivision. */
export function switchBarRole(
  list: BarList,
  position: BeatBoundary,
): BarChange[] {
  const bar = getBarAt(list, position);
  if (bar == null) {
    return [];
  }
  const role =
    bar.role === BarRole.MeasureEdge
      ? BarRole.Subdivision
      : BarRole.MeasureEdge;
  return [toBarChange(list, position, withRole(bar, role))];
}

/**
 * Makes elements start..end (inclusive) a measure: a measure edge at both
 * ends, keeping an edge that is already there and turning a subdivision into
 * an edge. The start of the staff needs no bar, unless the measure starts
 * inside its first neume.
 */
export function groupAsMeasure(
  list: BarList,
  start: number,
  end: number,
): BarChange[] {
  const changes: BarChange[] = [];
  for (const index of [start - 1, end]) {
    const position = positionAfter(list, index);
    // Elements without bars at the start of the staff, such as a mode key, put
    // the position after them, but it is still the start.
    if (position === null || (index < 0 && position.position === 'after')) {
      continue;
    }
    const bar = getBarAt(list, position);
    if (!isMeasureEdge(bar)) {
      changes.push(toBarChange(list, position, toMeasureEdge(bar)));
    }
  }
  return changes;
}

/** The bars of the martyriae at the edges of a passage; null for none. */
export interface MartyriaEdgeBars {
  before: Bar | null;
  after: Bar | null;
}

/**
 * The bars at the edges of the passage first..last that belong to a martyria
 * there, where the user places each bar (Bars Only): one before the first that
 * was placed on it (see Bar.onMartyria), and one after the last that was not
 * placed on the next. They go with the martyria when it is cut or copied.
 */
export function getMartyriaEdgeBars(
  list: BarList,
  first: number,
  last: number,
): MartyriaEdgeBars {
  const { elements } = list;
  const before = getBarAt(list, { index: first - 1, position: 'after' });
  const after = elements[last].barAfter;
  return {
    before:
      isMartyria(elements[first]) && before?.onMartyria === true
        ? before
        : null,
    after:
      isMartyria(elements[last]) && after?.onMartyria === false ? after : null,
  };
}

/**
 * What stays before the run first..last when it is cut in Bars Only: as for
 * getBarChangesForRemoval, but the bars of a martyria at its edges go with it.
 */
export function getBarBeforeCutRun(
  list: BarList,
  first: number,
  last: number,
): Bar | null | undefined {
  const { before, after } = getMartyriaEdgeBars(list, first, last);
  if (before === null && after === null) {
    return undefined;
  }
  return mergeBars(
    before === null
      ? getBarAt(list, { index: first - 1, position: 'after' })
      : null,
    after === null ? list.elements[last].barAfter : null,
  );
}

/**
 * Keeps bars in place when elements are removed: deleting neumes never moves
 * bars. For each run of removed elements, the bar after the run moves to the
 * element before it, merging with any bar there (so deleting every neume of a
 * measure merges its two bars, keeping the stronger). Bars between removed
 * elements and inside removed neumes go with them. At the start of the staff
 * the bar becomes the start bar if the run has no neumes; else it closed
 * their measure and goes too, unless a start bar is there to merge with or it
 * was placed on the martyria after it (see Bar.onMartyria). A bar placed on a
 * martyria stays marked as long as that martyria follows it.
 *
 * `getBarBeforeRun` can give the bar before the run of elements first..last
 * instead, or undefined for this rule.
 */
export function getBarChangesForRemoval(
  list: BarList,
  removed: ReadonlySet<ScoreElement>,
  getBarBeforeRun?: (
    list: BarList,
    first: number,
    last: number,
  ) => Bar | null | undefined,
): BarChange[] {
  const { elements } = list;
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
    const given = getBarBeforeRun?.(list, first, index);
    const position: BeatBoundary = { index: first - 1, position: 'after' };
    const existing = getBarAt(list, position);
    const onMartyria = bar?.onMartyria ?? false;
    const closesRemovedMeasure =
      first === 0 &&
      list.startBar == null &&
      !onMartyria &&
      elements
        .slice(first, index + 1)
        .some(({ elementType }) => elementType === ElementType.Note);
    const kept =
      given !== undefined
        ? given
        : closesRemovedMeasure
          ? existing
          : mergeBars(existing, bar);
    const marked = withOnMartyria(kept, onMartyria);
    if (marked !== existing) {
      changes.push(toBarChange(list, position, marked));
    }
  }

  return changes;
}

/**
 * Replacing a neume with one without a split point turns the bar inside it
 * into a bar before it, merging with any bar there.
 */
export function getBarChangesForNeumeChange(
  list: BarList,
  note: NoteElement,
  quantitativeNeume: QuantitativeNeume,
): BarChange[] {
  const inside = note.barInside;
  if (inside == null || isMeasureBarAbove(quantitativeNeume)) {
    return [];
  }

  return [
    { element: note, key: 'barInside', value: null },
    ...mergeBarBefore(list, list.elements.indexOf(note), inside),
  ];
}

// Merges a bar into the one before the element at `index`.
function mergeBarBefore(list: BarList, index: number, bar: Bar): BarChange[] {
  const position: BeatBoundary = { index: index - 1, position: 'after' };
  const existing = getBarAt(list, position);
  const merged = mergeBars(existing, bar);
  return merged === existing ? [] : [toBarChange(list, position, merged)];
}

/**
 * Keeps bars in place when elements are inserted at `index`. Compute before
 * inserting.
 *
 * - At the start, they go before the start bar, which moves after the last of
 *   them.
 * - With `insideMeasure`, they join the measure of the element before them:
 *   the bar after that element moves after the last of them, if that can hold
 *   a bar and has none. With `merges`, or if it was placed on the martyria
 *   after it (see Bar.onMartyria), it merges with a bar there instead.
 */
export function getBarChangesForInsertion(
  list: BarList,
  index: number,
  inserted: readonly ScoreElement[],
  { insideMeasure = false, merges = false } = {},
): BarChange[] {
  const last = inserted.at(-1);
  const position: BeatBoundary = { index: index - 1, position: 'after' };
  const bar = last === undefined ? null : getBarAt(list, position);
  if (
    last === undefined ||
    bar == null ||
    (index > 0 &&
      (!insideMeasure ||
        (last.barAfter != null && !merges && !bar.onMartyria) ||
        !holdsBars(last)))
  ) {
    return [];
  }
  return [
    toBarChange(list, position, null),
    { element: last, key: 'barAfter', value: mergeBars(last.barAfter, bar) },
  ];
}

/** Whether a change is to the bar before the element at `index`. */
export function changesBarBefore(
  list: BarList,
  index: number,
  change: BarChange,
) {
  return change.key === 'startBar'
    ? index === 0
    : change.key === 'barAfter' &&
        index > 0 &&
        change.element === list.elements[index - 1];
}

/**
 * `changes`, the bar changes for elements inserted at `index`, with the marker
 * of a bar placed on the martyria after it (see Bar.onMartyria) kept only if
 * the bar moves after the new elements and so stays beside that martyria. The
 * new elements' own last bar keeps its marker only before a martyria.
 * `barBefore`, a bar that a pasted martyria brings, merges with what stays
 * before the new elements.
 */
export function withInsertionMarkers(
  list: BarList,
  index: number,
  inserted: readonly ScoreElement[],
  changes: readonly BarChange[],
  barBefore: Bar | null = null,
): BarChange[] {
  const last = inserted.at(-1);
  if (last === undefined) {
    return [...changes];
  }
  const position: BeatBoundary = { index: index - 1, position: 'after' };
  const before = getBarAt(list, position);
  const isLast = (change: BarChange) =>
    change.key === 'barAfter' && change.element === last;

  const beforeChange = changes.find((change) =>
    changesBarBefore(list, index, change),
  );
  const lastChange = changes.find(isLast);
  const stays = beforeChange === undefined ? before : beforeChange.value;
  const moves = beforeChange !== undefined && stays === null;
  const ending = lastChange === undefined ? last.barAfter : lastChange.value;
  const result = changes.filter(
    (change) => change !== beforeChange && change !== lastChange,
  );
  const kept = mergeBars(withOnMartyria(stays, false), barBefore);
  if (beforeChange !== undefined || kept !== before) {
    result.push(toBarChange(list, position, kept));
  }
  const marked = withOnMartyria(
    ending,
    (moves && before?.onMartyria === true) ||
      (ending?.onMartyria === true && isMartyria(list.elements[index])),
  );
  if (lastChange !== undefined || marked !== last.barAfter) {
    result.push({ element: last, key: 'barAfter', value: marked });
  }
  return result;
}

/**
 * Bar changes when a new element replaces another in place (switching a
 * neume to a martyria, say). The bar after it moves with copyBreakStateFrom;
 * a bar inside the replaced neume stays inside if the replacement has a split
 * point and otherwise becomes the bar before it. A bar placed on a replaced
 * martyria (see Bar.onMartyria) loses its marker unless another replaces it.
 */
export function getBarChangesForReplacement(
  list: BarList,
  replaced: ScoreElement,
  replacement: ScoreElement,
): BarChange[] {
  if (isMartyria(replaced)) {
    const position: BeatBoundary = {
      index: list.elements.indexOf(replaced) - 1,
      position: 'after',
    };
    const before = getBarAt(list, position);
    return before?.onMartyria && !isMartyria(replacement)
      ? [toBarChange(list, position, withOnMartyria(before, false))]
      : [];
  }
  if (!(replaced instanceof NoteElement) || replaced.barInside == null) {
    return [];
  }
  if (hasSplitPoint(replacement)) {
    return [
      { element: replacement, key: 'barInside', value: replaced.barInside },
    ];
  }
  return mergeBarBefore(
    list,
    list.elements.indexOf(replaced),
    replaced.barInside,
  );
}

// Every list that holds bars in the score, as raw objects.
export function getBarLists(score: Score) {
  return toRaw(score).staves.flatMap((staff) =>
    withAlternateLines(toRaw(staff)),
  );
}

// The lists that hold a staff's bars: the staff itself and the alternate
// lines of its notes.
export function withAlternateLines(staff: BarList): BarList[] {
  return [
    staff,
    ...toRaw(staff.elements)
      .filter(hasAlternateLines)
      .flatMap((note) => note.alternateLines),
  ];
}

/** A list's bars, not those of its alternate lines, with their positions. */
export function getBars({ elements, startBar }: BarList) {
  const bars: { position: BeatBoundary; bar: Bar }[] = [];
  const add = (
    index: number,
    position: BeatBoundary['position'],
    bar: Bar | null,
  ) => {
    if (bar != null) {
      bars.push({ position: { index, position }, bar });
    }
  };
  add(-1, 'after', startBar);
  toRaw(elements).forEach((element, index) => {
    add(index, 'after', element.barAfter);
    if (element.elementType === ElementType.Note) {
      add(index, 'inside', (element as NoteElement).barInside);
    }
  });
  return bars;
}

/**
 * The changes that give each bar of a list without a type (see Bar.glyph) a
 * plain one of its role, at `height`.
 */
export function getMissingTypeChanges(
  list: BarList,
  height: BarHeight,
): BarChange[] {
  return getBars(list)
    .filter(({ bar }) => bar.glyph === null)
    .map(({ position, bar }) =>
      toBarChange(list, position, {
        ...bar,
        glyph: getPlainGlyph(bar.role, height),
      }),
    );
}

export function hasAlternateLines(
  element: ScoreElement,
): element is NoteElement {
  return (
    element.elementType === ElementType.Note &&
    (element as NoteElement).alternateLines.length > 0
  );
}
