import { describe, expect, it } from 'vitest';

import { ParagraphStyle } from '@/models/ParagraphStyle';
import { Workspace } from '@/models/Workspace';

import { replaceInitialMartyriaStyles } from './initialMartyriaStyles';

function createLanguageFontStyle(parentStyleId: string, displayName: string) {
  const style = new ParagraphStyle();
  style.displayName = displayName;
  style.parentStyleId = parentStyleId;
  style.overrides = { fontFamily: 'Old Standard' };
  return style;
}

describe('initial martyria style edits', () => {
  it('adds only the paragraph styles a style uses, keeping existing ones as they are', () => {
    const workspace = new Workspace();
    const { score } = workspace;
    // Accepted by the paragraph styles dialog, though not as an MCP edit.
    const unrelated = new ParagraphStyle();
    unrelated.displayName = 'Unrelated';
    unrelated.parentStyleId = 'lyrics';
    unrelated.overrides = { lineHeight: 0 };
    score.paragraphStyles.push(unrelated);
    const previousStyles = [...score.paragraphStyles];

    const [style, ...rest] = score.initialMartyriaStyles;
    const used = createLanguageFontStyle(style.paragraphStyleId, 'Used');
    const unused = createLanguageFontStyle(style.paragraphStyleId, 'Unused');

    replaceInitialMartyriaStyles(workspace, {
      styles: [{ ...style, paragraphStyleId: used.id }, ...rest],
      defaultStyleId: score.defaultInitialMartyriaStyleId,
      replacements: {},
      addedParagraphStyles: [used, unused],
    });

    expect(score.paragraphStyles.slice(0, -1)).toEqual(previousStyles);
    expect(score.paragraphStyles.at(-1)).toMatchObject({
      id: used.id,
      overrides: { fontFamily: 'Old Standard' },
    });
    expect(score.initialMartyriaStyles[0].paragraphStyleId).toBe(used.id);

    workspace.commandService.undo();
    expect(score.paragraphStyles).toEqual(previousStyles);
    expect(score.initialMartyriaStyles[0].paragraphStyleId).toBe(
      style.paragraphStyleId,
    );
  });

  it('rejects an added paragraph style whose name is taken', () => {
    const workspace = new Workspace();
    const { score } = workspace;
    const existing = new ParagraphStyle();
    existing.displayName = 'Taken';
    existing.parentStyleId = 'lyrics';
    score.paragraphStyles.push(existing);

    const [style, ...rest] = score.initialMartyriaStyles;
    const added = createLanguageFontStyle(style.paragraphStyleId, 'Taken');

    expect(() =>
      replaceInitialMartyriaStyles(workspace, {
        styles: [{ ...style, paragraphStyleId: added.id }, ...rest],
        defaultStyleId: score.defaultInitialMartyriaStyleId,
        replacements: {},
        addedParagraphStyles: [added],
      }),
    ).toThrow('INVALID_STYLE_NAME');
  });
});
