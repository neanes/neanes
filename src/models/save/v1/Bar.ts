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
