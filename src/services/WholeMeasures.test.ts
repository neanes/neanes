import { describe, expect, it } from 'vitest';

import type { Bar } from '@/models/Bar';
import { BarHeight, BarRole, BarStylePreset, createBar } from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import {
  MartyriaElement,
  ModeKeyElement,
  NoteElement,
  TextBoxElement,
} from '@/models/Element';
import { MeasureBar, QuantitativeNeume } from '@/models/Neumes';

import type { BarList } from './BarEditing';
import { applyBarChanges, hasSplitPoint } from './BarEditing';
import { getOverwriteChanges } from './elementOverwrite';
import { getCopiedEndBar, toggleRangeAsMeasure } from './WholeMeasures';

const { Karas, None, SimonosPetras } = BarStylePreset;

// A list as text: "x" a neume, "e" one with a split point, "M" a martyria, "K"
// a mode key, "t" a text box, "|" a bar, ":" a subdivision and "^" a bar above
// the next neume. The selection is in brackets.
function parse(text: string) {
  const list: BarList & { elements: ScoreElement[] } = {
    elements: [],
    startBar: null,
  };
  let inside: Bar | null = null;
  let start = 0;
  let end = 0;
  for (const symbol of text.replaceAll(' ', '')) {
    const last = list.elements.at(-1);
    if (symbol === '[') {
      start = list.elements.length;
    } else if (symbol === ']') {
      end = list.elements.length - 1;
    } else if (symbol === '|' || symbol === ':') {
      const bar = createBar(
        symbol === '|' ? BarRole.MeasureEdge : BarRole.Subdivision,
      );
      if (last === undefined) {
        list.startBar = bar;
      } else {
        last.barAfter = bar;
      }
    } else if (symbol === '^') {
      inside = createBar(BarRole.MeasureEdge);
    } else if (symbol === 'x' || symbol === 'e') {
      const note = new NoteElement();
      note.quantitativeNeume =
        symbol === 'x'
          ? QuantitativeNeume.Ison
          : QuantitativeNeume.RunningElaphron;
      note.barInside = inside;
      inside = null;
      list.elements.push(note);
    } else {
      list.elements.push(
        symbol === 'M'
          ? new MartyriaElement()
          : symbol === 'K'
            ? new ModeKeyElement()
            : new TextBoxElement(),
      );
    }
  }
  return { list, start, end };
}

function draw({ elements, startBar }: BarList) {
  const after = (bar: Bar | null) =>
    bar === null ? '' : bar.role === BarRole.MeasureEdge ? '|' : ':';
  return (
    after(startBar) +
    elements
      .map((element) => {
        const symbol =
          element instanceof NoteElement
            ? (element.barInside === null ? '' : '^') +
              (hasSplitPoint(element) ? 'e' : 'x')
            : element instanceof MartyriaElement
              ? 'M'
              : element instanceof ModeKeyElement
                ? 'K'
                : 't';
        return symbol + after(element.barAfter);
      })
      .join('')
  );
}

describe('toggleRangeAsMeasure', () => {
  function press(text: string, barHeight = BarHeight.Full) {
    const { list, start, end } = parse(text);
    applyBarChanges(toggleRangeAsMeasure(list, start, end, barHeight));
    return draw(list);
  }

  it.each([
    ['between two measures', 'xx|[xx]|xx|', 'xxxxxx|'],
    ['at the start of the staff', '[xx]|xx|', 'xxxx|'],
    ['after a start bar', '|[xx]|xx|', 'xxxx|'],
    ['at the start of a section', 'xx|K[xx]|xx|', 'xx|Kxxxx|'],
    ['with bars on both sides of a martyria', 'xx|M|[xx]|', 'xxMxx'],
    ['with its closing bar after a martyria', 'xx|[xx]M|xx|', 'xxxxMxx|'],
    ['opened by a bar above its first neume', 'xx^[ex]|x', 'xxexx'],
    ['selected with a text box', 'xx|[txx]|', 'xxtxx'],
    ['with a subdivision, which stays', 'xx|[xx:xx]|xx|', 'xxxx:xxxx|'],
  ])('removes the bars of a measure %s', (_, before, after) => {
    expect(press(before)).toBe(after);
  });

  it.each([
    ['an open one', 'xx|[xx]', 'xx|xx|'],
    ['part of one', 'xx|x[xx]|', 'xx|x|xx|'],
    ['one without any bars', 'x[xx]x', 'x|xx|x'],
  ])('makes the neumes a measure: %s', (_, before, after) => {
    expect(press(before)).toBe(after);
  });

  it('leaves several measures as they are', () => {
    expect(press('x|[xx|xx]|x')).toBe('x|xx|xx|x');
  });

  it('leaves the bars of neumes in two sections', () => {
    expect(press('x|[xKx]|x')).toBe('x|xKx|x');
    expect(press('x|[xtKx]|x')).toBe('x|xtKx|x');
  });

  it('undoes itself where the closing bar is above the next neume', () => {
    expect(press('x|[xx]e', BarHeight.Half)).toBe('x|xx^e');
    expect(press('x|[xx]^e', BarHeight.Half)).toBe('xxxe');
  });
});

describe('getCopiedEndBar', () => {
  function copiesBar(
    text: string,
    barStylePreset = Karas,
    barHeight = BarHeight.Full,
  ) {
    const { list, start, end } = parse(text);
    const style = { barStylePreset, barHeight };
    return getCopiedEndBar(list, start, end, style) !== null;
  }

  it.each([
    ['one measure', 'xx|[xx]|xx|'],
    ['several measures', 'xx|[xx|xx]|xx|'],
    ['the first measure of the staff', '[xx]|xx|'],
    ['the first measure of a section', 'x|K[xx]|'],
    ['a measure after a martyria with a bar before it', 'x|M[xx]|'],
    ['a measure with the martyria before it', 'x|[Mxx]|'],
    ['a measure opened by a bar above its first neume', 'x^[ex]|'],
    ['a measure closed after a martyria', 'xx|[xx]M|xx'],
    ['a measure with the martyria after it', 'xx|[xxM]|xx'],
  ])('copies the closing bar with %s', (_, text) => {
    expect(copiesBar(text)).toBe(true);
    expect(copiesBar(text, None)).toBe(true);
  });

  it.each([
    ['part of a measure', 'xx|x[xx]|'],
    ['a part and a whole measure', 'xx|x[x|xx]|'],
    ['a group of a measure', 'xx|[xx]:xx|'],
    ['an open measure', 'xx|[xx]'],
    ['a martyria alone', 'xx|[M]|xx'],
    ['a measure copied with its bar', 'xx|[xx|M]xx|'],
  ])('leaves the bar after %s', (_, text) => {
    expect(copiesBar(text)).toBe(false);
  });

  it('copies a half-height bar above the next neume', () => {
    const text = 'x|[xx]^ex|';
    expect(copiesBar(text, Karas, BarHeight.Half)).toBe(true);
    // At full height, the bar divides that neume.
    expect(copiesBar(text, Karas, BarHeight.Full)).toBe(false);

    // In Bars Only, the height is that of the bar.
    const { list, start, end } = parse(text);
    const neume = list.elements[end + 1] as NoteElement;
    const style = { barStylePreset: None, barHeight: BarHeight.Full };
    neume.barInside!.glyph = MeasureBar.MeasureBarTop;
    expect(getCopiedEndBar(list, start, end, style)).toEqual(neume.barInside);
    neume.barInside!.glyph = MeasureBar.MeasureBarRight;
    expect(getCopiedEndBar(list, start, end, style)).toBeNull();
  });

  it('leaves the bars of Simonos Petras to the numbers', () => {
    expect(copiesBar('xx|[xx]|', SimonosPetras)).toBe(false);
  });

  it('leaves out the start of the next measure', () => {
    const { list, start, end } = parse('x|[xx]|x');
    list.elements[end].barAfter!.startsMeasure = true;
    expect(
      getCopiedEndBar(list, start, end, {
        barStylePreset: Karas,
        barHeight: BarHeight.Full,
      }),
    ).toEqual(createBar(BarRole.MeasureEdge));
  });

  it('closes the measure when pasted over other neumes', () => {
    const { list } = parse('x|xxxx|');
    const { list: copied } = parse('xx|');
    applyBarChanges(
      getOverwriteChanges(list, 1, copied.elements, {
        barStylePreset: Karas,
        barPrintBeatNumbers: true,
      }).bars,
    );
    expect(draw(list)).toBe('x|xx|xx|');
  });
});
