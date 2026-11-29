import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { type AddressInfo } from 'node:net';
import path from 'node:path';

import type { BrowserWindow } from 'electron';
import {
  decodePDFRawStream,
  PDFArray,
  PDFDocument,
  PDFRawStream,
} from 'pdf-lib';

import { renderPdf } from '../../../electron/main/export/renderPdf';
import { renderSnapshot } from '../../../electron/main/export/renderSnapshot';
import {
  RichTextBoxElement,
  TextBoxElement,
} from '../../../src/models/save/v1/Element';
import { Footnote } from '../../../src/models/save/v1/Footnote';
import type { ScoreRenderSnapshot } from '../../../src/services/rendering/scoreRenderSnapshot';

interface BoxGeometry {
  text: string;
  top: number;
  bottom: number;
  height: number;
  panelHeights: number[];
}

// Compare native PDF drawing commands, excluding timestamps and document IDs.
async function drawingStreams(pdf: Buffer) {
  const document = await PDFDocument.load(pdf);
  const streams = document.getPages().map((page) => {
    const contents = page.node.Contents();
    const objects =
      contents instanceof PDFArray
        ? contents
            .asArray()
            .map((ref) => document.context.lookup(ref, PDFRawStream))
        : [contents];
    const decoded = objects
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
    assert(decoded.includes('\nBT\n'), 'PDF page must contain text.');
    return decoded;
  });
  assert.equal(streams.length, 2, 'Both PDF pages must contain text.');
  return streams;
}

export async function checkPdfSettling(options: {
  snapshot: ScoreRenderSnapshot;
  root: string;
  output: string;
  owner: BrowserWindow;
}) {
  const snapshot = structuredClone(options.snapshot);
  const plain = new TextBoxElement();
  plain.content = Array.from(
    { length: 24 },
    (_, i) => `Plain body line ${i + 1}`,
  ).join('\n');
  plain.fontFamily = 'Source Serif';
  plain.fontSize = 24;
  plain.height = 1;
  const rich = new RichTextBoxElement();
  rich.content = Array.from(
    { length: 14 },
    (_, i) =>
      `<p><span style="font-size:18pt;">Rich body line ${i + 1}</span></p>`,
  ).join('');
  rich.height = 1;
  const footer = new RichTextBoxElement();
  footer.multipanel = true;
  footer.contentLeft = '<p>Page $p / $n</p>';
  footer.contentCenter =
    '<p>Footer center</p><p>Second line</p><p>Third line</p>';
  footer.contentRight =
    '<p>Footer right</p><p>Second line</p><p>Third line</p><p>Fourth line</p>';
  footer.height = 1;
  snapshot.score.staff.elements = [plain, rich];
  Object.assign(snapshot.score.pageSetup, {
    pageSize: 'Letter',
    pageWidth: 816,
    pageHeight: 1056,
    landscape: false,
    topMargin: 96,
    bottomMargin: 96,
    showHeader: false,
    showFooter: true,
    richHeaderFooter: true,
    footerMargin: 48,
    headerDifferentFirstPage: false,
    headerDifferentOddEven: false,
    headerFooterDifferentChapterOpening: false,
  });
  for (const variant of Object.values(snapshot.score.footers)) {
    variant.elements = [structuredClone(footer)];
  }
  const original = JSON.stringify(snapshot);
  const shared = {
    parent: options.owner,
    preload: path.join(options.root, 'dist-electron/preload/index.js'),
    entry: path.join(options.root, 'dist/export.html'),
    signal: new AbortController().signal,
  };
  const measured = await renderSnapshot({
    ...shared,
    snapshot,
    async complete(window) {
      // Read the actual export DOM at the production readiness boundary.
      const pages: BoxGeometry[][] = await window.webContents
        .executeJavaScript(`
        [...document.querySelectorAll('.page')].map(page => {
          const origin = page.getBoundingClientRect().top;
          return [...page.querySelectorAll('.text-box-container, .rich-text-box-container')].map(box => {
            const rect = box.getBoundingClientRect();
            return {
              text: box.textContent,
              top: rect.top - origin,
              bottom: rect.bottom - origin,
              height: rect.height,
              panelHeights: [...box.querySelectorAll('.ck-content')].map(panel => panel.getBoundingClientRect().height),
            };
          });
        })
      `);
      assert.equal(
        pages.length,
        2,
        'Measured body text must reflow onto two pages.',
      );
      const bodies = pages.map((boxes, i) => {
        const prefix = i === 0 ? 'Plain body line 1' : 'Rich body line 1';
        const body = boxes.find((box) => box.text.startsWith(prefix))!;
        assert(body, `Missing ${prefix} on page ${i + 1}.`);
        assert(
          body.height > 300,
          'Saved height 1 must be replaced by real geometry.',
        );
        assert.equal(body.top, 96);
        assert(body.bottom <= 960, 'Body must fit inside the page margins.');
        const footer = boxes.find((box) => box.text.startsWith('Page '))!;
        assert(footer.text.includes(`Page ${i + 1} / 2`));
        assert.equal(footer.panelHeights.length, 3);
        assert(footer.panelHeights[1] > footer.panelHeights[0]);
        assert(footer.panelHeights[2] > footer.panelHeights[1]);
        assert.equal(footer.height, Math.max(...footer.panelHeights));
        assert(footer.top >= body.bottom, 'Footer must not overlap body text.');
        return body;
      });
      return {
        pages,
        bodies,
        pdf: await window.webContents.printToPDF({
          pageSize: 'Letter',
          landscape: false,
          printBackground: false,
        }),
      };
    },
  });
  assert.equal(
    JSON.stringify(snapshot),
    original,
    'Rendering must not mutate its input.',
  );
  await writeFile(
    path.join(options.output, 'settling-stale.pdf'),
    measured.pdf,
  );
  await writeFile(
    path.join(options.output, 'settling-geometry.json'),
    JSON.stringify(measured.pages, null, 2),
  );

  const expected = await drawingStreams(measured.pdf);
  for (const oversized of [false, true]) {
    const reference = structuredClone(snapshot);
    reference.score.staff.elements.slice(0, 2).forEach((element, i) => {
      (element as TextBoxElement | RichTextBoxElement).height = oversized
        ? 2000
        : measured.bodies[i].height;
    });
    for (const variant of Object.values(reference.score.footers)) {
      (variant.elements[0] as RichTextBoxElement).height = oversized
        ? 2000
        : measured.pages[0].find((box) => box.text.startsWith('Page '))!.height;
    }
    const pdf = await renderPdf({
      ...shared,
      args: { snapshot: reference, landscape: false },
      pageSize: 'Letter',
    });
    assert.deepEqual(
      await drawingStreams(pdf),
      expected,
      'PDF geometry must be independent of undersized or oversized saved heights.',
    );
    await writeFile(
      path.join(
        options.output,
        `settling-${oversized ? 'oversized' : 'measured'}.pdf`,
      ),
      pdf,
    );
  }
  console.log(
    'PASS: stale heights, two-page reflow, multipanel token footers, identical PDF geometry',
  );
}

// A 10 x 300 px PNG. Without width and height attributes, its box has no
// height until it loads.
const tallPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAoAAAEsCAIAAAB10rV1AAAAMUlEQVR42u3JMQEAAAwCIKMb3QYrMHhJT9Faa6211lprrbXWWmuttdZaa6211lr/6gEix5UAiXVHFgAAAABJRU5ErkJggg==',
  'base64',
);

export async function checkUnsizedImageSettling(options: {
  snapshot: ScoreRenderSnapshot;
  root: string;
  owner: BrowserWindow;
}) {
  // Serve the image slowly, so measurement must wait for it to load.
  const server = createServer((_request, response) => {
    setTimeout(() => {
      response.writeHead(200, { 'Content-Type': 'image/png' });
      response.end(tallPng);
    }, 1000);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = server.address() as AddressInfo;
    const snapshot = structuredClone(options.snapshot);
    const rich = new RichTextBoxElement();
    rich.content = `<p>Image box</p><p><img src="http://127.0.0.1:${port}/tall.png"></p>`;
    rich.height = 1;
    snapshot.score.staff.elements = [rich];
    const height: number = await renderSnapshot({
      parent: options.owner,
      preload: path.join(options.root, 'dist-electron/preload/index.js'),
      entry: path.join(options.root, 'dist/export.html'),
      signal: new AbortController().signal,
      snapshot,
      complete: (window) =>
        window.webContents.executeJavaScript(`
          [...document.querySelectorAll('.page .rich-text-box-container')]
            .find(box => box.textContent.startsWith('Image box'))
            .getBoundingClientRect().height
        `),
    });
    assert(
      height >= 300,
      `Settled height ${height} must include the loaded unsized image.`,
    );
  } finally {
    server.close();
  }
  console.log('PASS: unsized rich-text image settles at its loaded height');
}

// Export prints rich text from what measurement rendered. With per-page
// footnote numbering, a box that moves to the next page after measurement
// gets a new label of the same width, so its cached height is reused and it
// is not measured again. It must then print its final label, from an editor.
export async function checkStaleFootnoteLabelFallback(options: {
  snapshot: ScoreRenderSnapshot;
  root: string;
  owner: BrowserWindow;
}) {
  const snapshot = structuredClone(options.snapshot);
  const ids = [randomUUID(), randomUUID()];
  const reference = (id: string) =>
    `<span class="neanes-footnote" data-footnote-id="${id}"></span>`;
  const lines = (prefix: string, count: number, id: string) =>
    Array.from(
      { length: count },
      (_, i) =>
        `<p><span style="font-size:18pt;">${prefix} line ${i + 1}${i === 0 ? reference(id) : ''}</span></p>`,
    ).join('');
  // Settlement starts these at height 0, so both begin on page 1. Measured,
  // they no longer fit together and the second moves to page 2.
  const first = new RichTextBoxElement();
  first.content = lines('First', 18, ids[0]);
  const second = new RichTextBoxElement();
  second.content = lines('Second', 8, ids[1]);
  snapshot.score.staff.elements = [first, second];
  snapshot.score.footnotes = ids.map((id, index) => {
    const footnote = new Footnote();
    footnote.id = id;
    const body = new RichTextBoxElement();
    body.content = `<p>Note ${index + 1}</p>`;
    footnote.staff.elements = [body];
    return footnote;
  });
  Object.assign(snapshot.score.pageSetup, {
    pageSize: 'Letter',
    pageWidth: 816,
    pageHeight: 1056,
    landscape: false,
    topMargin: 96,
    bottomMargin: 96,
    showHeader: false,
    showFooter: false,
    footnoteNumbering: 'page',
    firstFootnoteNumber: 1,
  });
  const boxes: {
    text: string;
    page: number;
    labels: string[];
    editors: number;
  }[] = await renderSnapshot({
    parent: options.owner,
    preload: path.join(options.root, 'dist-electron/preload/index.js'),
    entry: path.join(options.root, 'dist/export.html'),
    signal: new AbortController().signal,
    snapshot,
    complete: (window) =>
      window.webContents.executeJavaScript(`
          [...document.querySelectorAll('.page')].flatMap((page, index) =>
            [...page.querySelectorAll('.rich-text-box-container')]
              .filter(box => /^(First|Second) line/.test(box.textContent))
              .map(box => ({
                text: box.textContent.slice(0, 5),
                page: index + 1,
                labels: [...box.querySelectorAll('.neanes-footnote')].map(marker => marker.textContent),
                // Static renderings have no contenteditable root.
                editors: box.querySelectorAll('.ck-content[contenteditable]').length,
              })))
        `),
  });
  assert.deepEqual(
    boxes.map(({ text, page, labels }) => ({ text, page, labels })),
    [
      { text: 'First', page: 1, labels: ['1'] },
      { text: 'Secon', page: 2, labels: ['1'] },
    ],
    'Each box must print its final per-page footnote label.',
  );
  assert.deepEqual(
    boxes.map(({ editors }) => editors),
    [0, 1],
    'Only the box whose label changed after measurement prints from an editor.',
  );
  console.log(
    'PASS: rich text whose footnote label changes after measurement prints its final label from an editor',
  );
}
