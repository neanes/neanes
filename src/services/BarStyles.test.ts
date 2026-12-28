import { describe, expect, it } from 'vitest';

import {
  BarAutomaticNumbers,
  BarHeight,
  BarLineBreak,
  BarMartyriaPlacement,
  BarMeasureSides,
  BarStylePreset,
} from '@/models/Bar';
import { NoteElement } from '@/models/Element';
import { isMeasureBarAboveVariant } from '@/models/NeumeReplacements';
import { MeasureBar, MeasureNumber, TimeNeume } from '@/models/Neumes';
import { PageSetup } from '@/models/PageSetup';

import type { BarStyleSettings } from './BarStyles';
import {
  applyBarStylePreset,
  barStyleOptionKeys,
  barStyleOptionsAreDefault,
  getBarStyle,
  getBarStyleSample,
  parseBarStyle,
  parseRememberedBarStyleOptions,
  rememberBarStyleOptions,
  restoreBarStyleDefaults,
  selectBarStylePreset,
} from './BarStyles';
import { beatNumbersAreCounted } from './MeasureDerivation';
import { numbersStartMeasures } from './MeasureNumbers';

function style(preset: BarStylePreset) {
  const pageSetup = new PageSetup();
  applyBarStylePreset(pageSetup, preset);
  return getBarStyle(pageSetup);
}

// The sample with each run of neumes as its beats (a klasma adds one), a
// martyria as 'M', and bars and numbers as their glyphs, in drawing order.
function sample(settings: BarStyleSettings) {
  const result: (string | number)[] = [];
  const addGlyph = (glyph: string | null) => {
    if (glyph != null) {
      result.push(glyph);
    }
  };
  for (const element of getBarStyleSample(settings)) {
    if (element instanceof NoteElement) {
      addGlyph(element.measureBarLeft);
      const beats = element.timeNeume === TimeNeume.Klasma_Top ? 2 : 1;
      const last = result[result.length - 1];
      if (typeof last === 'number') {
        result[result.length - 1] = last + beats;
      } else {
        result.push(beats);
      }
      addGlyph(element.drawnMeasureNumber);
    } else if (isMeasureBarAboveVariant(element.measureBarLeft)) {
      result.push('M');
      addGlyph(element.measureBarLeft);
    } else {
      addGlyph(element.measureBarLeft);
      result.push('M');
    }
    addGlyph(element.measureBarRight);
  }
  return result;
}

describe('applyBarStylePreset', () => {
  it('sets the options of a named preset', () => {
    const karas = style(BarStylePreset.Karas);

    expect(karas.barLineBreak).toBe(BarLineBreak.Both);
    expect(karas.barMeasureSides).toBe(BarMeasureSides.Both);
    expect(karas.barMartyriaPlacement).toBe(BarMartyriaPlacement.Above);
    expect(karas.barHeight).toBe(BarHeight.Half);
  });

  it('sets the Simonos Petras options', () => {
    expect(style(BarStylePreset.SimonosPetras)).toMatchObject({
      barHeight: BarHeight.Full,
      barMeasureSides: BarMeasureSides.End,
      barMartyriaPlacement: BarMartyriaPlacement.After,
      barLineBreak: BarLineBreak.End,
    });
  });

  it('keeps the height and martyria placement for Bars Only', () => {
    for (const preset of [BarStylePreset.SimonosPetras, BarStylePreset.Karas]) {
      const before = style(preset);
      const after = { ...before };

      applyBarStylePreset(after, BarStylePreset.None);

      expect(after).toEqual({
        ...before,
        barStylePreset: BarStylePreset.None,
        barMeasureSides: BarMeasureSides.End,
        barLineBreak: BarLineBreak.Both,
      });
    }
  });
});

describe('barMartyriaIncludesRightAligned', () => {
  const { Karas, SimonosPetras, None } = BarStylePreset;

  it('is off by default and remembered for each style that offers it', () => {
    for (const preset of [Karas, SimonosPetras]) {
      const form = style(preset);
      expect(form.barMartyriaIncludesRightAligned).toBe(false);
      form.barMartyriaIncludesRightAligned = true;
      const remembered = rememberBarStyleOptions({}, form);
      applyBarStylePreset(form, preset);
      expect(form.barMartyriaIncludesRightAligned).toBe(false);
      selectBarStylePreset(form, preset, remembered);
      expect(form.barMartyriaIncludesRightAligned).toBe(true);
    }
  });

  it('is not an option of Bars Only', () => {
    const form = style(None);
    form.barMartyriaIncludesRightAligned = true;
    expect(JSON.stringify(rememberBarStyleOptions({}, form))).not.toContain(
      'barMartyriaIncludesRightAligned',
    );
  });
});

describe('selectBarStylePreset', () => {
  it('sets the defaults of a style with no remembered options', () => {
    const form = style(BarStylePreset.SimonosPetras);

    selectBarStylePreset(form, BarStylePreset.Karas, {});

    expect(form).toEqual(style(BarStylePreset.Karas));
  });

  it('restores the options remembered for a style', () => {
    const form = style(BarStylePreset.SimonosPetras);
    const karas = { ...style(BarStylePreset.Karas), barHeight: BarHeight.Full };

    selectBarStylePreset(
      form,
      BarStylePreset.Karas,
      rememberBarStyleOptions({}, karas),
    );

    expect(form).toEqual(karas);
  });

  it('restores all the options of the score, even those not offered', () => {
    // An old score opens with Bars Only at the height of its bars.
    const scoreStyle = {
      ...style(BarStylePreset.None),
      barHeight: BarHeight.Full,
    };
    const form = style(BarStylePreset.Karas);

    selectBarStylePreset(form, BarStylePreset.None, {
      [BarStylePreset.None]: getBarStyle(scoreStyle),
    });

    expect(form).toEqual(scoreStyle);
  });
});

describe('barStyleOptionKeys', () => {
  it('offers beat numbers exactly where typed numbers start measures', () => {
    for (const preset of Object.values(BarStylePreset)) {
      expect(barStyleOptionKeys[preset].includes('barPrintBeatNumbers')).toBe(
        numbersStartMeasures(style(preset)),
      );
    }
  });

  it('offers automatic numbers exactly where numbers are counted', () => {
    for (const preset of Object.values(BarStylePreset)) {
      expect(barStyleOptionKeys[preset].includes('barAutomaticNumbers')).toBe(
        beatNumbersAreCounted(style(preset)),
      );
      expect(style(preset).barAutomaticNumbers).toBe(BarAutomaticNumbers.Off);
    }
  });

  it('offers the sides of a measure only in Simonos Petras', () => {
    const offering = Object.values(BarStylePreset).filter((preset) =>
      barStyleOptionKeys[preset].includes('barMeasureSides'),
    );

    expect(offering).toEqual([BarStylePreset.SimonosPetras]);
  });
});

describe('rememberBarStyleOptions', () => {
  it('keeps only the options the style offers', () => {
    const settings = {
      ...style(BarStylePreset.None),
      barHeight: BarHeight.Full,
      barLineBreak: BarLineBreak.End,
    };

    expect(rememberBarStyleOptions({}, settings)).toEqual({
      [BarStylePreset.None]: { barLineBreak: BarLineBreak.End },
    });
  });

  it('keeps the options of the other styles', () => {
    const karas = style(BarStylePreset.Karas);
    const simonosPetras = style(BarStylePreset.SimonosPetras);

    const remembered = rememberBarStyleOptions(
      rememberBarStyleOptions({}, karas),
      simonosPetras,
    );

    expect(Object.keys(remembered)).toEqual([
      BarStylePreset.Karas,
      BarStylePreset.SimonosPetras,
    ]);
  });
});

describe('parseRememberedBarStyleOptions', () => {
  it('reads stored options', () => {
    const remembered = rememberBarStyleOptions(
      {},
      { ...style(BarStylePreset.Karas), barHeight: BarHeight.Full },
    );

    expect(
      parseRememberedBarStyleOptions(JSON.parse(JSON.stringify(remembered))),
    ).toEqual(remembered);
  });

  it('drops invalid options, options not offered, and unknown styles', () => {
    expect(
      parseRememberedBarStyleOptions({
        [BarStylePreset.Karas]: {
          barHeight: 'Tall',
          barLineBreak: BarLineBreak.End,
          barPrintBeatNumbers: false,
        },
        Custom: { barHeight: BarHeight.Full },
      }),
    ).toEqual({
      [BarStylePreset.Karas]: { barLineBreak: BarLineBreak.End },
    });
    expect(parseRememberedBarStyleOptions(null)).toEqual({});
  });
});

describe('restoreBarStyleDefaults', () => {
  it.each([
    BarStylePreset.None,
    BarStylePreset.SimonosPetras,
    BarStylePreset.Karas,
  ])('restores the options %s offers', (preset) => {
    const settings = {
      ...style(preset),
      barHeight: BarHeight.Full,
      barLineBreak: BarLineBreak.Start,
      barPrintBeatNumbers: false,
    };
    expect(barStyleOptionsAreDefault(settings)).toBe(false);

    restoreBarStyleDefaults(settings);

    expect(barStyleOptionsAreDefault(settings)).toBe(true);
  });

  it('leaves the options a style does not offer', () => {
    const settings = {
      ...style(BarStylePreset.None),
      barHeight: BarHeight.Full,
    };

    expect(barStyleOptionsAreDefault(settings)).toBe(true);
    restoreBarStyleDefaults(settings);
    expect(settings.barHeight).toBe(BarHeight.Full);
  });
});

describe('parseBarStyle', () => {
  it('reads a stored style', () => {
    const karas = style(BarStylePreset.Karas);

    expect(parseBarStyle(JSON.parse(JSON.stringify(karas)))).toEqual(karas);
  });

  it('rejects a style with an unknown or missing value', () => {
    const karas = style(BarStylePreset.Karas);

    expect(parseBarStyle({ ...karas, barHeight: 'Tall' })).toBeNull();
    expect(parseBarStyle({ ...karas, barLineBreak: true })).toBeNull();
    expect(parseBarStyle(null)).toBeNull();
    expect(parseBarStyle('Karas')).toBeNull();
  });
});

describe('getBarStyleSample', () => {
  it('marks every measure for Karas, with a subdivided 4 + 2', () => {
    expect(sample(style(BarStylePreset.Karas))).toEqual([
      4,
      MeasureBar.MeasureBarShortDouble,
      4,
      MeasureBar.MeasureBarShortTheseos,
      2,
      MeasureBar.MeasureBarShortDouble,
      3,
      MeasureBar.MeasureBarTop,
      4,
      'M',
      MeasureBar.MeasureBarTopAbove,
    ]);
  });

  it('marks only a numbered measure for Simonos Petras', () => {
    // The number follows the first neume of its measure.
    expect(sample(style(BarStylePreset.SimonosPetras))).toEqual([
      5,
      MeasureNumber.Three,
      2,
      'M',
      MeasureBar.MeasureBarRight,
      4,
    ]);
  });

  it('draws plain bars and no subdivision for None', () => {
    expect(sample(style(BarStylePreset.None))).toEqual([
      4,
      MeasureBar.MeasureBarTop,
      4,
      MeasureBar.MeasureBarTop,
      'M',
    ]);
  });

  it('follows the options of the style', () => {
    const settings = {
      ...style(BarStylePreset.Karas),
      barHeight: BarHeight.Full,
      barMartyriaPlacement: BarMartyriaPlacement.After,
    };

    expect(sample(settings)).toEqual([
      4,
      MeasureBar.MeasureBarDouble,
      4,
      MeasureBar.MeasureBarTheseos,
      2,
      MeasureBar.MeasureBarDouble,
      3,
      MeasureBar.MeasureBarRight,
      4,
      'M',
      MeasureBar.MeasureBarRight,
    ]);
  });

  it('draws a bar at the start of a numbered measure with bars on both sides', () => {
    const settings = {
      ...style(BarStylePreset.SimonosPetras),
      barMeasureSides: BarMeasureSides.Both,
    };

    expect(sample(settings)).toEqual([
      4,
      MeasureBar.MeasureBarRight,
      1,
      MeasureNumber.Three,
      2,
      'M',
      MeasureBar.MeasureBarRight,
      4,
    ]);
  });
});
