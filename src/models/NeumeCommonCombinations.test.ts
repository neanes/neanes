import { describe, expect, it } from 'vitest';

import { applyBarChanges } from '@/services/BarEditing';
import { getBroughtMartyriaBars } from '@/services/CopiedMeasures';
import { getInsertionChanges } from '@/services/elementInsertion';

import type { Bar } from './Bar';
import { BarRole, createBar } from './Bar';
import { AcceptsLyricsOption, NoteElement } from './Element';
import {
  getNeumeCombinationEdgeBars,
  hydrateNeumeCombination,
  hydrateNeumeCombinationNote,
  type NeumeCombinationNotePayload,
  serializeNeumeCombinationNote,
} from './NeumeCommonCombinations';
import { MeasureBar, QuantitativeNeume } from './Neumes';
import { PageSetup } from './PageSetup';
import { Staff } from './Staff';

describe('neume combination lyrics acceptance', () => {
  it.each(Object.values(AcceptsLyricsOption))(
    'preserves %s through storage and insertion without lyrics',
    (acceptsLyrics) => {
      const note = new NoteElement();
      note.acceptsLyrics = acceptsLyrics;
      note.lyrics = 'test';

      const stored = JSON.stringify(serializeNeumeCombinationNote(note));
      const payload = JSON.parse(stored) as NeumeCombinationNotePayload;
      expect(payload.acceptsLyrics).toBe(acceptsLyrics);

      const hydrated = hydrateNeumeCombinationNote(payload);
      expect(hydrated.acceptsLyrics).toBe(acceptsLyrics);

      const inserted = hydrated.clone({ includeLyrics: false });
      expect(inserted.acceptsLyrics).toBe(acceptsLyrics);
      expect(inserted.lyrics).toBe('');
    },
  );

  it('defaults older combinations without acceptsLyrics to Default', () => {
    const payload = serializeNeumeCombinationNote(new NoteElement());
    delete payload.acceptsLyrics;

    const stored = JSON.stringify(payload);
    const hydrated = hydrateNeumeCombinationNote(
      JSON.parse(stored) as NeumeCombinationNotePayload,
    );

    expect(hydrated.acceptsLyrics).toBe(AcceptsLyricsOption.Default);
  });
});

describe('neume combination bars', () => {
  const store = (notes: NoteElement[]) =>
    JSON.parse(
      JSON.stringify(notes.map(serializeNeumeCombinationNote)),
    ) as NeumeCombinationNotePayload[];

  it('keeps bars through storage and insertion', () => {
    const first = new NoteElement();
    first.barAfter = createBar(BarRole.Subdivision);
    const second = new NoteElement();
    second.quantitativeNeume = QuantitativeNeume.RunningElaphron;
    second.barInside = createBar(BarRole.MeasureEdge);

    const inserted = hydrateNeumeCombination(
      store([first, second]),
    ).elements.map((note) => note.clone());
    expect(inserted[0].barAfter).toEqual(first.barAfter);
    expect(inserted[1].barInside).toEqual(second.barInside);
  });

  it('converts the bars of older combinations', () => {
    const payloads = store([new NoteElement(), new NoteElement()]);
    payloads[1].measureBarLeft = MeasureBar.MeasureBarDouble;
    payloads[1].measureBarRight = MeasureBar.MeasureBarRight;

    const {
      elements: [first, second],
      startBar,
    } = hydrateNeumeCombination(payloads);
    expect(startBar).toBeNull();
    expect(first.barAfter?.glyph).toBe(MeasureBar.MeasureBarDouble);
    expect(second.barAfter?.glyph).toBe(MeasureBar.MeasureBarRight);
    expect(second.measureBarLeft).toBeNull();
  });

  it('keeps the bar before the first neume of older combinations', () => {
    const payloads = store([new NoteElement(), new NoteElement()]);
    payloads[0].measureBarLeft = MeasureBar.MeasureBarDouble;
    payloads[1].measureBarRight = MeasureBar.MeasureBarRight;

    const loaded = hydrateNeumeCombination(payloads);
    // Saving again writes the bar as it is now, not in the legacy slot.
    const startBar = JSON.parse(JSON.stringify(loaded.startBar)) as Bar;
    const combination = hydrateNeumeCombination(
      store(loaded.elements),
      startBar,
    );
    expect(combination.startBar?.glyph).toBe(MeasureBar.MeasureBarDouble);

    const barsOnly = new PageSetup();
    const { before, after } = getBroughtMartyriaBars(
      getNeumeCombinationEdgeBars(combination),
      barsOnly,
      barsOnly,
    )!;
    expect(after?.glyph).toBe(MeasureBar.MeasureBarRight);
    const staff = new Staff();
    staff.elements = [new NoteElement(), new NoteElement()];
    applyBarChanges(
      getInsertionChanges(staff, 1, combination.elements, barsOnly, {
        barBefore: before,
      }),
    );
    expect(staff.elements[0].barAfter?.glyph).toBe(MeasureBar.MeasureBarDouble);
  });

  it('brings no edge bars with a combination that starts without one', () => {
    const combination = hydrateNeumeCombination(store([new NoteElement()]));
    expect(getNeumeCombinationEdgeBars(combination)).toBeNull();
  });
});
