import { describe, expect, it } from 'vitest';

import { BarRole, BarStylePreset, createBar } from '@/models/Bar';
import type { ScoreElement } from '@/models/Element';
import { AlternateLineElement, NoteElement } from '@/models/Element';
import { Footnote } from '@/models/Footnote';
import { MeasureBar, MeasureNumber, QuantitativeNeume } from '@/models/Neumes';
import { PageSetup } from '@/models/PageSetup';

import { applyBarStylePreset } from './BarStyles';
import { captureCopiedMeasures, convertCopiedMeasures } from './CopiedMeasures';

function style(preset: BarStylePreset, barPrintBeatNumbers = true) {
  const pageSetup = new PageSetup();
  applyBarStylePreset(pageSetup, preset);
  pageSetup.barPrintBeatNumbers = barPrintBeatNumbers;
  return pageSetup;
}

/** Neumes of a beat each; those in `numbers` have that number. */
function neumes(count: number, numbers: Record<number, MeasureNumber> = {}) {
  return Array.from({ length: count }, (_, index) => {
    const note = new NoteElement();
    note.quantitativeNeume = QuantitativeNeume.Ison;
    note.measureNumber = numbers[index] ?? null;
    return note;
  });
}

const barsOf = (notes: readonly ScoreElement[]) =>
  notes.map((note) => (note.barAfter === null ? '.' : '|')).join('');

/** Copies first..last as the editor does. */
function copy(
  notes: NoteElement[],
  first: number,
  last: number,
  source: PageSetup,
  next: PageSetup,
) {
  const copied = captureCopiedMeasures(
    { elements: notes, startBar: null },
    first,
    last,
    source,
    false,
  );
  const copies = notes.slice(first, last + 1).map((note) => note.clone());
  copies.at(-1)!.barAfter = null;
  convertCopiedMeasures(copies, [], copied, next);
  return copies;
}

describe('convertCopiedMeasures', () => {
  const { Three } = MeasureNumber;
  const simonos = style(BarStylePreset.SimonosPetras);

  it('stores the bars that start and close measures in Karas', () => {
    const copies = copy(
      neumes(8, { 2: Three }),
      0,
      7,
      simonos,
      style(BarStylePreset.Karas),
    );
    expect(barsOf(copies)).toBe('.|..|...');
  });

  it('stores the bar of a measure that starts before the passage', () => {
    const copies = copy(
      neumes(6, { 0: Three }),
      1,
      5,
      simonos,
      style(BarStylePreset.Karas),
    );
    expect(barsOf(copies)).toBe('.|...');
  });

  it('leaves out a bar after the last element', () => {
    const copies = copy(
      neumes(6, { 1: Three }),
      1,
      3,
      simonos,
      style(BarStylePreset.Karas),
    );
    expect(barsOf(copies)).toBe('...');
  });

  it('keeps doubles in Bars Only', () => {
    const notes = neumes(6, { 0: MeasureNumber.Four });
    notes[1].barAfter = createBar(BarRole.Subdivision);
    const next = style(BarStylePreset.None);
    const copies = copy(notes, 0, 5, simonos, next);
    expect([
      MeasureBar.MeasureBarDouble,
      MeasureBar.MeasureBarShortDouble,
    ]).toContain(copies[3].barAfter?.glyph);
  });

  it('adds nothing where numbers start measures', () => {
    const hidden = style(BarStylePreset.SimonosPetras, false);
    const copies = copy(neumes(8, { 2: Three }), 0, 7, hidden, simonos);
    expect(barsOf(copies)).toBe('........');
    expect(copies[2].measureNumber).toBe(Three);
  });

  it('drops hidden numbers elsewhere, and keeps printed ones', () => {
    const hidden = style(BarStylePreset.SimonosPetras, false);
    const next = style(BarStylePreset.None);
    const notes = neumes(8, { 2: Three });
    expect(copy(notes, 0, 7, hidden, next)[2].measureNumber).toBeNull();
    expect(copy(notes, 0, 7, simonos, next)[2].measureNumber).toBe(Three);
    expect(notes[2].measureNumber).toBe(Three);
  });

  it('converts alternate lines and footnotes, without changing the originals', () => {
    const [note] = neumes(1);
    const line = new AlternateLineElement();
    line.elements = neumes(4, { 0: Three });
    note.alternateLines = [line];
    const footnote = new Footnote();
    footnote.staff.elements = neumes(4, { 0: Three });
    const source = { elements: [note], startBar: null };
    const copied = captureCopiedMeasures(source, 0, 0, simonos, false);

    const copyOfNote = note.clone();
    const [body] = convertCopiedMeasures(
      [copyOfNote],
      [footnote],
      copied,
      style(BarStylePreset.None),
    );

    expect(barsOf(copyOfNote.alternateLines[0].elements)).toBe('..|.');
    expect(body.id).toBe(footnote.id);
    expect(barsOf(body.staff.elements)).toBe('..|.');
    expect(barsOf(line.elements)).toBe('....');
    expect(barsOf(footnote.staff.elements)).toBe('....');
  });
});
