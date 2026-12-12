import { describe, expect, it } from 'vitest';

import {
  BarHeight,
  BarLineBreak,
  BarMartyriaPlacement,
  BarMeasureSides,
  BarStylePreset,
  BarUnbarredStretch,
} from '@/models/Bar';
import { NoteElement } from '@/models/Element';
import { isMeasureBarAboveVariant } from '@/models/NeumeReplacements';
import { MeasureBar, MeasureNumber, TimeNeume } from '@/models/Neumes';
import { PageSetup } from '@/models/PageSetup';

import type { BarStyleSettings } from './BarStyles';
import {
  applyBarStylePreset,
  getBarStyle,
  getBarStyleSample,
  parseBarStyle,
  selectBarStylePreset,
  setBarStyleOption,
} from './BarStyles';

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

    expect(karas.barUnbarredStretch).toBe(BarUnbarredStretch.Measure);
    expect(karas.barLineBreak).toBe(BarLineBreak.Both);
    expect(karas.barMeasureSides).toBe(BarMeasureSides.Both);
    expect(karas.barMartyriaPlacement).toBe(BarMartyriaPlacement.Above);
    expect(karas.barHeight).toBe(BarHeight.Half);
    expect(karas.barNumberEveryMeasure).toBe(false);
  });

  it('sets the Simonos Petras options', () => {
    expect(style(BarStylePreset.SimonosPetras)).toMatchObject({
      barUnbarredStretch: BarUnbarredStretch.Unmarked,
      barHeight: BarHeight.Full,
      barMeasureSides: BarMeasureSides.End,
      barNumberEveryMeasure: false,
      barMartyriaPlacement: BarMartyriaPlacement.After,
      barLineBreak: BarLineBreak.End,
    });
  });

  it.each([BarStylePreset.None, BarStylePreset.NotPrinted])(
    'sets only the measure options for %s',
    (next) => {
      for (const preset of [
        BarStylePreset.SimonosPetras,
        BarStylePreset.Karas,
      ]) {
        const before = style(preset);
        const after = { ...before };

        applyBarStylePreset(after, next);

        expect(after).toEqual({
          ...before,
          barStylePreset: next,
          barUnbarredStretch: BarUnbarredStretch.Unmarked,
          barMeasureSides: BarMeasureSides.End,
          barNumberEveryMeasure: false,
        });
      }
    },
  );

  it('keeps the options when switching to Custom', () => {
    const pageSetup = new PageSetup();
    applyBarStylePreset(pageSetup, BarStylePreset.Karas);
    pageSetup.barHeight = BarHeight.Full;

    applyBarStylePreset(pageSetup, BarStylePreset.Custom);

    expect(getBarStyle(pageSetup)).toEqual({
      ...style(BarStylePreset.Karas),
      barStylePreset: BarStylePreset.Custom,
      barHeight: BarHeight.Full,
    });
  });
});

describe('selectBarStylePreset', () => {
  it.each([BarStylePreset.None, BarStylePreset.Custom])(
    'restores the options of a %s score when its preset is chosen again',
    (preset) => {
      const scoreStyle = {
        ...style(BarStylePreset.None),
        barStylePreset: preset,
        barHeight: BarHeight.Full,
        barLineBreak: BarLineBreak.Both,
      };
      const form = { ...scoreStyle };

      selectBarStylePreset(form, BarStylePreset.Karas, scoreStyle);
      expect(form).toEqual(style(BarStylePreset.Karas));

      selectBarStylePreset(form, preset, scoreStyle);
      expect(form).toEqual(scoreStyle);
    },
  );
});

describe('setBarStyleOption', () => {
  it('turns a named preset into Custom when an option changes', () => {
    const settings = style(BarStylePreset.Karas);

    setBarStyleOption(settings, 'barHeight', BarHeight.Full);

    expect(settings.barStylePreset).toBe(BarStylePreset.Custom);
    expect(settings.barHeight).toBe(BarHeight.Full);
  });

  it('keeps the preset when the value does not change', () => {
    const settings = style(BarStylePreset.Karas);

    setBarStyleOption(settings, 'barHeight', settings.barHeight);

    expect(settings.barStylePreset).toBe(BarStylePreset.Karas);
  });

  it('keeps None, whose bars are marks only', () => {
    const settings = style(BarStylePreset.None);

    setBarStyleOption(settings, 'barHeight', BarHeight.Full);

    expect(settings.barStylePreset).toBe(BarStylePreset.None);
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
      'M',
      MeasureBar.MeasureBarTopAbove,
    ]);
  });

  it('follows the options of a Custom style', () => {
    const settings = style(BarStylePreset.Karas);
    setBarStyleOption(settings, 'barHeight', BarHeight.Full);
    setBarStyleOption(
      settings,
      'barMartyriaPlacement',
      BarMartyriaPlacement.After,
    );
    setBarStyleOption(settings, 'barNumberEveryMeasure', true);

    expect(settings.barStylePreset).toBe(BarStylePreset.Custom);
    expect(sample(settings)).toEqual([
      1,
      MeasureNumber.Four,
      3,
      MeasureBar.MeasureBarDouble,
      1,
      MeasureNumber.Six,
      3,
      MeasureBar.MeasureBarTheseos,
      2,
      MeasureBar.MeasureBarDouble,
      1,
      MeasureNumber.Three,
      2,
      MeasureBar.MeasureBarRight,
      1,
      MeasureNumber.Four,
      3,
      'M',
      MeasureBar.MeasureBarRight,
    ]);
  });

  it('draws a bar at the start of a numbered measure with bars on both sides', () => {
    const settings = style(BarStylePreset.SimonosPetras);
    setBarStyleOption(settings, 'barMeasureSides', BarMeasureSides.Both);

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
