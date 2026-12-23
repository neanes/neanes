import assert from 'node:assert/strict';
import path from 'node:path';

import type { BrowserWindow } from 'electron';

import { renderSnapshot } from '../../../electron/main/export/renderSnapshot';
import { MeasureBar, TempoSign } from '../../../src/models/Neumes';
import {
  Bar,
  BarMartyriaPlacement,
  BarStylePreset,
} from '../../../src/models/save/v1/Bar';
import {
  MartyriaElement,
  NoteElement,
} from '../../../src/models/save/v1/Element';
import { NeumeMappingService } from '../../../src/services/NeumeMappingService';
import type { ScoreRenderSnapshot } from '../../../src/services/rendering/scoreRenderSnapshot';

interface Glyph {
  text: string;
  left: number;
  right: number;
  // From the baseline that a martyria's glyphs share.
  top: number;
  bottom: number;
}

/**
 * A bar with "Above the martyria" beside a right-aligned martyria: above it,
 * or after it when a tempo is above, and never past the right margin.
 */
export async function checkRightMartyriaBars(options: {
  snapshot: ScoreRenderSnapshot;
  root: string;
  owner: BrowserWindow;
}) {
  const snapshot = structuredClone(options.snapshot);
  const { pageSetup } = snapshot.score;
  pageSetup.neumeDefaultFontFamily = 'Neanes';
  pageSetup.barStylePreset = BarStylePreset.Karas;
  pageSetup.barMartyriaPlacement = BarMartyriaPlacement.Above;
  pageSetup.barMartyriaIncludesRightAligned = true;
  const line = (martyria: Partial<MartyriaElement>) => [
    new NoteElement(),
    Object.assign(new NoteElement(), { barAfter: new Bar() }),
    Object.assign(new MartyriaElement(), { alignRight: true }, martyria),
  ];
  snapshot.score.staff.elements = [
    ...line({}),
    ...line({ tempo: TempoSign.QuickAbove }),
  ];
  const textOf = (neume: MeasureBar | TempoSign) =>
    NeumeMappingService.getMapping(neume).text;

  await renderSnapshot({
    snapshot,
    parent: options.owner,
    preload: path.join(options.root, 'dist-electron/preload/index.js'),
    entry: path.join(options.root, 'dist/export.html'),
    signal: new AbortController().signal,
    async complete(window) {
      // The ink of each glyph, from its position and unscaled metrics.
      const martyriae: Glyph[][] = await window.webContents
        .executeJavaScript(`(async () => {
          await document.fonts.ready;
          const context = document.createElement('canvas').getContext('2d');
          return [...document.querySelectorAll('.marytria-neume-box')].map(
            (martyria) => [...martyria.children].map((glyph) => {
              const style = getComputedStyle(glyph);
              context.font = '1000px ' + style.fontFamily;
              const ink = context.measureText(glyph.textContent);
              const { left } = glyph.getBoundingClientRect();
              const scale = parseFloat(style.fontSize) / 1000;
              return {
                text: glyph.textContent,
                left: left - ink.actualBoundingBoxLeft * scale,
                right: left + ink.actualBoundingBoxRight * scale,
                top: -ink.actualBoundingBoxAscent * scale,
                bottom: ink.actualBoundingBoxDescent * scale,
              };
            }),
          );
        })()`);
      assert.equal(martyriae.length, 2);
      const [plain, withTempo] = martyriae;
      const find = (glyphs: Glyph[], neume: MeasureBar | TempoSign) =>
        glyphs.find(({ text }) => text === textOf(neume));

      const above = find(plain, MeasureBar.MeasureBarTopAbove);
      assert(above, 'Expected a bar above the martyria without a tempo');
      // The glyph ends 0.4 px past the martyria, on an inline martyria too.
      assert(
        above.left >= plain[0].left && above.right <= plain[0].right + 0.5,
        'Expected the bar within the width of the martyria',
      );

      assert(
        !find(withTempo, MeasureBar.MeasureBarTopAbove),
        'Expected no bar above the martyria with a tempo',
      );
      const tempo = find(withTempo, TempoSign.QuickAbove);
      const after = withTempo.at(-1)!;
      assert(tempo, 'Expected the tempo above the martyria');
      assert(
        [MeasureBar.MeasureBarRight, MeasureBar.MeasureBarTop].some(
          (bar) => after.text === textOf(bar),
        ),
        'Expected a bar after the martyria with a tempo',
      );
      const others = withTempo.slice(0, -1);
      assert(
        others.every(
          ({ right, top, bottom }) =>
            after.left > right || after.bottom < top || after.top > bottom,
        ),
        'Expected the bar clear of the martyria and its tempo',
      );
      const { pageWidth, rightMargin } = pageSetup;
      assert(
        pageWidth === undefined ||
          rightMargin === undefined ||
          after.right <= pageWidth - rightMargin + 0.5,
        'Expected the bar inside the right margin',
      );
    },
  });
  console.log('PASS: bars beside right-aligned martyriae');
}
