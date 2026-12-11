import { describe, expect, it } from 'vitest';

import {
  BarHeight,
  BarOddMeasureDoubleBars,
  BarStylePreset,
  BarUnbarredStretch,
} from '@/models/Bar';
import { MeasureBar } from '@/models/Neumes';
import { PageSetup } from '@/models/PageSetup';

import type { BarStyleSettings } from './BarStyles';
import {
  applyBarStylePreset,
  getBarStyle,
  getBarStyleSample,
  parseBarStyle,
  setBarStyleOption,
} from './BarStyles';

function style(preset: BarStylePreset) {
  const pageSetup = new PageSetup();
  applyBarStylePreset(pageSetup, preset);
  return getBarStyle(pageSetup);
}

function sampleBars(settings: BarStyleSettings) {
  return getBarStyleSample(settings)
    .filter((item) => item.kind === 'bar')
    .map((item) => item.glyph);
}

describe('applyBarStylePreset', () => {
  it('sets the options of a named preset', () => {
    const karas = style(BarStylePreset.Karas);

    expect(karas.barUnbarredStretch).toBe(BarUnbarredStretch.Measure);
    expect(karas.barOddMeasureDoubleBars).toBe(BarOddMeasureDoubleBars.Always);
    expect(karas.barRepeatAtLineBreak).toBe(true);
  });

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
    expect(parseBarStyle({ ...karas, barRepeatAtLineBreak: 1 })).toBeNull();
    expect(parseBarStyle(null)).toBeNull();
    expect(parseBarStyle('Karas')).toBeNull();
  });
});

describe('getBarStyleSample', () => {
  it('draws Karas bars: doubles around subdivided and odd measures', () => {
    expect(sampleBars(style(BarStylePreset.Karas))).toEqual([
      MeasureBar.MeasureBarShortDouble,
      MeasureBar.MeasureBarShortTheseos,
      MeasureBar.MeasureBarShortDouble,
      MeasureBar.MeasureBarShortDouble,
    ]);
  });

  it('keeps odd measures single when they are never doubled', () => {
    const settings = style(BarStylePreset.Karas);
    settings.barOddMeasureDoubleBars = BarOddMeasureDoubleBars.Never;

    expect(sampleBars(settings)).toEqual([
      MeasureBar.MeasureBarShortDouble,
      MeasureBar.MeasureBarShortTheseos,
      MeasureBar.MeasureBarShortDouble,
      MeasureBar.MeasureBarTop,
    ]);
  });

  it('draws full-height glyphs for full height', () => {
    const settings = style(BarStylePreset.Karas);
    settings.barHeight = BarHeight.Full;

    expect(sampleBars(settings)).toEqual([
      MeasureBar.MeasureBarDouble,
      MeasureBar.MeasureBarTheseos,
      MeasureBar.MeasureBarDouble,
      MeasureBar.MeasureBarDouble,
    ]);
  });

  it('draws single bars where no measures are derived', () => {
    expect(sampleBars(style(BarStylePreset.None))).toEqual([
      MeasureBar.MeasureBarTop,
      MeasureBar.MeasureBarShortTheseos,
      MeasureBar.MeasureBarTop,
      MeasureBar.MeasureBarTop,
    ]);
  });
});
