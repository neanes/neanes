import { describe, expect, it } from 'vitest';

import { ModeKeyElement } from '@/models/Element';
import { resolveModeKeyInitialMartyriaStyle } from '@/models/InitialMartyriaResolver';
import type { InitialMartyriaStyle } from '@/models/InitialMartyriaStyle';
import { styleFromWording } from '@/models/InitialMartyriaStyle.testHelpers';
import {
  BUILT_IN_PARAGRAPH_STYLE_IDS,
  createDefaultParagraphStyles,
  getRequiredParagraphStyleById,
  ParagraphStyle,
  type ParagraphStyleOverrides,
  resolveParagraphStyle,
} from '@/models/ParagraphStyle';
import type { ModeKeyElement as ModeKeyElement_v1 } from '@/models/save/v1/Element';
import { Score } from '@/models/Score';

import { SaveService } from './SaveService';

(globalThis as { APP_VERSION?: string }).APP_VERSION = 'test';

const { DefaultText, InitialMartyria, InitialMartyriaGreek } =
  BUILT_IN_PARAGRAPH_STYLE_IDS;

const OLD_VERSIONS = ['0.5.61', '0.5.9', '0.4.70', undefined];
const NEW_VERSIONS = ['0.5.62', '0.6.0', '1.0.0', '0.5.62-beta.1'];

/** Saves the score as `appVersion` would have and loads it again. */
function reload(score: Score, appVersion: string | undefined) {
  return SaveService.LoadScoreFromJson(
    JSON.parse(
      JSON.stringify({ ...SaveService.SaveScoreToJson(score), appVersion }),
    ),
  );
}

function getStyle(score: Score, id: string) {
  return getRequiredParagraphStyleById(score.paragraphStyles, id);
}

function getLineHeight(score: Score, id: string) {
  return resolveParagraphStyle(score.paragraphStyles, id).lineHeight;
}

function addParagraphStyle(
  score: Score,
  parentStyleId: string,
  overrides: ParagraphStyleOverrides,
) {
  const style = new ParagraphStyle();
  style.displayName = 'Rubric';
  style.parentStyleId = parentStyleId;
  style.overrides = overrides;
  score.paragraphStyles.push(style);
  return style;
}

/** Makes an English style, set in `paragraphStyleId`, the score's default. */
function setMartyriaStyle(
  score: Score,
  paragraphStyleId: string,
  id = 'english',
): InitialMartyriaStyle {
  const style = {
    ...styleFromWording('englishModeNamesWithSign'),
    id,
    displayName: id,
    paragraphStyleId,
  };
  score.initialMartyriaStyles.push(style);
  score.defaultInitialMartyriaStyleId = id;
  return style;
}

function getModeKeyLineHeight(score: Score, element = new ModeKeyElement()) {
  return resolveModeKeyInitialMartyriaStyle({ element, ...score }).lineHeight;
}

describe('mode key line height', () => {
  it('is 2 in a new score, in Greek and other languages', () => {
    const score = new Score();

    expect(getModeKeyLineHeight(score)).toBe(2);
    setMartyriaStyle(score, InitialMartyria);
    expect(getModeKeyLineHeight(score)).toBe(2);
  });

  it('follows the paragraph style of the language, then the element', () => {
    const score = new Score();
    getStyle(score, InitialMartyriaGreek).overrides.lineHeight = 1.5;
    expect(getModeKeyLineHeight(score)).toBe(1.5);
    setMartyriaStyle(score, InitialMartyria);
    expect(getModeKeyLineHeight(score)).toBe(2);

    const element = new ModeKeyElement();
    element.lineHeight = 1;
    expect(getModeKeyLineHeight(score, element)).toBe(1);
    element.lineHeight = null;
    expect(getModeKeyLineHeight(score, element)).toBeNull();
  });

  it.each([undefined, null, 1.5])(
    'round-trips an element value of %s',
    (value) => {
      const score = new Score();
      const element = new ModeKeyElement();
      element.lineHeight = value;
      score.staff.elements = [element];

      const saved = SaveService.SaveScoreToJson(score);
      expect((saved.staff.elements[0] as ModeKeyElement_v1).lineHeight).toBe(
        value,
      );
      expect(
        (reload(score, '0.5.62').staff.elements[0] as ModeKeyElement)
          .lineHeight,
      ).toBe(value);
    },
  );
});

describe('mode key line height migration', () => {
  it.each(OLD_VERSIONS)('sets 2 in a score from %s', (version) => {
    const score = new Score();
    delete getStyle(score, InitialMartyria).overrides.lineHeight;

    const loaded = reload(score, version);

    expect(getStyle(loaded, InitialMartyria).overrides.lineHeight).toBe(2);
    expect(getStyle(loaded, InitialMartyriaGreek).overrides).not.toHaveProperty(
      'lineHeight',
    );
    expect(getModeKeyLineHeight(loaded)).toBe(2);
    expect(loaded.paragraphStyles).toHaveLength(score.paragraphStyles.length);
  });

  it.each(NEW_VERSIONS)('leaves a score from %s as saved', (version) => {
    const score = new Score();
    const custom = addParagraphStyle(score, DefaultText, {});
    setMartyriaStyle(score, custom.id);

    for (const value of [1.5, null, undefined]) {
      const { overrides } = getStyle(score, InitialMartyria);
      if (value === undefined) {
        delete overrides.lineHeight;
      } else {
        overrides.lineHeight = value;
      }

      const loaded = reload(score, version);

      expect(getStyle(loaded, InitialMartyria).overrides.lineHeight).toBe(
        value,
      );
      expect(loaded.paragraphStyles).toHaveLength(score.paragraphStyles.length);
      expect(loaded.initialMartyriaStyles).toEqual(score.initialMartyriaStyles);
    }
  });

  it('replaces line heights that mode keys ignored', () => {
    const score = new Score();
    getStyle(score, DefaultText).overrides.lineHeight = 1.2;
    getStyle(score, InitialMartyria).overrides.lineHeight = 1.4;
    getStyle(score, InitialMartyriaGreek).overrides.lineHeight = null;

    const loaded = reload(score, '0.5.61');

    expect(getLineHeight(loaded, DefaultText)).toBe(1.2);
    expect(getLineHeight(loaded, InitialMartyria)).toBe(2);
    expect(getLineHeight(loaded, InitialMartyriaGreek)).toBe(2);
  });

  it('sets a Greek style that no longer follows Initial Martyria', () => {
    const score = new Score();
    getStyle(score, InitialMartyriaGreek).parentStyleId = DefaultText;

    const loaded = reload(score, '0.5.61');

    expect(getLineHeight(loaded, InitialMartyriaGreek)).toBe(2);
    expect(getLineHeight(loaded, DefaultText)).toBeNull();
  });

  it('keeps a custom style that follows Initial Martyria', () => {
    const score = new Score();
    const custom = addParagraphStyle(score, InitialMartyria, {
      fontFamily: 'Old Standard',
    });
    setMartyriaStyle(score, custom.id);

    const loaded = reload(score, '0.5.61');

    expect(loaded.paragraphStyles).toHaveLength(score.paragraphStyles.length);
    expect(loaded.initialMartyriaStyles).toEqual(score.initialMartyriaStyles);
    expect(getModeKeyLineHeight(loaded)).toBe(2);
  });

  it.each([
    { parent: DefaultText, overrides: { fontSize: 30 }, lineHeight: null },
    {
      parent: InitialMartyria,
      overrides: { lineHeight: 1.2 },
      lineHeight: 1.2,
    },
  ])(
    'bases one new style on a custom style without the line height ($lineHeight)',
    ({ parent, overrides, lineHeight }) => {
      const score = new Score();
      const custom = addParagraphStyle(score, parent, overrides);
      setMartyriaStyle(score, custom.id, 'first');
      setMartyriaStyle(score, custom.id, 'second');

      const loaded = reload(score, '0.5.61');

      expect(getStyle(loaded, custom.id).overrides).toEqual(overrides);
      expect(getLineHeight(loaded, custom.id)).toBe(lineHeight);
      expect(loaded.paragraphStyles).toHaveLength(
        score.paragraphStyles.length + 1,
      );
      const created = loaded.paragraphStyles.at(-1)!;
      expect(created).toMatchObject({
        displayName: 'Rubric (Initial Martyria)',
        parentStyleId: custom.id,
        overrides: { lineHeight: 2 },
      });
      expect(
        loaded.initialMartyriaStyles
          .filter(({ id }) => id === 'first' || id === 'second')
          .map(({ paragraphStyleId }) => paragraphStyleId),
      ).toEqual([created.id, created.id]);
      expect(getModeKeyLineHeight(loaded)).toBe(2);
    },
  );
});

describe('saved default paragraph styles', () => {
  function loadDefault(lineHeight: number | null | undefined) {
    const styles = createDefaultParagraphStyles();
    const { overrides } = getRequiredParagraphStyleById(
      styles,
      InitialMartyria,
    );
    overrides.lineHeight = lineHeight;
    getRequiredParagraphStyleById(styles, DefaultText).overrides.lineHeight =
      1.2;

    return resolveParagraphStyle(
      SaveService.LoadParagraphStylesDefault_v1(
        JSON.parse(
          JSON.stringify(
            styles.map((style) => SaveService.SaveParagraphStyle(style)),
          ),
        ),
        createDefaultParagraphStyles(),
      ),
      InitialMartyria,
    ).lineHeight;
  }

  it('replaces only a missing line height', () => {
    expect(loadDefault(undefined)).toBe(2);
    expect(loadDefault(null)).toBeNull();
    expect(loadDefault(1.5)).toBe(1.5);
  });
});
