import { describe, expect, it } from 'vitest';

import {
  BarHeight,
  BarLineBreak,
  BarMartyriaPlacement,
  BarMeasureSides,
  BarRole,
  BarStylePreset,
  BarUnbarredStretch,
  createBar,
} from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import {
  AlternateLineElement,
  DropCapElement,
  MartyriaElement,
  ModeKeyElement,
  NoteElement,
  TextBoxElement,
} from '@/models/Element';
import {
  GorgonNeume,
  MeasureBar,
  MeasureNumber,
  QuantitativeNeume,
  TimeNeume,
} from '@/models/Neumes';
import { PageSetup } from '@/models/PageSetup';
import { Score } from '@/models/Score';

import { applyBarChanges } from './BarEditing';
import type { BeatBoundary, ElementBeatCount } from './BeatCounting';
import { countBeats, recountBeats, sameBeatCount } from './BeatCounting';
import {
  findImplicitMeasureAt,
  findImplicitMeasuresAround,
  getAllMeasures,
} from './ImplicitMeasures';
import type { BarChanges } from './LegacyBars';
import {
  applyLegacyBarFields,
  applyStaffBarFields,
  getBarGeneration,
  getBarSettlements,
  getLastBarAnalysis,
  getLastImplicitMeasures,
  getOverrideClears,
  getPendingNumberChanges,
  recordBarEdits,
} from './LegacyBars';
import type { BarStyle } from './MeasureDerivation';
import {
  deriveMeasures,
  findMeasureBreaks,
  isLongMeasure,
  rederiveMeasures,
} from './MeasureDerivation';
import { findMeasureAtElement } from './MeasureFeedback';

// Incremental bar passes must give exactly what a full pass gives. These
// tests edit random scores and compare the two after every edit.

function random(seed: number) {
  let state = seed;
  return (n: number) => {
    state = (state * 16807) % 2147483647;
    return state % n;
  };
}

type Random = ReturnType<typeof random>;

const neumes = [
  QuantitativeNeume.Ison,
  QuantitativeNeume.Oligon,
  QuantitativeNeume.Apostrophos,
  // Split points take bars inside them.
  QuantitativeNeume.Hyporoe,
  QuantitativeNeume.RunningElaphron,
];

const gorgons = [
  null,
  null,
  null,
  GorgonNeume.Gorgon_Top,
  GorgonNeume.Digorgon,
  GorgonNeume.Trigorgon,
  GorgonNeume.GorgonDottedLeft,
];

function randomBar(rand: Random) {
  const bar = createBar(
    rand(3) === 0 ? BarRole.Subdivision : BarRole.MeasureEdge,
  );
  if (rand(10) === 0) {
    bar.glyph = MeasureBar.MeasureBarDouble;
  }
  if (rand(10) === 0) {
    bar.offsetX = rand(5);
  }
  // Only the Not Printed style uses it.
  bar.startsMeasure = bar.role === BarRole.MeasureEdge && rand(2) === 0;
  return bar;
}

function randomNote(rand: Random) {
  const note = new NoteElement();
  note.quantitativeNeume = neumes[rand(neumes.length)];
  note.gorgonNeume = gorgons[rand(gorgons.length)];
  note.timeNeume = rand(6) === 0 ? TimeNeume.Klasma_Top : null;
  note.koronis = rand(40) === 0;
  note.measureNumber = rand(12) === 0 ? MeasureNumber.Three : null;
  note.measureNumberPending = rand(25) === 0;
  note.barAfter = rand(3) === 0 ? randomBar(rand) : null;
  note.barInside = rand(8) === 0 ? randomBar(rand) : null;
  return note;
}

function sectionMarker() {
  const marker = new TextBoxElement();
  marker.runningMarkerRole = 'section';
  marker.content = 'Section';
  return marker;
}

function randomElement(rand: Random): ScoreElement {
  const kind = rand(40);
  if (kind < 3) {
    const martyria = new MartyriaElement();
    martyria.alignRight = kind === 0;
    martyria.barAfter = rand(3) === 0 ? randomBar(rand) : null;
    return martyria;
  }
  if (kind === 4) {
    return new ModeKeyElement();
  }
  if (kind === 3) {
    const dropCap = new DropCapElement();
    dropCap.barAfter = rand(3) === 0 ? randomBar(rand) : null;
    return dropCap;
  }
  return randomNote(rand);
}

function randomScore(rand: Random, length: number) {
  const elements: ScoreElement[] = [];
  for (let i = 0; i < length; i++) {
    elements.push(
      i > 0 && i % 150 === 0 ? sectionMarker() : randomElement(rand),
    );
  }
  return elements;
}

function drawn(elements: readonly ScoreElement[]) {
  return elements.map((element) => {
    const holder = element as NoteElement;
    return [
      holder.measureBarLeft,
      holder.measureBarRight,
      holder.lineBreakBarEnd,
      holder.lineBreakBarStart,
      holder.measureBarLeftOffsetX,
      holder.measureBarRightOffsetX,
      holder.computedMeasureNumber,
      holder.closingBarAfter != null,
      holder.closingBarInside != null,
    ].join();
  });
}

// The two-beat measures of the last pass, which later passes then keep up to
// date. Finding the one at each element gives those a walk of the staff finds.
function implicitMeasures(elements: readonly ScoreElement[]) {
  const implicit = getLastImplicitMeasures(elements);
  if (implicit === null) {
    return null;
  }
  const measures = getAllMeasures(implicit);
  elements.forEach((_, index) => {
    const measure = findMeasureAtElement(measures, index);
    expect(findImplicitMeasureAt(implicit, index), `element ${index}`).toEqual(
      measure?.implicit ? measure : null,
    );
  });
  // The measures on the two sides of a bar.
  for (const { position } of implicit.derivation.edges) {
    const same = (other: BeatBoundary) =>
      other.index === position.index && other.position === position.position;
    expect(findImplicitMeasuresAround(implicit, position)).toEqual({
      before:
        measures.find((measure) => measure.implicit && same(measure.end)) ??
        null,
      after:
        measures.find((measure) => measure.implicit && same(measure.start)) ??
        null,
    });
  }
  expect(implicit.leftovers).toEqual(
    measures.filter(
      ({ implicit, warnings }) => implicit && warnings.length > 0,
    ),
  );
  return { breaks: implicit.breaks, measures };
}

// An edit at `index`: returns the objects it changed, as the editor reports
// them to layout.
function randomEdit(rand: Random, elements: ScoreElement[]): ScoreElement[] {
  const index = rand(elements.length);
  const element = elements[index];
  const note = element instanceof NoteElement ? element : null;
  switch (rand(13)) {
    case 0: {
      const inserted = randomElement(rand);
      elements.splice(index, 0, inserted);
      return [inserted];
    }
    case 1:
      elements.splice(index, 1);
      return [];
    case 2: {
      const inserted = [randomNote(rand), randomNote(rand), randomNote(rand)];
      elements.splice(index, rand(3), ...inserted);
      return inserted;
    }
    case 3:
      element.barAfter = element.barAfter == null ? randomBar(rand) : null;
      return [element];
    case 4:
      if (note) {
        note.barInside = note.barInside == null ? randomBar(rand) : null;
      }
      return [element];
    case 5:
      if (note) {
        note.gorgonNeume = gorgons[rand(gorgons.length)];
      }
      return [element];
    case 6:
      if (note) {
        note.measureNumber =
          note.measureNumber == null ? MeasureNumber.Four : null;
      }
      return [element];
    case 7:
      if (note) {
        note.quantitativeNeume = neumes[rand(neumes.length)];
        note.timeNeume = rand(2) === 0 ? TimeNeume.Klasma_Top : null;
      }
      return [element];
    case 8:
      if (element instanceof MartyriaElement) {
        element.alignRight = !element.alignRight;
      }
      return [element];
    case 10:
      if (note) {
        note.measureNumberPending = !note.measureNumberPending;
      }
      return [element];
    case 9: {
      // A section marker comes or goes.
      if (element instanceof TextBoxElement) {
        elements.splice(index, 1);
        return [];
      }
      const marker = sectionMarker();
      elements.splice(index, 0, marker);
      return [marker];
    }
    default:
      // An edit that changes nothing the bars read, such as a lyric.
      return [element];
  }
}

const styles = [
  {
    barStylePreset: BarStylePreset.Karas,
    barUnbarredStretch: BarUnbarredStretch.Measure,
    barNumberEveryMeasure: true,
  },
  {
    barStylePreset: BarStylePreset.SimonosPetras,
    barUnbarredStretch: BarUnbarredStretch.Unmarked,
    barMeasureSides: BarMeasureSides.Both,
    barNumberEveryMeasure: true,
  },
  {
    barStylePreset: BarStylePreset.Karas,
    barUnbarredStretch: BarUnbarredStretch.Unmarked,
    barMartyriaPlacement: BarMartyriaPlacement.After,
    barLineBreak: BarLineBreak.Start,
  },
  {
    barStylePreset: BarStylePreset.None,
    barUnbarredStretch: BarUnbarredStretch.Unmarked,
    barMartyriaPlacement: BarMartyriaPlacement.After,
  }, // Counted numbers on typed neumes only.
  {
    barStylePreset: BarStylePreset.Karas,
    barUnbarredStretch: BarUnbarredStretch.Measure,
    barNumberEveryMeasure: false,
  },
  {
    barStylePreset: BarStylePreset.NotPrinted,
    barUnbarredStretch: BarUnbarredStretch.Unmarked,
  },
  {
    barStylePreset: BarStylePreset.Custom,
    barUnbarredStretch: BarUnbarredStretch.Unmarked,
    barMeasureSides: BarMeasureSides.End,
    barPrintBeatNumbers: false,
  },
];

function pageSetup(overrides: Partial<PageSetup>) {
  return Object.assign(new PageSetup(), overrides);
}

describe('incremental bar passes', () => {
  styles.forEach((overrides, styleIndex) => {
    it(`match a full pass after random edits (style ${styleIndex})`, () => {
      const style = pageSetup(overrides);
      for (let seed = 1; seed <= 4; seed++) {
        const rand = random(seed * 7919 + styleIndex);
        const elements = randomScore(rand, 600);
        // A bar before the first element comes and goes.
        let startBar = seed % 2 === 0 ? randomBar(rand) : null;
        const pass = (changes?: BarChanges) =>
          applyLegacyBarFields(elements, style, changes, startBar);
        pass();

        for (let step = 0; step < 60; step++) {
          const drawnBefore = drawn(elements);
          const before = new Map(
            elements.map((element, i) => [element, drawnBefore[i]]),
          );
          const changes: BarChanges = {
            generation: getBarGeneration(elements)!,
            objects: randomEdit(rand, elements),
          };
          if (rand(4) === 0) {
            startBar = startBar == null ? randomBar(rand) : null;
          }
          const changed = pass(changes);
          const incremental = drawn(elements);
          const analysis = JSON.stringify(getLastBarAnalysis(elements));
          const implicit = implicitMeasures(elements);

          // Layout re-lays out the edited elements and those reported.
          const edited = new Set(changes.objects);
          incremental.forEach((state, i) => {
            const element = elements[i];
            if (before.get(element) !== state && !edited.has(element)) {
              expect(changed.has(element), `step ${step}`).toBe(true);
            }
          });

          expect(pass().size).toBe(0);
          expect(drawn(elements)).toEqual(incremental);
          expect(JSON.stringify(getLastBarAnalysis(elements))).toBe(analysis);
          expect(implicitMeasures(elements)).toEqual(implicit);
        }
      }
    });
  });

  it('redoes only the start of the staff when the start bar changes', () => {
    const style = pageSetup(styles[0]);
    const elements = Array.from({ length: 100 }, () => new NoteElement());
    applyLegacyBarFields(elements, style);
    const { counts } = getLastBarAnalysis(elements)!;

    const changed = applyLegacyBarFields(
      elements,
      style,
      { generation: getBarGeneration(elements)!, objects: [] },
      createBar(BarRole.MeasureEdge),
    );

    expect([...changed]).toEqual([elements[0]]);
    expect(elements[0].measureBarLeft).not.toBeNull();
    // A full pass counts every element again.
    expect(getLastBarAnalysis(elements)!.counts[99]).toBe(counts[99]);
  });

  it('does nothing when nothing changed', () => {
    const style = pageSetup(styles[0]);
    const elements = randomScore(random(5), 300);
    applyLegacyBarFields(elements, style);
    const analysis = getLastBarAnalysis(elements);

    const changed = applyLegacyBarFields(elements, style, {
      generation: getBarGeneration(elements)!,
      objects: [],
    });

    expect(changed.size).toBe(0);
    expect(getLastBarAnalysis(elements)).toBe(analysis);
  });

  it('redoes everything after a pass the changes do not follow', () => {
    const style = pageSetup(styles[0]);
    const elements = randomScore(random(6), 300);
    applyLegacyBarFields(elements, style);
    const generation = getBarGeneration(elements)!;
    applyLegacyBarFields(elements, style);

    // An edit the changes leave out is still drawn.
    elements[10].barAfter = createBar(BarRole.MeasureEdge);
    applyLegacyBarFields(elements, style, { generation, objects: [] });
    const incremental = drawn(elements);
    applyLegacyBarFields(elements, style);

    expect(drawn(elements)).toEqual(incremental);
  });

  it('gives every pass a new generation, even one that changes nothing', () => {
    const style = pageSetup(styles[0]);
    const elements = randomScore(random(7), 300);
    applyLegacyBarFields(elements, style);
    const generation = getBarGeneration(elements)!;

    applyLegacyBarFields(elements, style, { generation, objects: [] });

    expect(getBarGeneration(elements)).not.toBe(generation);
  });

  it("draws the bars of a note's first alternate line", () => {
    const style = pageSetup(styles[0]);
    const elements = randomScore(random(8), 300);
    applyStaffBarFields({ elements, startBar: null }, style);
    const note = elements.find(
      (element) =>
        element instanceof NoteElement && element.alternateLines.length === 0,
    ) as NoteElement;

    // Adding an alternate line reports the note's list of them, not the
    // note.
    const alternateLine = new AlternateLineElement();
    alternateLine.elements = [new NoteElement(), new NoteElement()];
    alternateLine.elements[0].barAfter = createBar(BarRole.MeasureEdge);
    note.alternateLines.push(alternateLine);
    const changed = applyStaffBarFields({ elements, startBar: null }, style, {
      generation: getBarGeneration(elements)!,
      objects: [note.alternateLines, alternateLine],
    });

    expect(changed.has(note)).toBe(true);
    const incremental = drawn(alternateLine.elements);
    expect(
      (alternateLine.elements[1] as NoteElement).measureBarLeft,
    ).not.toBeNull();
    applyStaffBarFields({ elements, startBar: null }, style);
    expect(drawn(alternateLine.elements)).toEqual(incremental);
  });
});

describe('edits beside a mode key', () => {
  it('redraw the bar before it when the neume between is deleted', () => {
    const elements: ScoreElement[] = [0, 1, 2, 3, 4].map(() => {
      const note = new NoteElement();
      note.quantitativeNeume = QuantitativeNeume.Ison;
      return note;
    });
    elements.splice(3, 0, new ModeKeyElement());
    elements[1].barAfter = createBar(BarRole.Subdivision);
    // The notes under it reach past the mode key once the neume is gone.
    (elements[0] as NoteElement).gorgonNeume = GorgonNeume.Trigorgon;
    const style = pageSetup(styles[3]);
    applyLegacyBarFields(elements, style);

    const generation = getBarGeneration(elements)!;
    elements.splice(2, 1);
    applyLegacyBarFields(elements, style, { generation, objects: [] });

    const incremental = drawn(elements);
    expect(applyLegacyBarFields(elements, style).size).toBe(0);
    expect(drawn(elements)).toEqual(incremental);
  });
});

describe('recountBeats', () => {
  it('matches countBeats around edits, including gorgons near them', () => {
    const rand = random(11);
    const elements = randomScore(rand, 400);
    elements.forEach((element, index) => (element.index = index));
    let counts = countBeats(elements);

    for (let step = 0; step < 100; step++) {
      const previousLength = elements.length;
      const first = rand(elements.length);
      const removed = rand(3);
      const inserted = Array.from({ length: rand(3) }, () => randomNote(rand));
      elements.splice(first, removed, ...inserted);
      const end = first + inserted.length;

      const {
        counts: recounted,
        from,
        to,
      } = recountBeats(
        elements,
        counts,
        first,
        end,
        end - (elements.length - previousLength),
      );
      elements.forEach((element, index) => (element.index = index));
      const fresh = countBeats(elements);

      expect(recounted).toEqual(fresh);
      expect(from).toBeLessThanOrEqual(first);
      expect(to).toBeGreaterThanOrEqual(end);
      counts = recounted;
    }
  });
});

describe('rederiveMeasures', () => {
  it('returns null for an edit across a measure break', () => {
    const style = styles[0];
    const elements = randomScore(random(3), 400);
    elements.forEach((element, index) => (element.index = index));
    const counts = countBeats(elements);
    const derivation = deriveMeasures(
      { elements, startBar: null },
      style,
      counts,
    );

    expect(
      rederiveMeasures(
        elements,
        style,
        counts,
        derivation,
        { from: 140, to: 160, shift: 0 },
        [150, 300],
      ),
    ).toBeNull();
  });
});

// Scores with few bars, where windows cannot stop at a nearby bar: they must
// stay bounded by beats, and measures crossing their edges are long.

// A note without bars or numbers.
function plainNote(rand: Random) {
  const note = new NoteElement();
  note.quantitativeNeume = neumes[rand(neumes.length)];
  note.gorgonNeume = rand(4) === 0 ? gorgons[rand(gorgons.length)] : null;
  note.timeNeume = rand(6) === 0 ? TimeNeume.Klasma_Top : null;
  note.koronis = rand(60) === 0;
  return note;
}

function plainElement(rand: Random): ScoreElement {
  if (rand(40) === 0) {
    const martyria = new MartyriaElement();
    martyria.alignRight = rand(2) === 0;
    return martyria;
  }
  return plainNote(rand);
}

interface SparseScenario {
  name: string;
  // Marks element i of a score of `length` elements.
  mark: (element: ScoreElement, i: number, length: number) => void;
}

const edge = () => createBar(BarRole.MeasureEdge);
const subdivision = () => createBar(BarRole.Subdivision);

const sparseScenarios: SparseScenario[] = [
  { name: 'no bars', mark: () => {} },
  {
    name: 'one bar near the start',
    mark: (element, i) => i === 3 && (element.barAfter = edge()),
  },
  {
    name: 'one bar in the middle',
    mark: (element, i, length) =>
      i === length >> 1 && (element.barAfter = edge()),
  },
  {
    name: 'one bar near the end',
    mark: (element, i, length) =>
      i === length - 4 && (element.barAfter = edge()),
  },
  {
    name: 'subdivisions only',
    mark: (element, i) => i % 7 === 6 && (element.barAfter = subdivision()),
  },
  {
    name: 'numbers only',
    mark: (element, i) => {
      if (i % 25 === 0 && element instanceof NoteElement) {
        element.measureNumber = MeasureNumber.Four;
      }
    },
  },
  {
    name: 'long measures with subdivisions far from bars',
    mark: (element, i) => {
      if (i % 60 === 59) {
        element.barAfter = edge();
      } else if (i % 6 === 5) {
        element.barAfter = subdivision();
      }
    },
  },
];

function sparseScore(rand: Random, length: number, scenario: SparseScenario) {
  const elements: ScoreElement[] = [];
  for (let i = 0; i < length; i++) {
    elements.push(plainElement(rand));
  }
  elements.forEach((element, i) => scenario.mark(element, i, length));
  return elements;
}

interface Edited {
  objects: ScoreElement[];
  from: number;
  to: number;
  shift: number;
}

// A small edit that keeps the score sparse.
function sparseEdit(rand: Random, elements: ScoreElement[]): Edited {
  const index = rand(elements.length);
  const element = elements[index];
  const note = element instanceof NoteElement ? element : null;
  const at = (to: number, shift: number, objects: ScoreElement[]) => ({
    objects,
    from: index,
    to,
    shift,
  });
  switch (rand(10)) {
    case 0: {
      const inserted = plainElement(rand);
      elements.splice(index, 0, inserted);
      return at(index + 1, 1, [inserted]);
    }
    case 1:
      elements.splice(index, 1);
      return at(index, -1, []);
    case 2: {
      const inserted = [plainNote(rand), plainNote(rand)];
      elements.splice(index, 1, ...inserted);
      return at(index + 2, 1, inserted);
    }
    case 3:
      // Bars come and go rarely, so the score stays sparse.
      element.barAfter =
        element.barAfter != null
          ? null
          : rand(4) === 0
            ? edge()
            : rand(2) === 0
              ? subdivision()
              : null;
      return at(index + 1, 0, [element]);
    case 4:
      if (note) {
        note.measureNumber =
          note.measureNumber == null && rand(3) === 0
            ? MeasureNumber.Three
            : null;
      }
      return at(index + 1, 0, [element]);
    case 5:
      if (note) {
        note.gorgonNeume = gorgons[rand(gorgons.length)];
      }
      return at(index + 1, 0, [element]);
    case 6:
      if (note) {
        note.quantitativeNeume = neumes[rand(neumes.length)];
        note.timeNeume = rand(2) === 0 ? TimeNeume.Klasma_Top : null;
      }
      return at(index + 1, 0, [element]);
    default:
      return at(index + 1, 0, [element]);
  }
}

const sparseStyles: BarStyle[] = [
  styles[0],
  styles[1],
  styles[2],
  styles[3],
  styles[5],
];

describe('incremental bar passes on sparse scores', () => {
  sparseScenarios.forEach((scenario, scenarioIndex) => {
    sparseStyles.forEach((overrides, styleIndex) => {
      it(`match a full pass: ${scenario.name} (style ${styleIndex})`, () => {
        const style = pageSetup(overrides);
        const rand = random(scenarioIndex * 101 + styleIndex + 1);
        const elements = sparseScore(rand, 800, scenario);
        applyLegacyBarFields(elements, style);

        for (let step = 0; step < 40; step++) {
          const generation = getBarGeneration(elements)!;
          let { objects } = sparseEdit(rand, elements);
          // A mode key comes or goes.
          if (step % 5 === 0) {
            const index = rand(elements.length);
            if (elements[index] instanceof ModeKeyElement) {
              elements.splice(index, 1);
            } else {
              const modeKey = new ModeKeyElement();
              elements.splice(index, 0, modeKey);
              objects = [...objects, modeKey];
            }
          }
          applyLegacyBarFields(elements, style, { generation, objects });
          const incremental = drawn(elements);
          const analysis = JSON.stringify(getLastBarAnalysis(elements));
          const implicit = implicitMeasures(elements);

          applyLegacyBarFields(elements, style);
          expect(drawn(elements), `step ${step}`).toEqual(incremental);
          expect(JSON.stringify(getLastBarAnalysis(elements))).toBe(analysis);
          expect(implicitMeasures(elements)).toEqual(implicit);
        }
      });
    });
  });
});

// The positions whose counts differ, widening [from, to).
function widenToCounts(
  edited: Edited,
  before: readonly ElementBeatCount[],
  after: readonly ElementBeatCount[],
) {
  let { from, to } = edited;
  for (let position = 0; position < from; position++) {
    if (!sameBeatCount(before[position], after[position])) {
      from = position;
      break;
    }
  }
  for (let position = after.length - 1; position >= to; position--) {
    if (!sameBeatCount(before[position - edited.shift], after[position])) {
      to = position + 1;
      break;
    }
  }
  return { from, to, shift: edited.shift };
}

describe('rederiveMeasures on sparse scores', () => {
  sparseScenarios.forEach((scenario, scenarioIndex) => {
    sparseStyles.forEach((style, styleIndex) => {
      it(`stays within 12 beats of the edit: ${scenario.name} (style ${styleIndex})`, () => {
        const rand = random(scenarioIndex * 37 + styleIndex + 5);
        const elements = sparseScore(rand, 1500, scenario);
        elements.forEach((element, index) => (element.index = index));
        let counts = countBeats(elements);
        const startBar = styleIndex % 2 === 0 ? randomBar(rand) : null;
        const derive = (beats: ElementBeatCount[]) =>
          deriveMeasures({ elements, startBar }, style, beats);
        let derivation = derive(counts);

        for (let step = 0; step < 60; step++) {
          const edited = sparseEdit(rand, elements);
          elements.forEach((element, index) => (element.index = index));
          const recounted = countBeats(elements);
          const edit = widenToCounts(edited, counts, recounted);
          const full = derive(recounted);
          const result = rederiveMeasures(
            elements,
            style,
            recounted,
            derivation,
            edit,
            findMeasureBreaks(elements),
            startBar,
          );

          expect(result, `step ${step}`).not.toBeNull();
          expect(JSON.stringify(result!.derivation)).toBe(JSON.stringify(full));
          // About 12 beats on each side of the edit, not the section.
          expect(result!.end - result!.first).toBeLessThan(
            edit.to - edit.from + 80,
          );
          counts = recounted;
          derivation = full;
        }
      });
    });
  });
});

describe('long measures', () => {
  it('are found across a window edge after edits far from any bar', () => {
    const style = pageSetup({ ...styles[0], barHeight: BarHeight.Full });
    const elements: ScoreElement[] = [];
    for (let i = 0; i < 400; i++) {
      const note = new NoteElement();
      note.quantitativeNeume = QuantitativeNeume.Ison;
      if (i === 5 || i === 395) {
        note.barAfter = createBar(BarRole.MeasureEdge);
      } else if (i > 5 && i % 4 === 3) {
        note.barAfter = createBar(BarRole.Subdivision);
      }
      elements.push(note);
    }
    applyLegacyBarFields(elements, style);
    const [, long] = getLastBarAnalysis(elements)!.derivation.measures;
    expect(isLongMeasure(long)).toBe(true);
    expect(long).toMatchObject({ beats: null, subdivisions: [] });

    // Single outer bars, theseis inside.
    expect(elements[5].barAfter).not.toBeNull();
    expect((elements[6] as NoteElement).measureBarLeft).toBe(
      MeasureBar.MeasureBarRight,
    );
    expect((elements[8] as NoteElement).measureBarLeft).toBe(
      MeasureBar.MeasureBarTheseos,
    );

    // Shorten it to 12 beats: it counts again and gets double outer bars.
    const generation = getBarGeneration(elements)!;
    const removed = elements.splice(17, 395 - 17);
    applyLegacyBarFields(elements, style, { generation, objects: removed });
    const [, short] = getLastBarAnalysis(elements)!.derivation.measures;
    expect(short).toMatchObject({ beats: 12, warnings: [] });
    expect((elements[6] as NoteElement).measureBarLeft).toBe(
      MeasureBar.MeasureBarDouble,
    );
    const incremental = drawn(elements);
    applyLegacyBarFields(elements, style);
    expect(drawn(elements)).toEqual(incremental);
  });

  it('skips a pass for edits that change no bar input', () => {
    const style = pageSetup(styles[0]);
    const elements = randomScore(random(9), 300);
    applyLegacyBarFields(elements, style);
    const analysis = getLastBarAnalysis(elements);

    const lyric = elements.find(
      (element) => element instanceof NoteElement,
    ) as NoteElement;
    lyric.lyrics = 'changed';
    applyLegacyBarFields(elements, style, {
      generation: getBarGeneration(elements)!,
      objects: [lyric],
    });

    expect(getLastBarAnalysis(elements)).toBe(analysis);
  });
});

describe('settling bars after an edit', () => {
  it('moves every bar a full scan would', () => {
    const score = new Score();
    score.pageSetup.barHeight = BarHeight.Half;
    const rand = random(47);
    const { staff } = score;
    staff.elements = randomScore(rand, 400);

    let moved = 0;
    for (let step = 0; step < 400; step++) {
      applyStaffBarFields(staff, score.pageSetup);
      for (let edit = rand(3); edit >= 0; edit--) {
        if (rand(5) === 0) {
          staff.startBar = staff.startBar == null ? randomBar(rand) : null;
          recordBarEdits(score, [staff]);
        } else {
          // Commands that add or remove elements report the list too.
          const { elements } = staff;
          recordBarEdits(score, [...randomEdit(rand, elements), elements]);
        }
      }
      const settlements = getBarSettlements(score);
      recordBarEdits(score, null);
      expect(settlements, `step ${step}`).toEqual(getBarSettlements(score));
      moved += settlements.length;
      applyBarChanges(settlements);
    }
    expect(moved).toBeGreaterThan(50);
  });
});

describe('numbering waiting measures after an edit', () => {
  it('numbers everything a full scan would', () => {
    const score = new Score();
    Object.assign(score.pageSetup, styles[1]);
    const rand = random(77);
    const elements = randomScore(rand, 400);
    // Mostly whole beats, and many measures that wait.
    for (const element of elements) {
      if (element instanceof NoteElement) {
        element.quantitativeNeume = QuantitativeNeume.Ison;
        element.gorgonNeume = null;
        element.measureNumberPending = rand(5) === 0;
      }
    }
    score.staff.elements = elements;
    const apply = (changes: ReturnType<typeof getPendingNumberChanges>) => {
      applyBarChanges(changes.bars);
      for (const { note, ...values } of changes.numbers) {
        Object.assign(note, values);
      }
    };
    apply(getPendingNumberChanges(score));

    let numbered = 0;
    for (let step = 0; step < 500; step++) {
      // Edits before the next layout add up.
      if (rand(4) !== 0) {
        applyStaffBarFields(score.staff, score.pageSetup);
      }
      recordBarEdits(score, randomEdit(rand, elements));
      const changes = getPendingNumberChanges(score);
      recordBarEdits(score, null);
      expect(changes, `step ${step}`).toEqual(getPendingNumberChanges(score));
      numbered += changes.numbers.length;
      apply(changes);
    }
    expect(numbered).toBeGreaterThan(5);
  });
});

describe('clearing matching overrides after an edit', () => {
  // Style 5 does not print bars, so it clears nothing.
  it.each([0, 1, 2, 3, 4])(
    'clears everything a full scan would (style %i)',
    (styleIndex) => {
      const score = new Score();
      Object.assign(score.pageSetup, styles[styleIndex]);
      const rand = random(31 + styleIndex);
      const elements = randomScore(rand, 400);
      // More saved doubles than randomBar gives.
      for (const element of elements) {
        if (element.barAfter != null && rand(3) === 0) {
          element.barAfter = createBar(BarRole.MeasureEdge, {
            glyph: MeasureBar.MeasureBarShortDouble,
          });
        }
      }
      score.staff.elements = elements;
      applyBarChanges(getOverrideClears(score));

      let cleared = 0;
      for (let step = 0; step < 150; step++) {
        applyStaffBarFields(score.staff, score.pageSetup);
        recordBarEdits(score, randomEdit(rand, elements));
        if (rand(3) === 0) {
          // Pasting can bring a saved glyph that the style draws anyway.
          const element = elements[rand(elements.length)];
          element.barAfter = createBar(BarRole.MeasureEdge, {
            glyph: MeasureBar.MeasureBarTop,
          });
          recordBarEdits(score, [element]);
        }
        if (rand(4) === 0) {
          // A second edit before the next layout.
          recordBarEdits(score, randomEdit(rand, elements));
        }
        const clears = getOverrideClears(score);
        cleared += clears.length;
        applyBarChanges(clears);

        recordBarEdits(score, null);
        expect(getOverrideClears(score), `step ${step}`).toEqual([]);
      }
      expect(cleared).toBeGreaterThan(0);
    },
  );
});
