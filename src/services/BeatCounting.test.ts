import { describe, expect, it } from 'vitest';

import type { ScoreElement } from '@/models/Element';
import {
  DropCapElement,
  MartyriaElement,
  ModeKeyElement,
  NoteElement,
  RichTextBoxElement,
  TempoElement,
  TextBoxElement,
} from '@/models/Element';
import {
  GorgonNeume,
  QuantitativeNeume,
  TempoSign,
  TimeNeume,
} from '@/models/Neumes';

import type { BeatBoundary, ElementBeatCount } from './BeatCounting';
import { beatsBetween, countBeats, getTotalBeats } from './BeatCounting';

// Beats from the start of the sequence to element `index`.
function startOf(counts: readonly ElementBeatCount[], index: number) {
  return beatsBetween(
    counts,
    { index: -1, position: 'after' },
    { index: index - 1, position: 'after' },
  );
}

interface NoteOptions {
  time?: TimeNeume;
  gorgon?: GorgonNeume;
  secondaryGorgon?: GorgonNeume;
  koronis?: boolean;
}

function note(neume: QuantitativeNeume, options: NoteOptions = {}) {
  const element = new NoteElement();
  element.quantitativeNeume = neume;
  element.timeNeume = options.time ?? null;
  element.gorgonNeume = options.gorgon ?? null;
  element.secondaryGorgonNeume = options.secondaryGorgon ?? null;
  element.koronis = options.koronis ?? false;
  return element;
}

function martyria() {
  const element = new MartyriaElement();
  element.auto = true;
  return element;
}

function count(elements: ScoreElement[]) {
  elements.forEach((element, index) => (element.index = index));
  return countBeats(elements);
}

const after = (index: number): BeatBoundary => ({ index, position: 'after' });
const inside = (index: number): BeatBoundary => ({ index, position: 'inside' });
const START = after(-1);

/** Beats of each part between consecutive boundaries. */
function parts(counts: ElementBeatCount[], boundaries: BeatBoundary[]) {
  return boundaries
    .slice(1)
    .map((boundary, i) => beatsBetween(counts, boundaries[i], boundary));
}

const {
  Apostrophos,
  DoubleApostrophos,
  Elaphron,
  Hyporoe,
  Ison,
  Kentemata,
  KentemataPlusOligon,
  Oligon,
  OligonPlusApostrophosPlusKentemata,
  OligonPlusHyporoe,
  OligonPlusHyporoePlusKentemata,
  OligonPlusKentima,
  OligonPlusKentimaAbove,
  OligonPlusRunningElaphronPlusKentemata,
  PetastiPlusHyporoe,
  PetastiPlusRunningElaphron,
  RunningElaphron,
} = QuantitativeNeume;

describe('countBeats plain neumes', () => {
  it('gives every simple neume one beat', () => {
    const counts = count([note(Ison), note(Oligon), note(Apostrophos)]);

    expect(counts.map((_, i) => startOf(counts, i))).toEqual([0, 1, 2]);
    expect(counts.map((c) => c.duration)).toEqual([1, 1, 1]);
    expect(counts.map((c) => c.atoms)).toEqual([[1], [1], [1]]);
    expect(counts.every((c) => c.splitOffset === undefined)).toBe(true);
  });

  it('adds beats for klasma, hapli, dipli, tripli and tetrapli', () => {
    const counts = count([
      note(Ison, { time: TimeNeume.Klasma_Top }),
      note(QuantitativeNeume.PetastiWithIson, {
        time: TimeNeume.Klasma_Bottom,
      }),
      note(Ison, { time: TimeNeume.Hapli }),
      note(Ison, { time: TimeNeume.Dipli }),
      note(Ison, { time: TimeNeume.Tripli }),
      note(Ison, { time: TimeNeume.Tetrapli }),
    ]);

    expect(counts.map((c) => c.duration)).toEqual([2, 2, 2, 3, 4, 5]);
    expect(counts.map((_, i) => startOf(counts, i))).toEqual([
      0, 2, 4, 6, 9, 13,
    ]);
  });

  it('counts dotted vareia rests and gives breath marks zero beats', () => {
    const counts = count([
      note(Ison),
      note(QuantitativeNeume.VareiaDotted),
      note(QuantitativeNeume.VareiaDotted2),
      note(QuantitativeNeume.Breath),
      note(Ison),
    ]);

    expect(counts.map((c) => c.duration)).toEqual([1, 1, 2, 0, 1]);
    expect(startOf(counts, 4)).toBe(4);
  });
});

describe('countBeats zero-beat elements', () => {
  it('gives martyria, text, mode keys, tempo and drop caps no beats', () => {
    const tempo = new TempoElement();
    tempo.neume = TempoSign.Quick;

    const counts = count([
      new ModeKeyElement(),
      new DropCapElement(),
      note(Ison),
      martyria(),
      new TextBoxElement(),
      new RichTextBoxElement(),
      tempo,
      note(Oligon),
    ]);

    expect(counts.map((c) => c.duration)).toEqual([0, 0, 1, 0, 0, 0, 0, 1]);
    expect(counts.map((c) => c.atoms.length)).toEqual([0, 0, 1, 0, 0, 0, 0, 1]);
    expect(counts.map((_, i) => startOf(counts, i))).toEqual([
      0, 0, 0, 1, 1, 1, 1, 1,
    ]);
  });
});

describe('countBeats gorgon family', () => {
  it('splits one beat between a gorgon note and the note before it', () => {
    const counts = count([
      note(Ison),
      note(Apostrophos, { gorgon: GorgonNeume.Gorgon_Top }),
      note(Ison),
    ]);

    expect(counts.map((c) => c.duration)).toEqual([0.5, 0.5, 1]);
    expect(counts.map((_, i) => startOf(counts, i))).toEqual([0, 0.5, 1]);
  });

  it('applies dotted gorgons unevenly', () => {
    const left = count([
      note(Ison),
      note(Apostrophos, { gorgon: GorgonNeume.GorgonDottedLeft }),
    ]);
    const right = count([
      note(Ison),
      note(Apostrophos, { gorgon: GorgonNeume.GorgonDottedRight }),
    ]);

    expect(left.map((c) => c.duration)).toEqual([2 / 3, 1 / 3]);
    expect(right.map((c) => c.duration)).toEqual([1 / 3, 2 / 3]);
  });

  it('fits three notes into one beat with a digorgon', () => {
    const counts = count([
      note(Ison),
      note(Apostrophos, { gorgon: GorgonNeume.Digorgon }),
      note(Apostrophos),
      note(Ison),
    ]);

    expect(beatsBetween(counts, START, after(2))).toBe(1);
    expect(startOf(counts, 3)).toBe(1);
  });

  it('fits four notes into one beat with a trigorgon', () => {
    const counts = count([
      note(Ison),
      note(Apostrophos, { gorgon: GorgonNeume.Trigorgon }),
      note(Apostrophos),
      note(Apostrophos),
    ]);

    expect(counts.map((c) => c.duration)).toEqual([0.25, 0.25, 0.25, 0.25]);
  });

  it('gives the oligon an extra beat with an argon', () => {
    const counts = count([
      note(Ison),
      note(KentemataPlusOligon, { gorgon: GorgonNeume.Argon }),
    ]);

    expect(counts[0].duration).toBe(0.5);
    expect(counts[1].atoms).toEqual([0.5, 2]);
    expect(counts[1].splitOffset).toBe(0.5);
  });

  it('reaches back across a martyria to the previous note', () => {
    const counts = count([
      note(Ison),
      martyria(),
      note(Apostrophos, { gorgon: GorgonNeume.Gorgon_Top }),
    ]);

    expect(counts.map((c) => c.duration)).toEqual([0.5, 0, 0.5]);
  });
});

describe('countBeats split-point neumes', () => {
  it('splits a running elaphron before its second note', () => {
    const counts = count([note(Oligon), note(RunningElaphron)]);

    expect(counts[0].duration).toBe(0.5);
    expect(counts[1].atoms).toEqual([0.5, 1]);
    expect(counts[1].splitOffset).toBe(0.5);
    expect(beatsBetween(counts, START, inside(1))).toBe(1);
    expect(beatsBetween(counts, inside(1), after(1))).toBe(1);
  });

  it('gives every split-point neume a split offset', () => {
    const neumes = [
      Hyporoe,
      KentemataPlusOligon,
      OligonPlusHyporoe,
      PetastiPlusHyporoe,
      PetastiPlusRunningElaphron,
      RunningElaphron,
      OligonPlusHyporoePlusKentemata,
      OligonPlusRunningElaphronPlusKentemata,
    ];

    for (const neume of neumes) {
      const counts = count([note(Ison), note(neume)]);
      expect(counts[1].splitOffset, neume).toBe(counts[1].atoms[0]);
    }
  });

  it('splits a hyporoe and kentemata + oligon between whole beats', () => {
    const counts = count([note(Hyporoe), note(KentemataPlusOligon)]);

    expect(counts.map((c) => c.atoms)).toEqual([
      [1, 1],
      [1, 1],
    ]);
    expect(counts.map((c) => c.splitOffset)).toEqual([1, 1]);
  });

  it('splits oligon + running elaphron + kentemata after its first note', () => {
    const counts = count([
      note(Ison),
      note(OligonPlusRunningElaphronPlusKentemata, {
        gorgon: GorgonNeume.Gorgon_Top,
      }),
    ]);

    expect(counts[0].duration).toBe(0.5);
    expect(counts[1].atoms).toEqual([0.5, 0.5, 0.5]);
    expect(counts[1].splitOffset).toBe(0.5);
  });

  it('has no split point in other multi-note neumes', () => {
    const counts = count([
      note(DoubleApostrophos),
      note(OligonPlusApostrophosPlusKentemata),
    ]);

    expect(counts.map((c) => c.atoms.length)).toEqual([2, 2]);
    expect(counts.map((c) => c.splitOffset)).toEqual([undefined, undefined]);
    expect(beatsBetween(counts, START, inside(0))).toBeNull();
  });
});

describe('countBeats with a koronis', () => {
  it('counts the written beats, not the longer hold of playback', () => {
    const counts = count([
      note(Oligon, { koronis: true }),
      note(Oligon, { koronis: true, time: TimeNeume.Klasma_Top }),
      note(Ison, { koronis: true }),
      note(Apostrophos, { gorgon: GorgonNeume.Gorgon_Top, koronis: true }),
    ]);

    expect(counts.map((c) => c.duration)).toEqual([1, 2, 0.5, 0.5]);
  });

  it('keeps the split offset of a split-point neume', () => {
    const counts = count([note(Hyporoe, { koronis: true })]);

    expect(counts[0]).toMatchObject({ atoms: [1, 1], splitOffset: 1 });
  });
});

describe('countBeats unknown cases', () => {
  it('treats clashing gorgons as unknown without poisoning later spans', () => {
    const counts = count([
      note(Ison),
      note(Ison, { gorgon: GorgonNeume.Gorgon_Top }),
      note(Ison, { gorgon: GorgonNeume.Gorgon_Top }),
      note(Ison),
    ]);

    expect(startOf(counts, 1)).toBe(0.5);
    expect(counts[1]).toMatchObject({
      duration: null,
      atoms: [null],
    });
    expect(startOf(counts, 2)).toBeNull();
    expect(beatsBetween(counts, START, after(1))).toBeNull();
    expect(beatsBetween(counts, after(1), after(3))).toBe(1.5);
  });

  it('treats the dotted trigorgons as unknown', () => {
    const counts = count([
      note(Ison),
      note(Apostrophos, { gorgon: GorgonNeume.TrigorgonDottedLeft1 }),
      note(Apostrophos),
      note(Apostrophos),
      note(Ison),
    ]);

    expect(counts.map((c) => c.duration)).toEqual([null, null, null, null, 1]);
  });

  it('treats a gorgon that runs past the last note as unknown', () => {
    const counts = count([
      note(Ison),
      note(Apostrophos, { gorgon: GorgonNeume.Digorgon }),
      martyria(),
    ]);

    expect(counts.map((c) => c.duration)).toEqual([null, null, 0]);
  });

  it('treats a gorgon taking time from a breath mark as unknown', () => {
    const counts = count([
      note(Ison),
      note(QuantitativeNeume.Cross),
      note(Apostrophos, { gorgon: GorgonNeume.Gorgon_Bottom }),
    ]);

    expect(counts[1]).toMatchObject({
      duration: null,
    });
    expect(counts[2].duration).toBe(0.5);
  });

  it('treats a note left a rounding error above zero as unknown', () => {
    // 1 - 2/3 - 1/3 is not exactly 0 in floating point.
    const counts = count([
      note(Ison),
      note(Ison, { gorgon: GorgonNeume.GorgonDottedLeft }),
      note(Ison, { gorgon: GorgonNeume.GorgonDottedLeft }),
    ]);

    expect(counts[1]).toMatchObject({
      atoms: [null],
    });
  });

  it('treats gorgons on neighboring notes as unknown', () => {
    const counts = count([
      note(Ison),
      note(Apostrophos, { gorgon: GorgonNeume.Gorgon_Top }),
      note(Apostrophos, { gorgon: GorgonNeume.Gorgon_Top }),
    ]);

    expect(counts[1].duration).toBeNull();
  });
});

describe('beatsBetween', () => {
  it('returns zero for an empty span', () => {
    const counts = count([note(Ison), note(Ison)]);

    expect(beatsBetween(counts, after(0), after(0))).toBe(0);
    expect(beatsBetween(counts, START, after(1))).toBe(2);
  });

  it('rejects a span that runs backwards', () => {
    const counts = count([note(Ison), note(Ison)]);

    expect(() => beatsBetween(counts, after(1), after(0))).toThrow();
  });
});

describe('getTotalBeats', () => {
  it('adds the beats as counted with the notes around them', () => {
    const counts = count([
      note(Ison, { time: TimeNeume.Klasma_Top }),
      martyria(),
      note(Ison),
      note(Apostrophos, { gorgon: GorgonNeume.Gorgon_Top }),
    ]);

    expect(getTotalBeats(counts)).toBe(3);
    expect(getTotalBeats(counts.slice(0, 3))).toBe(2.5);
  });

  it('is unknown if any beats are', () => {
    const counts = count([
      note(Ison),
      note(Apostrophos, { gorgon: GorgonNeume.Digorgon }),
    ]);

    expect(getTotalBeats(counts)).toBeNull();
  });

  it('is undefined if nothing takes time', () => {
    expect(getTotalBeats(count([martyria()]))).toBeUndefined();
    expect(getTotalBeats([])).toBeUndefined();
  });
});

describe('countBeats corpus measures', () => {
  it('counts 3+3+2 (Euchologion, Reposed, Dismissal Hymn 64-71)', () => {
    const counts = count([
      note(Apostrophos),
      note(Oligon), // 1: double bar before
      note(Ison),
      note(Apostrophos),
      note(Ison, { time: TimeNeume.Klasma_Top }), // 4: theseos before
      martyria(),
      note(Apostrophos),
      note(Oligon), // 7: theseos before
      note(Oligon),
      note(Oligon), // 9: double bar before
    ]);

    expect(parts(counts, [after(0), after(3), after(6), after(8)])).toEqual([
      3, 3, 2,
    ]);
  });

  it('counts 2+3+2 (Anastasimatarion, Dismissal Hymn 1, 28-35)', () => {
    const counts = count([
      note(Elaphron),
      note(Oligon),
      note(Ison), // 2: double bar before
      note(Kentemata),
      note(Ison, { time: TimeNeume.Klasma_Top }), // 4: theseos before
      martyria(),
      note(Apostrophos),
      note(Oligon), // 7: theseos before
      note(Ison),
      note(OligonPlusKentimaAbove), // 9: double bar before
    ]);

    expect(parts(counts, [after(1), after(3), after(6), after(8)])).toEqual([
      2, 3, 2,
    ]);
  });

  it('counts 1+4+3+2 from a split point (Exapostilaria Arvanitis 132-143)', () => {
    const counts = count([
      note(OligonPlusKentimaAbove, { gorgon: GorgonNeume.GorgonDottedLeft }),
      note(Apostrophos),
      note(RunningElaphron), // 2: double bar inside
      note(Ison), // 3: theseos before
      note(Ison, { gorgon: GorgonNeume.Gorgon_Top }),
      note(Ison),
      note(OligonPlusApostrophosPlusKentemata, {
        gorgon: GorgonNeume.Gorgon_Top,
      }),
      note(Apostrophos),
      note(Apostrophos, { time: TimeNeume.Klasma_Top }), // 8: theseos before
      martyria(),
      note(Apostrophos),
      note(OligonPlusKentima), // 11: theseos before
      note(Oligon),
      note(Oligon), // 13: double bar before
    ]);

    const boundaries = [inside(2), after(2), after(7), after(10), after(12)];

    expect(parts(counts, boundaries)).toEqual([1, 4, 3, 2]);
    expect(beatsBetween(counts, inside(2), after(12))).toBe(10);
  });
});
