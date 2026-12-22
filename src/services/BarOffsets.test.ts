import { describe, expect, it } from 'vitest';
import { reactive } from 'vue';

import type { Bar } from '@/models/Bar';
import { BarRole, BarStylePreset, createBar } from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import { MartyriaElement, NoteElement } from '@/models/Element';
import { MeasureBar, QuantitativeNeume } from '@/models/Neumes';
import { PageSetup } from '@/models/PageSetup';

import type { BarList } from './BarEditing';
import { applyBarChanges } from './BarEditing';
import { migrateLegacyBars } from './BarMigration';
import { getBarOffsetChanges, getNoteBars } from './BarOffsets';
import { applyBarSlots } from './BarPass';

const { MeasureBarRight, MeasureBarTop } = MeasureBar;

function note(neume = QuantitativeNeume.Ison) {
  const element = new NoteElement();
  element.quantitativeNeume = neume;
  return element;
}

const bar = (overrides: Partial<Bar> = {}) =>
  createBar(BarRole.MeasureEdge, { glyph: MeasureBarRight, ...overrides });

function style(barStylePreset = BarStylePreset.None) {
  const pageSetup = new PageSetup();
  pageSetup.barStylePreset = barStylePreset;
  return pageSetup;
}

function layOut(list: BarList, pageSetup = style()) {
  applyBarSlots(list.elements, pageSetup, undefined, list.startBar);
}

const listOf = (...elements: ScoreElement[]): BarList => ({
  elements,
  startBar: null,
});

// What the positioning dialog does on Update.
function setOffsets(
  list: BarList,
  target: NoteElement,
  { left = null, right = null }: Record<string, number | null>,
  pageSetup = style(),
) {
  applyBarChanges(
    getBarOffsetChanges(list, getNoteBars(list, target, pageSetup), {
      measureBarLeftOffsetX: left,
      measureBarLeftOffsetY: null,
      measureBarRightOffsetX: right,
      measureBarRightOffsetY: null,
    }),
  );
  layOut(list, pageSetup);
}

describe('bars with offsets beside a martyria (Bars Only)', () => {
  it.each([MeasureBarRight, MeasureBarTop])(
    'draws the right bar of an older file on its neume (%s)',
    (glyph) => {
      const first = note();
      first.measureBarRight = glyph;
      first.measureBarRightOffsetX = 0.5;
      first.measureBarRightOffsetY = 0.25;
      const martyria = new MartyriaElement();
      const list = listOf(first, martyria, note());
      migrateLegacyBars(list);
      layOut(list);

      expect(first.measureBarRight).toBe(glyph);
      expect(first.measureBarRightOffsetX).toBe(0.5);
      expect(first.measureBarRightOffsetY).toBe(0.25);
      expect(martyria.measureBarLeft).toBeNull();
    },
  );

  it('leaves a bar placed on the martyria there', () => {
    const martyria = new MartyriaElement();
    const first = note();
    first.barAfter = bar({ offsetX: 0.5, onMartyria: true });
    layOut(listOf(first, martyria, note()));
    expect(first.measureBarRight).toBeNull();
    expect(martyria.measureBarLeft).toBe(MeasureBarRight);
  });
});

describe('getBarOffsetChanges', () => {
  it('moves the bars a neume draws, or the one after it', () => {
    const [first, second, third] = [note(), note(), note()];
    first.barAfter = bar();
    second.barAfter = bar();
    const list = listOf(first, second, third);
    layOut(list);

    setOffsets(list, second, { left: 0.5, right: 0.25 });
    expect(first.barAfter).toEqual(bar({ offsetX: 0.5 }));
    expect(second.barAfter).toEqual(bar({ offsetX: 0.25 }));
    expect(second.measureBarLeftOffsetX).toBe(0.5);
    expect(third.measureBarLeftOffsetX).toBe(0.25);
  });

  it('moves the start bar, and a bar inside the neume', () => {
    const [first, second] = [note(), note(QuantitativeNeume.RunningElaphron)];
    const list = listOf(first, second);
    list.startBar = bar();
    second.barInside = bar({ glyph: MeasureBarTop });
    layOut(list);

    setOffsets(list, first, { left: 0.5 });
    setOffsets(list, second, { left: 0.25 });
    expect(list.startBar?.offsetX).toBe(0.5);
    expect(second.barInside?.offsetX).toBe(0.25);
  });

  it('moves a bar before a martyria to the neume and back', () => {
    const first = note();
    const martyria = new MartyriaElement();
    first.barAfter = bar();
    const list = listOf(first, martyria, note());
    layOut(list);
    expect(martyria.measureBarLeft).toBe(MeasureBarRight);

    setOffsets(list, first, { right: 0.5 });
    expect(first.measureBarRightOffsetX).toBe(0.5);
    expect(martyria.measureBarLeft).toBeNull();

    setOffsets(list, first, { right: 0 });
    expect(first.barAfter).toEqual(bar());
    expect(martyria.measureBarLeft).toBe(MeasureBarRight);
  });

  it('offers no bar that the martyria draws', () => {
    const first = note();
    first.barAfter = bar({ onMartyria: true });
    const list = listOf(first, new MartyriaElement(), note());
    layOut(list);
    expect(getNoteBars(list, first, style()).right).toBeNull();

    first.barAfter = createBar(BarRole.MeasureEdge);
    const karas = style(BarStylePreset.Karas);
    layOut(list, karas);
    expect(getNoteBars(list, first, karas).right).toBeNull();
  });

  it('changes nothing for the same offsets', () => {
    const [first, second] = [note(), note()];
    first.barAfter = bar({ offsetX: 0.5 });
    const list = listOf(first, second);
    layOut(list);
    // The editor passes the note and staff through reactive state.
    const shown = reactive(list) as BarList;
    const bars = getNoteBars(shown, shown.elements[1] as NoteElement, style());
    expect(bars.left?.bar).toEqual(first.barAfter);
    expect(getBarOffsetChanges(shown, bars, second)).toEqual([]);
  });
});
