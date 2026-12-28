import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { access, copyFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import electron from 'electron';

const root = path.resolve(fileURLToPath(new URL('../../..', import.meta.url)));
await access(path.join(root, 'dist', 'index.html'));
await access(path.join(root, 'dist-electron', 'main', 'index.js'));
const temporary = await mkdtemp(path.join(os.tmpdir(), 'neanes-silent-'));

const good = path.join(temporary, 'good.byzx');
await copyFile(path.join(root, 'tests', 'Melisma Test.byzx'), good);

const broken = path.join(temporary, 'broken.byzx');
await writeFile(broken, '{ not json');
const missing = path.join(temporary, 'missing.byzx');

// Resolves only if the app exits by itself.
async function run(profile, ...args) {
  const child = spawn(
    electron,
    [
      root,
      `--user-data-dir=${path.join(temporary, profile)}`,
      '--no-update',
      ...args,
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let output = '';
  child.stdout.on('data', (data) => (output += data));
  child.stderr.on('data', (data) => (output += data));
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    child.kill('SIGKILL');
  }, 45_000);
  try {
    const code = await new Promise((resolve, reject) => {
      child.on('error', reject);
      child.on('close', resolve);
    });
    assert.equal(timedOut, false, `The app did not exit.\n${output}`);
    return { code, output };
  } finally {
    clearTimeout(timer);
  }
}

const formats = [
  ['--silent-pdf', 'pdf'],
  ['--silent-html', 'html'],
  ['--silent-latex', 'byztex'],
];

try {
  await Promise.all(
    formats.map(async ([flag, extension]) => {
      const { code, output } = await run(`good-${extension}`, flag, good);
      assert.equal(code, 0, output);
      assert.match(output, /^Successfully wrote 1 files$/m);
      await access(path.join(temporary, `good.${extension}`));
    }),
  );

  // The files that can't be opened are reported, and don't stop the other one.
  await rm(path.join(temporary, 'good.pdf'));
  await Promise.all(
    formats.map(async ([flag, extension]) => {
      const { code, output } = await run(
        `failures-${extension}`,
        flag,
        broken,
        missing,
        good,
      );
      assert.equal(code, 1, output);
      assert.match(output, /^FAIL .*broken\.byzx \| .*JSON/m);
      assert.match(output, /^FAIL .*missing\.byzx \| ENOENT/m);
      assert.match(output, /^Successfully wrote 1 files$/m);
      assert.match(output, /^Failed to write 2 files$/m);
    }),
  );
  await access(path.join(temporary, 'good.pdf'));
  console.log('Silent export checks passed.');
} finally {
  await rm(temporary, { recursive: true, force: true, maxRetries: 5 });
}
