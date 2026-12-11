import type { NoteElement, ScoreElement } from '@/models/Element';
import { ElementType } from '@/models/Element';
import { isMeasureBarAbove } from '@/models/NeumeReplacements';

import type { TemporalNode } from './audio/AnalysisService';
import { AnalysisService, NodeType } from './audio/AnalysisService';

/**
 * A number of beats, or null when it cannot be counted. The UI shows null as
 * "?". Never guess a value instead of returning null.
 */
export type Beats = number | null;

/**
 * Why an element's beats cannot be counted.
 *
 * - `koronis`: a koronis (fermata) is held freely. Playback doubles the note,
 *   but that is a performance choice, not a beat count. Only the note atom
 *   carrying the koronis (the last one) is unknown.
 * - `approximateGorgon`: playback only approximates the gorgon touching this
 *   note (the dotted trigorgons), or the gorgon needs more notes than the
 *   score has left.
 * - `nonPositiveDuration`: after gorgons are applied a note atom lasts zero or
 *   fewer beats (or a rest lasts fewer than zero), for example gorgons on two
 *   neighboring notes. Playback's arithmetic gives no meaningful count here.
 */
export type BeatCountUnknownReason =
  'koronis' | 'approximateGorgon' | 'nonPositiveDuration';

export interface ElementBeatCount {
  /**
   * Beats from the start of the sequence to this element's first beat. Null
   * once any earlier element is unknown; use `beatsBetween` for spans that do
   * not cross the unknown element.
   */
  start: Beats;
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
 * playback uses (`AnalysisService`). Pass the whole score: a gorgon shortens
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
  let start: Beats = 0;

  elements.forEach((element, position) => {
    const nodes = temporalNodes[position];
    const unknownReasons = new Set<BeatCountUnknownReason>();

    const koronis =
      element.elementType === ElementType.Note &&
      (element as NoteElement).koronis;

    const atoms: Beats[] = nodes.map((node, atomIndex) => {
      if (koronis && atomIndex === nodes.length - 1) {
        unknownReasons.add('koronis');
        return null;
      }
      if (node.approximate) {
        unknownReasons.add('approximateGorgon');
        return null;
      }
      const isRest = node.nodeType === NodeType.RestNode;
      if (isRest ? node.duration < 0 : node.duration <= 0) {
        unknownReasons.add('nonPositiveDuration');
        return null;
      }
      return snap(node.duration);
    });

    const duration = sum(atoms);

    const count: ElementBeatCount = {
      start,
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

    start = start != null && duration != null ? snap(start + duration) : null;
  });

  return result;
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
 * The first boundary exactly `beats` after `from` where a bar can go: after an
 * element, or at a split point. A point at the end of an element is reported
 * as after that element, before any zero-beat elements that follow. Null when
 * the beats run out in the middle of a note, inside a neume without a split
 * point, past an unknown atom, or past the end of the sequence.
 */
export function findBoundaryAfterBeats(
  counts: readonly ElementBeatCount[],
  from: BeatBoundary,
  beats: number,
): BeatBoundary | null {
  const start = atomPosition(counts, from);

  if (start == null) {
    return null;
  }

  if (beats === 0) {
    return from;
  }

  let total = 0;
  for (let e = start.element; e < counts.length; e++) {
    const atoms = counts[e].atoms;
    for (let a = e === start.element ? start.atom : 0; a < atoms.length; a++) {
      const atom = atoms[a];
      if (atom == null) {
        return null;
      }
      total = snap(total + atom);
      if (total > beats) {
        return null;
      }
      if (total === beats) {
        if (a === atoms.length - 1) {
          return { index: e, position: 'after' };
        }
        if (a + 1 === SPLIT_ATOM_INDEX && counts[e].splitOffset !== undefined) {
          return { index: e, position: 'inside' };
        }
        return null;
      }
    }
  }

  return null;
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
