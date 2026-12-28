import type { ModeKeyElement } from '@/models/Element';
import { ModeSign } from '@/models/Neumes';
import type { PageSetup } from '@/models/PageSetup';
import {
  type ParagraphStyle,
  type ParagraphStyleOverrides,
  type ResolvedParagraphStyle,
  resolveParagraphStyle,
} from '@/models/ParagraphStyle';
import { getScaleNoteValue, ScaleNote } from '@/models/Scales';
import { capitalizeInitial } from '@/utils/capitalizeInitial';
import { deepEquals } from '@/utils/deepEquals';
import { DEFAULT_FONT_STYLE } from '@/utils/fontConstants';
import {
  composeNumericVariant,
  parseNumericVariant,
} from '@/utils/fontVariants';

import { getScoreDefaultInitialMartyriaStyle } from './InitialMartyriaCommonWordings';
import {
  arabicIndicDigits,
  getInitialMartyriaLexicon,
  getInitialMartyriaSpokenLexicon,
  hasRaisableOrdinalSuffix,
  initialMartyriaCanonicalNotes,
  initialMartyriaCanonicalNotesByScaleDegree,
  type InitialMartyriaLexicon,
  originalGreekNoteNames,
  romanNumerals,
} from './InitialMartyriaLexicon';
import { getInitialMartyriaRenderingConvention } from './InitialMartyriaRenderingConventions';
import {
  INITIAL_MARTYRIA_LANGUAGE_IDS,
  INITIAL_MARTYRIA_LETTERINGS,
  INITIAL_MARTYRIA_MODE_IDENTIFICATION_METHODS,
  INITIAL_MARTYRIA_MODE_NAMING_SCHEMES,
  INITIAL_MARTYRIA_NUMBERING_SYSTEMS,
  INITIAL_MARTYRIA_NUMERAL_KINDS,
  INITIAL_MARTYRIA_NUMERAL_QUALIFIERS,
  INITIAL_MARTYRIA_NUMERAL_STYLES,
  type InitialMartyriaAppearance,
  type InitialMartyriaCanonicalNote,
  type InitialMartyriaContext,
  type InitialMartyriaLettering,
  type InitialMartyriaModeNameSemantics,
  type InitialMartyriaNamedStructure,
  type InitialMartyriaStartingNoteRun,
  type InitialMartyriaStructure,
  initialMartyriaStructureHasOrdinalDigits,
  type InitialMartyriaStyle,
  type InitialMartyriaStyleResolution,
  type InitialMartyriaTextSemantic,
  type InitialMartyriaWrittenModeNameSemantics,
  isInitialMartyriaModeSignAloneStructure,
  isInitialMartyriaTextStructure,
  type ModeKeyMode,
  type ResolvedInitialMartyriaRun,
  type ResolvedInitialMartyriaStyle,
} from './InitialMartyriaStyle';
import {
  type ModeKeyChipKind,
  type ModeKeyContentItem,
  type ModeKeyTextItem,
  orderModeKeyContent,
} from './ModeKeyContent';
import { getModeKeyTrailingGlyphGroups } from './ModeKeys';

type InitialMartyriaComponent =
  | {
      kind: 'text';
      semantic: InitialMartyriaTextSemantic;
      content: string;
    }
  | {
      kind: 'stackedCharacters';
      semantic: InitialMartyriaTextSemantic;
      top: string;
      bottom: string;
    }
  | { kind: 'modeSign' }
  | { kind: 'startingNoteCluster' };

/** The authentic mode each plagal mode is numbered after. */
const authenticModeNumbers: Partial<Record<ModeKeyMode, ModeKeyMode>> = {
  5: 1,
  6: 2,
  8: 4,
};

function isPlagalMode(mode: ModeKeyMode) {
  return authenticModeNumbers[mode] != null;
}

/** Whether the naming scheme marks plagal modes instead of numbering them. */
function usesPlagalNaming(
  semantics: Pick<InitialMartyriaModeNameSemantics, 'modeNamingScheme'>,
) {
  return (
    semantics.modeNamingScheme !== INITIAL_MARTYRIA_MODE_NAMING_SCHEMES.Absolute
  );
}

/** Under plagal terminology the grave mode is named, not numbered. */
function usesGraveNaming(
  semantics: Pick<InitialMartyriaModeNameSemantics, 'modeNamingScheme'>,
  mode: ModeKeyMode,
) {
  return mode === 7 && usesPlagalNaming(semantics);
}

/** The word marking a plagal mode under the style's naming scheme. */
function getPlagalMarkerWord(
  semantics: Pick<InitialMartyriaModeNameSemantics, 'modeNamingScheme'>,
  lexicon: InitialMartyriaLexicon,
) {
  return semantics.modeNamingScheme ===
    INITIAL_MARTYRIA_MODE_NAMING_SCHEMES.AuthenticCounterpart
    ? (lexicon.plagalCounterpartWord ?? lexicon.plagalWord)
    : lexicon.plagalWord;
}

function getInitialMartyriaModeNumber(
  semantics: Pick<InitialMartyriaModeNameSemantics, 'modeNamingScheme'>,
  mode: ModeKeyMode,
) {
  if (
    semantics.modeNamingScheme === INITIAL_MARTYRIA_MODE_NAMING_SCHEMES.Absolute
  ) {
    return mode;
  }
  if (mode === 7) {
    // Under plagal terminology the grave mode is named, not numbered.
    return null;
  }
  return authenticModeNumbers[mode] ?? mode;
}

function getInitialMartyriaNumeralWord(
  semantics: InitialMartyriaModeNameSemantics,
  lexicon: InitialMartyriaLexicon,
  mode: ModeKeyMode,
) {
  const modeNumber = getInitialMartyriaModeNumber(semantics, mode);
  if (modeNumber == null) {
    return null;
  }
  if (semantics.numeralKind === INITIAL_MARTYRIA_NUMERAL_KINDS.Cardinal) {
    return lexicon.cardinalWords == null
      ? null
      : lexicon.cardinalWords[modeNumber];
  }
  const counterpartOrdinal =
    semantics.modeNamingScheme ===
    INITIAL_MARTYRIA_MODE_NAMING_SCHEMES.AuthenticCounterpart
      ? lexicon.plagalCounterpartOrdinalWords?.[mode]
      : undefined;
  if (counterpartOrdinal != null) {
    return counterpartOrdinal;
  }
  const words =
    semantics.numeralQualifier ===
    INITIAL_MARTYRIA_NUMERAL_QUALIFIERS.Prenominal
      ? (lexicon.ordinalWordsPrenominal ?? lexicon.ordinalWords)
      : lexicon.ordinalWords;
  const word = words[modeNumber];
  return semantics.numeralQualifier ===
    INITIAL_MARTYRIA_NUMERAL_QUALIFIERS.Prenominal
    ? capitalizeInitial(word)
    : word;
}

function getInitialMartyriaNumeralText(
  semantics: InitialMartyriaWrittenModeNameSemantics,
  lexicon: InitialMartyriaLexicon,
  mode: ModeKeyMode,
) {
  if (semantics.numeralStyle === INITIAL_MARTYRIA_NUMERAL_STYLES.Words) {
    return getInitialMartyriaNumeralWord(semantics, lexicon, mode);
  }
  const modeNumber = getInitialMartyriaModeNumber(semantics, mode);
  if (modeNumber == null) {
    return null;
  }
  if (
    semantics.numeralStyle ===
    INITIAL_MARTYRIA_NUMERAL_STYLES.AlphabeticNumerals
  ) {
    return lexicon.alphabeticNumerals == null
      ? null
      : lexicon.alphabeticNumerals[modeNumber];
  }
  const base =
    semantics.numeralStyle === INITIAL_MARTYRIA_NUMERAL_STYLES.Digits
      ? semantics.numberingSystem ===
        INITIAL_MARTYRIA_NUMBERING_SYSTEMS.ArabicIndic
        ? arabicIndicDigits[modeNumber]
        : String(modeNumber)
      : romanNumerals[modeNumber];
  return semantics.numeralKind === INITIAL_MARTYRIA_NUMERAL_KINDS.Ordinal &&
    lexicon.formatOrdinal
    ? lexicon.formatOrdinal(
        base,
        semantics.numeralStyle,
        semantics.numeralQualifier,
      )
    : base;
}

function getInitialMartyriaLabelText(
  lexicon: InitialMartyriaLexicon,
  trailingLabel: boolean,
  withOrdinal: boolean,
) {
  if (trailingLabel) {
    return lexicon.lowercaseTrailingLabel
      ? lexicon.label.toLocaleLowerCase()
      : lexicon.label;
  }
  if (lexicon.labelWithOrdinal != null && withOrdinal) {
    return lexicon.labelWithOrdinal;
  }
  return lexicon.label;
}

function usesPlagalAbbreviationInText(
  structure: Pick<InitialMartyriaWrittenModeNameSemantics, 'numeralStyle'> &
    Pick<InitialMartyriaStructure, 'languageId' | 'labelVariant'>,
) {
  return getInitialMartyriaRenderingConvention(
    structure,
  ).plagalAbbreviationNumeralStyles.includes(structure.numeralStyle);
}

/** A prenominal mode name puts the mode word after the numeral. */
function usesTrailingLabel(
  semantics: Pick<InitialMartyriaModeNameSemantics, 'numeralQualifier'>,
) {
  return (
    semantics.numeralQualifier ===
    INITIAL_MARTYRIA_NUMERAL_QUALIFIERS.Prenominal
  );
}

function text(
  semantic: InitialMartyriaTextSemantic,
  content: string,
): InitialMartyriaComponent {
  return { kind: 'text', semantic, content };
}

function plagalAbbreviation(): InitialMartyriaComponent {
  return {
    kind: 'stackedCharacters',
    semantic: 'plagalAbbreviation',
    top: 'λ',
    bottom: 'π',
  };
}

/** Whether an absolute name sets the sign group after the label (Glas [sign]). */
function modeSignGroupFollowsLabel(
  semantics: Pick<InitialMartyriaModeNameSemantics, 'modeNamingScheme'>,
  lexicon: InitialMartyriaLexicon,
) {
  return (
    semantics.modeNamingScheme ===
      INITIAL_MARTYRIA_MODE_NAMING_SCHEMES.Absolute &&
    lexicon.absoluteModeSignFollowsLabel
  );
}

function orderInitialMartyriaModeName<T>(
  semantics: InitialMartyriaModeNameSemantics,
  lexicon: InitialMartyriaLexicon,
  identifier: T | null,
  marker: T | null,
  label: T | null,
) {
  const trailingLabel = usesTrailingLabel(semantics);
  if (
    semantics.modeNamingScheme ===
    INITIAL_MARTYRIA_MODE_NAMING_SCHEMES.PlagalClass
  ) {
    return trailingLabel
      ? [identifier, marker, label]
      : [marker, label, identifier];
  }

  if (trailingLabel) {
    return [marker, identifier, label];
  }

  if (modeSignGroupFollowsLabel(semantics, lexicon)) {
    // Absolute names have no plagal word, so a marker here is the sign's
    // own abbreviation, which stays beside it.
    return [label, marker, identifier];
  }

  const counterpartMarkerPosition =
    lexicon.plagalCounterpartMarkerPosition ?? 'phraseStart';
  return counterpartMarkerPosition === 'beforeNumeral'
    ? [label, marker, identifier]
    : [marker, label, identifier];
}

/**
 * The spoken mode name for one mode under some mode-name semantics. The
 * numeral is always read as a word, so "Mode 5" and "Mode V" both read
 * "Mode Five"; a printed plagal sign is not read on its own, since the
 * semantics already say whether the mode is named plagal.
 */
function getInitialMartyriaModeNameReading(
  printedSemantics: InitialMartyriaModeNameSemantics,
  lexicon: InitialMartyriaLexicon,
  mode: ModeKeyMode,
) {
  const semantics: InitialMartyriaModeNameSemantics =
    lexicon.readsNumbersAsOrdinals
      ? {
          ...printedSemantics,
          numeralKind: INITIAL_MARTYRIA_NUMERAL_KINDS.Ordinal,
        }
      : printedSemantics;
  const grave = usesGraveNaming(semantics, mode);
  let identifier: string | null = null;
  let marker: string | null = null;
  if (grave && lexicon.graveWord != null) {
    if (lexicon.graveWordAfterLabel) {
      identifier = lexicon.graveWord;
    } else {
      marker = lexicon.graveWord;
    }
  } else {
    // The counterpart form (Greek genitive) wins where the language has one.
    identifier = getInitialMartyriaNumeralWord(
      grave
        ? {
            ...semantics,
            modeNamingScheme: INITIAL_MARTYRIA_MODE_NAMING_SCHEMES.Absolute,
          }
        : semantics,
      lexicon,
      mode,
    );
    if (isPlagalMode(mode) && usesPlagalNaming(semantics)) {
      marker = getPlagalMarkerWord(semantics, lexicon) ?? null;
    }
  }
  const label = getInitialMartyriaLabelText(
    lexicon,
    usesTrailingLabel(semantics),
    semantics.numeralKind === INITIAL_MARTYRIA_NUMERAL_KINDS.Ordinal,
  );

  return orderInitialMartyriaModeName(
    semantics,
    lexicon,
    identifier,
    marker,
    label,
  )
    .filter((component): component is string => component != null)
    .join(' ');
}

/**
 * How a structure names one mode aloud. Text with the sign reads the text
 * alone, since the sign repeats it. The sign alone, which prints no words,
 * reads as the language's conventional name for the mode it stands for.
 */
export function getInitialMartyriaModeReading(
  structure: InitialMartyriaStructure,
  mode: ModeKeyMode,
) {
  if (isInitialMartyriaModeSignAloneStructure(structure)) {
    const lexicon = getInitialMartyriaSpokenLexicon({
      languageId: structure.languageId,
    });
    return getInitialMartyriaModeNameReading(
      lexicon.modeSignAloneReading,
      lexicon,
      mode,
    );
  }
  return getInitialMartyriaModeNameReading(
    structure,
    getInitialMartyriaSpokenLexicon(structure),
    mode,
  );
}

const keLowNoteValue = getScaleNoteValue(ScaleNote.KeLow);
const zoHighNoteValue = getScaleNoteValue(ScaleNote.ZoHigh);

/** What a reading needs of an initial martyria: its mode and its notes. */
type InitialMartyriaReadingContext = Pick<
  InitialMartyriaContext,
  'mode' | 'physicalNote' | 'pitchCluster'
>;

/*
 * The starting note read aloud: "from Pa". It names the notes the martyria
 * prints, since the reading stands in for them. A martyria that prints no
 * note names its physical starting note, with its octave marked.
 */
function getInitialMartyriaStartingNoteReading(
  structure: InitialMartyriaStructure,
  { physicalNote, pitchCluster }: InitialMartyriaReadingContext,
) {
  const lexicon = getInitialMartyriaLexicon(structure);
  const noteNames = lexicon.usesGreekScript
    ? originalGreekNoteNames
    : lexicon.transliteratedNoteNames;
  const printedNames = [pitchCluster.primary, pitchCluster.secondary]
    .filter((pitchNote) => pitchNote != null)
    .map((pitchNote) => noteNames.names[pitchNote.note]);
  if (printedNames.length > 0) {
    return `${lexicon.startingNotePrefix} ${printedNames.join(' ')}`;
  }

  const physicalNoteValue = getScaleNoteValue(physicalNote);
  const canonicalNote =
    initialMartyriaCanonicalNotesByScaleDegree[
      ((physicalNoteValue % 7) + 7) % 7
    ];
  let noteName = noteNames.names[canonicalNote];

  if (physicalNoteValue <= keLowNoteValue) {
    noteName = noteName.toLocaleLowerCase(noteNames.languageTag);
  } else if (physicalNoteValue >= zoHighNoteValue) {
    noteName += "'";
  }

  return `${lexicon.startingNotePrefix} ${noteName}`;
}

/**
 * The reading shown under a wording picker preview: the spoken mode name
 * followed by the starting note or notes.
 */
export function getInitialMartyriaPronunciation(
  structure: InitialMartyriaStructure,
  context: InitialMartyriaReadingContext,
) {
  const modeName = getInitialMartyriaModeReading(structure, context.mode);
  const startingNote = getInitialMartyriaStartingNoteReading(
    structure,
    context,
  );
  return `${modeName} ${startingNote}`;
}

/*
 * The conventional semantics of the traditional sign group when it repeats a
 * text identification: the sign beside "Mode 5" still names "Plagal First",
 * so its plagal indicator keeps the traditional placement.
 */
const traditionalModeSignSemantics: InitialMartyriaModeNameSemantics = {
  numeralKind: INITIAL_MARTYRIA_NUMERAL_KINDS.Ordinal,
  numeralQualifier: INITIAL_MARTYRIA_NUMERAL_QUALIFIERS.Prenominal,
  modeNamingScheme: INITIAL_MARTYRIA_MODE_NAMING_SCHEMES.AuthenticCounterpart,
};

/**
 * The traditional sign group: the sign with its plagal abbreviation, in the
 * conventional order and in the flow direction of the text around it.
 */
function getTraditionalModeSignGroup(
  lexicon: InitialMartyriaLexicon,
  modeSign: InitialMartyriaComponent,
  modeSignAbbreviation: InitialMartyriaComponent | null,
  flowDirection: 'ltr' | 'rtl',
) {
  const group = orderInitialMartyriaModeName(
    traditionalModeSignSemantics,
    lexicon,
    modeSign,
    modeSignAbbreviation,
    null,
  ).filter(
    (component): component is InitialMartyriaComponent => component != null,
  );
  if (flowDirection === 'rtl') {
    group.reverse();
  }
  return group;
}

/** The sign group and starting pitch, in the language's order. */
function placeModeSignGroup(
  convention: ReturnType<typeof getInitialMartyriaRenderingConvention>,
  group: InitialMartyriaComponent[],
  startingPitch: InitialMartyriaComponent,
) {
  return convention.modeSignGroupPlacement === 'after-starting-pitch'
    ? [startingPitch, ...group]
    : [...group, startingPitch];
}

/**
 * Derives the displayed components for one mode from the style's semantics
 * and its language's lexicon. The mode name is a phrase built from the
 * label, the numeral, and a plagal or grave marker; sign-identified styles
 * use the traditional sign group in place of the numeral.
 */
function getInitialMartyriaComponents(
  structure: InitialMartyriaStructure,
  mode: ModeKeyMode,
  flowDirection: 'ltr' | 'rtl' = getInitialMartyriaLexicon(structure).direction,
): InitialMartyriaComponent[] {
  const lexicon = getInitialMartyriaLexicon(structure);
  const convention = getInitialMartyriaRenderingConvention(structure);
  const plagal = isPlagalMode(mode);
  const modeSign: InitialMartyriaComponent = { kind: 'modeSign' };
  const modeSignAbbreviation = plagal ? plagalAbbreviation() : null;
  const startingPitch: InitialMartyriaComponent = {
    kind: 'startingNoteCluster',
  };
  const traditionalModeSignGroupWithPitch = () =>
    placeModeSignGroup(
      convention,
      getTraditionalModeSignGroup(
        lexicon,
        modeSign,
        modeSignAbbreviation,
        flowDirection,
      ),
      startingPitch,
    );
  if (isInitialMartyriaModeSignAloneStructure(structure)) {
    // No words at all, so neither a label nor a grave title.
    return traditionalModeSignGroupWithPitch();
  }
  const makeLabel = (withOrdinal: boolean) => {
    const labelText = getInitialMartyriaLabelText(
      lexicon,
      usesTrailingLabel(structure),
      withOrdinal,
    );
    return text('label', labelText);
  };

  let ordered: (InitialMartyriaComponent | null)[];
  if (
    structure.modeIdentificationMethod ===
    INITIAL_MARTYRIA_MODE_IDENTIFICATION_METHODS.ModeSign
  ) {
    const label = makeLabel(false);
    // Treat the sign as the numeral when ordering the mode name: "plagal first
    // mode", "first plagal mode", and "plagal mode one" place the same sign
    // differently.
    // The sign group may include a plagal abbreviation or grave title.
    const graveTitle =
      usesGraveNaming(structure, mode) &&
      convention.showGraveWordWithModeSign &&
      lexicon.graveWord != null
        ? capitalizeInitial(lexicon.graveWord)
        : null;
    const marker =
      modeSignAbbreviation ??
      (graveTitle != null ? text('graveWord', graveTitle) : null);
    // Unless named in words, the grave sign reads as the word it stands for,
    // which in some languages precedes the label (Grave Mode). A sign group
    // that follows the label stands for the number instead (Mode [sign]).
    const orderingSemantics =
      mode === 7 &&
      graveTitle == null &&
      lexicon.graveWord != null &&
      !modeSignGroupFollowsLabel(structure, lexicon)
        ? {
            ...structure,
            numeralQualifier: INITIAL_MARTYRIA_NUMERAL_QUALIFIERS.Prenominal,
          }
        : structure;
    ordered = orderInitialMartyriaModeName(
      orderingSemantics,
      lexicon,
      modeSign,
      marker,
      label,
    );
    ordered.push(startingPitch);
  } else {
    const label = makeLabel(
      structure.numeralKind === INITIAL_MARTYRIA_NUMERAL_KINDS.Ordinal,
    );
    // The text phrase identifies the mode.
    const numeralText = getInitialMartyriaNumeralText(structure, lexicon, mode);
    const numeral = numeralText == null ? null : text('numeral', numeralText);

    let marker: InitialMartyriaComponent | null = null;
    let orderedNumeral = numeral;
    if (usesGraveNaming(structure, mode) && lexicon.graveWord != null) {
      if (lexicon.graveWordAfterLabel) {
        orderedNumeral = text('graveWord', lexicon.graveWord);
      } else {
        marker = text('graveWord', lexicon.graveWord);
      }
    } else if (plagal && usesPlagalNaming(structure)) {
      if (usesPlagalAbbreviationInText(structure)) {
        marker = plagalAbbreviation();
      } else {
        const plagalMarkerWord = getPlagalMarkerWord(structure, lexicon);
        if (plagalMarkerWord != null) {
          marker = text('plagalWord', plagalMarkerWord);
        }
      }
    }

    ordered = orderInitialMartyriaModeName(
      structure,
      lexicon,
      orderedNumeral,
      marker,
      label,
    );

    if (convention.terminalPunctuation !== '') {
      const lastText = ordered
        .filter(
          (
            component,
          ): component is Extract<InitialMartyriaComponent, { kind: 'text' }> =>
            component?.kind === 'text',
        )
        .at(-1);
      if (lastText != null) {
        lastText.content += convention.terminalPunctuation;
      }
    }

    if (
      structure.modeIdentificationMethod ===
      INITIAL_MARTYRIA_MODE_IDENTIFICATION_METHODS.TextAndModeSign
    ) {
      // The traditional sign group repeats the text identification, but keeps
      // its own conventional order rather than inheriting the text's number
      // form. For example, the sign beside "Mode 5" still names
      // "Plagal First".
      ordered.push(...traditionalModeSignGroupWithPitch());
    } else {
      ordered.push(startingPitch);
    }
  }

  const components = ordered.filter(
    (component): component is InitialMartyriaComponent => component != null,
  );
  return components;
}

export const modeKeyModes: ModeKeyMode[] = [1, 2, 3, 4, 5, 6, 7, 8];

export function isInitialMartyriaModeNameSupported(
  structure: InitialMartyriaNamedStructure,
) {
  if (
    structure.modeIdentificationMethod ===
    INITIAL_MARTYRIA_MODE_IDENTIFICATION_METHODS.ModeSign
  ) {
    return true;
  }
  if (usesPlagalAbbreviationInText(structure)) {
    // The sign group brings its own abbreviation, so a text that sets one
    // too would print it twice, the first away from the sign.
    return (
      structure.modeIdentificationMethod !==
      INITIAL_MARTYRIA_MODE_IDENTIFICATION_METHODS.TextAndModeSign
    );
  }
  const lexicon = getInitialMartyriaLexicon(structure);
  return !(
    usesPlagalNaming(structure) &&
    getPlagalMarkerWord(structure, lexicon) == null
  );
}

function encodeInitialMartyriaComponent(component: InitialMartyriaComponent) {
  switch (component.kind) {
    case 'modeSign':
      return '<modeSign>';
    case 'startingNoteCluster':
      return '<pitch>';
    case 'text':
      return `main:${component.content}`;
    case 'stackedCharacters':
      return `${
        component.semantic === 'plagalAbbreviation' ? 'greek' : 'main'
      }:${component.top}/${component.bottom}`;
  }
}

// The key is a pure function of a structure's axes over static lexicon data,
// and the reachable space is a few hundred structures, so every key is
// computed at most once for the life of the app. The dialog asks for keys
// once per style per row rebuild, which would otherwise rebuild the
// components of all eight modes each time.
const structureKeyCache = new Map<string, string>();

function getInitialMartyriaStructureAxisSignature(
  structure: InitialMartyriaStructure,
) {
  if (isInitialMartyriaModeSignAloneStructure(structure)) {
    return [
      structure.languageId,
      structure.modeIdentificationMethod,
      structure.transliterateNoteNames,
    ].join('/');
  }
  return [
    structure.languageId,
    structure.labelVariant,
    structure.modeIdentificationMethod,
    structure.numeralKind,
    structure.numeralQualifier,
    structure.modeNamingScheme,
    structure.transliterateNoteNames,
    ...(isInitialMartyriaTextStructure(structure)
      ? [structure.numeralStyle, structure.numberingSystem]
      : [undefined, undefined]),
  ].join('/');
}

/**
 * Where a named structure prints the mode word: before or after the number
 * of a text phrase, or before or after the sign. The first mode shows it
 * plainly, with no plagal or grave word in the way.
 */
export function getInitialMartyriaLabelPosition(
  structure: InitialMartyriaNamedStructure,
): 'before' | 'after' {
  const components = getInitialMartyriaComponents(structure, 1);
  const labelIndex = components.findIndex(
    (component) => component.kind === 'text' && component.semantic === 'label',
  );
  const identifierIndex = components.findIndex((component) =>
    structure.modeIdentificationMethod ===
    INITIAL_MARTYRIA_MODE_IDENTIFICATION_METHODS.ModeSign
      ? component.kind === 'modeSign'
      : component.kind === 'text' && component.semantic === 'numeral',
  );
  return labelIndex < identifierIndex ? 'before' : 'after';
}

/** The printed form of one mode: its components, encoded as text. */
export function getInitialMartyriaPrintedForm(
  structure: InitialMartyriaStructure,
  mode: ModeKeyMode,
) {
  return getInitialMartyriaComponents(structure, mode)
    .map(encodeInitialMartyriaComponent)
    .join(' | ');
}

/** A part of what a mode's initial martyria prints, as named in plain text. */
export type InitialMartyriaPrintedPart =
  { kind: 'text'; content: string } | { kind: 'modeSign' };

/**
 * What a mode's initial martyria prints, in order, for naming it in plain
 * text: its words, and where the sign group stands. The starting note and
 * the plagal abbreviation, which belongs to the sign group, are left out.
 */
export function getInitialMartyriaPrintedParts(
  structure: InitialMartyriaStructure,
  mode: ModeKeyMode,
): InitialMartyriaPrintedPart[] {
  return getInitialMartyriaComponents(structure, mode).flatMap(
    (component): InitialMartyriaPrintedPart[] => {
      switch (component.kind) {
        case 'modeSign':
          return [{ kind: 'modeSign' }];
        case 'startingNoteCluster':
          return [];
        case 'text':
          return [{ kind: 'text', content: component.content }];
        case 'stackedCharacters':
          return component.semantic === 'plagalAbbreviation'
            ? []
            : [{ kind: 'text', content: component.bottom + component.top }];
      }
    },
  );
}

/**
 * Identifies what a structure produces rather than how it is described: the
 * printed form of every mode. Two structures with the same key look the same
 * on the page, however their axes are set, so the key drives de-duplication
 * throughout the styles dialog.
 */
export function getInitialMartyriaStructureKey(
  structure: InitialMartyriaStructure,
) {
  const cacheKey = getInitialMartyriaStructureAxisSignature(structure);
  const cached = structureKeyCache.get(cacheKey);
  if (cached != null) {
    return cached;
  }
  const lexicon = getInitialMartyriaLexicon(structure);
  const transliterate =
    structure.transliterateNoteNames && !lexicon.usesGreekScript;
  const key = [
    structure.languageId,
    transliterate ? 'transliterated' : 'original',
    ...modeKeyModes.map((mode) =>
      getInitialMartyriaPrintedForm(structure, mode),
    ),
  ].join('\n');
  structureKeyCache.set(cacheKey, key);
  return key;
}

/** What tells two wordings apart: their lettering and what they print. */
export function getInitialMartyriaWordingKey(
  style: Pick<InitialMartyriaStyle, 'lettering' | 'structure'>,
) {
  return `${style.lettering}\n${getInitialMartyriaStructureKey(style.structure)}`;
}

export function getInitialMartyriaContext(
  element: ModeKeyElement,
): InitialMartyriaContext {
  if (!isModeKeyMode(element.mode)) {
    throw new Error(`Invalid initial martyria mode: ${element.mode}`);
  }
  return {
    mode: element.mode,
    physicalNote: element.scaleNote,
    traditionalModeSign: element.martyria,
    pitchCluster: {
      primary: isInitialMartyriaCanonicalNote(element.note)
        ? {
            note: element.note,
            fthoraAbove: element.fthoraAboveNote,
            quantitativeNeumeAbove: element.quantitativeNeumeAboveNote,
          }
        : null,
      secondary: isInitialMartyriaCanonicalNote(element.note2)
        ? {
            note: element.note2,
            fthoraAbove: element.fthoraAboveNote2,
            quantitativeNeumeAbove: element.quantitativeNeumeAboveNote2,
          }
        : null,
      trailingGlyphGroups: getModeKeyTrailingGlyphGroups(element),
    },
  };
}

export function toInitialMartyriaAppearance(
  resolved: ResolvedParagraphStyle,
): InitialMartyriaAppearance {
  return {
    fontFamily: resolved.fontFamily,
    fontStyle: resolved.fontStyle,
    fontSize: resolved.fontSize,
    color: resolved.color,
    strokeWidth: resolved.strokeWidth,
    strokeColor: resolved.strokeColor,
    fontVariantCaps: resolved.fontVariantCaps ?? 'normal',
    fontVariantNumeric: resolved.fontVariantNumeric ?? 'normal',
    fontVariantLigatures: resolved.fontVariantLigatures ?? 'normal',
    fontVariantAlternates: resolved.fontVariantAlternates ?? 'normal',
  };
}

/**
 * The typography of a style resolved through its regular and Greek paragraph
 * styles, with any element overrides folded in.
 */
export function resolveInitialMartyriaStyleAppearances(
  style: InitialMartyriaStyle,
  paragraphStyles: ParagraphStyle[],
  elementOverrides?: ParagraphStyleOverrides,
): ResolvedInitialMartyriaStyle {
  const main = resolveParagraphStyle(
    paragraphStyles,
    style.paragraphStyleId,
    elementOverrides,
  );
  const greek = resolveParagraphStyle(
    paragraphStyles,
    style.greekParagraphStyleId,
    elementOverrides,
  );
  const mainAppearance = toInitialMartyriaAppearance(main);
  const greekAppearance = toInitialMartyriaAppearance(greek);
  // The primary text, and with it every music-font glyph, follows the
  // paragraph style of the language's script, whatever the lettering.
  const { usesGreekScript } = getInitialMartyriaLexicon(style.structure);
  return {
    style,
    mainAppearance,
    greekAppearance,
    primaryAppearance: usesGreekScript ? greekAppearance : mainAppearance,
    paragraphStyles,
    lineHeight: (usesGreekScript ? greek : main).lineHeight,
  };
}

function withOrdinalForms(
  appearance: InitialMartyriaAppearance,
): InitialMartyriaAppearance {
  const numeric = parseNumericVariant(appearance.fontVariantNumeric);
  return {
    ...appearance,
    fontVariantNumeric: composeNumericVariant({ ...numeric, ordinal: true }),
  };
}

/**
 * The style every mode key of a score inherits unless it overrides it, or the
 * score style `styleId` names when it names one.
 */
export function resolveScoreInitialMartyriaStyle(options: {
  paragraphStyles: ParagraphStyle[];
  initialMartyriaStyles: InitialMartyriaStyle[];
  defaultInitialMartyriaStyleId: string;
  styleId?: string;
  paragraphStyleOverrides?: ParagraphStyleOverrides;
}): ResolvedInitialMartyriaStyle {
  const { initialMartyriaStyles, styleId } = options;
  return resolveInitialMartyriaStyleAppearances(
    (styleId == null
      ? undefined
      : initialMartyriaStyles.find((style) => style.id === styleId)) ??
      getScoreDefaultInitialMartyriaStyle(options),
    options.paragraphStyles,
    options.paragraphStyleOverrides,
  );
}

/**
 * The style an element renders with: its own, or else the score's. A
 * reference that names no style of the score follows the score's style.
 */
export function resolveModeKeyInitialMartyriaStyle(options: {
  element: Pick<
    ModeKeyElement,
    'initialMartyriaStyleId' | 'getParagraphStyleOverrides'
  >;
  paragraphStyles: ParagraphStyle[];
  initialMartyriaStyles: InitialMartyriaStyle[];
  defaultInitialMartyriaStyleId: string;
}): ResolvedInitialMartyriaStyle {
  return resolveScoreInitialMartyriaStyle({
    ...options,
    styleId: options.element.initialMartyriaStyleId ?? undefined,
    paragraphStyleOverrides: options.element.getParagraphStyleOverrides(),
  });
}

/*
 * The music font's lettering glyph for each word of a mode name, or null for
 * words it has no glyph for.
 */
const musicFontLetteringGlyphs: Record<
  InitialMartyriaTextSemantic,
  ModeSign | null
> = {
  label: ModeSign.Ekhos,
  graveWord: ModeSign.Varys,
  plagalAbbreviation: ModeSign.Plagal,
  numeral: null,
  plagalWord: null,
};

const musicFontLetteringSupportCache = new Map<string, boolean>();

/*
 * The music font letters Greek only, and only a structure whose every word,
 * in every mode, has a lettering glyph.
 */
export function initialMartyriaStructureSupportsMusicFontLettering(
  structure: InitialMartyriaStructure,
) {
  if (structure.languageId !== INITIAL_MARTYRIA_LANGUAGE_IDS.Greek) {
    return false;
  }
  const cacheKey = getInitialMartyriaStructureAxisSignature(structure);
  const cached = musicFontLetteringSupportCache.get(cacheKey);
  if (cached != null) {
    return cached;
  }
  const supported = modeKeyModes.every((mode) =>
    getInitialMartyriaComponents(structure, mode).every(
      (component) =>
        (component.kind !== 'text' && component.kind !== 'stackedCharacters') ||
        musicFontLetteringGlyphs[component.semantic] != null,
    ),
  );
  musicFontLetteringSupportCache.set(cacheKey, supported);
  return supported;
}

/**
 * The lettering a style can keep for its structure. Accepts unvalidated saved
 * values; anything other than supported music-font lettering becomes text.
 */
export function getSupportedInitialMartyriaLettering(
  lettering: string | undefined,
  structure: InitialMartyriaStructure,
): InitialMartyriaLettering {
  return lettering === INITIAL_MARTYRIA_LETTERINGS.MusicFont &&
    initialMartyriaStructureSupportsMusicFontLettering(structure)
    ? INITIAL_MARTYRIA_LETTERINGS.MusicFont
    : INITIAL_MARTYRIA_LETTERINGS.Text;
}

/** Whether a style's use-ordinal-forms option has any effect. */
export function initialMartyriaStyleOffersOrdinalForms(
  style: Pick<InitialMartyriaStyle, 'lettering' | 'structure'>,
) {
  return (
    style.lettering === INITIAL_MARTYRIA_LETTERINGS.Text &&
    initialMartyriaStructureSupportsOrdinalForms(style.structure)
  );
}

/**
 * Whether ordinal forms can change how a structure renders: its mode name
 * prints digit ordinals whose suffix the font's ordinal forms can raise.
 */
export function initialMartyriaStructureSupportsOrdinalForms(
  structure: InitialMartyriaStructure,
) {
  return (
    hasRaisableOrdinalSuffix(structure.languageId) &&
    initialMartyriaStructureHasOrdinalDigits(structure)
  );
}

/*
 * Whether a text run is set in the Greek paragraph style: all text of a
 * Greek-script language, and the stacked plagal abbreviation in any language.
 */
function textUsesGreekParagraphStyle(
  lexicon: InitialMartyriaLexicon,
  semantic: InitialMartyriaTextSemantic,
) {
  return lexicon.usesGreekScript || semantic === 'plagalAbbreviation';
}

/** The paragraph styles a style's rendering reads, in any mode. */
export interface InitialMartyriaParagraphStyleUsage {
  regular: boolean;
  greek: boolean;
}

/**
 * Which of a style's paragraph styles affect how it renders. The primary
 * text's style (the one matching the language's script) always does, since
 * it sizes and paints the music-font glyphs; music-font lettering reads
 * nothing else.
 */
export function getInitialMartyriaParagraphStyleUsage(
  style: Pick<InitialMartyriaStyle, 'lettering' | 'structure'>,
): InitialMartyriaParagraphStyleUsage {
  const structure = style.structure;
  const lexicon = getInitialMartyriaLexicon(structure);
  const usage = {
    regular: !lexicon.usesGreekScript,
    greek: lexicon.usesGreekScript,
  };
  if (style.lettering === INITIAL_MARTYRIA_LETTERINGS.MusicFont) {
    return usage;
  }
  const transliteratesNoteNames =
    structure.transliterateNoteNames && !lexicon.usesGreekScript;
  if (transliteratesNoteNames) {
    usage.regular = true;
  } else {
    usage.greek = true;
  }
  for (const mode of modeKeyModes) {
    for (const component of getInitialMartyriaComponents(structure, mode)) {
      if (component.kind === 'text' || component.kind === 'stackedCharacters') {
        if (textUsesGreekParagraphStyle(lexicon, component.semantic)) {
          usage.greek = true;
        } else {
          usage.regular = true;
        }
      }
    }
  }
  return usage;
}

export function resolveInitialMartyriaStyle(options: {
  context: InitialMartyriaContext;
  resolvedStyle: ResolvedInitialMartyriaStyle;
  pageSetup: Pick<PageSetup, 'direction' | 'neumeDefaultFontFamily'>;
  /** The size music-font glyphs (mode sign, pitch marks) are drawn at. */
  glyphFontSize: number;
  /** The mode key's own line, or null for the generated one. */
  content?: readonly ModeKeyContentItem[] | null;
}): InitialMartyriaStyleResolution {
  const { style, mainAppearance, greekAppearance, primaryAppearance } =
    options.resolvedStyle;
  const structure = style.structure;
  const lexicon = getInitialMartyriaLexicon(structure);
  const flowDirection =
    lexicon.direction === 'rtl' ? 'rtl' : options.pageSetup.direction;
  const transliteratedNoteNames =
    structure.transliterateNoteNames && !lexicon.usesGreekScript
      ? lexicon.transliteratedNoteNames
      : null;
  const noteNames = transliteratedNoteNames ?? originalGreekNoteNames;
  const noteAppearance =
    transliteratedNoteNames == null ? greekAppearance : mainAppearance;
  // Glyphs are set in the document's music font at the requested size and
  // take the primary text's color and stroke.
  const glyphAppearance: InitialMartyriaAppearance = {
    fontFamily: options.pageSetup.neumeDefaultFontFamily,
    fontStyle: DEFAULT_FONT_STYLE,
    fontSize: options.glyphFontSize,
    color: primaryAppearance.color,
    strokeWidth: primaryAppearance.strokeWidth,
    strokeColor: primaryAppearance.strokeColor,
    fontVariantCaps: 'normal',
    fontVariantNumeric: 'normal',
    fontVariantLigatures: 'normal',
    fontVariantAlternates: 'normal',
  };

  // Music-font lettering sets every word and note in the music font's own
  // glyphs; the shared pitch run centers the marks on each note glyph.
  const usesMusicFontLettering =
    style.lettering === INITIAL_MARTYRIA_LETTERINGS.MusicFont;

  const resolveComponent = (
    component: InitialMartyriaComponent,
  ): ResolvedInitialMartyriaRun => {
    if (component.kind === 'text' || component.kind === 'stackedCharacters') {
      if (usesMusicFontLettering) {
        // Music-font lettering is only kept for structures with a glyph for
        // every word they print (getSupportedInitialMartyriaLettering).
        return {
          kind: 'glyph',
          semantic: component.semantic,
          appearance: glyphAppearance,
          direction: 'ltr',
          glyphs: [musicFontLetteringGlyphs[component.semantic]!],
        };
      }
      const usesGreekFont = textUsesGreekParagraphStyle(
        lexicon,
        component.semantic,
      );
      const appearance =
        component.semantic === 'numeral' &&
        style.useOrdinalForms &&
        initialMartyriaStructureSupportsOrdinalForms(structure)
          ? withOrdinalForms(usesGreekFont ? greekAppearance : mainAppearance)
          : usesGreekFont
            ? greekAppearance
            : mainAppearance;
      return {
        kind: 'text',
        semantic: component.semantic,
        appearance,
        direction: usesGreekFont ? 'ltr' : lexicon.direction,
        languageTag: usesGreekFont ? 'el' : structure.languageId,
        content:
          component.kind === 'text'
            ? { layout: 'inline', text: component.content }
            : {
                layout: 'stackedCharacters',
                topCharacter: component.top,
                bottomCharacter: component.bottom,
              },
      };
    }
    if (component.kind === 'modeSign') {
      return {
        kind: 'glyph',
        semantic: 'modeSign',
        appearance: glyphAppearance,
        direction: usesMusicFontLettering ? 'ltr' : flowDirection,
        glyphs: [options.context.traditionalModeSign],
      };
    }
    return {
      kind: 'startingPitch',
      appearance: glyphAppearance,
      noteText: usesMusicFontLettering
        ? null
        : { ...noteNames, appearance: noteAppearance },
      direction: usesMusicFontLettering ? 'ltr' : noteNames.direction,
      cluster: options.context.pitchCluster,
    };
  };

  const chips = getInitialMartyriaChips(
    structure,
    options.context.mode,
    flowDirection,
  );
  const content = orderModeKeyContent(
    options.content ?? getGeneratedContent(structure, chips),
    getModeKeyChipOrder(structure),
  );
  const addedTextDefaults = {
    kind: 'text',
    semantic: 'addedText',
    appearance: primaryAppearance,
    direction: lexicon.direction,
    languageTag: structure.languageId,
  } as const;

  const runs: ResolvedInitialMartyriaRun[] = [];
  for (const [index, item] of content.entries()) {
    if (item.kind === 'text') {
      // A part the wording leaves out takes one of the spaces around it along.
      const skippedPart =
        content[index - 1]?.kind !== 'text' &&
        content[index - 2]?.kind === 'text' &&
        chips[(content[index - 1] as { kind: ModeKeyChipKind }).kind].length ===
          0;
      const previousText = getInlineText(runs.at(-1));
      const text =
        skippedPart && previousText?.endsWith(' ') && item.text.startsWith(' ')
          ? item.text.slice(1)
          : item.text;
      if (text !== '') {
        runs.push({
          ...addedTextDefaults,
          ...resolveAddedTextAppearance(item, options.resolvedStyle),
          content: { layout: 'inline', text },
        });
      }
      continue;
    }
    for (const [componentIndex, component] of chips[item.kind].entries()) {
      const run = resolveComponent(component);
      if (componentIndex > 0) {
        runs.push({
          ...addedTextDefaults,
          content: { layout: 'inline', text: ' ' },
        });
      }
      runs.push(run);
    }
  }

  return {
    structure,
    flowDirection,
    runs: joinAddedText(insertFixedGaps(runs, flowDirection)),
  };
}

function getInlineText(run: ResolvedInitialMartyriaRun | undefined) {
  return run?.kind === 'text' && run.content.layout === 'inline'
    ? run.content.text
    : null;
}

/** The look of added text: a paragraph style's, or else the mode name's. */
export function resolveAddedTextAppearance(
  item: ModeKeyTextItem,
  { primaryAppearance, paragraphStyles }: ResolvedInitialMartyriaStyle,
): { appearance: InitialMartyriaAppearance; underline?: true } {
  const ownStyle =
    item.paragraphStyleId != null &&
    paragraphStyles.some((style) => style.id === item.paragraphStyleId)
      ? resolveParagraphStyle(paragraphStyles, item.paragraphStyleId)
      : null;
  const base =
    ownStyle == null
      ? primaryAppearance
      : toInitialMartyriaAppearance(ownStyle);
  return {
    appearance: {
      ...base,
      fontFamily: item.fontFamily ?? base.fontFamily,
      fontStyle: item.fontStyle ?? base.fontStyle,
      fontSize: item.fontSize ?? base.fontSize,
      color: item.color ?? base.color,
    },
    ...(ownStyle?.textDecoration === 'underline'
      ? { underline: true }
      : undefined),
  };
}

/** The parts an initial martyria prints, and the punctuation after its name. */
type InitialMartyriaChips = Record<
  ModeKeyChipKind,
  InitialMartyriaComponent[]
> & { terminalPunctuation: string };

/**
 * Sorts what one mode prints into its parts. A sign that stands for the
 * number is part of the name; one beside a written name, or without a name,
 * is a part of its own and takes its plagal abbreviation with it.
 */
function getInitialMartyriaChips(
  structure: InitialMartyriaStructure,
  mode: ModeKeyMode,
  flowDirection?: 'ltr' | 'rtl',
): InitialMartyriaChips {
  const chips: InitialMartyriaChips = {
    modeName: [],
    modeSign: [],
    startingNote: [],
    terminalPunctuation: '',
  };
  const hasSeparateSign =
    structure.modeIdentificationMethod ===
      INITIAL_MARTYRIA_MODE_IDENTIFICATION_METHODS.TextAndModeSign ||
    isInitialMartyriaModeSignAloneStructure(structure);
  for (const component of getInitialMartyriaComponents(
    structure,
    mode,
    flowDirection,
  )) {
    if (component.kind === 'startingNoteCluster') {
      chips.startingNote.push(component);
    } else if (
      hasSeparateSign &&
      (component.kind === 'modeSign' ||
        component.semantic === 'plagalAbbreviation')
    ) {
      chips.modeSign.push(component);
    } else {
      chips.modeName.push(component);
    }
  }

  // The punctuation that ends the name is text around it, not part of it.
  const { terminalPunctuation } =
    getInitialMartyriaRenderingConvention(structure);
  const lastWord = chips.modeName.at(-1);
  if (
    isInitialMartyriaTextStructure(structure) &&
    terminalPunctuation !== '' &&
    lastWord?.kind === 'text'
  ) {
    lastWord.content = lastWord.content.slice(0, -terminalPunctuation.length);
    chips.terminalPunctuation = terminalPunctuation;
  }
  return chips;
}

/** The order a wording prints its parts in. */
export function getModeKeyChipOrder(
  structure: InitialMartyriaStructure,
): ModeKeyChipKind[] {
  return getInitialMartyriaRenderingConvention(structure)
    .modeSignGroupPlacement === 'after-starting-pitch'
    ? ['modeName', 'startingNote', 'modeSign']
    : ['modeName', 'modeSign', 'startingNote'];
}

/** The line of an initial martyria without added text. */
function getGeneratedContent(
  structure: InitialMartyriaStructure,
  chips: InitialMartyriaChips,
): ModeKeyContentItem[] {
  const content: ModeKeyContentItem[] = [];
  let text = '';
  for (const kind of getModeKeyChipOrder(structure)) {
    const isPrinted = chips[kind].length > 0;
    if (isPrinted && text !== '') {
      content.push({ kind: 'text', text });
    }
    content.push({ kind });
    if (isPrinted) {
      text = kind === 'modeName' ? `${chips.terminalPunctuation} ` : ' ';
    }
  }
  return content;
}

/** What the editor of a mode key's line starts from. */
export function getModeKeyContentTemplate(
  structure: InitialMartyriaStructure,
  mode: ModeKeyMode,
) {
  const chips = getInitialMartyriaChips(structure, mode);
  return {
    generated: getGeneratedContent(structure, chips),
    order: getModeKeyChipOrder(structure),
    printed: getModeKeyChipOrder(structure).filter(
      (kind) => chips[kind].length > 0,
    ),
  };
}

/** A sign or neume, or lettering drawn like one, rather than running text. */
function isMusicSymbolRun(run: ResolvedInitialMartyriaRun) {
  return (
    run.kind === 'glyph' ||
    (run.kind === 'text' && run.semantic === 'plagalAbbreviation') ||
    (run.kind === 'startingPitch' && run.noteText == null)
  );
}

/** Replaces the space beside a music symbol by a gap of a fixed width. */
function insertFixedGaps(
  runs: readonly ResolvedInitialMartyriaRun[],
  flowDirection: 'ltr' | 'rtl',
) {
  const result: ResolvedInitialMartyriaRun[] = [];
  const isSymbolBefore = (run: ResolvedInitialMartyriaRun | undefined) =>
    run != null &&
    (isMusicSymbolRun(run) ||
      // The neumes after the note come between it and what follows, unless
      // they are set against the direction of the line.
      (run.kind === 'startingPitch' &&
        run.direction === flowDirection &&
        run.cluster.trailingGlyphGroups.length > 0));
  for (const [index, run] of runs.entries()) {
    let text =
      run.kind === 'text' && run.semantic === 'addedText'
        ? getInlineText(run)
        : null;
    if (run.kind !== 'text' || text == null) {
      result.push(run);
      continue;
    }
    const next = runs[index + 1];
    if (isSymbolBefore(runs[index - 1]) && text.startsWith(' ')) {
      text = text.slice(1);
      result.push({ kind: 'gap' });
    }
    const endsInGap =
      next != null && isMusicSymbolRun(next) && text.endsWith(' ');
    if (endsInGap) {
      text = text.slice(0, -1);
    }
    if (text !== '') {
      result.push({ ...run, content: { layout: 'inline', text } });
    }
    if (endsInGap) {
      result.push({ kind: 'gap' });
    }
  }
  // Whatever follows an abbreviation at the end, such as the tempo, stays
  // clear of it.
  const last = result.at(-1);
  if (
    last != null &&
    (last.kind === 'text' || last.kind === 'glyph') &&
    last.semantic === 'plagalAbbreviation'
  ) {
    result.push({ kind: 'gap' });
  }
  return result;
}

/** Joins neighboring added texts that are set alike. */
function joinAddedText(runs: readonly ResolvedInitialMartyriaRun[]) {
  const result: ResolvedInitialMartyriaRun[] = [];
  for (const run of runs) {
    const previous = result.at(-1);
    if (
      run.kind === 'text' &&
      previous?.kind === 'text' &&
      run.semantic === 'addedText' &&
      run.content.layout === 'inline' &&
      previous.content.layout === 'inline' &&
      deepEquals({ ...previous, content: null }, { ...run, content: null })
    ) {
      result[result.length - 1] = {
        ...previous,
        content: {
          layout: 'inline',
          text: previous.content.text + run.content.text,
        },
      };
    } else {
      result.push(run);
    }
  }
  return result;
}

export function getInitialMartyriaFixedGapWidth(primaryTextFontSize: number) {
  return 0.43 * primaryTextFontSize;
}

/** Whether a run is text the browser can shape together with its neighbors. */
export function isInlineTextRun(
  run: ResolvedInitialMartyriaRun,
): run is Extract<ResolvedInitialMartyriaRun, { kind: 'text' }> & {
  content: { layout: 'inline'; text: string };
} {
  return run.kind === 'text' && run.content.layout === 'inline';
}

/**
 * The runs in groups: a stretch of neighboring texts with one direction, which
 * is drawn and measured as a whole so that kerning crosses the runs, or any
 * other run by itself. A direction change cannot be shaped across.
 */
export function groupInitialMartyriaRuns(
  runs: readonly ResolvedInitialMartyriaRun[],
) {
  const groups: number[][] = [];
  for (const [index, run] of runs.entries()) {
    const previous = runs[index - 1];
    if (
      previous != null &&
      isInlineTextRun(previous) &&
      isInlineTextRun(run) &&
      previous.direction === run.direction
    ) {
      groups.at(-1)!.push(index);
    } else {
      groups.push([index]);
    }
  }
  return groups;
}

/** Whether ink of a neighboring note may hang over a run. */
function isRoomForOverhang(run: ResolvedInitialMartyriaRun | undefined) {
  return (
    run?.kind === 'gap' || (run?.kind === 'text' && !isMusicSymbolRun(run))
  );
}

/**
 * Whether each note of the starting pitch at runs[index] has a gap or text on
 * its visual left. The runs follow the flow direction, but the notes and
 * trailing glyphs inside the pitch follow the direction of the note names.
 */
export function getInitialMartyriaNoteGapsOnLeft(
  {
    flowDirection,
    runs,
  }: Pick<InitialMartyriaStyleResolution, 'flowDirection' | 'runs'>,
  index: number,
  run: InitialMartyriaStartingNoteRun,
) {
  const { primary, secondary, trailingGlyphGroups } = run.cluster;
  const hasOuterGap = isRoomForOverhang(
    runs[flowDirection === 'ltr' ? index - 1 : index + 1],
  );
  if (run.direction === 'ltr') {
    return {
      primary: hasOuterGap,
      secondary: primary != null || hasOuterGap,
    };
  }
  const hasGapAfterNotes = trailingGlyphGroups.length > 0 || hasOuterGap;
  return {
    primary: secondary != null || hasGapAfterNotes,
    secondary: hasGapAfterNotes,
  };
}

/**
 * Whether text follows the starting pitch at runs[index] on its right, so that
 * its last note hangs over that text like any other letter. Only added text
 * can: nothing generated follows the note from left to right.
 */
export function hasTextRightOfStartingNote(
  {
    flowDirection,
    runs,
  }: Pick<InitialMartyriaStyleResolution, 'flowDirection' | 'runs'>,
  index: number,
  run: InitialMartyriaStartingNoteRun,
) {
  return (
    flowDirection === 'ltr' &&
    run.cluster.trailingGlyphGroups.length === 0 &&
    isRoomForOverhang(runs[index + 1])
  );
}

function isModeKeyMode(value: number): value is ModeKeyMode {
  return Number.isInteger(value) && value >= 1 && value <= 8;
}

function isInitialMartyriaCanonicalNote(
  value: ModeSign | null,
): value is InitialMartyriaCanonicalNote {
  return initialMartyriaCanonicalNotes.includes(
    value as InitialMartyriaCanonicalNote,
  );
}
