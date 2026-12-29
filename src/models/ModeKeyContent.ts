import { deepEquals } from '@/utils/deepEquals';

/** The generated parts of an initial martyria. */
export const MODE_KEY_CHIP_KINDS = [
  'modeName',
  'modeSign',
  'startingNote',
] as const;

export type ModeKeyChipKind = (typeof MODE_KEY_CHIP_KINDS)[number];

/** How a text looks where it differs from the text of the mode name. */
export interface ModeKeyTextStyle {
  /** Absent for the paragraph style that sets the mode name. */
  paragraphStyleId?: string;
  fontFamily?: string;
  fontStyle?: string;
  /** In pixels, like every font size in the model. */
  fontSize?: number;
  color?: string;
}

export interface ModeKeyTextItem extends ModeKeyTextStyle {
  kind: 'text';
  text: string;
}

/**
 * Part of the line an initial martyria prints: a generated part, or text the
 * user added around them, which includes the punctuation.
 */
export type ModeKeyContentItem = ModeKeyTextItem | { kind: ModeKeyChipKind };

const MODE_KEY_TEXT_STRING_KEYS = [
  'paragraphStyleId',
  'fontFamily',
  'fontStyle',
  'color',
] as const satisfies readonly (keyof ModeKeyTextStyle)[];

function normalizeTextItem(
  item: Record<string, unknown>,
): ModeKeyTextItem | null {
  if (typeof item.text !== 'string') {
    return null;
  }
  const normalized: ModeKeyTextItem = {
    kind: 'text',
    // One line, with ordinary spaces: the renderer never breaks it.
    text: item.text.replace(/\r\n|[\r\n\t\u00a0\u2028\u2029]/g, ' '),
  };
  for (const key of MODE_KEY_TEXT_STRING_KEYS) {
    const value = item[key];
    if (typeof value === 'string' && value.trim() !== '') {
      normalized[key] = value;
    }
  }
  const { fontSize } = item;
  if (
    typeof fontSize === 'number' &&
    Number.isFinite(fontSize) &&
    fontSize > 0
  ) {
    normalized.fontSize = fontSize;
  }
  return normalized;
}

/**
 * The form content is kept in, or null for anything that does not hold each
 * generated part exactly once.
 */
export function normalizeModeKeyContent(
  value: unknown,
): ModeKeyContentItem[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const items: ModeKeyContentItem[] = [];
  const chips = new Set<ModeKeyChipKind>();
  for (const candidate of value as unknown[]) {
    if (typeof candidate !== 'object' || candidate === null) {
      return null;
    }
    const item = candidate as Record<string, unknown>;
    if (item.kind === 'text') {
      const text = normalizeTextItem(item);
      if (text == null) {
        return null;
      }
      items.push(text);
      continue;
    }
    const kind = MODE_KEY_CHIP_KINDS.find((chip) => chip === item.kind);
    if (kind == null || chips.has(kind)) {
      return null;
    }
    chips.add(kind);
    items.push({ kind });
  }
  return chips.size === MODE_KEY_CHIP_KINDS.length ? tidyLine(items) : null;
}

/**
 * Joins neighboring texts that look the same, and drops empty texts and the
 * spaces at the ends of the line.
 */
function tidyLine(items: readonly ModeKeyContentItem[]) {
  const line: ModeKeyContentItem[] = [];
  for (const item of items) {
    const previous = line.at(-1);
    if (
      item.kind === 'text' &&
      previous?.kind === 'text' &&
      deepEquals({ ...previous, text: '' }, { ...item, text: '' })
    ) {
      previous.text += item.text;
    } else if (item.kind !== 'text' || item.text !== '') {
      line.push({ ...item });
    }
  }
  while (line[0]?.kind === 'text') {
    line[0].text = line[0].text.trimStart();
    if (line[0].text !== '') {
      break;
    }
    line.shift();
  }
  for (let last = line.at(-1); last?.kind === 'text'; last = line.at(-1)) {
    last.text = last.text.trimEnd();
    if (last.text !== '') {
      break;
    }
    line.pop();
  }
  return line;
}

/**
 * Puts the generated parts in the order a wording prints them, leaving the
 * text where it is. Only a change of wording can make a difference.
 */
export function orderModeKeyContent(
  content: readonly ModeKeyContentItem[],
  order: readonly ModeKeyChipKind[],
): ModeKeyContentItem[] {
  const present = order.filter((kind) =>
    content.some((item) => item.kind === kind),
  );
  let index = 0;
  return content.map((item) =>
    item.kind === 'text' ? item : { kind: present[index++] },
  );
}

/** Whether an item is a text, or a part the wording has. */
function isPrinted(
  item: ModeKeyContentItem,
  printedChips: readonly ModeKeyChipKind[],
) {
  return item.kind === 'text' || printedChips.includes(item.kind);
}

/**
 * Drops the space that each part the wording leaves out takes along: one of
 * the two around it, or the only one at an end of the line.
 */
export function dropHiddenChipSpaces(
  content: readonly ModeKeyContentItem[],
  printedChips: readonly ModeKeyChipKind[],
): ModeKeyContentItem[] {
  const items: ModeKeyContentItem[] = [];
  let followsHiddenChip = false;
  // Whether what is printed so far ends in a space, or is still empty.
  let followsSpace = true;
  for (const item of content) {
    if (item.kind !== 'text') {
      followsHiddenChip = !isPrinted(item, printedChips);
      if (!followsHiddenChip) {
        followsSpace = false;
      }
      items.push(item);
      continue;
    }
    const text: string =
      followsHiddenChip && followsSpace && item.text.startsWith(' ')
        ? item.text.slice(1)
        : item.text;
    if (text !== '') {
      items.push({ ...item, text });
      followsSpace = text.endsWith(' ');
    }
    followsHiddenChip = false;
  }
  const lastPrinted = items.findLastIndex((item) =>
    isPrinted(item, printedChips),
  );
  const last = items[lastPrinted];
  if (
    lastPrinted < items.length - 1 &&
    last?.kind === 'text' &&
    last.text.endsWith(' ')
  ) {
    items[lastPrinted] = { ...last, text: last.text.slice(0, -1) };
  }
  return items.filter((item) => item.kind !== 'text' || item.text !== '');
}

/**
 * Undoes dropHiddenChipSpaces, so that a part stands apart from its neighbors
 * once a wording prints it. A part set tight on both sides stays tight.
 */
export function restoreHiddenChipSpaces(
  content: readonly ModeKeyContentItem[],
  printedChips: readonly ModeKeyChipKind[],
): ModeKeyContentItem[] {
  const isHidden = (item: ModeKeyContentItem | undefined) =>
    item != null && !isPrinted(item, printedChips);
  const space: ModeKeyTextItem = { kind: 'text', text: ' ' };
  const items: ModeKeyContentItem[] = [];
  for (let index = 0; index < content.length; index++) {
    if (!isHidden(content[index])) {
      items.push(content[index]);
      continue;
    }
    // Hidden parts next to each other take their spaces along as a group.
    const start = index;
    while (isHidden(content[index + 1])) {
      index++;
    }
    const before = content[start - 1];
    const after = content[index + 1];
    const isSpaceBefore =
      before == null || (before.kind === 'text' && /\s$/.test(before.text));
    const isSpaceAfter =
      after == null || (after.kind === 'text' && /^\s/.test(after.text));
    const chips = content.slice(start, index + 1);
    if (!isSpaceBefore && !isSpaceAfter) {
      items.push(...chips);
      continue;
    }
    for (const [chipIndex, chip] of chips.entries()) {
      if (chipIndex > 0 || !isSpaceBefore) {
        items.push(space);
      }
      items.push(chip);
    }
    if (isSpaceBefore && after != null) {
      items.push(space);
    }
  }
  return items;
}

/** What a line prints: its texts and the parts the wording has. */
export function getPrintedModeKeyContent(
  content: readonly ModeKeyContentItem[],
  printedChips: readonly ModeKeyChipKind[],
): ModeKeyContentItem[] {
  return dropHiddenChipSpaces(content, printedChips).filter((item) =>
    isPrinted(item, printedChips),
  );
}

/** Whether two lines print the same, whatever parts the wording leaves out. */
export function modeKeyContentPrintsSame(
  first: readonly ModeKeyContentItem[],
  second: readonly ModeKeyContentItem[],
  printedChips: readonly ModeKeyChipKind[],
) {
  const printed = (content: readonly ModeKeyContentItem[]) =>
    tidyLine(getPrintedModeKeyContent(content, printedChips));
  return deepEquals(printed(first), printed(second));
}

export function cloneModeKeyContent(
  content: readonly ModeKeyContentItem[] | null,
) {
  return content?.map((item) => ({ ...item })) ?? null;
}
