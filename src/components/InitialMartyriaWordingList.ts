import {
  enumerateInitialMartyriaStructures,
  initialMartyriaModeIdentificationMethods,
  initialMartyriaNumeralStyles,
  relationalModeNamingSchemes,
} from '@/models/InitialMartyriaGrammar';
import {
  getInitialMartyriaLabelPosition,
  getInitialMartyriaPrintedForm,
  getInitialMartyriaPrintedParts,
  getInitialMartyriaWordingKey,
  initialMartyriaStructureSupportsMusicFontLettering,
} from '@/models/InitialMartyriaResolver';
import {
  INITIAL_MARTYRIA_LETTERINGS,
  INITIAL_MARTYRIA_MODE_IDENTIFICATION_METHODS,
  INITIAL_MARTYRIA_MODE_NAMING_SCHEMES,
  INITIAL_MARTYRIA_NUMERAL_KINDS,
  type InitialMartyriaLabelVariant,
  type InitialMartyriaLanguageId,
  type InitialMartyriaLettering,
  type InitialMartyriaModeNamingScheme,
  type InitialMartyriaStructure,
  initialMartyriaStructureShowsModeSign,
  isInitialMartyriaModeSignAloneStructure,
  isInitialMartyriaTextStructure,
  type ModeKeyMode,
} from '@/models/InitialMartyriaStyle';

/*
 * The wording picker's lists. A wording is chosen by how it writes the first
 * mode and, where that leaves a choice, how it writes the plagal modes:
 * between them the first and plagal first modes tell every wording of a
 * language apart. Everything here is derived from the grammar and lexicon,
 * so the picker only formats it.
 */

/** The choices above the lists, as set on every wording they hold. */
export interface InitialMartyriaWordingAxes {
  languageId: InitialMartyriaLanguageId;
  labelVariant?: InitialMartyriaLabelVariant;
  transliterateNoteNames: boolean;
}

/** The mode the first list previews. */
export const FIRST_MODE: ModeKeyMode = 1;

/** The mode the plagal list previews. */
export const PLAGAL_FIRST_MODE: ModeKeyMode = 5;

export interface InitialMartyriaWordingChoice {
  key: string;
  structure: InitialMartyriaStructure;
  lettering: InitialMartyriaLettering;
}

/** One way of writing the first mode, and the wordings that write it so. */
export interface InitialMartyriaFirstModeOption {
  key: string;
  lettering: InitialMartyriaLettering;
  /** Whether it shows the sign; wordings shown by text alone do not. */
  withSign: boolean;
  /** One per way of writing the plagal modes, in scheme order. */
  wordings: InitialMartyriaWordingChoice[];
}

export interface InitialMartyriaWordingList {
  /** The options in text lettering, in the order they are shown. */
  options: InitialMartyriaFirstModeOption[];
  /** The options in the neume font's lettering, shown after the rest. */
  neumeFontOptions: InitialMartyriaFirstModeOption[];
  /** Whether some first mode can be paired with more than one plagal form. */
  offersPlagalChoice: boolean;
}

/** The fixed order of the plagal list. */
const modeNamingSchemeOrder: InitialMartyriaModeNamingScheme[] = [
  ...relationalModeNamingSchemes,
  INITIAL_MARTYRIA_MODE_NAMING_SCHEMES.Absolute,
];

/** How a wording writes the plagal modes, or null for the sign alone. */
export function getInitialMartyriaPlagalScheme(
  structure: InitialMartyriaStructure,
) {
  return isInitialMartyriaModeSignAloneStructure(structure)
    ? null
    : structure.modeNamingScheme;
}

function compareRanks(a: number[], b: number[]) {
  for (let index = 0; index < Math.min(a.length, b.length); index++) {
    if (a[index] !== b[index]) {
      return a[index] - b[index];
    }
  }
  return a.length - b.length;
}

/*
 * Where a wording sorts, the same rule for every language. The sign with
 * the mode word comes first, the mode word first. Numbered wordings follow,
 * by their number: digits, ordinal digits, Roman numerals, alphabetic
 * numerals, number words, ordinal words; then the mode word before the
 * number, and the sign before none. The bare sign, with no words, is last.
 */
function getSortRank(structure: InitialMartyriaStructure): number[] {
  if (isInitialMartyriaModeSignAloneStructure(structure)) {
    return [2];
  }
  const labelRank =
    getInitialMartyriaLabelPosition(structure) === 'before' ? 0 : 1;
  if (!isInitialMartyriaTextStructure(structure)) {
    return [0, labelRank];
  }
  return [
    1,
    initialMartyriaNumeralStyles.indexOf(structure.numeralStyle),
    structure.numeralKind === INITIAL_MARTYRIA_NUMERAL_KINDS.Cardinal ? 0 : 1,
    structure.numberingSystem == null ? 0 : 1,
    labelRank,
    structure.modeIdentificationMethod ===
    INITIAL_MARTYRIA_MODE_IDENTIFICATION_METHODS.TextAndModeSign
      ? 0
      : 1,
  ];
}

function getSchemeRank(structure: InitialMartyriaStructure) {
  const scheme = getInitialMartyriaPlagalScheme(structure);
  return scheme == null ? 0 : modeNamingSchemeOrder.indexOf(scheme);
}

function addWording(
  options: Map<string, InitialMartyriaFirstModeOption>,
  structure: InitialMartyriaStructure,
  lettering: InitialMartyriaLettering,
) {
  const wording = { structure, lettering };
  const key = `${lettering}\n${getInitialMartyriaPrintedForm(structure, FIRST_MODE)}`;
  let option = options.get(key);
  if (option == null) {
    option = {
      key,
      lettering,
      withSign: initialMartyriaStructureShowsModeSign(structure),
      wordings: [],
    };
    options.set(key, option);
  }
  option.wordings.push({
    key: getInitialMartyriaWordingKey(wording),
    ...wording,
  });
}

function sortOptions(options: Map<string, InitialMartyriaFirstModeOption>) {
  const sorted = [...options.values()];
  for (const option of sorted) {
    option.wordings.sort(
      (a, b) => getSchemeRank(a.structure) - getSchemeRank(b.structure),
    );
  }
  return sorted.sort((a, b) =>
    compareRanks(
      getSortRank(a.wordings[0].structure),
      getSortRank(b.wordings[0].structure),
    ),
  );
}

/**
 * Every wording of a language and its word for the mode, once each,
 * grouped by how it writes the first mode. Wordings the neume font can
 * letter are offered in that lettering too, in a list of their own.
 */
export function buildInitialMartyriaWordingList(
  axes: InitialMartyriaWordingAxes,
): InitialMartyriaWordingList {
  const textOptions = new Map<string, InitialMartyriaFirstModeOption>();
  const neumeFontOptions = new Map<string, InitialMartyriaFirstModeOption>();
  for (const method of initialMartyriaModeIdentificationMethods) {
    for (const { structure } of enumerateInitialMartyriaStructures({
      ...axes,
      modeIdentificationMethod: method,
    })) {
      addWording(textOptions, structure, INITIAL_MARTYRIA_LETTERINGS.Text);
      if (initialMartyriaStructureSupportsMusicFontLettering(structure)) {
        addWording(
          neumeFontOptions,
          structure,
          INITIAL_MARTYRIA_LETTERINGS.MusicFont,
        );
      }
    }
  }
  const options = sortOptions(textOptions);
  const neumeFont = sortOptions(neumeFontOptions);
  return {
    options,
    neumeFontOptions: neumeFont,
    offersPlagalChoice: [...options, ...neumeFont].some(
      (option) => option.wordings.length > 1,
    ),
  };
}

/** The options shown, in both letterings, given the With sign switch. */
export function getVisibleInitialMartyriaOptions(
  list: InitialMartyriaWordingList,
  withSign: boolean,
): Pick<InitialMartyriaWordingList, 'options' | 'neumeFontOptions'> {
  const matches = (option: InitialMartyriaFirstModeOption) =>
    option.withSign === withSign;
  return {
    options: list.options.filter(matches),
    neumeFontOptions: list.neumeFontOptions.filter(matches),
  };
}

/** The option and wording a wording key stands for among some options. */
export function findInitialMartyriaWording(
  options: InitialMartyriaFirstModeOption[],
  key: string | null,
) {
  for (const option of options) {
    const wording = option.wordings.find((item) => item.key === key);
    if (wording != null) {
      return { option, wording };
    }
  }
  return null;
}

/**
 * The wording a first-mode option gives: the one that writes the plagal
 * modes as the current wording does, or else its first.
 */
export function chooseInitialMartyriaFirstModeOption(
  option: InitialMartyriaFirstModeOption,
  current: InitialMartyriaWordingChoice | null,
) {
  const scheme =
    current == null ? null : getInitialMartyriaPlagalScheme(current.structure);
  return (
    option.wordings.find(
      (wording) => getInitialMartyriaPlagalScheme(wording.structure) === scheme,
    ) ?? option.wordings[0]
  );
}

/**
 * The wording among some options that writes the same words as another,
 * with or without the sign: what the With sign switch moves the choice to.
 */
export function findInitialMartyriaSignCounterpart(
  options: InitialMartyriaFirstModeOption[],
  wording: Pick<InitialMartyriaWordingChoice, 'structure' | 'lettering'>,
) {
  const { structure } = wording;
  if (!isInitialMartyriaTextStructure(structure)) {
    return null;
  }
  const counterpart: InitialMartyriaStructure = {
    ...structure,
    modeIdentificationMethod:
      structure.modeIdentificationMethod ===
      INITIAL_MARTYRIA_MODE_IDENTIFICATION_METHODS.Text
        ? INITIAL_MARTYRIA_MODE_IDENTIFICATION_METHODS.TextAndModeSign
        : INITIAL_MARTYRIA_MODE_IDENTIFICATION_METHODS.Text,
  };
  return (
    findInitialMartyriaWording(
      options,
      getInitialMartyriaWordingKey({
        structure: counterpart,
        lettering: wording.lettering,
      }),
    )?.wording ?? null
  );
}

/**
 * What a choice the lists no longer show moves to: the same wording with
 * the word for the mode and note names the lists now use, or with the sign
 * or without it, or else the first option.
 */
export function findInitialMartyriaWordingReplacement(
  options: InitialMartyriaFirstModeOption[],
  previous: InitialMartyriaWordingChoice | null,
  axes: Pick<
    InitialMartyriaWordingAxes,
    'labelVariant' | 'transliterateNoteNames'
  >,
) {
  if (previous != null) {
    const { transliterateNoteNames, labelVariant } = axes;
    const structure = previous.structure;
    // The sign alone has no word for the mode to change.
    const adjusted = {
      lettering: previous.lettering,
      structure: isInitialMartyriaModeSignAloneStructure(structure)
        ? { ...structure, transliterateNoteNames }
        : { ...structure, labelVariant, transliterateNoteNames },
    };
    const replacement =
      findInitialMartyriaWording(
        options,
        getInitialMartyriaWordingKey(adjusted),
      )?.wording ?? findInitialMartyriaSignCounterpart(options, adjusted);
    if (replacement != null) {
      return replacement;
    }
  }
  return options.length === 0
    ? null
    : chooseInitialMartyriaFirstModeOption(options[0], previous);
}

/** The words an option's name uses for what is not printed as words. */
export interface InitialMartyriaOptionNameWords {
  /** Stands for the sign where the mode prints it. */
  sign: string;
  /** Names an option in the neume font's lettering. */
  neumeFont: (name: string) => string;
}

/**
 * A plain-text name for how a wording writes a mode: its printed words,
 * with a word where the sign stands, so wordings that differ only by the
 * sign or its place are named apart.
 */
export function getInitialMartyriaWordingOptionName(
  wording: Pick<InitialMartyriaWordingChoice, 'structure' | 'lettering'>,
  mode: ModeKeyMode,
  words: InitialMartyriaOptionNameWords,
) {
  const name = getInitialMartyriaPrintedParts(wording.structure, mode)
    .map((part) => (part.kind === 'text' ? part.content : words.sign))
    .join(' ');
  return wording.lettering === INITIAL_MARTYRIA_LETTERINGS.MusicFont
    ? words.neumeFont(name)
    : name;
}
