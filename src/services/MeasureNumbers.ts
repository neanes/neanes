import type { Bar } from '@/models/Bar';
import { BarRole, measureNumberBeats } from '@/models/Bar';
import type { NoteElement, ScoreElement } from '@/models/Element';
import type { MeasureNumber } from '@/models/Neumes';
import type { PageSetup } from '@/models/PageSetup';

import type { BarList } from './BarEditing';
import { getBarAt, isNote } from './BarEditing';
import type { Beats } from './BeatCounting';
import { countBeatsAround } from './BeatCounting';
import type { BarStyle, Measure, MeasureDerivation } from './MeasureDerivation';
import {
  after,
  beatNumbersAreCounted,
  deriveMeasures,
  getMeasureSource,
  hasMeasureNumber,
  isMeasureBreak,
  startsAtNumber,
} from './MeasureDerivation';

// Typed measure numbers (Simonos Petras): a number on a neume starts a
// measure of that many beats there. The number itself is the measure's start
// boundary, and its end follows from the beats; no bar is stored for either.

export type MeasureNumberStyle = Pick<
  PageSetup,
  | 'barStylePreset'
  | 'barUnbarredStretch'
  | 'barNumberEveryMeasure'
  | 'barPrintBeatNumbers'
>;

const beatsToNumber = new Map(
  (Object.entries(measureNumberBeats) as [MeasureNumber, number][]).map(
    ([number, beats]) => [beats, number],
  ),
);

// Whether a measure edge follows the element or sits inside it.
function endsMeasure(element: ScoreElement) {
  return (
    element.barAfter?.role === BarRole.MeasureEdge ||
    (isNote(element) && element.barInside?.role === BarRole.MeasureEdge)
  );
}

/** Whether typed numbers start measures in this style. */
export function numbersStartMeasures(style: BarStyle) {
  return getMeasureSource(style) === 'typedNumbers';
}

/**
 * Whether the beat numbers on the neumes are only for editing: they start
 * measures, but are not drawn in the score (see barPrintBeatNumbers).
 */
export function numbersAreHidden(style: MeasureNumberStyle) {
  return numbersStartMeasures(style) && !style.barPrintBeatNumbers;
}

/** The number for a count of beats, if it is a whole 2 to 8. */
export function getNumberForBeats(beats: Beats) {
  return beats == null ? null : (beatsToNumber.get(beats) ?? null);
}

/** The first note that starts at or after the measure's start. */
function firstNoteIndex(elements: readonly ScoreElement[], measure: Measure) {
  for (
    let index = measure.start.index + 1;
    index <= measure.end.index;
    index++
  ) {
    if (isNote(elements[index])) {
      return index;
    }
  }
  return null;
}

/** The number a measure's count draws, if there is a glyph for it. */
function countedNumber(measure: Measure) {
  return getNumberForBeats(measure.beats);
}

/**
 * The index of the note "Number every measure" numbers in the measure, or
 * null. A typed number on that note changes nothing.
 */
export function getEveryMeasureNumberIndex(
  elements: readonly ScoreElement[],
  measure: Measure,
  style: MeasureNumberStyle,
) {
  return beatNumbersAreCounted(style) &&
    style.barNumberEveryMeasure &&
    measure.endBar &&
    countedNumber(measure) != null
    ? firstNoteIndex(elements, measure)
    : null;
}

/** A typed number to write on a note (null removes it). */
export interface MeasureNumberChange {
  note: NoteElement;
  measureNumber: MeasureNumber | null;
  /** The note's measureNumberPending; unchanged if left out. */
  measureNumberPending?: boolean;
}

/**
 * The changes that choosing a number on a note makes where beat numbers are
 * counted (see beatNumbersAreCounted). Any number asks for the count of the
 * note's measure, so it goes on the measure's first note, or every number in
 * the measure is removed if it has any. Outside a measure (null) the note
 * itself is toggled.
 *
 * Where "Number every measure" already numbers the measure, only numbers
 * drawn on its other notes are removed. Empty when there are none.
 */
export function getCountedNumberToggle(
  elements: readonly ScoreElement[],
  measure: Measure | null,
  note: NoteElement,
  style: MeasureNumberStyle,
  number: MeasureNumber,
): MeasureNumberChange[] {
  if (measure == null) {
    return [
      { note, measureNumber: note.measureNumber == null ? number : null },
    ];
  }
  const automatic = getEveryMeasureNumberIndex(elements, measure, style);
  const removals: MeasureNumberChange[] = [];
  for (
    let index = measure.start.index + 1;
    index <= measure.end.index;
    index++
  ) {
    const element = elements[index];
    if (
      index !== automatic &&
      isNote(element) &&
      element.measureNumber != null
    ) {
      removals.push({ note: element, measureNumber: null });
    }
  }
  if (automatic != null || removals.length > 0) {
    return removals;
  }
  const first = firstNoteIndex(elements, measure);
  return [
    {
      note: first == null ? note : (elements[first] as NoteElement),
      measureNumber: number,
    },
  ];
}

/**
 * The number each note in [from, to) draws (or more):
 *
 * - Where numbers are typed (see beatNumbersAreCounted), a typed number draws
 *   as typed, or not at all where numbers are hidden (see numbersAreHidden).
 * - Where they are counted, a typed number asks for its measure's count: it
 *   draws the beats of the measure the note starts in, whatever was typed,
 *   when the count is a whole 2 to 8 (the numbers there are glyphs for). An
 *   open measure draws its count so far.
 * - With "Number every measure" on as well, each closed measure draws its
 *   count on its first neume too. An open measure is skipped: its count
 *   would change while typing.
 *
 * Only the measures holding notes in [from, to) are read, so incremental
 * layout pays for the notes it redoes.
 */
export function getDrawnMeasureNumbers(
  elements: readonly ScoreElement[],
  derivation: Pick<MeasureDerivation, 'measures'>,
  style: MeasureNumberStyle,
  from = 0,
  to = elements.length,
): Map<NoteElement, MeasureNumber> {
  const drawn = new Map<NoteElement, MeasureNumber>();

  if (numbersAreHidden(style)) {
    return drawn;
  }
  if (!beatNumbersAreCounted(style)) {
    for (let index = from; index < to; index++) {
      const element = elements[index];
      if (isNote(element) && element.measureNumber != null) {
        drawn.set(element, element.measureNumber);
      }
    }
    return drawn;
  }

  for (const measure of derivation.measures) {
    const number = countedNumber(measure);
    if (number == null) {
      continue;
    }
    // A note starts in the measure when it lies in (start.index, end.index]:
    // a note split by the start boundary starts in the measure before.
    const first = Math.max(from, measure.start.index + 1);
    const last = Math.min(to - 1, measure.end.index);
    for (let index = first; index <= last; index++) {
      const element = elements[index];
      if (isNote(element) && element.measureNumber != null) {
        drawn.set(element, number);
      }
    }
    const index = getEveryMeasureNumberIndex(elements, measure, style);
    if (index != null && index >= from && index < to) {
      drawn.set(elements[index] as NoteElement, number);
    }
  }

  return drawn;
}

/**
 * A typed number to write when counting stops (null removes it), with its
 * offsets.
 */
export interface CountedMeasureNumber {
  note: NoteElement;
  measureNumber: MeasureNumber | null;
  offsetX: number | null;
  offsetY: number | null;
}

interface TargetNumber {
  measureNumber: MeasureNumber;
  // The note whose offsets the number keeps.
  from: NoteElement;
}

/**
 * The numbers that a style change would draw although they were hidden (see
 * numbersAreHidden), which go. Covers the alternate lines of the notes too.
 * Where numbers start measures in the new style as well, its own option says
 * whether they are drawn.
 */
export function getHiddenNumberRemovals(
  { elements }: BarList,
  previous: MeasureNumberStyle,
  next: BarStyle,
): CountedMeasureNumber[] {
  if (!numbersAreHidden(previous) || numbersStartMeasures(next)) {
    return [];
  }
  return elements
    .filter(isNote)
    .flatMap((note) => [
      ...(note.measureNumber == null
        ? []
        : [{ note, measureNumber: null, offsetX: null, offsetY: null }]),
      ...note.alternateLines.flatMap((line) =>
        getHiddenNumberRemovals(line, previous, next),
      ),
    ]);
}

/**
 * The typed numbers to write when a style change stops counting them (see
 * beatNumbersAreCounted), so the score looks the same:
 *
 * - Where typed numbers start measures (see numbersStartMeasures), each
 *   measure that draws a number gets its count on its first note, keeping
 *   the offsets of the number drawn there or else of its first typed number,
 *   so the measure keeps its length. A measure starting inside a neume is
 *   left unnumbered (see getMeasureStartNumbers).
 * - Otherwise (None, or bars not printed) every drawn number is written where
 *   it is drawn.
 *
 * Every other typed number is removed with its offsets: it draws nothing
 * while counted, and would draw or start a measure once typed. Covers the
 * alternate lines of the notes too. Derives each list that can draw a number
 * once, so call it only when counting stops; the change lays out the score
 * again anyway.
 */
export function getCountedMeasureNumbers(
  list: BarList,
  previous: MeasureNumberStyle,
  next: BarStyle,
): CountedMeasureNumber[] {
  const result: CountedMeasureNumber[] = [];
  if (!beatNumbersAreCounted(previous) || beatNumbersAreCounted(next)) {
    return result;
  }
  const startsMeasures = numbersStartMeasures(next);

  const visit = (visited: BarList) => {
    const { elements } = visited;
    let typed = false;
    const withAlternates: NoteElement[] = [];
    for (const element of elements) {
      if (isNote(element)) {
        typed ||= element.measureNumber != null;
        if (element.alternateLines.length > 0) {
          withAlternates.push(element);
        }
      }
    }

    if (typed || previous.barNumberEveryMeasure) {
      // Beat counting identifies elements by index.
      elements.forEach((element, index) => (element.index = index));
      const derivation = deriveMeasures(visited, previous);
      const targets = startsMeasures
        ? getMeasureStartNumbers(elements, derivation, previous)
        : getDrawnTargets(elements, derivation, previous);
      for (const element of elements) {
        if (!isNote(element)) {
          continue;
        }
        const target = targets.get(element);
        if (target != null) {
          write(
            element,
            target.measureNumber,
            target.from.measureNumberOffsetX,
            target.from.measureNumberOffsetY,
          );
        } else if (element.measureNumber != null) {
          write(element, null, null, null);
        }
      }
    }

    for (const note of withAlternates) {
      note.alternateLines.forEach(visit);
    }
  };
  const write = (
    note: NoteElement,
    measureNumber: MeasureNumber | null,
    offsetX: number | null,
    offsetY: number | null,
  ) => {
    if (
      note.measureNumber !== measureNumber ||
      note.measureNumberOffsetX !== offsetX ||
      note.measureNumberOffsetY !== offsetY
    ) {
      result.push({ note, measureNumber, offsetX, offsetY });
    }
  };
  visit(list);
  return result;
}

// Each drawn number, kept where it is drawn.
function getDrawnTargets(
  elements: readonly ScoreElement[],
  derivation: MeasureDerivation,
  style: MeasureNumberStyle,
) {
  const targets = new Map<NoteElement, TargetNumber>();
  for (const [note, measureNumber] of getDrawnMeasureNumbers(
    elements,
    derivation,
    style,
  )) {
    targets.set(note, { measureNumber, from: note });
  }
  return targets;
}

// Each counted measure's number, on its first note (see
// getCountedMeasureNumbers). Matches getDrawnMeasureNumbers: a measure draws
// a number when a note starting in it has one, or when it is closed and
// "Number every measure" is on. A typed number cannot start a measure inside
// a neume, so a measure starting at a bar inside one gets no number rather
// than one starting a measure of the wrong length.
function getMeasureStartNumbers(
  elements: readonly ScoreElement[],
  derivation: MeasureDerivation,
  style: MeasureNumberStyle,
) {
  const targets = new Map<NoteElement, TargetNumber>();
  for (const measure of derivation.measures) {
    const measureNumber = countedNumber(measure);
    if (measureNumber == null || measure.start.position === 'inside') {
      continue;
    }
    const first = firstNoteIndex(elements, measure);
    if (first == null) {
      continue;
    }
    // The number keeps the offsets of the one drawn on the first note, or
    // else of the first typed number.
    const firstNote = elements[first] as NoteElement;
    let from =
      firstNote.measureNumber != null ||
      getEveryMeasureNumberIndex(elements, measure, style) != null
        ? firstNote
        : null;
    for (
      let index = first + 1;
      from == null && index <= measure.end.index;
      index++
    ) {
      const element = elements[index];
      if (isNote(element) && element.measureNumber != null) {
        from = element;
      }
    }
    if (from != null) {
      targets.set(firstNote, { measureNumber, from });
    }
  }
  return targets;
}

/**
 * Measures that start at a number (see startsAtNumber) with no bar there,
 * inside their section: with bars on both sides of a measure, a bar is drawn
 * at their start. A measure at the very start of a section gets none.
 */
export function getTypedMeasureStarts(
  elements: readonly ScoreElement[],
  derivation: Pick<MeasureDerivation, 'measures'>,
): Measure[] {
  return derivation.measures.filter(
    (measure) =>
      startsAtNumber(measure) &&
      !measure.startBar &&
      measure.start.position === 'after' &&
      measure.start.index >= 0 &&
      !isMeasureBreak(elements[measure.start.index]),
  );
}

/** A number moving to another note when its neume is deleted. */
export interface MeasureNumberMove {
  note: NoteElement;
  measureNumber: MeasureNumber | null;
  pending: boolean;
  offsetX: number | null;
  offsetY: number | null;
}

// Whether a numbered measure that starts at the note at `index` ends before
// the note at `next`: where its number's beats run out, or with a stored bar.
function endsBefore(
  elements: readonly ScoreElement[],
  index: number,
  next: number,
) {
  for (let between = index; between < next; between++) {
    if (endsMeasure(elements[between])) {
      return true;
    }
  }
  const { measureNumber } = elements[index] as NoteElement;
  if (measureNumber == null) {
    return false;
  }
  const beats = measureNumberBeats[measureNumber];
  const countOf = countBeatsAround(elements, index, next);
  let total = 0;
  for (let between = index; between < next && total < beats; between++) {
    total += countOf(between)?.duration ?? 0;
  }
  return total >= beats;
}

/**
 * The bar before a run of removed elements first..last that holds the whole of
 * a numbered measure up to the bar after it: that bar goes with the measure, so
 * the bar before the run stays as it is. Undefined for the usual rule (see
 * getBarChangesForRemoval).
 */
export function getNumberedBarBeforeRun(
  list: BarList,
  first: number,
  last: number,
): Bar | null | undefined {
  const { elements } = list;
  if (elements[last].barAfter?.role !== BarRole.MeasureEdge) {
    return undefined;
  }
  let lastNote: number | null = null;
  for (let index = last; index >= first; index--) {
    const element = elements[index];
    if (
      isMeasureBreak(element) ||
      (index < last && element.barAfter?.role === BarRole.MeasureEdge)
    ) {
      return undefined;
    }
    if (!isNote(element)) {
      continue;
    }
    lastNote ??= index;
    if (hasMeasureNumber(element)) {
      return endsBefore(elements, index, lastNote)
        ? undefined
        : getBarAt(list, after(first - 1));
    }
    if (element.barInside?.role === BarRole.MeasureEdge) {
      return undefined;
    }
  }
  return undefined;
}

/**
 * Deleting a numbered neume moves its number to the next neume that
 * survives, so the measure keeps its start. The number (with its offsets) is
 * dropped if that neume already has one or is past the end of the measure, if
 * a section marker comes first, or if no neume follows. A measure that waits
 * for its number moves its start the same way. Only where numbers start
 * measures (see numbersStartMeasures); elsewhere a number is a mark and goes
 * with its neume.
 */
export function getMeasureNumberMovesForRemoval(
  elements: readonly ScoreElement[],
  removed: ReadonlySet<ScoreElement>,
  style: MeasureNumberStyle,
): MeasureNumberMove[] {
  if (!numbersStartMeasures(style)) {
    return [];
  }

  const moves: MeasureNumberMove[] = [];
  const taken = new Set<NoteElement>();

  elements.forEach((element, index) => {
    if (!removed.has(element) || !isNote(element)) {
      return;
    }
    if (!hasMeasureNumber(element)) {
      return;
    }
    for (let next = index + 1; next < elements.length; next++) {
      const candidate = elements[next];
      if (removed.has(candidate) || !isNote(candidate)) {
        if (isMeasureBreak(candidate) && !removed.has(candidate)) {
          return;
        }
        // Another number takes over from here.
        if (isNote(candidate) && hasMeasureNumber(candidate)) {
          return;
        }
        continue;
      }
      if (
        !hasMeasureNumber(candidate) &&
        !taken.has(candidate) &&
        !endsBefore(elements, index, next)
      ) {
        taken.add(candidate);
        moves.push({
          note: candidate,
          measureNumber: element.measureNumber,
          pending: element.measureNumberPending,
          offsetX: element.measureNumberOffsetX,
          offsetY: element.measureNumberOffsetY,
        });
      }
      return;
    }
  });

  return moves;
}
