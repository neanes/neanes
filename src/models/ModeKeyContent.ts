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

/**
 * What a line prints: its texts and the parts the wording has. A part the
 * wording leaves out takes one of the spaces around it along.
 */
export function getPrintedModeKeyContent(
  content: readonly ModeKeyContentItem[],
  printedChips: readonly ModeKeyChipKind[],
): ModeKeyContentItem[] {
  const printed: ModeKeyContentItem[] = [];
  let followsSkippedPart = false;
  for (const item of content) {
    if (item.kind !== 'text') {
      followsSkippedPart = !printedChips.includes(item.kind);
      if (!followsSkippedPart) {
        printed.push(item);
      }
      continue;
    }
    const previous = printed.at(-1);
    const text =
      followsSkippedPart &&
      previous?.kind === 'text' &&
      previous.text.endsWith(' ') &&
      item.text.startsWith(' ')
        ? item.text.slice(1)
        : item.text;
    if (text !== '') {
      printed.push({ ...item, text });
    }
    followsSkippedPart = false;
  }
  return printed;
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
