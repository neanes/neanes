import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

import type { BrowserWindow } from 'electron';

import { renderSnapshot } from '../../../electron/main/export/renderSnapshot';
import {
  createInitialMartyriaStyleFromWording,
  getCommonInitialMartyriaWording,
} from '../../../src/models/InitialMartyriaCommonWordings';
import type {
  ModeKeyContentItem,
  ModeKeyTextStyle,
} from '../../../src/models/ModeKeyContent';
import { ModeSign } from '../../../src/models/Neumes';
import { ModeKeyElement } from '../../../src/models/save/v1/Element';
import type { ScoreRenderSnapshot } from '../../../src/services/rendering/scoreRenderSnapshot';

const name = { kind: 'modeName' } as const;
const sign = { kind: 'modeSign' } as const;
const note = { kind: 'startingNote' } as const;
const text = (value: string, look: ModeKeyTextStyle = {}) => ({
  kind: 'text' as const,
  text: value,
  ...look,
});

const kerned = { fontFamily: 'Source Serif', fontSize: 40, color: '#0000ff' };

export async function checkAddedTextModeKeys(options: {
  snapshot: ScoreRenderSnapshot;
  root: string;
  output: string;
  owner: BrowserWindow;
}) {
  const snapshot = structuredClone(options.snapshot);
  // The sign of this wording is part of the name, so it has no separate sign
  // to print, and texts on both sides of that part become neighbors.
  const style = createInitialMartyriaStyleFromWording(
    getCommonInitialMartyriaWording('greekTraditionalSign'),
    'traditional',
    'Traditional Greek',
  );
  snapshot.score.initialMartyriaStyles = [style];
  snapshot.score.defaultInitialMartyriaStyleId = style.id;
  const lines: ModeKeyContentItem[][] = [
    [name, text('. '), text('AVAV', kerned), sign, text(' '), note],
    [
      name,
      text('. '),
      text('AV', kerned),
      sign,
      text('AV', kerned),
      text(' '),
      note,
    ],
    [
      text('Two  spaces ', kerned),
      name,
      text('. '),
      sign,
      text(' '),
      note,
      text(' end'),
    ],
  ];
  snapshot.score.staff.elements = lines.map((content) =>
    Object.assign(new ModeKeyElement(), { note: ModeSign.Pa, content }),
  );
  await renderSnapshot({
    snapshot,
    parent: options.owner,
    preload: path.join(options.root, 'dist-electron/preload/index.js'),
    entry: path.join(options.root, 'dist/export.html'),
    signal: new AbortController().signal,
    async complete(window) {
      const {
        keys,
        kerning,
        fontIsLoaded,
      }: {
        keys: {
          texts: string[];
          width: number;
          look: { font: string; size: string; color: string };
          spans: number;
        }[];
        kerning: number;
        fontIsLoaded: boolean;
      } = await window.webContents.executeJavaScript(`(async () => {
        await document.fonts.ready;
        const keys = [...document.querySelectorAll('.mode-key-container')].map((key) => {
          const signature = key.querySelector('.mode-key-signature');
          const spans = [...signature.querySelectorAll('.mode-key-text > span')];
          const added = spans.find((span) => /AV|Two/.test(span.textContent));
          const style = getComputedStyle(added);
          return {
            texts: [...signature.querySelectorAll('.mode-key-text')].map((group) => group.textContent),
            width: signature.getBoundingClientRect().width,
            look: { font: style.fontFamily, size: style.fontSize, color: style.color },
            spans: spans.filter((span) => /AV/.test(span.textContent)).length,
          };
        });
        const added = [...document.querySelectorAll('.mode-key-text > span')]
          .find((span) => span.textContent.includes('AVAV'));
        const widthOf = (value) => {
          const probe = added.cloneNode();
          probe.textContent = value;
          probe.style.position = 'absolute';
          probe.style.whiteSpace = 'pre';
          added.parentElement.append(probe);
          const { width } = probe.getBoundingClientRect();
          probe.remove();
          return width;
        };
        return {
          keys,
          kerning: 2 * widthOf('AV') - widthOf('AVAV'),
          fontIsLoaded: document.fonts.check('40px "Source Serif"'),
        };
      })()`);
      assert.equal(keys.length, lines.length);
      assert(fontIsLoaded, 'The font of the added text is not loaded');
      const [whole, split, spaced] = keys;
      for (const { look } of keys) {
        assert(
          look.font.includes('Source Serif') &&
            look.size === '40px' &&
            look.color === 'rgb(0, 0, 255)',
          `Added text does not have its own look: ${JSON.stringify(look)}`,
        );
      }

      // Two texts that look alike must be shaped as one, or the line is drawn
      // wider than the same text in one piece.
      assert(kerning > 0.5, `Expected kerning between V and A, got ${kerning}`);
      assert.equal(whole.spans, 1, 'Expected the whole text in one span');
      assert.equal(split.spans, 2, 'Expected the split text in two spans');
      assert(
        Math.abs(split.width - whole.width) < 0.05,
        `Split text makes the line ${split.width}px wide, expected ${whole.width}px`,
      );
      assert.equal(
        split.texts.join('|'),
        whole.texts.join('|'),
        'Split text prints differently',
      );

      // Typed spaces stay, except the one that the unprinted part takes along.
      assert(
        spaced.texts[0].startsWith('Two  spaces '),
        `Added text lost a space: ${JSON.stringify(spaced.texts)}`,
      );
      assert.equal(
        JSON.stringify(spaced.texts.slice(1)),
        JSON.stringify(['. ', ' end']),
        'Unexpected text around the starting note',
      );
      await writeFile(
        path.join(options.output, 'added-text-mode-keys.pdf'),
        await window.webContents.printToPDF({
          pageSize: 'Letter',
          printBackground: true,
        }),
      );
      const page = await window.webContents.executeJavaScript(`(() => {
        const rect = document.querySelector('.page').getBoundingClientRect();
        return {x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height)};
      })()`);
      await writeFile(
        path.join(options.output, 'added-text-mode-keys.png'),
        (await window.webContents.capturePage(page)).toPNG(),
      );
    },
  });
  console.log(
    'PASS: text added to mode keys keeps its look and spaces, and is shaped across an unprinted part',
  );
}
