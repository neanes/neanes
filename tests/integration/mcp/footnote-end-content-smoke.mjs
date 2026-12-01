// Launch outside the agent sandbox on macOS. Uses a disposable Electron profile.
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

import { PDFDocument } from 'pdf-lib';

import { createSmokeApp } from './smokeApp.mjs';
import { connectStdioClient, createToolCaller } from './smokeClient.mjs';
import { eventually } from './smokePolling.mjs';

const app = await createSmokeApp('neanes-footnote-end-content-');
let client;
try {
  app.start({ args: ['--remote-debugging-port=0', '--inspect=0'] });
  const socket = await app.debugger();
  const { evaluate } = socket;
  const { evaluate: main } = await app.debugger('main');
  const menu = (channel) =>
    main(
      `process.getBuiltinModule('module').createRequire(process.cwd()+'/package.json')('electron').BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('index.html')).webContents.send(${JSON.stringify(channel)})`,
    );
  await app.ready();
  client = await connectStdioClient('footnote-end-content', {
    profile: app.profile,
  });
  const call = createToolCaller(client, (await client.listTools()).tools);
  const doc = await call('create_document', {
    documentScope: 'editor',
    title: 'Footnote end of content',
  });
  const args = { documentScope: 'editor', documentId: doc.documentId };
  const properties = () => call('get_document_properties', args);
  const edit = async (actions) =>
    call('edit_elements', {
      ...args,
      expectedRevision: (await properties()).revision,
      actions,
    });
  const initial = await call('get_elements', args);
  const note = {
    elementType: 'Note',
    properties: { quantitativeNeume: 'Ison', lyrics: 'Chant' },
  };
  const text = {
    elementType: 'RichTextBox',
    properties: { content: '<p>A short explanation.</p>' },
  };
  await edit([
    { action: 'remove_range', start: 0, end: initial.collectionSize },
    {
      action: 'insert',
      elements: Array.from({ length: 5 }, (_, i) => ({
        ...note,
        clientId: `anchor${i}`,
      })),
    },
    ...[[text], [note], [text, note], [note, text], []].map((elements, i) => ({
      action: 'insert_footnote',
      elementRef: `@anchor${i}`,
      elements,
    })),
  ]);
  await call('get_pages', args);
  const ws = 'window._editor.selectedWorkspace.value';
  const geometry = () =>
    evaluate(`(() => {
    const w=${ws}; return w.score.footnotes.map((f) => {
      const body=document.querySelector('.footnote-body[data-footnote-id="'+f.id+'"]');
      const lines=[...document.querySelectorAll('.line[data-footnote-id="'+f.id+'"]')];
      return {height:parseFloat(getComputedStyle(body).height)/w.zoom,
        lines:lines.length,
        placeholders:document.querySelectorAll('.footnote-placeholder[data-footnote-id="'+f.id+'"]').length,
        contentHeight:f.staff.elements.reduce((h,e)=>h+e.height+(e.marginTop||0)+(e.marginBottom||0),0)};
    }); })()`);
  await eventually(async () => {
    const g = await geometry();
    assert.deepEqual(
      g.map((b) => b.lines),
      [1, 1, 2, 2, 0],
    );
    assert.deepEqual(
      g.map((b) => b.placeholders),
      [0, 0, 0, 0, 1],
    );
    assert.ok(
      Math.abs(g[0].height - g[0].contentHeight) < 0.1,
      'Text-only height contains no music line',
    );
    assert.ok(
      g[4].height > 0 && g[4].height < g[1].height,
      'An empty body keeps a text label line, shorter than a music line',
    );
  });
  await main(
    `(() => {const w=process.getBuiltinModule('module').createRequire(process.cwd()+'/package.json')('electron').BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('index.html'));w.show();w.focus();w.webContents.focus();})()`,
  );
  // Keep the renderer focused across the keyboard interactions on macOS.
  await socket.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  async function open(index) {
    await evaluate(
      `document.querySelectorAll('.footnote-reference')[${index}].parentElement.dispatchEvent(new MouseEvent('contextmenu', {bubbles:true, button:2, clientX:200, clientY:150}))`,
    );
    await eventually(async () =>
      assert.equal(
        await evaluate(
          `!![...document.querySelectorAll('[role="menuitem"]')].find(item => item.textContent.includes('Edit footnote'))`,
        ),
        true,
      ),
    );
    const point = await eventually(async () => {
      const result = await evaluate(`(() => {
        const item = [...document.querySelectorAll('[role="menuitem"]')].find(item => item.textContent.includes('Edit footnote'));
        const r = item.getBoundingClientRect();
        const x = r.x + r.width / 2, y = r.y + r.height / 2;
        return {x, y, hit: item.contains(document.elementFromPoint(x, y))};
      })()`);
      assert.ok(result.hit, 'Waiting for the edit menu item to receive clicks');
      return { x: result.x, y: result.y };
    });
    for (const type of ['mousePressed', 'mouseReleased']) {
      await socket.send('Input.dispatchMouseEvent', {
        type,
        ...point,
        button: 'left',
        clickCount: 1,
      });
    }
    await eventually(async () => {
      const state = await evaluate(`(() => {
        const workspace = ${ws};
        const footnote = workspace.score.footnotes[${index}];
        // An empty body is activated with nothing selected.
        const target = footnote.staff.elements.at(-1) ?? null;
        const active = document.activeElement;
        const element = target && document.getElementById('element-' + target.id);
        return {
          selected: workspace.activeFootnoteId === footnote.id &&
            workspace.selectedElement === target,
          // Selection changes before the menu's deferred navigation focuses
          // the new editor. Focus in a previous footnote is not readiness.
          focused: document.hasFocus() && (target?.elementType === 'RichTextBox'
            ? Boolean(element?.contains(active) && active?.isContentEditable)
            : !active?.isContentEditable),
          menuClosed: document.querySelector('[role="menu"][data-state="open"]') === null,
        };
      })()`);
      assert.deepEqual(state, {
        selected: true,
        focused: true,
        menuClosed: true,
      });
    });
  }
  async function key(key, code = key, windowsVirtualKeyCode = 0) {
    await socket.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key,
      code,
      windowsVirtualKeyCode,
    });
    await socket.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key,
      code,
      windowsVirtualKeyCode,
    });
  }
  const keyboardState = () =>
    evaluate(`(() => {
      const target = ${ws}.selectedElement;
      const active = document.activeElement;
      return {
        selectedType: target?.elementType ?? null,
        documentFocused: document.hasFocus(),
        bodyFocused: active === document.body,
        textBoxFocused: Boolean(active?.isContentEditable &&
          target && document.getElementById('element-' + target.id)?.contains(active)),
        activeElement: active && [active.tagName, active.id, active.getAttribute('role')],
      };
    })()`);

  async function focusScoreKeyboard() {
    // Blur any control that would handle the key before it reaches the score.
    await evaluate('document.activeElement?.blur()');
    await eventually(async () => {
      const state = await keyboardState();
      assert.ok(
        state.documentFocused && state.bodyFocused,
        `Waiting for score keyboard focus: ${JSON.stringify(state)}`,
      );
    });
  }

  async function leaveRichTextEditing() {
    // Escape stops editing and keeps the text box selected.
    await key('Escape', 'Escape', 27);
    await eventually(async () => {
      const state = await keyboardState();
      assert.ok(
        state.selectedType === 'RichTextBox' &&
          state.documentFocused &&
          state.bodyFocused,
        `Waiting to leave rich-text editing: ${JSON.stringify(state)}`,
      );
    });
  }

  const types = () =>
    evaluate(`${ws}.activeStaff.elements.map(e=>e.elementType)`);
  await open(2);
  await open(3);
  await open(0);
  const nothingSelected = () =>
    evaluate(
      `${ws}.selectedElement === null && ${ws}.activeFootnoteId !== null`,
    );
  await leaveRichTextEditing();
  await key('End', 'End', 35);
  await eventually(async () => assert.equal(await nothingSelected(), true));
  const beforeSelection = await geometry();
  assert.deepEqual(
    beforeSelection.map((b) => b.placeholders),
    [0, 0, 0, 0, 1],
  );
  await focusScoreKeyboard();
  await key('ArrowLeft', 'ArrowLeft', 37);
  await eventually(async () => {
    const state = await keyboardState();
    assert.ok(
      state.selectedType === 'RichTextBox' &&
        state.documentFocused &&
        state.textBoxFocused,
      `ArrowLeft should select and focus the rich-text box: ${JSON.stringify(state)}`,
    );
  });
  await leaveRichTextEditing();
  // Auto music entry moves past the last element and appends after the text.
  await key('j', 'KeyJ', 74);
  await eventually(async () =>
    assert.deepEqual(await types(), ['RichTextBox', 'Note']),
  );
  await key('k', 'KeyK', 75);
  await eventually(async () =>
    assert.deepEqual(await types(), ['RichTextBox', 'Note', 'Note']),
  );
  // Insert mode after a final neume appends without replacing it.
  await evaluate(`${ws}.entryMode='Insert'; true`);
  await key('j', 'KeyJ', 74);
  await eventually(async () =>
    assert.deepEqual(await types(), ['RichTextBox', 'Note', 'Note', 'Note']),
  );
  await menu('FileMenuInsertTextBox');
  await eventually(async () =>
    assert.deepEqual(await types(), [
      'RichTextBox',
      'Note',
      'Note',
      'Note',
      'TextBox',
    ]),
  );
  await menu('FileMenuInsertRichTextBox');
  await eventually(async () =>
    assert.deepEqual(await types(), [
      'RichTextBox',
      'Note',
      'Note',
      'Note',
      'TextBox',
      'RichTextBox',
    ]),
  );
  // Delete final content repeatedly from the end of the body; an empty body
  // shows its placeholder.
  for (let remaining = 5; remaining >= 0; remaining--) {
    await focusScoreKeyboard();
    await key('End', 'End', 35);
    await eventually(async () => assert.equal(await nothingSelected(), true));
    await key('Backspace', 'Backspace', 8);
    await eventually(async () =>
      assert.equal((await types()).length, remaining),
    );
  }
  await eventually(async () =>
    assert.equal((await geometry())[0].placeholders, 1),
  );
  await menu('FileMenuUndo');
  await eventually(async () =>
    assert.deepEqual(await types(), ['RichTextBox']),
  );
  await eventually(async () =>
    assert.equal((await geometry())[0].placeholders, 0),
  );
  await menu('FileMenuRedo');
  await eventually(async () => assert.deepEqual(await types(), []));
  await open(4);
  await evaluate(`${ws}.entryMode='Auto'; true`);
  // With nothing selected, typing appends and selects the new element.
  await key('j', 'KeyJ', 74);
  await eventually(async () => assert.deepEqual(await types(), ['Note']));
  await key('Delete', 'Delete', 46);
  await eventually(async () => assert.deepEqual(await types(), []));
  await eventually(async () => assert.equal(await nothingSelected(), true));
  await eventually(async () =>
    assert.equal((await geometry())[4].placeholders, 1),
  );
  await menu('FileMenuUndo');
  await eventually(async () => assert.deepEqual(await types(), ['Note']));
  await focusScoreKeyboard();
  await key('End', 'End', 35);
  await eventually(async () => assert.equal(await nothingSelected(), true));
  await key('Backspace', 'Backspace', 8);
  await eventually(async () => assert.deepEqual(await types(), []));
  await eventually(async () =>
    assert.equal((await geometry())[4].placeholders, 1),
  );
  // Escape with nothing selected leaves the footnote.
  await key('Escape', 'Escape', 27);
  await eventually(async () =>
    assert.equal(await evaluate(`${ws}.activeFootnoteId`), null),
  );
  const lockedBody = {
    kind: 'footnote',
    footnoteId: await evaluate(`${ws}.score.footnotes[1].id`),
  };
  await edit([
    {
      action: 'insert',
      collection: lockedBody,
      elements: [note],
    },
    {
      action: 'set_staff_lyrics',
      collection: lockedBody,
      text: 'One Two',
      locked: true,
    },
  ]);
  const lockedLyrics = () =>
    evaluate(
      `${ws}.score.footnotes[1].staff.elements.filter(e=>e.elementType==='Note').map(e=>e.lyrics)`,
    );
  assert.deepEqual(await lockedLyrics(), ['One', 'Two']);
  await open(1);
  await focusScoreKeyboard();
  await key('ArrowLeft', 'ArrowLeft', 37);
  await eventually(async () =>
    assert.equal(await evaluate(`${ws}.selectedElement?.lyrics`), 'One'),
  );
  await key('Delete', 'Delete', 46);
  await eventually(async () => assert.deepEqual(await lockedLyrics(), ['One']));
  await evaluate(
    `document.querySelector('.footnote-label[data-footnote-id="${lockedBody.footnoteId}"]').dispatchEvent(new MouseEvent('dblclick', {bubbles:true, detail:2}))`,
  );
  await eventually(async () =>
    assert.equal(await evaluate(`${ws}.activeFootnoteId`), null),
  );
  await menu('FileMenuUndo');
  await eventually(async () =>
    assert.deepEqual(await lockedLyrics(), ['One', 'Two']),
  );
  await menu('FileMenuRedo');
  await eventually(async () => assert.deepEqual(await lockedLyrics(), ['One']));

  const pages = await call('get_pages', args);
  const baseline = (await geometry()).map((b) => b.height);
  await open(1);
  await focusScoreKeyboard();
  await key('End', 'End', 35);
  await eventually(async () => assert.equal(await nothingSelected(), true));
  await socket.send('Emulation.setFocusEmulationEnabled', { enabled: false });
  assert.deepEqual(
    (await geometry()).map((b) => b.height),
    baseline,
    'Selection cannot change pagination',
  );
  assert.equal((await call('get_pages', args)).pageCount, pages.pageCount);
  const pdf = path.join(app.directory, 'end-content.pdf');
  await call('export_pdf', {
    ...args,
    expectedRevision: (await properties()).revision,
    filePath: pdf,
  });
  assert.ok((await stat(pdf)).size > 1000);
  const exported = await PDFDocument.load(await readFile(pdf));
  assert.equal(exported.getPageCount(), pages.pageCount);
  const preview = await call('preview_page', {
    ...args,
    expectedRevision: (await properties()).revision,
    pageNumber: 1,
  });
  assert.ok((await stat(preview.outputFilePath)).size > 1000);
  // A reference and text-only body fit on a deliberately tight page. A phantom
  // trailing music line would make this reference group overflow.
  for (const documentScope of ['private', 'editor']) {
    const tight = await call('create_document', {
      documentScope,
      title: 'Tight footnote page',
    });
    const target = { documentScope, documentId: tight.documentId };
    const props = () => call('get_document_properties', target);
    const current = await call('get_elements', target);
    await call('edit_elements', {
      ...target,
      expectedRevision: (await props()).revision,
      actions: [
        { action: 'remove_range', start: 0, end: current.collectionSize },
        { action: 'insert', elements: [{ ...note, clientId: 'tightAnchor' }] },
        {
          action: 'insert_footnote',
          elementRef: '@tightAnchor',
          elements:
            documentScope === 'private'
              ? [text]
              : [
                  {
                    elementType: 'TextBox',
                    properties: { content: 'A short explanation.' },
                  },
                ],
        },
      ],
    });
    const mainElements = await call('get_elements', target);
    const collection = {
      kind: 'footnote',
      footnoteId: mainElements.elements[0].properties.footnoteId,
    };
    const body = await call('get_elements', { ...target, collection });
    const box = body.elements[0].properties;
    const height = box.height + box.marginTop + box.marginBottom;
    await call('update_page_setup', {
      ...target,
      expectedRevision: (await props()).revision,
      changes: {
        pageSize: 'Custom',
        pageWidthCustom: 600,
        pageHeightCustom: 100 + 200 + height + 21,
        topMargin: 50,
        bottomMargin: 50,
        leftMargin: 50,
        rightMargin: 50,
        lineHeight: 200,
      },
    });
    const tightPages = await call('get_pages', target);
    assert.equal(
      tightPages.pageCount,
      1,
      'Only actual body content reserves page space',
    );
    assert.equal(
      tightPages.pages[0].lineCount,
      2,
      'One main line plus one body line',
    );
    const tightPdf = path.join(app.directory, `tight-${documentScope}.pdf`);
    await call('export_pdf', {
      ...target,
      expectedRevision: (await props()).revision,
      filePath: tightPdf,
    });
    const tightExport = await PDFDocument.load(await readFile(tightPdf));
    assert.equal(tightExport.getPageCount(), 1);

    const updateTightPage = async (changes) =>
      call('update_page_setup', {
        ...target,
        expectedRevision: (await props()).revision,
        changes,
      });
    const editTight = async (actions) =>
      call('edit_elements', {
        ...target,
        expectedRevision: (await props()).revision,
        actions,
      });
    const { created } = await editTight([
      {
        action: 'insert',
        index: 0,
        elements: [
          { elementType: 'DropCap', properties: { content: 'A', lineSpan: 1 } },
        ],
      },
    ]);
    assert.equal((await call('get_pages', target)).pageCount, 1);
    await editTight([
      {
        action: 'update',
        elementRef: created[0].elementRef,
        elementType: 'DropCap',
        properties: { lineSpan: 3 },
      },
    ]);
    await call('get_pages', target, 'LAYOUT_SETTLEMENT_FAILED');
    await call(
      'export_pdf',
      {
        ...target,
        expectedRevision: (await props()).revision,
        filePath: path.join(
          app.directory,
          `overlapping-drop-cap-${documentScope}.pdf`,
        ),
      },
      'EXPORT_RENDER_FAILED',
    );
    await editTight([{ action: 'remove', elementRef: created[0].elementRef }]);

    await updateTightPage({ pageHeightCustom: 500 });
    const footer = await call('get_elements', {
      ...target,
      collection: { kind: 'footers', variant: 'chapterOpening' },
    });
    await editTight([
      {
        action: 'insert',
        index: 0,
        elements: [
          {
            elementType: 'TextBox',
            properties: {
              content: 'Opening chapter',
              customHeight: 30,
              runningMarkerRole: 'chapter',
            },
          },
        ],
      },
      {
        action: 'update',
        elementRef: footer.elements[0].elementRef,
        elementType: 'TextBox',
        properties: { customHeight: 240, contentCenter: 'Chapter footer' },
      },
    ]);
    assert.equal((await call('get_pages', target)).pageCount, 1);
    await call('update_header_footer_settings', {
      ...target,
      expectedRevision: (await props()).revision,
      changes: {
        showFooter: true,
        footerMargin: 15,
        headerFooterDifferentChapterOpening: true,
      },
    });
    assert.equal(
      (await call('get_pages', target)).pageCount,
      2,
      'The chapter footer moves the anchored line and its footnote to page two',
    );

    if (documentScope === 'editor') {
      await updateTightPage({ pageHeightCustom: 900 });
      await eventually(async () => {
        const gap = await evaluate(`(() => {
          const body = document.querySelector('.line[data-footnote-id="${collection.footnoteId}"] .text-box');
          const footer = [...(body?.closest('.page')?.querySelectorAll('.text-box') ?? [])]
            .find(box => box.textContent.includes('Chapter footer'));
          return footer?.getBoundingClientRect().top - body?.getBoundingClientRect().bottom;
        })()`);
        assert.ok(gap >= -0.1, 'The footnote ends above the chapter footer');
      });
    }
    await call('update_header_footer_settings', {
      ...target,
      expectedRevision: (await props()).revision,
      changes: { showFooter: false },
    });
    await editTight([
      { action: 'remove_range', start: 0, end: 0 },
      {
        action: 'replace',
        elementRef: body.elements[0].elementRef,
        element: {
          elementType: 'DropCap',
          properties: { content: 'A', lineSpan: 1 },
        },
      },
    ]);
    await updateTightPage({ pageHeightCustom: 700 });
    await call('get_pages', target);
    const dropCapBody = await call('get_elements', { ...target, collection });
    await editTight([
      {
        action: 'update',
        elementRef: dropCapBody.elements[0].elementRef,
        elementType: 'DropCap',
        properties: { lineSpan: 3 },
      },
    ]);
    await call('get_pages', target, 'LAYOUT_SETTLEMENT_FAILED');
  }
  console.log(
    'PASS: footnote content heights, empty-body placeholders, reference focus, append/insert, keyboard navigation, deletion, undo/redo, and PDF/PNG export.',
  );
} catch (error) {
  console.error(app.log());
  throw error;
} finally {
  await client?.close();
  await app.close();
}
