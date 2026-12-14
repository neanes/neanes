import {
  BarHeight,
  BarLineBreak,
  BarMartyriaPlacement,
  BarMeasureSides,
  BarRole,
  barsArePrinted,
  BarStylePreset,
  BarUnbarredStretch,
  createBar,
} from '@/models/Bar';
import { MartyriaElement, NoteElement } from '@/models/Element';
import {
  MeasureNumber,
  Note,
  QuantitativeNeume,
  RootSign,
  TimeNeume,
} from '@/models/Neumes';
import type { PageSetup } from '@/models/PageSetup';

import { applyBarChanges } from './BarEditing';
import { applyLegacyBarFields, getNumberBarsInList } from './LegacyBars';
import { numbersStartMeasures } from './MeasureNumbers';

/** The page setup fields that make up a score's bar style. */
export type BarStyleSettings = Pick<
  PageSetup,
  | 'barStylePreset'
  | 'barUnbarredStretch'
  | 'barHeight'
  | 'barMeasureSides'
  | 'barPrintBeatNumbers'
  | 'barMartyriaPlacement'
  | 'barLineBreak'
>;

/** The local storage key of the last bar style chosen, for new scores. */
export const barStyleLastUsedKey = 'barStyleLastUsed';

export type BarStyleOptions = Omit<BarStyleSettings, 'barStylePreset'>;

type MeasureOption =
  'barUnbarredStretch' | 'barMeasureSides' | 'barPrintBeatNumbers';

/**
 * The options each named preset sets. Custom keeps whatever options the
 * score has. Bars Only sets the ones that need measures, which it does not
 * offer, and the line break, for which it has a default. It keeps the height,
 * which bars without a glyph override have, and ignores the martyria
 * placement. Not Printed offers no options and sets just the ones that need
 * measures. Simonos Petras and Karas follow the conventions in
 * neanes/neanes#151.
 */
export const barStylePresets: Record<
  BarStylePreset.SimonosPetras | BarStylePreset.Karas,
  BarStyleOptions
> &
  Record<
    BarStylePreset.None,
    Pick<BarStyleOptions, MeasureOption | 'barLineBreak'>
  > &
  Record<BarStylePreset.NotPrinted, Pick<BarStyleOptions, MeasureOption>> = {
  // Bars are marks only: no measures are derived. A bar at a line break is
  // drawn on both lines, as in scores from before bar styles.
  [BarStylePreset.None]: {
    barUnbarredStretch: BarUnbarredStretch.Unmarked,
    barMeasureSides: BarMeasureSides.End,
    barPrintBeatNumbers: true,
    barLineBreak: BarLineBreak.Both,
  },
  // Bars are never drawn, so what they would look like does not matter; it is
  // kept for going back to a style that draws them.
  [BarStylePreset.NotPrinted]: {
    barUnbarredStretch: BarUnbarredStretch.Unmarked,
    barMeasureSides: BarMeasureSides.End,
    barPrintBeatNumbers: true,
  },
  // Only unusual measures are marked, with a beat number and a full bar at
  // the end.
  [BarStylePreset.SimonosPetras]: {
    barUnbarredStretch: BarUnbarredStretch.Unmarked,
    barHeight: BarHeight.Full,
    barMeasureSides: BarMeasureSides.End,
    barPrintBeatNumbers: true,
    barMartyriaPlacement: BarMartyriaPlacement.After,
    barLineBreak: BarLineBreak.End,
  },
  // Every measure is marked with half bars on both sides.
  [BarStylePreset.Karas]: {
    barUnbarredStretch: BarUnbarredStretch.Measure,
    barHeight: BarHeight.Half,
    barMeasureSides: BarMeasureSides.Both,
    barPrintBeatNumbers: true,
    barMartyriaPlacement: BarMartyriaPlacement.Above,
    barLineBreak: BarLineBreak.Both,
  },
};

export function getBarStyle(pageSetup: BarStyleSettings): BarStyleSettings {
  return {
    barStylePreset: pageSetup.barStylePreset,
    barUnbarredStretch: pageSetup.barUnbarredStretch,
    barHeight: pageSetup.barHeight,
    barMeasureSides: pageSetup.barMeasureSides,
    barPrintBeatNumbers: pageSetup.barPrintBeatNumbers,
    barMartyriaPlacement: pageSetup.barMartyriaPlacement,
    barLineBreak: pageSetup.barLineBreak,
  };
}

/** Selects a preset, setting its options (see barStylePresets). */
export function applyBarStylePreset(
  target: BarStyleSettings,
  preset: BarStylePreset,
) {
  target.barStylePreset = preset;
  if (preset !== BarStylePreset.Custom) {
    Object.assign(target, barStylePresets[preset]);
  }
}

/**
 * Selects a preset while editing a score's style. Going back to the preset the
 * score has restores the score's own options, which can differ from the
 * preset's: an old score opens with Bars Only at the height of its bars.
 */
export function selectBarStylePreset(
  target: BarStyleSettings,
  preset: BarStylePreset,
  scoreStyle: BarStyleSettings,
) {
  if (preset === scoreStyle.barStylePreset) {
    Object.assign(target, getBarStyle(scoreStyle));
  } else {
    applyBarStylePreset(target, preset);
  }
}

/**
 * Changes one option. A named preset whose option changes becomes Custom,
 * except None, whose bars are marks only and whose measure options are not
 * offered.
 */
export function setBarStyleOption<K extends keyof BarStyleOptions>(
  target: BarStyleSettings,
  key: K,
  value: BarStyleOptions[K],
) {
  const options: BarStyleOptions = target;
  if (options[key] === value) {
    return;
  }
  options[key] = value;
  if (
    target.barStylePreset !== BarStylePreset.None &&
    target.barStylePreset !== BarStylePreset.Custom
  ) {
    target.barStylePreset = BarStylePreset.Custom;
  }
}

export function isEnumValue<T extends Record<string, string>>(
  values: T,
  value: unknown,
): value is T[keyof T] {
  return Object.values(values).includes(value as string);
}

/**
 * Reads a stored bar style, such as the last used style. Returns null unless
 * every field is valid.
 */
export function parseBarStyle(value: unknown): BarStyleSettings | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const style = value as Record<string, unknown>;
  if (
    !isEnumValue(BarStylePreset, style.barStylePreset) ||
    !isEnumValue(BarUnbarredStretch, style.barUnbarredStretch) ||
    !isEnumValue(BarHeight, style.barHeight) ||
    !isEnumValue(BarMeasureSides, style.barMeasureSides) ||
    typeof style.barPrintBeatNumbers !== 'boolean' ||
    !isEnumValue(BarMartyriaPlacement, style.barMartyriaPlacement) ||
    !isEnumValue(BarLineBreak, style.barLineBreak)
  ) {
    return null;
  }
  return getBarStyle(style as unknown as BarStyleSettings);
}

// The neumes for a part of 2, 3 or 4 beats. Each part ends on the note before
// it, so the martyria is always Di.
const sampleNeumes: Record<number, [QuantitativeNeume, TimeNeume?][]> = {
  2: [[QuantitativeNeume.Oligon], [QuantitativeNeume.Apostrophos]],
  3: [
    [QuantitativeNeume.Ison],
    [QuantitativeNeume.Oligon],
    [QuantitativeNeume.Apostrophos],
  ],
  4: [
    [QuantitativeNeume.Ison],
    [QuantitativeNeume.Oligon, TimeNeume.Klasma_Top],
    [QuantitativeNeume.Apostrophos],
  ],
};

function createSamplePart(
  beats: number,
  bar: BarRole | null = null,
  number: MeasureNumber | null = null,
) {
  const notes = sampleNeumes[beats].map(([neume, timeNeume = null]) => {
    const note = new NoteElement();
    note.quantitativeNeume = neume;
    note.timeNeume = timeNeume;
    return note;
  });
  notes[0].measureNumber = number;
  if (bar != null) {
    notes[notes.length - 1].barAfter = createBar(bar);
  }
  return notes;
}

function createSampleMartyria() {
  const martyria = new MartyriaElement();
  martyria.note = Note.Thi;
  martyria.rootSign = RootSign.DeltaDotted;
  return martyria;
}

// Apart from None and Not Printed, the sample follows the options, not the
// preset name, so that Custom styles get the one that fits them.
function createSampleElements(style: BarStyleSettings) {
  // Bars are marks only, or not drawn at all.
  if (
    style.barStylePreset === BarStylePreset.None ||
    !barsArePrinted(style.barStylePreset)
  ) {
    return [
      ...createSamplePart(4, BarRole.MeasureEdge),
      ...createSamplePart(4, BarRole.MeasureEdge),
      createSampleMartyria(),
    ];
  }
  // Every measure is marked: a plain measure, the most common subdivided one,
  // a short one, and a plain one.
  if (style.barUnbarredStretch === BarUnbarredStretch.Measure) {
    return [
      ...createSamplePart(4, BarRole.MeasureEdge),
      ...createSamplePart(4, BarRole.Subdivision),
      ...createSamplePart(2, BarRole.MeasureEdge),
      ...createSamplePart(3, BarRole.MeasureEdge),
      ...createSamplePart(4, BarRole.MeasureEdge),
      createSampleMartyria(),
    ];
  }
  // Only unusual measures are marked: one among measures without bars.
  return [
    ...createSamplePart(4),
    ...createSamplePart(3, null, MeasureNumber.Three),
    createSampleMartyria(),
    ...createSamplePart(4),
  ];
}

/** A short line of music with its bars and beat numbers in the given style. */
export function getBarStyleSample(style: BarStyleSettings) {
  const elements = createSampleElements(style);
  if (numbersStartMeasures(style)) {
    applyBarChanges(getNumberBarsInList({ elements, startBar: null }, style));
  }
  applyLegacyBarFields(elements, style);
  return elements;
}
