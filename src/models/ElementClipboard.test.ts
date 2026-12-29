import { describe, expect, it } from 'vitest';

import { SaveService } from '@/services/SaveService';

import {
  DropCapElement,
  ImageBoxElement,
  MartyriaElement,
  ModeKeyElement,
  NoteElement,
  RichTextBoxElement,
  type ScoreElement,
  TempoElement,
  TextBoxElement,
} from './Element';
import {
  DropCapElement as DropCapElement_v1,
  ImageBoxElement as ImageBoxElement_v1,
  MartyriaElement as MartyriaElement_v1,
  ModeKeyElement as ModeKeyElement_v1,
  NoteElement as NoteElement_v1,
  RichTextBoxElement as RichTextBoxElement_v1,
  TempoElement as TempoElement_v1,
  TextBoxElement as TextBoxElement_v1,
} from './save/v1/Element';

// Gives every simple property a value other than its default, so that a
// property that is saved but not copied shows up in the saved copy.
function changeEveryProperty<T extends ScoreElement>(element: T) {
  for (const [key, value] of Object.entries(element)) {
    if (key === 'elementType') {
      continue;
    }
    if (typeof value === 'boolean') {
      Reflect.set(element, key, !value);
    } else if (typeof value === 'number') {
      Reflect.set(element, key, value + 7);
    } else if (value == null || typeof value === 'string') {
      Reflect.set(element, key, `changed-${key}`);
    }
  }
  return element;
}

function saveNote(element: NoteElement) {
  const saved = new NoteElement_v1();
  SaveService.SaveNote(saved, element);
  return saved;
}

function saveMartyria(element: MartyriaElement) {
  const saved = new MartyriaElement_v1();
  SaveService.SaveMartyria(saved, element);
  return saved;
}

function saveTempo(element: TempoElement) {
  const saved = new TempoElement_v1();
  SaveService.SaveTempo(saved, element);
  return saved;
}

function saveTextBox(element: TextBoxElement) {
  const saved = new TextBoxElement_v1();
  SaveService.SaveTextBox(saved, element);
  return saved;
}

function saveRichTextBox(element: RichTextBoxElement) {
  const saved = new RichTextBoxElement_v1();
  SaveService.SaveRichTextBox(saved, element);
  return saved;
}

function saveModeKey(element: ModeKeyElement) {
  const saved = new ModeKeyElement_v1();
  SaveService.SaveModeKey(saved, element);
  return saved;
}

function saveDropCap(element: DropCapElement) {
  const saved = new DropCapElement_v1();
  SaveService.SaveDropCap(saved, element);
  return saved;
}

function saveImageBox(element: ImageBoxElement) {
  const saved = new ImageBoxElement_v1();
  SaveService.SaveImageBox(saved, element);
  return saved;
}

describe('copied elements', () => {
  it('keep every saved property of a note but Keep With Next', () => {
    const note = changeEveryProperty(new NoteElement());
    // Bars are copied by clone (see copyBarsTo).
    note.barAfter = null;
    note.barInside = null;

    expect(saveNote(note.clone())).toEqual({
      ...saveNote(note),
      // Like breaks, it belongs to the position.
      keepWithNext: undefined,
    });
  });

  it('keep every saved property of a martyria', () => {
    const martyria = changeEveryProperty(new MartyriaElement());
    martyria.barAfter = null;

    expect(saveMartyria(martyria.clone())).toEqual(saveMartyria(martyria));
  });

  it('keep every saved property of a tempo', () => {
    const tempo = changeEveryProperty(new TempoElement());
    tempo.barAfter = null;

    expect(saveTempo(tempo.clone())).toEqual(saveTempo(tempo));
  });

  it('keep every saved property of a text box but its measured height', () => {
    const textBox = changeEveryProperty(new TextBoxElement());
    textBox.barAfter = null;

    expect(saveTextBox(textBox.clone())).toEqual({
      ...saveTextBox(textBox),
      height: new TextBoxElement().height,
    });
  });

  it('keep every saved property of a rich text box', () => {
    const box = changeEveryProperty(new RichTextBoxElement());
    box.barAfter = null;

    expect(saveRichTextBox(box.clone())).toEqual(saveRichTextBox(box));
  });

  it('keep every saved property of a mode key but its measured height', () => {
    const modeKey = changeEveryProperty(new ModeKeyElement());
    modeKey.barAfter = null;
    modeKey.content = [{ kind: 'text', text: 'added' }, { kind: 'modeName' }];

    expect(saveModeKey(modeKey.clone())).toEqual({
      ...saveModeKey(modeKey),
      height: new ModeKeyElement().height,
    });
  });

  it('keep every saved property of a drop cap', () => {
    const dropCap = changeEveryProperty(new DropCapElement());
    dropCap.barAfter = null;

    expect(saveDropCap(dropCap.clone())).toEqual(saveDropCap(dropCap));
  });

  it('keep every saved property of an image', () => {
    const image = changeEveryProperty(new ImageBoxElement());
    image.barAfter = null;

    expect(saveImageBox(image.clone())).toEqual(saveImageBox(image));
  });
});

describe('copied text box format', () => {
  it('leaves the text and the kind of box alone', () => {
    const source = changeEveryProperty(new TextBoxElement());
    const target = new TextBoxElement();
    target.multipanel = true;
    target.content = 'content';
    target.contentBottom = 'bottom';
    target.contentLeft = 'left';
    target.contentCenter = 'center';
    target.contentRight = 'right';
    target.runningMarkerRole = 'chapter';
    target.runningMarkerText = 'marker';

    Object.assign(target, source.cloneFormat());

    expect(target).toMatchObject({
      multipanel: true,
      inline: false,
      content: 'content',
      contentBottom: 'bottom',
      contentLeft: 'left',
      contentCenter: 'center',
      contentRight: 'right',
      runningMarkerRole: 'chapter',
      runningMarkerText: 'marker',
      color: source.color,
      fontSize: source.fontSize,
      marginTop: source.marginTop,
    });
  });
});
