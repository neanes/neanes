// Drives real editor input against a build with VITE_LAYOUT_VERIFY_ENABLED and
// fails if any interactive layout differs from a fresh full layout.
//
// Usage: node tests/integration/layout/verify-edits.mjs [--skip-build]
//        [--only <fixture name>] [--background] [--list]
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { createSmokeApp } from '../mcp/smokeApp.mjs';
import { eventually } from '../mcp/smokePolling.mjs';
import { arabicRtlScore } from './arabicRtl.mjs';
import { richTextSignsScore } from './richTextSigns.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const committedFixture = path.join(here, 'fixtures', 'verify-layout.byzx');
const scrollTest =
  process.env.NEANES_LAYOUT_VERIFY_SCROLL_TEST ??
  path.resolve(process.cwd(), '..', '..', '..', 'scroll-test.byz');
const generatedTypes = [
  'Gorgon',
  'FthoraTop',
  'FthoraBottom',
  'Accidentals',
  'Measures',
  'Ison',
  'Random',
  'DropCaps',
];

const argv = process.argv.slice(2);
const only = argv.includes('--only') ? argv[argv.indexOf('--only') + 1] : null;
// Keep the app from taking focus, so typing elsewhere does not reach it.
// The edits are sent through the debugger with focus emulated, so the window
// need not be active; it keeps rendering while other windows cover it.
const background = argv.includes('--background');

// Run in the main process before the window opens: show windows without
// activating them, never focus them, and keep covered windows rendering.
const backgroundScript = `(() => {
  const { app, BrowserWindow } = process
    .getBuiltinModule('module')
    .createRequire(process.cwd() + '/package.json')('electron');
  BrowserWindow.prototype.show = function () {
    this.showInactive();
  };
  BrowserWindow.prototype.focus = function () {};
  app.focus = () => {};
  const keepRendering = (window) =>
    window.webContents.setBackgroundThrottling(false);
  BrowserWindow.getAllWindows().forEach(keepRendering);
  app.on('browser-window-created', (_, window) => keepRendering(window));
})()`;

const fixtures = [
  { name: 'scroll-test', file: scrollTest, copy: true },
  { name: 'verify-layout', file: committedFixture, copy: true },
  {
    name: 'verify-layout-rtl',
    file: committedFixture,
    change: arabicRtlScore,
    rtl: true,
  },
  {
    name: 'verify-layout-signs',
    file: committedFixture,
    change: richTextSignsScore,
  },
  ...generatedTypes.map((type) => ({ name: `generated-${type}`, type })),
];

if (argv.includes('--list')) {
  for (const fixture of fixtures) {
    console.log(fixture.name);
  }
  process.exit(0);
}

if (!argv.includes('--skip-build')) {
  const build = spawnSync('npx', ['vite', 'build'], {
    stdio: 'inherit',
    env: { ...process.env, VITE_LAYOUT_VERIFY_ENABLED: 'true' },
  });
  assert.equal(build.status, 0, 'vite build failed');
}

const work = await mkdtemp(path.join(tmpdir(), 'neanes-layout-verify-'));

async function prepareFile(fixture) {
  if (fixture.type) {
    return null;
  }
  if (!existsSync(fixture.file)) {
    return undefined;
  }
  const target = path.join(
    work,
    `${fixture.name}${path.extname(fixture.file)}`,
  );
  if (fixture.change) {
    const score = JSON.parse(await readFile(fixture.file, 'utf8'));
    await writeFile(target, JSON.stringify(fixture.change(score)));
  } else {
    await copyFile(fixture.file, target);
  }
  return target;
}

function createDriver(socket, main) {
  const { send, evaluate } = socket;
  const editor = (expression) =>
    evaluate(`(() => { const e = window._editor; ${expression} })()`);

  async function frame() {
    await evaluate(
      'new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))',
    );
  }

  async function key(code, { key: keyName, text, modifiers = 0 } = {}) {
    const keyValue =
      keyName ?? (code.startsWith('Key') ? code.slice(3).toLowerCase() : code);
    // A letter key's code comes from the key, not the typed character: '&'
    // would send 38, the code for ArrowUp.
    const windowsVirtualKeyCode =
      keyCodes[code] ??
      (code.startsWith('Key')
        ? code.charCodeAt(3)
        : keyValue.toUpperCase().charCodeAt(0));
    await send('Input.dispatchKeyEvent', {
      type: text ? 'keyDown' : 'rawKeyDown',
      code,
      key: keyValue,
      text,
      modifiers,
      windowsVirtualKeyCode,
    });
    await send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      code,
      key: keyValue,
      modifiers,
      windowsVirtualKeyCode,
    });
  }

  // Start composing text as an input method does, then press a key that the
  // input method handles itself.
  async function composeAndPress(text, code) {
    await send('Input.imeSetComposition', {
      text,
      selectionStart: text.length,
      selectionEnd: text.length,
    });
    await send('Input.dispatchKeyEvent', {
      type: 'rawKeyDown',
      code,
      key: code,
      // The code browsers report for a key handled by an input method.
      windowsVirtualKeyCode: 229,
    });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: code });
  }

  // Commit text, ending any composition.
  async function insertText(text) {
    await send('Input.insertText', { text });
  }

  // afterPress runs while the button is held. It can return another point to
  // release the button there.
  async function clickAt(point, afterPress) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
    const button = { ...point, button: 'left', clickCount: 1 };
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...button });
    let releasePoint;
    try {
      releasePoint = await afterPress?.();
      if (releasePoint) {
        await send('Input.dispatchMouseEvent', {
          type: 'mouseMoved',
          ...releasePoint,
          button: 'left',
          buttons: 1,
        });
      }
    } finally {
      await send('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        ...button,
        ...releasePoint,
      });
    }
  }

  // Click the center of the first element matching an expression that
  // returns a DOM element.
  async function click(elementExpression, label, afterPress) {
    const point = await eventually(async () => {
      const result = await evaluate(`(() => {
        const node = ${elementExpression};
        if (!node) return null;
        node.scrollIntoView({ block: 'center', inline: 'center' });
        const r = node.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      })()`);
      assert.ok(result, `Could not find ${label}`);
      return result;
    });
    await frame();
    // Measure again after scrolling settles, and aim at a point where the
    // element is on top: neighbors can overlap it (long lyrics, say).
    const settled = await evaluate(`(() => {
      const node = ${elementExpression};
      const r = node.getBoundingClientRect();
      for (const fy of [0.5, 0.25, 0.75]) {
        for (const fx of [0.5, 0.25, 0.75, 0.1, 0.9]) {
          const x = r.x + r.width * fx;
          const y = r.y + r.height * fy;
          const hit = document.elementFromPoint(x, y);
          if (hit !== null && node.contains(hit)) {
            return { x, y };
          }
        }
      }
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`);
    await clickAt(settled ?? point, afterPress);
  }

  async function verifyState() {
    return evaluate('window.__neanesLayoutVerify ?? null');
  }

  let lastChecks = 0;

  // Run one edit and require at least one new verified layout without a
  // difference.
  async function edit(label, action) {
    const before = (await verifyState())?.checks ?? 0;
    await action();
    let state;
    try {
      state = await eventually(
        async () => {
          const current = await verifyState();
          assert.ok(
            current && current.checks > before,
            `${label}: no interactive layout ran`,
          );
          return current;
        },
        { timeoutMs: 10_000, intervalMs: 50 },
      );
    } catch (error) {
      throw new Error(`${label}: ${error.message}`);
    }
    // Let debounced follow-up layouts run as well.
    await frame();
    await delay(400);
    await frame();
    state = await verifyState();
    if (state.failures > 0) {
      throw new Error(
        `${label}: layout differs from a full layout: ${JSON.stringify(state.firstDifference)}`,
      );
    }
    console.log(`  ok ${label} (${state.checks - before} checks)`);
    lastChecks = state.checks;
  }

  async function select(indexExpression) {
    await editor(`
      const elements = e.elements.value;
      const index = ${indexExpression};
      e.selectedElement.value = elements[Math.max(0, Math.min(index, elements.length - 1))];
    `);
    await frame();
  }

  async function entryMode() {
    return editor('return e.selectedWorkspace.value.entryMode;');
  }

  async function setInsertMode() {
    for (let attempt = 0; attempt < 3; attempt++) {
      if ((await entryMode()) === 'Insert') {
        return;
      }
      await key('KeyI', { modifiers: CTRL });
      await frame();
    }
    assert.equal(
      await entryMode(),
      'Insert',
      'Could not switch to Insert mode',
    );
  }

  async function elementCount() {
    return editor('return e.elements.value.length;');
  }

  async function menu(channel, ...args) {
    await main(
      `process.getBuiltinModule('module').createRequire(process.cwd()+'/package.json')('electron').BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('index.html')).webContents.send(${[
        channel,
        ...args,
      ]
        .map((value) => JSON.stringify(value))
        .join(',')})`,
    );
  }

  return {
    evaluate,
    editor,
    key,
    composeAndPress,
    insertText,
    click,
    clickAt,
    frame,
    edit,
    select,
    setInsertMode,
    elementCount,
    menu,
    verifyState,
    get lastChecks() {
      return lastChecks;
    },
  };
}

const CTRL = 2;
const SHIFT = 8;
const keyCodes = {
  Backspace: 8,
  Tab: 9,
  Enter: 13,
  Escape: 27,
  Delete: 46,
  // Without an entry, '.' would send 46, the code for Delete.
  Period: 190,
};

async function verifyBarNeumeClick({
  click,
  edit,
  editor,
  evaluate,
  insertText,
  key,
  select,
}) {
  // The second and fifth notes in verify-layout.byzx start on the same line,
  // and the fifth draws the bar before it.
  // Edit before the general scenario moves them.
  const { lyricId, barId, sameLine, hasBar } = await editor(`
    const notes = e.elements.value.filter((x) => x.elementType === 'Note');
    const lyric = notes[1];
    const bar = notes[4];
    return {
      lyricId: lyric.id,
      barId: bar.id,
      sameLine: lyric.page === bar.page && lyric.line === bar.line,
      hasBar: bar.measureBarLeft != null,
    };
  `);
  assert.ok(
    sameLine && hasBar,
    'Expected the edited lyric and bar to share a line',
  );
  const lyricBox = `document.querySelector('#element-${lyricId} .lyrics')`;
  const barNeume = `document.querySelector('#element-${barId} .syllable-box')`;
  const lyric = 'καλλιφωνότατα';

  // Every layout of its line replaces the node of a note with an indicator.
  const toggleIndicator = async () => {
    await select(`elements.findIndex((x) => x.id === ${barId})`);
    await key('KeyQ');
  };
  await edit('add a note indicator', toggleIndicator);

  await edit('commit lyrics by clicking a neume with a bar', async () => {
    await click(lyricBox, 'lyric before a bar');
    await evaluate(`(() => {
      const lyric = ${lyricBox};
      if (document.activeElement !== lyric) {
        throw new Error('Lyrics did not take focus');
      }
      const range = document.createRange();
      range.selectNodeContents(lyric);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      ${barNeume}.addEventListener('mousedown', (event) => {
        window.__layoutVerifyPressedNeume = event.currentTarget;
      }, { once: true });
    })()`);
    await insertText(lyric);
    await click(barNeume, 'neume with a bar', async () => {
      // Hold the button until the lyric's blur has replaced the pressed node.
      await eventually(async () =>
        assert.ok(
          await evaluate(`(() => {
            const pressed = window.__layoutVerifyPressedNeume;
            return pressed && !pressed.isConnected && ${barNeume} !== null;
          })()`),
          'Layout did not replace the pressed neume before mouse release',
        ),
      );
      await evaluate('delete window.__layoutVerifyPressedNeume');
    });
    assert.equal(
      await editor(
        `return e.elements.value.find((x) => x.id === ${lyricId}).lyrics;`,
      ),
      lyric,
      'The lyric did not commit when the bar neume was pressed',
    );
    assert.equal(
      await editor('return e.selectedElement.value?.id;'),
      barId,
      'The bar neume was not selected after its node was replaced',
    );
  });
  await edit('remove the note indicator', toggleIndicator);
}

// A layout can slide a pressed neume away from the pointer, so that the button
// is released over blank page space.
async function verifyReleaseOnBlankPage({
  click,
  clickAt,
  editor,
  evaluate,
  frame,
}) {
  const noteId = await editor(
    "return e.elements.value.find((x) => x.elementType === 'Note').id;",
  );
  const neume = `document.querySelector('#element-${noteId} .syllable-box')`;
  const selectedId = () =>
    editor('return e.selectedElement.value?.id ?? null;');
  let blankPoint;
  await click(neume, 'neume to release on blank space', async () => {
    blankPoint = await evaluate(`(() => {
      const page = ${neume}.closest('.page');
      const r = page.getBoundingClientRect();
      for (let y = Math.max(r.top, 0) + 5; y < Math.min(r.bottom, innerHeight); y += 10) {
        for (let x = Math.max(r.left, 0) + 5; x < Math.min(r.right, innerWidth); x += 10) {
          if (document.elementFromPoint(x, y) === page) {
            return { x, y };
          }
        }
      }
      return null;
    })()`);
    assert.ok(blankPoint, 'Could not find blank page space');
    return blankPoint;
  });
  await frame();
  assert.equal(
    await selectedId(),
    noteId,
    'Releasing the button on blank page space cleared the selection',
  );

  // A click that starts on blank space still clears the selection.
  await evaluate('getSelection().removeAllRanges()');
  await clickAt(blankPoint);
  await frame();
  assert.equal(
    await selectedId(),
    null,
    'Clicking blank page space did not clear the selection',
  );
  console.log('  ok release on blank page space');
}

// A value typed in the Properties pane belongs to the note it was typed for,
// even when the next click selects another note.
async function verifyPendingPropertyValue({
  click,
  edit,
  editor,
  evaluate,
  insertText,
  select,
}) {
  const notes = await editor(`
    return e.elements.value
      .map((x, index) => ({ type: x.elementType, id: x.id, index, spaceAfter: x.spaceAfter }))
      .filter((x) => x.type === 'Note')
      .slice(0, 2);
  `);
  const [first, second] = notes;
  const spaceAfter = (id) =>
    editor(`return e.elements.value.find((x) => x.id === ${id}).spaceAfter;`);
  const input = "document.querySelector('#properties-neume-space-after')";
  await select(String(first.index));
  await edit('commit a property by clicking a neume', async () => {
    await click(input, 'space after input');
    await evaluate(`${input}.select()`);
    await insertText('5');
    await click(
      `document.querySelector('#element-${second.id} .syllable-box')`,
      'neume after a property edit',
    );
  });
  assert.notEqual(
    await spaceAfter(first.id),
    first.spaceAfter,
    'The typed value was lost',
  );
  assert.equal(
    await spaceAfter(second.id),
    second.spaceAfter,
    'The typed value was applied to the clicked neume',
  );
  assert.equal(
    await editor('return e.selectedElement.value?.id;'),
    second.id,
    'The clicked neume was not selected',
  );
}

async function runEdits(driver, rtl) {
  const lyric = rtl ? 'آمين' : 'καλλιφωνότατα';
  const {
    editor,
    key,
    composeAndPress,
    insertText,
    click,
    edit,
    select,
    setInsertMode,
    elementCount,
  } = driver;
  const noteIndex = (which) => `(() => {
    const elements = e.elements.value;
    const notes = elements.map((x, i) => [x, i]).filter(([x]) => x.elementType === 'Note');
    if (notes.length === 0) return 0;
    const pick = ${which};
    return notes[Math.max(0, Math.min(notes.length - 1, pick(notes.length)))][1];
  })()`;
  const selectedNote = () =>
    editor(
      `const s = e.selectedElement.value; return s && { type: s.elementType, gorgon: s.gorgonNeume ?? null, lineBreak: s.lineBreak, lyrics: s.lyrics ?? null, alignRight: s.alignRight ?? null };`,
    );

  // Gorgon on a note in the middle of the score. Prefer a plain neume that
  // accepts a gorgon; random fixtures contain neumes that do not.
  const gorgonIndex = await editor(`
    const elements = e.elements.value;
    const plain = elements.map((x, i) => [x, i]).filter(([x]) => x.elementType === 'Note' && ['Oligon', 'Ison', 'Apostrophos'].includes(x.quantitativeNeume));
    return plain.length ? plain[Math.floor(plain.length / 2)][1] : ${noteIndex('(n) => Math.floor(n / 2)')};
  `);
  await select(String(gorgonIndex));
  assert.equal((await selectedNote()).type, 'Note');
  const gorgonBefore = (await selectedNote()).gorgon;
  await edit('toggle gorgon', () => key('KeyG'));
  assert.notEqual(
    (await selectedNote()).gorgon,
    gorgonBefore,
    'Gorgon did not change',
  );
  await edit('toggle gorgon back', () => key('KeyG'));

  // Insert at the start, middle and end.
  await setInsertMode();
  for (const [label, position] of [
    ['start', noteIndex('() => 0')],
    ['middle', noteIndex('(n) => Math.floor(n / 2)')],
    ['end', noteIndex('(n) => n - 1')],
  ]) {
    await select(position);
    const before = await elementCount();
    await edit(`insert neume at ${label}`, () => key('KeyK'));
    assert.equal(await elementCount(), before + 1, `Insert at ${label} failed`);
    await edit(`insert second neume at ${label}`, () => key('KeyK'));
    const afterInsert = await elementCount();
    await edit(`delete at ${label}`, () => key('Backspace'));
    assert.equal(
      await elementCount(),
      afterInsert - 1,
      `Delete at ${label} failed`,
    );
  }

  // Undo and redo.
  const beforeUndo = await elementCount();
  await edit('undo', () => key('KeyZ', { modifiers: CTRL }));
  assert.notEqual(
    await elementCount(),
    beforeUndo,
    'Undo did not change the score',
  );
  await edit('redo', () =>
    driver
      .evaluate("navigator.platform.startsWith('Mac')")
      .then((mac) =>
        mac
          ? key('KeyZ', { modifiers: CTRL | SHIFT })
          : key('KeyY', { modifiers: CTRL }),
      ),
  );
  assert.equal(
    await elementCount(),
    beforeUndo,
    'Redo did not restore the score',
  );

  // Commit lyrics on a visible note, first with Tab and then by clicking away.
  // A note with a lyric: an empty lyric box has no size, and a neighbor's
  // long lyric can cover it (the Random fixture's are uuids). It needs a note
  // on each side for Tab and Shift+Tab to move to.
  const lyricIndex = await editor(`
    const elements = e.elements.value;
    const notes = elements.map((x, i) => [x, i]).filter(([x]) => x.elementType === 'Note');
    return (notes.slice(1, -1).find(([x]) => x.lyrics !== '') ?? notes[1])[1];
  `);
  await select(String(lyricIndex));
  const lyricNoteId = await editor(`
    const { id, page } = e.selectedElement.value;
    document.querySelectorAll('.page')[page - 1]?.scrollIntoView({ block: 'center' });
    return id;
  `);
  const lyricBox = `document.querySelector('#element-${lyricNoteId} .lyrics')`;
  async function typeLyric(text) {
    await click(lyricBox, 'lyrics of a note');
    await eventually(async () =>
      assert.ok(
        await driver.evaluate(`document.activeElement === ${lyricBox}`),
        'Lyrics did not take focus',
      ),
    );
    await driver.evaluate(`(() => {
      const range = document.createRange();
      range.selectNodeContents(document.activeElement);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    })()`);
    for (const character of text) {
      await key('KeyA', { key: character, text: character });
    }
  }
  const committedLyric = () =>
    editor(`return e.elements.value.find((x) => x.id === ${lyricNoteId})
      ?.lyrics.replaceAll('ـ', '');`);

  const { previousNoteId, nextNoteId } = await editor(`
    const notes = e.elements.value.filter((x) => x.elementType === 'Note');
    const index = notes.findIndex((x) => x.id === ${lyricNoteId});
    return { previousNoteId: notes[index - 1].id, nextNoteId: notes[index + 1].id };
  `);
  // The re-layout can remount a lyric, so compare owners rather than nodes.
  // Focus moves once the layout is published, which on a large score can come
  // after the verified layout.
  const assertLyricFocus = (noteId, message) =>
    eventually(async () =>
      assert.equal(
        await driver.evaluate(
          `document.activeElement.matches('.lyrics') ? document.activeElement.closest('[id^=element-]')?.id : null`,
        ),
        `element-${noteId}`,
        message,
      ),
    );

  const tabLyric = rtl ? 'سلام' : 'δοκιμή';
  await edit('commit lyrics with Tab', async () => {
    await typeLyric(tabLyric);
    await key('Tab', { key: 'Tab' });
  });
  assert.equal(await committedLyric(), tabLyric, 'Tab did not commit lyrics');
  await assertLyricFocus(
    nextNoteId,
    'Focus did not move to the next lyric after Tab',
  );

  // Shift+Tab commits and moves back.
  const shiftTabLyric = rtl ? 'نور' : 'ἀμήν';
  await edit('commit lyrics with Shift+Tab', async () => {
    await typeLyric(shiftTabLyric);
    await key('Tab', { key: 'Tab', modifiers: SHIFT });
  });
  assert.equal(
    await committedLyric(),
    shiftTabLyric,
    'Shift+Tab did not commit lyrics',
  );
  await assertLyricFocus(
    previousNoteId,
    'Focus did not move to the previous lyric after Shift+Tab',
  );

  // Markup typed as a lyric is literal text: it is saved escaped and shown as
  // typed. Starting a melisma saves the same text, which must not be escaped
  // again. An RTL lyric keeps its melisma suffix, so skip that step there.
  const markup = '<b>&amp;</b>';
  for (const suffix of rtl ? [''] : ['', '_']) {
    await edit(`commit markup${suffix} in lyrics with Tab`, async () => {
      await typeLyric(markup + suffix);
      await key('Tab', { key: 'Tab' });
    });
    await assertLyricFocus(
      nextNoteId,
      'Focus did not move to the next lyric after typing markup',
    );
    assert.equal(
      await committedLyric(),
      '&lt;b&gt;&amp;amp;&lt;/b&gt;',
      'Markup in lyrics was not saved as escaped text',
    );
    assert.equal(
      await driver.evaluate(`${lyricBox}.textContent.replaceAll('ـ', '')`),
      markup,
      'Markup in lyrics was not shown as typed',
    );
  }

  // Text typed right after a quick second Tab goes to the lyric it moved to.
  // Nothing is edited before the first Tab, so that no layout delays the
  // second.
  const [skippedNote, typedNote] = await editor(`
    const notes = e.elements.value.filter((x) => x.elementType === 'Note');
    const index = notes.findIndex((x) => x.id === ${lyricNoteId});
    return notes.slice(index + 1, index + 3).map(({ id, lyrics }) => ({ id, lyrics }));
  `);
  const lyricsOf = (id) =>
    editor(`return e.elements.value.find((x) => x.id === ${id}).lyrics;`);
  const quickLyric = rtl ? 'س' : 'ξ';
  await click(lyricBox, 'lyrics of a note');
  await assertLyricFocus(lyricNoteId, 'Lyrics did not take focus');
  await edit('type after a quick second Tab', async () => {
    await key('Tab', { key: 'Tab' });
    await key('Tab', { key: 'Tab' });
    await key('KeyA', { key: quickLyric, text: quickLyric });
    await assertLyricFocus(
      typedNote.id,
      'Focus did not move two lyrics after a quick second Tab',
    );
    await key('Tab', { key: 'Tab' });
  });
  assert.equal(
    await lyricsOf(skippedNote.id),
    skippedNote.lyrics,
    'Typing after a quick second Tab changed the skipped lyric',
  );
  assert.equal(
    (await lyricsOf(typedNote.id)).replaceAll('ـ', ''),
    quickLyric,
    'Typing after a quick second Tab did not reach the lyric',
  );

  // Shift+Tab from the first lyric moves to the drop cap before it. The lyric
  // stays selected, but Tab must return to it, not to the one after it.
  const firstNoteId = await editor(`
    const elements = e.elements.value;
    const index = elements.findIndex((x) => x.elementType === 'Note');
    return elements[index - 1]?.elementType === 'DropCap' ? elements[index].id : null;
  `);
  if (firstNoteId !== null) {
    await driver.evaluate(
      `document.querySelector('#element-${firstNoteId} .lyrics').focus()`,
    );
    await assertLyricFocus(firstNoteId, 'The first lyric did not take focus');
    await key('Tab', { key: 'Tab', modifiers: SHIFT });
    assert.ok(
      await driver.evaluate(`document.activeElement.matches('.drop-cap')`),
      'Shift+Tab from the first lyric did not move to the drop cap',
    );
    await key('Tab', { key: 'Tab' });
    await driver.frame();
    await assertLyricFocus(
      firstNoteId,
      'Tab from the drop cap did not return to the first lyric',
    );
    console.log('  ok Tab from a drop cap');
  }

  // Tab belongs to the input method while it is composing.
  const lyricBeforeComposing = await committedLyric();
  await click(lyricBox, 'lyrics of a note');
  await assertLyricFocus(lyricNoteId, 'Lyrics did not take focus');
  await composeAndPress(quickLyric, 'Tab');
  await driver.frame();
  assert.equal(
    await committedLyric(),
    lyricBeforeComposing,
    'Tab committed lyrics while an input method was composing',
  );
  await assertLyricFocus(
    lyricNoteId,
    'Tab left the lyric while an input method was composing',
  );
  await insertText(quickLyric);
  console.log('  ok Tab while an input method is composing');

  const neumeId = await editor(
    `return e.elements.value[${noteIndex('() => 0')}].id;`,
  );
  const neumeTarget = JSON.stringify(`#element-${neumeId} .syllable-box`);
  await edit('commit lyrics by clicking a neume', async () => {
    await typeLyric(lyric);
    await click(`document.querySelector(${neumeTarget})`, 'first neume');
  });
  assert.equal(await committedLyric(), lyric, 'Lyrics were not committed');
  assert.equal(await editor('return e.selectedElement.value?.id;'), neumeId);
  assert.ok(
    !(await driver.evaluate('document.activeElement.matches(".lyrics")')),
    'Lyrics retained focus after clicking a neume',
  );
  const beforeShortcut = await elementCount();
  await edit('insert neume after leaving lyrics', () =>
    key('KeyK', { text: 'k' }),
  );
  assert.equal(await elementCount(), beforeShortcut + 1);

  // Toggle a line break from the toolbar on a note in the middle.
  await select(noteIndex('(n) => Math.floor(n / 3)'));
  const lineBreakButton =
    "document.querySelector('.toolbar-rest button.toolbar-icon')";
  const lineBreakBefore = (await selectedNote()).lineBreak;
  await edit('toggle line break', () =>
    click(lineBreakButton, 'line break button'),
  );
  assert.notEqual(
    (await selectedNote()).lineBreak,
    lineBreakBefore,
    'Line break did not change',
  );
  await edit('toggle line break back', () =>
    click(lineBreakButton, 'line break button'),
  );

  // Edit a martyria: toggle right alignment from its toolbar.
  const martyriaIndex = await editor(
    "const elements = e.elements.value; const all = elements.map((x, i) => [x, i]).filter(([x]) => x.elementType === 'Martyria'); return all.length ? all[Math.floor(all.length / 2)][1] : -1;",
  );
  if (martyriaIndex < 0) {
    // Insert one with the martyria key so every fixture edits a martyria.
    await select(noteIndex('(n) => Math.floor(n / 2)'));
    await edit('insert martyria', () => key('KeyY'));
  } else {
    await select(String(martyriaIndex));
  }
  assert.equal((await selectedNote()).type, 'Martyria');
  const alignRightButton =
    "[...document.querySelectorAll('button[aria-label]')].find((b) => b.getAttribute('aria-label').startsWith('Align Right'))";
  const alignBefore = (await selectedNote()).alignRight;
  await edit('toggle martyria right alignment', () =>
    click(alignRightButton, 'martyria align right button'),
  );
  assert.notEqual(
    (await selectedNote()).alignRight,
    alignBefore,
    'Martyria did not change',
  );
  await edit('toggle martyria right alignment back', () =>
    click(alignRightButton, 'martyria align right button'),
  );

  // Page setup: change the neume spacing in the dialog.
  const pageSetup = () =>
    editor('return JSON.stringify(e.score.value.pageSetup);');
  const pageSetupBefore = await pageSetup();
  await driver.menu('FileMenuPageSetup');
  const spacing = "document.querySelector('#page-setup-dialog-neume-spacing')";
  await eventually(async () =>
    assert.ok(
      await driver.evaluate("!!document.querySelector('#page-setup-form')"),
      'Page setup did not open',
    ),
  );
  await click(
    "[...document.querySelectorAll('[role=tab]')].find((tab) => tab.getAttribute('aria-controls') && tab.id.endsWith('spacing')) ?? document.querySelectorAll('[role=tab]')[2]",
    'spacing tab',
  );
  await eventually(async () =>
    assert.ok(
      await driver.evaluate(`!!${spacing}`),
      'Spacing tab did not open',
    ),
  );
  await click(spacing, 'neume spacing input');
  await driver.evaluate(`${spacing}.select()`);
  const current = Number(await driver.evaluate(`${spacing}.value`));
  const next = String(Math.round((current + 0.5) * 100) / 100);
  for (const character of next) {
    await key(character === '.' ? 'Period' : `Digit${character}`, {
      key: character,
      text: character,
    });
  }
  await key('Tab', { key: 'Tab' });
  await edit('change page setup', () =>
    click(
      "document.querySelector('button[type=submit][form=page-setup-form]')",
      'page setup update button',
    ),
  );
  assert.notEqual(
    await pageSetup(),
    pageSetupBefore,
    'Page setup did not change',
  );
  await edit('undo page setup', () => key('KeyZ', { modifiers: CTRL }));
  assert.equal(await pageSetup(), pageSetupBefore, 'Page setup undo failed');
}

let failures = 0;
const selected = fixtures.filter(
  (fixture) => only === null || fixture.name === only,
);
assert.ok(selected.length > 0, `No fixture named ${only}`);
try {
  for (const fixture of selected) {
    const file = await prepareFile(fixture);
    if (file === undefined) {
      console.log(`SKIP ${fixture.name}: ${fixture.file} does not exist`);
      continue;
    }
    console.log(`${fixture.name}`);
    const app = await createSmokeApp('neanes-layout-verify-');
    try {
      app.start({
        appArgs: file === null ? [process.cwd()] : [process.cwd(), file],
        args: ['--remote-debugging-port=0', '--inspect=0'],
      });
      const socket = await app.debugger('renderer');
      const { evaluate: main } = await app.debugger('main');
      if (background) {
        await main(backgroundScript);
      }
      await app.ready();
      await socket.send('Emulation.setFocusEmulationEnabled', {
        enabled: true,
      });
      const driver = createDriver(socket, main);
      if (fixture.type) {
        await driver.menu('GenerateTestFile', fixture.type);
      }
      const expectedName = file === null ? null : path.basename(file);
      await eventually(
        async () => {
          const state = await driver.editor(
            'return { path: e.selectedWorkspace.value.filePath, count: e.elements.value.length, loading: document.querySelector(".page") === null };',
          );
          assert.ok(
            !state.loading && state.count > 1,
            'Document is not loaded',
          );
          if (expectedName !== null) {
            assert.ok(
              state.path?.endsWith(expectedName),
              `Opened ${state.path}`,
            );
          }
        },
        { timeoutMs: 60_000, intervalMs: 200 },
      );
      // Let text box heights and fonts settle before the first edit.
      await delay(1000);
      const initial = await driver.verifyState();
      if (initial?.failures) {
        throw new Error(
          `initial layout differs from a full layout: ${JSON.stringify(initial.firstDifference)}`,
        );
      }
      if (fixture.name === 'verify-layout') {
        await verifyBarNeumeClick(driver);
        await verifyReleaseOnBlankPage(driver);
        await verifyPendingPropertyValue(driver);
        await driver.edit('undo the property', () =>
          driver.key('KeyZ', { modifiers: CTRL }),
        );
      }
      await runEdits(driver, fixture.rtl === true);
      const final = await driver.verifyState();
      console.log(`PASS ${fixture.name}: ${final.checks} verified layouts`);
    } catch (error) {
      failures++;
      console.error(`FAIL ${fixture.name}: ${error.stack ?? error}`);
      const errors = app
        .log()
        .split('\n')
        .filter((line) => line.includes('Layout verification failed'))
        .slice(0, 3);
      if (errors.length) {
        console.error(errors.join('\n'));
      }
    } finally {
      await app.close();
    }
  }
} finally {
  await rm(work, { recursive: true, force: true });
}

if (failures > 0) {
  console.error(`${failures} fixture(s) failed`);
  process.exit(1);
}
console.log('All fixtures passed.');
