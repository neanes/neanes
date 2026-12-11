import { MeasureBar } from './Neumes';

/**
 * What a bar marks. A measure edge starts or ends a measure; a subdivision
 * (drawn as a theseos) splits a measure into groups. Measures and their beat
 * counts are derived from these boundaries.
 */
export enum BarRole {
  MeasureEdge = 'MeasureEdge',
  Subdivision = 'Subdivision',
}

/**
 * A boundary between neumes, held as `barAfter` by the element it follows, or
 * at a neume's split point, held as `barInside` by that neume. The fields
 * other than `role` are per-boundary overrides of the score's bar style.
 *
 * Treat a Bar as an immutable value: replace it rather than mutating it, so
 * that undo snapshots and clipboard copies never share state.
 */
export interface Bar {
  role: BarRole;
  /**
   * Glyph override, or null to use the score's bar style. Always an inline
   * glyph, never an "Above" variant: the boundary's position says whether it
   * sits inside a neume.
   */
  glyph: MeasureBar | null;
  /** Hides the bar without removing the boundary. */
  hidden: boolean;
  offsetX: number | null;
  offsetY: number | null;
}

export function createBar(role: BarRole, overrides: Partial<Bar> = {}): Bar {
  return {
    role,
    glyph: null,
    hidden: false,
    offsetX: null,
    offsetY: null,
    ...overrides,
  };
}

export function cloneBar(bar: Bar | null): Bar | null {
  return bar == null ? null : { ...bar };
}

export function barsEqual(a: Bar | null, b: Bar | null) {
  if (a == null || b == null) {
    return a == b;
  }
  return (
    a.role === b.role &&
    a.glyph === b.glyph &&
    a.hidden === b.hidden &&
    a.offsetX === b.offsetX &&
    a.offsetY === b.offsetY
  );
}

const theseosGlyphs: ReadonlySet<MeasureBar> = new Set([
  MeasureBar.MeasureBarTheseos,
  MeasureBar.MeasureBarShortTheseos,
  MeasureBar.MeasureBarTheseosAbove,
  MeasureBar.MeasureBarShortTheseosAbove,
]);

const doubleGlyphs: ReadonlySet<MeasureBar> = new Set([
  MeasureBar.MeasureBarDouble,
  MeasureBar.MeasureBarShortDouble,
  MeasureBar.MeasureBarDoubleAbove,
  MeasureBar.MeasureBarShortDoubleAbove,
]);

/** The role a legacy glyph implies: a theseos is a subdivision. */
export function getBarRoleForGlyph(glyph: MeasureBar) {
  return theseosGlyphs.has(glyph) ? BarRole.Subdivision : BarRole.MeasureEdge;
}

/**
 * Precedence when two bars meet at one boundary: a measure edge beats a
 * subdivision, and a double bar beats a single one.
 */
export function getBarStrength(bar: Bar) {
  if (bar.role === BarRole.Subdivision) {
    return 0;
  }
  return bar.glyph != null && doubleGlyphs.has(bar.glyph) ? 2 : 1;
}

/** Score-level bar style presets (Page Setup). */
export enum BarStylePreset {
  None = 'None',
  SimonosPetras = 'SimonosPetras',
  Karas = 'Karas',
  Custom = 'Custom',
}

/**
 * What a stretch between two boundaries means: a measure (every measure is
 * marked, as in Karas) or unmarked unless something says it is a measure
 * (only unusual measures are marked, as in Simonos Petras).
 */
export enum BarUnbarredStretch {
  Measure = 'Measure',
  Unmarked = 'Unmarked',
}

export enum BarHeight {
  Full = 'Full',
  Half = 'Half',
}

/** When a measure with an odd number of beats gets double outer bars. */
export enum BarOddMeasureDoubleBars {
  Always = 'Always',
  WithSubdivision = 'WithSubdivision',
  Never = 'Never',
}

/** Where a bar at a line break is drawn. */
export enum BarLineBreak {
  End = 'End',
  Start = 'Start',
  Both = 'Both',
}

/**
 * Which sides of a marked measure get a bar: the end only (Simonos Petras)
 * or both (Karas).
 */
export enum BarMeasureSides {
  End = 'End',
  Both = 'Both',
}

/** Where a bar beside an inline martyria is drawn: above it or after it. */
export enum BarMartyriaPlacement {
  Above = 'Above',
  After = 'After',
}
