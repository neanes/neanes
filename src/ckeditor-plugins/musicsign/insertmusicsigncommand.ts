import { Command } from 'ckeditor5';

import { MUSIC_SIGN_ATTRIBUTE, MUSIC_SIGN_ELEMENT } from './musicsign';
import { type MusicSignData, serializeMusicSign } from './musicsigndata';

export const INSERT_MUSIC_SIGN_COMMAND = 'insertMusicSign';

export class InsertMusicSignCommand extends Command {
  override refresh() {
    this.isEnabled = this.editor.model.schema.checkChild(
      this.editor.model.document.selection.focus!,
      MUSIC_SIGN_ELEMENT,
    );
  }

  override execute(sign: MusicSignData) {
    const { model, editing } = this.editor;
    model.change((writer) => {
      // The sign is sized from the text around it, so it takes on the text
      // attributes at the caret as a typed letter would.
      const element = writer.createElement(MUSIC_SIGN_ELEMENT, {
        ...Object.fromEntries(model.document.selection.getAttributes()),
        [MUSIC_SIGN_ATTRIBUTE]: serializeMusicSign(sign),
      });
      // A new martyria is selected, which opens its toolbar.
      model.insertObject(element, null, null, {
        setSelection: sign.kind === 'martyria' ? 'on' : 'after',
      });
    });
    editing.view.focus();
  }
}
