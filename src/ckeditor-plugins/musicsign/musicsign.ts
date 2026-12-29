import './musicsign.css';

import type { ModelElement } from 'ckeditor5';
import { Plugin, toWidget } from 'ckeditor5';
import { h } from 'vue';

import RichTextMusicSign from '@/components/RichTextMusicSign.vue';
import type { ResolvedMartyriaSign } from '@/models/Element';
import type { PageSetup } from '@/models/PageSetup';

import { MountedVueWidgets } from '../MountedVueWidgets';
import {
  INSERT_MUSIC_SIGN_COMMAND,
  InsertMusicSignCommand,
} from './insertmusicsigncommand';
import {
  deserializeMusicSign,
  MUSIC_SIGN_CLASS,
  MUSIC_SIGN_DATA_ATTRIBUTE,
  serializeMusicSign,
} from './musicsigndata';
import {
  UPDATE_MUSIC_SIGN_COMMAND,
  UpdateMusicSignCommand,
} from './updatemusicsigncommand';

export const MUSIC_SIGN_ELEMENT = 'musicSign';
export const MUSIC_SIGN_ATTRIBUTE = 'musicSignData';
const MUSIC_SIGN_MOUNT_CLASS = 'neanes-ck-music-sign-mount';

export type MusicSignConfig = {
  labels?: { martyria: string; tempo: string };
  getPageSetup?: () => PageSetup;
};

/** Martyrias and tempos in the text that set the music. */
export class MusicSign extends Plugin {
  private readonly mounted = new MountedVueWidgets((element) =>
    this.draw(element),
  );
  private resolved: readonly (ResolvedMartyriaSign | null)[] = [];
  private readonly updateCommand = new UpdateMusicSignCommand(
    this.editor,
    (element) => this.getResolved(element),
  );
  // Each sign's place in the text, which is how layout names it.
  private indexes = new Map<ModelElement, number>();

  static get pluginName() {
    return 'NeanesMusicSign' as const;
  }

  init() {
    const { editor } = this;

    editor.model.schema.register(MUSIC_SIGN_ELEMENT, {
      isInline: true,
      isObject: true,
      allowWhere: '$text',
      allowAttributes: [MUSIC_SIGN_ATTRIBUTE],
      allowAttributesOf: '$text',
    });

    editor.conversion.for('dataDowncast').elementToElement({
      model: MUSIC_SIGN_ELEMENT,
      view: (modelElement, { writer }) =>
        // An empty element, since a container is saved with a filler space.
        writer.createEmptyElement('span', {
          class: MUSIC_SIGN_CLASS,
          [MUSIC_SIGN_DATA_ATTRIBUTE]: String(
            modelElement.getAttribute(MUSIC_SIGN_ATTRIBUTE),
          ),
        }),
    });

    editor.conversion.for('editingDowncast').elementToElement({
      model: { name: MUSIC_SIGN_ELEMENT, attributes: [MUSIC_SIGN_ATTRIBUTE] },
      view: (modelElement, { writer }) => {
        const mount = writer.createRawElement(
          'span',
          { class: MUSIC_SIGN_MOUNT_CLASS },
          (host) => this.mounted.mount(host, modelElement),
        );
        const widget = writer.createContainerElement(
          'span',
          { class: MUSIC_SIGN_CLASS },
          mount,
        );
        const { kind } = this.getSign(modelElement);

        return toWidget(widget, writer, {
          label: editor.config.get('musicSign')?.labels?.[kind] ?? '',
        });
      },
    });

    editor.conversion.for('upcast').elementToElement({
      // Naming the data attribute consumes it. Otherwise General HTML Support
      // keeps it on a span of its own around the sign.
      view: {
        name: 'span',
        classes: MUSIC_SIGN_CLASS,
        attributes: [MUSIC_SIGN_DATA_ATTRIBUTE],
      },
      model: (viewElement, { writer }) => {
        const sign = deserializeMusicSign(
          viewElement.getAttribute(MUSIC_SIGN_DATA_ATTRIBUTE),
        );
        return sign === null
          ? null
          : writer.createElement(MUSIC_SIGN_ELEMENT, {
              [MUSIC_SIGN_ATTRIBUTE]: serializeMusicSign(sign),
            });
      },
    });

    editor.commands.add(
      INSERT_MUSIC_SIGN_COMMAND,
      new InsertMusicSignCommand(editor),
    );
    editor.commands.add(UPDATE_MUSIC_SIGN_COMMAND, this.updateCommand);

    editor.model.document.on('change:data', () => {
      this.refresh();
      this.mounted.schedulePrune();
    });
  }

  /** What layout worked out for the signs of this text, in text order. */
  setResolved(resolved: readonly (ResolvedMartyriaSign | null)[]) {
    this.resolved = resolved;
    this.refresh();
  }

  refresh() {
    this.indexes = new Map(
      [...this.editor.model.document.getRoots()]
        .flatMap((root) => [
          ...this.editor.model.createRangeIn(root).getItems(),
        ])
        .filter((item): item is ModelElement =>
          item.is('element', MUSIC_SIGN_ELEMENT),
        )
        .map((element, index) => [element, index]),
    );
    this.mounted.refresh();
    this.updateCommand.refresh();
  }

  override destroy() {
    this.mounted.destroy();
    return super.destroy();
  }

  private getResolved(modelElement: ModelElement) {
    const index = this.indexes.get(modelElement);
    return index === undefined ? null : (this.resolved[index] ?? null);
  }

  private getSign(modelElement: ModelElement) {
    return deserializeMusicSign(
      String(modelElement.getAttribute(MUSIC_SIGN_ATTRIBUTE)),
    )!;
  }

  private draw(modelElement: ModelElement) {
    const pageSetup = this.editor.config.get('musicSign')?.getPageSetup?.();
    return pageSetup === undefined
      ? null
      : h(RichTextMusicSign, {
          sign: this.getSign(modelElement),
          resolved: this.getResolved(modelElement),
          pageSetup,
        });
  }
}
