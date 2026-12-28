import { ModeKeyElement } from '@/models/Element';
import {
  type CommonInitialMartyriaWordingName,
  createDefaultInitialMartyriaTypography,
  createInitialMartyriaStyleFromWording,
  getCommonInitialMartyriaWording,
} from '@/models/InitialMartyriaCommonWordings';
import {
  getInitialMartyriaContext,
  isInlineTextRun,
  resolveInitialMartyriaStyle,
  resolveInitialMartyriaStyleAppearances,
} from '@/models/InitialMartyriaResolver';
import type {
  InitialMartyriaStructure,
  InitialMartyriaStyle,
  ResolvedInitialMartyriaRun,
} from '@/models/InitialMartyriaStyle';
import type { ModeKeyContentItem } from '@/models/ModeKeyContent';
import { modeKeyTemplates } from '@/models/ModeKeys';
import { PageSetup } from '@/models/PageSetup';
import {
  createDefaultParagraphStyles,
  type ParagraphStyle,
} from '@/models/ParagraphStyle';
export function encodeRun(run: ResolvedInitialMartyriaRun) {
  if (run.kind === 'gap') {
    return '<gap>';
  }
  if (run.kind === 'glyph') {
    return run.semantic === 'modeSign'
      ? '<modeSign>'
      : `<${run.semantic}:${run.glyphs.join(',')}>`;
  }
  if (run.kind === 'startingPitch') {
    return '<pitch>';
  }
  const prefix = run.semantic === 'plagalAbbreviation' ? 'greek:' : '';
  return run.content.layout === 'inline'
    ? prefix + run.content.text
    : `${prefix}${run.content.topCharacter}/${run.content.bottomCharacter}`;
}

/** A new style written in a common wording, with the default typography. */
export function styleFromWording(
  name: CommonInitialMartyriaWordingName,
  displayName = '',
) {
  return createInitialMartyriaStyleFromWording(
    getCommonInitialMartyriaWording(name),
    displayName,
  );
}

/** An unsaved style with the language's default typography. */
export function styleFor(
  structure: InitialMartyriaStructure,
): InitialMartyriaStyle {
  return {
    id: 'test',
    displayName: 'Test',
    structure,
    ...createDefaultInitialMartyriaTypography(),
  };
}

export const paragraphStyles = createDefaultParagraphStyles();

export function elementForMode(mode: number) {
  return ModeKeyElement.createFromTemplate(
    modeKeyTemplates.find((template) => template.mode === mode)!,
  );
}

export function elementForTemplate(templateId: number) {
  return ModeKeyElement.createFromTemplate(
    modeKeyTemplates.find((template) => template.id === templateId)!,
  );
}

export const glyphFontSize = 20;

export function resolve(
  style: InitialMartyriaStyle,
  element: ModeKeyElement,
  styles: ParagraphStyle[] = paragraphStyles,
  neumeFontFamily = 'Neanes',
  content: ModeKeyContentItem[] | null = null,
) {
  const pageSetup = new PageSetup();
  pageSetup.neumeDefaultFontFamily = neumeFontFamily;
  return resolveInitialMartyriaStyle({
    context: getInitialMartyriaContext(element),
    resolvedStyle: resolveInitialMartyriaStyleAppearances(style, styles),
    pageSetup,
    glyphFontSize,
    content,
  });
}

/**
 * What an initial martyria prints, word by word: without the gaps and spaces,
 * and with the punctuation on the word it follows.
 */
export function wordsOf(runs: readonly ResolvedInitialMartyriaRun[]) {
  const words: Exclude<ResolvedInitialMartyriaRun, { kind: 'gap' }>[] = [];
  for (const run of runs) {
    if (run.kind === 'gap') {
      continue;
    }
    if (!isInlineTextRun(run) || run.semantic !== 'addedText') {
      words.push(run);
      continue;
    }
    const punctuation = run.content.text.trim();
    const word = words.at(-1);
    if (punctuation === '') {
      continue;
    }
    if (word == null || !isInlineTextRun(word)) {
      throw new Error(`No word before "${punctuation}"`);
    }
    words[words.length - 1] = {
      ...word,
      content: { layout: 'inline', text: word.content.text + punctuation },
    };
  }
  return words;
}

export function textOf(runs: readonly ResolvedInitialMartyriaRun[]) {
  return wordsOf(runs).flatMap((run) => {
    if (run.kind !== 'text') {
      return [];
    }
    return run.content.layout === 'inline'
      ? [run.content.text]
      : [run.content.topCharacter, run.content.bottomCharacter];
  });
}
