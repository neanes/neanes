import type { ScoreElement } from '@/models/Element';
import type { InitialMartyriaStyle } from '@/models/InitialMartyriaStyle';
import type { ParagraphStyle } from '@/models/ParagraphStyle';
import type { Score } from '@/models/Score';
import type { Workspace } from '@/models/Workspace';
import {
  type Command,
  CommandFactory,
} from '@/services/history/CommandService';
import { deepEquals } from '@/utils/deepEquals';
import {
  getModeKeyStyleReferenceChanges,
  getScoreModeKeyHosts,
} from '@/utils/modeKeyStyleReferences';

import { paragraphStyleDefinition } from './paragraphStyles';
import { paragraphStyleDefinitionSchema } from './paragraphStyleSchema';

export interface InitialMartyriaStyleUpdate {
  styles: InitialMartyriaStyle[];
  defaultStyleId: string;
  replacements: Record<string, string>;
  /**
   * Paragraph styles the styles need that the document does not yet have,
   * such as one setting a language's own font. Those no style uses are
   * dropped.
   */
  addedParagraphStyles?: ParagraphStyle[];
}

/*
 * The document's paragraph styles with those added that a style uses, or
 * null where none is. Only the added styles are validated, against the
 * existing ones: existing definitions are kept as they are, even ones the
 * validator would not accept as an edit. Since none is removed, no
 * references need remapping.
 */
function getNextParagraphStyles(
  score: Score,
  styles: InitialMartyriaStyle[],
  added: ParagraphStyle[],
) {
  const usedIds = new Set(
    styles.flatMap((style) => [
      style.paragraphStyleId,
      style.greekParagraphStyleId,
    ]),
  );
  const used = added.filter(({ id }) => usedIds.has(id));
  if (used.length === 0) {
    return null;
  }
  const ids = new Set(score.paragraphStyles.map(({ id }) => id));
  const names = new Set(
    score.paragraphStyles
      .filter((style) => !style.builtIn)
      .map((style) => style.displayName.trim()),
  );
  return [
    ...score.paragraphStyles,
    ...used.map((style) => {
      paragraphStyleDefinitionSchema.parse(paragraphStyleDefinition(style));
      const created = style.clone();
      created.displayName = created.displayName.trim();
      if (created.builtIn || ids.has(created.id)) {
        throw new Error('DUPLICATE_STYLE_ID');
      }
      if (names.has(created.displayName)) {
        throw new Error('INVALID_STYLE_NAME');
      }
      if (created.parentStyleId == null || !ids.has(created.parentStyleId)) {
        throw new Error('STYLE_PARENT_NOT_FOUND');
      }
      ids.add(created.id);
      names.add(created.displayName);
      return created;
    }),
  ];
}

export function replaceInitialMartyriaStyles(
  workspace: Workspace,
  payload: InitialMartyriaStyleUpdate,
) {
  const { score } = workspace;
  const nextStyleIds = new Set(payload.styles.map((style) => style.id));
  // A mode key of a deleted style takes the style chosen in its place. A
  // reference that resolves to no style at all follows the default again.
  const nextModeKeyStyleId = (styleId: string) =>
    Object.hasOwn(payload.replacements, styleId)
      ? payload.replacements[styleId]
      : nextStyleIds.has(styleId)
        ? styleId
        : null;
  const commands: Command[] = [];

  const scoreValues: Partial<Score> = {};
  if (!deepEquals(score.initialMartyriaStyles, payload.styles)) {
    scoreValues.initialMartyriaStyles = payload.styles;
  }
  const paragraphStyles = getNextParagraphStyles(
    score,
    payload.styles,
    payload.addedParagraphStyles ?? [],
  );
  if (paragraphStyles != null) {
    scoreValues.paragraphStyles = paragraphStyles;
  }
  if (payload.defaultStyleId !== score.defaultInitialMartyriaStyleId) {
    scoreValues.defaultInitialMartyriaStyleId = payload.defaultStyleId;
  }
  if (Object.keys(scoreValues).length > 0) {
    commands.push(
      new CommandFactory<Score>().create('update-properties', {
        target: score,
        newValues: scoreValues,
      }),
    );
  }

  for (const element of getScoreModeKeyHosts(score)) {
    const newValues = getModeKeyStyleReferenceChanges(
      element,
      nextModeKeyStyleId,
    );
    if (newValues != null) {
      commands.push(
        new CommandFactory<ScoreElement>().create('update-properties', {
          target: element,
          newValues,
        }),
      );
    }
  }

  if (commands.length === 0) {
    return false;
  }

  workspace.commandService.executeAsBatch(commands);
  return true;
}
