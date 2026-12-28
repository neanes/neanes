import type {
  Model,
  ModelDocumentSelection,
  ModelElement,
  ModelItem,
  ModelNode,
  ModelRootElement,
  ModelSelection,
  ModelWriter,
} from 'ckeditor5';

import {
  dropHiddenChipSpaces,
  MODE_KEY_CHIP_KINDS,
  type ModeKeyChipKind,
  type ModeKeyContentItem,
  type ModeKeyTextItem,
  type ModeKeyTextStyle,
  restoreHiddenChipSpaces,
} from '@/models/ModeKeyContent';
import { RICH_TEXT_DEFAULT_FONT_FAMILY } from '@/utils/fontConstants';
import { fromRichTextFontFamilyModelValue } from '@/utils/fontFamily';
import { fromRichTextFontSizeModelValue } from '@/utils/richTextFontSize';
import { Unit } from '@/utils/Unit';

export const MODE_KEY_CHIP = 'modeKeyChip';
export const MODE_KEY_CHIP_KIND = 'kind';
export const MODE_KEY_TEXT_STYLE = 'modeKeyTextStyle';
const HIDDEN_CHIP_MARKER = 'modeKeyHiddenChip';

const TEXT_ATTRIBUTES = [
  [MODE_KEY_TEXT_STYLE, 'paragraphStyleId'],
  ['fontFamily', 'fontFamily'],
  ['fontStyle', 'fontStyle'],
  ['fontColor', 'color'],
] as const satisfies readonly (readonly [string, keyof ModeKeyTextStyle])[];

const FONT_SIZE = 'fontSize';

function toModelAttributes(item: ModeKeyTextItem) {
  const attributes: Record<string, string> = {};
  for (const [attribute, property] of TEXT_ATTRIBUTES) {
    const value = item[property];
    if (value != null) {
      attributes[attribute] = value;
    }
  }
  if (item.fontSize != null) {
    attributes[FONT_SIZE] = `${Unit.toPt(item.fontSize)}pt`;
  }
  return attributes;
}

function fromModelAttributes(node: ModelNode) {
  const style: ModeKeyTextStyle = {};
  for (const [attribute, property] of TEXT_ATTRIBUTES) {
    const value = node.getAttribute(attribute);
    if (typeof value === 'string') {
      style[property] = value;
    }
  }
  // Pasted text can carry a whole CSS list of families.
  const fontFamily = fromRichTextFontFamilyModelValue(style.fontFamily);
  if (fontFamily === RICH_TEXT_DEFAULT_FONT_FAMILY) {
    delete style.fontFamily;
  } else {
    style.fontFamily = fontFamily;
  }
  const fontSize = fromRichTextFontSizeModelValue(node.getAttribute(FONT_SIZE));
  if (fontSize != null) {
    style.fontSize = fontSize;
  }
  return style;
}

export function isModeKeyChip(
  item: ModelItem | ModelNode | null,
): item is ModelElement {
  return item?.is('element', MODE_KEY_CHIP) === true;
}

function chipKind(chip: ModelElement) {
  return chip.getAttribute(MODE_KEY_CHIP_KIND) as ModeKeyChipKind;
}

/**
 * Locks the chips in the model: deleting a range removes only the text around
 * them, and a post-fixer keeps each expected chip present once and in order
 * whatever else changes the document.
 */
export function lockModeKeyChips(
  model: Model,
  expected: readonly ModeKeyChipKind[],
) {
  model.schema.register(MODE_KEY_CHIP, {
    allowWhere: '$text',
    allowAttributes: [MODE_KEY_CHIP_KIND],
    isInline: true,
    isObject: true,
  });

  // Typing over a selection, cutting, pasting over and moving by drag all
  // delete through this method.
  model.on(
    'deleteContent',
    (event, args) => {
      const [selection, options] = args as [
        ModelSelection | ModelDocumentSelection,
        { direction?: 'forward' | 'backward' } | undefined,
      ];
      const range = selection.getFirstRange();
      if (range == null || range.isCollapsed) {
        return;
      }
      const nodes = [...range.getItems({ shallow: true })];
      if (!nodes.some(isModeKeyChip)) {
        return;
      }
      event.stop();
      model.change((writer) => {
        // A chip on its own acts as a wall: the caret stays on the side it
        // came from. Text typed over a selected chip goes after it.
        const caret =
          nodes.length === 1 && options?.direction !== 'forward'
            ? range.end
            : range.start;
        const textRanges = nodes
          .filter((node) => !isModeKeyChip(node))
          .map((node) => writer.createRangeOn(node));
        for (const textRange of textRanges.reverse()) {
          writer.remove(textRange);
        }
        // Deleting inside the range never moves its start, and a lone chip
        // deletes nothing, so the caret is still valid.
        if (selection.is('documentSelection')) {
          writer.setSelection(caret);
        } else {
          (selection as ModelSelection).setTo(caret);
        }
      });
    },
    { priority: 'highest' },
  );

  model.document.registerPostFixer((writer) => {
    const root = model.document.getRoot();
    return root != null && restoreChips(writer, root, expected);
  });
}

function restoreChips(
  writer: ModelWriter,
  root: ModelRootElement,
  expected: readonly ModeKeyChipKind[],
) {
  const kept = new Map<ModeKeyChipKind, ModelElement>();
  const unwanted: ModelElement[] = [];
  let lastIndex = -1;
  for (const node of root.getChildren()) {
    if (!isModeKeyChip(node)) {
      continue;
    }
    const index = expected.indexOf(chipKind(node));
    if (index > lastIndex) {
      kept.set(chipKind(node), node);
      lastIndex = index;
    } else {
      unwanted.push(node);
    }
  }
  if (unwanted.length === 0 && kept.size === expected.length) {
    return false;
  }
  for (const node of unwanted) {
    writer.remove(node);
  }
  const [firstKept] = kept.values();
  let previous: ModelElement | null = null;
  for (const kind of expected) {
    let chip = kept.get(kind);
    if (chip == null) {
      chip = writer.createElement(MODE_KEY_CHIP, {
        [MODE_KEY_CHIP_KIND]: kind,
      });
      if (previous != null) {
        writer.insert(chip, previous, 'after');
      } else if (firstKept != null) {
        writer.insert(chip, firstKept, 'before');
      } else {
        writer.insert(chip, root, 'end');
      }
    }
    previous = chip;
  }
  return true;
}

/** Loads content into a new editor, without an undo step. */
export function setModeKeyEditorContent(
  model: Model,
  content: readonly ModeKeyContentItem[],
  visibleChips: readonly ModeKeyChipKind[],
) {
  model.enqueueChange({ isUndoable: false }, (writer) => {
    const root = model.document.getRoot()!;
    // The post-fixer may already have put chips into the empty line.
    writer.remove(writer.createRangeIn(root));
    const hiddenChips: [ModeKeyChipKind, number][] = [];
    for (const item of dropHiddenChipSpaces(content, visibleChips)) {
      if (item.kind === 'text') {
        writer.insertText(item.text, toModelAttributes(item), root, 'end');
      } else if (visibleChips.includes(item.kind)) {
        writer.insertElement(
          MODE_KEY_CHIP,
          { [MODE_KEY_CHIP_KIND]: item.kind },
          root,
          'end',
        );
      } else {
        hiddenChips.push([item.kind, root.maxOffset]);
      }
    }
    // A chip the wording does not print cannot be a node, since the caret
    // would stop at something invisible. A marker follows the edits instead.
    // Added last, because inserting at a marker pushes it along.
    for (const [kind, offset] of hiddenChips) {
      writer.addMarker(`${HIDDEN_CHIP_MARKER}:${kind}`, {
        range: writer.createRange(writer.createPositionAt(root, offset)),
        usingOperation: false,
      });
    }
  });
}

/**
 * Puts the generated text back around the chips, as a step that can be undone.
 */
export function clearModeKeyEditorText(
  model: Model,
  generated: readonly ModeKeyContentItem[],
) {
  model.change((writer) => {
    const root = model.document.getRoot()!;
    for (const node of [...root.getChildren()].reverse()) {
      if (!isModeKeyChip(node)) {
        writer.remove(writer.createRangeOn(node));
      }
    }
    const visibleChips = [...root.getChildren()]
      .filter(isModeKeyChip)
      .map(chipKind);
    let offset = 0;
    for (const item of dropHiddenChipSpaces(generated, visibleChips)) {
      if (item.kind === 'text') {
        writer.insertText(item.text, toModelAttributes(item), root, offset);
        offset += item.text.length;
      } else if (visibleChips.includes(item.kind)) {
        offset++;
      }
    }
    writer.setSelection(root, 'end');
  });
}

function getOffsetBeforeNextChip(
  root: ModelRootElement,
  kind: ModeKeyChipKind,
  order: readonly ModeKeyChipKind[],
) {
  const next = [...root.getChildren()].find(
    (node) =>
      isModeKeyChip(node) &&
      order.indexOf(chipKind(node)) > order.indexOf(kind),
  );
  return next?.startOffset ?? root.maxOffset;
}

/**
 * Reads the content back, including the chips the wording does not print.
 * `order` is the order of all the chips in the wording.
 */
export function getModeKeyEditorContent(
  model: Model,
  order: readonly ModeKeyChipKind[],
): ModeKeyContentItem[] {
  const root = model.document.getRoot()!;
  const hidden = [...model.markers.getMarkersGroup(HIDDEN_CHIP_MARKER)]
    .map((marker) => {
      const kind = marker.name.split(':')[1] as ModeKeyChipKind;
      const position = marker.getStart();
      // Deleting the text around a marker takes it along; undo brings it back.
      const offset =
        position.root === root
          ? position.offset
          : getOffsetBeforeNextChip(root, kind, order);
      return { kind, offset };
    })
    .sort(
      (a, b) =>
        a.offset - b.offset || order.indexOf(a.kind) - order.indexOf(b.kind),
    );
  const visibleChips = MODE_KEY_CHIP_KINDS.filter((kind) =>
    hidden.every((chip) => chip.kind !== kind),
  );
  const items: ModeKeyContentItem[] = [];
  let offset = 0;
  const addHiddenChips = (end: number) => {
    while (hidden.length > 0 && hidden[0].offset <= end) {
      items.push({ kind: hidden.shift()!.kind });
    }
  };
  for (const node of root.getChildren()) {
    addHiddenChips(offset);
    if (node.is('$text')) {
      const attributes = fromModelAttributes(node);
      let text = node.data;
      let start = offset;
      while (hidden.length > 0 && hidden[0].offset < offset + text.length) {
        const split = hidden[0].offset - start;
        items.push({ kind: 'text', text: text.slice(0, split), ...attributes });
        text = text.slice(split);
        start += split;
        offset = start;
        addHiddenChips(start);
      }
      items.push({ kind: 'text', text, ...attributes });
      offset = start + text.length;
    } else if (isModeKeyChip(node)) {
      items.push({ kind: chipKind(node) });
      offset += node.offsetSize;
    }
  }
  addHiddenChips(Infinity);
  return restoreHiddenChipSpaces(items, visibleChips);
}
