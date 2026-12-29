import { describe, expect, it } from 'vitest';
import { reactive, toRaw } from 'vue';

import type { Bar } from '@/models/Bar';
import {
  BarHeight,
  BarMeasureSides,
  BarRole,
  BarStylePreset,
  createBar,
} from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import { MartyriaElement, ModeKeyElement, NoteElement } from '@/models/Element';
import {
  GorgonNeume,
  MeasureNumber,
  QuantitativeNeume,
  TimeNeume,
} from '@/models/Neumes';
import { Workspace } from '@/models/Workspace';
import { updatePageSetup } from '@/services/documents/pageSetup';

import { applyBarChanges, getOwnedBar } from './BarEditing';
import { applyStaffBarSlots, getLastBarAnalysis } from './BarPass';
import { getNumberBars } from './BarSettlement';
import type { BeatBoundary } from './BeatCounting';
import { getBeatNumberText } from './BeatNumbers';
import {
  createBarChangeCommands,
  createNumberedMeasureCommands,
} from './elementEditing';
import { getRemovalChanges } from './elementRemoval';
import { CommandFactory } from './history/CommandService';
import { getWarningAnchors } from './MeasureFeedback';
import { getNextMeasureNumber, getTypedNumber } from './MeasureNumbers';
import type { MeasureFix, NumberedMeasureEdit } from './NumberedMeasures';
import {
  deleteNumberedBar,
  fitNumberedMeasure,
  fitPastedMeasures,
  getMeasureFixes,
  getNumberedInsertionChanges,
  insertsBeforeBar,
  toggleNumberedMeasure,
  toggleTypedNumber,
} from './NumberedMeasures';
import { SaveService } from './SaveService';

(globalThis as { APP_VERSION?: string }).APP_VERSION = 'test';

const after = (index: number): BeatBoundary => ({ index, position: 'after' });
const { MeasureEdge, Subdivision } = BarRole;
const { Two, Three, Four, Nine, Ten, Eleven, Twelve } = MeasureNumber;

interface Spec {
  neume?: QuantitativeNeume;
  time?: TimeNeume;
  bar?: boolean;
  number?: MeasureNumber;
}

function n({ neume, time, bar, number }: Spec = {}) {
  const note = new NoteElement();
  note.quantitativeNeume = neume ?? QuantitativeNeume.Ison;
  note.timeNeume = time ?? null;
  note.barAfter = bar ? createBar(MeasureEdge) : null;
  note.measureNumber = number ?? null;
  return note;
}

const isons = (count: number) => Array.from({ length: count }, () => n());
// A neume that takes half a beat from the one before it.
const offbeat = () => {
  const note = n();
  note.gorgonNeume = GorgonNeume.Gorgon_Top;
  return note;
};

// "^" starts a measure and "|" is any other measure edge; "|^" is both.
function barText(bar: Bar | null) {
  if (bar === null) {
    return '';
  }
  if (bar.role === Subdivision) {
    return ':';
  }
  return (bar.startOnly ? '' : '|') + (bar.startsMeasure ? '^' : '');
}

/** A document in the Simonos Petras style, with edits as the editor does them. */
function document(elements: ScoreElement[]) {
  const workspace = reactive(new Workspace()) as Workspace;
  const { staff, pageSetup } = workspace.score;
  pageSetup.barStylePreset = BarStylePreset.SimonosPetras;
  pageSetup.barMeasureSides = BarMeasureSides.End;
  pageSetup.barHeight = BarHeight.Full;
  staff.elements.splice(0, staff.elements.length, ...elements);
  const list = toRaw(staff);
  const raw = () => toRaw(list.elements);
  const layout = () => {
    raw().forEach((element, index) => (element.index = index));
    applyStaffBarSlots(list, toRaw(pageSetup));
  };
  applyBarChanges(getNumberBars(workspace.score));
  layout();
  const analysis = () => getLastBarAnalysis(raw())!;
  const apply = (edit: NumberedMeasureEdit) => {
    workspace.commandService.executeAsBatch(
      createNumberedMeasureCommands(edit),
    );
    layout();
  };
  const insert = (
    index: number,
    inserted: ScoreElement[],
    beforeBar: boolean,
  ) => {
    workspace.commandService.executeAsBatch([
      ...createBarChangeCommands(
        getNumberedInsertionChanges(list, index, inserted, beforeBar),
      ),
      new CommandFactory<ScoreElement>().create('add-to-collection', {
        collection: staff.elements,
        elements: inserted,
        insertAtIndex: index,
      }),
    ]);
    layout();
  };
  return {
    workspace,
    list,
    layout,
    analysis,
    measures: () => analysis().derivation.measures,
    warnings: () =>
      getWarningAnchors(raw(), analysis().measures).flatMap(
        ({ measure }) => measure.warnings,
      ),
    /** Types a number on a neume. */
    type: (index: number, number: MeasureNumber) =>
      apply(
        toggleTypedNumber(
          list,
          analysis(),
          raw()[index] as NoteElement,
          number,
        ),
      ),
    /** Presses Bar with several neumes selected. */
    mark: (first: number, last: number) =>
      apply(toggleNumberedMeasure(list, analysis(), first, last)),
    /** Presses Bar with one element selected. */
    bar: (index: number) =>
      apply(toggleNumberedMeasure(list, analysis(), index, index)),
    remove: (position: BeatBoundary) =>
      apply(deleteNumberedBar(list, position, pageSetup)),
    /** Presses a fix on a measure's warning, the first marked one by default. */
    fit: (change: MeasureFix, measure = analysis().derivation.measures[0]) =>
      apply(fitNumberedMeasure(list, analysis(), measure, change)),
    insert,
    /** Types a neume after the selected one at `index`. */
    typeAfter: (index: number) =>
      insert(index + 1, [n()], insertsBeforeBar(list, analysis(), index + 1)),
    update: (index: number, newValues: Partial<NoteElement>) => {
      workspace.commandService.execute(
        new CommandFactory<NoteElement>().create('update-properties', {
          target: staff.elements[index] as NoteElement,
          newValues,
        }),
      );
      layout();
    },
    setStyle: (change: Parameters<typeof updatePageSetup>[1]) => {
      updatePageSetup(workspace, change, 'page');
      layout();
    },
    undo: () => {
      workspace.commandService.undo();
      layout();
    },
    /** Numbers and stored bars, e.g. "^3x x x| x". */
    text: () =>
      barText(list.startBar) +
      raw()
        .map((element) => {
          const { barInside } = element as NoteElement;
          const typed = getTypedNumber(element as NoteElement);
          const number = typed == null ? '' : getBeatNumberText(typed);
          const inside =
            element instanceof NoteElement ? barText(barInside) : '';
          const letter = element instanceof NoteElement ? 'x' : 'm';
          return `${number}${letter}${inside && `(${inside})`}${barText(element.barAfter)}`;
        })
        .join(' '),
    /** The elements with a bar that is drawn after them. */
    drawn: () =>
      raw().flatMap((element, index) =>
        getOwnedBar(element) === null ? [] : [index],
      ),
  };
}

describe('pressing Bar on part of a measure', () => {
  it('shortens the measure to its first neumes, with their count', () => {
    const score = document(isons(5));
    score.mark(0, 3);
    expect(score.text()).toBe('^4x x x x| x');
    score.mark(0, 1);
    expect(score.text()).toBe('^2x x| x x x');
    score.mark(0, 1);
    expect(score.text()).toBe('x x x x x');
  });
});

describe('typing a number', () => {
  it('stores a bar at both ends, in one undo step', () => {
    const score = document(isons(6));
    score.type(1, Three);
    expect(score.text()).toBe('x^ 3x x x| x x');
    expect(score.drawn()).toEqual([3]);
    expect(score.measures()).toMatchObject([
      { start: after(0), end: after(3), beats: 3, warnings: [] },
    ]);

    score.undo();
    expect(score.text()).toBe('x x x x x x');
  });

  it('stores the bars once the beats are there', () => {
    const score = document([n()]);
    score.type(0, Three);
    expect(score.text()).toBe('3x');
    score.typeAfter(0);
    expect(score.text()).toBe('3x x');
    expect(score.warnings()).toEqual([]);
    score.typeAfter(1);
    expect(score.text()).toBe('^3x x x|');

    score.undo();
    expect(score.text()).toBe('3x x');
  });

  it('leaves what is typed after a full measure outside it', () => {
    const score = document([n({ number: Two }), n()]);
    expect(score.text()).toBe('^2x x|');
    score.typeAfter(1);
    score.typeAfter(2);
    expect(score.text()).toBe('^2x x| x x');
  });

  it('removes the measure when the same number is typed again', () => {
    const score = document(isons(5));
    score.type(1, Three);
    score.type(1, Three);
    expect(score.text()).toBe('x x x x x');
  });

  it('moves the end to fit another number', () => {
    const score = document(isons(6));
    score.type(1, Three);
    score.type(1, Four);
    expect(score.text()).toBe('x^ 4x x x x| x');
    score.type(1, Two);
    expect(score.text()).toBe('x^ 2x x| x x x');
  });

  it.each([
    [9, Nine],
    [10, Ten],
    [11, Eleven],
    [12, Twelve],
  ])('makes a measure of %i beats', (beats, number) => {
    const xs = (count: number) => Array(count).fill('x').join(' ');
    const typed = document(isons(14));
    typed.type(0, number);
    expect(typed.text()).toBe(`^${beats}${xs(beats)}| ${xs(14 - beats)}`);
    expect(typed.measures()).toMatchObject([{ beats, warnings: [] }]);

    const marked = document(isons(14));
    marked.mark(0, beats - 1);
    expect(marked.text()).toBe(typed.text());
  });

  it('steps through 10, 11 and 12 with one key, then removes the measure', () => {
    const score = document(isons(13));
    const press = () => {
      const { measureNumber } = score.list.elements[0] as NoteElement;
      score.type(0, getNextMeasureNumber(measureNumber, [Ten, Eleven, Twelve]));
      return score.text();
    };
    expect(press()).toBe('^10x x x x x x x x x x| x x x');
    expect(press()).toBe('^11x x x x x x x x x x x| x x');
    expect(press()).toBe('^12x x x x x x x x x x x x| x');
    expect(press()).toBe('x x x x x x x x x x x x x');
  });

  it('keeps the end where the next measure is in the way', () => {
    const score = document(isons(7));
    score.type(0, Three);
    score.type(3, Three);
    score.type(0, Four);
    expect(score.text()).toBe('^4x x x|^ 3x x x| x');
    expect(score.warnings()).toEqual(['beatsMismatch']);
  });

  it('keeps the bar after the old end if a measure starts there', () => {
    const score = document(isons(7));
    score.type(0, Three);
    score.type(3, Three);
    score.type(0, Two);
    expect(score.text()).toBe('^2x x| x^ 3x x x| x');
  });

  it('replaces the measure it is typed in', () => {
    const score = document(isons(7));
    score.type(0, Four);
    score.type(2, Three);
    expect(score.text()).toBe('x x^ 3x x x| x x');
  });

  it('uses the bar that is already at an end', () => {
    const score = document([n({ bar: true }), ...isons(2), n({ bar: true })]);
    score.type(1, Three);
    expect(score.text()).toBe('x|^ 3x x x|');
  });

  it('ends at an earlier bar, with a warning', () => {
    const score = document([n(), n({ bar: true }), n(), n()]);
    score.type(0, Four);
    expect(score.text()).toBe('^4x x| x x');
    expect(score.warnings()).toEqual(['beatsMismatch']);
  });

  it('ends inside a neume with a split point', () => {
    const score = document([
      n(),
      n(),
      n({ neume: QuantitativeNeume.RunningElaphron }),
      n(),
    ]);
    score.type(0, Two);
    expect(score.text()).toBe('^2x x x(|) x');
  });

  it('warns when the beats end where no bar can go', () => {
    const score = document([n(), n({ time: TimeNeume.Klasma_Top }), n()]);
    score.type(0, Two);
    expect(score.text()).toBe('2x x x');
    expect(score.warnings()).toEqual(['beatsEndInsideNeume']);
  });

  it('ends at a mode key and starts again after it', () => {
    const score = document([n(), n(), new ModeKeyElement(), ...isons(4)]);
    score.type(0, Four);
    score.type(3, Three);
    expect(score.text()).toBe('4x x m^ 3x x x| x');
    expect(score.drawn()).toEqual([5]);
  });
});

describe('a measure on a neume with a split point', () => {
  const { KentemataPlusOligon, RunningElaphron } = QuantitativeNeume;

  it('starts at its second note, for a number and for Bar', () => {
    // From neanes/neanes#3059: "glory be to".
    const typed = document([
      n(),
      n({ neume: KentemataPlusOligon }),
      ...isons(3),
    ]);
    typed.type(1, Three);
    expect(typed.text()).toBe('x 3x(^) x x| x');
    expect(typed.measures()).toMatchObject([
      { start: { index: 1, position: 'inside' }, end: after(3), beats: 3 },
    ]);
    expect(typed.warnings()).toEqual([]);
    typed.undo();
    expect(typed.text()).toBe('x x x x x');

    typed.mark(1, 3);
    expect(typed.text()).toBe('x 3x(^) x x| x');
    typed.mark(1, 3);
    expect(typed.text()).toBe('x x x x x');
  });

  it('changes and removes its number', () => {
    const score = document([n(), n({ neume: RunningElaphron }), ...isons(4)]);
    score.type(1, Three);
    score.type(1, Four);
    expect(score.text()).toBe('x 4x(^) x x x| x');
    score.type(1, Four);
    expect(score.text()).toBe('x x x x x x');
  });

  it('shares the bar with a measure that ends there', () => {
    const score = document([
      ...isons(2),
      n({ neume: RunningElaphron }),
      ...isons(3),
    ]);
    score.type(0, Two);
    expect(score.text()).toBe('^2x x x(|) x x x');
    score.type(2, Three);
    expect(score.text()).toBe('^2x x 3x(|^) x x| x');
    score.type(2, Three);
    expect(score.text()).toBe('^2x x x(|) x x x');
  });

  it('leaves the bar of a full measure in place when one is typed after it', () => {
    const score = document([n({ number: Two }), n()]);
    score.insert(2, [n({ neume: RunningElaphron })], false);
    expect(score.text()).toBe('^2x x| x');
  });

  it('moves the start when the first neume becomes one', () => {
    const score = document([...isons(2), n({ number: Three }), ...isons(4)]);
    expect(score.text()).toBe('x x^ 3x x x| x x');
    score.update(2, { quantitativeNeume: RunningElaphron });
    expect(score.text()).toBe('x x 3x(^) x x| x x');
    expect(score.warnings()).toEqual([]);
  });
});

describe('Bar on several neumes', () => {
  it('marks and numbers them, and undoes it', () => {
    const score = document([n(), n({ time: TimeNeume.Klasma_Top }), n(), n()]);
    score.mark(1, 2);
    expect(score.text()).toBe('x^ 3x x| x');
    score.mark(1, 2);
    expect(score.text()).toBe('x x x x');
    score.undo();
    expect(score.text()).toBe('x^ 3x x| x');
  });

  it('replaces the measures it overlaps', () => {
    const score = document(isons(8));
    score.mark(1, 3);
    score.mark(4, 6);
    expect(score.text()).toBe('x^ 3x x x|^ 3x x x| x');
    score.mark(3, 4);
    expect(score.text()).toBe('x x x^ 2x x| x x x');
  });

  it('asks for a number when the beats allow none', () => {
    const score = document([...isons(3), offbeat(), n()]);
    score.mark(0, 2);
    expect(score.text()).toBe('^x x x| x x');
    expect(score.warnings()).toContain('noNumber');
    const [first] = score.list.elements as NoteElement[];
    expect(first.needsMeasureNumber).toBe(true);

    score.mark(0, 2);
    expect(score.text()).toBe('x x x x x');
    expect(first.needsMeasureNumber).toBe(false);
  });

  it('draws the number once the beats allow one', () => {
    const score = document([...isons(9), offbeat(), n()]);
    score.mark(0, 8);
    expect(score.text()).toBe('^x x x x x x x x x| x x');
    const { commandService } = score.workspace;
    commandService.execute(
      new CommandFactory<ScoreElement>().create('remove-from-collection', {
        collection: score.workspace.score.staff.elements,
        element: score.workspace.score.staff.elements[9],
      }),
    );
    score.layout();
    const [first] = score.list.elements as NoteElement[];
    expect(first.computedMeasureNumber).toBe(Nine);
    expect(score.warnings()).toEqual([]);
  });

  it('includes a martyria among the neumes', () => {
    const score = document([n(), new MartyriaElement(), n(), n()]);
    score.mark(0, 2);
    expect(score.measures()).toMatchObject([
      { end: after(2), beats: 2, expectedBeats: 2 },
    ]);
  });
});

describe('a pick-up', () => {
  it('is a measure once the user marks it', () => {
    const score = document(isons(4));
    score.bar(0);
    expect(score.text()).toBe('^x| x x x');
    expect(score.warnings()).toEqual([]);
    score.bar(0);
    expect(score.text()).toBe('x x x x');
  });

  it('can come after a bar, a measure, a martyria or a mode key', () => {
    const bar = document([n(), n({ bar: true }), ...isons(3)]);
    bar.bar(2);
    expect(bar.text()).toBe('x x|^ x| x x');

    const measure = document([n({ number: Three }), ...isons(5)]);
    measure.bar(3);
    expect(measure.text()).toBe('^3x x x|^ x| x x');
    expect(measure.warnings()).toEqual([]);

    const modeKey = document([...isons(2), new ModeKeyElement(), ...isons(3)]);
    modeKey.bar(3);
    expect(modeKey.text()).toBe('x x m^ x| x x');
  });

  it('is a mistake if nobody marks it', () => {
    const score = document([n({ bar: true }), n(), n()]);
    expect(score.warnings()).toEqual(['oddBeats']);
    score.bar(0);
    expect(score.text()).toBe('^x| x x');
    expect(score.warnings()).toEqual([]);
  });

  it('is marked by the fix on its warning, as Bar would', () => {
    const score = document([n({ bar: true }), n(), n()]);
    const [measure] = score.analysis().measures;
    expect(
      getMeasureFixes(score.analysis(), measure).map(({ kind }) => kind),
    ).toEqual(['pickUp']);
    score.fit('number', measure);
    expect(score.text()).toBe('^x| x x');
    expect(score.warnings()).toEqual([]);
  });

  it('stays a measure when the score is saved and opened again', () => {
    const score = document([new ModeKeyElement(), ...isons(4)]);
    score.bar(1);
    const loaded = SaveService.LoadScoreFromJson(
      JSON.parse(
        JSON.stringify(SaveService.SaveScoreToJson(score.workspace.score)),
      ),
    );
    expect(document(loaded.staff.elements).warnings()).toEqual([]);
  });
});

describe('beats left over before a bar', () => {
  it('are numbered by the fix on their warning', () => {
    const score = document([
      n(),
      n({ time: TimeNeume.Klasma_Top, bar: true }),
      ...isons(2),
    ]);
    const [measure] = score.analysis().measures;
    expect(measure.warnings).toEqual(['oddBeats']);
    score.fit('number', measure);
    expect(score.text()).toBe('^3x x| x x');
    expect(score.warnings()).toEqual([]);
  });

  it('can be any beat, and leaves a warning on a beat left before it', () => {
    const score = document(isons(6));
    score.bar(1);
    expect(score.text()).toBe('x^ x| x x x x');
    expect(score.warnings()).toEqual(['oddBeats']);
    score.bar(0);
    expect(score.text()).toBe('^x|^ x| x x x x');
    expect(score.warnings()).toEqual([]);
    score.undo();
    score.bar(1);
    expect(score.text()).toBe('x x x x x x');
  });

  it('is the same beat whether or not it has a bar already', () => {
    const score = document([n(), n({ bar: true }), ...isons(2)]);
    score.bar(1);
    expect(score.text()).toBe('x^ x| x x');
    score.bar(1);
    expect(score.text()).toBe('x x x x');
  });
});

describe('Bar on one neume', () => {
  it('makes a longer one a measure with its number', () => {
    const score = document([
      n(),
      n({ time: TimeNeume.Klasma_Top }),
      ...isons(2),
    ]);
    score.bar(1);
    expect(score.text()).toBe('x^ 2x| x x');
    expect(score.warnings()).toEqual(['oddBeats']);
    score.bar(1);
    expect(score.text()).toBe('x x x x');
  });

  it('replaces the measure it is in', () => {
    const score = document([n({ number: Three }), ...isons(3)]);
    score.bar(2);
    expect(score.text()).toBe('x x^ x| x');
  });

  it('does nothing on other elements', () => {
    const score = document([...isons(2), new MartyriaElement(), ...isons(2)]);
    score.bar(2);
    expect(score.text()).toBe('x x m x x');
  });
});

describe('deleting a bar', () => {
  it('takes the measure and its number from its end', () => {
    const score = document([n(), n({ number: Two }), ...isons(3)]);
    score.remove(after(2));
    expect(score.text()).toBe('x x x x x');
  });

  it('takes the first of two measures that share it', () => {
    const score = document([
      n({ number: Two }),
      n(),
      n({ number: Three }),
      ...isons(3),
    ]);
    expect(score.text()).toBe('^2x x|^ 3x x x| x');
    score.remove(after(1));
    expect(score.text()).toBe('x x^ 3x x x| x');
  });

  it('keeps the number after a measure that is inside one neume', () => {
    const split = n({ neume: QuantitativeNeume.RunningElaphron });
    split.barInside = createBar(MeasureEdge, { startsMeasure: true });
    split.barAfter = createBar(MeasureEdge, { startsMeasure: true });
    const next = n({ number: Two });
    const score = document([n(), split, next, ...isons(3)]);
    score.remove(after(1));
    expect(split.barInside).toBeNull();
    expect(next.measureNumber).toBe(Two);
    expect(split.barAfter?.startsMeasure).toBe(true);
  });

  it("only hides the user's own bar where a measure starts", () => {
    const score = document([n({ bar: true }), n({ number: Two }), ...isons(2)]);
    expect(score.drawn()).toEqual([0, 2]);
    score.remove(after(0));
    expect(score.text()).toBe('x^ 2x x| x');
    expect(score.drawn()).toEqual([2]);
    score.bar(0);
    expect(score.drawn()).toEqual([0, 2]);
  });
});

describe('a numbered measure that grows past 12 beats', () => {
  it('gets its bars again where its number says', () => {
    // So its bars never stay too far apart, as they can where measures are
    // marked without numbers.
    const score = document([n({ number: Two }), n()]);
    score.insert(1, isons(12), false);
    expect(score.text()).toBe(`^2x x|${' x'.repeat(12)}|`);
    expect(score.analysis().derivation.longMarks).toEqual([]);
  });
});

describe('a two-beat measure held over its bar', () => {
  const held = () => n({ time: TimeNeume.Klasma_Top });
  const heldMeasure = (score: ReturnType<typeof document>) =>
    score
      .analysis()
      .measures.find((measure) => measure.warnings.includes('heldOverBar'))!;

  it('is numbered as it is, as Bar on its neumes would', () => {
    const score = document([n(), held(), ...isons(3)]);
    score.fit('number', heldMeasure(score));
    expect(score.text()).toBe('^4x x x| x x');
    expect(score.warnings()).toEqual([]);
    score.undo();
    expect(score.text()).toBe('x x x x x');
  });

  it('is numbered only up to the held neume', () => {
    const score = document([n(), held(), ...isons(3)]);
    score.fit('held', heldMeasure(score));
    expect(score.text()).toBe('^3x x| x x x');
    expect(score.warnings()).toEqual([]);
  });

  it('stores its bar before a martyria after it, as Bar does', () => {
    const elements = () => [n(), held(), n(), new MartyriaElement(), n(), n()];
    const fixed = document(elements());
    fixed.fit('number', heldMeasure(fixed));
    const marked = document(elements());
    marked.mark(0, 2);
    expect(fixed.text()).toBe('^4x x x| m x x');
    expect(marked.text()).toBe(fixed.text());
  });

  it('keeps a bar already after a martyria, as Bar does', () => {
    const elements = () => {
      const martyria = new MartyriaElement();
      martyria.barAfter = createBar(MeasureEdge);
      return [n(), held(), n(), martyria, n(), n()];
    };
    const fixed = document(elements());
    fixed.fit('number', heldMeasure(fixed));
    const marked = document(elements());
    marked.mark(0, 2);
    expect(fixed.text()).toBe('^4x x x m| x x');
    expect(marked.text()).toBe(fixed.text());
  });

  it('can be numbered up to 12 beats', () => {
    const score = document([n(), ...Array.from({ length: 5 }, held), n()]);
    score.fit('number', heldMeasure(score));
    expect(score.text()).toBe('^12x x x x x x x|');
    expect(score.warnings()).toEqual([]);
  });
});

describe('beats that do not agree with the number', () => {
  it('can give way to the number, or the number to them', () => {
    const score = document([
      n({ number: Four }),
      n(),
      n({ bar: true }),
      ...isons(3),
    ]);
    const [measure] = score.measures();
    expect(
      getMeasureFixes(score.analysis(), measure).map(({ change }) => change),
    ).toEqual(['bar', 'number']);

    score.fit('bar');
    expect(score.text()).toBe('^4x x x x| x x');
    score.undo();
    score.fit('number');
    expect(score.text()).toBe('^3x x x| x x x');
  });

  it('keep the bars where they are', () => {
    const score = document([n({ number: Three }), ...isons(4)]);
    score.update(1, { timeNeume: TimeNeume.Klasma_Top });
    expect(score.text()).toBe('^3x x x| x x');
    expect(score.warnings()).toEqual(['beatsMismatch']);
  });
});

describe('inserting', () => {
  it('goes inside a measure that lacks beats', () => {
    const score = document([n({ number: Three }), n({ bar: true }), n()]);
    expect(score.text()).toBe('^3x x| x');
    score.typeAfter(1);
    expect(score.text()).toBe('^3x x x| x');
    score.typeAfter(2);
    expect(score.text()).toBe('^3x x x| x x');
  });

  it('goes inside a measure that can still get a number', () => {
    const score = document([n(), n(), offbeat()]);
    score.mark(0, 1);
    expect(score.text()).toBe('^x x| x');
    expect(score.warnings()).toContain('noNumber');

    score.typeAfter(1);
    expect(score.text()).toBe('^x x x| x');
  });

  it('goes inside one of 8 to 12 beats that can still get a number', () => {
    const score = document([...isons(9), offbeat()]);
    score.mark(0, 8);
    expect(score.measures()[0].beats).toBe(8.5);
    score.typeAfter(8);
    expect(score.text()).toBe('^x x x x x x x x x x| x');
  });

  it('goes before a measure when it is after the bar that starts it', () => {
    const score = document([n(), n({ number: Two }), n()]);
    score.typeAfter(0);
    expect(score.text()).toBe('x x^ 2x x|');
  });

  it('goes between two measures that shared a bar', () => {
    const score = document([n({ number: Two }), n(), n({ number: Two }), n()]);
    score.typeAfter(1);
    expect(score.text()).toBe('^2x x| x^ 2x x|');
  });
});

describe('fitPastedMeasures', () => {
  const copies = () => {
    const { list } = document([n(), n({ number: Two }), ...isons(2)]);
    return list.elements.map((element) => element.clone()) as NoteElement[];
  };
  const textOf = (elements: NoteElement[]) =>
    elements
      .map((note) => {
        const typed = getTypedNumber(note);
        return `${typed === null ? '' : getBeatNumberText(typed)}x${barText(note.barAfter)}`;
      })
      .join(' ');

  it('keeps whole measures outside others', () => {
    const pasted = copies();
    fitPastedMeasures(pasted, document(isons(2)).list, 2, true);
    expect(textOf(pasted)).toBe('x^ 2x x| x');
  });

  it('keeps no measure inside another', () => {
    const pasted = copies();
    const { list } = document([n({ number: Four }), ...isons(3)]);
    fitPastedMeasures(pasted, list, 2, true);
    expect(textOf(pasted)).toBe('x x x x');
  });

  it('drops the start of a measure without its end', () => {
    const pasted = copies().slice(0, 2);
    fitPastedMeasures(pasted, document(isons(2)).list, 2, true);
    expect(textOf(pasted)).toBe('x 2x');
  });
});

describe('changing the bar style', () => {
  const karas = {
    barStylePreset: BarStylePreset.Karas,
    barMeasureSides: BarMeasureSides.Both,
  };

  it('draws the bar at the start where bars are on both sides, and back', () => {
    const score = document([...isons(2), n({ number: Three }), ...isons(4)]);
    const text = score.text();
    expect(score.drawn()).toEqual([4]);

    score.setStyle({ barMeasureSides: BarMeasureSides.Both });
    expect(score.drawn()).toEqual([1, 4]);
    score.setStyle({ barMeasureSides: BarMeasureSides.End });
    expect(score.drawn()).toEqual([4]);

    score.setStyle(karas);
    expect(score.drawn()).toEqual([1, 4]);
    expect(score.measures().map(({ beats }) => beats)).toEqual([2, 3, 2]);
    score.setStyle({
      barStylePreset: BarStylePreset.SimonosPetras,
      barMeasureSides: BarMeasureSides.End,
    });
    expect(score.drawn()).toEqual([4]);
    expect(score.text()).toBe(text);
  });

  it('draws no start bars in Bars Only, nor at the start of a section', () => {
    const score = document([n(), n({ number: Two }), ...isons(3)]);
    score.setStyle({ barStylePreset: BarStylePreset.None });
    expect(score.drawn()).toEqual([2]);

    const section = document([
      new ModeKeyElement(),
      n({ number: Two }),
      ...isons(2),
    ]);
    section.setStyle(karas);
    expect(section.drawn()).toEqual([2]);
  });

  it('removes hidden numbers that the new style would draw', () => {
    const elements = [n({ number: Two }), ...isons(3)];
    const score = document(elements);
    score.setStyle({ barPrintBeatNumbers: false });
    expect(elements[0].measureNumber).toBe(Two);
    expect(elements[0].drawnMeasureNumber).toBeNull();

    score.setStyle({ barStylePreset: BarStylePreset.None });
    expect(score.text()).toBe('^x x| x x');
    score.undo();
    expect(score.text()).toBe('^2x x| x x');
  });
});

describe('saving', () => {
  it('keeps the bars at both ends', () => {
    const score = document([n(), n({ number: Two }), ...isons(2)]);
    const loaded = SaveService.LoadScoreFromJson(
      JSON.parse(
        JSON.stringify(SaveService.SaveScoreToJson(score.workspace.score)),
      ),
    );
    expect(loaded.staff.elements[0].barAfter).toEqual(
      score.list.elements[0].barAfter,
    );
    expect(loaded.staff.elements[2].barAfter).toEqual(
      score.list.elements[2].barAfter,
    );
  });
});

describe('removing neumes of a measure', () => {
  const removedText = (elements: ScoreElement[], from: number, to: number) => {
    const { list, workspace, text } = document(elements);
    const removed = list.elements.slice(from, to);
    const changes = getRemovalChanges(list, removed, workspace.score.pageSetup);
    applyBarChanges(changes.bars);
    for (const { note, values } of changes.numbers) {
      Object.assign(note, values);
    }
    list.elements.splice(from, to - from);
    return text();
  };

  it('takes the bars and number of a whole measure', () => {
    expect(removedText([n(), n({ number: Two }), ...isons(2)], 1, 3)).toBe(
      'x x',
    );
  });

  it('keeps the measure and its number while part of it stays', () => {
    expect(removedText([n(), n({ number: Three }), ...isons(3)], 1, 2)).toBe(
      'x^ 3x x| x',
    );
    expect(removedText([n(), n({ number: Three }), ...isons(3)], 3, 4)).toBe(
      'x^ 3x x| x',
    );
  });
});
