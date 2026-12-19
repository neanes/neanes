import { describe, expect, it } from 'vitest';

import type { Bar } from '@/models/Bar';
import { BarRole, BarStylePreset, createBar } from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import { MartyriaElement, NoteElement } from '@/models/Element';
import { MeasureNumber, QuantitativeNeume } from '@/models/Neumes';

import type { BarList } from './BarEditing';
import { applyBarChanges } from './BarEditing';
import { getOverwriteChanges } from './elementOverwrite';

// "x" a neume, "3" one with that number, "e" one with a split point, "i" one
// with a bar inside it, "M" a martyria. After one: "[" a bar that starts a
// measure, "|" one that does not.
function parse(text: string): BarList & { elements: ScoreElement[] } {
  const elements: ScoreElement[] = [];
  let startBar: Bar | null = null;
  for (const c of text) {
    if ('[|'.includes(c)) {
      const bar = createBar(BarRole.MeasureEdge, { startsMeasure: c === '[' });
      if (elements.length === 0) {
        startBar = bar;
      } else {
        elements.at(-1)!.barAfter = bar;
      }
    } else if (c === 'M') {
      elements.push(new MartyriaElement());
    } else {
      const note = new NoteElement();
      if (c === '3') {
        note.measureNumber = MeasureNumber.Three;
      } else if (c !== 'x') {
        note.quantitativeNeume = QuantitativeNeume.RunningElaphron;
        note.barInside = c === 'i' ? createBar(BarRole.MeasureEdge) : null;
      }
      elements.push(note);
    }
  }
  elements.forEach((element, index) => (element.index = index));
  return { elements, startBar };
}

const mark = (bar: Bar | null) =>
  bar === null ? '' : bar.startsMeasure ? '[' : '|';

const draw = ({ elements, startBar }: BarList) =>
  mark(startBar) +
  elements
    .map((element) => {
      const neume = !(element instanceof NoteElement)
        ? 'M'
        : element.barInside !== null
          ? 'i'
          : element.measureNumber !== null
            ? '3'
            : element.quantitativeNeume === QuantitativeNeume.RunningElaphron
              ? 'e'
              : 'x';
      return neume + mark(element.barAfter);
    })
    .join('');

// Pastes as the editor does: an element of the same type keeps its place and
// takes the pasted neume and number.
function paste(
  preset: BarStylePreset,
  text: string,
  index: number,
  pastedText: string,
) {
  const list = parse(text);
  const pasted = parse(pastedText).elements;
  const { bars, numbers } = getOverwriteChanges(list, index, pasted, {
    barStylePreset: preset,
    barPrintBeatNumbers: true,
  });
  applyBarChanges(bars);
  for (const { note, measureNumber } of numbers) {
    note.measureNumber = measureNumber;
  }
  pasted.forEach((element, i) => {
    const old = list.elements[index + i];
    if (old instanceof NoteElement && element instanceof NoteElement) {
      old.quantitativeNeume = element.quantitativeNeume;
      old.measureNumber = element.measureNumber;
    } else if (old?.elementType !== element.elementType) {
      list.elements[index + i] = element;
    }
  });
  return draw(list);
}

describe('getOverwriteChanges', () => {
  describe.each([BarStylePreset.None, BarStylePreset.Karas])('%s', (preset) => {
    it('replaces the bars between the elements with the pasted ones', () => {
      expect(paste(preset, 'xxxxxx', 1, 'xx|xx')).toBe('xxx|xxx');
      expect(paste(preset, 'xx|x|xxx', 1, 'xxx')).toBe('xxxxxx');
    });

    it('keeps the bars before and after them', () => {
      expect(paste(preset, '|x|xx|x', 0, 'x')).toBe('|x|xx|x');
      expect(paste(preset, 'x|xx|x', 1, 'xx')).toBe('x|xx|x');
    });

    it('keeps the bar after an element of another type', () => {
      expect(paste(preset, 'xx|x', 1, 'M')).toBe('xM|x');
      expect(paste(preset, 'xx|x', 0, 'xM')).toBe('xM|x');
      expect(paste(preset, 'xxxx', 1, 'M|x')).toBe('xM|xx');
    });

    it('moves a bar out of a neume that can no longer hold it', () => {
      expect(paste(preset, 'xix', 1, 'x')).toBe('x|xx');
      expect(paste(preset, 'ix', 0, 'M')).toBe('|Mx');
      expect(paste(preset, 'xix', 0, 'xx')).toBe('xxx');
    });

    it('pastes a bar inside a neume', () => {
      expect(paste(preset, 'xxx', 1, 'i')).toBe('xix');
    });

    it('goes past the end', () => {
      expect(paste(preset, 'xx', 1, 'x|xx')).toBe('xx|xx');
    });
  });

  describe('Not Printed', () => {
    const { NotPrinted } = BarStylePreset;

    it('keeps measures when the passage has none', () => {
      expect(paste(NotPrinted, 'x[xx|x', 1, 'x')).toBe('x[xx|x');
      expect(paste(NotPrinted, 'x[xx|x', 0, 'xxx')).toBe('x[xx|x');
      expect(paste(NotPrinted, 'x[xix', 2, 'x')).toBe('x[x|xx');
    });

    it('replaces the measures that a passage with measures touches', () => {
      expect(paste(NotPrinted, 'x[xxx|xxx', 3, 'x[xx|x')).toBe('xxxx[xx|x');
      expect(paste(NotPrinted, 'xxxx[xxx|', 1, 'x[xx|x')).toBe('xx[xx|xxx');
      expect(paste(NotPrinted, 'x[xx|xxxxx', 3, 'x[xx|x')).toBe('x[xx|x[xx|xx');
    });
  });

  describe('Simonos Petras', () => {
    const { SimonosPetras } = BarStylePreset;

    it('keeps measures and numbers when the passage has none', () => {
      expect(paste(SimonosPetras, 'x[3xx|x', 1, 'x')).toBe('x[3xx|x');
      expect(paste(SimonosPetras, 'x[3xx|x', 0, 'xxxx')).toBe('x[3xx|x');
    });

    it('removes the number of a measure that a pasted one replaces', () => {
      // The bar before the old measure was the user's own, so it stays.
      expect(paste(SimonosPetras, 'x[3xx|xxx', 3, 'x[3xx|')).toBe('x|xxx[3xx|');
    });
  });

  it('changes nothing for the same bars', () => {
    const list = parse('xx|x|x');
    expect(
      getOverwriteChanges(list, 0, parse('xx|xx').elements, {
        barStylePreset: BarStylePreset.None,
        barPrintBeatNumbers: true,
      }).bars,
    ).toHaveLength(1);
  });
});
