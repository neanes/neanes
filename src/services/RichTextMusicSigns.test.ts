import { describe, expect, it } from 'vitest';

import { modeKeyHtml } from '@/ckeditor-plugins/insertmodekey/modekeydata';
import {
  createMartyriaElementFromSign,
  type MartyriaSignData,
  type MusicSignData,
  musicSignHtml,
} from '@/ckeditor-plugins/musicsign/musicsigndata';
import {
  MartyriaElement,
  ModeKeyElement,
  NoteElement,
  RichTextBoxElement,
  type ScoreElement,
} from '@/models/Element';
import {
  Fthora,
  Note,
  QuantitativeNeume,
  RootSign,
  TempoSign,
} from '@/models/Neumes';
import { PageSetup } from '@/models/PageSetup';
import { Scale, ScaleNote } from '@/models/Scales';
import { Score } from '@/models/Score';
import { getMusicSignature } from '@/utils/richTextMusicSigns';

import {
  AnalysisService,
  NodeType,
  type NoteAtomNode,
  type TempoNode,
} from './audio/AnalysisService';
import {
  MusicXmlExporter,
  MusicXmlExporterOptions,
} from './integration/MusicXmlExporter';
import { LayoutService } from './LayoutService';
import { LyricService } from './LyricService';
import { getMusicSignRoom } from './MusicSignMetrics';

const auto: MartyriaSignData = { kind: 'martyria', auto: true };
const chosen = (note: Note, scale = Scale.Diatonic): MartyriaSignData => ({
  kind: 'martyria',
  auto: false,
  note,
  scale,
});

function box(...signs: MusicSignData[]) {
  const element = new RichTextBoxElement();
  element.content = `<p>Verse ${signs.map(musicSignHtml).join(' ')}</p>`;
  return element;
}

function neume(quantitativeNeume: QuantitativeNeume) {
  const note = new NoteElement();
  note.quantitativeNeume = quantitativeNeume;
  return note;
}
const oligon = () => neume(QuantitativeNeume.Oligon);
const ison = () => neume(QuantitativeNeume.Ison);

function layOut(...elements: ScoreElement[]) {
  elements.forEach((element, index) => (element.index = index));
  LayoutService.calculateMartyriae(elements, new PageSetup());
  return elements;
}

const shown = (element: RichTextBoxElement) =>
  element.resolvedMusicSigns.content?.map((sign) => sign?.note ?? null);

describe('music signs in rich text', () => {
  it('shows the note the music has reached and follows it', () => {
    const element = box(auto, { kind: 'tempo', neume: TempoSign.Quick });
    const { content } = element;
    layOut(oligon(), element);
    expect(shown(element)).toEqual([Note.Vou, null]);

    layOut(oligon(), oligon(), element);
    expect(shown(element)).toEqual([Note.Ga, null]);
    expect(element.content).toBe(content);
  });

  it('keeps the results object while nothing changes', () => {
    const element = box(auto);
    layOut(oligon(), element);
    const { resolvedMusicSigns } = element;
    layOut(oligon(), element);
    expect(element.resolvedMusicSigns).toBe(resolvedMusicSigns);

    element.content = '<p>Verse</p>';
    layOut(oligon(), element);
    expect(element.resolvedMusicSigns).toEqual({});
  });

  it('marks a martyria outside the notes that have one', () => {
    const element = box(auto);
    layOut(...Array.from({ length: 12 }, oligon), element);
    expect(element.resolvedMusicSigns.content?.[0]?.error).toBe(true);
  });

  it('reads the panels left to right', () => {
    const element = new RichTextBoxElement();
    element.multipanel = true;
    element.contentRight = musicSignHtml(auto);
    element.contentCenter = musicSignHtml(chosen(Note.Ke));
    element.contentLeft = musicSignHtml(auto);
    layOut(oligon(), element);
    const { contentLeft, contentRight } = element.resolvedMusicSigns;
    expect(contentLeft?.[0]?.note).toBe(Note.Vou);
    expect(contentRight?.[0]?.note).toBe(Note.Ke);
  });

  it.each<[string, MartyriaSignData]>([
    ['automatic', auto],
    ['chosen', chosen(Note.Ke, Scale.SoftChromatic)],
    ['with a fthora', { ...auto, fthora: Fthora.SoftChromaticPa_Top }],
    ['with a fthora not valid here', { ...auto, fthora: Fthora.Zygos_Top }],
    [
      'with a neume and its fthora',
      {
        ...auto,
        quantitativeNeume: QuantitativeNeume.OligonPlusKentimaAbove,
        quantitativeNeumeFthora: Fthora.HardChromaticPa_Top,
      },
    ],
    [
      'with a tempo and a sign override',
      {
        ...auto,
        rootSignOverride: RootSign.Zo,
        tempoRight: TempoSign.Slow,
        bpm: 90,
      },
    ],
  ])('sets the music as a score martyria does: %s', (_name, sign) => {
    const run = (between: ScoreElement) => {
      const martyria = new MartyriaElement();
      const elements = layOut(oligon(), between, oligon(), ison(), martyria);
      return {
        after: [martyria.note, martyria.rootSign, martyria.scale],
        nodes: AnalysisService.analyze(elements, false),
      };
    };
    const element = box(sign);
    const score = createMartyriaElementFromSign(sign);
    expect(run(element)).toEqual(run(score));
    expect(element.resolvedMusicSigns.content?.[0]).toMatchObject({
      note: score.note,
      rootSign: score.rootSign,
      fthora: score.fthora,
      quantitativeNeumeFthora: score.quantitativeNeumeFthora,
    });
  });

  it('acts in text order with the initial martyrias in the same box', () => {
    const key = new ModeKeyElement();
    key.scaleNote = ScaleNote.Ga;
    key.bpm = 90;
    const quick: MusicSignData = { kind: 'tempo', neume: TempoSign.Quick };
    const before = box(auto, { ...chosen(Note.Ke), tempo: TempoSign.Slow });
    before.content += modeKeyHtml(key);
    const after = new RichTextBoxElement();
    after.content = modeKeyHtml(key) + musicSignHtml(auto);
    after.content += musicSignHtml(quick);

    const elements = layOut(oligon(), before, ison(), oligon(), after, ison());
    expect(shown(before)).toEqual([Note.Vou, Note.Ke]);
    expect(shown(after)).toEqual([Note.Ga, null]);

    const nodes = AnalysisService.analyze(elements, false);
    expect(
      nodes.flatMap((node) =>
        node.nodeType === NodeType.TempoNode ? [(node as TempoNode).bpm] : [],
      ),
    ).toEqual([90, 90, 168]);
    expect(
      nodes.flatMap((node) =>
        node.nodeType === NodeType.NoteAtomNode
          ? [(node as NoteAtomNode).physicalNote]
          : [],
      ),
    ).toEqual([ScaleNote.Vou, ScaleNote.Ga, ScaleNote.Thi, ScaleNote.Ga]);
  });

  it('writes the chosen scale of a martyria to MusicXML', () => {
    const pitches = (...between: ScoreElement[]) => {
      const score = new Score();
      score.staff.elements = layOut(
        neume(QuantitativeNeume.OligonPlusHypsiliRight),
        ...between,
        ison(),
        neume(QuantitativeNeume.Apostrophos),
        neume(QuantitativeNeume.Apostrophos),
        neume(QuantitativeNeume.Apostrophos),
      );
      const xml = new MusicXmlExporter().export(
        score,
        new MusicXmlExporterOptions(),
      );
      return xml.match(/<pitch>[\s\S]*?<\/pitch>/g);
    };
    const sign = chosen(Note.Ke, Scale.HardChromatic);
    const plain = pitches();
    expect(pitches(box(sign))).not.toEqual(plain);
    expect(pitches(box(sign))).toEqual(
      pitches(createMartyriaElementFromSign(sign)),
    );
  });

  it('has another signature once a sign moves across a mode key', () => {
    const sign = musicSignHtml(auto);
    const key = modeKeyHtml(new ModeKeyElement());
    const signature = getMusicSignature(`<p>One ${sign} two ${key}</p>`);
    expect(getMusicSignature(`<p>One ${key} two ${sign}</p>`)).not.toBe(
      signature,
    );
    // Editing only the text around them changes nothing.
    expect(getMusicSignature(`<p>${sign} three</p><p>${key}</p>`)).toBe(
      signature,
    );
  });

  it('gives way to a mode change override', () => {
    const element = box(
      { kind: 'tempo', neume: TempoSign.Quick },
      { ...chosen(Note.Ke), fthora: Fthora.SoftChromaticPa_Top },
      auto,
    );
    element.modeChange = true;
    element.modeChangePhysicalNote = ScaleNote.Ga;
    element.modeChangeBpm = 77;
    const elements = layOut(element, ison());
    expect(shown(element)).toEqual([null, Note.Ke, Note.Ga]);

    const nodes = AnalysisService.analyze(elements, false);
    expect(
      nodes
        .filter((node) => node.nodeType === NodeType.TempoNode)
        .map((node) => (node as TempoNode).bpm),
    ).toEqual([77]);
    expect((nodes.at(-1) as NoteAtomNode).physicalNote).toBe(ScaleNote.Ga);
  });

  it('does not start a new ambitus', () => {
    const key = new ModeKeyElement();
    layOut(key, oligon(), box(chosen(Note.Ke)), ison());
    expect([key.ambitusLowNote, key.ambitusHighNote]).toEqual([
      Note.Vou,
      Note.Ke,
    ]);
  });

  it('writes its tempo to MusicXML without ending the measure', () => {
    const score = new Score();
    score.staff.elements = layOut(
      ison(),
      box({ kind: 'tempo', neume: TempoSign.Quick }, auto),
      ison(),
    );
    const xml = new MusicXmlExporter().export(
      score,
      new MusicXmlExporterOptions(),
    );
    expect(xml.match(/<measure /g)).toHaveLength(1);
    expect(xml).toContain('<sound tempo="168"');
  });

  it('writes one tempo per sign after a mode key in the same box', () => {
    const key = new ModeKeyElement();
    key.bpm = 90;
    const element = box({ kind: 'tempo', neume: TempoSign.Quick });
    element.content = modeKeyHtml(key) + element.content;
    const score = new Score();
    score.staff.elements = layOut(element, ison());
    const xml = new MusicXmlExporter().export(
      score,
      new MusicXmlExporterOptions(),
    );
    expect([...xml.matchAll(/tempo="(\d+)"/g)].map((x) => x[1])).toEqual([
      '90',
      '168',
    ]);
  });

  it('starts a new lyrics paragraph at a martyria, not at a tempo', () => {
    const lyrics = (sign: MusicSignData) => {
      const notes = [ison(), ison()];
      notes[0].lyrics = 'one';
      notes[1].lyrics = 'two';
      return new LyricService().extractLyrics(
        [notes[0], box(sign), notes[1]],
        false,
      );
    };
    expect(lyrics(auto)).toBe('one\n\ntwo');
    expect(lyrics({ kind: 'tempo', neume: TempoSign.Quick })).toBe('one two');
  });

  // The height of a sign is not saved, so a change here moves the text and music
  // of existing scores. HTML export uses the legacy fonts.
  it.each([
    ['Neanes', 0.877, 0.576],
    ['NeanesRTL', 0.877, 0.576],
    ['NeanesStathisSeries', 0.813, 0.547],
    ['NeanesLegacy', 0.877, 0.576],
    ['NeanesRTLLegacy', 0.877, 0.576],
    ['NeanesStathisSeriesLegacy', 0.813, 0.547],
  ])('keeps the height of a plain sign in %s', (font, above, below) => {
    const room = getMusicSignRoom(font, null);
    expect(room.above).toBeCloseTo(above, 3);
    expect(room.below).toBeCloseTo(below, 3);
  });

  it.each(['Neanes', 'NeanesStathisSeries', 'NeanesRTL'])(
    'takes the same room for every note in %s',
    (font) => {
      const martyria = new MartyriaElement();
      const plain = getMusicSignRoom(font, null);
      for (const note of Object.values(Note)) {
        martyria.note = note;
        expect(getMusicSignRoom(font, martyria)).toEqual(plain);
      }
      martyria.tempo = TempoSign.QuickAbove;
      expect(getMusicSignRoom(font, martyria).above).toBeGreaterThan(
        plain.above,
      );
    },
  );
});
