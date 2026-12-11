import { describe, expect, it } from 'vitest';

import type { Bar } from '@/models/Bar';
import { BarRole, createBar } from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import { MartyriaElement, NoteElement } from '@/models/Element';
import { MeasureBar, QuantitativeNeume } from '@/models/Neumes';

import {
  applyBarChanges,
  cycleBar,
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
