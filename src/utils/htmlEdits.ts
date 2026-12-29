import { escapeHtmlAttribute } from '@/utils/escapeHtmlAttribute';

// Replaces each [start, end) range of `html` with its text. Ranges are in
// document order and do not overlap.
export function applyHtmlEdits(
  html: string,
  edits: readonly { start: number; end: number; text?: string }[],
) {
  const parts: string[] = [];
  let start = 0;
  for (const edit of edits) {
    parts.push(html.slice(start, edit.start), edit.text ?? '');
    start = edit.end;
  }
  parts.push(html.slice(start));
  return parts.join('');
}

export function openingTagHtml(
  name: string,
  attributes: Record<string, string>,
) {
  return `<${name}${Object.entries(attributes)
    .map(([key, value]) => ` ${key}="${escapeHtmlAttribute(value)}"`)
    .join('')}>`;
}
