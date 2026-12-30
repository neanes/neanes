// Run outside the agent command sandbox; this starts a disposable Electron app.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { createSmokeApp } from './smokeApp.mjs';
import { connectEditorClient, createToolCaller } from './smokeClient.mjs';
import { eventually } from './smokePolling.mjs';

const app = await createSmokeApp('neanes-rich-text-update-');
const { directory } = app;
let socket, client, call;
const send = (method, params) => socket.send(method, params);
const evaluate = (expression) => socket.evaluate(expression);
const paragraph = (text) =>
  `<p class="neanes-paragraph-style-default-text">${text}</p>`;
const workspace = 'window._editor.selectedWorkspace.value';
const historyLength = () =>
  evaluate(`${workspace}.commandService.commandHistory.length`);
async function click(selector, clickCount = 1) {
  const point = await evaluate(
    `(() => { const node = document.querySelector(${JSON.stringify(selector)}); node.scrollIntoView({block:'center'}); const r = node.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`,
  );
  await clickAt(point, clickCount);
}
async function clickAt(point, clickCount = 1) {
  for (const type of ['mousePressed', 'mouseReleased']) {
    await send('Input.dispatchMouseEvent', {
      type,
      ...point,
      button: 'left',
      clickCount,
    });
  }
}
// The center spans the box, with a side panel to click at each edge.
async function checkPanelPlacement(args, elementRef) {
  const long = 'Words that fill the center panel. '.repeat(12).trim();
  const row = `document.querySelector('.page .rich-text-box-multipanel-container')`;
  for (const [name, left, center, right] of [
    ['no text', '', '', ''],
    ['long center text', 'I', long, ''],
    ['long side text', long, 'Center', '12'],
  ]) {
    const { revision } = await call('get_document_properties', args);
    await call('edit_elements', {
      ...args,
      expectedRevision: revision,
      actions: [
        {
          action: 'update',
          elementRef,
          elementType: 'RichTextBox',
          properties: {
            contentLeft: paragraph(left),
            contentCenter: paragraph(center),
            contentRight: paragraph(right),
          },
        },
      ],
    });
    await eventually(async () =>
      assert.deepEqual(
        await evaluate(
          `['left', 'center', 'right'].map(side => ${row}.querySelector(':scope > .' + side).ckeditorInstance.getData().replace(/<[^>]*>|&nbsp;/g, ''))`,
        ),
        [left, center, right],
        name,
      ),
    );
    const { box, panels } = await evaluate(`(async () => {
      const row = ${row};
      row.scrollIntoView({ block: 'center' });
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const rect = node => {
        const { left, right } = node.getBoundingClientRect();
        return { left, right };
      };
      return {
        box: rect(row),
        panels: Object.fromEntries(['left', 'center', 'right'].map(side => [side, rect(row.querySelector(':scope > .' + side))])),
      };
    })()`);
    const near = (actual, expected, message) =>
      assert.ok(Math.abs(actual - expected) < 1, `${name}: ${message}`);
    near(panels.left.left, box.left, 'the left panel starts at the edge');
    near(panels.center.left, box.left, 'the center starts at the edge');
    near(panels.center.right, box.right, 'the center ends at the edge');
    near(panels.right.right, box.right, 'the right panel ends at the edge');
    await send('Page.bringToFront');
    for (const side of ['left', 'right']) {
      // The box can be wider than the visible part of the page. The margin keeps
      // its edge out from under the scrollbar.
      const point = await evaluate(`(async () => {
        const row = ${row};
        const panel = row.querySelector(':scope > .${side}');
        panel.style.scrollMargin = '40px';
        panel.scrollIntoView({
          block: 'center',
          inline: '${side === 'left' ? 'start' : 'end'}',
          behavior: 'instant',
        });
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const box = row.getBoundingClientRect();
        const { top, height } = panel.getBoundingClientRect();
        return {
          x: ${side === 'left' ? 'box.left + 5' : 'box.right - 5'},
          y: top + height / 2,
        };
      })()`);
      await clickAt(point);
      await eventually(async () =>
        assert.equal(
          await evaluate(
            `${row}.querySelector(':scope > .${side}').contains(document.activeElement)`,
          ),
          true,
          `${name}/${side}: a click must focus the panel`,
        ),
      );
    }
    await evaluate('document.activeElement.blur()');
  }
}
async function typeInReadyEditor(selector, expectedContent, text) {
  const editable = `document.querySelector(${JSON.stringify(selector)})`;
  await eventually(async () => {
    const state = await evaluate(`(() => {
      const editor = ${editable}?.ckeditorInstance;
      return editor ? { state: editor.state, content: editor.getData() } : null;
    })()`);
    assert.deepEqual(
      state,
      { state: 'ready', content: expectedContent },
      'Remounted CKEditor must be ready with the current content before typing',
    );
  });
  await send('Page.bringToFront');
  await click(selector);
  // Xvfb may run without a window manager to activate the clicked window.
  // Focus through CKEditor's real view API before sending Chromium input.
  await evaluate(`${editable}.ckeditorInstance.editing.view.focus()`);
  await eventually(async () => {
    assert.deepEqual(
      await evaluate(`(() => {
        const node = ${editable};
        return {
          editorFocused: Boolean(node?.ckeditorInstance?.ui.focusTracker.isFocused),
          editableFocused: Boolean(node?.contains(document.activeElement)),
        };
      })()`),
      { editorFocused: true, editableFocused: true },
      'CKEditor must own focus before typing',
    );
  });
  await send('Input.insertText', { text });
  await eventually(async () => {
    assert.equal(
      await evaluate(
        `${editable}?.ckeditorInstance?.getData().includes(${JSON.stringify(text)}) ?? false`,
      ),
      true,
      'CKEditor must receive the real input before testing persistence',
    );
  });
}
try {
  app.start({ args: ['--remote-debugging-port=0'] });
  socket = await app.debugger();
  client = await connectEditorClient(
    'rich-text-update-smoke',
    await app.ready(),
  );
  call = createToolCaller(client);

  for (const [name, layout, fields] of [
    ['ordinary', {}, ['content']],
    ['scrollable', { scrollable: true }, ['content']],
    ['inline', { inline: true }, ['content', 'contentBottom']],
    [
      'multipanel',
      { multipanel: true },
      ['contentLeft', 'contentCenter', 'contentRight'],
    ],
  ]) {
    const doc = await call('create_document', {
      title: `Rich-text update: ${name}`,
    });
    const args = { documentId: doc.documentId };
    const inserted = await call('edit_elements', {
      ...args,
      expectedRevision: doc.revision,
      actions: [
        {
          action: 'insert',
          elements: [
            {
              elementType: 'RichTextBox',
              properties: {
                ...layout,
                ...Object.fromEntries(
                  fields.map((field) => [
                    field,
                    paragraph(`Original ${field}`),
                  ]),
                ),
              },
            },
          ],
        },
      ],
    });
    const ref = inserted.created[0].elementRef;
    const content = (property) =>
      call('get_element_content', { ...args, elementRef: ref, property });
    for (const field of fields) {
      const before = await content(field);
      const history = await historyLength();
      const html = paragraph(`Updated ${field}`);
      const result = await call('edit_elements', {
        ...args,
        expectedRevision: before.revision,
        actions: [
          {
            action: 'update',
            elementRef: ref,
            elementType: 'RichTextBox',
            properties: { [field]: html },
          },
        ],
      });
      const after = await content(field);
      assert.equal(result.applied, true);
      assert.ok(
        result.revision > before.revision,
        `${name}/${field}: revision must advance`,
      );
      assert.equal(
        after.content,
        html,
        `${name}/${field}: content must survive teardown`,
      );
      assert.equal(
        await historyLength(),
        history + 1,
        'No stale-content undo entry',
      );
    }
    for (const [property, value] of [
      ['marginTop', 31],
      ['marginBottom', 27],
    ]) {
      const field = fields[0];
      const before = await content(field);
      const html = paragraph(`Mixed update ${property}`);
      await call('edit_elements', {
        ...args,
        expectedRevision: before.revision,
        actions: [
          {
            action: 'update',
            elementRef: ref,
            elementType: 'RichTextBox',
            properties: { [field]: html, [property]: value },
          },
        ],
      });
      assert.equal((await content(field)).content, html);
      const read = await call('get_element', {
        ...args,
        elementRef: ref,
        properties: [property],
      });
      assert.equal(read.elements[0].properties[property], value);
    }
    // History mutations plus keyed remount exercise the same lifecycle as app Undo/Redo.
    const field = fields[0];
    const latest = (await content(field)).content;
    await evaluate(
      `(() => {const w=${workspace};w.commandService.undo();w.score.staff.elements.find(e=>e.elementType==='RichTextBox').keyHelper++;})()`,
    );
    assert.equal(
      (await content(field)).content,
      paragraph('Mixed update marginTop'),
    );
    await evaluate(
      `(() => {const w=${workspace};w.commandService.redo();w.score.staff.elements.find(e=>e.elementType==='RichTextBox').keyHelper++;})()`,
    );
    assert.equal((await content(field)).content, latest);

    if (name === 'ordinary') {
      const id = await evaluate(
        `${workspace}.score.staff.elements.find(e=>e.elementType==='RichTextBox').id`,
      );
      const selector = `#element-${id} .ck-content`;
      await typeInReadyEditor(selector, latest, 'USER_PENDING');
      const pendingModel = await evaluate(
        `${workspace}.score.staff.elements.find(e=>e.elementType==='RichTextBox').content`,
      );
      assert.ok(
        !pendingModel.includes('USER_PENDING'),
        'User edit must still be pending before remount',
      );
      await evaluate(
        `${workspace}.score.staff.elements.find(e=>e.elementType==='RichTextBox').keyHelper++`,
      );
      const afterTeardown = (await content(field)).content;
      assert.ok(
        afterTeardown.includes('USER_PENDING'),
        'Teardown must preserve genuine pending typing',
      );
      await typeInReadyEditor(selector, afterTeardown, 'USER_BLUR');
      await evaluate('document.activeElement.blur()');
      // CKEditor's focus tracker reports blur asynchronously.
      await eventually(async () =>
        assert.ok(
          (await content(field)).content.includes('USER_BLUR'),
          'Blur must preserve genuine typing',
        ),
      );

      const beforeTyping = await content(field);
      const beforeHeight = await evaluate(
        `${workspace}.score.staff.elements.find(e=>e.id===${id}).height`,
      );
      const beforeHistory = await historyLength();
      await typeInReadyEditor(
        selector,
        beforeTyping.content,
        'Long editing paragraph with words that wrap. '.repeat(50),
      );
      await eventually(async () => {
        assert.ok(
          (await evaluate(
            `${workspace}.score.staff.elements.find(e=>e.id===${id}).height`,
          )) > beforeHeight,
          'Pending typing must grow the layout height',
        );
      });
      const grownHeight = await evaluate(
        `${workspace}.score.staff.elements.find(e=>e.id===${id}).height`,
      );
      await evaluate(`(() => {
        const editor=document.querySelector(${JSON.stringify(selector)}).ckeditorInstance;
        editor.execute('selectAll');
        editor.execute('delete');
      })()`);
      await eventually(async () => {
        const state = await evaluate(`(() => {
          const node=document.querySelector(${JSON.stringify(selector)});
          const w=${workspace}, element=w.score.staff.elements.find(e=>e.id===${id});
          const zoom=Number(getComputedStyle(node).getPropertyValue('--zoom'));
          return {
            focused:node.ckeditorInstance.ui.focusTracker.isFocused,
            content:node.ckeditorInstance.getData(),
            height:element.height,
            naturalHeight:node.getBoundingClientRect().height/zoom,
            revision:w.contentRevision,
          };
        })()`);
        assert.equal(state.focused, true);
        assert.equal(state.content, '');
        assert.ok(state.height < grownHeight);
        assert.ok(Math.abs(state.height - state.naturalHeight) < 0.01);
        assert.equal(state.revision, beforeTyping.revision);
        assert.equal(await historyLength(), beforeHistory);
      });
    }
    if (name === 'multipanel') {
      await checkPanelPlacement(args, ref);
    }
    if (name === 'scrollable') {
      const before = await content(field);
      await call('edit_elements', {
        ...args,
        expectedRevision: before.revision,
        actions: [
          {
            action: 'update',
            elementRef: ref,
            elementType: 'RichTextBox',
            properties: {
              content: paragraph('Wrapping content here. '.repeat(250).trim()),
            },
          },
        ],
      });
      await eventually(async () => {
        const geometry = await evaluate(`(() => {
          const w=${workspace};
          const element=w.score.staff.elements.find(e=>e.elementType==='RichTextBox');
          const node=document.querySelector('#element-'+element.id+' .ck-content');
          return {
            height:element.height,
            renderedHeight:node.getBoundingClientRect().height/w.zoom,
            overflowing:node.scrollHeight>node.clientHeight,
            footnotes:w.score.footnotes.length,
          };
        })()`);
        assert.equal(geometry.footnotes, 0);
        assert.equal(geometry.overflowing, true);
        assert.ok(
          Math.abs(geometry.height - geometry.renderedHeight) < 0.01,
          'Scrollable layout height must match its clipped rendering after settlement',
        );
      });
    }
    const expected = await content(field);
    const filePath = path.join(directory, `${name}.byzx`);
    await call('save_document', {
      ...args,
      expectedRevision: expected.revision,
      filePath,
    });
    const saved = JSON.parse(await readFile(filePath, 'utf8'));
    assert.equal(
      saved.staff.elements.find((e) => e.elementType === 'RichTextBox')[field],
      expected.content,
    );
    const summary = await call('get_document_properties', args);
    await call('close_document', {
      ...args,
      expectedRevision: summary.revision,
    });
  }
  const related = await call('create_document', {
    title: 'Related rich-text surfaces',
  });
  const relatedArgs = { documentId: related.documentId };
  let revision = related.revision;
  for (const kind of ['headers', 'footers']) {
    const collection = { kind, variant: 'default' };
    const existing = await call('get_elements', { ...relatedArgs, collection });
    const enabled = await call('update_header_footer_settings', {
      ...relatedArgs,
      expectedRevision: existing.revision,
      changes: { [kind === 'headers' ? 'showHeader' : 'showFooter']: true },
    });
    const replaced = await call('edit_elements', {
      ...relatedArgs,
      expectedRevision: enabled.revision,
      actions: [
        {
          action: 'replace',
          elementRef: existing.elements[0].elementRef,
          element: {
            elementType: 'RichTextBox',
            properties: { content: paragraph(`Original ${kind}`) },
          },
        },
      ],
    });
    const ref = replaced.created[0].elementRef;
    const html = paragraph(`Updated ${kind}`);
    const updated = await call('edit_elements', {
      ...relatedArgs,
      expectedRevision: replaced.revision,
      actions: [
        {
          action: 'update',
          elementRef: ref,
          elementType: 'RichTextBox',
          properties: { content: html },
        },
      ],
    });
    assert.ok(updated.revision > replaced.revision);
    const read = await call('get_element_content', {
      ...relatedArgs,
      elementRef: ref,
      property: 'content',
    });
    assert.equal(read.content, html);
    revision = read.revision;
  }
  const inserted = await call('edit_elements', {
    ...relatedArgs,
    expectedRevision: revision,
    actions: [
      {
        action: 'insert',
        elements: [{ clientId: 'note', elementType: 'Note' }],
      },
      {
        action: 'insert',
        collection: {
          kind: 'children',
          parentRef: '@note',
          collection: 'annotations',
        },
        elements: [
          {
            clientId: 'annotation',
            elementType: 'Annotation',
            properties: { text: paragraph('Original annotation') },
          },
        ],
      },
    ],
  });
  const noteRef = inserted.created.find(
    (e) => e.clientId === 'note',
  ).elementRef;
  const annotationRef = inserted.created.find(
    (e) => e.clientId === 'annotation',
  ).elementRef;
  const annotationHtml = paragraph('Updated annotation');
  const annotated = await call('edit_elements', {
    ...relatedArgs,
    expectedRevision: inserted.revision,
    actions: [
      {
        action: 'update',
        elementRef: annotationRef,
        elementType: 'Annotation',
        properties: { text: annotationHtml },
      },
      // Updating the note remounts its child annotation in the same transaction.
      {
        action: 'update',
        elementRef: noteRef,
        elementType: 'Note',
        properties: { lyrics: 'word' },
      },
    ],
  });
  assert.ok(annotated.revision > inserted.revision);
  assert.equal(
    (
      await call('get_element_content', {
        ...relatedArgs,
        elementRef: annotationRef,
        property: 'text',
      })
    ).content,
    annotationHtml,
  );
  // Changing contentLanguage remounts the inner editor while the annotation
  // component survives. Keep typing pending to exercise that handoff directly.
  const annotationSelector = '.annotation-container .ck-content';
  await click(annotationSelector, 2);
  await evaluate(
    `(() => { const editor = document.querySelector(${JSON.stringify(annotationSelector)}).ckeditorInstance; editor.model.change(writer => writer.setSelection(editor.model.document.getRoot(), 'end')); })()`,
  );
  await send('Input.insertText', { text: 'ANNOTATION_PENDING_LANGUAGE' });
  const annotationModel = `${workspace}.score.staff.elements.find(e=>e.elementType==='Note').annotations[0]`;
  assert.ok(
    !(await evaluate(`${annotationModel}.text`)).includes(
      'ANNOTATION_PENDING_LANGUAGE',
    ),
  );
  await evaluate(
    `void (window._annotationBeforeLanguage = document.querySelector(${JSON.stringify(annotationSelector)}))`,
  );
  await evaluate(
    `Object.assign(${annotationModel}, {languageCode:'el', textDirection:'ltr'}); void 0`,
  );
  await eventually(async () => {
    assert.ok(
      await evaluate(
        `document.querySelector(${JSON.stringify(annotationSelector)})?.textContent.includes('ANNOTATION_PENDING_LANGUAGE')`,
      ),
      'Language remount must retain pending annotation typing',
    );
  });
  const annotationAfterLanguage = await call('get_element_content', {
    ...relatedArgs,
    elementRef: annotationRef,
    property: 'text',
  });
  assert.ok(
    annotationAfterLanguage.content.includes('ANNOTATION_PENDING_LANGUAGE'),
  );
  assert.equal(await evaluate(`${annotationModel}.languageCode`), 'el');
  assert.equal(
    await evaluate('window._annotationBeforeLanguage.isConnected'),
    false,
    'The language change must actually remount the editor',
  );

  await click(annotationSelector, 2);
  await evaluate(
    `(() => { const editor = document.querySelector(${JSON.stringify(annotationSelector)}).ckeditorInstance; editor.model.change(writer => writer.setSelection(editor.model.document.getRoot(), 'end')); })()`,
  );
  await send('Input.insertText', { text: 'ANNOTATION_PENDING_DROPDOWN' });
  assert.ok(
    !(await evaluate(`${annotationModel}.text`)).includes(
      'ANNOTATION_PENDING_DROPDOWN',
    ),
  );
  await evaluate(
    `(() => { const editor = document.querySelector(${JSON.stringify(annotationSelector)}).ckeditorInstance; editor.model.change(writer => writer.setSelection(editor.model.document.getRoot(), 'in')); })()`,
  );
  await click('#properties-annotation-language');
  const optionPoint = await eventually(async () => {
    const point = await evaluate(`(() => {
      const node = Array.from(document.querySelectorAll('[role="option"]')).find(node=>node.textContent.startsWith('Rom'));
      if (node == null) return null;
      node.scrollIntoView({block:'center'});
      const r = node.getBoundingClientRect();
      return r.width > 0 && r.height > 0 ? {x:r.x+r.width/2,y:r.y+r.height/2} : null;
    })()`);
    assert.ok(
      point,
      'Romanian must be offered in the annotation language dropdown',
    );
    return point;
  });
  await clickAt(optionPoint);
  await evaluate(
    'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))',
  );
  await evaluate('document.activeElement.blur()');
  await eventually(async () => {
    assert.equal(await evaluate(`${annotationModel}.languageCode`), 'ro');
    assert.ok(
      await evaluate(
        `document.querySelector(${JSON.stringify(annotationSelector)})?.textContent.includes('ANNOTATION_PENDING_DROPDOWN')`,
      ),
    );
  });
  const finalAnnotation = await call('get_element_content', {
    ...relatedArgs,
    elementRef: annotationRef,
    property: 'text',
  });
  assert.ok(finalAnnotation.content.includes('ANNOTATION_PENDING_LANGUAGE'));
  assert.ok(finalAnnotation.content.includes('ANNOTATION_PENDING_DROPDOWN'));

  const modeKeyPayload = encodeURIComponent(
    JSON.stringify({ version: 1, attributes: { mode: 1 } }),
  );
  const modeKeyHtml =
    `<p>Before <span class="neanes-ck-mode-key" data-neanes-mode-key="${modeKeyPayload}"` +
    ' data-neanes-initial-martyria-style="{}"></span>after</p>';
  const annotationUpcast = await evaluate(`(() => {
    const editor = document.querySelector(${JSON.stringify(annotationSelector)}).ckeditorInstance;
    const view = editor.data.processor.toView(${JSON.stringify(modeKeyHtml)});
    return {
      hasInsertCommand: !!editor.commands.get('insertModeKey'),
      html: editor.data.stringify(editor.data.toModel(view)),
    };
  })()`);
  assert.equal(annotationUpcast.hasInsertCommand, false);
  assert.match(annotationUpcast.html, /Before after/);
  assert.doesNotMatch(
    annotationUpcast.html,
    /neanes-(?:ck-mode-key|mode-key|initial-martyria-style)/,
  );

  await call('close_document', {
    ...relatedArgs,
    expectedRevision: finalAnnotation.revision,
    discardUnsavedChanges: true,
  });
  console.log(
    'Rich-text update smoke passed: content and mixed updates, all panels, Undo/Redo, pending typing, blur, saved HTML, headers/footers, and annotations.',
  );
} catch (error) {
  console.error(app.log());
  throw error;
} finally {
  try {
    await client?.close();
  } finally {
    await app.close();
  }
}
