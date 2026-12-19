import { describe, expect, it } from 'vitest';

import { BarRole, BarStylePreset, createBar } from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import {
  DropCapElement,
  MartyriaElement,
  ModeKeyElement,
  NoteElement,
  TextBoxElement,
} from '@/models/Element';
import {
  GorgonNeume,
  MeasureNumber,
  QuantitativeNeume,
  TimeNeume,
} from '@/models/Neumes';
import { PageSetup } from '@/models/PageSetup';
import { Staff } from '@/models/Staff';

import { applyBarChanges } from './BarEditing';
import { applyStaffBarFields, getLastBarAnalysis } from './BarPass';
import { getNumberBarsInList } from './BarSettlement';
import { applyBarStylePreset } from './BarStyles';
import { isOpenMeasure, startsStretch } from './ImplicitMeasures';
import type { Measure } from './MeasureDerivation';
import { deriveMeasures, getMeasureNumber } from './MeasureDerivation';
import type { MeasureFocus } from './MeasureFeedback';
import {
  findFocusedMeasures,
  getMeasureSpans,
  getMeasureStatus,
  getWarningAnchors,
  getWarningMessages,
} from './MeasureFeedback';
import { numbersStartMeasures } from './MeasureNumbers';

/**
 * Elements written as tokens: x is a beat, X two (a held neume), g one with
 * a gorgon (g g leaves the first with no beats, which cannot be counted), 3 a
 * beat with that beat number, | a bar, ^ the start of a marked measure, |^
 * both, and martyria, mode, drop, text and section the elements they name.
 */
function read(pattern: string) {
  const staff = new Staff();
  const { elements } = staff;
  for (const token of pattern.split(' ')) {
    if (['|', '^', '|^'].includes(token)) {
      const bar = createBar(BarRole.MeasureEdge, {
        startsMeasure: token !== '|',
        startOnly: token === '^',
      });
      if (elements.length === 0) {
        staff.startBar = bar;
      } else {
        elements.at(-1)!.barAfter = bar;
      }
      continue;
    }
    const box = new TextBoxElement();
    const others: Record<string, ScoreElement> = {
      martyria: new MartyriaElement(),
      mode: new ModeKeyElement(),
      drop: new DropCapElement(),
      text: box,
      section: box,
    };
    if (token in others) {
      if (token === 'section') {
        box.runningMarkerRole = 'section';
        box.content = 'Section';
      }
      elements.push(others[token]);
      continue;
    }
    const note = new NoteElement();
    note.quantitativeNeume = QuantitativeNeume.Ison;
    if (token === 'X') {
      note.timeNeume = TimeNeume.Klasma_Top;
    } else if (token === 'g') {
      note.gorgonNeume = GorgonNeume.Gorgon_Top;
    } else if (token === '3') {
      note.measureNumber = MeasureNumber.Three;
    }
    elements.push(note);
  }
  return staff;
}

function derive(pattern: string, preset = BarStylePreset.SimonosPetras) {
  const staff = read(pattern);
  const { elements } = staff;
  const pageSetup = new PageSetup();
  applyBarStylePreset(pageSetup, preset);
  if (numbersStartMeasures(pageSetup)) {
    applyBarChanges(getNumberBarsInList(staff, pageSetup));
  }
  applyStaffBarFields(staff, pageSetup);
  return { elements, ...getLastBarAnalysis(elements)! };
}

// Marks for the warnings of implicit measures: ! for beats left over, ? for
// a neume held over a bar, + for a long measure.
const warningMarks = (warnings: readonly string[]) =>
  [
    warnings.includes('oddBeats') ? '!' : '',
    warnings.includes('heldOverBar') ? '?' : '',
    warnings.includes('tooLong') ? '+' : '',
  ].join('');

// Each measure as the elements [first, last] it holds, a star for a marked one,
// and its warning marks.
function listMeasures(measures: readonly Measure[]) {
  return measures.map(
    ({ start, end, implicit, warnings }) =>
      `${start.index + 1}-${end.index}${implicit ? '' : '*'}${warningMarks(warnings)}`,
  );
}

const measuresOf = (pattern: string) => listMeasures(derive(pattern).measures);

describe('getShownMeasures', () => {
  it('counts by twos where nothing is marked', () => {
    expect(measuresOf('x x x x x')).toEqual(['0-1', '2-3', '4-4']);
  });

  it('starts again after a numbered measure', () => {
    expect(measuresOf('x x 3 x x x x')).toEqual(['0-1', '2-4*', '5-6']);
  });

  it('starts again at a bar', () => {
    expect(measuresOf('x x x x x | x x')).toEqual([
      '0-1',
      '2-3',
      '4-4!',
      '5-6',
    ]);
  });

  it('starts again at a mode key and a section, without a warning', () => {
    expect(measuresOf('x x x mode x x x section x x')).toEqual([
      '0-1',
      '2-2',
      '4-5',
      '6-6',
      '8-9',
    ]);
  });

  it('goes on past a drop cap and a text box', () => {
    expect(measuresOf('x x x drop x x text x')).toEqual(['0-1', '2-4', '5-7']);
  });

  it('takes a martyria into the measure before it', () => {
    expect(measuresOf('x x martyria x x')).toEqual(['0-2', '3-4']);
  });

  it('joins the measures that a held neume covers, and flags them', () => {
    expect(measuresOf('x X x x x')).toEqual(['0-2?', '3-4']);
    expect(measuresOf('x X X x x x')).toEqual(['0-3?', '4-5']);
  });

  it('does not flag a held neume on the beat', () => {
    expect(measuresOf('X x x X')).toEqual(['0-0', '1-2', '3-3']);
  });

  it('knows which measures start where counting starts again', () => {
    const { measures } = derive('x x x | x x 3 x x x x');
    expect(
      measures
        .filter(({ implicit }) => implicit)
        .map((measure) => startsStretch(measures, measure)),
    ).toEqual([true, false, true, true]);
  });

  it('flags a joined measure past 12 beats as long', () => {
    const { measures } = derive(`x ${'X '.repeat(6)}x x x`);
    expect(listMeasures(measures)).toEqual(['0-7+', '8-9']);
    expect(measures[0].beats).toBeNull();
  });

  it('warns about a beat left before a number', () => {
    expect(measuresOf('x x x 3 x x')).toEqual(['0-1', '2-2!', '3-5*']);
  });

  it('warns about a measure that a held neume leaves odd', () => {
    expect(measuresOf('x X | x x')).toEqual(['0-1!', '2-3']);
  });

  it('stops at beats that cannot be counted, until the next restart', () => {
    expect(measuresOf('x x x g g x | x x')).toEqual(['0-1', '6-7']);
  });
});

describe('the measures of other styles', () => {
  it('has no implicit ones where numbers do not start measures', () => {
    for (const preset of [
      BarStylePreset.Karas,
      BarStylePreset.NotPrinted,
      BarStylePreset.None,
    ]) {
      const { derivation, measures } = derive('x x | x x |', preset);
      expect(measures).toBe(derivation.measures);
    }
  });

  it('keeps them out of the measures that bars are drawn for', () => {
    const { elements, derivation } = derive('x x x x');

    expect(derivation.measures).toEqual([]);
    expect(elements.every((element) => element.barAfter === null)).toBe(true);
    expect(
      elements.every(
        (element) =>
          (element as NoteElement).measureBarLeft === null &&
          (element as NoteElement).measureBarRight === null,
      ),
    ).toBe(true);
  });
});

describe('feedback on implicit measures', () => {
  function getStatus(pattern: string, focus: MeasureFocus) {
    const { derivation, counts, measures } = derive(pattern);
    const focused = findFocusedMeasures(derivation, measures, focus);
    return getMeasureStatus(derivation, counts, focus, focused);
  }

  it('gives the beat in the status bar', () => {
    expect(getStatus('x x x x', { kind: 'element', index: 3 })).toMatchObject({
      kind: 'measure',
      number: null,
      beat: 2,
      of: '2',
    });
  });

  it('counts the beats so far in one that is not full yet', () => {
    expect(getStatus('x x x', { kind: 'element', index: 2 })).toMatchObject({
      kind: 'inProgress',
      beats: 1,
    });
  });

  it('finds the measures on both sides of a bar', () => {
    const { derivation, measures } = derive('x x x x | x x 3 x x');

    expect(
      findFocusedMeasures(derivation, measures, { kind: 'bar', index: 3 }),
    ).toMatchObject({
      before: { start: { index: 1 }, end: { index: 3 } },
      after: { start: { index: 3 }, end: { index: 5 } },
    });
  });

  it('finds one beside a numbered measure', () => {
    const { derivation, measures } = derive('3 x x x x');

    expect(
      findFocusedMeasures(derivation, measures, { kind: 'bar', index: 2 }),
    ).toMatchObject({
      before: { implicit: false, start: { index: -1 } },
      after: { implicit: true, start: { index: 2 }, end: { index: 4 } },
    });
  });

  it('tints every measure, alternating', () => {
    const { elements, measures } = derive('x x 3 x x x x');

    expect(
      getMeasureSpans(elements, measures, [], true).map(({ kind }) => kind),
    ).toEqual(['even', 'odd', 'even']);
  });

  it('puts the warning among the others, in score order', () => {
    const { elements, measures } = derive('x 3 x x x x x | x 3 x');
    const anchors = getWarningAnchors(elements, measures);
    const indices = anchors.map(({ index }) => index);

    expect(anchors.map(({ measure }) => measure.warnings)).toContainEqual([
      'oddBeats',
    ]);
    expect(indices).toEqual([...indices].sort((a, b) => a - b));
    expect(indices).toEqual([0, 6, 7]);
  });
});

describe('a single beat before a bar or number', () => {
  it('is a mistake, wherever it is', () => {
    expect(measuresOf('x | x x')).toEqual(['0-0!', '1-2']);
    expect(measuresOf('x x | x | x x')).toEqual(['0-1', '2-2!', '3-4']);
    expect(measuresOf('x x martyria x |')).toEqual(['0-2', '3-3!']);
    expect(measuresOf('3 x x x | x x')).toEqual(['0-2*', '3-3!', '4-5']);
    expect(measuresOf('x x | x 3 x x')).toEqual(['0-1', '2-2!', '3-5*']);
  });

  it('is a pick-up once the user marks it', () => {
    expect(measuresOf('^ x | x x')).toEqual(['0-0*', '1-2']);
    expect(measuresOf('x x |^ x | x x')).toEqual(['0-1', '2-2*', '3-4']);
    expect(measuresOf('x x martyria ^ x |')).toEqual(['0-2', '3-3*']);
    expect(measuresOf('^ x | 3 x x')).toEqual(['0-0*', '1-3*']);
    const measures = derive('x x |^ x | x x').measures;
    expect(measures.map(isOpenMeasure)).toEqual([false, false, false]);
  });
});

describe('mode keys', () => {
  it('start the count again', () => {
    expect(measuresOf('x x mode x | x x')).toEqual(['0-1', '3-3!', '4-5']);
    expect(measuresOf('x x mode ^ x | x x')).toEqual(['0-1', '3-3*', '4-5']);
  });

  it('end measures and restart their numbers', () => {
    const { derivation } = derive(
      'x x | x x mode x x | x x |',
      BarStylePreset.Karas,
    );
    expect(
      derivation.measures.map((measure) => [
        measure.start.index + 1,
        measure.end.index,
        getMeasureNumber(derivation, measure),
      ]),
    ).toEqual([
      [0, 1, 1],
      [2, 3, 2],
      [5, 6, 1],
      [7, 8, 2],
    ]);
  });
});

describe('getWarningMessages', () => {
  const messagesOf = (pattern: string) =>
    getWarningMessages(derive(pattern).derivation.measures[0]);
  const beats = (count: number) => Array(count).fill('x').join(' ');

  it('says that bars too far apart mark no measure', () => {
    const { derivation } = derive(`^ ${beats(13)} |`);
    expect(derivation.measures).toEqual([]);
    expect(derivation.longMarks.map(getWarningMessages)).toEqual([
      ['marksTooLong'],
    ]);
  });

  it('lets the number of bars too far apart say so', () => {
    // A numbered measure that grew: its number is still on its first neume.
    const pageSetup = new PageSetup();
    applyBarStylePreset(pageSetup, BarStylePreset.SimonosPetras);
    const staff = read(`^ 3 ${beats(12)} |`);
    staff.elements.forEach((element, index) => (element.index = index));
    const derivation = deriveMeasures(staff, pageSetup);
    expect(derivation.longMarks).toEqual([]);
    expect(derivation.measures).toMatchObject([
      { expectedBeats: 3, warnings: ['tooLong'] },
    ]);
    expect(derivation.measures.map(getWarningMessages)).toEqual([['tooLong']]);
  });

  it('says that beats are uncountable when one is unknown', () => {
    expect(messagesOf('^ x g g x |')).toEqual(['beatsUnknown']);
  });

  it('gives the counted beats otherwise', () => {
    expect(messagesOf(`^ ${beats(9)} |`)).toEqual(['noNumber']);
  });
});
