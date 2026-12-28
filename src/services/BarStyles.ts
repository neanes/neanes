import {
  BarAutomaticNumbers,
  BarHeight,
  BarLineBreak,
  BarMartyriaPlacement,
  BarMeasureSides,
  BarRole,
  BarStylePreset,
  barTypesAreChosen,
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
import { PageSetup } from '@/models/PageSetup';

import { applyBarChanges } from './BarEditing';
import { getPlainGlyph } from './BarGlyphs';
import { applyBarSlots } from './BarPass';
import { getNumberBarsInList } from './BarSettlement';
import { beatNumbersAreCounted } from './MeasureDerivation';
import { numbersStartMeasures } from './MeasureNumbers';

/** The page setup fields that make up a score's bar style. */
export type BarStyleSettings = Pick<
  PageSetup,
  | 'barStylePreset'
  | 'barHeight'
  | 'barMeasureSides'
  | 'barPrintBeatNumbers'
  | 'barAutomaticNumbers'
  | 'barMartyriaPlacement'
  | 'barMartyriaIncludesRightAligned'
  | 'barLineBreak'
>;

// The local storage key of the last bar style chosen, for new scores.
const barStyleLastUsedKey = 'barStyleLastUsed';

export type BarStyleOptions = Omit<BarStyleSettings, 'barStylePreset'>;

/**
 * The options each style sets. The style decides what a measure is; these
 * only decide how its bars and numbers are drawn. Bars Only keeps the height,
 * which bars without a glyph override have, ignores the martyria placement, and
 * sets how measures are drawn without offering it. Simonos Petras and Karas
 * follow the conventions in neanes/neanes#151.
 */
const barStylePresets: Record<
  BarStylePreset.SimonosPetras | BarStylePreset.Karas,
  BarStyleOptions
> &
  Record<
    BarStylePreset.None,
    Pick<
      BarStyleOptions,
      | 'barMeasureSides'
      | 'barPrintBeatNumbers'
      | 'barAutomaticNumbers'
      | 'barLineBreak'
    >
  > = {
  // Bars are marks only: no measures are derived. A bar at a line break is
  // drawn on both lines, as in scores from before bar styles.
  [BarStylePreset.None]: {
    barMeasureSides: BarMeasureSides.End,
    barPrintBeatNumbers: true,
    barAutomaticNumbers: BarAutomaticNumbers.Off,
    barLineBreak: BarLineBreak.Both,
  },
  // Only unusual measures are marked, with a beat number and a full bar at
  // the end.
  [BarStylePreset.SimonosPetras]: {
    barHeight: BarHeight.Full,
    barMeasureSides: BarMeasureSides.End,
    barPrintBeatNumbers: true,
    barAutomaticNumbers: BarAutomaticNumbers.Off,
    barMartyriaPlacement: BarMartyriaPlacement.After,
    barMartyriaIncludesRightAligned: false,
    barLineBreak: BarLineBreak.End,
  },
  // Every measure is marked with half bars on both sides.
  [BarStylePreset.Karas]: {
    barHeight: BarHeight.Half,
    barMeasureSides: BarMeasureSides.Both,
    barPrintBeatNumbers: true,
    barAutomaticNumbers: BarAutomaticNumbers.Off,
    barMartyriaPlacement: BarMartyriaPlacement.Above,
    barMartyriaIncludesRightAligned: false,
    barLineBreak: BarLineBreak.Both,
  },
};

/**
 * The options the user can choose in each style (see PageSetupDialog). Beat
 * numbers can be hidden only where typed numbers start measures
 * (numbersStartMeasures); elsewhere they always draw. They can be automatic
 * only where they are counted (beatNumbersAreCounted). Karas does not offer
 * the sides of a measure: every stretch is a measure there, so each bar both
 * ends and starts one.
 */
export const barStyleOptionKeys: Record<
  BarStylePreset,
  readonly (keyof BarStyleOptions)[]
> = {
  [BarStylePreset.None]: ['barLineBreak'],
  [BarStylePreset.SimonosPetras]: [
    'barMeasureSides',
    'barPrintBeatNumbers',
    'barHeight',
    'barMartyriaPlacement',
    'barMartyriaIncludesRightAligned',
    'barLineBreak',
  ],
  [BarStylePreset.Karas]: [
    'barAutomaticNumbers',
    'barHeight',
    'barMartyriaPlacement',
    'barMartyriaIncludesRightAligned',
    'barLineBreak',
  ],
};

// The local storage key of the options last chosen in each style.
const barStyleOptionsKey = 'barStyleOptions';

/** The options remembered for each style, as chosen in Page Setup. */
export type RememberedBarStyleOptions = Partial<
  Record<BarStylePreset, Partial<BarStyleOptions>>
>;

export function getBarStyle(pageSetup: BarStyleSettings): BarStyleSettings {
  return {
    barStylePreset: pageSetup.barStylePreset,
    barHeight: pageSetup.barHeight,
    barMeasureSides: pageSetup.barMeasureSides,
    barPrintBeatNumbers: pageSetup.barPrintBeatNumbers,
    barAutomaticNumbers: pageSetup.barAutomaticNumbers,
    barMartyriaPlacement: pageSetup.barMartyriaPlacement,
    barMartyriaIncludesRightAligned: pageSetup.barMartyriaIncludesRightAligned,
    barLineBreak: pageSetup.barLineBreak,
  };
}

// The options of `style` that the user can choose in its style.
function getChosenOptions(style: BarStyleSettings): Partial<BarStyleOptions> {
  return Object.fromEntries(
    barStyleOptionKeys[style.barStylePreset].map((key) => [key, style[key]]),
  );
}

/** Selects a style, setting its default options (see barStylePresets). */
export function applyBarStylePreset(
  target: BarStyleSettings,
  preset: BarStylePreset,
) {
  target.barStylePreset = preset;
  Object.assign(target, barStylePresets[preset]);
}

/**
 * Selects a style while editing a score's style, with the options remembered
 * for it, if any. Remembered options can include ones the user cannot choose:
 * going back to the score's own style restores all of its options.
 */
export function selectBarStylePreset(
  target: BarStyleSettings,
  preset: BarStylePreset,
  remembered: RememberedBarStyleOptions,
) {
  applyBarStylePreset(target, preset);
  Object.assign(target, remembered[preset]);
}

/**
 * Records the options of `style` as the ones to use the next time its style
 * is selected. Only the options the user can choose are kept.
 */
export function rememberBarStyleOptions(
  remembered: RememberedBarStyleOptions,
  style: BarStyleSettings,
): RememberedBarStyleOptions {
  return { ...remembered, [style.barStylePreset]: getChosenOptions(style) };
}

/** Whether every option the user can choose is at its style's default. */
export function barStyleOptionsAreDefault(style: BarStyleSettings) {
  const defaults: Partial<BarStyleOptions> =
    barStylePresets[style.barStylePreset];
  return barStyleOptionKeys[style.barStylePreset].every(
    (key) => style[key] === defaults[key],
  );
}

/** Sets every option the user can choose to its style's default. */
export function restoreBarStyleDefaults(target: BarStyleSettings) {
  Object.assign(
    target,
    getChosenOptions({ ...target, ...barStylePresets[target.barStylePreset] }),
  );
}

export function isEnumValue<T extends Record<string, string>>(
  values: T,
  value: unknown,
): value is T[keyof T] {
  return Object.values(values).includes(value as string);
}

// Whether each option of a stored style is valid.
const barStyleOptionIsValid: {
  [K in keyof BarStyleOptions]: (value: unknown) => boolean;
} = {
  barHeight: (value) => isEnumValue(BarHeight, value),
  barMeasureSides: (value) => isEnumValue(BarMeasureSides, value),
  barPrintBeatNumbers: (value) => typeof value === 'boolean',
  barAutomaticNumbers: (value) => isEnumValue(BarAutomaticNumbers, value),
  barMartyriaPlacement: (value) => isEnumValue(BarMartyriaPlacement, value),
  barMartyriaIncludesRightAligned: (value) => typeof value === 'boolean',
  barLineBreak: (value) => isEnumValue(BarLineBreak, value),
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * Reads a stored bar style, such as the last used style. Returns null unless
 * every field is valid.
 */
export function parseBarStyle(value: unknown): BarStyleSettings | null {
  if (
    !isRecord(value) ||
    !isEnumValue(BarStylePreset, value.barStylePreset) ||
    !Object.entries(barStyleOptionIsValid).every(([key, isValid]) =>
      isValid(value[key]),
    )
  ) {
    return null;
  }
  return getBarStyle(value as unknown as BarStyleSettings);
}

/**
 * Reads the bar style that stored neumes come from. Neumes stored by versions
 * before bar styles have none: their bars were drawn as in Bars Only.
 */
export function parseSourceBarStyle(value: unknown): BarStyleSettings {
  return parseBarStyle(value) ?? getBarStyle(new PageSetup());
}

/**
 * Reads the stored options of each style (see rememberBarStyleOptions),
 * keeping only the valid options the user can choose in that style.
 */
export function parseRememberedBarStyleOptions(
  value: unknown,
): RememberedBarStyleOptions {
  if (!isRecord(value)) {
    return {};
  }
  const remembered: RememberedBarStyleOptions = {};
  for (const preset of Object.values(BarStylePreset)) {
    const options = value[preset];
    if (isRecord(options)) {
      remembered[preset] = Object.fromEntries(
        barStyleOptionKeys[preset]
          .filter((key) => barStyleOptionIsValid[key](options[key]))
          .map((key) => [key, options[key]]),
      );
    }
  }
  return remembered;
}

/** The last bar style chosen in Page Setup, if any is stored. */
export function loadLastUsedBarStyle(): BarStyleSettings | null {
  try {
    return parseBarStyle(
      JSON.parse(localStorage.getItem(barStyleLastUsedKey) ?? 'null'),
    );
  } catch (error) {
    console.error(error);
    return null;
  }
}

/** The options last chosen in each style (see rememberBarStyleOptions). */
export function loadRememberedBarStyleOptions(): RememberedBarStyleOptions {
  try {
    return parseRememberedBarStyleOptions(
      JSON.parse(localStorage.getItem(barStyleOptionsKey) ?? 'null'),
    );
  } catch (error) {
    console.error(error);
    return {};
  }
}

/**
 * Stores a style chosen in Page Setup as the one for new scores, and its
 * options as the ones to use the next time its style is selected.
 */
export function saveBarStyleChoice(style: BarStyleSettings) {
  try {
    localStorage.setItem(barStyleLastUsedKey, JSON.stringify(style));
    localStorage.setItem(
      barStyleOptionsKey,
      JSON.stringify(
        rememberBarStyleOptions(loadRememberedBarStyleOptions(), style),
      ),
    );
  } catch (error) {
    console.error(error);
  }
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
    // Only Bars Only uses the glyph.
    notes[notes.length - 1].barAfter = createBar(bar, {
      glyph: getPlainGlyph(bar, BarHeight.Half),
    });
  }
  return notes;
}

function createSampleMartyria() {
  const martyria = new MartyriaElement();
  martyria.note = Note.Thi;
  martyria.rootSign = RootSign.DeltaDotted;
  return martyria;
}

function createSampleElements(style: BarStyleSettings) {
  // Bars are marks only.
  if (barTypesAreChosen(style.barStylePreset)) {
    return [
      ...createSamplePart(4, BarRole.MeasureEdge),
      ...createSamplePart(4, BarRole.MeasureEdge),
      createSampleMartyria(),
    ];
  }
  // Every measure is marked: a plain measure, the most common subdivided one,
  // a short one, and a plain one.
  if (beatNumbersAreCounted(style)) {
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
  applyBarSlots(elements, style);
  return elements;
}
