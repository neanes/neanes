import {
  BarHeight,
  BarLineBreak,
  BarMartyriaPlacement,
  BarMeasureSides,
  BarOddMeasureDoubleBars,
  BarRole,
  BarStylePreset,
  BarUnbarredStretch,
  createBar,
} from '@/models/Bar';
import { NoteElement } from '@/models/Element';
import type { MeasureBar } from '@/models/Neumes';
import { QuantitativeNeume } from '@/models/Neumes';
import type { PageSetup } from '@/models/PageSetup';

import { applyLegacyBarFields } from './LegacyBars';

/** The page setup fields that make up a score's bar style. */
export type BarStyleSettings = Pick<
  PageSetup,
  | 'barStylePreset'
  | 'barUnbarredStretch'
  | 'barHeight'
  | 'barMeasureSides'
  | 'barShowBeatNumbers'
  | 'barOddMeasureDoubleBars'
  | 'barMartyriaPlacement'
  | 'barLineBreak'
>;

/** The local storage key of the last bar style chosen, for new scores. */
export const barStyleLastUsedKey = 'barStyleLastUsed';

export type BarStyleOptions = Omit<BarStyleSettings, 'barStylePreset'>;

/**
 * The options each named preset sets. Custom keeps whatever options the
 * score has. Simonos Petras and Karas follow the conventions in
 * neanes/neanes#151.
 */
export const barStylePresets: Record<
  Exclude<BarStylePreset, BarStylePreset.Custom>,
  BarStyleOptions
> = {
  // Bars are marks only: no measures are derived.
  [BarStylePreset.None]: {
    barUnbarredStretch: BarUnbarredStretch.Unmarked,
    barHeight: BarHeight.Half,
    barMeasureSides: BarMeasureSides.End,
    barShowBeatNumbers: false,
    barOddMeasureDoubleBars: BarOddMeasureDoubleBars.WithSubdivision,
    barMartyriaPlacement: BarMartyriaPlacement.Above,
    barLineBreak: BarLineBreak.End,
  },
  // Only unusual measures are marked, with a typed beat count and a full
  // bar at the end. Double bars are a Karas convention, so none here.
  [BarStylePreset.SimonosPetras]: {
    barUnbarredStretch: BarUnbarredStretch.Unmarked,
    barHeight: BarHeight.Full,
    barMeasureSides: BarMeasureSides.End,
    barShowBeatNumbers: true,
    barOddMeasureDoubleBars: BarOddMeasureDoubleBars.Never,
    barMartyriaPlacement: BarMartyriaPlacement.After,
    barLineBreak: BarLineBreak.End,
  },
  // Every measure is marked with half bars on both sides; odd measures are
  // double-barred.
  [BarStylePreset.Karas]: {
    barUnbarredStretch: BarUnbarredStretch.Measure,
    barHeight: BarHeight.Half,
    barMeasureSides: BarMeasureSides.Both,
    barShowBeatNumbers: false,
    barOddMeasureDoubleBars: BarOddMeasureDoubleBars.Always,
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
    barShowBeatNumbers: pageSetup.barShowBeatNumbers,
    barOddMeasureDoubleBars: pageSetup.barOddMeasureDoubleBars,
    barMartyriaPlacement: pageSetup.barMartyriaPlacement,
    barLineBreak: pageSetup.barLineBreak,
  };
}

/** Selects a preset, setting its options. Custom keeps the options. */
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

function isEnumValue<T extends Record<string, string>>(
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
    typeof style.barShowBeatNumbers !== 'boolean' ||
    !isEnumValue(BarOddMeasureDoubleBars, style.barOddMeasureDoubleBars) ||
    !isEnumValue(BarMartyriaPlacement, style.barMartyriaPlacement) ||
    !isEnumValue(BarLineBreak, style.barLineBreak)
  ) {
    return null;
  }
  return getBarStyle(style as unknown as BarStyleSettings);
}

// Measures of 4, 2 + 2, 3 and 4 beats: a plain measure, a subdivided one, an
// odd one, and a plain one to close.
const sampleMeasures = [[4], [2, 2], [3], [4]];

export type BarStyleSampleItem =
  | { kind: 'neume'; neume: QuantitativeNeume }
  | { kind: 'bar'; glyph: MeasureBar };

/** A short line of one-beat neumes with bars drawn in the given style. */
export function getBarStyleSample(
  style: BarStyleSettings,
): BarStyleSampleItem[] {
  const notes: NoteElement[] = [];
  for (const measure of sampleMeasures) {
    measure.forEach((beats, part) => {
      for (let beat = 0; beat < beats; beat++) {
        const note = new NoteElement();
        note.quantitativeNeume =
          beat % 2 === 0 ? QuantitativeNeume.Ison : QuantitativeNeume.Oligon;
        notes.push(note);
      }
      notes[notes.length - 1].barAfter = createBar(
        part < measure.length - 1 ? BarRole.Subdivision : BarRole.MeasureEdge,
      );
    });
  }
  // The final bar is drawn before nothing, so the sample stops before it.
  notes[notes.length - 1].barAfter = null;

  applyLegacyBarFields(notes, style);

  return notes.flatMap((note): BarStyleSampleItem[] => {
    const items: BarStyleSampleItem[] = [];
    if (note.measureBarLeft != null) {
      items.push({ kind: 'bar', glyph: note.measureBarLeft });
    }
    items.push({ kind: 'neume', neume: note.quantitativeNeume });
    return items;
  });
}
