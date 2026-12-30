import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

import type { BrowserWindow } from 'electron';
import {
  decodePDFRawStream,
  PDFArray,
  PDFDocument,
  PDFRawStream,
} from 'pdf-lib';

import { renderSnapshot } from '../../../electron/main/export/renderSnapshot';
import { RichTextBoxElement } from '../../../src/models/save/v1/Element';
import { Footnote } from '../../../src/models/save/v1/Footnote';
import type { ScoreRenderSnapshot } from '../../../src/services/rendering/scoreRenderSnapshot';

// Export prints rich text from the renderings its measurement captured. This
// check prints a score covering the rich-text features the editor supports
// both ways, from captures and from editors, and requires identical layout and
// identical PDF drawing commands.

// A 4 x 2 px PNG.
const smallPng =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAIAAADwyuo0AAAAEElEQVR42mM4oaEBRwzIHAB22gjBHLtS3wAAAABJRU5ErkJggg==';
// A 10 x 300 px PNG.
const tallPng =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAEsCAIAAAB10rV1AAAANklEQVR42u3JQQ0AAAgEoItjJhMbywYWkI0fqZ5DtNZaa6211lprrbXWWmuttdZaa6211r96AbuIHBKWPc4DAAAAAElFTkSuQmCC';

const neumes = {
  plagal:
    '<span class="neanes-ck-neume neanes-ck-neume-plagal" style="color:#800000;font-size:16px;height:16px;left:0em;line-height:0.602;margin-left:0em;margin-right:0em;top:0em;" neumetype="plagal"></span>',
  single:
    '<span class="neanes-ck-neume" style="color:#800000;font-size:27.2px;height:16px;left:0em;line-height:16px;margin-left:-0.25em;margin-right:0em;top:0.366em;" neumetype="single" neume="ModeSign.Delta"></span>',
  ison: '<span class="neanes-ck-neume" neumetype="single" neume="Ison"></span>',
  martyria:
    '<span class="neanes-ck-neume neanes-ck-neume-align-right" style="color:#800000;font-size:27.2px;height:16px;line-height:16px;margin-left:-0.3em;margin-right:0em;right:0em;top:-0.29em;" neumetype="martyria" alignright="true" martyrianote="Thi" martyriarootsign="Tilt"></span>',
};

// The saved form of an embedded mode key (see serializeModeKeyAttributes).
const modeKeyHtml = (attributes: object = {}) =>
  `<span class="neanes-ck-mode-key" data-neanes-mode-key="${encodeURIComponent(
    JSON.stringify({
      version: 1,
      attributes: {
        templateId: 600,
        mode: 6,
        scale: 'HardChromatic',
        scaleNote: 'Pa',
        martyria: 'ModeSign.SoftChromatic6',
        note: 'ModeSign.Pa',
        fthoraAboveNote: 'HardChromaticPa_Top',
        ...attributes,
      },
    }),
  )}"></span>`;

// A key with text added before, between and after its parts.
const addedTextModeKeyHtml = modeKeyHtml({
  modeKeyContent: [
    { kind: 'text', text: 'Grave ', fontStyle: 'Bold' },
    { kind: 'modeName' },
    { kind: 'text', text: ' (soft). ', color: '#0000ff', fontSize: 20 },
    { kind: 'modeSign' },
    { kind: 'text', text: ' ' },
    { kind: 'startingNote' },
    { kind: 'text', text: ' \u062d\u062c\u0627\u0632' },
  ],
});

// The saved form of a martyria or tempo (see serializeMusicSign).
const musicSign = (sign: Record<string, unknown>) =>
  `<span class="neanes-ck-music-sign" data-neanes-music-sign="${encodeURIComponent(
    JSON.stringify({ version: 1, sign }),
  )}"></span>`;
const tempo = musicSign({ kind: 'tempo', neume: 'Quick' });
const martyria = (fields: Record<string, unknown> = {}) =>
  musicSign({ kind: 'martyria', auto: true, ...fields });
const VERSE_HEADING = 'Verse #2';
const KE_GLYPH = '\ue13d';

function rich(content: string, options: Partial<RichTextBoxElement> = {}) {
  const box = new RichTextBoxElement();
  box.content = content;
  box.height = 1;
  return Object.assign(box, options);
}

const lorem =
  'Lord, I have cried unto Thee, hearken unto me. Hearken unto me, O Lord. Let my prayer be set forth as incense before Thee, the lifting up of my hands as an evening sacrifice.';

function driftScore(source: ScoreRenderSnapshot) {
  const snapshot = structuredClone(source);
  const footnoteIds = [randomUUID(), randomUUID()];
  const reference = (id: string) =>
    `<span class="neanes-footnote" data-footnote-id="${id}"></span>`;
  snapshot.score.staff.elements = [
    rich(
      '<p class="neanes-paragraph-style-title">Rich text drift fixture</p>' +
        '<p class="neanes-paragraph-style-subtitle">Paragraph styles, inline styles and alignment</p>' +
        `<p class="neanes-paragraph-style-section">${lorem}</p>` +
        `<p><strong>Bold</strong>, <i>italic</i>, <u>underline</u>, <s>strike</s>, x<sub>2</sub> and x<sup>3</sup>, <strong><i>bold italic</i></strong>, <a href="https://example.com/neanes">a link</a> and a footnote${reference(footnoteIds[0])}.</p>` +
        `<p><span style="font-family:'GFS Didot';">GFS Didot: Κύριε ἐκέκραξα πρὸς σέ, εἰσάκουσόν μου.</span> <span style="font-family:'Old Standard';font-size:20px;">Old Standard at 20px.</span> <span style="font-family:'GFS Porson';color:#1f6f43;">GFS Porson in green.</span> <span style="font-size:11px;">Eleven pixels.</span> <span style="font-size:28px;color:hsl(0, 75%, 60%);">Large red.</span></p>` +
        `<p style="text-align:left;">Left aligned. ${lorem}</p>` +
        `<p style="text-align:center;">Centered. ${lorem}</p>` +
        `<p style="text-align:right;">Right aligned. ${lorem}</p>` +
        `<p style="text-align:justify;">Justified. ${lorem} ${lorem}</p>` +
        `<p style="margin-left:40px;">Indented once. ${lorem}</p>` +
        `<p style="margin-left:80px;">Indented twice. ${lorem}</p>` +
        `<p>Line one<br>Line two after a soft break</p>`,
    ),
    rich(
      '<ul><li>First bullet</li><li>Second bullet with a longer line that wraps across the box to check list indentation on wrapped lines.<ul><li>Nested bullet</li></ul></li></ul>' +
        '<ol style="list-style-type:lower-roman;"><li>Roman one</li><li>Roman two</li></ol>' +
        '<ol><li>Decimal one</li><li>Decimal two</li></ol>' +
        '<figure class="table"><table><tbody><tr><td>Cell A1</td><td>Cell B1 with more text than fits on one line of a narrow column</td></tr><tr><td style="text-align:right;">A2 right</td><td><strong>B2 bold</strong></td></tr></tbody></table></figure>' +
        '<hr>' +
        `<p>Neumes inline: ${neumes.single} single, ${neumes.ison} ison, ${neumes.plagal} plagal, and a martyria at the end${neumes.martyria}</p>` +
        `<p>An embedded mode key: ${modeKeyHtml()}</p>` +
        `<p>With added text: ${addedTextModeKeyHtml} after it</p>` +
        `<p>Tight, blank and tall ones: ${modeKeyHtml({ lineHeight: 1 })} ${modeKeyHtml({ lineHeight: 'normal' })}<br>${modeKeyHtml({ lineHeight: 3 })}</p>`,
    ),
    rich(
      `<p>Signs: ${martyria({ tempoLeft: 'Quick' })} left, ${martyria({ tempo: 'QuickAbove' })} above, ${martyria({ tempoRight: 'Quick' })} right, ${martyria({ fthora: 'SoftChromaticPa_Top' })} fthora, ${martyria({ quantitativeNeume: 'Oligon', quantitativeNeumeFthora: 'DiatonicKe_Top' })} neume.</p>` +
        `<p>Chosen: <span style="font-size:28px;">${martyria({ auto: false, note: 'Ke', scale: 'Diatonic' })} at 28px</span></p>` +
        `<p>Sizes: ${martyria({ size: 40 })} <span style="font-size:28px;">${martyria({ size: 'text' })} ${musicSign({ kind: 'tempo', neume: 'Quick', size: 'text' })}</span></p>`,
    ),
    // Its automatic martyria shows the note chosen in the box before it.
    rich('', {
      multipanel: true,
      contentLeft: '<p></p>',
      contentCenter: `<p style="text-align:center;"><strong>${VERSE_HEADING}</strong></p>`,
      contentRight: `<p style="text-align:right;"><span style="font-family:'GFS Didot';">Κύριε ἐκέκραξα</span> ${martyria()} ${tempo}</p>`,
    }),
    rich(
      `<p>Inline sized image <img src="${smallPng}" width="40" height="20"> and unsized image <img src="${tallPng}"> in a line.</p>` +
        `<figure class="image"><img src="${smallPng}" width="160" height="80"><figcaption>A block image with a caption</figcaption></figure>` +
        `<figure class="image image_resized" style="width:25%;"><img style="aspect-ratio:2/1;" src="${smallPng}" width="160" height="80"></figure>` +
        `<p>Text after the images, with a second footnote${reference(footnoteIds[1])}.</p>`,
    ),
    rich(
      '<p dir="rtl" style="text-align:right;"><span style="font-family:\'Noto Naskh Arabic\';">يا رب إليك صرخت فاستمع لي، استمع لي يا رب. لتستقم صلاتي كالبخور قدامك، وليكن رفع يدي كذبيحة مسائية.</span></p>' +
        '<p dir="rtl"><span style="font-family:\'Noto Naskh Arabic\';">يا رب إليــــــك صرخت</span></p>',
      { languageCode: 'ar', textDirection: 'rtl' },
    ),
    rich(
      `<p>A narrow box: ${lorem}</p><p style="text-align:center;">${neumes.ison}</p>`,
      { customWidth: 260 },
    ),
    rich('', {
      multipanel: true,
      contentLeft: '<p>Left panel</p><p>Second line</p>',
      contentCenter: `<p style="text-align:center;"><strong>Center panel</strong></p><p style="text-align:center;">${lorem}</p>`,
      contentRight:
        '<p style="text-align:right;">Right panel</p><p style="text-align:right;">Two</p><p style="text-align:right;">Three</p>',
    }),
    rich('', {
      multipanel: true,
      contentLeft: '<p>Added text</p>',
      contentCenter: '<p></p>',
      contentRight: `<p style="text-align:right;">${addedTextModeKeyHtml}</p>`,
    }),
    rich(
      `<p dir="rtl">\u0627\u0644\u0645\u0632\u0645\u0648\u0631 ${addedTextModeKeyHtml}</p>`,
      { languageCode: 'ar', textDirection: 'rtl' },
    ),
    // Side panels on top of a center that wraps, and beside an empty one.
    rich('', {
      multipanel: true,
      contentLeft: '<p></p>',
      contentCenter: `<p style="text-align:center;">${lorem}</p>`,
      contentRight: '<p style="text-align:right;">12</p>',
    }),
    rich('', {
      multipanel: true,
      languageCode: 'ar',
      textDirection: 'rtl',
      contentLeft: `<p>${lorem}</p>`,
      contentCenter: '<p></p>',
      contentRight: '<p style="text-align:right;">12</p>',
    }),
    rich(
      Array.from(
        { length: 6 },
        (_, i) => `<p>Scrollable line ${i + 1}. ${lorem}</p>`,
      ).join(''),
      { scrollable: true },
    ),
    rich(
      `<p>Scrollable with signs above: ${modeKeyHtml({ lineHeight: 1 })}</p>`,
      {
        scrollable: true,
      },
    ),
    rich(`<p>Scrollable: ${martyria({ tempo: 'QuickAbove' })}</p>`, {
      scrollable: true,
    }),
    ...Array.from({ length: 3 }, (_, i) =>
      rich(
        Array.from(
          { length: 5 },
          (_, j) =>
            `<p><span style="font-size:18px;">Filler ${i + 1}.${j + 1}. ${lorem}</span></p>`,
        ).join(''),
      ),
    ),
  ];
  snapshot.score.footnotes = footnoteIds.map((id, index) => {
    const footnote = new Footnote();
    footnote.id = id;
    footnote.staff.elements = [
      rich(
        `<p>Footnote ${index + 1} body with <i>italic</i> text and a neume ${neumes.ison}.</p>`,
      ),
    ];
    return footnote;
  });
  const header = rich(
    '<p style="text-align:center;"><i>Rich text drift fixture, page $p</i></p>',
  );
  const footer = rich('', {
    multipanel: true,
    contentLeft: '<p>Page $p / $n</p>',
    contentCenter: '<p style="text-align:center;">Footer center</p>',
    contentRight: `<p style="text-align:right;">${neumes.ison} Right</p>`,
  });
  Object.assign(snapshot.score.pageSetup, {
    pageSize: 'Letter',
    pageWidth: 816,
    pageHeight: 1056,
    landscape: false,
    topMargin: 96,
    bottomMargin: 96,
    showHeader: true,
    showFooter: true,
    richHeaderFooter: true,
    headerMargin: 48,
    footerMargin: 48,
    headerDifferentFirstPage: false,
    headerDifferentOddEven: false,
    headerFooterDifferentChapterOpening: false,
  });
  for (const variant of Object.values(snapshot.score.headers)) {
    variant.elements = [structuredClone(header)];
  }
  for (const variant of Object.values(snapshot.score.footers)) {
    variant.elements = [structuredClone(footer)];
  }
  return snapshot;
}

interface BoxLayout {
  page: number;
  text: string;
  rect: number[];
  // Every element and text line inside the box's panels, in document order.
  parts: string[];
  images: { rect: number[]; loaded: boolean }[];
  editors: number;
}

// Reads each rich-text box's layout relative to its page. CKEditor's own UI
// (fillers and widget handles) is excluded; it is never printed.
const readLayout = `
(() => {
  const round = (value) => Math.round(value * 100) / 100;
  const rectOf = (rect, origin) => [
    round(rect.left - origin.left),
    round(rect.top - origin.top),
    round(rect.width),
    round(rect.height),
  ];
  // CKEditor's zero-width inline filler, which captures leave out.
  const filler = /\u2060{7}/g;
  const excluded =
    '[data-cke-filler], .ck-widget__resizer, .ck-widget__type-around, .ck-fake-selection-container';
  return [...document.querySelectorAll('.page')].flatMap((page, index) => {
    const origin = page.getBoundingClientRect();
    return [...page.querySelectorAll('.rich-text-box-container')].map((box) => {
      const parts = [];
      for (const panel of box.querySelectorAll('.ck-content')) {
        const walker = document.createTreeWalker(
          panel,
          NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
        );
        for (let node = walker.currentNode; node; node = walker.nextNode()) {
          if (node.nodeType === Node.ELEMENT_NODE) {
            // An editor renders the caret's text attributes as a span holding
            // only the filler.
            const fillerOnly =
              node.childNodes.length > 0 &&
              [...node.childNodes].every((child) => child.nodeType === Node.TEXT_NODE) &&
              node.textContent.replace(filler, '').length === 0;
            if (fillerOnly || node.closest(excluded)) {
              continue;
            }
            parts.push(node.tagName + ' ' + rectOf(node.getBoundingClientRect(), origin).join(','));
          } else {
            const text = node.textContent.replace(filler, '');
            if (text.length === 0 || node.parentElement.closest(excluded)) {
              continue;
            }
            const range = document.createRange();
            range.selectNodeContents(node);
            for (const line of range.getClientRects()) {
              parts.push(JSON.stringify(text) + ' ' + rectOf(line, origin).join(','));
            }
          }
        }
      }
      return {
        page: index + 1,
        text: box.textContent.replace(filler, ''),
        rect: rectOf(box.getBoundingClientRect(), origin),
        parts,
        images: [...box.querySelectorAll('img')].map((image) => ({
          rect: rectOf(image.getBoundingClientRect(), origin),
          loaded: image.complete && image.naturalWidth > 0,
        })),
        editors: box.querySelectorAll('.ck-content[contenteditable]').length,
      };
    });
  });
})()
`;

// Editors print CKEditor's inline filler as zero-width glyphs, which captures
// leave out on purpose. The glyphs add a font resource that renumbers every
// later font in the PDF, so before printing the reference, each editable root
// is replaced by a copy without the filler. A copy, since CKEditor would
// restore its own DOM.
const stripEditorFillers = `
for (const root of document.querySelectorAll('.page .ck-content[contenteditable]')) {
  const copy = root.cloneNode(true);
  const walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    node.textContent = node.textContent.replace(/\\u2060{7}/g, '');
  }
  root.replaceWith(copy);
}
`;

// Native PDF drawing commands for each page, excluding timestamps and IDs.
async function drawingStreams(pdf: Buffer) {
  const document = await PDFDocument.load(pdf);
  return document.getPages().map((page) => {
    const contents = page.node.Contents();
    const objects =
      contents instanceof PDFArray
        ? contents
            .asArray()
            .map((ref) => document.context.lookup(ref, PDFRawStream))
        : [contents];
    return objects
      .map((stream) => {
        assert(
          stream instanceof PDFRawStream,
          'Missing PDF page content stream.',
        );
        return Buffer.from(decodePDFRawStream(stream).decode()).toString(
          'latin1',
        );
      })
      .join('\n');
  });
}

export async function checkRichTextDrift(options: {
  snapshot: ScoreRenderSnapshot;
  root: string;
  output: string;
  owner: BrowserWindow;
}) {
  const snapshot = driftScore(options.snapshot);
  const render = (printRichTextFromEditors: boolean) =>
    renderSnapshot({
      parent: options.owner,
      preload: path.join(options.root, 'dist-electron/preload/index.js'),
      entry: path.join(options.root, 'dist/export.html'),
      signal: new AbortController().signal,
      snapshot,
      printRichTextFromEditors,
      async complete(window) {
        const boxes = (await window.webContents.executeJavaScript(
          readLayout,
        )) as BoxLayout[];
        if (printRichTextFromEditors) {
          await window.webContents.executeJavaScript(stripEditorFillers);
        }
        return {
          boxes,
          pdf: await window.webContents.printToPDF({
            pageSize: 'Letter',
            landscape: false,
            printBackground: false,
          }),
        };
      },
    });
  // Sequential, so the two renderers do not compete for the CPU.
  const captured = await render(false);
  const editors = await render(true);
  await writeFile(
    path.join(options.output, 'drift-captured.pdf'),
    captured.pdf,
  );
  await writeFile(path.join(options.output, 'drift-editors.pdf'), editors.pdf);
  await writeFile(
    path.join(options.output, 'drift-layout.json'),
    JSON.stringify({ captured: captured.boxes, editors: editors.boxes }),
  );

  const pages = Math.max(...captured.boxes.map(({ page }) => page));
  assert(pages >= 3, `The fixture must span several pages, not ${pages}.`);
  assert(
    captured.boxes.every(({ editors }) => editors === 0),
    'Every rich-text box must print from its captured rendering.',
  );
  assert(
    editors.boxes.every(({ editors }) => editors > 0),
    'Every rich-text box must print from an editor in the reference export.',
  );
  for (const { images } of [...captured.boxes, ...editors.boxes]) {
    assert(
      images.every(({ loaded }) => loaded),
      'Every image must load.',
    );
  }
  assert(
    captured.boxes.some(({ images }) =>
      images.some(({ rect }) => rect[3] >= 300),
    ),
    'The unsized image must lay out at its loaded height.',
  );

  for (const { boxes } of [captured, editors]) {
    const heading = boxes.find(({ text }) => text.includes(VERSE_HEADING));
    assert(
      heading?.text.includes(KE_GLYPH),
      'An automatic martyria must print the note the music has reached.',
    );
  }

  assert.equal(captured.boxes.length, editors.boxes.length);
  for (const [index, box] of captured.boxes.entries()) {
    const reference = editors.boxes[index];
    const label = `page ${reference.page}, "${reference.text.slice(0, 40)}"`;
    assert.equal(box.page, reference.page, `Page of ${label}.`);
    assert.equal(box.text, reference.text, `Text of ${label}.`);
    assert.deepEqual(box.rect, reference.rect, `Box geometry of ${label}.`);
    assert.deepEqual(box.images, reference.images, `Images of ${label}.`);
    assert.deepEqual(box.parts, reference.parts, `Content layout of ${label}.`);
  }
  assert.deepEqual(
    await drawingStreams(captured.pdf),
    await drawingStreams(editors.pdf),
    'Captured rich text must draw the same PDF as editors.',
  );
  console.log(
    `PASS: rich text printed from captures matches editors across ${pages} pages and ${captured.boxes.length} boxes (layout and PDF drawing)`,
  );
}
