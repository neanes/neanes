import { BarAutomaticNumbers, measureNumberBeats } from '@/models/Bar';
import type { NoteElement, ScoreElement } from '@/models/Element';
import type { MeasureNumber, StoredMeasureNumber } from '@/models/Neumes';
import { COUNTED_NUMBER } from '@/models/Neumes';
import type { PageSetup } from '@/models/PageSetup';

import type { BarList } from './BarEditing';
import { isMeasureEdge, isNote } from './BarEditing';
import type { Beats, ElementBeatCount } from './BeatCounting';
import { beatsBetween, countBeats } from './BeatCounting';
import type { BarStyle, Measure, MeasureDerivation } from './MeasureDerivation';
import {
  beatNumbersAreCounted,
  deriveMeasures,
  findFirstNote,
  getMeasureSource,
  getNumberedStart,
  getNumberRange,
  isMeasureBreak,
} from './MeasureDerivation';

// Typed measure numbers (Simonos Petras): a number on a neume starts a
// measure of that many beats there. The measure's bars are stored at both ends
// once its beats are there (see NumberedMeasures).

export type MeasureNumberStyle = Pick<
  PageSetup,
  'barStylePreset' | 'barPrintBeatNumbers'
>;

/** What decides the numbers drawn (see getDrawnMeasureNumbers). */
export type DrawnNumberStyle = MeasureNumberStyle & {
  /**
   * As in the page setup. Null draws no numbers where they are counted: the
   * score's are automatic, but the list gets none (see
   * pickStyleWithoutAutomaticNumbers).
   */
  barAutomaticNumbers: BarAutomaticNumbers | null;
};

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

/**
 * Whether Neanes chooses which measures are numbered, and where. The numbers
 * stored on the neumes then draw nothing, until this is turned off.
 */
export function numbersAreAutomatic(
  style: BarStyle & Pick<DrawnNumberStyle, 'barAutomaticNumbers'>,
) {
  return (
    beatNumbersAreCounted(style) &&
    style.barAutomaticNumbers !== BarAutomaticNumbers.Off
  );
}

/** The number typed on a note, if any. A counted one has no value. */
export function getTypedNumber({ measureNumber }: NoteElement) {
  return measureNumber === COUNTED_NUMBER ? null : measureNumber;
}

/** The number for a count of beats, if it is a whole 2 to 12. */
export function getNumberForBeats(beats: Beats) {
  return beats == null ? null : (beatsToNumber.get(beats) ?? null);
}

/** The number a measure's count draws, if there is a number for it. */
function countedNumber(measure: Measure) {
  return getNumberForBeats(measure.beats);
}

/**
 * Whether automatic numbers include a measure. One still open is not numbered,
 * as its count would change while the user types.
 */
function isNumberedAutomatically(
  measure: Measure,
  { barAutomaticNumbers }: DrawnNumberStyle,
) {
  if (!measure.endBar || measure.beats == null) {
    return false;
  }
  switch (barAutomaticNumbers) {
    case null:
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
  current: StoredMeasureNumber | null,
  numbers: readonly MeasureNumber[],
) {
  const index = numbers.findIndex((number) => number === current);
  return numbers[Math.min(index + 1, numbers.length - 1)];
}

/** A number to store on a note (null removes it). */
export interface MeasureNumberChange {
  note: NoteElement;
  measureNumber: StoredMeasureNumber | null;
}

/**
 * The number each note in [from, to) draws (or more):
 *
 * - Where numbers are typed (see beatNumbersAreCounted), a typed number draws
 *   as typed, or not at all where numbers are hidden (see numbersAreHidden).
 *   A marked measure without one draws its count on its first note, if that
 *   is a whole 2 to 12.
 * - Where they are counted, a stored number asks for its measure's count: it
 *   draws the beats of the note's measure (see getNumberRange), whatever is
 *   stored, when the count is a whole 2 to 12 (the numbers there are). An open
 *   measure draws its count so far.
 * - Where they are automatic (see numbersAreAutomatic), the closed measures
 *   that barAutomaticNumbers includes draw their count on their first note.
 *   Stored numbers draw nothing.
 *
 * Only the measures holding notes in [from, to) are read, so incremental
 * layout pays for the notes it redoes.
 */
export function getDrawnMeasureNumbers(
  elements: readonly ScoreElement[],
  derivation: Pick<MeasureDerivation, 'measures'>,
  style: DrawnNumberStyle,
  from = 0,
  to = elements.length,
): Map<NoteElement, MeasureNumber> {
  const drawn = new Map<NoteElement, MeasureNumber>();
  const drawOnFirstNote = (measure: Measure, number: MeasureNumber) => {
    const first = findFirstNote(elements, measure);
    if (first != null && first >= from && first < to) {
      drawn.set(elements[first] as NoteElement, number);
    }
  };

  if (numbersAreHidden(style)) {
    return drawn;
  }
  if (!beatNumbersAreCounted(style)) {
    if (numbersStartMeasures(style)) {
      for (const measure of derivation.measures) {
        const number = countedNumber(measure);
        if (number != null) {
          drawOnFirstNote(measure, number);
        }
      }
    }
    for (let index = from; index < to; index++) {
      const element = elements[index];
      const number = isNote(element) ? getTypedNumber(element) : null;
      if (number != null) {
        drawn.set(element as NoteElement, number);
      }
    }
    return drawn;
  }

  const automatic = numbersAreAutomatic(style);
  for (const measure of derivation.measures) {
    const number = countedNumber(measure);
    if (number == null) {
      continue;
    }
    if (automatic) {
      if (isNumberedAutomatically(measure, style)) {
        drawOnFirstNote(measure, number);
      }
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
  }

  return drawn;
}

/** A number to store on a note (null removes it), with its offsets. */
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

function startsCounting(previous: BarStyle, next: BarStyle) {
  return !beatNumbersAreCounted(previous) && beatNumbersAreCounted(next);
}

/** Whether a style change can change numbers (see getNumberChangesForStyle). */
export function styleChangesNumbers(
  previous: MeasureNumberStyle,
  next: BarStyle,
) {
  return (
    showsHiddenNumbers(previous, next) ||
    stopsCounting(previous, next) ||
    startsCounting(previous, next)
  );
}

/**
 * What a style change does to the numbers of a list: counted ones are kept
 * when counting stops (see getCountedMeasureNumbers), hidden ones that the
 * new style would draw go (see getHiddenNumberRemovals), and the others lose
 * their value when counting starts (see getNumbersToCount).
 */
export function getNumberChangesForStyle(
  list: BarList,
  previous: DrawnNumberStyle,
  next: BarStyle,
): PlacedNumberChange[] {
  return [
    ...getCountedMeasureNumbers(list, previous, next),
    ...getHiddenNumberRemovals(list, previous, next),
    ...getNumbersToCount(list, previous, next),
  ];
}

/**
 * The typed numbers that become counted when a style change starts counting
 * them. They would draw their measure's count anyway, and a value from before
 * would be wrong once the bars change. Covers the alternate lines too.
 */
function getNumbersToCount(
  { elements }: BarList,
  previous: MeasureNumberStyle,
  next: BarStyle,
): PlacedNumberChange[] {
  if (!startsCounting(previous, next) || numbersAreHidden(previous)) {
    return [];
  }
  return elements.filter(isNote).flatMap((note) => [
    ...(note.measureNumber == null || note.measureNumber === COUNTED_NUMBER
      ? []
      : [
          {
            note,
            measureNumber: COUNTED_NUMBER,
            offsetX: note.measureNumberOffsetX,
            offsetY: note.measureNumberOffsetY,
          } as const,
        ]),
    ...note.alternateLines.flatMap((line) =>
      getNumbersToCount(line, previous, next),
    ),
  ]);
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
 *   measure keeps its length. If that note has a split point, the measure
 *   starts there instead, and the count is from there. A number already there
 *   keeps its offsets.
 * - Otherwise (Bars Only) every drawn number is written where it is drawn.
 *
 * Automatic numbers are not kept: nothing on the notes asks for them. Every
 * other stored number is removed with its offsets, which is all of them where
 * numbers are automatic: it draws nothing while counted, and would draw or
 * start a measure once typed. Covers the
 * alternate lines of the notes too. Derives each list that can draw a number
 * once, so call it only when counting stops; the change lays out the score
 * again anyway.
 */
export function getCountedMeasureNumbers(
  list: BarList,
  previous: DrawnNumberStyle,
  next: BarStyle,
): PlacedNumberChange[] {
  const result: PlacedNumberChange[] = [];
  if (!stopsCounting(previous, next)) {
    return result;
  }
  const startsMeasures = numbersStartMeasures(next);
  const automatic = numbersAreAutomatic(previous);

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

    if (typed && automatic) {
      for (const element of elements) {
        if (isNote(element) && element.measureNumber != null) {
          write(element, null, null, null);
        }
      }
    } else if (typed) {
      // Beat counting identifies elements by index.
      elements.forEach((element, index) => (element.index = index));
      const counts = countBeats(elements);
      const derivation = deriveMeasures(visited, previous, counts);
      const targets = startsMeasures
        ? getMeasureStartNumbers(elements, derivation, counts)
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
    measureNumber: StoredMeasureNumber | null,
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
  style: DrawnNumberStyle,
) {
  const targets = new Map<NoteElement, TargetNumber>();
  for (const [note, measureNumber] of getDrawnMeasureNumbers(
    elements,
    derivation,
    style,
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
  counts: readonly ElementBeatCount[],
) {
  const targets = new Map<NoteElement, TargetNumber>();
  for (const measure of derivation.measures) {
    if (countedNumber(measure) == null) {
      continue;
    }
    const first = findFirstNote(elements, measure);
    if (first == null || !hasTypedNumber(elements, measure)) {
      continue;
    }
    // The beats from where the number starts its measure. A measure that starts
    // before a neume with a split point is longer: the beats before that point
    // are not in the numbered measure.
    const measureNumber = getNumberForBeats(
      beatsBetween(counts, getNumberedStart(elements, first), measure.end),
    );
    if (measureNumber == null) {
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
