import type { Editor, ModelElement } from 'ckeditor5';
import { Command } from 'ckeditor5';

import type { ResolvedMartyriaSign } from '@/models/Element';

import { MUSIC_SIGN_ATTRIBUTE, MUSIC_SIGN_ELEMENT } from './musicsign';
import {
  changeMusicSign,
  deserializeMusicSign,
  type MusicSignChange,
  type MusicSignData,
  serializeMusicSign,
} from './musicsigndata';

export const UPDATE_MUSIC_SIGN_COMMAND = 'updateMusicSign';

export interface SelectedMusicSign {
  sign: MusicSignData;
  resolved: ResolvedMartyriaSign | null;
  /** Its place in the text, which tells one selected sign from the next. */
  path: string;
}

/** Changes the selected martyria or tempo. A null value clears its field. */
export class UpdateMusicSignCommand extends Command {
  declare selected: SelectedMusicSign | null;

  constructor(
    editor: Editor,
    private readonly getResolved: (
      element: ModelElement,
    ) => ResolvedMartyriaSign | null,
  ) {
    super(editor);
    this.set('selected', null);
  }

  override refresh() {
    const element = this.findSelectedSign();
    this.selected =
      element === null
        ? null
        : {
            sign: this.getSign(element),
            resolved: this.getResolved(element),
            path: element.getPath().join(),
          };
    this.isEnabled = element !== null;
  }

  override execute(change: MusicSignChange) {
    const element = this.findSelectedSign()!;
    const sign = changeMusicSign(
      this.getSign(element),
      change,
      this.getResolved(element),
    );
    this.editor.model.change((writer) =>
      writer.setAttribute(
        MUSIC_SIGN_ATTRIBUTE,
        serializeMusicSign(sign),
        element,
      ),
    );
  }

  private getSign(element: ModelElement) {
    return deserializeMusicSign(
      String(element.getAttribute(MUSIC_SIGN_ATTRIBUTE)),
    )!;
  }

  private findSelectedSign() {
    const element = this.editor.model.document.selection.getSelectedElement();
    return element?.name === MUSIC_SIGN_ELEMENT ? element : null;
  }
}
