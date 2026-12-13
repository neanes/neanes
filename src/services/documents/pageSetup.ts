import { reactive } from 'vue';
import type { z } from 'zod';

import type { NoteElement } from '@/models/Element';
import { type PageSetup, resolvePageDimensions } from '@/models/PageSetup';
import type { Score } from '@/models/Score';
import type { Workspace } from '@/models/Workspace';
import { createBarChangeCommands } from '@/services/elementEditing';
import { isValidFootnoteStart } from '@/services/FootnoteMarker';
import type { Command } from '@/services/history/CommandService';
import { CommandFactory } from '@/services/history/CommandService';
import {
  getBarHeightChanges,
  getDoubleBarChanges,
  getNumberedMeasureBarChanges,
} from '@/services/LegacyBars';
import type { BarStyle } from '@/services/MeasureDerivation';
import {
  getCountedMeasureNumbers,
  getHiddenNumberRemovals,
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
 * the bars of numbered measures are stored when numbers no longer place them, double bars stay double in Bars Only, and saved glyphs follow the bar
 * height. Saved glyphs that then match the style clear themselves (see
 * Workspace).
 */
export function createBarStyleChangeCommands(
  score: Score,
  next: BarStyle & Pick<PageSetup, 'barHeight'>,
): Command[] {
  return [
    ...createMeasureNumberCommands(score, next),
    // No bar is in two of these: they cover bars without a saved glyph, bars
    // with one, and bars that are not stored.
    ...createBarChangeCommands([
      ...getNumberedMeasureBarChanges(score, next),
      ...getDoubleBarChanges(score, next),
      ...getBarHeightChanges(score, next.barHeight),
    ]),
  ];
}

/**
 * Commands that keep counted beat numbers when a page setup change stops
 * counting them (see getCountedMeasureNumbers), and remove hidden ones that it
 * would draw (see getHiddenNumberRemovals).
 */
function createMeasureNumberCommands(score: Score, next: BarStyle): Command[] {
  const factory = new CommandFactory<NoteElement>();
  return score.staves.flatMap((staff) =>
    [
      ...getCountedMeasureNumbers(staff, score.pageSetup, next),
      ...getHiddenNumberRemovals(staff, score.pageSetup, next),
    ].map(({ note, measureNumber, offsetX, offsetY }) =>
      factory.create('update-properties', {
        // As in createBarChangeCommands.
        target: reactive(note) as NoteElement,
        newValues: {
          measureNumber,
          // A note with a number does not wait for one.
          ...(measureNumber != null && { measureNumberPending: false }),
          measureNumberOffsetX: offsetX,
          measureNumberOffsetY: offsetY,
        },
      }),
    ),
  );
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
  const next = { ...setup, ...changes };
  const values: Partial<PageSetup> = { ...changes };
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
