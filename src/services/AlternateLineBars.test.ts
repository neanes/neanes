import { describe, expect, it } from 'vitest';
import { toRaw } from 'vue';

import { BarHeight, BarRole, BarStylePreset } from '@/models/Bar';
import { AlternateLineElement, NoteElement } from '@/models/Element';
import { MeasureBar, MeasureNumber, QuantitativeNeume } from '@/models/Neumes';
import { Workspace } from '@/models/Workspace';

import {
  type BarChange,
  cycleBar,
  cycleBarType,
  toggleBarBefore,
} from './BarEditing';
import {
  applyStaffBarSlots,
  getBarGeneration,
  getLastBarAnalysis,
} from './BarPass';
import { applyBarStylePreset } from './BarStyles';
import { createNumberedMeasureCommands } from './elementEditing';
import { CommandFactory } from './history/CommandService';
import type { NumberedMeasureEdit } from './NumberedMeasures';
import { toggleNumberedMeasure, toggleTypedNumber } from './NumberedMeasures';

const { MeasureEdge, Subdivision } = BarRole;
const { None, Karas, SimonosPetras } = BarStylePreset;

function ison() {
  const note = new NoteElement();
  note.quantitativeNeume = QuantitativeNeume.Ison;
  return note;
}

/** A score with an alternate line, laid out after each edit as in the editor. */
function document(preset: BarStylePreset, count: number) {
  const workspace = new Workspace();
  const { staff, pageSetup } = workspace.score;
  applyBarStylePreset(pageSetup, preset);
  const line = new AlternateLineElement();
  line.elements = Array.from({ length: count }, ison);
  const owner = ison();
  owner.alternateLines = [line];
  staff.elements.splice(0, staff.elements.length, ison(), owner, ison());
  staff.elements.forEach((element, index) => (element.index = index));
  applyStaffBarSlots(staff, pageSetup);

  const affected = new Set<object>();
  workspace.commandService.subscribeChanges((objects) =>
    objects?.forEach((object) => affected.add(toRaw(object))),
  );
  const slots = () =>
    line.elements.map((element) => {
      const note = element as NoteElement;
      return [note.measureBarLeft, note.measureBarRight];
    });
  const layout = () => {
    const generation = getBarGeneration(staff.elements)!;
    applyStaffBarSlots(staff, pageSetup, { generation, objects: affected });
    affected.clear();
    const incremental = slots();
    applyStaffBarSlots(staff, pageSetup);
    expect(slots()).toEqual(incremental);
  };
  const apply = (edit: NumberedMeasureEdit) => {
    workspace.commandService.executeAsBatch(
      createNumberedMeasureCommands(edit),
    );
    layout();
  };
  return {
    line,
    slots,
    last: () => line.elements.at(-1) as NoteElement,
    analysis: () => getLastBarAnalysis(line.elements)!,
    apply,
    applyBars: (bars: BarChange[]) => apply({ bars, numbers: [] }),
    type: () => {
      workspace.commandService.execute(
        new CommandFactory<NoteElement>().create('add-to-collection', {
          collection: line.elements as NoteElement[],
          elements: [ison()],
        }),
      );
      layout();
    },
    undo: () => {
      workspace.commandService.undo();
      layout();
    },
  };
}

describe('bars on an alternate line', () => {
  it('cycle through before, after and none in Bars Only', () => {
    const type = MeasureBar.MeasureBarDouble;
    const { line, slots, last, applyBars, undo } = document(None, 1);
    const press = () => applyBars(cycleBarType(line, last(), type));

    press();
    expect(line.startBar?.glyph).toBe(type);
    expect(slots()).toEqual([[type, null]]);
    press();
    expect(slots()).toEqual([[null, type]]);
    press();
    expect(slots()).toEqual([[null, null]]);
    undo();
    expect(slots()).toEqual([[null, type]]);
  });

  it('go after or before the last neume in Karas, and stay as it grows', () => {
    const score = document(Karas, 2);
    const { line, last, applyBars } = score;
    applyBars(toggleBarBefore(line, last(), MeasureEdge, BarHeight.Half));
    expect(line.elements[0].barAfter?.role).toBe(MeasureEdge);
    applyBars(cycleBar(line, last(), Subdivision, BarHeight.Half));
    const bar = line.elements[1].barAfter;
    expect(bar?.role).toBe(Subdivision);

    score.type();
    expect(line.elements[1].barAfter).toBe(bar);
    expect(score.slots().flat()).toContain(MeasureBar.MeasureBarShortTheseos);
  });

  it('make and remove a measure in Simonos Petras', () => {
    const { line, slots, analysis, apply } = document(SimonosPetras, 2);
    const press = () => apply(toggleNumberedMeasure(line, analysis(), 1, 1));
    press();
    expect(line.elements[0].barAfter?.startsMeasure).toBe(true);
    expect(slots()[1][1]).toBe(MeasureBar.MeasureBarRight);
    press();
    expect(
      slots()
        .flat()
        .every((bar) => bar === null),
    ).toBe(true);
  });

  it('close a numbered measure in Simonos Petras once its beats are there', () => {
    const score = document(SimonosPetras, 1);
    const { line, last, analysis, apply } = score;
    apply(toggleTypedNumber(line, analysis(), last(), MeasureNumber.Three));
    score.type();
    expect(line.elements[1].barAfter).toBeNull();
    score.type();
    expect(line.elements[2].barAfter?.role).toBe(MeasureEdge);
    expect(score.slots()[2][1]).toBe(MeasureBar.MeasureBarRight);
  });
});
