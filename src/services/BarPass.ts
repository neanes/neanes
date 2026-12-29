import { toRaw } from 'vue';

import type { Bar } from '@/models/Bar';
import { BarAutomaticNumbers } from '@/models/Bar';
import type {
  AlternateLineElement,
  MartyriaElement,
  NoteElement,
} from '@/models/Element';
import { ElementType, ScoreElement } from '@/models/Element';
import type { Score } from '@/models/Score';
import { isSectionMarker } from '@/utils/runningMarkers';

import type { BarList } from './BarEditing';
import { hasAlternateLines } from './BarEditing';
import type { BarDrawingStyle } from './BarSlots';
import { placeSlots, resolveGlyphs } from './BarSlots';
import type { ElementBeatCount } from './BeatCounting';
import { countBeats, recountBeats, sameBeatCount } from './BeatCounting';
import { getShownMeasures } from './ImplicitMeasures';
import { markMeasureBreaks } from './MeasureBreaks';
import type { BarStyle, Rederivation } from './MeasureDerivation';
import {
  deriveMeasures,
  findMeasureBreaks,
  lowerBound,
  rederiveSections,
  spliceMeasures,
} from './MeasureDerivation';
import { numbersAreAutomatic, numbersStartMeasures } from './MeasureNumbers';
import type { BarAnalysis } from './NumberedMeasures';

// The pass that runs before every layout: it derives the measures, the bars'
// glyphs and slots (see BarSlots) and the drawn measure numbers. It remembers
// the last pass over each element list, to redo only what an edit affects.

/**
 * Derives the left and right bar slots of every note and martyria from the
 * boundaries (see placeSlots), with glyphs resolved from the measures and the
 * score's bar style (see resolveBarGlyphs). Layout, rendering and export draw
 * these slots.
 *
 * Also sets each element's line-break glyphs and drawn measure number (see
 * getDrawnMeasureNumbers) and returns the elements whose drawn bars or
 * numbers changed, so incremental layout can re-lay them out.
 *
 * Also sets whether a line break after each element splits a measure (see
 * markMeasureBreaks). Those where that changed are added to `breakChanges`, in
 * score order: they are drawn the same, but their lines may break elsewhere.
 *
 * Pass `changes` (see BarChanges) to redo only what an edit affects; a pass
 * without them redoes everything.
 */
export function applyBarSlots(
  elements: readonly ScoreElement[],
  style: BarDrawingStyle,
  changes?: BarChanges,
  startBar: Bar | null = null,
  breakChanges = new Set<ScoreElement>(),
): Set<ScoreElement> {
  const cache = caches.get(elements);
  const reusable =
    changes !== undefined &&
    cache !== undefined &&
    cache.generation === changes.generation &&
    hasStyle(cache, style);
  const result = reusable
    ? applyEdit(elements, startBar, style, cache, changes.objects, breakChanges)
    : applyAll(elements, startBar, style, breakChanges);
  const { analysis, breaks, alternateNotes } = result.state;
  caches.set(elements, {
    generation: nextGeneration++,
    style: pickBarStyle(style),
    elements: elements.slice(),
    startBar,
    analysis,
    breaks,
    alternateNotes,
    pending: new Set(),
  });
  return result.changed;
}

// Whether the last pass saw the same bar between the same two elements, and
// the same neume after it.
export function isBoundaryUnchanged(
  elements: readonly ScoreElement[],
  index: number,
  bar: Bar,
  cache: BarCache,
) {
  const next = elements[index + 1];
  // An element's index is its position in the last pass, unless it moved.
  const previousIndex =
    cache.elements[next.index] === next
      ? next.index
      : cache.elements.indexOf(next);
  const neume =
    next.elementType === ElementType.Note
      ? (next as NoteElement).quantitativeNeume
      : undefined;
  if (
    previousIndex < 0 ||
    barInputs.get(next)?.quantitativeNeume !== neume ||
    cache.elements[previousIndex - 1] !== elements[index]
  ) {
    return false;
  }
  return index < 0
    ? cache.startBar === bar
    : barInputs.get(elements[index])?.barAfter === bar;
}

// Every style field the pass reads.
export const barStyleKeys = [
  'barStylePreset',
  'barPrintBeatNumbers',
  'barAutomaticNumbers',
  'barHeight',
  'barLineBreak',
  'barMartyriaPlacement',
  'barMartyriaIncludesRightAligned',
  'barMeasureSides',
] as const satisfies readonly (keyof BarDrawingStyle)[];

type BarStyleValues = Pick<BarDrawingStyle, (typeof barStyleKeys)[number]>;

/**
 * What changed since the pass that `generation` names (see
 * getBarGeneration): the objects edited since, as incremental layout collects
 * them. Any other pass in between makes the pass redo everything.
 */
export interface BarChanges {
  generation: number;
  objects: Iterable<object>;
}

interface BarState {
  analysis: BarAnalysis;
  /** The positions of the measure breaks. */
  breaks: number[];
  /** The notes with alternate lines. */
  alternateNotes: Set<NoteElement>;
}

/**
 * applyBarSlots for a staff and the alternate lines of its notes.
 * Returns the staff's elements whose drawn bars changed, counting a note
 * whose alternate line changed. See applyBarSlots for `breakChanges`.
 * Alternate lines get no automatic numbers: one often covers part of a measure
 * that the staff already numbers.
 */
export function applyStaffBarSlots(
  { elements, startBar }: BarList,
  style: BarDrawingStyle,
  changes?: BarChanges,
  breakChanges?: Set<ScoreElement>,
): Set<ScoreElement> {
  const changed = applyBarSlots(
    elements,
    style,
    changes,
    startBar,
    breakChanges,
  );
  const alternateStyle = pickStyleWithoutAutomaticNumbers(style);
  for (const note of caches.get(elements)!.alternateNotes) {
    for (const alternateLine of note.alternateLines) {
      const lineChanged = applyBarSlots(
        alternateLine.elements,
        alternateStyle,
        undefined,
        alternateLine.startBar,
      );
      if (lineChanged.size > 0) {
        changed.add(note);
      }
    }
  }
  return changed;
}

// The last pass over each element list, so that the next pass can redo only
// what an edit affects.
interface BarCache extends BarState {
  generation: number;
  style: BarStyleValues;
  elements: ScoreElement[];
  startBar: Bar | null;
  /**
   * Edited objects that may change bars, since the pass (see
   * recordBarEdits); null if unknown.
   */
  pending: Set<object> | null;
}

const caches = new WeakMap<readonly ScoreElement[], BarCache>();

let nextGeneration = 1;

/** Only the style fields that the pass reads. */
export function pickBarStyle(style: BarDrawingStyle) {
  return Object.fromEntries(
    barStyleKeys.map((key) => [key, style[key]]),
  ) as BarStyleValues;
}

/**
 * pickBarStyle for a list that gets no automatic numbers. Where the score's
 * numbers are automatic it has none at all, as stored ones draw nothing.
 */
export function pickStyleWithoutAutomaticNumbers(style: BarDrawingStyle) {
  return {
    ...pickBarStyle(style),
    barAutomaticNumbers: numbersAreAutomatic(style)
      ? null
      : BarAutomaticNumbers.Off,
  };
}

export function hasStyle(cache: BarCache, style: BarDrawingStyle) {
  return barStyleKeys.every((key) => cache.style[key] === style[key]);
}

/** The last pass over `elements`, or undefined if none ran. */
export function getLastPass(elements: readonly ScoreElement[]) {
  return caches.get(elements);
}

/** The generation of the last pass over `elements`, or null if none ran. */
export function getBarGeneration(elements: readonly ScoreElement[]) {
  return caches.get(elements)?.generation ?? null;
}

/**
 * The beat counts and measures from the last applyBarSlots pass over
 * `elements` (null if none ran). Valid while the elements are unchanged since
 * that pass, as they are right after a layout.
 */
export function getLastBarAnalysis(
  elements: readonly ScoreElement[],
): BarAnalysis | null {
  return caches.get(elements)?.analysis ?? null;
}

interface PassResult {
  changed: Set<ScoreElement>;
  state: BarState;
}

function applyAll(
  elements: readonly ScoreElement[],
  startBar: Bar | null,
  style: BarDrawingStyle,
  breakChanges: Set<ScoreElement>,
): PassResult {
  // Beat counting identifies elements by index.
  elements.forEach((element, index) => (element.index = index));

  const counts = countBeats(elements);
  const breaks = findMeasureBreaks(elements);
  const derivation = deriveMeasures(
    { elements, startBar },
    style,
    counts,
    breaks,
  );
  resolveGlyphs(derivation, style);
  const changed = new Set<ScoreElement>();
  placeSlots(
    elements,
    0,
    elements.length,
    derivation,
    style,
    startBar,
    changed,
  );
  const measures = numbersStartMeasures(style)
    ? getShownMeasures(counts, derivation, breaks)
    : derivation.measures;
  markMeasureBreaks(
    elements,
    0,
    elements.length,
    measures,
    counts,
    breakChanges,
  );
  elements.forEach(recordBarInputs);
  return {
    changed,
    state: {
      analysis: {
        counts,
        derivation,
        measures,
      },
      breaks,
      alternateNotes: new Set(elements.filter(hasAlternateLines)),
    },
  };
}

interface EditedRange {
  // The elements [first, end) differ from [first, end - shift) of the last
  // pass. Nothing changed if first >= end and shift is 0.
  first: number;
  end: number;
  shift: number;
}

interface DerivedEdit extends EditedRange {
  counts: ElementBeatCount[];
  rederivation: Rederivation;
  breaks: number[];
}

// Finds the elements that moved or whose bar inputs changed since the pass
// that `cache` records. Writes only the index of those that moved.
export function findEditedRange(
  elements: readonly ScoreElement[],
  startBar: Bar | null,
  cache: BarCache,
  objects: Iterable<object>,
): EditedRange {
  // Elements before `first` and from `end` on are those of the last pass.
  const previous = cache.elements;
  const shorter = Math.min(previous.length, elements.length);
  let first = 0;
  while (first < shorter && previous[first] === elements[first]) {
    first++;
  }
  let same = 0;
  while (
    same < shorter - first &&
    previous[previous.length - 1 - same] ===
      elements[elements.length - 1 - same]
  ) {
    same++;
  }
  const shift = elements.length - previous.length;
  let end = elements.length - same;
  if (first === end && shift === 0) {
    // Nothing moved: only the edited elements below can widen the range.
    first = elements.length;
    end = 0;
  }

  // Lets the moved or added elements be found by index below.
  for (let index = first; index < end; index++) {
    elements[index].index = index;
  }

  // Edited elements still in the list whose bar inputs changed. Layout keeps
  // indices current, so an element's index is its previous position. Adding
  // or removing an alternate line reports the note's list of them, not the
  // note.
  for (const object of objects) {
    const element =
      object instanceof ScoreElement ? object : alternateLineOwners.get(object);
    if (element === undefined || !barInputsChanged(element)) {
      continue;
    }
    const index = element.index;
    const position =
      elements[index] === element
        ? index
        : elements[index + shift] === element
          ? index + shift
          : elements.indexOf(element);
    if (position >= 0) {
      first = Math.min(first, position);
      end = Math.max(end, position + 1);
    }
  }

  // The start bar counts as an input of the first element.
  if (startBar !== cache.startBar && elements.length > 0) {
    first = 0;
    end = Math.max(end, 1);
  }
  return { first, end, shift };
}

// Derives the measures around what changed since the pass that `cache`
// records, without writing to the elements other than their index. Returns
// 'unchanged' if no bar input changed.
export function deriveEdit(
  elements: readonly ScoreElement[],
  startBar: Bar | null,
  style: BarStyle,
  cache: BarCache,
  objects: Iterable<object>,
): DerivedEdit | 'unchanged' {
  const { first, end, shift } = findEditedRange(
    elements,
    startBar,
    cache,
    objects,
  );
  const { analysis } = cache;
  if (first >= end && shift === 0) {
    return 'unchanged';
  }

  const previousEnd = end - shift;
  const added = findMeasureBreaks(elements, first, end);
  const before = lowerBound(cache.breaks, (index) => index < first);
  const beyond = lowerBound(cache.breaks, (index) => index < previousEnd);
  const breaks = [
    ...cache.breaks.slice(0, before),
    ...added,
    ...cache.breaks.slice(beyond).map((index) => index + shift),
  ];

  const recount = recountBeats(
    elements,
    analysis.counts,
    first,
    end,
    previousEnd,
  );
  // Only elements whose counts differ widen the edit.
  const recounted = (position: number) =>
    !sameBeatCount(
      recount.counts[position],
      analysis.counts[position < first ? position : position - shift],
    );
  let from = first;
  for (let position = recount.from; position < first; position++) {
    if (recounted(position)) {
      from = position;
      break;
    }
  }
  let to = end;
  for (let position = recount.to - 1; position >= end; position--) {
    if (recounted(position)) {
      to = position + 1;
      break;
    }
  }
  const rederivation = rederiveSections(
    { elements, startBar },
    style,
    recount.counts,
    analysis.derivation,
    { from, to, shift },
    breaks,
    cache.breaks,
  );
  return {
    first,
    end,
    shift,
    counts: recount.counts,
    rederivation,
    breaks,
  };
}

// Redoes only what the edit affects.
function applyEdit(
  elements: readonly ScoreElement[],
  startBar: Bar | null,
  style: BarDrawingStyle,
  cache: BarCache,
  objects: Iterable<object>,
  breakChanges: Set<ScoreElement>,
): PassResult {
  const edit = deriveEdit(elements, startBar, style, cache, objects);
  if (edit === 'unchanged') {
    return { changed: new Set(), state: cache };
  }
  const { first, end, shift, counts, rederivation, breaks } = edit;

  const alternateNotes = new Set(cache.alternateNotes);
  for (let index = first; index < end - shift; index++) {
    alternateNotes.delete(cache.elements[index] as NoteElement);
  }
  for (let index = first; index < end; index++) {
    const element = elements[index];
    if (hasAlternateLines(element)) {
      alternateNotes.add(element);
    }
  }

  const { derivation, range } = rederivation;
  resolveGlyphs(rederivation.changed, style);
  const changed = new Set<ScoreElement>();
  // A bar after element K draws on K - 1 to K + 2 (see placeSlots).
  placeSlots(
    elements,
    Math.max(0, range.first - 1),
    Math.min(elements.length, range.end + 2),
    derivation,
    style,
    startBar,
    changed,
  );
  // The inputs of the other elements are as the last pass recorded them.
  elements.slice(first, end).forEach(recordBarInputs);
  changed.forEach(recordBarInputs);
  const measures = numbersStartMeasures(style)
    ? spliceMeasures(
        cache.analysis.measures,
        getShownMeasures(counts, derivation, breaks, range.first, range.end),
        range,
      )
    : derivation.measures;
  markMeasureBreaks(
    elements,
    range.first,
    range.end,
    measures,
    counts,
    breakChanges,
  );
  return {
    changed,
    state: {
      analysis: {
        counts,
        derivation,
        measures,
      },
      breaks,
      alternateNotes,
    },
  };
}

/**
 * Notes the objects an edit changed (null when unknown), so that
 * getBarSettlements and getNumberBars look only near the edits since the
 * last pass.
 */
export function recordBarEdits(
  score: Score,
  objects: readonly object[] | null,
) {
  // Checked once here rather than for every staff: a score can have many
  // footnotes, and most edits change no bar input.
  const edited =
    objects
      ?.map((object) => toRaw(object))
      .filter(
        (object) =>
          !(object instanceof ScoreElement) || barInputsChanged(object),
      ) ?? null;
  if (edited?.length === 0) {
    return;
  }
  for (const staff of toRaw(score).staves) {
    const cache = caches.get(toRaw(staff).elements);
    if (cache === undefined) {
      continue;
    }
    if (edited === null) {
      cache.pending = null;
    } else {
      edited.forEach((object) => cache.pending?.add(object));
    }
  }
}

// The alternate lines of a staff's notes that the edits reach.
export function getEditedAlternateLines(
  elements: readonly ScoreElement[],
  cache: BarCache,
  pending: ReadonlySet<object>,
): AlternateLineElement[] {
  const notes = new Set(cache.alternateNotes);
  for (const object of pending) {
    const note =
      object instanceof ScoreElement ? object : alternateLineOwners.get(object);
    if (note !== undefined && hasAlternateLines(note)) {
      notes.add(note);
    }
  }
  return [...notes].flatMap((note) => {
    const noteEdited = pending.has(note) || pending.has(note.alternateLines);
    const lines = note.alternateLines.filter(
      (line) =>
        noteEdited ||
        pending.has(line) ||
        pending.has(line.elements) ||
        line.elements.some((element) => pending.has(element)),
    );
    return lines.length > 0 && elements.includes(note) ? lines : [];
  });
}

export function deriveList(list: BarList, style: BarStyle) {
  const elements = toRaw(list.elements);
  // Beat counting identifies elements by index.
  elements.forEach((element, index) => (element.index = index));
  return deriveMeasures({ elements, startBar: list.startBar }, style);
}

// What the pass reads from an element, and the slots it writes that undo
// can restore (see restoreNotationState), as the last pass left them.
const barInputs = new WeakMap<ScoreElement, Record<string, unknown>>();

function getBarInputs(element: ScoreElement): Record<string, unknown> {
  const { barAfter } = element;
  const sectionMarker = isSectionMarker(element);
  if (element.elementType === ElementType.Note) {
    const note = element as NoteElement;
    return {
      barAfter,
      sectionMarker,
      barInside: note.barInside,
      measureNumber: note.measureNumber,
      quantitativeNeume: note.quantitativeNeume,
      timeNeume: note.timeNeume,
      gorgonNeume: note.gorgonNeume,
      secondaryGorgonNeume: note.secondaryGorgonNeume,
      // The list itself too: a new list must be recorded in
      // alternateLineOwners.
      alternateLines: note.alternateLines,
      hasAlternateLines: note.alternateLines.length > 0,
      measureBarLeft: note.measureBarLeft,
      measureBarRight: note.measureBarRight,
    };
  }
  if (element.elementType === ElementType.Martyria) {
    const martyria = element as MartyriaElement;
    return {
      barAfter,
      sectionMarker,
      alignRight: martyria.alignRight,
      hasTempoAbove: martyria.tempo != null,
      measureBarLeft: martyria.measureBarLeft,
      measureBarRight: martyria.measureBarRight,
    };
  }
  return { barAfter, sectionMarker };
}

// The note owning each list of alternate lines the pass has seen.
const alternateLineOwners = new WeakMap<object, NoteElement>();

function recordBarInputs(element: ScoreElement) {
  barInputs.set(element, getBarInputs(element));
  if (element.elementType === ElementType.Note) {
    const note = element as NoteElement;
    alternateLineOwners.set(note.alternateLines, note);
  }
}

// Whether an element's bar inputs differ from what the last pass saw.
function barInputsChanged(element: ScoreElement) {
  const recorded = barInputs.get(element);
  if (recorded === undefined) {
    return true;
  }
  const inputs = getBarInputs(element);
  return Object.keys(inputs).some((key) => inputs[key] !== recorded[key]);
}
