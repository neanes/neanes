import type { MeasureBar } from '@/models/save/v1/Neumes';

export enum BarRole {
  MeasureEdge = 'MeasureEdge',
  Subdivision = 'Subdivision',
}

export enum BarStylePreset {
  None = 'None',
  SimonosPetras = 'SimonosPetras',
  Karas = 'Karas',
  Custom = 'Custom',
}

export enum BarUnbarredStretch {
  Measure = 'Measure',
  Unmarked = 'Unmarked',
}

export enum BarHeight {
  Full = 'Full',
  Half = 'Half',
}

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

// A boundary saved on the element it follows (barAfter) or on the neume whose
// split point it sits at (barInside). Optional fields at their defaults are
// omitted.
export class Bar {
  public role: BarRole = BarRole.MeasureEdge;
  public glyph: MeasureBar | undefined = undefined;
  public hidden: boolean | undefined = undefined;
  public offsetX: number | undefined = undefined;
  public offsetY: number | undefined = undefined;
}
