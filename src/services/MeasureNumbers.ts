import { BarAutomaticNumbers, measureNumberBeats } from '@/models/Bar';
import type { NoteElement, ScoreElement } from '@/models/Element';
import type { MeasureNumber } from '@/models/Neumes';
import type { PageSetup } from '@/models/PageSetup';

import type { BarList } from './BarEditing';
import { isMeasureEdge, isNote } from './BarEditing';
import type { Beats } from './BeatCounting';
import type { BarStyle, Measure, MeasureDerivation } from './MeasureDerivation';
import {
  beatNumbersAreCounted,
  deriveMeasures,
  findFirstNote,
  getMeasureSource,
  getNumberRange,
  isMeasureBreak,
} from './MeasureDerivation';

// Typed measure numbers (Simonos Petras): a number on a neume starts a
// measure of that many beats there. The measure's bars are stored at both ends
// once its beats are there (see NumberedMeasures).

export type MeasureNumberStyle = Pick<
  PageSetup,
  'barStylePreset' | 'barPrintBeatNumbers' | 'barAutomaticNumbers'
>;

const beatsToNumber = new Map(
  (Object.entries(measureNumberBeats) as [MeasureNumber, number][]).map(
    ([number, beats]) => [beats, number],
  ),
);

// Whether a measure edge follows the element or sits inside it.
function endsMeasure(element: ScoreElement) {
  return (
    isMeasureEdge(element.barAfter) ||
    (isNote(element) && isMeasureEdge(element.barInside))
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

/** The number for a count of beats, if it is a whole 2 to 12. */
export function getNumberForBeats(beats: Beats) {
  return beats == null ? null : (beatsToNumber.get(beats) ?? null);
}

/** The number a measure's count draws, if there is a number for it. */
function countedNumber(measure: Measure) {
  return getNumberForBeats(measure.beats);
}

/** The style with only typed numbers drawn (see barAutomaticNumbers). */
export function withoutAutomaticNumbers<T extends MeasureNumberStyle>(
  style: T,
): T {
  return { ...style, barAutomaticNumbers: BarAutomaticNumbers.Off };
}

/**
 * Whether a measure is numbered without a typed number. One still open is not,
 * as its count would change while the user types.
 */
function isNumberedAutomatically(
  measure: Measure,
  { barAutomaticNumbers }: MeasureNumberStyle,
) {
  if (!measure.endBar || measure.beats == null) {
    return false;
  }
  switch (barAutomaticNumbers) {
    case BarAutomaticNumbers.Off:
      return false;
    case BarAutomaticNumbers.MoreThanFour:
      return measure.beats > 4;
    case BarAutomaticNumbers.OtherThanFour:
      return measure.beats !== 4;
  }
}

/** Whether a note of the measure has a typed number. */
function hasTypedNumber(elements: readonly ScoreElement[], measure: Measure) {
  const { first, last } = getNumberRange(measure);
  for (let index = first; index <= last; index++) {
    const element = elements[index];
    if (isNote(element) && element.measureNumber != null) {
      return true;
    }
  }
  return false;
}

/**
 * The number to choose on a note when a key that has `numbers` is pressed: the
 * one after the current number, or the first. After the last it is the current
 * number again, since choosing that removes it.
 */
export function getNextMeasureNumber(
  current: MeasureNumber | null,
  numbers: readonly MeasureNumber[],
) {
  const index = current == null ? -1 : numbers.indexOf(current);
  return numbers[Math.min(index + 1, numbers.length - 1)];
}

/** A typed number to write on a note (null removes it). */
export interface MeasureNumberChange {
  note: NoteElement;
  measureNumber: MeasureNumber | null;
}

/**
 * The number each note in [from, to) draws (or more):
 *
 * - Where numbers are typed (see beatNumbersAreCounted), a typed number draws
 *   as typed, or not at all where numbers are hidden (see numbersAreHidden).
 *   A marked measure without one draws its count on its first note, if that
 *   is a whole 2 to 12.
 * - Where they are counted, a typed number asks for its measure's count: it
 *   draws the beats of the note's measure (see getNumberRange), whatever was
 *   typed, when the count is a whole 2 to 12 (the numbers there are). An open
 *   measure draws its count so far. A closed measure without a typed number
 *   can draw its count on its first note (see barAutomaticNumbers).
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
    if (numbersStartMeasures(style)) {
      for (const measure of derivation.measures) {
        const number = countedNumber(measure);
        const first = findFirstNote(elements, measure);
        if (number != null && first != null && first >= from && first < to) {
          drawn.set(elements[first] as NoteElement, number);
        }
      }
    }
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
    const range = getNumberRange(measure);
    const first = Math.max(from, range.first);
    const last = Math.min(to - 1, range.last);
    for (let index = first; index <= last; index++) {
      const element = elements[index];
      if (isNote(element) && element.measureNumber != null) {
        drawn.set(element, number);
      }
    }
    if (
      isNumberedAutomatically(measure, style) &&
      !hasTypedNumber(elements, measure)
    ) {
      const note = findFirstNote(elements, measure);
      if (note != null && note >= from && note < to) {
        drawn.set(elements[note] as NoteElement, number);
      }
    }
  }

  return drawn;
}

/** A typed number to write on a note (null removes it), with its offsets. */
interface PlacedNumberChange extends MeasureNumberChange {
  offsetX: number | null;
  offsetY: number | null;
}

type TargetNumber = Omit<PlacedNumberChange, 'note'>;

/** The note fields that a change sets. */
export function getNumberValues({
  measureNumber,
  offsetX,
  offsetY,
}: PlacedNumberChange) {
  return {
    measureNumber,
    measureNumberOffsetX: offsetX,
    measureNumberOffsetY: offsetY,
  };
}

// Whether a style change would draw numbers that were hidden.
function showsHiddenNumbers(previous: MeasureNumberStyle, next: BarStyle) {
  return numbersAreHidden(previous) && !numbersStartMeasures(next);
}

function stopsCounting(previous: BarStyle, next: BarStyle) {
  return beatNumbersAreCounted(previous) && !beatNumbersAreCounted(next);
}

/** Whether a style change can change numbers (see getNumberChangesForStyle). */
export function styleChangesNumbers(
  previous: MeasureNumberStyle,
  next: BarStyle,
) {
  return showsHiddenNumbers(previous, next) || stopsCounting(previous, next);
}

/**
 * What a style change does to the numbers of a list: counted ones are kept
 * when counting stops (see getCountedMeasureNumbers), and hidden ones that
 * the new style would draw go (see getHiddenNumberRemovals).
 */
export function getNumberChangesForStyle(
  list: BarList,
  previous: MeasureNumberStyle,
  next: BarStyle,
): PlacedNumberChange[] {
  return [
    ...getCountedMeasureNumbers(list, previous, next),
    ...getHiddenNumberRemovals(list, previous, next),
  ];
}

/**
 * The numbers that a style change would draw although they were hidden (see
 * numbersAreHidden), which go. Covers the alternate lines of the notes too.
 * Where numbers start measures in the new style as well, its own option says
 * whether they are drawn.
 */
function getHiddenNumberRemovals(
  { elements }: BarList,
  previous: MeasureNumberStyle,
  next: BarStyle,
): PlacedNumberChange[] {
  if (!showsHiddenNumbers(previous, next)) {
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
 *   measure that draws a number gets its count on its first note, so the
 *   measure keeps its length. A number already there keeps its offsets.
 * - Otherwise (Bars Only) every drawn number is written where it is drawn.
 *
 * Automatic numbers are not kept: nothing on the notes asks for them. Every
 * other typed number is removed with its offsets: it draws nothing
 * while counted, and would draw or start a measure once typed. Covers the
 * alternate lines of the notes too. Derives each list that can draw a number
 * once, so call it only when counting stops; the change lays out the score
 * again anyway.
 */
export function getCountedMeasureNumbers(
  list: BarList,
  previous: MeasureNumberStyle,
  next: BarStyle,
): PlacedNumberChange[] {
  const result: PlacedNumberChange[] = [];
  if (!stopsCounting(previous, next)) {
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

    if (typed) {
      // Beat counting identifies elements by index.
      elements.forEach((element, index) => (element.index = index));
      const derivation = deriveMeasures(visited, previous);
      const targets = startsMeasures
        ? getMeasureStartNumbers(elements, derivation)
        : getDrawnTargets(elements, derivation, previous);
      for (const element of elements) {
        if (!isNote(element)) {
          continue;
        }
        const target = targets.get(element);
        if (target != null) {
          write(element, target.measureNumber, target.offsetX, target.offsetY);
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

// Each drawn number that was typed, kept where it is drawn.
function getDrawnTargets(
  elements: readonly ScoreElement[],
  derivation: MeasureDerivation,
  style: MeasureNumberStyle,
) {
  const targets = new Map<NoteElement, TargetNumber>();
  for (const [note, measureNumber] of getDrawnMeasureNumbers(
    elements,
    derivation,
    withoutAutomaticNumbers(style),
  )) {
    targets.set(note, {
      measureNumber,
      offsetX: note.measureNumberOffsetX,
      offsetY: note.measureNumberOffsetY,
    });
  }
  return targets;
}

// Each counted measure's number, on its first note (see
// getCountedMeasureNumbers), when one of its notes has a typed one.
function getMeasureStartNumbers(
  elements: readonly ScoreElement[],
  derivation: MeasureDerivation,
) {
  const targets = new Map<NoteElement, TargetNumber>();
  for (const measure of derivation.measures) {
    const measureNumber = countedNumber(measure);
    if (measureNumber == null) {
      continue;
    }
    const first = findFirstNote(elements, measure);
    if (first == null) {
      continue;
    }
    if (!hasTypedNumber(elements, measure)) {
      continue;
    }
    // Offsets fit the note they were set on, so a number that moves drops them.
    const note = elements[first] as NoteElement;
    const stays = note.measureNumber != null;
    targets.set(note, {
      measureNumber,
      offsetX: stays ? note.measureNumberOffsetX : null,
      offsetY: stays ? note.measureNumberOffsetY : null,
    });
  }
  return targets;
}

/**
 * Deleting a numbered neume moves its number to the next neume that
 * survives, so the measure keeps its start. The number (with its offsets) is
 * dropped if that neume already has one or the measure ends before or inside
 * it, if a section marker comes first, or if no neume follows. Only where
 * numbers start measures (see numbersStartMeasures); elsewhere a number is a
 * mark and goes with its neume.
 */
export function getMeasureNumberMovesForRemoval(
  elements: readonly ScoreElement[],
  removed: ReadonlySet<ScoreElement>,
  style: MeasureNumberStyle,
): PlacedNumberChange[] {
  if (!numbersStartMeasures(style)) {
    return [];
  }

  const moves: PlacedNumberChange[] = [];

  elements.forEach((element, index) => {
    if (!removed.has(element) || !isNote(element)) {
      return;
    }
    if (element.measureNumber == null) {
      return;
    }
    for (let next = index + 1; next < elements.length; next++) {
      const candidate = elements[next];
      if (removed.has(candidate) || !isNote(candidate)) {
        if (isMeasureBreak(candidate) && !removed.has(candidate)) {
          return;
        }
        // Another number takes over from here.
        if (isNote(candidate) && candidate.measureNumber != null) {
          return;
        }
        continue;
      }
      if (
        candidate.measureNumber == null &&
        // The bar inside the numbered neume itself starts the measure.
        !isMeasureEdge(element.barAfter) &&
        !elements.slice(index + 1, next).some(endsMeasure) &&
        !isMeasureEdge(candidate.barInside)
      ) {
        moves.push({
          note: candidate,
          measureNumber: element.measureNumber,
          offsetX: element.measureNumberOffsetX,
          offsetY: element.measureNumberOffsetY,
        });
      }
      return;
    }
  });

  return moves;
}
