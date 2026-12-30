import {
  barFieldKeys,
  parseBarPropertyKey,
} from '@/automation/contracts/barProperties';
import { locateModeKeysInHtml } from '@/ckeditor-plugins/insertmodekey/modekeydata';
import type { Bar } from '@/models/Bar';
import {
  ModeKeyElement,
  RichTextBoxElement,
  type ScoreElement,
} from '@/models/Element';
import {
  activeRichTextContentKeys,
  richTextFootnoteIds,
} from '@/services/RichTextFootnotes';
import { getLastEmbeddedModeKey } from '@/utils/richTextModeKeys';
import { getMusicSigns } from '@/utils/richTextMusicSigns';

import { projectMusicSign } from './musicSignEdits';

export function richFootnoteReferences(element: RichTextBoxElement) {
  return activeRichTextContentKeys(element).flatMap((contentKey) =>
    richTextFootnoteIds(element[contentKey]).map((footnoteId) => ({
      footnoteId,
      contentKey,
    })),
  );
}

// Computed API properties stay out of the persistent score model.
export function readElementProperty(
  element: ScoreElement,
  key: string,
): unknown {
  const barKey = parseBarPropertyKey(key);
  if (barKey !== null) {
    const bar: Bar | null | undefined = Reflect.get(element, barKey.slot);
    if (bar == null) {
      return undefined;
    }
    return bar[barFieldKeys[barKey.field]];
  }
  if (key === 'footnoteReferences' && element instanceof RichTextBoxElement) {
    const references = richFootnoteReferences(element);
    return references.length === 0 ? undefined : references;
  }
  if (element instanceof RichTextBoxElement) {
    if (key === 'embeddedMode') {
      return element.modeChange
        ? undefined
        : getLastEmbeddedModeKey(element)?.mode;
    }
    if (key === 'embeddedModeKeys') {
      const keys = activeRichTextContentKeys(element).flatMap((contentKey) =>
        locateModeKeysInHtml(element[contentKey]).map(
          ({ element: modeKey }, index) => ({
            contentKey,
            index,
            templateId: modeKey.templateId,
            mode: modeKey.mode,
            scale: modeKey.scale,
            scaleNote: modeKey.scaleNote,
            initialMartyriaStyleId: modeKey.initialMartyriaStyleId,
            fontSize: modeKey.fontSize,
            lineHeight: modeKey.lineHeight,
            color: modeKey.color,
            strokeWidth: modeKey.strokeWidth,
            modeKeyLine: modeKey.content ?? undefined,
          }),
        ),
      );
      return keys.length === 0 ? undefined : keys;
    }
    if (key === 'embeddedMusicSigns') {
      const signs = getMusicSigns(element).map(projectMusicSign);
      return signs.length === 0 ? undefined : signs;
    }
  }
  if (key === 'modeKeyLine' && element instanceof ModeKeyElement) {
    return element.content ?? undefined;
  }
  return Reflect.get(element, key);
}
