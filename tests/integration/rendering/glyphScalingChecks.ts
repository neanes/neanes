import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

import type { BrowserWindow } from 'electron';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';

import { renderSnapshot } from '../../../electron/main/export/renderSnapshot';
import type { ScoreRenderSnapshot } from '../../../src/services/rendering/scoreRenderSnapshot';

async function countFormObjects(pdf: Buffer) {
  const document = await PDFDocument.load(pdf);
  return document.context
    .enumerateIndirectObjects()
    .filter(
      ([, object]) =>
        object instanceof PDFRawStream &&
        object.dict.get(PDFName.of('Subtype')) === PDFName.of('Form'),
    ).length;
}

/**
 * Scaled lines end at the right margin, and Chromium does not write each
 * scaled element to the PDF as its own form object, which makes large files.
 */
export async function checkGlyphScaling(options: {
  snapshot: ScoreRenderSnapshot;
  render: (snapshot: ScoreRenderSnapshot) => Promise<Buffer>;
  root: string;
  output: string;
  owner: BrowserWindow;
}) {
  const snapshot = structuredClone(options.snapshot);
  const { pageSetup } = snapshot.score;
  pageSetup.glyphScaling = true;

  await renderSnapshot({
    snapshot,
    parent: options.owner,
    preload: path.join(options.root, 'dist-electron/preload/index.js'),
    entry: path.join(options.root, 'dist/export.html'),
    signal: new AbortController().signal,
    async complete(window) {
      const boxes: { top: number; scale: number; right: number }[] =
        await window.webContents.executeJavaScript(`(() => {
          const page = document.querySelector('.page').getBoundingClientRect();
          return [...document.querySelectorAll('.element-box.glyph-scaled')].map((box) => {
            const neume = box.querySelector('.syllable-box, .marytria-neume-box') ?? box;
            return {
              top: box.style.top,
              scale: new DOMMatrix(getComputedStyle(box).transform).a,
              right: neume.getBoundingClientRect().right - page.left,
            };
          });
        })()`);
      assert(boxes.length > 0, 'Expected scaled elements');
      const scales = boxes.map(({ scale }) => scale);
      const narrowest = Math.min(...scales);
      const widest = Math.max(...scales);
      // The tightest lines can go slightly below the minimum (see scaleLines).
      // Which lines are that tight depends on the platform's text widths.
      assert(
        narrowest > 0.978 && widest <= 1.02,
        `Expected each scale within the limits, got ${narrowest} to ${widest}`,
      );
      const contentRight = pageSetup.pageWidth! - pageSetup.rightMargin!;
      const rights = boxes.map(({ right }) => right);
      assert(
        Math.abs(Math.max(...rights) - contentRight) < 0.1,
        `Expected scaled lines to end at ${contentRight}px, got ${Math.max(...rights)}px`,
      );
    },
  });

  const pdf = await options.render(snapshot);
  await writeFile(path.join(options.output, 'glyph-scaling.pdf'), pdf);
  assert.equal(
    await countFormObjects(pdf),
    await countFormObjects(await options.render(options.snapshot)),
    'Expected scaling to add no form objects to the PDF',
  );
  console.log('PASS: glyph scaling');
}
