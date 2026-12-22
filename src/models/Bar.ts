import { MeasureBar, MeasureNumber } from './Neumes';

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
   * The type of the bar in Bars Only, where every bar has one and no setting
   * of the score affects it. The other styles decide how bars look, and a
   * change to one of them sets it to null. Always an inline glyph, never an "Above" variant: the boundary's position
   * says whether it sits inside a neume.
   */
  glyph: MeasureBar | null;
  /**
   * On a measure edge, whether a marked measure starts here and runs to the
   * next measure edge. Used where only unusual measures are marked and where
   * bars are not printed; elsewhere every stretch is a measure, or none is.
   */
  startsMeasure: boolean;
  /**
   * With `startsMeasure`, whether the bar is there only for that. Such a bar
   * ends nothing, so it is not drawn where bars are only at the end of
   * measures, or at the start of a section.
   */
  startOnly: boolean;
  /**
   * Whether the bar was placed on the martyria after it, not on the element
   * before it. It decides where Bars Only draws a bar before a martyria. The
   * other styles keep and ignore it.
   */
  onMartyria: boolean;
  offsetX: number | null;
  offsetY: number | null;
}

export function createBar(role: BarRole, overrides: Partial<Bar> = {}): Bar {
  return {
    role,
    glyph: null,
    startsMeasure: false,
    startOnly: false,
    onMartyria: false,
    offsetX: null,
    offsetY: null,
    ...overrides,
  };
}

export function cloneBar(bar: Bar | null): Bar | null {
  return bar == null ? null : { ...bar };
}

export const theseosGlyphs: ReadonlySet<MeasureBar> = new Set([
  MeasureBar.MeasureBarTheseos,
  MeasureBar.MeasureBarShortTheseos,
  MeasureBar.MeasureBarTheseosAbove,
  MeasureBar.MeasureBarShortTheseosAbove,
]);

export const doubleGlyphs: ReadonlySet<MeasureBar> = new Set([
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
  /**
   * Bars mark measures for editing and layout, and are never drawn in the
   * score (classical scores).
   */
  NotPrinted = 'NotPrinted',
}

/**
 * Whether bars are drawn. Otherwise they have no glyphs, take no room, and
 * only the editor shows them.
 */
export function barsArePrinted(preset: BarStylePreset) {
  return preset !== BarStylePreset.NotPrinted;
}

/**
 * Whether only the stretches that the user marks are measures (see
 * Bar.startsMeasure), as in classical scores.
 */
export function measuresAreMarked(preset: BarStylePreset) {
  return preset === BarStylePreset.NotPrinted;
}

/**
 * Whether the user chooses the glyph of each bar, as in Bars Only. In the
 * other styles the style decides, and glyph overrides are ignored.
 */
export function barTypesAreChosen(preset: BarStylePreset) {
  return preset === BarStylePreset.None;
}

export enum BarHeight {
  Full = 'Full',
  Half = 'Half',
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

/**
 * Where a bar beside a martyria is drawn: above it or after it. A bar beside a
 * right-aligned one follows this only if the score says so (see
 * PageSetup.barMartyriaIncludesRightAligned).
 */
export enum BarMartyriaPlacement {
  Above = 'Above',
  After = 'After',
}

/** The beats in a measure a typed number starts. */
export const measureNumberBeats: Record<MeasureNumber, number> = {
  [MeasureNumber.Two]: 2,
  [MeasureNumber.Three]: 3,
  [MeasureNumber.Four]: 4,
  [MeasureNumber.Five]: 5,
  [MeasureNumber.Six]: 6,
  [MeasureNumber.Seven]: 7,
  [MeasureNumber.Eight]: 8,
};
