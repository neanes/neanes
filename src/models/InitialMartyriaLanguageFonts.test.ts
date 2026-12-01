import { describe, expect, it } from 'vitest';

import {
  getMissingInitialMartyriaLanguageFont,
  withInitialMartyriaLanguageFont,
} from '@/models/InitialMartyriaLanguageFonts';
import { INITIAL_MARTYRIA_LANGUAGE_IDS } from '@/models/InitialMartyriaStyle';
import {
  BUILT_IN_PARAGRAPH_STYLE_IDS,
  createDefaultParagraphStyles,
  ParagraphStyle,
  resolveParagraphStyle,
} from '@/models/ParagraphStyle';

const { ChurchSlavonic, English, Greek } = INITIAL_MARTYRIA_LANGUAGE_IDS;
const { InitialMartyria } = BUILT_IN_PARAGRAPH_STYLE_IDS;

const getName = (parent: ParagraphStyle) => `${parent.displayName} (cu)`;

function createStyle(
  parentStyleId: string,
  overrides: ParagraphStyle['overrides'],
) {
  const style = new ParagraphStyle();
  style.displayName = 'Custom';
  style.parentStyleId = parentStyleId;
  style.overrides = overrides;
  return style;
}

describe('getMissingInitialMartyriaLanguageFont', () => {
  it('names Old Standard for Church Slavonic in the default typography', () => {
    expect(
      getMissingInitialMartyriaLanguageFont(
        ChurchSlavonic,
        InitialMartyria,
        createDefaultParagraphStyles(),
      ),
    ).toBe('Old Standard');
  });

  it('names nothing for a paragraph style that inherits Old Standard', () => {
    const parent = createStyle(InitialMartyria, {
      fontFamily: 'Old Standard',
    });
    const child = createStyle(parent.id, { color: '#000000' });
    const styles = [...createDefaultParagraphStyles(), parent, child];

    expect(
      getMissingInitialMartyriaLanguageFont(ChurchSlavonic, child.id, styles),
    ).toBeNull();
  });

  it('names nothing for languages without a font of their own', () => {
    for (const languageId of [English, Greek]) {
      expect(
        getMissingInitialMartyriaLanguageFont(
          languageId,
          InitialMartyria,
          createDefaultParagraphStyles(),
        ),
      ).toBeNull();
    }
  });
});

describe('withInitialMartyriaLanguageFont', () => {
  it('adds a style based on the given one that changes only the font', () => {
    const styles = createDefaultParagraphStyles();
    const result = withInitialMartyriaLanguageFont(
      ChurchSlavonic,
      InitialMartyria,
      styles,
      getName,
    );

    expect(result.paragraphStyles).toHaveLength(styles.length + 1);
    const created = result.paragraphStyles.at(-1)!;
    expect(created.id).toBe(result.paragraphStyleId);
    expect(created.builtIn).toBe(false);
    expect(created.displayName).toBe('Initial Martyria (cu)');
    expect(created.parentStyleId).toBe(InitialMartyria);
    expect(created.overrides).toEqual({ fontFamily: 'Old Standard' });

    const resolved = resolveParagraphStyle(result.paragraphStyles, created.id);
    expect(resolved).toEqual({
      ...resolveParagraphStyle(styles, InitialMartyria),
      fontFamily: 'Old Standard',
    });
  });

  it('leaves the given paragraph styles unchanged', () => {
    const styles = createDefaultParagraphStyles();
    const before = styles.map((style) => style.clone());

    withInitialMartyriaLanguageFont(
      ChurchSlavonic,
      InitialMartyria,
      styles,
      getName,
    );

    expect(styles).toEqual(before);
  });

  it('reuses a matching style the document already has', () => {
    const first = withInitialMartyriaLanguageFont(
      ChurchSlavonic,
      InitialMartyria,
      createDefaultParagraphStyles(),
      getName,
    );
    const second = withInitialMartyriaLanguageFont(
      ChurchSlavonic,
      InitialMartyria,
      first.paragraphStyles,
      getName,
    );

    expect(second.paragraphStyleId).toBe(first.paragraphStyleId);
    expect(second.paragraphStyles).toBe(first.paragraphStyles);
  });

  it('does not reuse a style that changes more than the font', () => {
    const styles = [
      ...createDefaultParagraphStyles(),
      createStyle(InitialMartyria, {
        fontFamily: 'Old Standard',
        fontSize: 30,
      }),
    ];
    const reused = styles.at(-1)!;

    const result = withInitialMartyriaLanguageFont(
      ChurchSlavonic,
      InitialMartyria,
      styles,
      getName,
    );

    expect(result.paragraphStyleId).not.toBe(reused.id);
    expect(result.paragraphStyles).toHaveLength(styles.length + 1);
  });

  it('bases the new style on a custom paragraph style', () => {
    const custom = createStyle(InitialMartyria, { fontSize: 20 });
    const styles = [...createDefaultParagraphStyles(), custom];

    const result = withInitialMartyriaLanguageFont(
      ChurchSlavonic,
      custom.id,
      styles,
      getName,
    );

    const created = result.paragraphStyles.at(-1)!;
    expect(created.parentStyleId).toBe(custom.id);
    expect(created.displayName).toBe('Custom (cu)');
    expect(
      resolveParagraphStyle(result.paragraphStyles, created.id).fontSize,
    ).toBe(20);
  });

  it('changes nothing where the font is already used or not needed', () => {
    const styles = createDefaultParagraphStyles();

    expect(
      withInitialMartyriaLanguageFont(
        English,
        InitialMartyria,
        styles,
        getName,
      ),
    ).toEqual({ paragraphStyleId: InitialMartyria, paragraphStyles: styles });

    const oldStandard = createStyle(InitialMartyria, {
      fontFamily: 'Old Standard',
      color: '#000000',
    });
    const withOldStandard = [...styles, oldStandard];
    expect(
      withInitialMartyriaLanguageFont(
        ChurchSlavonic,
        oldStandard.id,
        withOldStandard,
        getName,
      ),
    ).toEqual({
      paragraphStyleId: oldStandard.id,
      paragraphStyles: withOldStandard,
    });
  });
});
