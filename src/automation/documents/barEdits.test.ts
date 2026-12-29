import { describe, expect, it } from 'vitest';
import { reactive } from 'vue';
import { z } from 'zod';

import { elementEditBatchSchema } from '@/automation/contracts/elementEditSchema';
import {
  elementPageShape,
  elementQueryShape,
} from '@/automation/contracts/elementSchemas';
import { elementSearchShape } from '@/automation/contracts/elementSearchSchema';
import type { Bar } from '@/models/Bar';
import {
  BarAutomaticNumbers,
  BarRole,
  BarStylePreset,
  createBar,
  measureNumberBeats,
} from '@/models/Bar';
import type { NoteElement } from '@/models/Element';
import { COUNTED_NUMBER, MeasureBar, MeasureNumber } from '@/models/Neumes';
import { Workspace } from '@/models/Workspace';
import { applyBarStylePreset } from '@/services/BarStyles';

import { ElementDiscovery } from './elementDiscovery';
import { applyElementEdits, planElementEdits } from './elementEdits';

(globalThis as { APP_VERSION?: string }).APP_VERSION = 'test';

function document(neumes: string[]) {
  const workspace = reactive(new Workspace()) as Workspace;
  const discovery = new ElementDiscovery();
  const edit = (input: unknown) => {
    const plan = planElementEdits(
      workspace,
      discovery,
      elementEditBatchSchema.parse(input),
      [],
      new Map(),
    );
    applyElementEdits(workspace, plan);
    return plan;
  };
  workspace.score.staff.elements.splice(0);
  edit([
    {
      action: 'insert',
      elements: neumes.map((quantitativeNeume) => ({
        elementType: 'Note',
        properties: { quantitativeNeume },
      })),
    },
  ]);
  const notes = () => workspace.score.staff.elements as NoteElement[];
  const ref = (index: number) => discovery.reference(notes()[index]);
  const update = (index: number, properties: object, reset: string[] = []) =>
    edit([
      {
        action: 'update',
        elementRef: ref(index),
        elementType: 'Note',
        properties,
        reset,
      },
    ]);
  return { workspace, discovery, edit, notes, ref, update };
}

function elementPageStartBar(
  discovery: ElementDiscovery,
  workspace: Workspace,
  collection: object,
) {
  const page = discovery.read(
    workspace.score,
    z.strictObject(elementQueryShape).parse({ collection }),
  );
  return z.strictObject(elementPageShape).parse(page).startBar;
}

// The bars that the edits here add in Bars Only.
const { MeasureBarTop, MeasureBarShortTheseos } = MeasureBar;
const single = (overrides: Partial<Bar> = {}) =>
  createBar(BarRole.MeasureEdge, { glyph: MeasureBarTop, ...overrides });
const theseos = (overrides: Partial<Bar> = {}) =>
  createBar(BarRole.Subdivision, {
    glyph: MeasureBarShortTheseos,
    ...overrides,
  });
const singleAfter = {
  barAfterRole: 'MeasureEdge',
  barAfterGlyph: 'MeasureBarTop',
};
const singleInside = {
  barInsideRole: 'MeasureEdge',
  barInsideGlyph: 'MeasureBarTop',
};

describe('MCP bar edits', () => {
  it('sets, changes and removes a bar after a note', () => {
    const { notes, update } = document(['Ison', 'Oligon']);

    update(0, { ...singleAfter, barAfterOffsetX: 0.5 });
    expect(notes()[0].barAfter).toEqual(single({ offsetX: 0.5 }));

    // A new role keeps the offsets.
    update(0, {
      barAfterRole: 'Subdivision',
      barAfterGlyph: 'MeasureBarShortTheseos',
    });
    expect(notes()[0].barAfter).toEqual(theseos({ offsetX: 0.5 }));

    update(0, {}, ['barAfterOffsetX']);
    expect(notes()[0].barAfter).toEqual(theseos());

    update(0, { barAfterRole: null });
    expect(notes()[0].barAfter).toBeNull();
  });

  it('needs a glyph for each bar in Bars Only, which has no default', () => {
    const { edit, notes, update, workspace } = document(['Ison', 'Oligon']);
    const error = /a bar needs (barAfterG|g)lyph when barStylePreset is None/;

    expect(() => update(0, { barAfterRole: 'MeasureEdge' })).toThrow(error);
    expect(() =>
      edit([{ action: 'set_start_bar', bar: { role: 'MeasureEdge' } }]),
    ).toThrow(error);
    update(0, singleAfter);
    expect(() => update(0, { barAfterGlyph: null })).toThrow(error);
    expect(() => update(0, { barAfterRole: 'Subdivision' })).toThrow(error);
    expect(notes()[0].barAfter).toEqual(single());

    applyBarStylePreset(workspace.score.pageSetup, BarStylePreset.Karas);
    update(1, { barAfterRole: 'MeasureEdge' });
    expect(notes()[1].barAfter).toEqual(createBar(BarRole.MeasureEdge));
  });

  it('marks a measure, and keeps what is left of it', () => {
    const { workspace, notes, update, edit, ref } = document(
      Array<string>(4).fill('Ison'),
    );
    workspace.score.pageSetup.barStylePreset = BarStylePreset.SimonosPetras;
    const start = createBar(BarRole.MeasureEdge, { startsMeasure: true });

    update(0, { barAfterRole: 'MeasureEdge', barAfterStartsMeasure: true });
    update(2, { barAfterRole: 'MeasureEdge' });
    expect(notes()[0].barAfter).toEqual(start);

    edit([{ action: 'remove', elementRef: ref(1) }]);
    expect(notes().map(({ barAfter }) => barAfter)).toEqual([
      start,
      createBar(BarRole.MeasureEdge),
      null,
    ]);
    edit([{ action: 'remove', elementRef: ref(1) }]);
    expect(notes().map(({ barAfter }) => barAfter)).toEqual([null, null]);
  });

  it('rejects new subdivisions in Simonos Petras', () => {
    const { edit, notes, update, workspace } = document(['RunningElaphron']);
    const { pageSetup, staff } = workspace.score;
    applyBarStylePreset(pageSetup, BarStylePreset.SimonosPetras);

    const error =
      'Subdivision bars require Bars Only or a style where every stretch between bars is a measure.';
    expect(() => update(0, { barAfterRole: 'Subdivision' })).toThrow(error);
    expect(() => update(0, { barInsideRole: 'Subdivision' })).toThrow(error);
    expect(() =>
      edit([{ action: 'set_start_bar', bar: { role: 'Subdivision' } }]),
    ).toThrow(error);
    expect(notes()[0].barAfter).toBeNull();
    expect(notes()[0].barInside).toBeNull();
    expect(staff.startBar).toBeNull();
  });

  it('sets the bar before the first element', () => {
    const { discovery, edit, workspace } = document(['Ison', 'Oligon']);
    const { staff } = workspace.score;
    const set = (bar: object | null, collection?: object) =>
      edit([{ action: 'set_start_bar', bar, collection }]);
    const read = (collection: object) =>
      elementPageStartBar(discovery, workspace, collection);

    set({
      role: 'Subdivision',
      glyph: 'MeasureBarShortTheseos',
      offsetX: 1,
    });
    expect(staff.startBar).toEqual(theseos({ offsetX: 1 }));
    expect(read({ kind: 'staff' })).toEqual(staff.startBar);
    set({ role: 'MeasureEdge', glyph: 'MeasureBarDouble' });
    expect(staff.startBar!.glyph).toBe(MeasureBar.MeasureBarDouble);
    expect(() =>
      set({ role: 'MeasureEdge', glyph: 'MeasureBarTheseos' }),
    ).toThrow('needs role Subdivision');
    set(null);
    expect(staff.startBar).toBeNull();
    expect(read({ kind: 'staff' })).toBeUndefined();

    // Inserting at the start keeps it before the same neume.
    set({ role: 'MeasureEdge', glyph: 'MeasureBarTop' });
    edit([
      { action: 'insert', index: 0, elements: [{ elementType: 'TextBox' }] },
    ]);
    expect(staff.startBar).toBeNull();
    expect(staff.elements[0].barAfter).toEqual(single());
    expect(() => set({ role: 'MeasureEdge', glyph: 'MeasureBarTop' })).toThrow(
      'INVALID_ELEMENT_EDIT',
    );
    expect(() =>
      set(
        { role: 'MeasureEdge', glyph: 'MeasureBarTop' },
        { kind: 'headers', variant: 'default' },
      ),
    ).toThrow('INVALID_ELEMENT_COLLECTION');
    workspace.commandService.undo();
    expect(staff.startBar).toEqual(single());
  });

  it('sets the start bar of an alternate line', () => {
    const { discovery, edit, notes, ref, workspace } = document(['Ison']);
    edit([
      {
        action: 'insert',
        collection: {
          kind: 'children',
          parentRef: ref(0),
          collection: 'alternateLines',
        },
        elements: [{ elementType: 'AlternateLine', clientId: 'line' }],
      },
      {
        action: 'insert',
        collection: {
          kind: 'children',
          parentRef: '@line',
          collection: 'elements',
        },
        elements: [{ elementType: 'Note' }],
      },
      {
        action: 'set_start_bar',
        collection: {
          kind: 'children',
          parentRef: '@line',
          collection: 'elements',
        },
        bar: { role: 'MeasureEdge', glyph: 'MeasureBarTop' },
      },
    ]);

    const [line] = notes()[0].alternateLines;
    expect(line.startBar).toEqual(single());
    const collection = {
      kind: 'children',
      parentRef: discovery.reference(line),
      collection: 'elements',
    };
    expect(elementPageStartBar(discovery, workspace, collection)).toEqual(
      line.startBar,
    );
    edit([{ action: 'set_start_bar', collection, bar: null }]);
    expect(line.startBar).toBeNull();
  });

  it('puts a half-height bar above a neume with a split point', () => {
    const { notes, update } = document(['Ison', 'RunningElaphron']);

    update(0, singleAfter);

    expect(notes()[0].barAfter).toBeNull();
    expect(notes()[1].barInside).toEqual(single());
  });

  it('needs a bar before its other fields', () => {
    const { update } = document(['Ison']);

    expect(() => update(0, { barAfterOffsetX: 1 })).toThrow(
      'INVALID_ELEMENT_EDIT',
    );
  });

  it('sets a glyph that fits the role in Bars Only', () => {
    const { discovery, update, workspace } = document([
      'RunningElaphron',
      'Ison',
    ]);

    update(0, {
      barAfterRole: 'MeasureEdge',
      barAfterGlyph: 'MeasureBarDouble',
      barInsideRole: 'Subdivision',
      barInsideGlyph: 'MeasureBarTheseos',
    });

    const read = discovery.find(
      workspace.score,
      z.strictObject(elementSearchShape).parse({
        properties: ['barAfterGlyph', 'barInsideGlyph'],
      }),
    );
    expect(read.elements[0].properties).toEqual({
      barAfterGlyph: 'MeasureBarDouble',
      barInsideGlyph: 'MeasureBarTheseos',
    });

    expect(() => update(0, { barAfterGlyph: 'MeasureBarTheseos' })).toThrow(
      'needs barAfterRole Subdivision',
    );
    expect(() => update(0, { barInsideGlyph: 'MeasureBarDouble' })).toThrow(
      'needs barInsideRole MeasureEdge',
    );
    expect(() => update(0, { barAfterGlyph: 'MeasureBarTopAbove' })).toThrow();
    expect(() => update(1, { barAfterGlyph: 'MeasureBarDouble' })).toThrow(
      'needs a bar',
    );
  });

  it('only clears a glyph in the other styles', () => {
    const { notes, update, workspace } = document(['RunningElaphron', 'Ison']);
    workspace.score.pageSetup.barStylePreset = BarStylePreset.SimonosPetras;
    const double = createBar(BarRole.MeasureEdge, {
      glyph: MeasureBar.MeasureBarDouble,
    });
    notes()[0].barAfter = double;
    notes()[0].barInside = double;

    expect(() => update(0, { barAfterGlyph: 'MeasureBarRight' })).toThrow(
      'only when barStylePreset is None',
    );
    expect(notes()[0].barAfter).toEqual(double);

    update(0, { barAfterGlyph: null }, ['barInsideGlyph']);
    expect(notes()[0].barAfter).toEqual(createBar(BarRole.MeasureEdge));
    expect(notes()[0].barInside).toEqual(createBar(BarRole.MeasureEdge));
  });

  it('puts a bar inside a neume only at a split point', () => {
    const { notes, update } = document(['RunningElaphron', 'Ison']);

    update(0, singleInside);
    expect(notes()[0].barInside).toEqual(single());
    expect(() => update(1, singleInside)).toThrow('INVALID_ELEMENT_EDIT');
  });

  it('moves the bar inside a neume before it when the neume changes', () => {
    const { notes, update } = document(['Ison', 'RunningElaphron']);
    update(1, {
      barInsideRole: 'Subdivision',
      barInsideGlyph: 'MeasureBarShortTheseos',
    });

    update(1, { quantitativeNeume: 'Oligon' });

    expect(notes()[1].barInside).toBeNull();
    expect(notes()[0].barAfter).toEqual(theseos());
  });

  it('keeps bars in place when notes are removed', () => {
    const { edit, notes, ref, update } = document([
      'Ison',
      'Oligon',
      'Ison',
      'Oligon',
    ]);
    update(2, singleAfter);

    edit([{ action: 'remove', elementRef: ref(2) }]);
    expect(notes()[1].barAfter).toEqual(single());

    edit([{ action: 'remove_range', start: 0, end: 2 }]);
    expect(notes().map((note) => note.barAfter)).toEqual([null]);
  });

  it('moves a typed measure number to the next note on removal', () => {
    const { workspace, edit, notes, ref, update } = document([
      'Ison',
      'Oligon',
      'Ison',
    ]);
    workspace.score.pageSetup.barStylePreset = BarStylePreset.SimonosPetras;
    update(1, { measureNumber: 'Three', measureNumberOffsetY: -0.2 });

    edit([{ action: 'remove', elementRef: ref(1) }]);

    expect(notes()[1].measureNumber).toBe(MeasureNumber.Three);
    expect(notes()[1].measureNumberOffsetY).toBe(-0.2);
  });

  it.each(Object.values(MeasureNumber))('sets the number %s', (number) => {
    const { workspace, notes, update } = document(Array(14).fill('Ison'));
    workspace.score.pageSetup.barStylePreset = BarStylePreset.SimonosPetras;
    update(0, { measureNumber: number });
    expect(notes()[0].measureNumber).toBe(number);
    expect(
      notes().findIndex((note) => note.barAfter?.role === BarRole.MeasureEdge),
    ).toBe(measureNumberBeats[number] - 1);
  });

  it('stores a number as Counted where numbers are counted', () => {
    const { workspace, notes, update } = document(['Ison', 'Ison']);
    const { pageSetup } = workspace.score;
    expect(() => update(0, { measureNumber: 'Counted' })).toThrow(
      'needs the Karas style',
    );

    pageSetup.barStylePreset = BarStylePreset.Karas;
    update(0, { measureNumber: 'Five' });
    expect(notes()[0].measureNumber).toBe(COUNTED_NUMBER);

    pageSetup.barAutomaticNumbers = BarAutomaticNumbers.OtherThanFour;
    expect(() => update(1, { measureNumber: 'Counted' })).toThrow(
      'Beat numbers are automatic',
    );
    update(0, { measureNumber: null });
    expect(notes()[0].measureNumber).toBeNull();
  });

  it('marks a bar placed on the martyria after it', () => {
    const { discovery, edit, notes, ref, update, workspace } = document([
      'Ison',
    ]);
    edit([{ action: 'insert', elements: [{ elementType: 'Martyria' }] }]);
    update(0, { ...singleAfter, barAfterOnMartyria: true });
    expect(notes()[0].barAfter).toEqual(single({ onMartyria: true }));
    const read = discovery.find(
      workspace.score,
      z
        .strictObject(elementSearchShape)
        .parse({ properties: ['barAfterOnMartyria'] }),
    );
    expect(read.elements[0].properties).toEqual({ barAfterOnMartyria: true });

    update(0, { barAfterOnMartyria: false });
    expect(notes()[0].barAfter).toEqual(single());
    expect(() =>
      update(0, {
        quantitativeNeume: 'Hyporoe',
        ...singleInside,
        barInsideOnMartyria: true,
      }),
    ).toThrow();

    // Without the neume, the martyria starts the score.
    update(0, { barAfterOnMartyria: true });
    edit([{ action: 'remove', elementRef: ref(0) }]);
    expect(workspace.score.staff.startBar?.onMartyria).toBe(true);
    edit([
      {
        action: 'set_start_bar',
        bar: {
          role: 'Subdivision',
          glyph: 'MeasureBarShortTheseos',
          onMartyria: true,
        },
      },
    ]);
    expect(workspace.score.staff.startBar).toEqual(
      theseos({ onMartyria: true }),
    );
  });

  it('keeps the bar inside a replaced neume unless told otherwise', () => {
    const replace = (quantitativeNeume: string, properties: object) => {
      const { edit, notes, ref, update } = document([
        'Ison',
        'RunningElaphron',
      ]);
      update(1, singleInside);
      edit([
        {
          action: 'replace',
          elementRef: ref(1),
          element: {
            elementType: 'Note',
            properties: { quantitativeNeume, ...properties },
          },
        },
      ]);
      return [notes()[0].barAfter, notes()[1].barInside];
    };
    const none = { barInsideRole: null };
    expect(replace('RunningElaphron', {})).toEqual([null, single()]);
    expect(replace('RunningElaphron', none)).toEqual([null, null]);
    expect(replace('Ison', {})).toEqual([single(), null]);
    expect(replace('Ison', none)).toEqual([null, null]);
  });

  it('unmarks the bar on a martyria that a neume replaces', () => {
    const replace = (quantitativeNeume: string, properties: object) => {
      const { edit, notes, ref, update } = document(['Ison']);
      edit([{ action: 'insert', elements: [{ elementType: 'Martyria' }] }]);
      update(0, { ...singleAfter, barAfterOnMartyria: true });
      edit([
        {
          action: 'replace',
          elementRef: ref(1),
          element: {
            elementType: 'Note',
            properties: { quantitativeNeume, ...properties },
          },
        },
      ]);
      return [notes()[0].barAfter, notes()[1].barInside];
    };
    const none = { barInsideRole: null };
    expect(replace('Ison', {})).toEqual([single(), null]);
    expect(replace('Ison', none)).toEqual([single(), null]);
    // The half-height bar settles above the split point.
    expect(replace('RunningElaphron', none)).toEqual([null, single()]);
  });

  it('reads bars as flat properties', () => {
    const { discovery, workspace, update } = document(['Ison']);
    update(0, { ...singleAfter, barAfterOffsetX: 1 });

    const read = discovery.find(
      workspace.score,
      z.strictObject(elementSearchShape).parse({
        properties: ['barAfterRole', 'barAfterOffsetX', 'barAfterGlyph'],
      }),
    );

    expect(read.elements[0].properties).toEqual({
      ...singleAfter,
      barAfterOffsetX: 1,
    });
  });
});
