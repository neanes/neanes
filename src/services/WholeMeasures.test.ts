import { describe, expect, it } from 'vitest';

import type { Bar } from '@/models/Bar';
import {
  BarHeight,
  BarMartyriaPlacement,
  BarRole,
  BarStylePreset,
  createBar,
} from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import {
  MartyriaElement,
  ModeKeyElement,
  NoteElement,
  TextBoxElement,
} from '@/models/Element';
import { MeasureBar, MeasureNumber, QuantitativeNeume } from '@/models/Neumes';
import { PageSetup } from '@/models/PageSetup';
import { Score } from '@/models/Score';

import type { BarList } from './BarEditing';
import {
  applyBarChanges,
  createStartBar,
  hasSplitPoint,
  recordHiddenBar,
} from './BarEditing';
import { getBarSettlements } from './BarSettlement';
import { applyBarStylePreset } from './BarStyles';
import type { CopiedPassage } from './CopiedMeasures';
import { fitCopiedMeasures } from './CopiedMeasures';
import { getInsertionChanges } from './elementInsertion';
import { getOverwriteChanges } from './elementOverwrite';
import { getCopiedMeasureBars, toggleRangeAsMeasure } from './WholeMeasures';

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

describe('getCopiedMeasureBars', () => {
  function copiesBar(
    text: string,
    barStylePreset = Karas,
    barHeight = BarHeight.Full,
  ) {
    const { list, start, end } = parse(text);
    const style = { barStylePreset, barHeight };
    return getCopiedMeasureBars(list, start, end, style).endBar !== null;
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
    expect(getCopiedMeasureBars(list, start, end, style).endBar).toEqual(
      neume.barInside,
    );
    neume.barInside!.glyph = MeasureBar.MeasureBarRight;
    expect(getCopiedMeasureBars(list, start, end, style).endBar).toBeNull();
  });

  it('leaves the bars of Simonos Petras to the numbers', () => {
    expect(copiesBar('xx|[xx]|', SimonosPetras)).toBe(false);
  });

  it('leaves out the start of the next measure', () => {
    const { list, start, end } = parse('x|[xx]|x');
    list.elements[end].barAfter!.startsMeasure = true;
    expect(
      getCopiedMeasureBars(list, start, end, {
        barStylePreset: Karas,
        barHeight: BarHeight.Full,
      }).endBar,
    ).toEqual(createBar(BarRole.MeasureEdge));
  });

  it('closes the measure when pasted over other neumes', () => {
    const { list } = parse('x|xxxx|');
    const { list: copied } = parse('xx|');
    applyBarChanges(
      getOverwriteChanges(list, 1, copied.elements, {
        barStylePreset: Karas,
        barHeight: BarHeight.Full,
        barPrintBeatNumbers: true,
      }).bars,
    );
    expect(draw(list)).toBe('x|xx|xx|');
  });
});

describe('pasting whole measures', () => {
  function styleOf(preset: BarStylePreset, barHeight = BarHeight.Full) {
    const pageSetup = new PageSetup();
    applyBarStylePreset(pageSetup, preset);
    return Object.assign(pageSetup, { barHeight });
  }

  // Copies the selection of `from`, and pastes it as the editor does with the
  // selection of `into` selected: after it in Insert mode, or over what follows.
  function paste(
    from: string,
    into: string,
    {
      overwrite = false,
      source = styleOf(Karas),
      target = source,
    }: { overwrite?: boolean; source?: PageSetup; target?: PageSetup } = {},
  ) {
    const { list: copied, start, end } = parse(from);
    const elements = copied.elements
      .slice(start, end + 1)
      .map((element) => element.clone());
    const { startBar, endBar } = getCopiedMeasureBars(
      copied,
      start,
      end,
      source,
    );
    elements.at(-1)!.barAfter = endBar;

    const { list, end: selected } = parse(into);
    const index = selected + 1;
    const passage: CopiedPassage = { elements, startBar };
    fitCopiedMeasures(passage, [], source, target, {
      destination: list,
      index,
      beforeBar: true,
    });
    if (overwrite) {
      const changes = getOverwriteChanges(list, index, elements, target, {
        startBar: passage.startBar,
        startBarFollowsFirst: passage.startBarFollowsFirst,
      });
      applyBarChanges(changes.bars);
      // Neumes keep their place and take the bars from the changes. An element of
      // another type replaces the old one.
      list.elements = list.elements.map((old, i) => {
        const pasted = elements[i - index];
        return pasted !== undefined && pasted.elementType !== old.elementType
          ? pasted
          : old;
      });
      list.elements.push(
        ...elements.slice(Math.max(list.elements.length - index, 0)),
      );
    } else {
      applyBarChanges(
        getInsertionChanges(list, index, elements, target, {
          beforeBar: true,
          startBar: passage.startBar,
          startBarFollowsFirst: passage.startBarFollowsFirst,
        }),
      );
      list.elements.splice(index, 0, ...elements);
    }
    // As the workspace does after every edit.
    const score = new Score();
    score.pageSetup = target;
    score.staff.elements = list.elements;
    score.staff.startBar = list.startBar;
    applyBarChanges(getBarSettlements(score));
    return { list, text: draw(score.staff) };
  }

  it.each([
    ['between neumes', 'x|[xx]|', 'x[x]xx|', 'xx|xx|xx|'],
    ['at the end', 'x|[xx]|', 'x[x]', 'xx|xx|'],
    ['after a bar', 'x|[xx]|', 'x[x]|xx|', 'xx|xx|xx|'],
    ['after a bar before a martyria', 'x|[xx]|', 'x|[M]xx|', 'x|Mxx|xx|'],
    ['after a martyria', 'x|[xx]|', 'x[M]xx|', 'xM|xx|xx|'],
    ['after a subdivision', 'x|[xx]|', '[x]:xx|', 'x|xx|xx|'],
    ['after a mode key', 'x|[xx]|', 'xx[K]xx|', 'xxKxx|xx|'],
    ['after a text box after a mode key', 'x|[xx]|', 'K[t]xx|', 'Ktxx|xx|'],
    ['from the start of the staff', '[xx]|xx|', 'x[x]xx|', 'xx|xx|xx|'],
    ['from the start of a section', 'xK[xx]|xx|', 'x[x]xx|', 'xx|xx|xx|'],
    ['with the mode key before it', 'x|[Kxx]|xx|', 'x[x]xx|', 'xxKxx|xx|'],
    ['from after a martyria', 'x|M[xx]|', 'x[x]xx|', 'xx|xx|xx|'],
    ['with the martyria before it', 'x|[Mxx]|', 'x[x]xx|', 'xx|Mxx|xx|'],
    ['with a bar after its martyria', 'x[M|xx]|', 'x[x]xx|', 'xxM|xx|xx|'],
    ['with a bar before its last martyria', '|[xx|M]', '[x]|xx|', 'x|xx|Mxx|'],
    ['several at once', 'x|[xx|x]|', 'x[x]xx|', 'xx|xx|x|xx|'],
  ])('adds only the missing bars: %s', (_, from, into, expected) => {
    expect(paste(from, into).text).toBe(expected);
  });

  it('leaves the bars of part of a measure', () => {
    expect(paste('x|[xx]x|', 'x[x]xx|').text).toBe('xxxxxx|');
    expect(paste('x|x[xx]|', 'x[x]xx|').text).toBe('xxxxxx|');
    expect(paste('x|[xx]', 'x[x]xx|').text).toBe('xxxxxx|');
  });

  it.each([
    ['between neumes', 'x[x]xxxx|', 'xx|xx|xx|'],
    ['after a bar', 'x[x]|xxxx|', 'xx|xx|xx|'],
    ['past the end', 'x[x]x', 'xx|xx|'],
    ['at the start of a section', 'x[K]xxxx|', 'xKxx|xx|'],
  ])('replaces neumes %s', (_, into, expected) => {
    expect(paste('x|[xx]|', into, { overwrite: true }).text).toBe(expected);
  });

  it('moves a half-height bar above a first neume that can hold it', () => {
    const source = styleOf(Karas, BarHeight.Half);
    const from = 'x^[ex]|';
    expect(paste(from, 'x[x]x', { source }).text).toBe('xx^ex|x');
    expect(paste('[ex]|', 'x[x]x', { source }).text).toBe('xx^ex|x');
    // Never two bars at one boundary, and none at the start of a section.
    expect(paste(from, 'x[x]|x', { source }).text).toBe('xx^ex|x');
    expect(paste(from, 'x[K]x', { source }).text).toBe('xKex|x');
    expect(paste(from, 'x[M]x', { source }).text).toBe('xM|ex|x');

    const overwrite = { source, overwrite: true };
    expect(paste(from, 'x[x]exx', overwrite).text).toBe('xx^ex|x');
    expect(paste(from, 'x[x]|^exx', overwrite).text).toBe('xx^ex|x');

    // At full height, the bar divides that neume and stays in it.
    expect(paste(from, 'x[x]x').text).toBe('xx^ex|x');
    expect(paste(from, 'x[x]|x').text).toBe('xx|^ex|x');
  });

  it('follows the style of the target score', () => {
    const karas = styleOf(Karas);
    const barsOnly = styleOf(None);
    const simonos = styleOf(SimonosPetras);
    const toBarsOnly = paste('x|[xx]|', 'x[x]xx', {
      source: karas,
      target: barsOnly,
    });
    expect(toBarsOnly.text).toBe('xx|xx|xx');
    expect(toBarsOnly.list.elements[1].barAfter!.glyph).toBe(
      MeasureBar.MeasureBarRight,
    );
    const options = { source: karas, target: simonos };
    expect(
      paste('x|[xx]|', 'x[x]xx', options).list.elements[1].barAfter,
    ).toBeNull();
  });

  it('copies only the bars that are there in Bars Only, and replaces none', () => {
    const source = styleOf(None);
    expect(paste('x|[xx]|', 'x[x]xx', { source }).text).toBe('xx|xx|xx');
    expect(paste('[xx]|xx', 'x[x]xx', { source }).text).toBe('xxxx|xx');
    expect(paste('x|[xx]|', 'x[x]:xx', { source }).text).toBe('xx:xx|xx');
  });

  it('keeps the type of the start bar only in Bars Only', () => {
    const { list, start, end } = parse('x|[xx]|');
    const glyph = MeasureBar.MeasureBarDouble;
    const double = createBar(BarRole.MeasureEdge, { glyph, onMartyria: true });
    list.elements[0].barAfter = double;
    const { startBar } = getCopiedMeasureBars(list, start, end, styleOf(None));
    // No martyria follows it any more.
    expect(startBar).toEqual({ ...double, onMartyria: false });

    const passage: BarList = { elements: [], startBar };
    fitCopiedMeasures(passage, [], styleOf(None), styleOf(Karas), {
      destination: { elements: [], startBar: null },
      index: 0,
      beforeBar: false,
    });
    expect(passage.startBar!.glyph).toBeNull();
  });

  it.each([
    ['between neumes', 'x[x]xx|', false, 'xxM|xx|xx|'],
    ['after a bar', 'x[x]|xx|', false, 'xx|Mxx|xx|'],
    ['after a mode key', 'x[K]xx|', false, 'xKMxx|xx|'],
    ['over neumes', 'x[x]xxxx|', true, 'xxM|xx|x|'],
    ['over neumes after a bar', 'x[x]|xxxx|', true, 'xx|Mxx|x|'],
    ['past the end', 'x[x]', true, 'xxM|xx|'],
  ])(
    'draws the start bar after a martyria in Bars Only if needed: %s',
    (_, into, overwrite, expected) => {
      const source = Object.assign(styleOf(Karas), {
        barMartyriaPlacement: BarMartyriaPlacement.After,
      });
      const target = styleOf(None);
      expect(paste('x|[Mxx]|', into, { source, target, overwrite }).text).toBe(
        expected,
      );
    },
  );

  it.each([
    QuantitativeNeume.RunningElaphron,
    QuantitativeNeume.KentemataPlusOligon,
  ])('counts numbers from the bar above the first neume: %s', (neume) => {
    const source = styleOf(Karas, BarHeight.Half);
    const { list, start, end } = parse('xx^[exx]|');
    const [first, second] = list.elements.slice(start) as NoteElement[];
    first.quantitativeNeume = neume;
    second.measureNumber = MeasureNumber.Two;
    const { startBar } = getCopiedMeasureBars(list, start, end, source);
    const passage: CopiedPassage = {
      elements: list.elements.slice(start, end + 1),
      startBar,
    };
    fitCopiedMeasures(passage, [], source, styleOf(None), {
      destination: { elements: [], startBar: null },
      index: 0,
      beforeBar: false,
    });
    expect(second.measureNumber).toBe(MeasureNumber.Three);
    expect(first.barInside).toBeNull();
    expect(passage.startBar).not.toBeNull();
  });

  it('adds a bar where the style hides the one that is there', () => {
    const { list } = parse('xxxx|');
    const hidden = createStartBar();
    list.elements[1].barAfter = hidden;
    recordHiddenBar(hidden, true);
    const { list: copied } = parse('xx|');
    const startBar = createBar(BarRole.MeasureEdge);
    const options = { startBar };
    const expected = { ...startBar, startsMeasure: true };

    const { bars } = getOverwriteChanges(
      list,
      2,
      copied.elements,
      styleOf(None),
      options,
    );
    expect(bars).toContainEqual({
      element: list.elements[1],
      key: 'barAfter',
      value: expected,
    });
    applyBarChanges(
      getInsertionChanges(list, 2, copied.elements, styleOf(None), options),
    );
    expect(list.elements[1].barAfter).toEqual(expected);
  });

  it('keeps a bar above the first neume in Simonos Petras', () => {
    const source = styleOf(Karas, BarHeight.Half);
    const target = styleOf(SimonosPetras);
    expect(paste('x^[exx]|', 'x[x]xx', { source, target }).text).toBe(
      'xx^exx|xx',
    );
  });

  it.each([false, true])(
    'does not place the end bar on another martyria (overwrite: %s)',
    (overwrite) => {
      const { list, start, end } = parse('x|[xx]|Mxx|');
      list.elements[end].barAfter = createBar(BarRole.MeasureEdge, {
        glyph: MeasureBar.MeasureBarRight,
        onMartyria: true,
      });
      const style = styleOf(None);
      const { startBar, endBar } = getCopiedMeasureBars(
        list,
        start,
        end,
        style,
      );
      const copies = list.elements
        .slice(start, end + 1)
        .map((element) => element.clone());
      copies[1].barAfter = endBar;

      const { list: target } = parse(overwrite ? 'x|xxMxx' : 'x|Mxx');
      if (overwrite) {
        applyBarChanges(
          getOverwriteChanges(target, 1, copies, style, { startBar }).bars,
        );
      } else {
        applyBarChanges(
          getInsertionChanges(target, 1, copies, style, { startBar }),
        );
        target.elements.splice(1, 0, ...copies);
      }
      expect(draw(target)).toBe('x|xx|Mxx');
      expect(target.elements[2].barAfter!.onMartyria).toBe(false);
    },
  );

  it.each([
    ['the staff', '[xx]|xx|', -1],
    ['a section', 'xK[xx]|xx|', 1],
  ])('adds a bar for a hidden one at the start of %s', (_, text, index) => {
    const { list, start, end } = parse(text);
    const hidden = createStartBar();
    if (index < 0) {
      list.startBar = hidden;
    } else {
      list.elements[index].barAfter = hidden;
    }
    recordHiddenBar(hidden, true);
    expect(getCopiedMeasureBars(list, start, end, styleOf(Karas))).toEqual({
      startBar: createBar(BarRole.MeasureEdge),
      endBar: createBar(BarRole.MeasureEdge),
    });
    // In Bars Only, only bars that the user sees are copied.
    expect(
      getCopiedMeasureBars(list, start, end, styleOf(None)).startBar,
    ).toBeNull();
  });
});
