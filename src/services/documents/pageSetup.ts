import { reactive } from 'vue';
import type { z } from 'zod';

import type { NoteElement } from '@/models/Element';
import { type PageSetup, resolvePageDimensions } from '@/models/PageSetup';
import type { Score } from '@/models/Score';
import type { Workspace } from '@/models/Workspace';
import type { BarStyleSettings } from '@/services/BarStyles';
import { applyBarStylePreset, getBarStyle } from '@/services/BarStyles';
import { createBarChangeCommands } from '@/services/elementEditing';
import { isValidFootnoteStart } from '@/services/FootnoteMarker';
import type { Command } from '@/services/history/CommandService';
import { CommandFactory } from '@/services/history/CommandService';
import {
  getBarHeightChanges,
  getBarsOnlyChanges,
  getSubdivisionChanges,
} from '@/services/LegacyBars';
import type { BarStyle } from '@/services/MeasureDerivation';
import {
  getNumberChangesForStyle,
  getNumberValues,
} from '@/services/MeasureNumbers';

import {
  type HeaderFooterChanges,
  headerFooterChangesSchema,
  headerFooterSettingsSchema,
  type PageSetupChanges,
  pageSetupChangesSchema,
  pageSetupSchema,
} from './pageSetupSchema';

function readSettings<Schema extends z.ZodObject>(
  schema: Schema,
  setup: PageSetup,
) {
  return schema.parse(
    Object.fromEntries(
      Object.keys(schema.shape).map((key) => [key, Reflect.get(setup, key)]),
    ),
  );
}

export function readPageSetup(setup: PageSetup) {
  return readSettings(pageSetupSchema, setup);
}

export function readHeaderFooterSettings(setup: PageSetup) {
  return readSettings(headerFooterSettingsSchema, setup);
}

/**
 * Commands that go before a page setup change, in its undo step, to keep
 * bars and beat numbers consistent with the new bar style: counted numbers are
 * kept when counting stops, hidden ones go when the new style would draw them,
 * bars keep their glyphs and places in Bars Only (see getBarsOnlyChanges), and
 * saved glyphs follow the bar height. Styles without subdivisions drop them.
 * Saved glyphs that then match the style clear themselves (see Workspace).
 */
export function createBarStyleChangeCommands(
  score: Score,
  next: BarStyle & Pick<PageSetup, 'barHeight'>,
): Command[] {
  return [
    ...createMeasureNumberCommands(score, next),
    // Later changes replace earlier changes to the same bar.
    ...createBarChangeCommands([
      ...getBarHeightChanges(score, next.barHeight),
      ...getBarsOnlyChanges(score, next),
      ...getSubdivisionChanges(score, next),
    ]),
  ];
}

/**
 * Commands that keep beat numbers consistent with a page setup change (see
 * getNumberChangesForStyle).
 */
function createMeasureNumberCommands(score: Score, next: BarStyle): Command[] {
  const factory = new CommandFactory<NoteElement>();
  return score.staves.flatMap((staff) =>
    getNumberChangesForStyle(staff, score.pageSetup, next).map((change) =>
      factory.create('update-properties', {
        // As in createBarChangeCommands.
        target: reactive(change.note) as NoteElement,
        newValues: getNumberValues(change),
      }),
    ),
  );
}

// A change to another bar style sets that style's default options. Unlike the
// Page Setup dialog, it does not use the options last chosen in the style.
// Options given with it take precedence.
function getPresetOptions(
  setup: PageSetup,
  changes: PageSetupChanges | HeaderFooterChanges,
): Partial<BarStyleSettings> {
  const preset =
    'barStylePreset' in changes ? changes.barStylePreset : undefined;
  if (preset === undefined || preset === setup.barStylePreset) {
    return {};
  }
  const style = getBarStyle(setup);
  applyBarStylePreset(style, preset);
  return style;
}

// Both settings tools update the same live PageSetup object in one undo step.
// Template content is managed separately through element transactions.
export function updatePageSetup(
  workspace: Workspace,
  input: PageSetupChanges | HeaderFooterChanges,
  kind: 'page' | 'headerFooter',
) {
  const changes =
    kind === 'page'
      ? pageSetupChangesSchema.parse(input)
      : headerFooterChangesSchema.parse(input);
  const setup = workspace.score.pageSetup;
  const values: Partial<PageSetup> = {
    ...getPresetOptions(setup, changes),
    ...changes,
  };
  const next = { ...setup, ...values };
  if (kind === 'page') {
    if (
      !isValidFootnoteStart(
        next.firstFootnoteNumber,
        next.footnoteFormat,
        next.footnoteSymbolSequence,
      )
    ) {
      throw new Error(
        'INVALID_PAGE_SETUP: Footnote start exceeds the rendering limit.',
      );
    }

    if (
      ['pageSize', 'landscape', 'pageWidthCustom', 'pageHeightCustom'].some(
        (key) => Object.hasOwn(changes, key),
      )
    ) {
      Object.assign(values, resolvePageDimensions(next));
    }
    const pageWidth = values.pageWidth ?? setup.pageWidth;
    const pageHeight = values.pageHeight ?? setup.pageHeight;
    if (
      next.leftMargin + next.rightMargin >= pageWidth ||
      next.topMargin + next.bottomMargin >= pageHeight
    ) {
      throw new Error(
        'INVALID_PAGE_SETUP: Margins must leave a positive content area.',
      );
    }
  }
  if (
    Object.entries(values).every(
      ([key, value]) => Reflect.get(setup, key) === value,
    )
  ) {
    return false;
  }
  workspace.commandService.executeAsBatch([
    ...createBarStyleChangeCommands(workspace.score, next),
    new CommandFactory<PageSetup>().create('update-properties', {
      target: setup,
      newValues: values,
    }),
  ]);
  workspace.reselectMovedBar();
  return true;
}
