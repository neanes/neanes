import { describe, expect, it } from 'vitest';

import type { Bar } from '@/models/Bar';
import {
  BarHeight,
  BarRole,
  createBar,
  getBarRoleForGlyph,
} from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import { MartyriaElement, NoteElement } from '@/models/Element';
import { MeasureBar, QuantitativeNeume } from '@/models/Neumes';

import {
  applyBarChanges,
  changeBarType,
  cycleBar,
  cycleBarType,
  getBarChangesForNeumeChange,
  getBarChangesForRemoval,
  getBarChangesForReplacement,
  groupAsMeasure,
  switchBarRole,
} from './BarEditing';

const { MeasureEdge, Subdivision } = BarRole;

const edge = (overrides: Partial<Bar> = {}) =>
  createBar(MeasureEdge, overrides);
const sub = () => createBar(Subdivision);

function note(neume = QuantitativeNeume.Ison) {
  const element = new NoteElement();
  element.quantitativeNeume = neume;
  return element;
}

const split = () => note(QuantitativeNeume.RunningElaphron);

function bars(elements: ScoreElement[]) {
  return elements.map((element) => [
    element.barAfter?.role ?? null,
    element instanceof NoteElement ? (element.barInside?.role ?? null) : null,
  ]);
}

function press(element: ScoreElement, role: BarRole) {
  applyBarChanges(cycleBar(element, role));
  return bars([element])[0];
}

describe('cycleBar', () => {
  it('toggles a bar after a neume without a split point', () => {
    const element = note();

    expect(press(element, MeasureEdge)).toEqual([MeasureEdge, null]);
    expect(press(element, MeasureEdge)).toEqual([null, null]);
  });

  it('moves the bar inside a neume with a split point, then removes it', () => {
    const element = split();

    expect(press(element, Subdivision)).toEqual([Subdivision, null]);
    expect(press(element, Subdivision)).toEqual([null, Subdivision]);
    expect(press(element, Subdivision)).toEqual([null, null]);
  });

  it('switches the role of a bar with the other role', () => {
    const element = split();
    element.barAfter = edge({ glyph: MeasureBar.MeasureBarDouble });

    expect(press(element, Subdivision)).toEqual([Subdivision, null]);
    // The glyph override belonged to the old role.
    expect(element.barAfter!.glyph).toBeNull();

    element.barAfter = null;
    element.barInside = edge();
    expect(press(element, Subdivision)).toEqual([null, Subdivision]);
  });

  it('never replaces a bar object in place', () => {
    const element = note();
    const original = edge();
    element.barAfter = original;

    applyBarChanges(cycleBar(element, Subdivision));

    expect(original.role).toBe(MeasureEdge);
  });
});

describe('cycleBarType', () => {
  const { MeasureBarDouble, MeasureBarShortTheseos, MeasureBarTop } =
    MeasureBar;
  const barHeight = BarHeight.Half;
  const choose = (element: ScoreElement, glyph: MeasureBar) =>
    applyBarChanges(cycleBarType(element, { glyph, barHeight }));

  it.each([
    MeasureBar.MeasureBarRight,
    MeasureBarTop,
    MeasureBarDouble,
    MeasureBar.MeasureBarShortDouble,
    MeasureBar.MeasureBarTheseos,
    MeasureBarShortTheseos,
  ])('adds a %s after an element with the role of its type', (glyph) => {
    for (const element of [note(), split(), new MartyriaElement()]) {
      choose(element, glyph);
      expect(element.barAfter).toEqual(
        createBar(getBarRoleForGlyph(glyph), { glyph }),
      );
    }
  });

  it('changes a bar of another type in place, keeping its other fields', () => {
    const element = split();
    element.barAfter = edge({ offsetX: 0.5, hidden: true });

    choose(element, MeasureBarDouble);
    expect(element.barAfter).toEqual(
      edge({ glyph: MeasureBarDouble, offsetX: 0.5, hidden: true }),
    );

    element.barInside = element.barAfter;
    element.barAfter = null;
    choose(element, MeasureBarShortTheseos);
    expect(element.barAfter).toBeNull();
    expect(element.barInside).toEqual(
      createBar(Subdivision, {
        glyph: MeasureBarShortTheseos,
        offsetX: 0.5,
        hidden: true,
      }),
    );
  });

  it('moves a bar of the same type inside the neume, then removes it', () => {
    const element = split();
    const double = edge({ glyph: MeasureBarDouble });
    element.barAfter = double;

    choose(element, MeasureBarDouble);
    expect([element.barAfter, element.barInside]).toEqual([null, double]);
    choose(element, MeasureBarDouble);
    expect([element.barAfter, element.barInside]).toEqual([null, null]);
  });

  it('takes a bar without a glyph as a plain one at the bar height', () => {
    const element = note();
    element.barAfter = edge();
    choose(element, MeasureBar.MeasureBarRight);
    expect(element.barAfter.glyph).toBe(MeasureBar.MeasureBarRight);

    element.barAfter = edge();
    choose(element, MeasureBarTop);
    expect(element.barAfter).toBeNull();

    element.barAfter = sub();
    choose(element, MeasureBarShortTheseos);
    expect(element.barAfter).toBeNull();
  });

  it('changes the type of a selected bar and never removes it', () => {
    const element = split();
    const type = { glyph: MeasureBarShortTheseos, barHeight };
    expect(changeBarType(element, type)).toEqual([]);
    element.barAfter = edge({ offsetX: 0.5 });

    applyBarChanges(changeBarType(element, type));
    expect(element.barAfter).toEqual(
      createBar(Subdivision, { glyph: MeasureBarShortTheseos, offsetX: 0.5 }),
    );
    expect(changeBarType(element, type)).toEqual([]);
  });
});

describe('switchBarRole', () => {
  it('switches between measure edge and subdivision', () => {
    const element = note();
    element.barAfter = edge();

    applyBarChanges(switchBarRole(element));
    expect(element.barAfter!.role).toBe(Subdivision);
    applyBarChanges(switchBarRole(element));
    expect(element.barAfter!.role).toBe(MeasureEdge);
  });
});

describe('groupAsMeasure', () => {
  it('puts measure edges at both ends, keeping and promoting existing bars', () => {
    const elements = [note(), note(), note(), note()];
    elements[0].barAfter = sub();

    applyBarChanges(groupAsMeasure(elements, 1, 2));

    expect(bars(elements).map(([after]) => after)).toEqual([
      MeasureEdge,
      null,
      MeasureEdge,
      null,
    ]);
  });

  it('needs no bar at the start of the staff', () => {
    const elements = [note(), note()];

    expect(groupAsMeasure(elements, 0, 1)).toHaveLength(1);
  });
});

describe('getBarChangesForRemoval', () => {
  function remove(elements: ScoreElement[], ...indexes: number[]) {
    const removed = new Set(indexes.map((index) => elements[index]));
    applyBarChanges(getBarChangesForRemoval(elements, removed));
    return elements.filter((element) => !removed.has(element));
  }

  it('keeps a bar in place when the neume before it is deleted', () => {
    const elements = [note(), note(), note()];
    elements[1].barAfter = edge();

    const remaining = remove(elements, 1);

    expect(remaining[0].barAfter).toEqual(edge());
  });

  it('merges the two bars of a deleted measure, keeping the stronger', () => {
    const elements = [note(), note(), note(), note()];
    elements[0].barAfter = sub();
    elements[2].barAfter = edge({ glyph: MeasureBar.MeasureBarDouble });

    const remaining = remove(elements, 1, 2);

    expect(remaining[0].barAfter).toEqual(
      edge({ glyph: MeasureBar.MeasureBarDouble }),
    );
  });

  it('keeps the existing bar on a tie and drops bars between deleted neumes', () => {
    const elements = [note(), note(), note(), note()];
    const kept = edge();
    elements[0].barAfter = kept;
    elements[1].barAfter = edge({ glyph: MeasureBar.MeasureBarDouble });
    elements[2].barAfter = edge();

    const remaining = remove(elements, 1, 2);

    expect(remaining[0].barAfter).toBe(kept);
  });

  it('handles separate runs and drops a bar at the start of the staff', () => {
    const elements = [note(), note(), note(), note()];
    elements[0].barAfter = edge();
    elements[2].barAfter = sub();

    const remaining = remove(elements, 0, 2);

    expect(bars(remaining).map(([after]) => after)).toEqual([
      Subdivision,
      null,
    ]);
  });
});

describe('getBarChangesForNeumeChange', () => {
  it('turns a bar inside into a bar before a neume without a split point', () => {
    const elements = [note(), split()];
    (elements[1] as NoteElement).barInside = sub();

    applyBarChanges(
      getBarChangesForNeumeChange(
        elements,
        elements[1] as NoteElement,
        QuantitativeNeume.Ison,
      ),
    );

    expect(bars(elements)).toEqual([
      [Subdivision, null],
      [null, null],
    ]);
  });

  it('keeps the bar inside for a neume with a split point', () => {
    const element = split();
    element.barInside = sub();

    expect(
      getBarChangesForNeumeChange(
        [element],
        element,
        QuantitativeNeume.Hyporoe,
      ),
    ).toEqual([]);
  });
});

describe('getBarChangesForReplacement', () => {
  it('moves a bar inside a replaced neume before its replacement', () => {
    const elements = [note(), split()];
    (elements[1] as NoteElement).barInside = sub();
    const replacement = new MartyriaElement();

    applyBarChanges(
      getBarChangesForReplacement(elements, elements[1], replacement),
    );

    expect(elements[0].barAfter).toEqual(sub());
  });
});
