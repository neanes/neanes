import './modekeytext.css';

import type {
  ModelElement,
  ViewDocumentArrowKeyEvent,
  ViewDocumentDeleteEvent,
  ViewDocumentKeyDownEvent,
  ViewDocumentKeyEventData,
  ViewDocumentMouseDownEvent,
  ViewDocumentPointerDownEvent,
  ViewElement,
} from 'ckeditor5';
import {
  ClipboardPipeline,
  env,
  FontCommand,
  isForwardArrowKeyCode,
  keyCodes,
  type ModelDocumentFragment,
  Plugin,
  toWidget,
  ViewUpcastWriter,
  Widget,
} from 'ckeditor5';

import type { ModeKeyChipKind } from '@/models/ModeKeyContent';
import type { TextDirection } from '@/models/ModeKeyTextDirection';

import {
  isModeKeyChip,
  lockModeKeyChips,
  MODE_KEY_CHIP,
  MODE_KEY_CHIP_KIND,
  MODE_KEY_TEXT_STYLE,
} from './modekeychips';
import {
  getTextDirectionOfMarker,
  markTextDirections,
  TEXT_DIRECTION_MARKER,
} from './modekeytextdirection';

const CHIP_CLASS = 'neanes-ck-mode-key-chip';
const DIRECTION_CLASS = 'neanes-ck-mode-key-text-direction';
class ParagraphStyleCommand extends FontCommand {}

const STYLE_ATTRIBUTE = 'data-neanes-paragraph-style';

export interface ModeKeyTextChip {
  kind: ModeKeyChipKind;
  /** Read by screen readers. */
  label: string;
  /** What the chip becomes when copied out of the line; empty for a glyph. */
  text: string;
  render: (host: HTMLElement) => void;
}

export interface ModeKeyTextConfig {
  /** The chips the wording prints, in order. */
  chips: ModeKeyTextChip[];
  /** The direction of the text the wording's language sets. */
  textDirection: TextDirection;
  /** The CSS of a paragraph style, or null when the score does not have it. */
  getParagraphStyleCss: (id: string) => string | null;
}

/**
 * One line of text around the locked, generated parts of an initial martyria.
 * Use with an `$inlineRoot`, which cannot hold a second paragraph.
 */
export default class ModeKeyText extends Plugin {
  static get pluginName() {
    return 'ModeKeyText' as const;
  }

  static get requires() {
    return [Widget, ClipboardPipeline] as const;
  }

  private get textConfig() {
    return this.editor.config.get('modeKeyText') as ModeKeyTextConfig;
  }

  init() {
    lockModeKeyChips(
      this.editor.model,
      this.textConfig.chips.map((chip) => chip.kind),
    );
    this.registerChipConversion();
    this.registerTextDirections();
    this.registerParagraphStyle();
    this.keepOnOneLine();
    this.keepChipsInPlace();
  }

  private registerChipConversion() {
    const { editor } = this;
    const findChip = (element: ModelElement) =>
      this.textConfig.chips.find(
        (chip) => chip.kind === element.getAttribute(MODE_KEY_CHIP_KIND),
      )!;

    editor.conversion.for('editingDowncast').elementToElement({
      model: MODE_KEY_CHIP,
      view: (element, { writer }) => {
        const chip = findChip(element);
        const content = writer.createRawElement('span', {}, (host) =>
          chip.render(host),
        );
        return toWidget(
          writer.createContainerElement('span', { class: CHIP_CLASS }, content),
          writer,
          { label: chip.label },
        );
      },
    });
    editor.conversion.for('dataDowncast').elementToElement({
      model: MODE_KEY_CHIP,
      view: (element, { writer }) =>
        writer.createContainerElement(
          'span',
          { class: CHIP_CLASS },
          writer.createText(findChip(element).text),
        ),
    });
  }

  private registerTextDirections() {
    const { editor } = this;
    markTextDirections(
      editor.model,
      this.textConfig.textDirection,
      editor.locale.contentLanguageDirection,
    );
    editor.conversion.for('editingDowncast').markerToHighlight({
      model: TEXT_DIRECTION_MARKER,
      view: ({ markerName }) => ({
        classes: DIRECTION_CLASS,
        attributes: { dir: getTextDirectionOfMarker(markerName) },
        // Outside every other span, so that formatting does not split it.
        priority: 1,
      }),
    });
  }

  private registerParagraphStyle() {
    const { editor } = this;
    editor.model.schema.extend('$text', {
      allowAttributes: [MODE_KEY_TEXT_STYLE],
    });
    editor.model.schema.setAttributeProperties(MODE_KEY_TEXT_STYLE, {
      isFormatting: true,
    });
    editor.conversion.for('downcast').attributeToElement({
      model: MODE_KEY_TEXT_STYLE,
      // Below the font spans' priority, so that the overrides nest inside.
      view: (id: string, { writer }) =>
        writer.createAttributeElement(
          'span',
          {
            [STYLE_ATTRIBUTE]: id,
            style: this.textConfig.getParagraphStyleCss(id) ?? '',
          },
          { priority: 5 },
        ),
    });
    editor.commands.add(
      MODE_KEY_TEXT_STYLE,
      new ParagraphStyleCommand(editor, MODE_KEY_TEXT_STYLE),
    );
  }

  private keepOnOneLine() {
    const { editor } = this;
    const viewDocument = editor.editing.view.document;
    viewDocument.on(
      'keydown',
      (event, data) => {
        if (data.domEvent.key === 'Enter' && !data.domEvent.isComposing) {
          data.preventDefault();
          event.stop();
        }
      },
      { priority: 'highest' },
    );
    viewDocument.on(
      'beforeinput',
      (event, data) => {
        if (['insertParagraph', 'insertLineBreak'].includes(data.inputType)) {
          data.preventDefault();
          event.stop();
        }
      },
      { priority: 'highest' },
    );

    const pipeline = editor.plugins.get(ClipboardPipeline);
    pipeline.on(
      'inputTransformation',
      (_event, data) => {
        const writer = new ViewUpcastWriter(viewDocument);
        for (const item of [...writer.createRangeIn(data.content).getItems()]) {
          if (item.is('element', 'br')) {
            writer.insertChild(
              item.index!,
              writer.createText(' '),
              item.parent as ViewElement,
            );
            writer.remove(item);
          } else if (item.is('element') && item.hasClass(CHIP_CLASS)) {
            writer.remove(item);
          } else if (item.is('element', 'span')) {
            const id = item.getAttribute(STYLE_ATTRIBUTE);
            if (id === undefined) {
              continue;
            }
            // A style this score has supplies its own look, so the copied CSS
            // must not come back as overrides. An unknown one leaves its look.
            writer.removeAttribute(
              this.textConfig.getParagraphStyleCss(id) == null
                ? STYLE_ATTRIBUTE
                : 'style',
              item,
            );
          }
        }
      },
      { priority: 'high' },
    );
    pipeline.on(
      'contentInsertion',
      (_event, data) => {
        data.content = this.flatten(data.content);
      },
      { priority: 'highest' },
    );

    editor.conversion.for('upcast').elementToAttribute({
      view: { name: 'span', attributes: { [STYLE_ATTRIBUTE]: /.+/ } },
      model: {
        key: MODE_KEY_TEXT_STYLE,
        value: (element: { getAttribute(key: string): string | undefined }) =>
          element.getAttribute(STYLE_ATTRIBUTE),
      },
      converterPriority: 'highest',
    });
  }

  private flatten(content: ModelDocumentFragment) {
    return this.editor.model.change((writer) => {
      const line = writer.createDocumentFragment();
      let lastBlock: unknown = null;
      for (const item of writer.createRangeIn(content).getItems()) {
        if (!item.is('$textProxy')) {
          continue;
        }
        const block = item.parent;
        if (lastBlock !== null && lastBlock !== block) {
          writer.appendText(' ', line);
        }
        lastBlock = block;
        writer.appendText(
          item.data.replace(/[\r\n\t]+/g, ' '),
          Object.fromEntries(item.getAttributes()),
          line,
        );
      }
      return line;
    });
  }

  /**
   * A chip cannot be edited or moved, so selecting one on its own is of no
   * use: a click puts the caret beside it, and an arrow key steps over it.
   */
  private keepChipsInPlace() {
    const { editor } = this;
    const { model } = editor;
    const { view, mapper } = editor.editing;

    view.document.on<ViewDocumentPointerDownEvent>(
      'pointerdown',
      (event, data) => {
        if (!data.domEvent.isPrimary) {
          return;
        }
        const chip = findChipView(data.target);
        if (chip == null) {
          // CKEditor would select a chip at the end of the line for a click in
          // the empty space beside it.
          const edge = this.getClickedLineEdge(data.domEvent);
          if (edge != null) {
            event.stop();
            view.focus();
            model.change((writer) => {
              writer.setSelection(model.document.getRoot()!, edge);
            });
          }
          return;
        }
        event.stop();
        const box = view.domConverter
          .mapViewToDom(chip)!
          .getBoundingClientRect();
        const inLeftHalf = data.domEvent.clientX < box.left + box.width / 2;
        const isLtr = editor.locale.contentLanguageDirection === 'ltr';
        view.focus();
        model.change((writer) => {
          writer.setSelection(
            mapper.toModelElement(chip)!,
            inLeftHalf === isLtr ? 'before' : 'after',
          );
        });
      },
      { priority: 'highest' },
    );
    // The browser would otherwise place its own caret after ours.
    view.document.on<ViewDocumentMouseDownEvent>(
      'mousedown',
      (event, data) => {
        if (findChipView(data.target) != null) {
          data.preventDefault();
          event.stop();
        }
      },
      { priority: 'highest' },
    );

    // Without this, the first Backspace or Delete beside a chip selects it.
    view.document.on<ViewDocumentDeleteEvent>(
      'delete',
      (event, data) => {
        const { selection } = model.document;
        const position = selection.getFirstPosition()!;
        const neighbor =
          data.direction === 'forward'
            ? position.nodeAfter
            : position.nodeBefore;
        if (selection.isCollapsed && isModeKeyChip(neighbor)) {
          data.preventDefault();
          event.stop();
        }
      },
      { context: '$capture', priority: 'highest' },
    );

    // The browser cannot put the caret before a chip that starts the line, or
    // after one that ends it.
    view.document.on<ViewDocumentKeyDownEvent>(
      'keydown',
      (event, data) => {
        const edge = this.getLineEdge(data);
        if (edge == null) {
          return;
        }
        data.preventDefault();
        event.stop();
        const root = model.document.getRoot()!;
        model.change((writer) => {
          if (data.shiftKey) {
            writer.setSelectionFocus(root, edge);
          } else {
            writer.setSelection(root, edge);
          }
        });
      },
      { priority: 'highest' },
    );

    view.document.on<ViewDocumentArrowKeyEvent>(
      'arrowKey',
      (event, data) => {
        const { selection } = model.document;
        if (
          !selection.isCollapsed ||
          data.shiftKey ||
          data.altKey ||
          data.ctrlKey ||
          data.metaKey
        ) {
          return;
        }
        const forward = isForwardArrowKeyCode(
          data.keyCode,
          editor.locale.contentLanguageDirection,
        );
        const isHorizontal =
          data.keyCode === keyCodes.arrowleft ||
          data.keyCode === keyCodes.arrowright;
        const position = selection.getFirstPosition()!;
        const chip = forward ? position.nodeAfter : position.nodeBefore;
        if (!isHorizontal || !isModeKeyChip(chip)) {
          return;
        }
        data.preventDefault();
        event.stop();
        model.change((writer) => {
          writer.setSelection(chip, forward ? 'after' : 'before');
        });
      },
      { context: '$capture', priority: 'highest' },
    );
  }

  /** The end of the line that a click outside the chips belongs to, if any. */
  private getClickedLineEdge({ clientX, clientY }: MouseEvent) {
    const { model, editing, locale } = this.editor;
    const root = model.document.getRoot()!;
    const isLtr = locale.contentLanguageDirection === 'ltr';
    const boxOf = (chip: ModelElement) =>
      editing.view.domConverter
        .mapViewToDom(editing.mapper.toViewElement(chip)!)!
        .getBoundingClientRect();
    const isBeforeMiddle = (box: DOMRect) =>
      clientX < box.left + box.width / 2 === isLtr;

    const first = root.getChild(0);
    if (isModeKeyChip(first)) {
      const box = boxOf(first);
      if (clientY <= box.bottom && isBeforeMiddle(box)) {
        return 0;
      }
    }
    const last = root.getChild(root.childCount - 1);
    if (isModeKeyChip(last)) {
      const box = boxOf(last);
      if (clientY >= box.top && !isBeforeMiddle(box)) {
        return 'end';
      }
    }
    return null;
  }

  /** The end of the line that a key press moves the caret to, if any. */
  private getLineEdge(data: ViewDocumentKeyEventData) {
    if (data.keyCode === keyCodes.home || data.keyCode === keyCodes.end) {
      return data.keyCode === keyCodes.home ? 0 : 'end';
    }
    const isArrow =
      data.keyCode === keyCodes.arrowleft ||
      data.keyCode === keyCodes.arrowright;
    if (!env.isMac || !data.metaKey || !isArrow) {
      return null;
    }
    return isForwardArrowKeyCode(
      data.keyCode,
      this.editor.locale.contentLanguageDirection,
    )
      ? 'end'
      : 0;
  }
}

function findChipView(target: ViewElement | null) {
  return target?.hasClass(CHIP_CLASS)
    ? target
    : (target?.findAncestor({ classes: CHIP_CLASS }) ?? null);
}
