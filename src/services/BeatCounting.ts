import type { NoteElement, ScoreElement } from '@/models/Element';
import { ElementType } from '@/models/Element';
import { isMeasureBarAbove } from '@/models/NeumeReplacements';

import type { NoteAtomNode, TemporalNode } from './audio/AnalysisService';
import { AnalysisService, NodeType } from './audio/AnalysisService';

/**
 * A number of beats, or null when it cannot be counted. The UI shows null as
 * "?". Never guess a value instead of returning null.
 */
export type Beats = number | null;

/**
 * Why an element's beats cannot be counted.
 *
 * - `approximateGorgon`: playback only approximates the gorgon touching this
 *   note (the dotted trigorgons), or the gorgon needs more notes than the
 *   score has left.
 * - `nonPositiveDuration`: after gorgons are applied a note atom lasts zero or
 *   fewer beats (or a rest lasts fewer than zero), for example gorgons on two
 *   neighboring notes. Playback's arithmetic gives no meaningful count here.
 */
export type BeatCountUnknownReason =
  'approximateGorgon' | 'nonPositiveDuration';

export interface ElementBeatCount {
  /** Total beats of the element. Zero for elements that take no time. */
  duration: Beats;
  /**
   * Beats of each note atom, in sung order: one entry for most neumes, two or
   * three for combinations such as the running elaphron, one for a rest, and
   * none for elements that take no time.
   */
  atoms: Beats[];
  /**
   * For neumes with a split point (`isMeasureBarAbove`), the beats from the
   * element's start to the split point. Undefined for other elements.
   */
  splitOffset?: Beats;
  /** Empty when every atom is known. */
  unknownReasons: BeatCountUnknownReason[];
}

/**
 * A point in the sequence: after element `index`, or at the split point
 * inside element `index`. `{ index: -1, position: 'after' }` is the start.
 */
export interface BeatBoundary {
  index: number;
  position: 'after' | 'inside';
}

/** The split point of every `isMeasureBarAbove` neume is before atom 1. */
const SPLIT_ATOM_INDEX = 1;

/**
 * Counts beats for a sequence of score elements using the durations that
 * playback uses (`AnalysisService`), except that a koronis adds no beats: how
 * long it is held is up to the performer. Pass the whole score: a gorgon shortens
 * the note before it, so a slice can count differently at its edges.
 *
 * Elements are identified by their `index` property, which must be unique
 * within `elements`. The result is parallel to `elements`.
 */
export function countBeats(
  elements: readonly ScoreElement[],
): ElementBeatCount[] {
  const positionByIndex = new Map<number, number>();
  elements.forEach((element, position) => {
    if (positionByIndex.has(element.index)) {
      throw new Error(`Duplicate element index: ${element.index}`);
    }
    positionByIndex.set(element.index, position);
  });

  const temporalNodes: TemporalNode[][] = elements.map(() => []);
  for (const node of AnalysisService.analyze([...elements], false)) {
    if (
      node.nodeType === NodeType.NoteAtomNode ||
      node.nodeType === NodeType.RestNode
    ) {
      temporalNodes[positionByIndex.get(node.elementIndex)!].push(
        node as TemporalNode,
      );
    }
  }

  const result: ElementBeatCount[] = [];

  elements.forEach((element, position) => {
    const nodes = temporalNodes[position];
    const unknownReasons = new Set<BeatCountUnknownReason>();

    const atoms: Beats[] = nodes.map((node) => {
      if (node.approximate) {
        unknownReasons.add('approximateGorgon');
        return null;
      }
      // Snap first: gorgons can leave a note a rounding error above zero.
      const isRest = node.nodeType === NodeType.RestNode;
      const duration = snap(
        isRest
          ? node.duration
          : node.duration - (node as NoteAtomNode).koronisDuration,
      );
      if (isRest ? duration < 0 : duration <= 0) {
        unknownReasons.add('nonPositiveDuration');
        return null;
      }
      return duration;
    });

    const duration = sum(atoms);

    const count: ElementBeatCount = {
      duration,
      atoms,
      unknownReasons: [...unknownReasons],
    };

    if (
      element.elementType === ElementType.Note &&
      isMeasureBarAbove((element as NoteElement).quantitativeNeume) &&
      atoms.length > SPLIT_ATOM_INDEX
    ) {
      count.splitOffset = sum(atoms.slice(0, SPLIT_ATOM_INDEX));
    }

    result.push(count);
  });

  return result;
}

// Elements on each side that can change a count: see GORGON_REACH_ATOMS.
const COUNT_MARGIN = 8;

/**
 * Counts the beats of the elements from `first` to just before `end` without
 * the rest of the score, by position. Only these and a few around them are
 * counted: a gorgon shortens the note before it. Leaves the elements as they
 * are, so they need not have been laid out.
 */
export function countBeatsAround(
  elements: readonly ScoreElement[],
  first: number,
  end: number,
) {
  const from = Math.max(first - COUNT_MARGIN, 0);
  const window = elements.slice(
    from,
    Math.min(end + COUNT_MARGIN, elements.length),
  );
  // Counting identifies elements by index.
  const indices = window.map((element) => element.index);
  window.forEach((element, i) => (element.index = i));
  const counts = countBeats(window);
  window.forEach((element, i) => (element.index = indices[i]));
  return (index: number): ElementBeatCount | undefined => counts[index - from];
}

/**
 * Beats between two boundaries, `from` before or equal to `to`. Null when any
 * atom in the span is unknown or a boundary is inside an element without a
 * split point.
 */
export function beatsBetween(
  counts: readonly ElementBeatCount[],
  from: BeatBoundary,
  to: BeatBoundary,
): Beats {
  const fromAtom = atomPosition(counts, from);
  const toAtom = atomPosition(counts, to);

  if (fromAtom == null || toAtom == null) {
    return null;
  }

  if (
    fromAtom.element > toAtom.element ||
    (fromAtom.element === toAtom.element && fromAtom.atom > toAtom.atom)
  ) {
    throw new Error('beatsBetween: from must not be after to');
  }

  let total = 0;
  const lastElement = Math.min(toAtom.element, counts.length - 1);
  for (let e = fromAtom.element; e <= lastElement; e++) {
    const atoms = counts[e].atoms;
    const first = e === fromAtom.element ? fromAtom.atom : 0;
    const last = Math.min(
      e === toAtom.element ? toAtom.atom : atoms.length,
      atoms.length,
    );
    for (let a = first; a < last; a++) {
      const atom = atoms[a];
      if (atom == null) {
        return null;
      }
      total += atom;
    }
  }

  return snap(total);
}

/**
 * Where a number of beats runs out: a boundary where a bar can go, or why
 * there is none. `index` is the element that decides it.
 *
 * - `insideNeume`: in the middle of a note, or inside a neume without a split
 *   point.
 * - `unknown`: past an atom that cannot be counted.
 * - `short`: there are fewer beats.
 */
export type BeatsEnd =
  | { kind: 'boundary'; position: BeatBoundary }
  | { kind: 'insideNeume' | 'unknown'; index: number }
  | { kind: 'short' };

/**
 * Finds the first boundary exactly `beats` after `from`, before element `end`
 * (by default the end of the sequence). A point at the end of an element is
 * reported as after that element, before any zero-beat elements that follow.
 */
export function findBeatsEnd(
  counts: readonly ElementBeatCount[],
  from: BeatBoundary,
  beats: number,
  end = counts.length,
): BeatsEnd {
  const start = atomPosition(counts, from);

  if (start == null) {
    return { kind: 'unknown', index: from.index };
  }

  if (beats === 0) {
    return { kind: 'boundary', position: from };
  }

  let total = 0;
  for (let e = start.element; e < end; e++) {
    const atoms = counts[e].atoms;
    for (let a = e === start.element ? start.atom : 0; a < atoms.length; a++) {
      const atom = atoms[a];
      if (atom == null) {
        return { kind: 'unknown', index: e };
      }
      total = snap(total + atom);
      if (total < beats) {
        continue;
      }
      if (total === beats) {
        if (a === atoms.length - 1) {
          return {
            kind: 'boundary',
            position: { index: e, position: 'after' },
          };
        }
        if (a + 1 === SPLIT_ATOM_INDEX && counts[e].splitOffset !== undefined) {
          return {
            kind: 'boundary',
            position: { index: e, position: 'inside' },
          };
        }
      }
      return { kind: 'insideNeume', index: e };
    }
  }

  return { kind: 'short' };
}

/** The boundary that findBeatsEnd finds, or null. */
export function findBoundaryAfterBeats(
  counts: readonly ElementBeatCount[],
  from: BeatBoundary,
  beats: number,
  end = counts.length,
): BeatBoundary | null {
  const found = findBeatsEnd(counts, from, beats, end);
  return found.kind === 'boundary' ? found.position : null;
}

/**
 * Whether no beats lie between two boundaries, `from` before or equal to
 * `to`. Stops at the first beat.
 */
export function isZeroBeatsBetween(
  counts: readonly ElementBeatCount[],
  from: BeatBoundary,
  to: BeatBoundary,
) {
  const fromAtom = atomPosition(counts, from);
  const toAtom = atomPosition(counts, to);
  if (fromAtom == null || toAtom == null) {
    return false;
  }
  const last = Math.min(toAtom.element, counts.length - 1);
  for (let e = fromAtom.element; e <= last; e++) {
    const { atoms } = counts[e];
    const end = e === toAtom.element ? toAtom.atom : atoms.length;
    for (let a = e === fromAtom.element ? fromAtom.atom : 0; a < end; a++) {
      if (atoms[a] !== 0) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Cumulative atom totals for answering beatsBetween in constant time. Build
 * once with getBeatTotals and query with beatsBetweenTotals while `counts` is
 * unchanged.
 */
export interface BeatTotals {
  counts: readonly ElementBeatCount[];
  /** The first element covered; boundaries up to the end of `end - 1`. */
  first: number;
  end: number;
  /** Offset of each covered element's first atom; one more for the end. */
  firstAtom: Int32Array;
  /** Twelfths of a beat before each atom offset (exact integers). */
  twelfths: Float64Array;
  /** Unknown atoms before each atom offset. */
  unknown: Int32Array;
}

/**
 * Totals for the elements in [first, end), which answer beatsBetweenTotals
 * for boundaries from just before `first` to just after `end - 1`.
 */
export function getBeatTotals(
  counts: readonly ElementBeatCount[],
  first = 0,
  end = counts.length,
): BeatTotals {
  const firstAtom = new Int32Array(end - first + 1);
  let atoms = 0;
  for (let e = first; e < end; e++) {
    firstAtom[e - first] = atoms;
    atoms += counts[e].atoms.length;
  }
  firstAtom[end - first] = atoms;

  const twelfths = new Float64Array(atoms + 1);
  const unknown = new Int32Array(atoms + 1);
  let offset = 0;
  for (let e = first; e < end; e++) {
    for (const atom of counts[e].atoms) {
      twelfths[offset + 1] = twelfths[offset] + atomTwelfths(atom);
      unknown[offset + 1] = unknown[offset] + (atom == null ? 1 : 0);
      offset++;
    }
  }

  return { counts, first, end, firstAtom, twelfths, unknown };
}

/** beatsBetween, answered from precomputed totals. */
export function beatsBetweenTotals(
  totals: BeatTotals,
  from: BeatBoundary,
  to: BeatBoundary,
): Beats {
  const fromAtom = atomPosition(totals.counts, from);
  const toAtom = atomPosition(totals.counts, to);

  if (fromAtom == null || toAtom == null) {
    return null;
  }

  if (
    fromAtom.element > toAtom.element ||
    (fromAtom.element === toAtom.element && fromAtom.atom > toAtom.atom)
  ) {
    throw new Error('beatsBetween: from must not be after to');
  }

  if (fromAtom.element < totals.first || toAtom.element > totals.end) {
    throw new Error('beatsBetweenTotals: boundary outside the totals');
  }
  const start =
    totals.firstAtom[fromAtom.element - totals.first] + fromAtom.atom;
  const end = totals.firstAtom[toAtom.element - totals.first] + toAtom.atom;
  if (totals.unknown[end] !== totals.unknown[start]) {
    return null;
  }
  return snap((totals.twelfths[end] - totals.twelfths[start]) / 12);
}

/** Whether beatsBetweenTotals can answer for `boundary`. */
export function coversBoundary(totals: BeatTotals, boundary: BeatBoundary) {
  return boundary.position === 'after'
    ? boundary.index >= totals.first - 1 && boundary.index < totals.end
    : boundary.index >= totals.first && boundary.index < totals.end;
}

/**
 * Beats of blocks of elements, for answering beatsBetween for boundaries far
 * apart without walking what lies between them. Unlike BeatTotals, an edit
 * updates only the blocks it touches (see updateBeatSums).
 */
export interface BeatSums {
  counts: readonly ElementBeatCount[];
  /** In order, covering every element. */
  blocks: readonly BeatBlock[];
}

interface BeatBlock {
  /** The elements [first, end). */
  first: number;
  end: number;
  /** Their beats, or null if any is unknown. */
  beats: Beats;
}

const BLOCK_SIZE = 256;

export function getBeatSums(counts: readonly ElementBeatCount[]): BeatSums {
  return { counts, blocks: getBlocks(counts, 0, counts.length) };
}

// Blocks of BLOCK_SIZE up to twice that, or one smaller.
function getBlocks(
  counts: readonly ElementBeatCount[],
  first: number,
  end: number,
): BeatBlock[] {
  const blocks: BeatBlock[] = [];
  for (let from = first; from < end;) {
    const to = end - from < 2 * BLOCK_SIZE ? end : from + BLOCK_SIZE;
    blocks.push({
      first: from,
      end: to,
      beats: beatsBetween(
        counts,
        { index: from - 1, position: 'after' },
        { index: to - 1, position: 'after' },
      ),
    });
    from = to;
  }
  return blocks;
}

/**
 * The sums after an edit: `counts` differ from the previous ones only in
 * [from, to), in positions after the edit, and those from `to` on are moved by
 * `shift`.
 */
export function updateBeatSums(
  { blocks }: BeatSums,
  counts: readonly ElementBeatCount[],
  from: number,
  to: number,
  shift: number,
): BeatSums {
  const before = blocks.filter((block) => block.end <= from);
  const rest = blocks.filter((block) => block.first >= to - shift);
  // Blocks shrink as elements go, so a small neighbor is summed again too.
  while (
    before.length > 0 &&
    before[before.length - 1].end - before[before.length - 1].first < BLOCK_SIZE
  ) {
    before.pop();
  }
  return {
    counts,
    blocks: [
      ...before,
      ...getBlocks(
        counts,
        before.at(-1)?.end ?? 0,
        rest.length > 0 ? rest[0].first + shift : counts.length,
      ),
      ...(shift === 0
        ? rest
        : rest.map((block) => ({
            first: block.first + shift,
            end: block.end + shift,
            beats: block.beats,
          }))),
    ],
  };
}

/** beatsBetween, answered from sums. */
export function beatsBetweenSums(
  { counts, blocks }: BeatSums,
  from: BeatBoundary,
  to: BeatBoundary,
): Beats {
  const within = blocks.filter(
    ({ first, end }) => first > from.index && end - 1 <= to.index - 1,
  );
  if (within.length === 0) {
    return beatsBetween(counts, from, to);
  }
  return sum([
    beatsBetween(counts, from, {
      index: within[0].first - 1,
      position: 'after',
    }),
    ...within.map(({ beats }) => beats),
    beatsBetween(
      counts,
      { index: within[within.length - 1].end - 1, position: 'after' },
      to,
    ),
  ]);
}

// The first atom after a boundary for counting known beats. A boundary
// inside an element without a split point counts from the element's start.
function knownAtomPosition(
  counts: readonly ElementBeatCount[],
  boundary: BeatBoundary,
) {
  return atomPosition(counts, boundary) ?? { element: boundary.index, atom: 0 };
}

/**
 * Known beats between two boundaries, `from` before or equal to `to`:
 * unknown atoms count as zero. Answered from precomputed totals.
 */
export function knownBeatsTotals(
  totals: BeatTotals,
  from: BeatBoundary,
  to: BeatBoundary,
) {
  const fromAtom = knownAtomPosition(totals.counts, from);
  const toAtom = knownAtomPosition(totals.counts, to);
  const start =
    totals.firstAtom[fromAtom.element - totals.first] + fromAtom.atom;
  const end = totals.firstAtom[toAtom.element - totals.first] + toAtom.atom;
  return (totals.twelfths[end] - totals.twelfths[start]) / 12;
}

/**
 * Known beats between two boundaries, like knownBeatsTotals, counted from
 * `from` and stopping as soon as the count exceeds `limit`, so that the cost
 * does not depend on how far apart the boundaries are.
 */
export function knownBeatsUpTo(
  counts: readonly ElementBeatCount[],
  from: BeatBoundary,
  to: BeatBoundary,
  limit: number,
) {
  const fromAtom = knownAtomPosition(counts, from);
  const toAtom = knownAtomPosition(counts, to);
  const limitTwelfths = limit * 12;
  let twelfths = 0;
  const lastElement = Math.min(toAtom.element, counts.length - 1);
  for (let e = fromAtom.element; e <= lastElement; e++) {
    const atoms = counts[e].atoms;
    const last = Math.min(
      e === toAtom.element ? toAtom.atom : atoms.length,
      atoms.length,
    );
    for (let a = e === fromAtom.element ? fromAtom.atom : 0; a < last; a++) {
      twelfths += atomTwelfths(atoms[a]);
    }
    if (twelfths > limitTwelfths) {
      break;
    }
  }
  return twelfths / 12;
}

// An atom in twelfths, with unknown atoms as zero. Atoms are snapped to
// twelfths, so sums of these stay exact.
function atomTwelfths(atom: Beats) {
  return atom == null ? 0 : Math.round(atom * 12);
}

/** Known beats of an element, in twelfths: unknown atoms count as zero. */
export function knownTwelfths(count: ElementBeatCount) {
  let twelfths = 0;
  for (const atom of count.atoms) {
    twelfths += atomTwelfths(atom);
  }
  return twelfths;
}

/** Whether two counts are the same. */
export function sameBeatCount(a: ElementBeatCount, b: ElementBeatCount) {
  return (
    a.duration === b.duration &&
    a.splitOffset === b.splitOffset &&
    a.atoms.length === b.atoms.length &&
    a.atoms.every((atom, i) => atom === b.atoms[i])
  );
}

// How many atoms a gorgon can reach: it shortens the atom before it and up
// to three after it (see AnalysisService.processGorgons). Doubled for safety.
const GORGON_REACH_ATOMS = 8;

/** Counts after an edit, and the elements whose counts may differ. */
export interface Recount {
  counts: ElementBeatCount[];
  /** Counts differ from the previous ones only within [from, to). */
  from: number;
  to: number;
}

/**
 * Counts beats again after an edit, reusing `previous` (the counts before the
 * edit) away from it. Elements before `first` and from `end` on must be the
 * elements, with unchanged beat inputs, of `previous` before `first` and from
 * `previousEnd` on. Gives the same counts as countBeats(elements): a gorgon
 * reaches only a few atoms, so only a window around the edit is counted again,
 * with a margin so that the window's own edges do not change the result.
 *
 * Sets `index` to the position of each element it counts again.
 */
export function recountBeats(
  elements: readonly ScoreElement[],
  previous: readonly ElementBeatCount[],
  first: number,
  end: number,
  previousEnd: number,
): Recount {
  const old = (position: number) =>
    previous[position < end ? position : position - end + previousEnd];
  const back = (position: number) => {
    let atoms = 0;
    while (position > 0 && atoms < GORGON_REACH_ATOMS) {
      position--;
      atoms += old(position).atoms.length;
    }
    return position;
  };
  const forward = (position: number) => {
    let atoms = 0;
    while (position < elements.length && atoms < GORGON_REACH_ATOMS) {
      atoms += old(position).atoms.length;
      position++;
    }
    return position;
  };

  // Only the middle [from, to) of the window [windowFrom, windowTo) is kept.
  const from = back(first);
  const windowFrom = back(from);
  const to = forward(end);
  const windowTo = forward(to);
  const window = elements.slice(windowFrom, windowTo);
  window.forEach((element, i) => (element.index = windowFrom + i));
  const counted = countBeats(window);

  const counts = previous
    .slice(0, from)
    .concat(
      counted.slice(from - windowFrom, to - windowFrom),
      previous.slice(to - end + previousEnd),
    );

  return { counts, from, to };
}

/**
 * Converts a boundary to the (element, atom) position of the first atom
 * after it. Null if the boundary is inside an element without a split point.
 */
function atomPosition(
  counts: readonly ElementBeatCount[],
  boundary: BeatBoundary,
): { element: number; atom: number } | null {
  if (boundary.index < -1 || boundary.index >= counts.length) {
    throw new Error(`Boundary out of range: ${boundary.index}`);
  }

  if (boundary.position === 'after') {
    return { element: boundary.index + 1, atom: 0 };
  }

  if (boundary.index < 0 || counts[boundary.index].splitOffset === undefined) {
    return null;
  }

  return { element: boundary.index, atom: SPLIT_ATOM_INDEX };
}

function sum(values: readonly Beats[]): Beats {
  let total = 0;
  for (const value of values) {
    if (value == null) {
      return null;
    }
    total += value;
  }
  return snap(total);
}

/**
 * Every duration playback produces is a multiple of 1/12 beat (halves, thirds,
 * quarters). Snapping removes floating point drift so that whole-number totals
 * compare exactly.
 */
function snap(beats: number) {
  return Math.round(beats * 12) / 12;
}
