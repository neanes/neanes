import { describe, expect, it } from 'vitest';
import { reactive } from 'vue';

import type { Bar } from '@/models/Bar';
import { BarHeight, BarRole, BarStylePreset, createBar } from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import { MartyriaElement, NoteElement, TextBoxElement } from '@/models/Element';
import { MeasureBar, QuantitativeNeume } from '@/models/Neumes';
import { Workspace } from '@/models/Workspace';

import type { BarList } from './BarEditing';
import {
  applyBarChanges,
  changeBarType,
  cycleBar,
  cycleBarType,
  getBarChangesForInsertion,
  getBarChangesForNeumeChange,
  getBarChangesForRemoval,
  getBarChangesForReplacement,
  groupAsMeasure,
  hasSplitPoint,
  recordHiddenBar,
  switchBarRole,
  toggleBarBefore,
  visibleBar,
} from './BarEditing';
import { getGlyphHeight } from './BarGlyphs';
import { applyStaffBarSlots } from './BarPass';
import { updatePageSetup } from './documents/pageSetup';
import { createNoteUpdateCommand } from './elementEditing';
import type { Command } from './history/CommandService';
import { CommandFactory } from './history/CommandService';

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

function listOf(elements: ScoreElement[]) {
  return { elements, startBar: null as Bar | null };
}

function bars(elements: ScoreElement[]) {
  return elements.map((element) => [
    element.barAfter?.role ?? null,
    element instanceof NoteElement ? (element.barInside?.role ?? null) : null,
  ]);
}

function press(element: ScoreElement, role: BarRole) {
  applyBarChanges(cycleBar(listOf([element]), element, role, BarHeight.Full));
  return bars([element])[0];
}

// The bars of a list in order: "|" a bar, ":" a subdivision, "x" a neume, "e"
// one with a split point, "M" a martyria, "t" another element. A bar above a
// neume is written before it as "^" or "'".
function draw(list: BarList) {
  const after = (bar: Bar | null) =>
    bar == null ? '' : bar.role === MeasureEdge ? '|' : ':';
  const above = (bar: Bar | null) =>
    bar == null ? '' : bar.role === MeasureEdge ? '^' : "'";
  return (
    after(list.startBar) +
    list.elements
      .map((element) => {
        const symbol =
          element instanceof NoteElement
            ? above(element.barInside) + (hasSplitPoint(element) ? 'e' : 'x')
            : element instanceof MartyriaElement
              ? 'M'
              : 't';
        return symbol + after(element.barAfter);
      })
      .join('')
  );
}

// The list that `draw` writes as `drawing`.
function parse(drawing: string) {
  const list = listOf([]);
  let above: Bar | null = null;
  for (const symbol of drawing) {
    const last = list.elements.at(-1);
    if (symbol === '|' || symbol === ':') {
      const bar = symbol === '|' ? edge() : sub();
      if (last === undefined) {
        list.startBar = bar;
      } else {
        last.barAfter = bar;
      }
    } else if (symbol === '^' || symbol === "'") {
      above = symbol === '^' ? edge() : sub();
    } else if (symbol === 'x' || symbol === 'e') {
      const element = symbol === 'x' ? note() : split();
      element.barInside = above;
      above = null;
      list.elements.push(element);
    } else {
      list.elements.push(
        symbol === 'M' ? new MartyriaElement() : new TextBoxElement(),
      );
    }
  }
  return list;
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

    press(element, Subdivision);

    expect(original.role).toBe(MeasureEdge);
  });

  it.each([
    // A half-height bar goes above a split-point neume that follows.
    ['xe', BarHeight.Half, ['x^e', 'xe']],
    ['xe', BarHeight.Full, ['x|e', 'xe']],
    ['Me', BarHeight.Half, ['M|e', 'Me']],
    // Among elements without bars it goes just before the next neume.
    ['ttx', BarHeight.Half, ['tt|x', 'ttx']],
    ['tte', BarHeight.Half, ['tt^e', 'tte']],
    ['xtx', BarHeight.Half, ['x|tx', 'xtx']],
    ['tt', BarHeight.Half, ['tt']],
  ])('after the first of %s at %s height', (before, height, expected) => {
    const list = parse(before);
    for (const drawing of expected) {
      applyBarChanges(cycleBar(list, list.elements[0], MeasureEdge, height));
      expect(draw(list)).toBe(drawing);
    }
  });
});

describe('toggleBarBefore', () => {
  const { Full, Half } = BarHeight;

  it.each([
    ['x', 0, Half, ['|x', 'x']],
    ['xx', 1, Half, ['x|x', 'xx']],
    ['x:x', 1, Half, ['x|x', 'xx']],
    ['xe', 1, Half, ['x^e', 'xe']],
    ['xe', 1, Full, ['x|e', 'xe']],
    ['Me', 1, Half, ['M^e', 'Me']],
    ['xttx', 1, Half, ['xtt|x', 'xttx']],
    ['xt', 1, Half, ['xt']],
  ])('%s, element %i, %s height', (before, index, height, expected) => {
    const list = parse(before);
    for (const drawing of expected) {
      applyBarChanges(
        toggleBarBefore(list, list.elements[index], MeasureEdge, height),
      );
      expect(draw(list)).toBe(drawing);
    }
  });
});

describe('cycleBarType', () => {
  const {
    MeasureBarDouble,
    MeasureBarRight,
    MeasureBarShortTheseos,
    MeasureBarTop,
  } = MeasureBar;

  // Presses the button of a type repeatedly, at the type's own bar height.
  function cycle(
    before: string,
    index: number,
    glyph: MeasureBar,
    presses: number,
  ) {
    const list = parse(before);
    const barHeight = getGlyphHeight(glyph);
    return Array.from({ length: presses }, () => {
      applyBarChanges(
        cycleBarType(list, list.elements[index], { glyph, barHeight }),
      );
      return draw(list);
    });
  }

  it('goes before, after and none', () => {
    expect(cycle('xx', 1, MeasureBarTop, 4)).toEqual([
      'x|x',
      'xx|',
      'xx',
      'x|x',
    ]);
    expect(cycle('xx', 0, MeasureBarRight, 3)).toEqual(['|xx', 'x|x', 'xx']);
    expect(cycle('xM', 1, MeasureBarTop, 3)).toEqual(['x|M', 'xM|', 'xM']);
  });

  it('starts a half-height bar above a neume with a split point', () => {
    expect(cycle('xe', 1, MeasureBarTop, 3)).toEqual(['x^e', 'xe|', 'xe']);
    expect(cycle('xe', 1, MeasureBarRight, 3)).toEqual(['x|e', 'xe|', 'xe']);
    // A bar on the martyria is not the neume's.
    expect(cycle('M|e', 1, MeasureBarTop, 3)).toEqual(['M|^e', 'M|e|', 'M|e']);
  });

  it('treats the bar above the next neume as the bar after', () => {
    expect(cycle('xxe', 1, MeasureBarTop, 3)).toEqual(['x|xe', 'xx^e', 'xxe']);
  });

  it('removes only the bar after when there are bars on both sides', () => {
    expect(cycle('x|x|', 1, MeasureBarTop, 1)).toEqual(['x|x']);
  });

  it('puts the bar before the next neume on an element without bars', () => {
    expect(cycle('xttx', 1, MeasureBarTop, 2)).toEqual(['xtt|x', 'xttx']);
    expect(cycle('xt', 1, MeasureBarTop, 1)).toEqual(['xt']);
  });

  it('changes a bar of another type in place, keeping its other fields', () => {
    const list = parse('xx');
    const [first, second] = list.elements;
    first.barAfter = edge({ offsetX: 0.5 });

    applyBarChanges(
      cycleBarType(list, second, {
        glyph: MeasureBarDouble,
        barHeight: BarHeight.Half,
      }),
    );
    expect(first.barAfter).toEqual(
      edge({ glyph: MeasureBarDouble, offsetX: 0.5 }),
    );
    expect(second.barAfter).toBeNull();
  });

  it('moves a bar above to before the neume for a full-height type', () => {
    const list = parse('x^e');

    applyBarChanges(
      cycleBarType(list, list.elements[1], {
        glyph: MeasureBarDouble,
        barHeight: BarHeight.Half,
      }),
    );
    expect(draw(list)).toBe('x|e');
    expect(list.elements[0].barAfter!.glyph).toBe(MeasureBarDouble);
  });

  it('takes a bar without a glyph as a plain one at the bar height', () => {
    const list = parse('x|');
    const type = { glyph: MeasureBarRight, barHeight: BarHeight.Half };
    const choose = () =>
      applyBarChanges(cycleBarType(list, list.elements[0], type));

    choose();
    expect(list.elements[0].barAfter!.glyph).toBe(MeasureBarRight);
    choose();
    expect(list.elements[0].barAfter).toBeNull();
  });

  it('changes the type of a selected bar and never removes it', () => {
    const list = parse('x');
    const type = { glyph: MeasureBarShortTheseos, barHeight: BarHeight.Half };
    const position = { index: 0, position: 'after' } as const;
    expect(changeBarType(list, position, type)).toEqual([]);
    list.elements[0].barAfter = edge({ offsetX: 0.5 });

    applyBarChanges(changeBarType(list, position, type));
    expect(list.elements[0].barAfter).toEqual(
      createBar(Subdivision, { offsetX: 0.5 }),
    );
    expect(changeBarType(list, position, type)).toEqual([]);

    list.startBar = edge();
    applyBarChanges(
      changeBarType(list, { index: -1, position: 'after' }, type),
    );
    expect(list.startBar.role).toBe(Subdivision);
  });
});

describe('getBarChangesForInsertion', () => {
  it('keeps the start bar before the element it was before', () => {
    const list = parse('|x');
    const inserted = [note(), new TextBoxElement()];

    applyBarChanges(getBarChangesForInsertion(list, 0, inserted));

    expect(draw(listOf([...inserted, ...list.elements]))).toBe('xt|x');
    expect(list.startBar).toBeNull();
  });

  it('moves the bar after the previous neume only inside its measure', () => {
    const insert = (inserted: ScoreElement[], insideMeasure: boolean) => {
      const list = parse('x|x');
      applyBarChanges(
        getBarChangesForInsertion(list, 1, inserted, { insideMeasure }),
      );
      const [first, ...rest] = list.elements;
      return draw(listOf([first, ...inserted, ...rest]));
    };

    expect(insert([note(), note()], true)).toBe('xxx|x');
    expect(insert([note()], false)).toBe('x|xx');
    // A text box cannot hold the bar.
    expect(insert([new TextBoxElement()], true)).toBe('x|tx');
  });
});

// Edits a laid-out workspace, so the bars it had before are known.
describe('settling bars after an edit', () => {
  function edit(
    before: string,
    change: (elements: ScoreElement[], list: BarList) => Command[],
    barHeight = BarHeight.Half,
    barStylePreset = BarStylePreset.None,
  ) {
    const workspace = new Workspace();
    const { staff, pageSetup } = workspace.score;
    Object.assign(staff, parse(before));
    pageSetup.barHeight = barHeight;
    pageSetup.barStylePreset = barStylePreset;
    applyStaffBarSlots(staff, pageSetup);
    workspace.commandService.executeAsBatch(change(staff.elements, staff));
    const after = draw(staff);
    workspace.commandService.undo();
    expect(draw(staff)).toBe(before);
    workspace.commandService.redo();
    expect(draw(staff)).toBe(after);
    return after;
  }
  const factory = new CommandFactory<ScoreElement>();
  const add = (collection: ScoreElement[], index: number, text: string) =>
    factory.create('add-to-collection', {
      collection,
      elements: parse(text).elements,
      insertAtIndex: index,
    });
  const setNeume = (element: ScoreElement, neume: QuantitativeNeume) =>
    createNoteUpdateCommand({
      target: element as NoteElement,
      newValues: { quantitativeNeume: neume },
    });

  it('puts a half-height bar above a split-point neume that comes after', () => {
    expect(edit('x|', (elements) => [add(elements, 1, 'e')])).toBe('x^e');
    expect(
      edit('|x', ([element]) => [
        setNeume(element, QuantitativeNeume.RunningElaphron),
      ]),
    ).toBe('^e');
    expect(
      edit('x|te', (elements) => [
        factory.create('remove-from-collection', {
          collection: elements,
          element: elements[1],
        }),
      ]),
    ).toBe('x^e');
  });

  it('leaves full-height bars and bars on a martyria in place', () => {
    expect(
      edit('x|', (elements) => [add(elements, 1, 'e')], BarHeight.Full),
    ).toBe('x|e');
    expect(edit('M|', (elements) => [add(elements, 1, 'e')])).toBe('M|e');
  });

  it('leaves bars that are not printed in place', () => {
    const preset = BarStylePreset.NotPrinted;
    expect(
      edit('x|', (elements) => [add(elements, 1, 'e')], undefined, preset),
    ).toBe('x|e');
  });

  it('leaves the bars a score was saved with, until the height changes', () => {
    expect(edit('x|ett|tx', (elements) => [add(elements, 6, 'x')])).toBe(
      'x|ett|txx',
    );
    const workspace = new Workspace();
    const { staff, pageSetup } = workspace.score;
    Object.assign(staff, parse('x|ett|tx'));
    pageSetup.barHeight = BarHeight.Full;
    applyStaffBarSlots(staff, pageSetup);
    updatePageSetup(workspace, { barHeight: BarHeight.Half }, 'page');
    expect(draw(staff)).toBe('x^ett|tx');
  });

  it('moves a bar that could not be drawn to the next neume', () => {
    expect(edit('xt|x', (elements) => [add(elements, 2, 'tt')])).toBe('xttt|x');
    expect(edit('|x', (elements) => [add(elements, 0, 'tt')])).toBe('tt|x');
    expect(edit('xt|', (elements) => [add(elements, 2, 't')])).toBe('xt|t');
  });

  it('keeps the stronger of several bars that settle in one place', () => {
    for (const inserted of ['t|t:t', 't:t|t', 't:t|t:t']) {
      expect(edit('tx', (elements) => [add(elements, 0, inserted)])).toMatch(
        /^t+\|x$/,
      );
      expect(edit('te', (elements) => [add(elements, 0, inserted)])).toMatch(
        /^t+\^e$/,
      );
    }
  });

  it('merges with a bar that stays, but not with one that moves away', () => {
    expect(edit('t:x', (elements) => [add(elements, 0, 't|')])).toBe('tt|x');

    const single = edge({ glyph: MeasureBar.MeasureBarRight });
    const { elements } = parse('tte');
    elements[0].barAfter = single;
    elements[1].barAfter = sub();
    const workspace = new Workspace();
    const { staff, pageSetup } = workspace.score;
    pageSetup.barHeight = BarHeight.Half;
    applyStaffBarSlots(staff, pageSetup);
    workspace.commandService.execute(
      factory.create('add-to-collection', {
        collection: staff.elements,
        elements,
        insertAtIndex: 0,
      }),
    );
    // The full-height bar stops before the neume; the other goes above it.
    expect(draw(staff)).toBe("tt|'e");
  });

  it('selects the neume when a new height moves the selected bar above it', () => {
    for (const [before, after] of [
      ['x|e', 'x^e'],
      ['|e', '^e'],
    ]) {
      const workspace = new Workspace();
      const { staff, pageSetup } = workspace.score;
      Object.assign(staff, parse(before));
      pageSetup.barHeight = BarHeight.Full;
      applyStaffBarSlots(staff, pageSetup);
      workspace.selectedBarOwner =
        staff.startBar == null ? staff.elements[0] : staff;
      updatePageSetup(workspace, { barHeight: BarHeight.Half }, 'page');
      expect(draw(staff)).toBe(after);
      expect(workspace.selectedBarOwner).toBeNull();
      expect(workspace.selectedElement).toBe(staff.elements.at(-1));
    }
  });
});

describe('switchBarRole', () => {
  it('switches between measure edge and subdivision', () => {
    const list = parse('|x|');
    for (const index of [-1, 0]) {
      applyBarChanges(switchBarRole(list, { index, position: 'after' }));
    }
    expect(draw(list)).toBe(':x:');
    applyBarChanges(switchBarRole(list, { index: 0, position: 'after' }));
    expect(draw(list)).toBe(':x|');
  });
});

describe('groupAsMeasure', () => {
  it('puts measure edges at both ends, keeping and promoting existing bars', () => {
    const elements = [note(), note(), note(), note()];
    elements[0].barAfter = sub();

    applyBarChanges(groupAsMeasure(listOf(elements), 1, 2, BarHeight.Full));

    expect(bars(elements).map(([after]) => after)).toEqual([
      MeasureEdge,
      null,
      MeasureEdge,
      null,
    ]);
  });

  it('needs no bar at the start of the staff', () => {
    const elements = [note(), note()];

    expect(groupAsMeasure(listOf(elements), 0, 1, BarHeight.Full)).toHaveLength(
      1,
    );
  });
});

describe('getBarChangesForRemoval', () => {
  function remove(elements: ScoreElement[], ...indexes: number[]) {
    const removed = new Set(indexes.map((index) => elements[index]));
    applyBarChanges(getBarChangesForRemoval(listOf(elements), removed));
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

describe('getBarChangesForRemoval at the start of the staff', () => {
  it.each([
    // Deleting the first measure takes the bar that closed it along.
    ['xx|x', [0, 1], 'x'],
    ['tx|x', [0, 1], 'x'],
    // Elements without neumes closed no measure.
    ['t|x', [0], '|x'],
    ['M|x', [0], '|x'],
    // A start bar stays, or merges with the bar after the measure.
    ['|xx', [0], '|x'],
    [':x|x', [0], '|x'],
  ])('%s without %j is %s', (before, indexes, expected) => {
    const list = parse(before);
    const removed = new Set(indexes.map((index) => list.elements[index]));
    applyBarChanges(getBarChangesForRemoval(list, removed));
    list.elements = list.elements.filter((element) => !removed.has(element));
    expect(draw(list)).toBe(expected);
  });
});

describe('getBarChangesForNeumeChange', () => {
  it('turns a bar above the first neume into the start bar', () => {
    const list = parse('^e');
    const [element] = list.elements as NoteElement[];

    applyBarChanges(
      getBarChangesForNeumeChange(list, element, QuantitativeNeume.Ison),
    );

    expect(element.barInside).toBeNull();
    expect(list.startBar).toEqual(edge());
  });

  it('turns a bar inside into a bar before a neume without a split point', () => {
    const elements = [note(), split()];
    (elements[1] as NoteElement).barInside = sub();

    applyBarChanges(
      getBarChangesForNeumeChange(
        listOf(elements),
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
        listOf([element]),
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
      getBarChangesForReplacement(listOf(elements), elements[1], replacement),
    );

    expect(elements[0].barAfter).toEqual(sub());
  });
});

describe('element bars', () => {
  it('clones bars without sharing them', () => {
    const original = note(QuantitativeNeume.Hyporoe);
    original.barAfter = edge({ glyph: MeasureBar.MeasureBarTop });
    original.barInside = createBar(Subdivision, {
      glyph: MeasureBar.MeasureBarShortTheseos,
    });

    const clone = original.clone();

    expect(clone.barAfter).toEqual(original.barAfter);
    expect(clone.barAfter).not.toBe(original.barAfter);
    expect(clone.barInside).toEqual(original.barInside);
    expect(clone.barInside).not.toBe(original.barInside);
  });

  it('keeps the bar after a position when an element replaces another', () => {
    const original = note();
    original.barAfter = edge({ glyph: MeasureBar.MeasureBarTop });
    const replacement = new MartyriaElement();

    replacement.copyBreakStateFrom(original);

    expect(replacement.barAfter).toEqual(original.barAfter);
  });
});

describe('visibleBar', () => {
  // Layout records the raw bar; the editor reads it through reactive state.
  it('hides a hidden bar read through reactive state', () => {
    const bar = createBar(BarRole.MeasureEdge, { startsMeasure: true });
    recordHiddenBar(bar, true);
    expect(visibleBar(reactive(bar))).toBeNull();
    recordHiddenBar(bar, false);
    expect(visibleBar(reactive(bar))).toEqual(bar);
  });
});
