import {
  BarRole,
  BarStylePreset,
  BarUnbarredStretch,
  measureNumberBeats,
} from '@/models/Bar';
import type { NoteElement, ScoreElement } from '@/models/Element';
import { ElementType } from '@/models/Element';
import type { MeasureNumber } from '@/models/Neumes';
import type { PageSetup } from '@/models/PageSetup';
import { isSectionMarker } from '@/utils/runningMarkers';

import type { Measure, MeasureDerivation } from './MeasureDerivation';

// Typed measure numbers (Simonos Petras): a number on a neume starts a
// measure of that many beats there. The number itself is the measure's start
// boundary; no bar is stored for it.

export type MeasureNumberStyle = Pick<
  PageSetup,
  'barStylePreset' | 'barUnbarredStretch' | 'barShowBeatNumbers'
>;

const beatsToNumber = new Map(
  (Object.entries(measureNumberBeats) as [MeasureNumber, number][]).map(
    ([number, beats]) => [beats, number],
  ),
);

function isNote(element: ScoreElement | undefined): element is NoteElement {
  return element?.elementType === ElementType.Note;
}

// Whether a measure edge follows the element or sits inside it.
function endsMeasure(element: ScoreElement) {
  return (
    element.barAfter?.role === BarRole.MeasureEdge ||
    (isNote(element) && element.barInside?.role === BarRole.MeasureEdge)
  );
}

/** Whether typed numbers start measures in this style. */
export function numbersStartMeasures(style: MeasureNumberStyle) {
  return (
    style.barStylePreset !== BarStylePreset.None &&
    style.barUnbarredStretch === BarUnbarredStretch.Unmarked
  );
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

/**
 * The number each note in [from, to) draws (or more), by the "Show beat
 * numbers" option:
 *
 * - None style: typed numbers are marks and draw as typed.
 * - Option off: no numbers are drawn. Typed numbers still start measures.
 * - Only unusual measures marked (Simonos Petras): typed numbers draw.
 * - Every measure marked (Karas): each measure draws its beat count on its
 *   first neume, when the measure is closed by a bar and its count is a
 *   whole 2 to 8 (the numbers there are glyphs for). Typed numbers are not
 *   drawn.
 */
export function getDrawnMeasureNumbers(
  elements: readonly ScoreElement[],
  derivation: Pick<MeasureDerivation, 'measures'>,
  style: MeasureNumberStyle,
  from = 0,
  to = elements.length,
): Map<NoteElement, MeasureNumber> {
  const drawn = new Map<NoteElement, MeasureNumber>();
  const typed = () => {
    for (let index = from; index < to; index++) {
      const element = elements[index];
      if (isNote(element) && element.measureNumber != null) {
        drawn.set(element, element.measureNumber);
      }
    }
  };

  if (style.barStylePreset === BarStylePreset.None) {
    typed();
  } else if (!style.barShowBeatNumbers) {
    // Nothing is drawn.
  } else if (style.barUnbarredStretch === BarUnbarredStretch.Unmarked) {
    typed();
  } else {
    for (const measure of derivation.measures) {
      // An open measure has no count yet: it would change while typing.
      const number =
        measure.beats == null || !measure.endBar
          ? undefined
          : beatsToNumber.get(measure.beats);
      const index = firstNoteIndex(elements, measure);
      if (number != null && index != null) {
        drawn.set(elements[index] as NoteElement, number);
      }
    }
  }

  return drawn;
}

/**
 * Measures that start at a typed number with no bar there, inside their
 * section: with bars on both sides of a measure, a bar is drawn at their
 * start. A measure at the very start of a section gets none.
 */
export function getTypedMeasureStarts(
  elements: readonly ScoreElement[],
  derivation: Pick<MeasureDerivation, 'measures'>,
): Measure[] {
  return derivation.measures.filter(
    (measure) =>
      measure.expectedBeats != null &&
      !measure.startBar &&
      measure.start.position === 'after' &&
      measure.start.index >= 0 &&
      !isSectionMarker(elements[measure.start.index]),
  );
}

/** A number moving to another note when its neume is deleted. */
export interface MeasureNumberMove {
  note: NoteElement;
  measureNumber: MeasureNumber;
  offsetX: number | null;
  offsetY: number | null;
}

/**
 * Deleting a numbered neume moves its number to the next neume that
 * survives, so the measure keeps its start. The number (with its offsets) is
 * dropped if that neume already has one, if a section marker comes first, or
 * if no neume follows. Only where numbers start measures (see
 * numbersStartMeasures); elsewhere a number is a mark and goes with its
 * neume.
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
    if (element.measureNumber == null) {
      return;
    }

    // The number stays inside its measure: a measure edge between the
    // removed neume and the candidate ends it, so the number goes with it.
    if (endsMeasure(element)) {
      return;
    }
    for (let next = index + 1; next < elements.length; next++) {
      const candidate = elements[next];
      if (isSectionMarker(candidate) && !removed.has(candidate)) {
        return;
      }
      if (removed.has(candidate) || !isNote(candidate)) {
        if (endsMeasure(candidate)) {
          return;
        }
        continue;
      }
      if (candidate.measureNumber == null && !taken.has(candidate)) {
        taken.add(candidate);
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
