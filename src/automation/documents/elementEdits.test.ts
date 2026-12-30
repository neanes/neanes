import { describe, expect, it } from 'vitest';
import { reactive } from 'vue';

import { elementEditBatchSchema } from '@/automation/contracts/elementEditSchema';
import { extractMusicSignsFromHtml } from '@/ckeditor-plugins/musicsign/musicsigndata';
import {
  AcceptsLyricsOption,
  ModeKeyElement,
  NoteElement,
  RichTextBoxElement,
  TempoElement,
  TextBoxElement,
} from '@/models/Element';
import { modeKeyTemplates } from '@/models/ModeKeys';
import { getDefaultChromaticFthoraNote } from '@/models/NeumeReplacements';
import {
  Fthora,
  Note,
  QuantitativeNeume,
  RootSign,
  TempoSign,
} from '@/models/Neumes';
import { Scale } from '@/models/Scales';
import { Workspace } from '@/models/Workspace';
import { SaveService } from '@/services/SaveService';

import { ElementDiscovery } from './elementDiscovery';
import { applyElementEdits, planElementEdits } from './elementEdits';
import { readElementProperty } from './elementProperties';

(globalThis as { APP_VERSION?: string }).APP_VERSION = 'test';
const image =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
function document() {
  const workspace = reactive(new Workspace()) as Workspace;
  const discovery = new ElementDiscovery();
  const edit = (input: unknown) => {
    const plan = planElementEdits(
      workspace,
      discovery,
      elementEditBatchSchema.parse(input),
      ['Source Serif'],
      new Map([['/tmp/test.png', image]]),
    );
    applyElementEdits(workspace, plan);
    return plan;
  };
  return { workspace, discovery, edit };
}
const insert = (elements: unknown[]) => ({ action: 'insert', elements });
const update = (
  elementRef: string,
  properties: object,
  reset: string[] = [],
) => ({ action: 'update', elementRef, elementType: 'Note', properties, reset });
const saved = (workspace: Workspace) =>
  JSON.stringify(SaveService.SaveScoreToJson(workspace.score));

describe('validated element transactions', () => {
  it('requires file paths for images and keeps them out of saved model properties', () => {
    const { workspace, discovery, edit } = document();
    for (const properties of [{ data: image }, {}, { imagePath: '' }]) {
      expect(() =>
        elementEditBatchSchema.parse([
          insert([{ elementType: 'ImageBox', properties }]),
        ]),
      ).toThrow();
    }
    edit([
      insert([
        { elementType: 'ImageBox', properties: { imagePath: '/tmp/test.png' } },
      ]),
    ]);
    const element = workspace.score.staff.elements[0];
    expect(Reflect.get(element, 'data')).toBe(image);
    expect(element).not.toHaveProperty('imagePath');
    edit([
      {
        action: 'update',
        elementRef: discovery.reference(element),
        elementType: 'ImageBox',
        properties: { imageWidth: 80 },
      },
    ]);
    expect(Reflect.get(element, 'data')).toBe(image);
    expect(Reflect.get(element, 'imageWidth')).toBe(80);
  });
  it('constructs nested elements with local references in one reversible undo step', () => {
    const { workspace, discovery, edit } = document();
    const staff = workspace.score.staff.elements;
    const plan = edit([
      insert([
        {
          elementType: 'Note',
          clientId: 'note',
          properties: { quantitativeNeume: 'Oligon', lyricsFontSize: 21 },
        },
      ]),
      {
        action: 'insert',
        collection: {
          kind: 'children',
          parentRef: '@note',
          collection: 'annotations',
        },
        elements: [
          {
            elementType: 'Annotation',
            clientId: 'annotation',
            properties: { text: '<p>Comment</p>', x: 7 },
          },
        ],
      },
      {
        action: 'insert',
        collection: {
          kind: 'children',
          parentRef: '@note',
          collection: 'alternateLines',
        },
        elements: [{ elementType: 'AlternateLine', clientId: 'alternate' }],
      },
      {
        action: 'insert',
        collection: {
          kind: 'children',
          parentRef: '@alternate',
          collection: 'elements',
        },
        elements: [{ elementType: 'Note', clientId: 'altNote' }],
      },
      { action: 'assign_lyrics', text: 'Al-', end: 1 },
    ]);
    const note = staff[0] as NoteElement;
    expect(note.lyrics).toBe('Al');
    expect(note.isMelismaStart).toBe(true);
    expect(note.annotations[0].text).toBe('<p>Comment</p>');
    expect(note.alternateLines[0].elements[0].elementType).toBe('Note');
    expect(plan.created).toHaveLength(4);
    const ref = discovery.reference(note);
    const after = saved(workspace);
    workspace.commandService.undo();
    expect(workspace.score.staff.elements).toBe(staff);
    expect(staff).toEqual([]);
    workspace.commandService.redo();
    expect(saved(workspace)).toBe(after);
    expect(discovery.reference(staff[0])).toBe(ref);
  });

  it('leaves live content, refs, selection, dirty state and undo history untouched on a late error', () => {
    const { workspace, discovery, edit } = document();
    edit([
      insert([{ elementType: 'Note', properties: { lyrics: 'original' } }]),
    ]);
    workspace.hasUnsavedChanges = false;
    workspace.selectedElement = workspace.score.staff.elements[0];
    const ref = discovery.reference(workspace.selectedElement);
    const before = saved(workspace);
    const actions = elementEditBatchSchema.parse([
      update(ref, { lyrics: 'partial' }),
      insert([
        { elementType: 'DropCap', properties: { paragraphStyleId: 'missing' } },
      ]),
    ]);
    expect(() =>
      planElementEdits(workspace, discovery, actions, ['Source Serif']),
    ).toThrow('STYLE_NOT_FOUND');
    expect(saved(workspace)).toBe(before);
    expect(workspace.hasUnsavedChanges).toBe(false);
    expect(discovery.reference(workspace.selectedElement)).toBe(ref);
    workspace.commandService.undo();
    expect(workspace.score.staff.elements).toHaveLength(0);
    workspace.commandService.redo();
    expect(saved(workspace)).toBe(before);
  });

  it('preserves selection and collection proxies for property-only edits', () => {
    const { workspace, discovery, edit } = document();
    edit([insert([{ elementType: 'Note' }, { elementType: 'Note' }])]);
    workspace.selectedElement = workspace.score.staff.elements[0];
    workspace.selectionRange = { start: 0, end: 1 };
    const selected = workspace.selectedElement;
    edit([update(discovery.reference(selected), { lyrics: 'word' })]);
    expect(workspace.selectedElement).toBe(selected);
    expect(workspace.selectionRange).toEqual({ start: 0, end: 1 });
  });

  it('restores all setter side effects on undo and applies JSON properties in canonical order', () => {
    const { workspace, discovery, edit } = document();
    const note = new NoteElement();
    note.quantitativeNeume = QuantitativeNeume.OligonPlusKentemata;
    note.secondaryFthora = Fthora.DiatonicNiLow_TopSecondary;
    workspace.score.staff.elements.unshift(note);
    const ref = discovery.reference(note);
    edit([update(ref, { quantitativeNeume: 'Ison' })]);
    expect(note.secondaryFthora).toBeNull();
    workspace.commandService.undo();
    expect(note.quantitativeNeume).toBe(QuantitativeNeume.OligonPlusKentemata);
    expect(note.secondaryFthora).toBe(Fthora.DiatonicNiLow_TopSecondary);
    workspace.commandService.redo();
    expect(note.secondaryFthora).toBeNull();
    edit([
      update(ref, {
        secondaryFthora: 'DiatonicNiLow_TopSecondary',
        quantitativeNeume: 'OligonPlusKentemata',
      }),
    ]);
    expect(note.secondaryFthora).toBe(Fthora.DiatonicNiLow_TopSecondary);
  });

  it('plans nested setter side effects atomically and restores them in one undo step', () => {
    const { workspace, discovery, edit } = document();
    edit([
      insert([{ elementType: 'Note', clientId: 'main' }]),
      {
        action: 'insert',
        collection: {
          kind: 'children',
          parentRef: '@main',
          collection: 'alternateLines',
        },
        elements: [{ elementType: 'AlternateLine', clientId: 'alt' }],
      },
      {
        action: 'insert',
        collection: {
          kind: 'children',
          parentRef: '@alt',
          collection: 'elements',
        },
        elements: [
          {
            elementType: 'Note',
            properties: {
              quantitativeNeume: 'OligonPlusKentemata',
              secondaryFthora: 'SoftChromaticPa_TopSecondary',
              secondaryChromaticFthoraNote: 'Thi',
            },
          },
        ],
      },
    ]);
    const main = workspace.score.staff.elements[0] as NoteElement;
    const nested = main.alternateLines[0].elements[0] as NoteElement;
    const changes = [
      update(discovery.reference(nested), { quantitativeNeume: 'Ison' }),
      update(discovery.reference(main), { lyrics: 'changed' }),
    ];
    const before = saved(workspace);
    expect(() =>
      edit([...changes, insert([{ elementType: 'Annotation' }])]),
    ).toThrow('INVALID_ELEMENT_COLLECTION');
    expect(saved(workspace)).toBe(before);
    const plan = planElementEdits(
      workspace,
      discovery,
      elementEditBatchSchema.parse(changes),
      [],
    );
    expect(saved(workspace)).toBe(before);
    applyElementEdits(workspace, plan);
    expect(nested.secondaryFthora).toBeNull();
    expect(main.lyrics).toBe('changed');
    const after = saved(workspace);
    workspace.commandService.undo();
    expect(saved(workspace)).toBe(before);
    expect(nested.secondaryChromaticFthoraNote).toBe('Thi');
    workspace.commandService.redo();
    expect(saved(workspace)).toBe(after);
  });

  it('uses the same default chromatic interpretation as UI fthora selection', () => {
    const { workspace, edit } = document();
    edit([
      insert([
        { elementType: 'Note', properties: { fthora: 'SoftChromaticPa_Top' } },
      ]),
    ]);
    expect(
      (workspace.score.staff.elements[0] as NoteElement).chromaticFthoraNote,
    ).toBe('Ga');
  });

  it('preserves explicit null interpretations and applies fthora resets reversibly', () => {
    const { workspace, discovery, edit } = document();
    edit([
      insert([
        {
          elementType: 'Note',
          properties: {
            fthora: 'SoftChromaticPa_Top',
            chromaticFthoraNote: 'Thi',
          },
        },
      ]),
    ]);
    const note = workspace.score.staff.elements[0] as NoteElement;
    const ref = discovery.reference(note);
    edit([
      update(ref, { fthora: 'HardChromaticPa_Top', chromaticFthoraNote: null }),
    ]);
    expect(note.chromaticFthoraNote).toBeNull();
    workspace.commandService.undo();
    expect(note.chromaticFthoraNote).toBe('Thi');
    edit([update(ref, {}, ['fthora'])]);
    expect(note.fthora).toBeNull();
    expect(note.chromaticFthoraNote).toBeNull();
    workspace.commandService.undo();
    expect(note.fthora).toBe('SoftChromaticPa_Top');
    expect(note.chromaticFthoraNote).toBe('Thi');
  });

  it('clears martyria neumes on alignment changes but honors explicit API overrides', () => {
    const { workspace, discovery, edit } = document();
    edit([
      insert([
        {
          elementType: 'Martyria',
          properties: { quantitativeNeume: 'Oligon' },
        },
      ]),
    ]);
    const element = workspace.score.staff.elements[0];
    const change = (properties: object, reset: string[] = []) => ({
      action: 'update',
      elementType: 'Martyria',
      elementRef: discovery.reference(element),
      properties,
      reset,
    });
    edit([change({ alignRight: true })]);
    expect(Reflect.get(element, 'quantitativeNeume')).toBeNull();
    workspace.commandService.undo();
    expect(Reflect.get(element, 'quantitativeNeume')).toBe('Oligon');
    edit([change({ alignRight: true, quantitativeNeume: 'Ison' })]);
    expect(Reflect.get(element, 'quantitativeNeume')).toBe('Ison');
    edit([change({}, ['alignRight'])]);
    expect(Reflect.get(element, 'alignRight')).toBe(false);
    expect(Reflect.get(element, 'quantitativeNeume')).toBeNull();
    workspace.commandService.undo();
    expect(Reflect.get(element, 'alignRight')).toBe(true);
    expect(Reflect.get(element, 'quantitativeNeume')).toBe('Ison');
    workspace.commandService.redo();
    expect(Reflect.get(element, 'quantitativeNeume')).toBeNull();
  });

  describe('toggling Multipanel on a rich text box', () => {
    const center = '<p style="text-align:center;">Verse</p>';
    function richBox(properties: object) {
      const { workspace, discovery, edit } = document();
      edit([insert([{ elementType: 'RichTextBox', properties }])]);
      const box = workspace.score.staff.elements[0] as RichTextBoxElement;
      const change = (values: object, reset: string[] = []) =>
        edit([
          {
            action: 'update',
            elementType: 'RichTextBox',
            elementRef: discovery.reference(box),
            properties: values,
            reset,
          },
        ]);
      return { workspace, discovery, edit, box, change };
    }

    it('moves the text to the center and back in one undo step', () => {
      const { workspace, box, change } = richBox({ content: '<p>Verse</p>' });
      change({ multipanel: true, contentLeft: '<p>Left</p>' });
      expect(box).toMatchObject({
        multipanel: true,
        content: '',
        contentLeft: '<p>Left</p>',
        contentCenter: center,
      });
      expect(box.contentRight).toContain('text-align:right;');

      workspace.commandService.undo();
      expect(box).toMatchObject({
        multipanel: false,
        content: '<p>Verse</p>',
        contentLeft: '',
        contentCenter: '',
        contentRight: '',
      });

      workspace.commandService.redo();
      change({}, ['multipanel']);
      expect(box).toMatchObject({
        multipanel: false,
        content: center,
        contentLeft: '<p>Left</p>',
        contentCenter: '',
      });
    });

    it('moves text supplied for the panel that is being hidden', () => {
      const { box, change } = richBox({ content: '<p>Old</p>' });
      change({ multipanel: true, content: '<p>Verse</p>' });
      expect(box).toMatchObject({ content: '', contentCenter: center });
    });

    it('centers paragraphs that CKEditor has not normalized', () => {
      const { box, change } = richBox({
        content: `<p style='margin-left:40px'>A</p><p align="right">B</p>`,
      });
      change({ multipanel: true });
      expect(box.contentCenter).toBe(
        '<p style="text-align:center;margin-left:40px">A</p><p align="right">B</p>',
      );
    });

    it('keeps a supplied destination', () => {
      const { box, change } = richBox({ content: '<p>Verse</p>' });
      change({ multipanel: true, contentCenter: '<p>New</p>' });
      expect(box).toMatchObject({
        content: '<p>Verse</p>',
        contentCenter: '<p>New</p>',
      });
    });

    it('keeps text set in the destination when there is nothing to move', () => {
      const { box, change } = richBox({ contentCenter: '<p>Staged</p>' });
      change({ multipanel: true });
      expect(box.contentCenter).toBe('<p>Staged</p>');
    });

    it('leaves the text alone when the layout does not change', () => {
      const { box, change } = richBox({
        multipanel: true,
        contentCenter: '<p>Center</p>',
      });
      change({ multipanel: true });
      expect(box).toMatchObject({
        content: '',
        contentCenter: '<p>Center</p>',
      });
    });

    it('keeps the footnotes of the moved text', () => {
      const { workspace, discovery, edit, box, change } = richBox({
        content: '<p>Verse</p>',
      });
      edit([
        {
          action: 'insert_footnote',
          elementRef: discovery.reference(box),
          contentKey: 'content',
          htmlOffset: '<p>Verse'.length,
        },
      ]);
      const [footnote] = workspace.score.footnotes;
      change({ multipanel: true });
      expect(box.contentCenter).toContain(footnote.id);
      change({ multipanel: false });
      expect(box.content).toContain(footnote.id);
      expect(workspace.score.footnotes.map(({ id }) => id)).toEqual([
        footnote.id,
      ]);
    });
  });

  it('sets, clears, and resets the line height of a mode key', () => {
    const { workspace, discovery, edit } = document();
    const modeKey = new ModeKeyElement();
    workspace.score.staff.elements.unshift(modeKey);
    const change = (properties: object, reset: string[] = []) =>
      edit([
        {
          action: 'update',
          elementRef: discovery.reference(modeKey),
          elementType: 'ModeKey',
          properties,
          reset,
        },
      ]);

    change({ lineHeight: 1.5 });
    expect(modeKey.lineHeight).toBe(1.5);
    change({ lineHeight: null });
    expect(modeKey.lineHeight).toBeNull();
    change({}, ['lineHeight']);
    expect(modeKey.lineHeight).toBeUndefined();
    workspace.commandService.undo();
    expect(modeKey.lineHeight).toBeNull();
    expect(() => change({ lineHeight: -1 })).toThrow();
  });

  it('sets, replaces, and clears the text added to a mode key', () => {
    const { workspace, discovery, edit } = document();
    const modeKey = new ModeKeyElement();
    workspace.score.staff.elements.unshift(modeKey);
    const change = (properties: object, reset: string[] = []) =>
      edit([
        {
          action: 'update',
          elementRef: discovery.reference(modeKey),
          elementType: 'ModeKey',
          properties,
          reset,
        },
      ]);
    const line = [
      { kind: 'text', text: 'Glory.\nBoth. ', paragraphStyleId: 'title' },
      { kind: 'modeName' },
      { kind: 'modeSign' },
      { kind: 'startingNote' },
      { kind: 'text', text: ' (Hicaz)', fontSize: 16, color: '#123456' },
    ];
    const stored = [{ ...line[0], text: 'Glory. Both. ' }, ...line.slice(1)];

    expect(readElementProperty(modeKey, 'modeKeyLine')).toBeUndefined();
    change({ modeKeyLine: line });
    expect(modeKey.content).toEqual(stored);
    expect(readElementProperty(modeKey, 'modeKeyLine')).toEqual(stored);
    change({ templateId: 100, useOptionalDiatonicFthoras: false });
    expect(modeKey.content).toEqual(stored);
    change({ modeKeyLine: null });
    expect(modeKey.content).toBeNull();
    workspace.commandService.undo();
    expect(modeKey.content).toEqual(stored);
    change({}, ['modeKeyLine']);
    expect(modeKey.content).toBeNull();

    // A generated part is missing, repeated or unknown, or a style is unknown.
    for (const invalid of [
      line.slice(2),
      [...line, { kind: 'modeName' }],
      [...line, { kind: 'neume' }],
      [...line.slice(1), { kind: 'text', text: 'a', fontSize: 0 }],
      [...line.slice(1), { kind: 'text', text: 'a', paragraphStyleId: 'none' }],
    ]) {
      expect(() => change({ modeKeyLine: invalid })).toThrow();
    }
    expect(modeKey.content).toBeNull();
  });

  it('edits the line height of an embedded mode key', () => {
    const { workspace, discovery, edit } = document();
    const box = new RichTextBoxElement();
    box.content = '<p>Heading</p>';
    workspace.score.staff.elements.unshift(box);
    const change = (change: object) =>
      edit([
        {
          action: 'edit_rich_text_mode_key',
          elementRef: discovery.reference(box),
          contentKey: 'content',
          change,
        },
      ]);
    const lineHeight = () => {
      const [key] = readElementProperty(box, 'embeddedModeKeys') as {
        lineHeight?: number | null;
      }[];
      return key.lineHeight;
    };

    change({
      kind: 'insert',
      htmlOffset: 3,
      properties: { templateId: 100, useOptionalDiatonicFthoras: false },
    });
    expect(lineHeight()).toBeUndefined();
    const update = (properties: object, reset: string[] = []) =>
      change({ kind: 'update', index: 0, properties, reset });
    update({ lineHeight: 1.5 });
    expect(lineHeight()).toBe(1.5);
    update({ lineHeight: null });
    expect(lineHeight()).toBeNull();
    update({}, ['lineHeight']);
    expect(lineHeight()).toBeUndefined();
  });

  it('edits the text added to an embedded mode key', () => {
    const { workspace, discovery, edit } = document();
    const box = new RichTextBoxElement();
    box.content = '<p>Heading</p>';
    workspace.score.staff.elements.unshift(box);
    const change = (change: object) =>
      edit([
        {
          action: 'edit_rich_text_mode_key',
          elementRef: discovery.reference(box),
          contentKey: 'content',
          change,
        },
      ]);
    const update = (properties: object, reset: string[] = []) =>
      change({ kind: 'update', index: 0, properties, reset });
    const line = () => {
      const [key] = readElementProperty(box, 'embeddedModeKeys') as {
        modeKeyLine?: object[];
      }[];
      return key.modeKeyLine;
    };
    const modeKeyLine = [
      { kind: 'modeName' },
      { kind: 'text', text: ' (Enharmonic). ', paragraphStyleId: 'title' },
      { kind: 'modeSign' },
      { kind: 'startingNote' },
    ];

    change({
      kind: 'insert',
      htmlOffset: 3,
      properties: { templateId: 100, useOptionalDiatonicFthoras: false },
    });
    expect(line()).toBeUndefined();
    update({ modeKeyLine });
    expect(line()).toEqual(modeKeyLine);
    update({ templateId: 101, useOptionalDiatonicFthoras: false });
    expect(line()).toEqual(modeKeyLine);
    expect(() => update({ modeKeyLine: modeKeyLine.slice(1) })).toThrow();
    expect(() =>
      update({
        modeKeyLine: [
          ...modeKeyLine,
          { kind: 'text', text: 'a', paragraphStyleId: 'none' },
        ],
      }),
    ).toThrow();
    // The name the attribute is saved under is not part of the API.
    expect(() => update({ modeKeyContent: modeKeyLine })).toThrow();
    update({}, ['modeKeyLine']);
    expect(line()).toBeUndefined();
    workspace.commandService.undo();
    expect(line()).toEqual(modeKeyLine);
  });

  describe('martyriae and tempos in rich text', () => {
    function verse() {
      const { workspace, discovery, edit } = document();
      const box = new RichTextBoxElement();
      box.content = '<p>Verse</p>';
      workspace.score.staff.elements.unshift(box);
      const change = (change: object, target = box) =>
        edit([
          {
            action: 'edit_rich_text_music_sign',
            elementRef: discovery.reference(target),
            contentKey: 'content',
            change,
          },
        ]);
      const add = (signType: string, properties: object) =>
        change({ kind: 'insert', signType, htmlOffset: 3, properties });
      const update = (
        signType: string,
        properties: object,
        reset: string[] = [],
      ) => change({ kind: 'update', index: 0, signType, properties, reset });
      const signs = () => readElementProperty(box, 'embeddedMusicSigns');
      return { workspace, box, change, add, update, signs };
    }
    const place = { contentKey: 'content', index: 0 };

    it('inserts, updates, resets, removes and undoes a tempo', () => {
      const { workspace, box, change, add, update, signs } = verse();
      add('tempo', { neume: 'Quick' });
      const tempo = { ...place, signType: 'tempo', neume: 'Quick', bpm: 168 };
      expect(signs()).toEqual([tempo]);
      expect(box.content).toMatch(/^<p><span .*><\/span>Verse<\/p>$/);

      update('tempo', { neume: 'Slow', size: 'text' });
      const changed = {
        ...tempo,
        neume: 'Slow',
        size: 'text',
      };
      expect(signs()).toEqual([changed]);
      update('tempo', { size: 24 }, ['bpm']);
      expect(signs()).toEqual([
        {
          ...tempo,
          neume: 'Slow',
          bpm: TempoElement.getDefaultBpm(TempoSign.Slow),
          size: 24,
        },
      ]);

      change({ kind: 'remove', index: 0 });
      expect(box.content).toBe('<p>Verse</p>');
      expect(signs()).toBeUndefined();
      workspace.commandService.undo();
      workspace.commandService.undo();
      expect(signs()).toEqual([changed]);
    });

    it('chooses the note of a martyria and gives it back to the music', () => {
      const { workspace, add, update, signs } = verse();
      add('martyria', { fthora: 'HardChromaticPa_Top', tempoRight: 'Quick' });
      const martyria = {
        ...place,
        signType: 'martyria',
        auto: true,
        fthora: 'HardChromaticPa_Top',
        chromaticFthoraNote: getDefaultChromaticFthoraNote(
          Fthora.HardChromaticPa_Top,
        ),
        tempoRight: 'Quick',
        bpm: 168,
      };
      expect(signs()).toEqual([martyria]);

      update('martyria', { auto: false, note: 'Ga', scale: 'Diatonic' });
      const manual = {
        ...martyria,
        auto: false,
        note: 'Ga',
        scale: 'Diatonic',
      };
      expect(signs()).toEqual([manual]);

      update('martyria', { auto: true, fthora: null, tempoRight: null });
      expect(
        extractMusicSignsFromHtml(
          (workspace.score.staff.elements[0] as RichTextBoxElement).content,
        ),
      ).toEqual([{ kind: 'martyria', auto: true, bpm: 168 }]);
    });

    it('shows the note layout gives an automatic martyria', () => {
      const { box, add, signs } = verse();
      add('martyria', {});
      box.resolvedMusicSigns = {
        content: [
          {
            error: false,
            note: Note.Ga,
            scale: Scale.Diatonic,
            rootSign: RootSign.Nana,
            fthora: null,
            quantitativeNeumeFthora: null,
          },
        ],
      };
      expect(signs()).toEqual([
        {
          ...place,
          signType: 'martyria',
          auto: true,
          note: 'Ga',
          scale: 'Diatonic',
          rootSign: 'Nana',
        },
      ]);
    });

    it('shows no note for an automatic martyria in error', () => {
      const { box, add, signs } = verse();
      add('martyria', {});
      box.resolvedMusicSigns = {
        content: [
          {
            error: true,
            note: Note.Pa,
            scale: Scale.Diatonic,
            rootSign: RootSign.Alpha,
            fthora: null,
            quantitativeNeumeFthora: null,
          },
        ],
      };
      expect(signs()).toEqual([{ ...place, signType: 'martyria', auto: true }]);
    });

    it('rejects incomplete, conflicting and misplaced signs', () => {
      const { workspace, box, change, add, update } = verse();
      add('martyria', { tempoLeft: 'Slow' });
      const { content } = box;
      for (const attempt of [
        () => add('tempo', {}),
        () => add('tempo', { neume: 'Quick', fthora: null }),
        () => add('tempo', { neume: 'Quick', size: 'large' }),
        () => add('martyria', { note: 'Ga' }),
        () => add('martyria', { auto: false }),
        () => add('martyria', { alignRight: true }),
        () => update('martyria', { tempoRight: 'Quick' }),
        () => update('martyria', { auto: false }),
        () => update('martyria', {}),
        () => update('martyria', {}, ['unknown']),
        () => update('martyria', { bpm: 90 }, ['bpm']),
        () => update('tempo', { bpm: 90 }),
        () => change({ kind: 'remove', index: 1 }),
      ]) {
        expect(attempt).toThrow();
      }
      expect(box.content).toBe(content);

      const header = new RichTextBoxElement();
      header.content = '<p>Header</p>';
      workspace.score.headers.default.elements.splice(0, 1, header);
      expect(() =>
        change(
          {
            kind: 'insert',
            signType: 'martyria',
            htmlOffset: 3,
            properties: {},
          },
          header,
        ),
      ).toThrow('main-score');
    });
  });

  it('preserves explicit overrides, distinguishes normal line height from inheritance, and resets defaults', () => {
    const { workspace, discovery, edit } = document();
    const box = new TextBoxElement();
    box.lineHeight = 1.2;
    workspace.score.staff.elements.unshift(box);
    const ref = discovery.reference(box);
    edit([
      {
        action: 'update',
        elementRef: ref,
        elementType: 'TextBox',
        properties: { lineHeight: null, fontSize: 24 },
      },
    ]);
    expect(box.lineHeight).toBeNull();
    edit([
      {
        action: 'update',
        elementRef: ref,
        elementType: 'TextBox',
        reset: ['lineHeight'],
      },
    ]);
    expect(box.lineHeight).toBeUndefined();
    expect(box.fontSize).toBe(24);
    workspace.commandService.undo();
    expect(box.lineHeight).toBeNull();
    workspace.commandService.undo();
    expect(box.lineHeight).toBe(1.2);
    expect(box.fontSize).toBeNull();
  });

  it('uses normalized properties from the validated batch for creation and updates', () => {
    const { workspace, discovery, edit } = document();
    const plan = edit([
      insert([
        {
          elementType: 'Note',
          properties: { lyricsFontFamily: ' Missing Font ' },
        },
      ]),
    ]);
    const note = workspace.score.staff.elements[0] as NoteElement;
    expect(note.lyricsFontFamily).toBe('Missing Font');
    expect(plan.fontFamilies).toEqual([]);
    edit([update(discovery.reference(note), { lyricsColor: ' #123456 ' })]);
    expect(note.lyricsColor).toBe('#123456');
    workspace.commandService.undo();
    expect(note.lyricsColor).toBeNull();
  });

  it('preserves unavailable text fonts through edits, serialization and undo', () => {
    const { workspace, edit } = document();
    const before = saved(workspace);
    const plan = edit([
      insert([
        { elementType: 'DropCap', properties: { fontFamily: 'Missing Font' } },
        {
          elementType: 'Note',
          properties: { lyricsFontFamily: 'Missing Font' },
        },
      ]),
    ]);
    expect(plan.fontFamilies).toEqual([]);
    const roundTrip = SaveService.LoadScoreFromJson(
      SaveService.SaveScoreToJson(workspace.score),
    );
    expect(Reflect.get(roundTrip.staff.elements[0], 'fontFamily')).toBe(
      'Missing Font',
    );
    expect(Reflect.get(roundTrip.staff.elements[1], 'lyricsFontFamily')).toBe(
      'Missing Font',
    );
    workspace.commandService.undo();
    expect(saved(workspace)).toBe(before);
  });

  it.each([
    [insert([{ elementType: 'Empty' }])],
    [insert([{ elementType: 'Annotation' }])],
    [
      insert([
        {
          elementType: 'ImageBox',
          properties: { data: 'https://example.com/image.png' },
        },
      ]),
    ],
    [
      insert([
        {
          elementType: 'Note',
          properties: { secondaryFthora: 'DiatonicNiLow_TopSecondary' },
        },
      ]),
    ],
    [
      insert([
        { elementType: 'DropCap', properties: { paragraphStyleId: 'missing' } },
      ]),
    ],
    [
      insert([
        {
          elementType: 'Note',
          properties: { lyricsColor: 'red; display:none' },
        },
      ]),
    ],
    [insert([{ elementType: 'Note', properties: { keyHelper: 5 } }])],
    [
      insert([
        { elementType: 'Note', clientId: 'same' },
        { elementType: 'Note', clientId: 'same' },
      ]),
    ],
    [{ action: 'remove_range', start: 0, end: 1 }],
    [{ action: 'remove_range', start: 2, end: 3 }],
    [
      {
        action: 'remove_range',
        collection: { kind: 'headers', variant: 'default' },
        start: 0,
        end: 1,
      },
    ],
  ])('rejects invalid batch %j without musical edits', (...actions) => {
    const { workspace, edit } = document();
    const before = saved(workspace);
    expect(() => edit(actions)).toThrow();
    expect(saved(workspace)).toBe(before);
    expect(workspace.hasUnsavedChanges).toBe(false);
  });

  it("names only the score's own initial martyria styles on mode keys", () => {
    const { workspace, edit } = document();
    const [ownStyle] = workspace.score.initialMartyriaStyles;
    const modeKey = { templateId: 100, useOptionalDiatonicFthoras: false };
    edit([
      insert([
        {
          elementType: 'ModeKey',
          properties: { ...modeKey, initialMartyriaStyleId: ownStyle.id },
        },
      ]),
    ]);
    expect(
      (workspace.score.staff.elements[0] as ModeKeyElement)
        .initialMartyriaStyleId,
    ).toBe(ownStyle.id);

    const before = saved(workspace);
    // A common wording's name is not a style either.
    for (const initialMartyriaStyleId of ['classic', 'missing']) {
      expect(() =>
        edit([
          insert([
            {
              elementType: 'ModeKey',
              properties: { ...modeKey, initialMartyriaStyleId },
            },
          ]),
        ]),
      ).toThrow('STYLE_NOT_FOUND');
    }
    expect(saved(workspace)).toBe(before);
  });

  it('supports every writable element type and saves/reopens the result', () => {
    const { workspace, edit } = document();
    edit([
      insert([
        {
          elementType: 'ModeKey',
          properties: { templateId: 100, useOptionalDiatonicFthoras: false },
        },
        {
          elementType: 'Note',
          clientId: 'note',
          properties: {
            quantitativeNeume: 'Oligon',
            lyrics: 'Al',
            lyricsFontSize: 21,
          },
        },
        {
          elementType: 'Martyria',
          properties: { auto: false, verticalOffset: 17 },
        },
        { elementType: 'Tempo', properties: { neume: 'Quick', bpm: 123 } },
        { elementType: 'TextBox', properties: { content: 'Plain text' } },
        {
          elementType: 'RichTextBox',
          properties: { content: '<p>Rich text</p>' },
        },
        { elementType: 'DropCap', properties: { content: 'A', fontSize: 40 } },
        { elementType: 'ImageBox', properties: { imagePath: '/tmp/test.png' } },
      ]),
      {
        action: 'insert',
        collection: {
          kind: 'children',
          parentRef: '@note',
          collection: 'annotations',
        },
        elements: [
          {
            elementType: 'Annotation',
            properties: { text: '<p>Annotation</p>', x: 5 },
          },
        ],
      },
      {
        action: 'insert',
        collection: {
          kind: 'children',
          parentRef: '@note',
          collection: 'alternateLines',
        },
        elements: [{ elementType: 'AlternateLine', clientId: 'alternate' }],
      },
      {
        action: 'insert',
        collection: {
          kind: 'children',
          parentRef: '@alternate',
          collection: 'elements',
        },
        elements: [{ elementType: 'Note', properties: { lyrics: 'Nested' } }],
      },
    ]);
    const loaded = SaveService.LoadScoreFromJson(JSON.parse(saved(workspace)));
    expect(
      JSON.parse(JSON.stringify(SaveService.SaveScoreToJson(loaded))),
    ).toEqual(JSON.parse(saved(workspace)));
  });

  it('replaces elements with positional break state and preserves collection identity for older history', () => {
    const { workspace, discovery, edit } = document();
    edit([
      insert([
        {
          elementType: 'Note',
          properties: { lineBreak: true, pageBreak: true },
        },
      ]),
    ]);
    const note = workspace.score.staff.elements[0];
    workspace.selectedElement = note;
    const staff = workspace.score.staff.elements;
    edit([
      {
        action: 'replace',
        elementRef: discovery.reference(note),
        element: { elementType: 'Tempo', clientId: 'replacement' },
      },
    ]);
    expect(staff[0].lineBreak).toBe(true);
    expect(staff[0].pageBreak).toBe(true);
    expect(workspace.selectedElement).toBeNull();
    workspace.commandService.undo();
    expect(staff[0]).toBe(note);
    workspace.commandService.undo();
    expect(staff).toHaveLength(0);
    workspace.commandService.redo();
    expect(staff[0]).toBe(note);
  });

  it.each([
    { start: 0, removed: 0, inserted: 1 },
    { start: 2, removed: 0, inserted: 1 },
    { start: 4, removed: 0, inserted: 1 },
    { start: 0, removed: 1, inserted: 0 },
    { start: 2, removed: 1, inserted: 0 },
    { start: 3, removed: 1, inserted: 0 },
    { start: 1, removed: 2, inserted: 1 },
    { start: 1, removed: 1, inserted: 2 },
    { start: 0, removed: 4, inserted: 0 },
  ])(
    'limits structural commands to the changed region: %j',
    ({ start, removed, inserted }) => {
      const { workspace, edit } = document();
      edit([
        insert(Array.from({ length: 4 }, () => ({ elementType: 'Note' }))),
      ]);
      const staff = workspace.score.staff.elements;
      const original = [...staff];
      const before = saved(workspace);
      const plan = planElementEdits(
        workspace,
        new ElementDiscovery(),
        elementEditBatchSchema.parse([
          { action: 'remove_range', start, end: start + removed },
          ...(inserted > 0
            ? [
                {
                  action: 'insert',
                  index: start,
                  elements: Array.from({ length: inserted }, () => ({
                    elementType: 'Note',
                  })),
                },
              ]
            : []),
        ]),
        [],
      );
      expect(plan.commands).toHaveLength(removed + (inserted > 0 ? 1 : 0));
      expect(saved(workspace)).toBe(before);
      applyElementEdits(workspace, plan);
      const final = [...staff];
      const after = saved(workspace);
      const expectElements = (expected: typeof original) => {
        expect(workspace.score.staff.elements).toBe(staff);
        expect(staff).toHaveLength(expected.length);
        expected.forEach((element, index) =>
          expect(staff[index]).toBe(element),
        );
      };
      original
        .slice(0, start)
        .forEach((element, index) => expect(staff[index]).toBe(element));
      original
        .slice(start + removed)
        .forEach((element, index) =>
          expect(staff[start + inserted + index]).toBe(element),
        );
      for (let cycle = 0; cycle < 2; cycle++) {
        workspace.commandService.undo();
        expectElements(original);
        expect(saved(workspace)).toBe(before);
        workspace.commandService.undo();
        expectElements([]);
        workspace.commandService.redo();
        expectElements(original);
        workspace.commandService.redo();
        expectElements(final);
        expect(saved(workspace)).toBe(after);
      }
    },
  );

  it('preserves nested arrays and older property history across structural edits', () => {
    const { workspace, discovery, edit } = document();
    edit([
      insert([{ elementType: 'Note', clientId: 'main' }]),
      {
        action: 'insert',
        collection: {
          kind: 'children',
          parentRef: '@main',
          collection: 'alternateLines',
        },
        elements: [{ elementType: 'AlternateLine', clientId: 'line' }],
      },
      {
        action: 'insert',
        collection: {
          kind: 'children',
          parentRef: '@line',
          collection: 'elements',
        },
        elements: Array.from({ length: 3 }, () => ({ elementType: 'Note' })),
      },
    ]);
    const staff = workspace.score.staff.elements;
    const main = staff[0] as NoteElement;
    const line = main.alternateLines[0];
    const children = line.elements;
    const original = [...children];
    const beforeProperty = saved(workspace);
    edit([update(discovery.reference(children[0]), { lyrics: 'old history' })]);
    const beforeStructure = saved(workspace);
    const collection = {
      kind: 'children',
      parentRef: discovery.reference(line),
      collection: 'elements',
    };
    const plan = edit([
      { action: 'remove_range', collection, start: 1, end: 2 },
      {
        action: 'insert',
        collection,
        index: 1,
        elements: [{ elementType: 'Note' }, { elementType: 'Note' }],
      },
      update(discovery.reference(children[0]), { lyrics: 'new history' }),
      { action: 'insert', index: 0, elements: [{ elementType: 'Tempo' }] },
    ]);
    expect(plan.commands).toHaveLength(4);
    const after = saved(workspace);
    const replacement = children[1];
    for (let cycle = 0; cycle < 2; cycle++) {
      expect(main.alternateLines[0].elements).toBe(children);
      expect(children[0]).toBe(original[0]);
      expect(children[3]).toBe(original[2]);
      workspace.commandService.undo();
      expect(saved(workspace)).toBe(beforeStructure);
      original.forEach((element, index) =>
        expect(children[index]).toBe(element),
      );
      workspace.commandService.undo();
      expect(saved(workspace)).toBe(beforeProperty);
      workspace.commandService.undo();
      expect(staff).toHaveLength(0);
      workspace.commandService.redo();
      expect(staff[0]).toBe(main);
      workspace.commandService.redo();
      workspace.commandService.redo();
      expect(workspace.score.staff.elements).toBe(staff);
      expect(children[1]).toBe(replacement);
      expect(saved(workspace)).toBe(after);
    }
  });

  it('handles sequential range edits, removed references and no-op batches', () => {
    const { workspace, discovery, edit } = document();
    edit([
      insert([
        { elementType: 'Note', clientId: 'a' },
        { elementType: 'Note', clientId: 'b' },
      ]),
      { action: 'remove_range', start: 0, end: 1 },
    ]);
    const note = workspace.score.staff.elements[0];
    const ref = discovery.reference(note);
    const noOp = planElementEdits(
      workspace,
      discovery,
      elementEditBatchSchema.parse([update(ref, { lyrics: '' })]),
      [],
    );
    expect(applyElementEdits(workspace, noOp)).toBe(false);
    expect(() =>
      edit([
        { action: 'remove', elementRef: ref },
        update(ref, { lyrics: 'missing' }),
      ]),
    ).toThrow('ELEMENT_NOT_FOUND');
    expect(workspace.score.staff.elements[0]).toBe(note);
    const other = new ElementDiscovery();
    expect(() =>
      planElementEdits(
        workspace,
        other,
        elementEditBatchSchema.parse([
          update(ref, { lyrics: 'cross-document' }),
        ]),
        [],
      ),
    ).toThrow('ELEMENT_NOT_FOUND');
  });

  it('uses shared lyric assignment and respects locked staff lyrics in the same undo batch', () => {
    const { workspace, discovery, edit } = document();
    edit([
      insert([{ elementType: 'Note' }, { elementType: 'Note' }]),
      { action: 'set_staff_lyrics', text: 'Al- le', locked: true },
    ]);
    expect((workspace.score.staff.elements[0] as NoteElement).lyrics).toBe(
      'Al',
    );
    expect(workspace.score.staff.lyrics).toMatchObject({
      text: 'Al- le',
      locked: true,
    });
    expect(() =>
      edit([{ action: 'assign_lyrics', text: 'different' }]),
    ).toThrow('LYRICS_LOCKED');
    expect(() =>
      edit([
        update(discovery.reference(workspace.score.staff.elements[0]), {
          lyrics: 'different',
        }),
      ]),
    ).toThrow('LYRICS_LOCKED');
    workspace.commandService.undo();
    expect(workspace.score.staff.elements).toHaveLength(0);
    expect(workspace.score.staff.lyrics.locked).toBe(false);
    workspace.commandService.redo();
    expect((workspace.score.staff.elements[1] as NoteElement).lyrics).toBe(
      'le',
    );
  });
  it('preserves omitted chromatic interpretations when resending the current fthora', () => {
    const { workspace, discovery, edit } = document();
    edit([
      insert([
        {
          elementType: 'Note',
          properties: {
            fthora: 'SoftChromaticPa_Top',
            chromaticFthoraNote: 'Thi',
          },
        },
      ]),
    ]);
    const note = workspace.score.staff.elements[0] as NoteElement;
    const ref = discovery.reference(note);
    edit([update(ref, { fthora: 'SoftChromaticPa_Top' })]);
    expect(note.chromaticFthoraNote).toBe('Thi');
    edit([update(ref, { fthora: 'HardChromaticPa_Top' })]);
    expect(note.chromaticFthoraNote).toBe('Pa');
    edit([
      update(ref, {
        fthora: 'SoftChromaticPa_Top',
        chromaticFthoraNote: 'Thi',
      }),
    ]);
    expect(note.chromaticFthoraNote).toBe('Thi');
    workspace.commandService.undo();
    expect(note.chromaticFthoraNote).toBe('Pa');
  });

  it.each([
    [
      'Note',
      'secondaryFthora',
      'secondaryChromaticFthoraNote',
      'SoftChromaticPa_TopSecondary',
      'OligonPlusKentemata',
    ],
    [
      'Note',
      'tertiaryFthora',
      'tertiaryChromaticFthoraNote',
      'SoftChromaticPa_TopTertiary',
      'OligonPlusRunningElaphronPlusKentemata',
    ],
    [
      'Martyria',
      'fthora',
      'chromaticFthoraNote',
      'SoftChromaticPa_Top',
      'Oligon',
    ],
    [
      'Martyria',
      'quantitativeNeumeFthora',
      'quantitativeNeumeChromaticFthoraNote',
      'SoftChromaticPa_Top',
      'Oligon',
    ],
  ])(
    'preserves omitted %s %s interpretation',
    (elementType, fthoraKey, noteKey, fthora, quantitativeNeume) => {
      const { workspace, discovery, edit } = document();
      edit([
        insert([
          {
            elementType,
            properties: {
              quantitativeNeume,
              [fthoraKey]: fthora,
              [noteKey]: 'Thi',
            },
          },
        ]),
      ]);
      const element = workspace.score.staff.elements[0];
      edit([
        {
          action: 'update',
          elementType,
          elementRef: discovery.reference(element),
          properties: { [fthoraKey]: fthora },
        },
      ]);
      expect(Reflect.get(element, noteKey)).toBe('Thi');
    },
  );

  it('allows alternate-line lyric updates and assignments while main staff lyrics are locked', () => {
    const { workspace, discovery, edit } = document();
    edit([
      insert([{ elementType: 'Note', clientId: 'main' }]),
      {
        action: 'insert',
        collection: {
          kind: 'children',
          parentRef: '@main',
          collection: 'alternateLines',
        },
        elements: [{ elementType: 'AlternateLine', clientId: 'alt' }],
      },
      { action: 'set_staff_lyrics', text: 'main', locked: true },
      {
        action: 'insert',
        collection: {
          kind: 'children',
          parentRef: '@alt',
          collection: 'elements',
        },
        elements: [{ elementType: 'Note', properties: { lyrics: 'original' } }],
      },
    ]);
    const main = workspace.score.staff.elements[0] as NoteElement;
    const alternate = main.alternateLines[0];
    const note = alternate.elements[0] as NoteElement;
    edit([update(discovery.reference(note), { lyrics: 'direct' })]);
    expect(note.lyrics).toBe('direct');
    edit([
      {
        action: 'assign_lyrics',
        collection: {
          kind: 'children',
          parentRef: discovery.reference(alternate),
          collection: 'elements',
        },
        text: 'parsed',
      },
    ]);
    expect(note.lyrics).toBe('parsed');
    expect(main.lyrics).toBe('main');
    expect(workspace.score.staff.lyrics.locked).toBe(true);
    workspace.commandService.undo();
    expect(note.lyrics).toBe('direct');
    expect(() =>
      edit([update(discovery.reference(main), { lyrics: 'blocked' })]),
    ).toThrow('LYRICS_LOCKED');
  });

  it.each([
    ['Al-le-lu', false, ['Al', 'le', 'lu']],
    ['Al___', false, ['Al', '', '']],
    ['\u03c4\u03c9___', false, ['\u03c4\u03c9', '', '']],
    ['\u03c4\u03c9\u03bd___', false, ['\u03c4\u03c9', '', '\u03c9\u03bd']],
    ['\u03c4\u03c9\u03bd___', true, ['\u03c4\u03c9\u03bd', '', '']],
  ])(
    'documents parser output for %s with Greek disabled=%s',
    (text, disabled, expected) => {
      const { workspace, discovery, edit } = document();
      workspace.score.pageSetup.disableGreekMelismata = disabled;
      edit([
        insert(
          Array.from({ length: 3 }, () => ({
            elementType: 'Note',
            properties: { acceptsLyrics: AcceptsLyricsOption.Yes },
          })),
        ),
        { action: 'assign_lyrics', text, end: 3 },
      ]);
      const notes = workspace.score.staff.elements.slice(0, 3) as NoteElement[];
      expect(notes.map((note) => note.lyrics)).toEqual(expected);
      expect(notes[0].isMelismaStart).toBe(true);
      expect(notes[0].isHyphen).toBe(
        text.includes('-') || (!disabled && text.includes('\u03bd')),
      );
      edit([update(discovery.reference(notes[0]), { lyrics: 'Al-' })]);
      expect(notes[0].lyrics).toBe('Al-');
      expect(notes[0].isHyphen).toBe(
        text.includes('-') || (!disabled && text.includes('\u03bd')),
      );
    },
  );
  it.each([
    ['tie', 'Al', { tie: 'YfenAbove' }],
    ['Greek melisma', '\u03c4\u03c9\u03bd___', {}],
  ])(
    'rejects lyric ranges cutting a %s without changing content or history',
    (_label, text, properties) => {
      const { workspace, edit } = document();
      edit([
        insert([
          { elementType: 'Note', properties },
          { elementType: 'Note' },
          { elementType: 'Note' },
        ]),
        { action: 'assign_lyrics', text, end: 3 },
      ]);
      const before = saved(workspace);
      workspace.hasUnsavedChanges = false;
      for (const range of [
        { start: 1, end: 3 },
        { start: 0, end: 1 },
        ...(_label === 'Greek melisma'
          ? [
              { start: 2, end: 3 },
              { start: 0, end: 2 },
            ]
          : []),
      ]) {
        expect(() =>
          edit([{ action: 'assign_lyrics', text: 'new', ...range }]),
        ).toThrow('Expand start/end');
        expect(saved(workspace)).toBe(before);
        expect(workspace.hasUnsavedChanges).toBe(false);
      }
      workspace.commandService.undo();
      expect(workspace.score.staff.elements).toHaveLength(0);
      workspace.commandService.redo();
      expect(saved(workspace)).toBe(before);
      edit([{ action: 'assign_lyrics', start: 0, end: 3, text: 'complete' }]);
    },
  );

  it('permits an independent lyric range and respects explicit acceptsLyrics over a preceding tie', () => {
    const { workspace, edit } = document();
    edit([
      insert([
        {
          elementType: 'Note',
          properties: { lyrics: 'keep', tie: 'YfenAbove' },
        },
        { elementType: 'Note', properties: { acceptsLyrics: 'Yes' } },
        { elementType: 'Note', properties: { lyrics: 'outside' } },
      ]),
    ]);
    edit([{ action: 'assign_lyrics', start: 1, end: 2, text: 'inside' }]);
    expect(
      (workspace.score.staff.elements.slice(0, 3) as NoteElement[]).map(
        (note) => note.lyrics,
      ),
    ).toEqual(['keep', 'inside', 'outside']);
  });

  it('rejects conflicting final martyria tempos and requires explicit clearing when switching positions', () => {
    const { workspace, discovery, edit } = document();
    edit([
      insert([{ elementType: 'Martyria', properties: { tempo: 'Moderate' } }]),
    ]);
    const martyria = workspace.score.staff.elements[0];
    const ref = discovery.reference(martyria);
    const before = saved(workspace);
    const change = (properties: object) => ({
      action: 'update',
      elementType: 'Martyria',
      elementRef: ref,
      properties,
    });
    for (const properties of [
      { tempoLeft: 'Quick' },
      { tempoLeft: 'Quick', tempoRight: 'Slow' },
    ]) {
      expect(() => edit([change(properties)])).toThrow('Explicitly clear');
      expect(saved(workspace)).toBe(before);
    }
    expect(() =>
      edit([
        insert([
          {
            elementType: 'Martyria',
            properties: { tempo: 'Moderate', tempoLeft: 'Quick' },
          },
        ]),
      ]),
    ).toThrow('Explicitly clear');
    edit([change({ tempo: null, tempoLeft: 'Quick' })]);
    expect(Reflect.get(martyria, 'tempo')).toBeNull();
    expect(Reflect.get(martyria, 'tempoLeft')).toBe('Quick');
    workspace.commandService.undo();
    expect(saved(workspace)).toBe(before);
    // Only final combinations matter, allowing a switch in sequential actions.
    edit([change({ tempoRight: 'Slow' }), change({ tempo: null })]);
    expect(Reflect.get(martyria, 'tempoRight')).toBe('Slow');
  });
  it.each([
    ['Tempo', 'neume', 'Quick', 168],
    ['Tempo', 'neume', 'VerySlowAbove', 40],
    ['Martyria', 'tempo', 'Quick', 168],
    ['Martyria', 'tempoLeft', 'Quick', 168],
    ['Martyria', 'tempoRight', 'QuickAbove', 168],
    ['ModeKey', 'tempo', 'Slow', 80],
  ])(
    'defaults %s %s BPM on creation/replacement while preserving partial-update omissions',
    (elementType, signKey, sign, bpm) => {
      const { workspace, discovery, edit } = document();
      const templateProperties =
        elementType === 'ModeKey'
          ? { templateId: 100, useOptionalDiatonicFthoras: false }
          : {};
      edit([
        insert([
          {
            elementType,
            properties: { ...templateProperties, [signKey]: sign },
          },
        ]),
      ]);
      const element = workspace.score.staff.elements[0];
      expect(Reflect.get(element, 'bpm')).toBe(bpm);
      const loaded = SaveService.LoadScoreFromJson(
        JSON.parse(saved(workspace)),
      );
      expect(Reflect.get(loaded.staff.elements[0], 'bpm')).toBe(bpm);
      edit([
        {
          action: 'update',
          elementRef: discovery.reference(element),
          elementType,
          properties: { [signKey]: 'Moderate' },
        },
      ]);
      expect(Reflect.get(element, 'bpm')).toBe(bpm);
      edit([
        {
          action: 'replace',
          elementRef: discovery.reference(element),
          element: {
            elementType,
            properties: { ...templateProperties, [signKey]: sign, bpm: 123 },
          },
        },
      ]);
      const replacement = workspace.score.staff.elements[0];
      expect(Reflect.get(replacement, 'bpm')).toBe(123);
      edit([
        {
          action: 'replace',
          elementRef: discovery.reference(replacement),
          element: {
            elementType,
            properties: { ...templateProperties, [signKey]: sign },
          },
        },
      ]);
      expect(Reflect.get(workspace.score.staff.elements[0], 'bpm')).toBe(bpm);
      workspace.commandService.undo();
      expect(workspace.score.staff.elements[0]).toBe(replacement);
      expect(Reflect.get(replacement, 'bpm')).toBe(123);
    },
  );

  it.each([
    { elements: [{ elementType: 'Note' }], text: 'Al-le-lu', start: 0, end: 1 },
    { elements: [{ elementType: 'Note' }], text: 'Al', start: 0, end: 0 },
    { elements: [{ elementType: 'Tempo' }], text: 'Al', start: 0, end: 1 },
    {
      elements: [{ elementType: 'Note', properties: { acceptsLyrics: 'No' } }],
      text: 'Al',
      start: 0,
      end: 1,
    },
    {
      elements: [
        { elementType: 'Note', properties: { tie: 'YfenAbove' } },
        { elementType: 'Note' },
      ],
      text: 'Al-le',
      start: 0,
      end: 2,
    },
    {
      elements: [
        { elementType: 'Note' },
        { elementType: 'Note', properties: { acceptsLyrics: 'MelismaOnly' } },
      ],
      text: 'Al-le',
      start: 0,
      end: 2,
    },
    {
      elements: [{ elementType: 'Note' }, { elementType: 'Note' }],
      text: '\u03c4\u03c9\u03bd___',
      start: 0,
      end: 2,
    },
    {
      elements: [{ elementType: 'DropCap' }, { elementType: 'Note' }],
      text: 'Al-le',
      start: 0,
      end: 2,
    },
  ])(
    'rejects unconsumed range lyrics atomically: %j',
    ({ elements, text, start, end }) => {
      const { workspace, discovery, edit } = document();
      edit([insert(elements)]);
      const before = saved(workspace);
      const ref = discovery.reference(workspace.score.staff.elements[0]);
      workspace.hasUnsavedChanges = false;
      expect(() =>
        edit([{ action: 'assign_lyrics', text, start, end }]),
      ).toThrow('Lyrics exceed the range capacity');
      expect(saved(workspace)).toBe(before);
      expect(workspace.hasUnsavedChanges).toBe(false);
      expect(discovery.reference(workspace.score.staff.elements[0])).toBe(ref);
      workspace.commandService.undo();
      expect(workspace.score.staff.elements).toHaveLength(0);
    },
  );

  it('accepts exact-fit lyrics including drop caps and trailing whitespace, and retains locked surplus for future notes', () => {
    const { workspace, edit } = document();
    edit([
      insert([{ elementType: 'DropCap' }, { elementType: 'Note' }]),
      { action: 'assign_lyrics', text: 'Al   ', end: 2 },
    ]);
    expect(Reflect.get(workspace.score.staff.elements[0], 'content')).toBe('A');
    expect((workspace.score.staff.elements[1] as NoteElement).lyrics).toBe('l');
    edit([{ action: 'assign_lyrics', text: '   ', start: 0, end: 0 }]);
    edit([{ action: 'set_staff_lyrics', text: 'Al-le-lu', locked: true }]);
    expect(workspace.score.staff.lyrics.text).toBe('Al-le-lu');
    edit([insert([{ elementType: 'Note' }, { elementType: 'Note' }])]);
    expect(
      (workspace.score.staff.elements.slice(1, 4) as NoteElement[]).map(
        (note) => note.lyrics,
      ),
    ).toEqual(['l', 'le', 'lu']);
  });
});

describe('mode-key template transactions', () => {
  it.each(
    modeKeyTemplates.flatMap((template) =>
      [true, false].map((enabled) => ({ template, enabled })),
    ),
  )(
    'constructs template $template.id with optional fthoras $enabled and round-trips it',
    ({ template, enabled }) => {
      const { workspace, edit } = document();
      edit([
        insert([
          {
            elementType: 'ModeKey',
            properties: {
              templateId: template.id,
              useOptionalDiatonicFthoras: enabled,
            },
          },
        ]),
      ]);
      const expected = ModeKeyElement.createFromTemplate(template, enabled);
      expect(
        (
          workspace.score.staff.elements[0] as ModeKeyElement
        ).getClipboardProperties(),
      ).toEqual(expected.getClipboardProperties());
      const loaded = SaveService.LoadScoreFromJson(
        JSON.parse(saved(workspace)),
      );
      expect(
        (loaded.staff.elements[0] as ModeKeyElement).getClipboardProperties(),
      ).toEqual(expected.getClipboardProperties());
      expect(
        Object.hasOwn(
          workspace.score.staff.elements[0],
          'useOptionalDiatonicFthoras',
        ),
      ).toBe(false);
      expect(workspace.score.pageSetup.useOptionalDiatonicFthoras).toBe(false);
    },
  );

  it('clears old template fields, preserves unrelated settings, and supports undo/redo', () => {
    const { workspace, discovery, edit } = document();
    edit([
      insert([
        {
          elementType: 'ModeKey',
          properties: {
            templateId: 603,
            useOptionalDiatonicFthoras: true,
            alignment: 'left',
            color: '#123456',
            tempo: 'Slow',
            bpm: 123,
            ignoreAttractions: true,
          },
        },
      ]),
    ]);
    const element = workspace.score.staff.elements[0] as ModeKeyElement;
    const elementRef = discovery.reference(element);
    const before = saved(workspace);
    edit([
      {
        action: 'update',
        elementRef,
        elementType: 'ModeKey',
        properties: { templateId: 100, useOptionalDiatonicFthoras: true },
      },
    ]);
    expect(element).toMatchObject({
      templateId: 100,
      mode: 1,
      scaleNote: 'Pa',
      note2: null,
      quantitativeNeumeAboveNote2: null,
      fthoraAboveNote: Fthora.DiatonicPa_Top,
      alignment: 'left',
      color: '#123456',
      tempo: 'Slow',
      bpm: 123,
      ignoreAttractions: true,
    });
    const after = saved(workspace);
    workspace.commandService.undo();
    expect(saved(workspace)).toBe(before);
    workspace.commandService.redo();
    expect(saved(workspace)).toBe(after);
    edit([
      {
        action: 'update',
        elementRef,
        elementType: 'ModeKey',
        properties: { templateId: 100, useOptionalDiatonicFthoras: false },
      },
    ]);
    expect(element.fthoraAboveNote).toBeNull();
    edit([
      {
        action: 'update',
        elementRef,
        elementType: 'ModeKey',
        properties: { color: '#abcdef' },
      },
    ]);
    expect(element.templateId).toBe(100);
    expect(element.color).toBe('#abcdef');
    edit([
      {
        action: 'replace',
        elementRef,
        element: {
          elementType: 'ModeKey',
          properties: { templateId: 604, useOptionalDiatonicFthoras: false },
        },
      },
    ]);
    expect(workspace.score.staff.elements[0]).toMatchObject({
      templateId: 604,
      mode: 6,
      scale: 'HardChromatic',
      scaleNote: 'PaHigh',
      fthoraAboveNote: Fthora.HardChromaticPa_Top,
    });
  });

  it.each([
    {},
    { templateId: 100 },
    { useOptionalDiatonicFthoras: true },
    { templateId: 999, useOptionalDiatonicFthoras: false },
    { templateId: null, useOptionalDiatonicFthoras: false },
    { templateId: 100, useOptionalDiatonicFthoras: null },
    {
      templateId: 100,
      useOptionalDiatonicFthoras: false,
      scale: 'HardChromatic',
    },
  ])(
    'rejects incomplete or conflicting creation and replacement %j atomically',
    (properties) => {
      const { workspace, discovery, edit } = document();
      const before = saved(workspace);
      expect(() =>
        edit([
          insert([
            { elementType: 'Note' },
            { elementType: 'ModeKey', properties },
          ]),
        ]),
      ).toThrow();
      expect(saved(workspace)).toBe(before);
      edit([insert([{ elementType: 'Note' }])]);
      const beforeReplace = saved(workspace);
      expect(() =>
        edit([
          {
            action: 'replace',
            elementRef: discovery.reference(workspace.score.staff.elements[0]),
            element: { elementType: 'ModeKey', properties },
          },
        ]),
      ).toThrow();
      expect(saved(workspace)).toBe(beforeReplace);
    },
  );

  it.each([
    { properties: { templateId: 100 } },
    { properties: { useOptionalDiatonicFthoras: false } },
    { properties: { templateId: 999, useOptionalDiatonicFthoras: false } },
    {
      properties: { templateId: 100, useOptionalDiatonicFthoras: false },
      reset: ['note2'],
    },
    { properties: {}, reset: ['templateId'] },
    { properties: {}, reset: ['useOptionalDiatonicFthoras'] },
  ])('rejects invalid template updates %j without changes', (change) => {
    const { workspace, discovery, edit } = document();
    edit([
      insert([
        {
          elementType: 'ModeKey',
          properties: { templateId: 100, useOptionalDiatonicFthoras: false },
        },
      ]),
    ]);
    const before = saved(workspace);
    expect(() =>
      edit([
        {
          action: 'update',
          elementRef: discovery.reference(workspace.score.staff.elements[0]),
          elementType: 'ModeKey',
          ...change,
        },
      ]),
    ).toThrow();
    expect(saved(workspace)).toBe(before);
  });
});
