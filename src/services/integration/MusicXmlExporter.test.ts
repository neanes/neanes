import { describe, expect, it } from 'vitest';

import { modeKeyHtml } from '@/ckeditor-plugins/insertmodekey/modekeydata';
import {
  BarHeight,
  BarLineBreak,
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
  RichTextBoxElement,
} from '@/models/Element';
import { modeKeyTemplates } from '@/models/ModeKeys';
import { QuantitativeNeume } from '@/models/Neumes';
import type { PageSetup } from '@/models/PageSetup';
import { Score } from '@/models/Score';

import { MusicXmlExporter, MusicXmlExporterOptions } from './MusicXmlExporter';

function exportWithModeKey(modeKeyElement: ModeKeyElement, embedded: boolean) {
  const score = new Score();
  const note = new NoteElement();
  note.quantitativeNeume = QuantitativeNeume.Ison;

  if (embedded) {
    const richTextBox = new RichTextBoxElement();
    richTextBox.content = `<p>${modeKeyHtml(modeKeyElement)}</p>`;
    score.staff.elements = [richTextBox, note];
  } else {
    score.staff.elements = [modeKeyElement, note];
  }

  return new MusicXmlExporter().export(score, new MusicXmlExporterOptions());
}

describe('MusicXmlExporter', () => {
  it('starts a new measure at each stored bar', () => {
    const score = new Score();
    score.staff.elements = Array.from({ length: 5 }, () => {
      const note = new NoteElement();
      note.quantitativeNeume = QuantitativeNeume.Ison;
      return note;
    });
    score.staff.elements[1].barAfter = createBar(BarRole.MeasureEdge);
    score.staff.elements[3].barAfter = createBar(BarRole.MeasureEdge);

    const xml = new MusicXmlExporter().export(
      score,
      new MusicXmlExporterOptions(),
    );

    expect(xml.match(/<measure /g)).toHaveLength(3);
  });

  describe('measures at a line break', () => {
    const { Ison, Hyporoe } = QuantitativeNeume;
    const note = (neume = Ison) => {
      const element = new NoteElement();
      element.quantitativeNeume = neume;
      return element;
    };
    const rightAligned = () => {
      const element = new MartyriaElement();
      element.alignRight = true;
      return element;
    };
    const edge = () => createBar(BarRole.MeasureEdge);

    // The number of notes in each measure, "/" before those that start a line.
    function measures(elements: ScoreElement[], settings: Partial<PageSetup>) {
      const score = new Score();
      score.staff.elements = elements;
      elements.forEach((element, index) => (element.index = index));
      Object.assign(score.pageSetup, settings);
      const xml = new MusicXmlExporter().export(
        score,
        new MusicXmlExporterOptions(),
      );
      return xml
        .split('<measure ')
        .slice(1)
        .map(
          (measure) =>
            (measure.includes('new-system="yes"') ? '/' : '') +
            (measure.match(/<note/g)?.length ?? 0),
        )
        .join(' ');
    }

    const styles = [
      { barStylePreset: BarStylePreset.None },
      ...Object.values(BarMartyriaPlacement).flatMap((barMartyriaPlacement) =>
        [false, true].map((barMartyriaIncludesRightAligned) => ({
          barStylePreset: BarStylePreset.Karas,
          barMartyriaPlacement,
          barMartyriaIncludesRightAligned,
        })),
      ),
    ].flatMap((style) =>
      Object.values(BarLineBreak).map((barLineBreak) => ({
        ...style,
        barLineBreak,
      })),
    );

    it('do not depend on where the bar at a right-aligned martyria is', () => {
      for (const style of styles) {
        for (const barIndex of [1, 2]) {
          const line = [note(), note(), rightAligned(), note(), note(), note()];
          line[barIndex].barAfter = edge();
          expect(measures(line, style), JSON.stringify(style)).toBe('2 /3');
        }
      }
    });

    it('keep the notes of a Hyporoe together after a bar', () => {
      for (const style of styles) {
        const opening = [note(), note(), rightAligned(), note(Hyporoe), note()];
        opening[2].barAfter = edge();
        expect(measures(opening, style), JSON.stringify(style)).toBe('2 /3');
      }
      const middle = [note(), note(), note(Hyporoe), note()];
      middle[1].barAfter = edge();
      expect(measures(middle, { barHeight: BarHeight.Full })).toBe('2 3');
    });

    it('split a Hyporoe at the bar inside it', () => {
      for (const style of styles) {
        const inside = note(Hyporoe);
        inside.barInside = edge();
        const elements = [note(), note(), rightAligned(), inside, note()];
        elements[2].barAfter = edge();
        expect(measures(elements, style), JSON.stringify(style)).toBe('2 /1 2');
      }
    });
  });

  it('keys an embedded mode key by its template like a standalone one', () => {
    const template = modeKeyTemplates.find(({ id }) => id === 804)!;

    const standalone = exportWithModeKey(
      ModeKeyElement.createFromTemplate(template),
      false,
    );
    const embedded = exportWithModeKey(
      ModeKeyElement.createFromTemplate(template),
      true,
    );

    expect(standalone).toContain('<fifths>2</fifths>');
    expect(embedded).toContain('<fifths>2</fifths>');
  });
});
