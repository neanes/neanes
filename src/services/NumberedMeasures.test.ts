import { describe, expect, it } from 'vitest';
import { reactive, toRaw } from 'vue';

import {
  BarHeight,
  BarRole,
  BarStylePreset,
  barTypesAreChosen,
  BarUnbarredStretch,
  createBar,
} from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import { MartyriaElement, ModeKeyElement, NoteElement } from '@/models/Element';
import {
  MeasureBar,
  MeasureNumber,
  QuantitativeNeume,
  TimeNeume,
} from '@/models/Neumes';
import { Workspace } from '@/models/Workspace';
import { updatePageSetup } from '@/services/documents/pageSetup';

import { getBarStop } from './BarEditing';
import type { BeatBoundary } from './BeatCounting';
import { createNumberedMeasureCommands } from './elementEditing';
import { getRemovalChanges } from './elementRemoval';
import { CommandFactory } from './history/CommandService';
import { applyStaffBarFields, getLastBarAnalysis } from './LegacyBars';
import { findMeasureAtElement } from './MeasureFeedback';
import { getCountedNumberToggle } from './MeasureNumbers';
import type { NumberedMeasureEdit } from './NumberedMeasures';
import {
  canFitBar,
  canFitNumber,
  closesNumberedMeasure,
  deleteNumberedBar,
  dropOpenPendingMeasures,
  fitNumberedMeasure,
  toggleNumberedMeasure,
} from './NumberedMeasures';
import { SaveService } from './SaveService';

(globalThis as { APP_VERSION?: string }).APP_VERSION = 'test';

const after = (index: number): BeatBoundary => ({ index, position: 'after' });

interface Spec {
  neume?: QuantitativeNeume;
  klasma?: boolean;
  bar?: boolean;
  number?: MeasureNumber;
}

function n({ neume, klasma, bar, number }: Spec = {}) {
  const note = new NoteElement();
  note.quantitativeNeume = neume ?? QuantitativeNeume.Ison;
  note.timeNeume = klasma ? TimeNeume.Klasma_Top : null;
  note.barAfter = bar ? createBar(BarRole.MeasureEdge) : null;
  note.measureNumber = number ?? null;
  return note;
}

const isons = (count: number) => Array.from({ length: count }, () => n());

/** A document in the Simonos Petras style, with edits as the editor does them. */
function document(elements: ScoreElement[]) {
  const workspace = reactive(new Workspace()) as Workspace;
  const { staff, pageSetup } = workspace.score;
  pageSetup.barStylePreset = BarStylePreset.SimonosPetras;
  pageSetup.barUnbarredStretch = BarUnbarredStretch.Unmarked;
  pageSetup.barHeight = BarHeight.Full;
  staff.elements.splice(0, staff.elements.length, ...elements);
  const raw = () => toRaw(toRaw(staff).elements);
  const layout = () => {
    raw().forEach((element, index) => (element.index = index));
    applyStaffBarFields(toRaw(staff), toRaw(pageSetup));
  };
  layout();
  const analysis = () => getLastBarAnalysis(raw())!;
  const apply = (edit: NumberedMeasureEdit) => {
    workspace.commandService.executeAsBatch(
      createNumberedMeasureCommands(edit),
    );
    layout();
  };
  return {
    workspace,
    staff,
    layout,
    analysis,
    apply,
    toggle: (first: number, last: number) =>
      apply(toggleNumberedMeasure(staff, analysis(), first, last)),
    remove: (position: BeatBoundary) =>
      apply(deleteNumberedBar(staff, analysis(), position)),
    fit: (change: 'bar' | 'number') =>
      apply(
        fitNumberedMeasure(
          staff,
          analysis(),
          analysis().derivation.measures[0],
          change,
        ),
      ),
    closes: (position: BeatBoundary) =>
      closesNumberedMeasure(staff, analysis(), position),
    update: (index: number, newValues: Partial<NoteElement>) => {
      workspace.commandService.execute(
        new CommandFactory<NoteElement>().create('update-properties', {
          target: staff.elements[index] as NoteElement,
          newValues,
        }),
      );
      layout();
    },
    undo: () => {
      workspace.commandService.undo();
      layout();
    },
    /** Numbers ("3", or "?" while waiting) and drawn bars, e.g. "3x x x|". */
    text: () =>
      (raw() as NoteElement[])
        .map((note) => {
          const number =
            note.measureNumber ?? (note.measureNumberPending ? '?' : '');
          const bar = getBarStop(note);
          return `${number}x${note.barAfter != null ? '|' : bar != null ? "'" : ''}`;
        })
        .join(' '),
  };
}

describe('measures at a mode key', () => {
  it('gives an upbeat after it only a bar', () => {
    const score = document([...isons(2), new ModeKeyElement(), ...isons(5)]);
    score.toggle(3, 3);
    expect(score.text()).toBe('x x x x| x x x x');
    expect(score.analysis().derivation.measures).toMatchObject([
      { start: after(2), end: after(3), beats: 1, warnings: [] },
    ]);
  });

  it('ends a numbered measure there', () => {
    const elements = [n({ number: MeasureNumber.Four }), n()];
    const score = document([...elements, new ModeKeyElement(), ...isons(4)]);
    expect(score.analysis().derivation.measures).toMatchObject([
      { start: after(-1), end: after(1), beats: 2 },
    ]);
  });
});

describe('toggleNumberedMeasure', () => {
  it('numbers the selected neumes by their beats, and undoes it', () => {
    const score = document([n(), n({ klasma: true }), n(), n()]);

    score.toggle(1, 2);
    expect(score.text()).toBe("x Threex x' x");

    score.toggle(1, 2);
    expect(score.text()).toBe('x x x x');
    score.undo();
    score.undo();
    expect(score.text()).toBe('x x x x');
  });

  it('replaces the measures it overlaps', () => {
    const score = document(isons(8));
    score.toggle(1, 3);
    score.toggle(4, 6);
    expect(score.text()).toBe("x Threex x x' Threex x x' x");

    score.toggle(3, 4);
    expect(score.text()).toBe("x x x Twox x' x x x");
    score.undo();
    expect(score.text()).toBe("x Threex x x' Threex x x' x");
  });

  it('counts a neume that ends the last beat inside it', () => {
    const elements = [
      n(),
      n(),
      n({ neume: QuantitativeNeume.RunningElaphron }),
      n(),
    ];
    const score = document(elements);

    // The second ison is half a beat next to the running elaphron.
    score.toggle(0, 1);
    expect(elements[0].measureNumber).toBe(MeasureNumber.Two);
    expect(elements[2].closingBarInside).not.toBeNull();
    expect(score.closes({ index: 2, position: 'inside' })).toBe(true);

    score.remove({ index: 2, position: 'inside' });
    expect(elements[0].measureNumber).toBeNull();
    expect(elements[2].closingBarInside).toBeNull();
  });

  it('keeps a bar and waits when the beats allow no number', () => {
    const score = document(isons(12));
    score.toggle(1, 9);

    expect(score.text()).toBe('x ?x x x x x x x x x| x x');
    expect(score.analysis().derivation.measures[0].warnings).toEqual([
      'noNumber',
    ]);

    score.toggle(1, 9);
    expect(score.text()).toBe(Array(12).fill('x').join(' '));
  });

  it('gives only a bar to an upbeat', () => {
    const score = document(isons(4));

    score.toggle(0, 0);
    expect(score.text()).toBe('x| x x x');
    score.toggle(0, 0);
    expect(score.text()).toBe('x x x x');
  });

  it('includes a martyria among the neumes', () => {
    const score = document([n(), new MartyriaElement(), n(), n()]);

    score.toggle(0, 2);

    expect(score.analysis().derivation.measures).toMatchObject([
      { end: after(2), beats: 2, expectedBeats: 2 },
    ]);
  });
});

describe('a selected bar that closes a numbered measure', () => {
  it('gives way to the next neume when its number goes', () => {
    const score = document([n({ number: MeasureNumber.Three }), ...isons(5)]);
    const { workspace, staff } = score;
    workspace.selectedBarOwner = staff.elements[2];
    workspace.reselectMovedBar();
    expect(workspace.selectedBarOwner).toBe(staff.elements[2]);

    score.update(0, { measureNumber: null });
    workspace.reselectMovedBar();
    expect(workspace.selectedBarOwner).toBeNull();
    expect(workspace.selectedElement).toBe(staff.elements[3]);
  });
});

describe('a measure that waits for its number', () => {
  it('gets it in the undo step that makes the beats whole', () => {
    const score = document(isons(12));
    score.toggle(1, 9);

    score.workspace.commandService.execute(
      new CommandFactory<ScoreElement>().create('remove-from-collection', {
        collection: score.staff.elements,
        element: score.staff.elements[4],
      }),
    );
    score.layout();
    expect(score.text()).toBe("x Eightx x x x x x x x' x x");

    score.undo();
    expect(score.text()).toBe('x ?x x x x x x x x x| x x');
  });

  it('is saved and loaded', () => {
    const score = document(isons(12));
    score.toggle(1, 9);

    const loaded = SaveService.LoadScoreFromJson(
      JSON.parse(
        JSON.stringify(SaveService.SaveScoreToJson(score.workspace.score)),
      ),
    );

    const notes = loaded.staff.elements as NoteElement[];
    expect(notes[1].measureNumberPending).toBe(true);
    expect(notes[2].measureNumberPending).toBe(false);
    expect(notes[9].barAfter).not.toBeNull();
  });

  it('stops waiting when a number is put on it and removed in Karas', () => {
    const score = document(isons(12));
    score.toggle(1, 9);
    const { pageSetup } = score.workspace.score;
    const setStretch = (
      barStylePreset: BarStylePreset,
      barUnbarredStretch: BarUnbarredStretch,
    ) => {
      updatePageSetup(
        score.workspace,
        { barStylePreset, barUnbarredStretch },
        'page',
      );
      score.layout();
    };
    setStretch(BarStylePreset.Karas, BarUnbarredStretch.Measure);
    for (const expected of [MeasureNumber.Two, null]) {
      const { derivation } = score.analysis();
      const note = score.staff.elements[1] as NoteElement;
      score.apply({
        bars: [],
        numbers: getCountedNumberToggle(
          toRaw(score.staff.elements),
          findMeasureAtElement(derivation.measures, 1),
          note,
          pageSetup,
          MeasureNumber.Two,
        ),
      });
      expect(note.measureNumber).toBe(expected);
      expect(note.measureNumberPending).toBe(false);
    }

    setStretch(BarStylePreset.SimonosPetras, BarUnbarredStretch.Unmarked);
    expect(score.text()).not.toMatch(/\?/);
  });

  it('is dropped from pasted neumes without its bar', () => {
    const [first, second, third] = [n(), n({ bar: true }), n()];
    first.measureNumberPending = true;
    third.measureNumberPending = true;

    dropOpenPendingMeasures([first, second, third]);

    expect(first.measureNumberPending).toBe(true);
    expect(third.measureNumberPending).toBe(false);
  });
});

describe('the bar that closes a numbered measure', () => {
  it('follows the beats', () => {
    const score = document([n({ number: MeasureNumber.Three }), ...isons(4)]);
    expect(score.text()).toBe("Threex x x' x x");

    score.update(1, { timeNeume: TimeNeume.Klasma_Top });
    expect(score.text()).toBe("Threex x' x x x");
  });

  it('keeps its identity from pass to pass, so it stays selected', () => {
    const elements = [n({ number: MeasureNumber.Two }), ...isons(3)];
    const score = document(elements);
    const bar = getBarStop(elements[1]);

    score.update(3, { timeNeume: TimeNeume.Klasma_Top });

    expect(bar).not.toBeNull();
    expect(getBarStop(elements[1])).toBe(bar);
  });

  it('takes the number with it when it is deleted', () => {
    const score = document([n({ number: MeasureNumber.Two }), ...isons(3)]);
    expect(score.closes(after(0))).toBe(false);
    expect(score.closes(after(1))).toBe(true);

    score.remove(after(1));
    expect(score.text()).toBe('x x x x');
  });

  it('is also removed when it is stored, with the number', () => {
    const score = document([
      n({ number: MeasureNumber.Two }),
      n({ bar: true }),
      n(),
    ]);

    score.remove(after(1));
    expect(score.text()).toBe('x x x');
  });
});

describe('a bar that does not agree with the number', () => {
  const early = () =>
    document([
      n({ number: MeasureNumber.Four }),
      n(),
      n({ bar: true }),
      ...isons(3),
    ]);

  it('goes alone when it is deleted', () => {
    const score = early();
    score.remove(after(2));
    expect(score.text()).toBe("Fourx x x x' x x");
  });

  it('can give way to the number, or the number to it', () => {
    const score = early();
    const [measure] = score.analysis().derivation.measures;
    expect([canFitBar(measure), canFitNumber(measure)]).toEqual([true, true]);

    score.fit('bar');
    expect(score.text()).toBe("Fourx x x x' x x");
    score.undo();
    score.fit('number');
    expect(score.text()).toBe("Threex x x' x x x");
  });
});

describe('changing the bar style', () => {
  it('stores the bars that closed numbered measures, in one undo step', () => {
    const elements = [n(), n({ number: MeasureNumber.Two }), ...isons(3)];
    const score = document(elements);
    const { workspace } = score;

    updatePageSetup(
      workspace,
      {
        barStylePreset: BarStylePreset.Karas,
        barUnbarredStretch: BarUnbarredStretch.Measure,
      },
      'page',
    );
    score.layout();
    expect(elements[2].barAfter?.role).toBe(BarRole.MeasureEdge);
    expect(elements[2].closingBarAfter).toBeNull();

    score.undo();
    expect(elements[2].barAfter).toBeNull();
    expect(elements[2].closingBarAfter).not.toBeNull();
  });

  it('keeps a double bar double in Bars Only', () => {
    const elements = [n({ number: MeasureNumber.Four }), ...isons(5)];
    elements[1].barAfter = createBar(BarRole.Subdivision);
    const { workspace } = document(elements);

    updatePageSetup(workspace, { barStylePreset: BarStylePreset.None }, 'page');

    expect(barTypesAreChosen(workspace.score.pageSetup.barStylePreset)).toBe(
      true,
    );
    expect(elements[3].barAfter?.glyph).toBe(MeasureBar.MeasureBarDouble);
  });

  it('removes hidden numbers that the new style would draw', () => {
    const elements = [n({ number: MeasureNumber.Two }), ...isons(3)];
    const score = document(elements);
    const { workspace } = score;

    updatePageSetup(workspace, { barPrintBeatNumbers: false }, 'page');
    score.layout();
    expect(elements[0].measureNumber).toBe(MeasureNumber.Two);
    expect(elements[0].drawnMeasureNumber).toBeNull();
    expect(elements[1].closingBarAfter).not.toBeNull();

    updatePageSetup(workspace, { barStylePreset: BarStylePreset.None }, 'page');
    expect(elements[0].measureNumber).toBeNull();
    expect(elements[1].barAfter).not.toBeNull();

    score.undo();
    expect(elements[0].measureNumber).toBe(MeasureNumber.Two);
    expect(elements[1].barAfter).toBeNull();
  });

  const toKaras = (workspace: Workspace) =>
    updatePageSetup(
      workspace,
      {
        barStylePreset: BarStylePreset.Karas,
        barUnbarredStretch: BarUnbarredStretch.Measure,
      },
      'page',
    );

  it('stores a bar at the start of a numbered measure in Karas', () => {
    const elements = [
      ...isons(2),
      n({ number: MeasureNumber.Three }),
      ...isons(4),
    ];
    const score = document(elements);

    toKaras(score.workspace);
    score.layout();
    expect(score.text()).toBe('x x| Threex x x| x x');
    expect(
      score.analysis().derivation.measures.map(({ beats }) => beats),
    ).toEqual([2, 3, 2]);

    score.undo();
    expect(score.text()).toBe("x x Threex x x' x x");
  });

  it('stores one bar between two numbered measures, and none at the start of a section', () => {
    const three = () => [n({ number: MeasureNumber.Three }), ...isons(2)];
    const score = document([
      new MartyriaElement(),
      ...three(),
      ...three(),
      new ModeKeyElement(),
      ...three(),
      n(),
    ]);

    toKaras(score.workspace);
    score.layout();
    expect(score.text()).toBe('x Threex x x| Threex x x| x Threex x x| x');
  });

  it('stores no start bars in Bars Only', () => {
    const score = document([
      n(),
      n({ number: MeasureNumber.Three }),
      ...isons(3),
    ]);
    updatePageSetup(
      score.workspace,
      { barStylePreset: BarStylePreset.None },
      'page',
    );
    score.layout();
    expect(score.text()).toBe('x Threex x x| x');
  });
});

describe('removing a whole numbered measure', () => {
  const removedBars = (elements: ScoreElement[], from: number, to: number) => {
    const { staff } = document(elements);
    return getRemovalChanges(
      staff,
      staff.elements.slice(from, to),
      staffStyle(),
    ).bars;
  };
  const staffStyle = () => document([]).workspace.score.pageSetup;
  const pending = () => {
    const note = n();
    note.measureNumberPending = true;
    return note;
  };

  it('takes the bar of a measure that waits for a number', () => {
    const elements = [...isons(2), pending(), n(), n({ bar: true }), n()];
    expect(removedBars(elements, 2, 5)).toEqual([]);
  });

  it('takes the bar of a measure whose number does not fit it', () => {
    const elements = [
      n(),
      n({ number: MeasureNumber.Four }),
      n({ bar: true }),
      n(),
    ];
    expect(removedBars(elements, 1, 3)).toEqual([]);
  });

  it('keeps the bar when part of the measure stays', () => {
    const elements = [n(), pending(), n(), n({ bar: true }), n()];
    expect(removedBars(elements, 2, 4)).toHaveLength(1);
  });

  it('keeps a bar that the measure ended before', () => {
    const elements = [
      n(),
      n({ number: MeasureNumber.Two }),
      n(),
      n(),
      n({ bar: true }),
      n(),
    ];
    expect(removedBars(elements, 1, 5)).toHaveLength(1);
  });
});
