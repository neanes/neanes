/**
 * The View > Measures options, in menu order. They only change what the editor
 * draws over the score, and are never printed or exported.
 */
export const measureDisplayOptions = [
  // Tints the measure around the selection.
  'highlightCurrent',
  // Tints every measure, alternating.
  'highlightAll',
  // Shows measure warnings (markers and the status bar count).
  'showWarnings',
] as const;

export type MeasureDisplayOption = (typeof measureDisplayOptions)[number];

export type MeasureDisplay = Record<MeasureDisplayOption, boolean>;

export const DEFAULT_MEASURE_DISPLAY: Readonly<MeasureDisplay> = {
  highlightCurrent: true,
  highlightAll: false,
  showWarnings: true,
};
