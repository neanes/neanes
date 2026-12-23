import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { constants, lstatSync, mkdirSync, openSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

import { app, BrowserWindow } from 'electron';

const root = process.env.NEANES_SAVE_SMOKE_ROOT;
const output = process.env.NEANES_SAVE_SMOKE_OUTPUT;
const profile = process.env.NEANES_DEV_USER_DATA_DIR;
const fifoPaths = new Set();
function createFifo(filePath) {
  execFileSync('mkfifo', [filePath]);
  fifoPaths.add(filePath);
}
mkdirSync(profile, { recursive: true });
app.setPath('userData', profile);
app.setPath('sessionData', profile);
// Load CommonJS main synchronously so it installs its app-ready listener in time.
const loadApplication = createRequire(import.meta.url);
loadApplication(path.join(root, 'dist-electron/main/index.js'));

async function waitFor(description, check, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const result = await check();
    if (result) {
      return result;
    }
    assert.ok(Date.now() < deadline, `Timed out: ${description}`);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

async function checkBackgroundTabSave(evaluate) {
  // A paragraph style change leaves rich-text box heights pending. Switching
  // tabs cancels the measurement; saving the background tab (as on close or
  // quit) must still write it with its last measured heights.
  const scorePath = path.join(output, 'background-tab.byzx');
  const result = await evaluate(`
    (async () => {
      const editor = window.__saveSmoke;
      editor.onFileMenuNewScore();
      const background = editor.selectedWorkspace;
      background.filePath = ${JSON.stringify(scorePath)};
      editor.onFileMenuInsertRichTextBox();
      editor.updateParagraphStyles(
        background.score.paragraphStyles.map((style) => {
          const clone = style.clone();
          if (clone.id === 'default-text') {
            clone.overrides = { ...clone.overrides, fontSize: 40 };
          }
          return clone;
        }),
      );
      const pendingBeforeSwitch =
        editor.pendingRichTextBoxRecalculations.has(background);
      editor.onFileMenuNewScore();
      const switched = editor.selectedWorkspace.id !== background.id;
      const pendingAfterSwitch =
        editor.pendingRichTextBoxRecalculations.has(background);
      const saveResult = await editor.saveWorkspace(background);
      return {
        pendingBeforeSwitch,
        switched,
        pendingAfterSwitch,
        success: saveResult.success,
        dirty: background.hasUnsavedChanges,
      };
    })()
  `);
  assert.deepEqual(result, {
    pendingBeforeSwitch: true,
    switched: true,
    pendingAfterSwitch: true,
    success: true,
    dirty: false,
  });
  const saved = JSON.parse(await readFile(scorePath, 'utf8'));
  assert.ok(
    saved.staff.elements.some(
      (element) => element.elementType === 'RichTextBox',
    ),
  );
  console.log(
    'PASS: a background tab with pending rich-text measurement saves with its last heights',
  );
}

async function checkMeasurementFailureSave(evaluate) {
  // A failed rich-text height measurement must not block saving the selected
  // tab: the save writes the last measured heights.
  const scorePath = path.join(output, 'measurement-failure.byzx');
  const result = await evaluate(`
    (async () => {
      const editor = window.__saveSmoke;
      editor.onFileMenuNewScore();
      const workspace = editor.selectedWorkspace;
      workspace.filePath = ${JSON.stringify(scorePath)};
      editor.onFileMenuInsertRichTextBox();
      // Let the new box's editor start, and save its initial content first.
      for (let attempt = 0; ; attempt++) {
        const box = document.querySelector('.rich-text-box-container.selected');
        if (box?.__vueParentComponent.setupState.getEditorInstance()?.state === 'ready') {
          break;
        }
        if (attempt > 200) {
          throw new Error('Rich-text editor did not start');
        }
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      await editor.saveWorkspace(workspace);
      editor.updateParagraphStyles(
        workspace.score.paragraphStyles.map((style) => {
          const clone = style.clone();
          if (clone.id === 'default-text') {
            clone.overrides = { ...clone.overrides, fontSize: 36 };
          }
          return clone;
        }),
      );
      const pending = editor.pendingRichTextBoxRecalculations.has(workspace);
      const saving = editor.saveWorkspace(workspace);
      // The same path the measuring component reports a failure through.
      editor.richTextBoxMeasurement.fail(new Error('Measurement failed'));
      const saveResult = await saving;
      return {
        pending,
        success: saveResult.success,
        dirty: workspace.hasUnsavedChanges,
      };
    })()
  `);
  assert.deepEqual(result, { pending: true, success: true, dirty: false });
  const saved = JSON.parse(await readFile(scorePath, 'utf8'));
  assert.ok(
    saved.staff.elements.some(
      (element) => element.elementType === 'RichTextBox',
    ),
  );
  console.log(
    'PASS: a failed rich-text measurement does not block saving; the save keeps the last heights',
  );
}

async function run() {
  await app.whenReady();
  const window = await waitFor(
    'editor window',
    () => BrowserWindow.getAllWindows()[0],
  );
  const evaluate = async (source) => {
    const result = await window.webContents.executeJavaScript(
      `
      (async () => {
        try {
          return { value: await eval(${JSON.stringify(source)}) };
        } catch (error) {
          return { error: error.stack ?? String(error) };
        }
      })()
    `,
      true,
    );
    assert.ok(!result.error, `${result.error}\nRenderer operation:\n${source}`);
    return result.value;
  };
  try {
    await waitFor(
      'interactive editor initialization',
      async () => {
        if (window.webContents.isLoading()) {
          return false;
        }
        return evaluate(
          `Boolean(document.querySelector('.editor')?.__vueParentComponent?.setupState?.isLoading === false)`,
        );
      },
      // Cold macOS CI runners can take well over 30 s to start the editor.
      90_000,
    );
  } catch (error) {
    const loading = window.webContents.isLoading();
    console.error(`Editor startup: page loading: ${loading}`);
    if (!loading) {
      const state = await evaluate(`({
        url: location.href,
        readyState: document.readyState,
        visibilityState: document.visibilityState,
        fontStatus: document.fonts.status,
        editorMounted: Boolean(document.querySelector('.editor')),
        editorLoading: document.querySelector('.editor')?.__vueParentComponent?.setupState?.isLoading ?? null
      })`);
      console.error(`Editor startup state: ${JSON.stringify(state)}`);
    }
    throw error;
  }
  await evaluate(
    `window.__saveSmoke = document.querySelector('.editor').__vueParentComponent.setupState; true`,
  );
  assert.equal(
    await evaluate(`typeof window.__saveSmoke.saveWorkspace`),
    'function',
  );
  window.show();
  window.focus();

  const scorePath = path.join(output, 'score.byzx');
  await evaluate(`
    window.__saveSmoke.selectedWorkspace.filePath = ${JSON.stringify(scorePath)};
    window.__saveSmoke.onFileMenuInsertRichTextBox();
    true;
  `);
  const findRichEditor = () =>
    waitFor('live CKEditor', () =>
      evaluate(`
    (() => {
      const element = document.querySelector('.rich-text-box-container.selected');
      window.__saveSmokeCk = element?.__vueParentComponent.setupState.getEditorInstance();
      return window.__saveSmokeCk?.state === 'ready';
    })()
  `),
    );
  await findRichEditor();
  const typeText = async (text) => {
    // Undo/redo can remount the rendered box and replace its CKEditor instance.
    await findRichEditor();
    await evaluate(`
      (() => {
        const editor = window.__saveSmokeCk;
        editor.model.change(writer => writer.setSelection(editor.model.document.getRoot().getChild(0), 'end'));
        editor.editing.view.focus();
      })();
    `);
    await window.webContents.insertText(text);
    await waitFor('typed rich text', () =>
      evaluate(
        `window.__saveSmokeCk.getData().includes(${JSON.stringify(text)})`,
      ),
    );
  };
  const save = () =>
    evaluate(
      `window.__saveSmoke.saveWorkspace(window.__saveSmoke.selectedWorkspace)`,
    );
  const beginSave = async () => {
    await evaluate(`
      window.__saveSmokeSettled = false;
      window.__saveSmokePending = window.__saveSmoke.saveWorkspace(window.__saveSmoke.selectedWorkspace);
      window.__saveSmokePending.then(() => window.__saveSmokeSettled = true, () => window.__saveSmokeSettled = true);
      true;
    `);
  };
  const endSave = () => evaluate(`window.__saveSmokePending`);
  const dirty = () =>
    evaluate(`window.__saveSmoke.selectedWorkspace.hasUnsavedChanges`);
  const revision = () =>
    evaluate(`window.__saveSmoke.selectedWorkspace.contentRevision`);
  const setPath = (filePath) =>
    evaluate(
      `window.__saveSmoke.selectedWorkspace.filePath = ${JSON.stringify(filePath)}; true`,
    );
  const workspaceId = await evaluate(`window.__saveSmoke.selectedWorkspace.id`);
  const recoveryPath = path.join(profile, 'recovery', `${workspaceId}.json`);
  const readRecoveryScore = async () =>
    JSON.parse(JSON.parse(await readFile(recoveryPath, 'utf8')).envelope.score);
  const assertScoreContains = (score, text) =>
    assert.ok(JSON.stringify(score.staff.elements).includes(text));
  const holdRecoveryCleanup = async () => {
    await evaluate(`
      window.__saveSmoke.prepareWorkspaceForSerialization(window.__saveSmoke.selectedWorkspace);
      window.__saveSmoke.clearRecoverySnapshotTimer(window.__saveSmoke.selectedWorkspace.id);
      window.__saveSmoke.persistRecoverySnapshot(window.__saveSmoke.selectedWorkspace);
    `);
    const envelope = await readFile(recoveryPath, 'utf8');
    await rm(recoveryPath);
    createFifo(recoveryPath);
    await evaluate(`
      window.__saveSmoke.clearRecoverySnapshotTimer(window.__saveSmoke.selectedWorkspace.id);
      window.__saveSmokeRecovery = window.__saveSmoke.persistRecoverySnapshot(window.__saveSmoke.selectedWorkspace);
      true;
    `);
    await beginSave();
    await waitFor(
      'score written while recovery cleanup is pending',
      async () => !(await dirty()),
    );
    assert.equal(await evaluate(`window.__saveSmokeSettled`), false);
    return async () => {
      await writeFile(recoveryPath, envelope);
      await evaluate(`window.__saveSmokeRecovery`);
      return endSave();
    };
  };

  await typeText('Saved content');
  let result = await save();
  assert.equal(result.success, true);
  assert.equal(result.savedContentUnchanged, true);
  assert.equal(await dirty(), false);
  assertScoreContains(
    JSON.parse(await readFile(scorePath, 'utf8')),
    'Saved content',
  );
  await assert.rejects(readFile(recoveryPath), { code: 'ENOENT' });
  const cleanRevision = await revision();
  result = await save();
  assert.equal(result.savedContentUnchanged, true);
  assert.equal(await revision(), cleanRevision);
  console.log(
    'PASS: buffered CKEditor text is saved; repeated unchanged saves stay clean',
  );

  if (process.env.NEANES_SAVE_SMOKE_BASIC === '1') {
    await evaluate(
      `window.__saveSmoke.updateDocumentProperties({title: 'Basic save edit', author: ''}); true`,
    );
    assert.equal(await dirty(), true);
    const afterEdit = await revision();
    await evaluate(`window.__saveSmoke.onFileMenuUndo()`);
    assert.equal(await revision(), afterEdit + 1);
    assert.equal(await dirty(), false);
    await evaluate(`window.__saveSmoke.onFileMenuRedo()`);
    assert.equal(await revision(), afterEdit + 2);
    assert.equal(await dirty(), true);
    console.log(
      'PASS: undo restores the saved state; redo makes it dirty again',
    );

    await setPath(output);
    console.log('Checking intentional directory write failure:');
    result = await save();
    assert.equal(result.success, false);
    assert.equal(await dirty(), true);
    await setPath(scorePath);
    result = await save();
    assert.equal(result.success, true);
    assert.equal(result.savedContentUnchanged, true);
    assert.equal(await dirty(), false);
    const data = await readFile(scorePath, 'utf8');
    assert.equal(JSON.parse(data).documentProperties.title, 'Basic save edit');
    assertScoreContains(JSON.parse(data), 'Saved content');
    await assert.rejects(readFile(recoveryPath), { code: 'ENOENT' });
    console.log(
      'PASS: real write failure preserves dirty content; retry saves it',
    );

    const reopened = await evaluate(`
      (async () => {
        const editor = window.__saveSmoke;
        const previous = editor.selectedWorkspace;
        editor.onFileMenuNewScore();
        if (!await editor.closeWorkspace(previous)) {
          throw new Error('Clean saved document did not close');
        }
        editor.openScore({success: true, filePath: ${JSON.stringify(scorePath)}, data: ${JSON.stringify(data)}});
        const current = editor.selectedWorkspace;
        return {
          differentWorkspace: current.id !== previous.id,
          filePath: current.filePath,
          dirty: current.hasUnsavedChanges,
          title: current.score.documentProperties.title,
          content: current.score.staff.elements.find(element => element.elementType === 'RichTextBox').content,
        };
      })()
    `);
    assert.equal(reopened.differentWorkspace, true);
    assert.equal(reopened.filePath, scorePath);
    assert.equal(reopened.dirty, false);
    assert.equal(reopened.title, 'Basic save edit');
    assert.ok(reopened.content.includes('Saved content'));
    console.log(
      'PASS: saved score reopens in a fresh workspace with clean content',
    );

    await evaluate(`window.__saveSmoke.updateLyricsLocked(true)`);
    assert.equal((await save()).success, true);
    const reopenedId = await evaluate(
      `window.__saveSmoke.selectedWorkspace.id`,
    );
    const reopenedRecovery = path.join(
      profile,
      'recovery',
      `${reopenedId}.json`,
    );
    const beforeOverflowLyrics = await revision();
    await evaluate(`
      const editor = window.__saveSmoke;
      editor.updateStaffLyrics('Unassigned lyric');
      editor.onFileMenuUndo();
    `);
    assert.equal(await revision(), beforeOverflowLyrics + 1);
    await waitFor(
      'recovery of unassigned lyrics after unavailable undo',
      async () => {
        const data = await readFile(reopenedRecovery, 'utf8').catch((error) => {
          if (error.code === 'ENOENT') {
            return null;
          }
          throw error;
        });
        return (
          data !== null &&
          JSON.parse(JSON.parse(data).envelope.score).staff.lyrics.text ===
            'Unassigned lyric'
        );
      },
    );
    console.log(
      'PASS: unassigned locked lyrics reach recovery without undo history',
    );

    await evaluate(`
      const editor = window.__saveSmoke;
      editor.addQuantitativeNeume('Ison');
    `);
    await waitFor('new note mounted', () =>
      evaluate(
        `Boolean(document.getElementById('element-' + window.__saveSmoke.selectedElement.id))`,
      ),
    );
    const sameNote = await evaluate(`
      (async () => {
        const editor = window.__saveSmoke;
        const note = editor.selectedElement;
        const id = 'element-' + note.id;
        const renderedNote = document.getElementById(id);
        editor.updateNoteAndSave(note, { acceptsLyrics: note.acceptsLyrics });
        await new Promise(requestAnimationFrame);
        return document.getElementById(id) === renderedNote;
      })()
    `);
    assert.equal(sameNote, true);
    console.log('PASS: a no-op note update keeps the rendered note mounted');

    await checkBackgroundTabSave(evaluate);
    await checkMeasurementFailureSave(evaluate);

    await writeFile(
      path.join(output, 'editor.png'),
      (await window.webContents.capturePage()).toPNG(),
    );
    console.log(
      'Basic saving smoke passed; FIFO race checks are not included.',
    );
    return;
  }

  // A real FIFO holds the application's file write until a reader is attached.
  // Its payload is captured before the user types; no IPC or filesystem method
  // is replaced to control the timing.
  const writeGate = path.join(output, 'pending-write.byzx');
  createFifo(writeGate);
  await setPath(writeGate);
  await beginSave();
  await typeText(' EDIT DURING WRITE');
  assert.equal(await evaluate(`window.__saveSmokeSettled`), false);
  assert.equal(
    await evaluate(
      `window.__saveSmoke.selectedRichTextBoxElement.content.includes('EDIT DURING WRITE')`,
    ),
    false,
  );
  const written = JSON.parse(await readFile(writeGate, 'utf8'));
  assert.equal(JSON.stringify(written).includes('EDIT DURING WRITE'), false);
  result = await endSave();
  assert.equal(result.success, true);
  assert.equal(result.savedContentUnchanged, false);
  assert.equal(await dirty(), true);
  assertScoreContains(await readRecoveryScore(), 'EDIT DURING WRITE');
  await evaluate(`window.__saveSmoke.onFileMenuUndo()`);
  assert.equal(await dirty(), false);
  await evaluate(`window.__saveSmoke.onFileMenuRedo()`);
  assert.equal(await dirty(), true);
  await rm(writeGate);
  await setPath(scorePath);
  assert.equal((await save()).savedContentUnchanged, true);
  console.log(
    'PASS: real CKEditor input during file I/O remains recoverable; undo after completion returns to clean',
  );

  const undoGate = path.join(output, 'undo-during-save.byzx');
  createFifo(undoGate);
  await setPath(undoGate);
  const beforeUndoSave = await revision();
  await beginSave();
  await evaluate(`
    window.__saveSmoke.updateDocumentProperties({title: 'Temporary edit during saving', author: ''});
    window.__saveSmoke.onFileMenuUndo();
  `);
  assert.equal(await revision(), beforeUndoSave + 2);
  assert.equal(await dirty(), false);
  await readFile(undoGate);
  result = await endSave();
  assert.equal(result.success, true);
  assert.equal(result.savedContentUnchanged, true);
  assert.equal(await dirty(), false);
  await rm(undoGate);
  await setPath(scorePath);
  console.log(
    'PASS: editing and undoing during file I/O finishes clean while revisions keep increasing',
  );

  await evaluate(
    `window.__saveSmoke.updateDocumentProperties({title: 'Written but undone', author: ''}); true`,
  );
  createFifo(undoGate);
  await setPath(undoGate);
  await beginSave();
  await evaluate(`window.__saveSmoke.onFileMenuUndo()`);
  const undoneWrite = JSON.parse(await readFile(undoGate, 'utf8'));
  assert.equal(undoneWrite.documentProperties.title, 'Written but undone');
  result = await endSave();
  assert.equal(result.success, true);
  assert.equal(result.savedContentUnchanged, false);
  assert.equal(await dirty(), true);
  await evaluate(`window.__saveSmoke.onFileMenuRedo()`);
  assert.equal(await dirty(), false);
  await rm(undoGate);
  await setPath(scorePath);
  assert.equal((await save()).savedContentUnchanged, true);
  console.log(
    'PASS: undo during saving leaves the older editor content dirty; redo restores the written state as clean',
  );

  const queueGate = path.join(output, 'queued-save.byzx');
  createFifo(queueGate);
  await setPath(queueGate);
  await beginSave();
  await typeText(' QUEUED EDIT');
  await setPath(scorePath);
  await evaluate(`
    window.__saveSmokeSecond = window.__saveSmoke.saveWorkspace(window.__saveSmoke.selectedWorkspace);
    true;
  `);
  assert.equal(
    JSON.stringify(JSON.parse(await readFile(scorePath, 'utf8'))).includes(
      'QUEUED EDIT',
    ),
    false,
  );
  await readFile(queueGate);
  const queuedResults = await evaluate(
    `Promise.all([window.__saveSmokePending, window.__saveSmokeSecond])`,
  );
  assert.equal(queuedResults[0].success, true);
  assert.equal(queuedResults[0].savedContentUnchanged, false);
  assert.equal(queuedResults[1].success, true);
  assert.equal(queuedResults[1].savedContentUnchanged, true);
  assert.equal(await dirty(), false);
  assertScoreContains(
    JSON.parse(await readFile(scorePath, 'utf8')),
    'QUEUED EDIT',
  );
  await rm(queueGate);
  console.log(
    'PASS: overlapping saves run in order and the later save persists the latest editor input',
  );

  const heightGate = path.join(output, 'height-update.byzx');
  createFifo(heightGate);
  await setPath(heightGate);
  const beforeHeight = await revision();
  await beginSave();
  await evaluate(`
    window.__saveSmoke.updateRichTextBoxHeight(window.__saveSmoke.selectedRichTextBoxElement, window.__saveSmoke.selectedRichTextBoxElement.height + 1);
    true;
  `);
  await readFile(heightGate);
  result = await endSave();
  assert.equal(result.success, true);
  assert.equal(result.savedContentUnchanged, true);
  assert.equal(await dirty(), false);
  assert.equal(await revision(), beforeHeight);
  await rm(heightGate);
  await setPath(scorePath);
  console.log(
    'PASS: recalculated height during a save does not dirty content or advance its revision',
  );

  // Queue actual recovery work on a FIFO read of an existing recovery envelope.
  // The subsequent save can write its score, but its recovery cleanup must wait.
  await typeText(' Before cleanup');
  const releaseRecovery = await holdRecoveryCleanup();
  await typeText(' EDIT DURING CLEANUP');
  assert.equal(
    await evaluate(
      `window.__saveSmoke.selectedRichTextBoxElement.content.includes('EDIT DURING CLEANUP')`,
    ),
    false,
  );
  assert.equal(
    JSON.stringify(JSON.parse(await readFile(scorePath, 'utf8'))).includes(
      'EDIT DURING CLEANUP',
    ),
    false,
  );
  result = await releaseRecovery();
  assert.equal(result.success, true);
  assert.equal(result.savedContentUnchanged, false);
  assert.equal(await dirty(), true);
  assertScoreContains(await readRecoveryScore(), 'EDIT DURING CLEANUP');
  assert.equal((await save()).savedContentUnchanged, true);
  console.log(
    'PASS: real CKEditor input during recovery cleanup remains dirty and recovery is recreated',
  );

  await evaluate(
    `window.__saveSmoke.updateDocumentProperties({title: 'Saved during cleanup', author: ''}); true`,
  );
  const releaseUndoCleanup = await holdRecoveryCleanup();
  const beforeCleanupUndo = await revision();
  await evaluate(`
    window.__saveSmoke.updateDocumentProperties({title: 'Temporary cleanup edit', author: ''});
    window.__saveSmoke.onFileMenuUndo();
  `);
  assert.equal(await revision(), beforeCleanupUndo + 2);
  assert.equal(await dirty(), false);
  result = await releaseUndoCleanup();
  assert.equal(result.success, true);
  assert.equal(result.savedContentUnchanged, true);
  assert.equal(await dirty(), false);
  await assert.rejects(readFile(recoveryPath), { code: 'ENOENT' });
  console.log(
    'PASS: edit and undo during recovery cleanup returns to the saved state and stays clean',
  );

  await evaluate(
    `window.__saveSmoke.updateDocumentProperties({title: 'Saved history branch', author: ''}); true`,
  );
  assert.equal((await save()).savedContentUnchanged, true);
  // Menu history handlers await editor acknowledgement before replaying. Keep
  // each operation ordered before branching again or reading the dirty state.
  const branchTitle = await evaluate(`
    (async () => {
      await window.__saveSmoke.onFileMenuUndo();
      window.__saveSmoke.updateDocumentProperties({title: 'Replacement branch', author: ''});
      await window.__saveSmoke.onFileMenuUndo();
      await window.__saveSmoke.onFileMenuRedo();
      return window.__saveSmoke.selectedWorkspace.score.documentProperties.title;
    })()
  `);
  assert.equal(branchTitle, 'Replacement branch');
  assert.equal(await dirty(), true);
  assert.equal((await save()).savedContentUnchanged, true);
  console.log(
    'PASS: a new history branch cannot reuse the saved state identity at the same undo position',
  );

  const beforeLyrics = await revision();
  await evaluate(`
    window.__saveSmoke.updateLyricsLocked(true);
    window.__saveSmoke.updateStaffLyrics('Lyrics edited through the command service');
    true;
  `);
  assert.equal(await revision(), beforeLyrics + 2);
  assert.equal(await dirty(), true);
  assert.equal((await save()).savedContentUnchanged, true);
  const withLyrics = JSON.parse(await readFile(scorePath, 'utf8'));
  assert.equal(
    withLyrics.staff.lyrics.text,
    'Lyrics edited through the command service',
  );
  assert.equal(withLyrics.staff.lyrics.locked, true);
  console.log(
    'PASS: lyrics-manager edits advance content revisions and persist through the real save path',
  );

  await evaluate(
    `window.__saveSmoke.updateDocumentProperties({title: 'An undoable edit', author: ''}); true`,
  );
  const afterEdit = await revision();
  await evaluate(`window.__saveSmoke.onFileMenuUndo()`);
  assert.equal(await revision(), afterEdit + 1);
  assert.equal(await dirty(), false);
  await evaluate(`window.__saveSmoke.onFileMenuRedo()`);
  assert.equal(await revision(), afterEdit + 2);
  await setPath(output);
  console.log(
    'Checking intentional directory write failure (EISDIR is expected):',
  );
  result = await save();
  assert.equal(result.success, false);
  assert.equal(await dirty(), true);
  await setPath(scorePath);
  assert.equal((await save()).savedContentUnchanged, true);
  assert.equal(await dirty(), false);
  console.log(
    'PASS: editor undo/redo advance revisions; a real write failure preserves dirty content and retry succeeds',
  );

  const inserted = await evaluate(`
    (async () => {
      const editor = window.__saveSmoke;
      const {NoteElement} = await import('/src/models/Element.ts');
      const note = new NoteElement();
      editor.addScoreElement(note, 0);
      editor.selectedElement = note;
      const beforeAnnotation = editor.selectedWorkspace.contentRevision;
      editor.onFileMenuInsertAnnotation();
      const afterAnnotation = editor.selectedWorkspace.contentRevision;
      editor.onFileMenuInsertAlternateLine();
      return {
        annotationRevision: afterAnnotation - beforeAnnotation,
        alternateLineRevision: editor.selectedWorkspace.contentRevision - afterAnnotation,
        annotations: note.annotations.length,
        alternateLines: note.alternateLines.length,
      };
    })()
  `);
  assert.deepEqual(inserted, {
    annotationRevision: 1,
    alternateLineRevision: 1,
    annotations: 1,
    alternateLines: 1,
  });
  assert.equal(await dirty(), true);
  assert.equal((await save()).savedContentUnchanged, true);
  console.log(
    'PASS: annotation and alternate-line insertion advance revisions through noHistory commands',
  );

  const notationPath = path.join(output, 'notation-undo.byzx');
  await evaluate(`
    (async () => {
      const editor = window.__saveSmoke;
      editor.onFileMenuNewScore();
      const {NoteElement} = await import('/src/models/Element.ts');
      const {QuantitativeNeume, Fthora} = await import('/src/models/Neumes.ts');
      const note = new NoteElement();
      note.quantitativeNeume = QuantitativeNeume.OligonPlusKentemata;
      note.secondaryFthora = Fthora.SoftChromaticPa_TopSecondary;
      note.secondaryFthoraOffsetX = 3;
      editor.addScoreElement(note, 0);
      editor.selectedElement = note;
      editor.save();
      return true;
    })()
  `);
  await setPath(notationPath);
  assert.equal((await save()).savedContentUnchanged, true);
  const notationOnDisk = JSON.parse(
    await readFile(notationPath, 'utf8'),
  ).staff.elements.find((element) => element.elementType === 'Note');
  assert.equal(notationOnDisk.secondaryFthora, 'SoftChromaticPa_TopSecondary');
  await evaluate(`
    (async () => {
      const {QuantitativeNeume} = await import('/src/models/Neumes.ts');
      window.__saveSmoke.updateNoteAndSave(window.__saveSmoke.selectedElement, {quantitativeNeume: QuantitativeNeume.Ison});
      return true;
    })()
  `);
  assert.equal(
    await evaluate(`window.__saveSmoke.selectedElement.secondaryFthora`),
    null,
  );
  assert.equal(await dirty(), true);
  await evaluate(`window.__saveSmoke.onFileMenuUndo()`);
  const restoredNotation = await evaluate(`
    (async () => {
      const {SaveService} = await import('/src/services/SaveService.ts');
      return JSON.parse(JSON.stringify(SaveService.SaveScoreToJson(window.__saveSmoke.selectedWorkspace.score))).staff.elements.find(element => element.elementType === 'Note');
    })()
  `);
  assert.deepEqual(restoredNotation, notationOnDisk);
  assert.equal(await dirty(), false);
  await evaluate(`window.__saveSmoke.onFileMenuRedo()`);
  assert.equal(
    await evaluate(`window.__saveSmoke.selectedElement.secondaryFthora`),
    null,
  );
  assert.equal(await dirty(), true);
  await evaluate(`window.__saveSmoke.onFileMenuUndo()`);
  assert.equal(
    await evaluate(`window.__saveSmoke.selectedElement.secondaryFthora`),
    'SoftChromaticPa_TopSecondary',
  );
  assert.equal(await dirty(), false);
  console.log(
    'PASS: undo restores the complete persisted note, including setter-cleared secondary fthora, before reporting clean',
  );

  const carryPath = path.join(output, 'fthora-carry-undo.byzx');
  await evaluate(`
    (async () => {
      const editor = window.__saveSmoke;
      editor.onFileMenuNewScore();
      const {NoteElement} = await import('/src/models/Element.ts');
      const {QuantitativeNeume, Fthora} = await import('/src/models/Neumes.ts');
      const target = new NoteElement();
      target.quantitativeNeume = QuantitativeNeume.OligonPlusKentimaBelow;
      target.fthora = Fthora.DiatonicGa_Top;
      const source = new NoteElement();
      source.quantitativeNeume = QuantitativeNeume.Ison;
      source.fthora = Fthora.Enharmonic_Top;
      editor.addScoreElement(target, 0);
      editor.addScoreElement(source, 1);
      editor.save();
      if (source.fthora !== Fthora.Enharmonic_Top) throw new Error('Copy source fthora must be valid');
      editor.selectedElement = source;
      editor.onCopyScoreElements();
      editor.selectedElement = target;
      editor.updateEntryMode('Edit');
      return true;
    })()
  `);
  await setPath(carryPath);
  assert.equal((await save()).savedContentUnchanged, true);
  const carryOnDisk = JSON.parse(await readFile(carryPath, 'utf8'));
  const serializeCurrentScore = () =>
    evaluate(`
    (async () => {
      const {SaveService} = await import('/src/services/SaveService.ts');
      return JSON.parse(JSON.stringify(SaveService.SaveScoreToJson(window.__saveSmoke.selectedWorkspace.score)));
    })()
  `);
  await evaluate(`window.__saveSmoke.onPasteScoreElements(true); true`);
  assert.equal(
    await evaluate(`window.__saveSmoke.selectedElement.fthoraCarry`),
    'Enharmonic_Top',
  );
  assert.equal(await dirty(), true);
  const pastedCarryScore = await serializeCurrentScore();
  await evaluate(`window.__saveSmoke.onFileMenuUndo()`);
  assert.deepEqual(await serializeCurrentScore(), carryOnDisk);
  assert.equal(
    await evaluate(`window.__saveSmoke.selectedElement.fthoraCarry`),
    null,
  );
  assert.equal(await dirty(), false);
  await evaluate(`window.__saveSmoke.onFileMenuRedo()`);
  assert.deepEqual(await serializeCurrentScore(), pastedCarryScore);
  assert.equal(
    await evaluate(`window.__saveSmoke.selectedElement.fthoraCarry`),
    'Enharmonic_Top',
  );
  assert.equal(await dirty(), true);
  await evaluate(`window.__saveSmoke.onFileMenuUndo()`);
  assert.deepEqual(await serializeCurrentScore(), carryOnDisk);
  assert.equal(await dirty(), false);
  console.log(
    'PASS: Edit-mode paste/undo restores saved notation and layout-generated fthora carries; redo is stable',
  );

  const downstreamPath = path.join(output, 'downstream-fthora-undo.byzx');
  await evaluate(`
    (async () => {
      const editor = window.__saveSmoke;
      editor.onFileMenuNewScore();
      const {NoteElement} = await import('/src/models/Element.ts');
      const {QuantitativeNeume, Fthora} = await import('/src/models/Neumes.ts');
      const upstream = new NoteElement();
      upstream.quantitativeNeume = QuantitativeNeume.Apostrophos;
      const downstream = new NoteElement();
      downstream.quantitativeNeume = QuantitativeNeume.OligonPlusKentemata;
      downstream.fthora = Fthora.Kliton_Bottom;
      downstream.secondaryFthora = Fthora.GeneralFlat_TopSecondary;
      editor.addScoreElement(upstream, 0);
      editor.addScoreElement(downstream, 1);
      editor.selectedElement = upstream;
      editor.save();
      editor.save();
      return true;
    })()
  `);
  await setPath(downstreamPath);
  assert.equal((await save()).savedContentUnchanged, true);
  const downstreamOnDisk = JSON.parse(await readFile(downstreamPath, 'utf8'));
  const savedDownstreamNotes = downstreamOnDisk.staff.elements.filter(
    (element) => element.elementType === 'Note',
  );
  assert.equal(savedDownstreamNotes[1].secondaryFthora, undefined);
  await evaluate(`
    (async () => {
      const {QuantitativeNeume} = await import('/src/models/Neumes.ts');
      window.__saveSmoke.updateNoteAndSave(window.__saveSmoke.selectedElement, {
        quantitativeNeume: QuantitativeNeume.OligonPlusKentemata,
      });
      return true;
    })()
  `);
  const editedDownstreamScore = await serializeCurrentScore();
  const editedDownstreamNotes = editedDownstreamScore.staff.elements.filter(
    (element) => element.elementType === 'Note',
  );
  assert.equal(editedDownstreamNotes[1].fthora, 'Kliton_Bottom');
  assert.equal(
    editedDownstreamNotes[1].secondaryFthora,
    'GeneralFlat_TopSecondary',
  );
  await evaluate(`window.__saveSmoke.onFileMenuUndo()`);
  assert.deepEqual(await serializeCurrentScore(), downstreamOnDisk);
  assert.equal(await dirty(), false);
  await evaluate(`window.__saveSmoke.save(); true`);
  assert.deepEqual(await serializeCurrentScore(), downstreamOnDisk);
  await evaluate(`window.__saveSmoke.onFileMenuRedo()`);
  assert.deepEqual(await serializeCurrentScore(), editedDownstreamScore);
  assert.equal(await dirty(), true);
  await evaluate(`window.__saveSmoke.save(); true`);
  assert.deepEqual(await serializeCurrentScore(), editedDownstreamScore);
  await evaluate(`window.__saveSmoke.onFileMenuUndo()`);
  assert.deepEqual(await serializeCurrentScore(), downstreamOnDisk);
  assert.equal(await dirty(), false);
  console.log(
    'PASS: undoing an upstream pitch edit restores saved downstream fthoras; repeated layout and redo are stable',
  );

  const martyriaPath = path.join(output, 'martyria-auto-undo.byzx');
  await evaluate(`
    (async () => {
      const editor = window.__saveSmoke;
      editor.onFileMenuNewScore();
      const {MartyriaElement} = await import('/src/models/Element.ts');
      const {Note} = await import('/src/models/Neumes.ts');
      const {Scale} = await import('/src/models/Scales.ts');
      const martyria = new MartyriaElement();
      martyria.auto = false;
      martyria.note = Note.Ga;
      martyria.scale = Scale.HardChromatic;
      editor.addScoreElement(martyria, 0);
      editor.selectedElement = martyria;
      editor.save();
      return true;
    })()
  `);
  await setPath(martyriaPath);
  assert.equal((await save()).savedContentUnchanged, true);
  const martyriaOnDisk = JSON.parse(await readFile(martyriaPath, 'utf8'));
  const savedMartyria = martyriaOnDisk.staff.elements.find(
    (element) => element.elementType === 'Martyria',
  );
  assert.equal(savedMartyria.auto, undefined);
  assert.equal(savedMartyria.note, 'Ga');
  assert.equal(savedMartyria.scale, 'HardChromatic');
  await evaluate(
    `window.__saveSmoke.updateMartyria(window.__saveSmoke.selectedElement, {auto: true}); true`,
  );
  assert.deepEqual(
    await evaluate(`(() => {
    const {auto, note, scale} = window.__saveSmoke.selectedElement;
    return {auto, note, scale};
  })()`),
    { auto: true, note: 'Pa', scale: 'Diatonic' },
  );
  assert.equal(await dirty(), true);
  const autoMartyriaScore = await serializeCurrentScore();
  await evaluate(`window.__saveSmoke.onFileMenuUndo()`);
  assert.deepEqual(await serializeCurrentScore(), martyriaOnDisk);
  assert.equal(await dirty(), false);
  await evaluate(`window.__saveSmoke.onFileMenuRedo()`);
  assert.deepEqual(await serializeCurrentScore(), autoMartyriaScore);
  assert.equal(await dirty(), true);
  await evaluate(`window.__saveSmoke.onFileMenuUndo()`);
  assert.deepEqual(await serializeCurrentScore(), martyriaOnDisk);
  assert.equal(await dirty(), false);
  console.log(
    'PASS: undoing martyria Auto restores saved manual note and scale; redo restores automatic notation',
  );

  // Recover through the real recovery discovery/open paths, then save while
  // another title edit is pending. Undo and close in the same renderer turn.
  const recoveredId = await evaluate(`window.__saveSmoke.selectedWorkspace.id`);
  const recoveredPath = path.join(profile, 'recovery', `${recoveredId}.json`);
  await evaluate(`
    window.__saveSmoke.updateDocumentProperties({title: 'Recovered content that reaches disk', author: ''});
    window.__saveSmoke.persistRecoverySnapshot(window.__saveSmoke.selectedWorkspace);
  `);
  await evaluate(`
    (async () => {
      const {candidates} = await window.ipcRenderer.invoke('ListRecoveryCandidates');
      const candidate = candidates.find(candidate => candidate.workspaceId === ${JSON.stringify(recoveredId)});
      if (!candidate) { throw new Error('Recovery candidate was not written'); }
      window.__saveSmoke.openRecoveryCandidate(candidate);
      return true;
    })()
  `);
  assert.equal(
    await evaluate(`window.__saveSmoke.selectedWorkspace.isRecovered`),
    true,
  );
  const recoveredGate = path.join(output, 'recovered-write.byzx');
  createFifo(recoveredGate);
  await setPath(recoveredGate);
  await beginSave();
  await evaluate(
    `window.__saveSmoke.updateDocumentProperties({title: 'Undone title must not be recovered', author: ''}); true`,
  );
  const recoveredWritten = JSON.parse(await readFile(recoveredGate, 'utf8'));
  assert.equal(
    recoveredWritten.documentProperties.title,
    'Recovered content that reaches disk',
  );
  result = await endSave();
  assert.equal(result.success, true);
  assert.equal(result.savedContentUnchanged, false);
  assert.equal(
    await evaluate(`window.__saveSmoke.selectedWorkspace.isRecovered`),
    false,
  );
  assert.equal(await dirty(), true);
  const newerRecovery = JSON.parse(
    await readFile(recoveredPath, 'utf8'),
  ).envelope;
  assert.equal(newerRecovery.hasUnsavedChanges, true);
  assert.equal(
    JSON.parse(newerRecovery.score).documentProperties.title,
    'Undone title must not be recovered',
  );
  const closedRecovery = await evaluate(`
    (async () => {
      const editor = window.__saveSmoke;
      const workspace = editor.selectedWorkspace;
      await editor.onFileMenuUndo();
      const clean = !workspace.hasUnsavedChanges;
      const title = workspace.score.documentProperties.title;
      editor.onFileMenuNewScore();
      const closed = await editor.closeWorkspace(workspace);
      return {clean, title, closed};
    })()
  `);
  assert.deepEqual(closedRecovery, {
    clean: true,
    title: 'Recovered content that reaches disk',
    closed: true,
  });
  for (const suffix of ['.json', '.prev.json', '.tmp.json']) {
    await assert.rejects(
      readFile(path.join(profile, 'recovery', `${recoveredId}${suffix}`)),
      { code: 'ENOENT' },
    );
  }
  const remainingRecovery = await evaluate(
    `window.ipcRenderer.invoke('ListRecoveryCandidates')`,
  );
  assert.equal(
    remainingRecovery.candidates.some(
      (candidate) => candidate.workspaceId === recoveredId,
    ),
    false,
  );
  await rm(recoveredGate);
  console.log(
    'PASS: a recovered document saved with newer edits becomes normally clean after undo; immediate close removes all recovery candidates',
  );
  await checkBackgroundTabSave(evaluate);
  await checkMeasurementFailureSave(evaluate);

  await writeFile(
    path.join(output, 'editor.png'),
    (await window.webContents.capturePage()).toPNG(),
  );
}

void run().then(
  () => app.exit(0),
  (error) => {
    console.error(error);
    // Release blocked filesystem workers before Electron tears down libuv.
    // These descriptors are closed by process exit after the workers unblock.
    for (const filePath of fifoPaths) {
      try {
        if (lstatSync(filePath).isFIFO()) {
          openSync(filePath, constants.O_RDWR | constants.O_NONBLOCK);
        }
      } catch (cleanupError) {
        if (cleanupError.code !== 'ENOENT') {
          console.error(cleanupError);
        }
      }
    }
    app.exit(1);
  },
);
