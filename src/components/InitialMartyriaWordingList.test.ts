import { describe, expect, it } from 'vitest';

import { commonInitialMartyriaWordings } from '@/models/InitialMartyriaCommonWordings';
import {
  enumerateInitialMartyriaStructures,
  initialMartyriaModeIdentificationMethods,
} from '@/models/InitialMartyriaGrammar';
import { getInitialMartyriaLabelVariants } from '@/models/InitialMartyriaLexicon';
import {
  getInitialMartyriaPrintedForm,
  getInitialMartyriaWordingKey,
} from '@/models/InitialMartyriaResolver';
import {
  INITIAL_MARTYRIA_LANGUAGE_IDS,
  INITIAL_MARTYRIA_LETTERINGS,
  INITIAL_MARTYRIA_MODE_IDENTIFICATION_METHODS,
  INITIAL_MARTYRIA_MODE_NAMING_SCHEMES,
  type InitialMartyriaLanguageId,
  initialMartyriaLanguageIds,
} from '@/models/InitialMartyriaStyle';

import {
  buildInitialMartyriaWordingList,
  chooseInitialMartyriaFirstModeOption,
  findInitialMartyriaSignCounterpart,
  findInitialMartyriaWording,
  findInitialMartyriaWordingReplacement,
  FIRST_MODE,
  getInitialMartyriaPlagalScheme,
  getInitialMartyriaWordingOptionName,
  getVisibleInitialMartyriaOptions,
  type InitialMartyriaFirstModeOption,
  type InitialMartyriaOptionNameWords,
  type InitialMartyriaWordingAxes,
  PLAGAL_FIRST_MODE,
} from './InitialMartyriaWordingList';

function getEveryAxes(): InitialMartyriaWordingAxes[] {
  return initialMartyriaLanguageIds.flatMap((languageId) =>
    [undefined, ...getInitialMartyriaLabelVariants(languageId)].flatMap(
      (labelVariant) =>
        [false, true].map((transliterateNoteNames) => ({
          languageId,
          labelVariant,
          transliterateNoteNames,
        })),
    ),
  );
}

const nameWords: InitialMartyriaOptionNameWords = {
  sign: '(sign)',
  neumeFont: (name) => `${name}, neume font`,
};

function axesOf(
  languageId: InitialMartyriaLanguageId,
  labelVariant?: 'tone',
): InitialMartyriaWordingAxes {
  return { languageId, labelVariant, transliterateNoteNames: false };
}

function names(options: InitialMartyriaFirstModeOption[]) {
  return options.map((option) =>
    getInitialMartyriaWordingOptionName(
      option.wordings[0],
      FIRST_MODE,
      nameWords,
    ),
  );
}

/** The option whose first mode is named so. */
function optionNamed(options: InitialMartyriaFirstModeOption[], name: string) {
  return options[names(options).indexOf(name)];
}

function allOptions(axes: InitialMartyriaWordingAxes) {
  const list = buildInitialMartyriaWordingList(axes);
  return [...list.options, ...list.neumeFontOptions];
}

describe('buildInitialMartyriaWordingList', () => {
  it('reaches every wording by exactly one first mode and plagal pair', () => {
    for (const axes of getEveryAxes()) {
      const options = allOptions(axes);
      const keys = options.flatMap((option) =>
        option.wordings.map((wording) => wording.key),
      );
      expect(new Set(keys).size, JSON.stringify(axes)).toBe(keys.length);

      for (const method of initialMartyriaModeIdentificationMethods) {
        for (const { structure } of enumerateInitialMartyriaStructures({
          ...axes,
          modeIdentificationMethod: method,
        })) {
          expect(keys, JSON.stringify(structure)).toContain(
            getInitialMartyriaWordingKey({
              structure,
              lettering: INITIAL_MARTYRIA_LETTERINGS.Text,
            }),
          );
        }
      }

      for (const option of options) {
        const firstForms = new Set(
          option.wordings.map((wording) =>
            getInitialMartyriaPrintedForm(wording.structure, FIRST_MODE),
          ),
        );
        const plagalForms = new Set(
          option.wordings.map((wording) =>
            getInitialMartyriaPrintedForm(wording.structure, PLAGAL_FIRST_MODE),
          ),
        );
        expect(firstForms.size).toBe(1);
        expect(plagalForms.size).toBe(option.wordings.length);
        expect(
          option.wordings.every(
            (wording) => wording.lettering === option.lettering,
          ),
        ).toBe(true);
      }
    }
  });

  it('reaches every common wording', () => {
    for (const { structure, lettering } of commonInitialMartyriaWordings) {
      const options = allOptions({
        languageId: structure.languageId,
        labelVariant: structure.labelVariant,
        transliterateNoteNames: structure.transliterateNoteNames,
      });
      expect(
        findInitialMartyriaWording(
          options,
          getInitialMartyriaWordingKey({ structure, lettering }),
        ),
        JSON.stringify(structure),
      ).not.toBeNull();
    }
  });

  it('sorts the sign with the mode word first, then numbers, bare sign last', () => {
    expect(
      names(buildInitialMartyriaWordingList(axesOf('en')).options),
    ).toEqual([
      'Mode (sign)',
      '(sign) Mode',
      'Mode 1. (sign)',
      'Mode 1.',
      '1st Mode. (sign)',
      '1st Mode.',
      'Mode I. (sign)',
      'Mode I.',
      'Mode One. (sign)',
      'Mode One.',
      'First Mode. (sign)',
      'First Mode.',
      '(sign)',
    ]);
    expect(
      names(
        buildInitialMartyriaWordingList(
          axesOf(INITIAL_MARTYRIA_LANGUAGE_IDS.Russian),
        ).options,
      ),
    ).toEqual([
      'Глас (sign)',
      'Глас 1. (sign)',
      'Глас 1.',
      '1-й глас. (sign)',
      '1-й глас.',
      'Глас I. (sign)',
      'Глас I.',
      'I глас. (sign)',
      'I глас.',
      'Глас первый. (sign)',
      'Глас первый.',
      'Первый глас. (sign)',
      'Первый глас.',
      '(sign)',
    ]);
    expect(
      names(
        buildInitialMartyriaWordingList(
          axesOf(INITIAL_MARTYRIA_LANGUAGE_IDS.Arabic),
        ).options,
      ),
    ).toEqual([
      'اللحن 1 (sign)',
      'اللحن 1',
      'اللحن ١ (sign)',
      'اللحن ١',
      'اللحن الأول (sign)',
      'اللحن الأول',
      '(sign)',
    ]);
  });

  it('opens Greek with its traditional sign and mode word', () => {
    expect(
      names(
        buildInitialMartyriaWordingList(
          axesOf(INITIAL_MARTYRIA_LANGUAGE_IDS.Greek),
        ).options,
      ),
    ).toEqual([
      'Ἦχος (sign)',
      'Ἦχος αʹ.',
      'Ἦχος πρῶτος. (sign)',
      'Ἦχος πρῶτος.',
      '(sign)',
    ]);
  });

  it('puts the bare sign last and the neume font in its own list', () => {
    // The sign with the mode word, then numbers, then the bare sign.
    const methodRank = (option: InitialMartyriaFirstModeOption) => {
      const method = option.wordings[0].structure.modeIdentificationMethod;
      if (method === INITIAL_MARTYRIA_MODE_IDENTIFICATION_METHODS.ModeSign) {
        return 0;
      }
      return method ===
        INITIAL_MARTYRIA_MODE_IDENTIFICATION_METHODS.ModeSignAlone
        ? 2
        : 1;
    };
    for (const axes of getEveryAxes()) {
      const list = buildInitialMartyriaWordingList(axes);
      for (const options of [list.options, list.neumeFontOptions]) {
        const ranks = options.map(methodRank);
        expect(ranks, JSON.stringify(axes)).toEqual(
          [...ranks].sort((a, b) => a - b),
        );
      }
      expect(
        list.options.every(
          (option) => option.lettering === INITIAL_MARTYRIA_LETTERINGS.Text,
        ),
      ).toBe(true);
      expect(
        list.neumeFontOptions.every(
          (option) =>
            option.lettering === INITIAL_MARTYRIA_LETTERINGS.MusicFont,
        ),
      ).toBe(true);
      expect(list.neumeFontOptions.length > 0).toBe(
        axes.languageId === INITIAL_MARTYRIA_LANGUAGE_IDS.Greek,
      );
    }

    const greek = buildInitialMartyriaWordingList(axesOf('el'));
    expect(names(greek.neumeFontOptions)).toEqual([
      'Ἦχος (sign), neume font',
      '(sign), neume font',
    ]);
  });

  it('offers the plagal list only where a first mode has a choice', () => {
    const offers = (axes: InitialMartyriaWordingAxes) =>
      buildInitialMartyriaWordingList(axes).offersPlagalChoice;
    expect(offers(axesOf('en'))).toBe(true);
    expect(offers(axesOf('id'))).toBe(true);
    for (const languageId of ['el', 'ru', 'cu', 'es', 'ar', 'ro'] as const) {
      expect(offers(axesOf(languageId)), languageId).toBe(false);
    }
    expect(offers(axesOf('en', 'tone'))).toBe(false);
  });

  it('keeps the plagal list in scheme order', () => {
    const list = buildInitialMartyriaWordingList(axesOf('en'));
    const mode1 = optionNamed(list.options, 'Mode 1. (sign)');
    expect(
      mode1.wordings.map((wording) =>
        getInitialMartyriaPlagalScheme(wording.structure),
      ),
    ).toEqual([
      INITIAL_MARTYRIA_MODE_NAMING_SCHEMES.AuthenticCounterpart,
      INITIAL_MARTYRIA_MODE_NAMING_SCHEMES.PlagalClass,
      INITIAL_MARTYRIA_MODE_NAMING_SCHEMES.Absolute,
    ]);
    expect(
      mode1.wordings.map((wording) =>
        getInitialMartyriaWordingOptionName(
          wording,
          PLAGAL_FIRST_MODE,
          nameWords,
        ),
      ),
    ).toEqual([
      'Plagal of Mode 1. (sign)',
      'Plagal Mode 1. (sign)',
      'Mode 5. (sign)',
    ]);
  });

  it('names the options of every list uniquely', () => {
    for (const axes of getEveryAxes()) {
      const list = buildInitialMartyriaWordingList(axes);
      for (const withSign of [false, true]) {
        const visible = getVisibleInitialMartyriaOptions(list, withSign);
        const firstNames = names([
          ...visible.options,
          ...visible.neumeFontOptions,
        ]);
        expect(new Set(firstNames).size, JSON.stringify(axes)).toBe(
          firstNames.length,
        );
      }
      for (const option of [...list.options, ...list.neumeFontOptions]) {
        const plagalNames = option.wordings.map((wording) =>
          getInitialMartyriaWordingOptionName(
            wording,
            PLAGAL_FIRST_MODE,
            nameWords,
          ),
        );
        expect(new Set(plagalNames).size).toBe(plagalNames.length);
      }
    }
  });
});

describe('getVisibleInitialMartyriaOptions', () => {
  it('splits every list by the sign, counting text alone as without', () => {
    const counts = (axes: InitialMartyriaWordingAxes) => {
      const list = buildInitialMartyriaWordingList(axes);
      return [true, false].map((withSign) => {
        const visible = getVisibleInitialMartyriaOptions(list, withSign);
        return [visible.options.length, visible.neumeFontOptions.length];
      });
    };
    expect(counts(axesOf('en'))).toEqual([
      [8, 0],
      [5, 0],
    ]);
    expect(counts(axesOf('el'))).toEqual([
      [3, 2],
      [2, 0],
    ]);
    expect(counts(axesOf('ro'))).toEqual([
      [3, 0],
      [1, 0],
    ]);

    for (const axes of getEveryAxes()) {
      const list = buildInitialMartyriaWordingList(axes);
      const withoutSign = getVisibleInitialMartyriaOptions(list, false);
      expect(withoutSign.options.length, JSON.stringify(axes)).toBeGreaterThan(
        0,
      );
      expect(
        [...withoutSign.options, ...withoutSign.neumeFontOptions].every(
          (option) =>
            option.wordings.every(
              (wording) =>
                wording.structure.modeIdentificationMethod ===
                INITIAL_MARTYRIA_MODE_IDENTIFICATION_METHODS.Text,
            ),
        ),
      ).toBe(true);
    }
  });
});

describe('chooseInitialMartyriaFirstModeOption', () => {
  it('keeps how the plagal modes are written where it can', () => {
    const { options } = buildInitialMartyriaWordingList(axesOf('en'));
    const current = optionNamed(options, 'Mode 1. (sign)').wordings[1];
    const firstMode = optionNamed(options, 'First Mode. (sign)');
    const choice = chooseInitialMartyriaFirstModeOption(firstMode, current);
    expect(getInitialMartyriaPlagalScheme(choice.structure)).toBe(
      getInitialMartyriaPlagalScheme(current.structure),
    );

    const signAlone = optionNamed(options, '(sign)');
    expect(chooseInitialMartyriaFirstModeOption(signAlone, current)).toBe(
      signAlone.wordings[0],
    );
    expect(chooseInitialMartyriaFirstModeOption(firstMode, null)).toBe(
      firstMode.wordings[0],
    );
  });
});

describe('findInitialMartyriaSignCounterpart', () => {
  it('finds the same words with or without the sign', () => {
    const list = buildInitialMartyriaWordingList(axesOf('en'));
    const withSign = getVisibleInitialMartyriaOptions(list, true).options;
    const withoutSign = getVisibleInitialMartyriaOptions(list, false).options;
    const wording = optionNamed(withSign, '1st Mode. (sign)').wordings[1];
    const counterpart = findInitialMartyriaSignCounterpart(
      withoutSign,
      wording,
    )!;
    expect(
      getInitialMartyriaWordingOptionName(
        counterpart,
        PLAGAL_FIRST_MODE,
        nameWords,
      ),
    ).toBe('1st Plagal Mode.');
    expect(
      findInitialMartyriaSignCounterpart(
        withoutSign,
        optionNamed(withSign, '(sign)').wordings[0],
      ),
    ).toBeNull();
  });
});

describe('findInitialMartyriaWordingReplacement', () => {
  it('keeps the wording with its note names transliterated or not', () => {
    const plain = buildInitialMartyriaWordingList(
      axesOf(INITIAL_MARTYRIA_LANGUAGE_IDS.Greek),
    ).options;
    const transliterated = buildInitialMartyriaWordingList({
      ...axesOf(INITIAL_MARTYRIA_LANGUAGE_IDS.Greek),
      transliterateNoteNames: true,
    }).options;
    for (const option of plain) {
      for (const wording of option.wordings) {
        expect(
          findInitialMartyriaWordingReplacement(transliterated, wording, {
            transliterateNoteNames: true,
          })?.structure,
        ).toEqual({ ...wording.structure, transliterateNoteNames: true });
      }
    }
  });

  it('falls back to the sign counterpart, then the first option', () => {
    const list = buildInitialMartyriaWordingList(axesOf('en'));
    const withSign = getVisibleInitialMartyriaOptions(list, true).options;
    const withoutSign = getVisibleInitialMartyriaOptions(list, false).options;
    const wording = optionNamed(withSign, '1st Mode. (sign)').wordings[1];
    expect(
      findInitialMartyriaWordingReplacement(withoutSign, wording, {
        transliterateNoteNames: false,
      }),
    ).toBe(findInitialMartyriaSignCounterpart(withoutSign, wording));
    expect(
      findInitialMartyriaWordingReplacement(withoutSign, null, {
        transliterateNoteNames: false,
      }),
    ).toBe(withoutSign[0].wordings[0]);
  });

  it('keeps the wording with another word for the mode', () => {
    const mode = buildInitialMartyriaWordingList(axesOf('en')).options;
    const tone = buildInitialMartyriaWordingList(axesOf('en', 'tone')).options;
    // Tone numbers all eight modes, so only that plagal naming carries over.
    const wording = optionNamed(mode, 'Mode 1. (sign)').wordings.find(
      (item) =>
        getInitialMartyriaPlagalScheme(item.structure) ===
        INITIAL_MARTYRIA_MODE_NAMING_SCHEMES.Absolute,
    )!;
    const replacement = findInitialMartyriaWordingReplacement(tone, wording, {
      labelVariant: 'tone',
      transliterateNoteNames: false,
    })!;
    expect(replacement.structure).toEqual({
      ...wording.structure,
      labelVariant: 'tone',
    });

    const signAlone = optionNamed(mode, '(sign)').wordings[0];
    expect(
      findInitialMartyriaWordingReplacement(tone, signAlone, {
        labelVariant: 'tone',
        transliterateNoteNames: false,
      })?.key,
    ).toBe(signAlone.key);
  });
});
