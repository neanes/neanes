// Compare the bars that master and this checkout draw in Bars Only, from the
// same input. See tests/README.md.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { createSmokeApp } from '../mcp/smokeApp.mjs';
import {
  compareBars,
  editingRules,
  loadingRules,
} from './barParityCompare.mjs';
import { createBarParity } from './barParityPage.mjs';

// The last master commit before bars were stored between elements.
const baselineCommit = '81aeab59';
const allParts = ['editing', 'loading', 'pairs', 'corpus'];

const { values } = parseArgs({
  options: {
    baseline: { type: 'string' },
    candidate: { type: 'string', default: process.cwd() },
    corpus: { type: 'string' },
    part: { type: 'string', multiple: true, default: allParts },
  },
});
const parts = values.part;
assert.ok(
  values.baseline && (values.corpus || !parts.includes('corpus')),
  'Usage: bar-parity.mjs --baseline <master build> --corpus <folder of .byzx files> [--candidate <build>] [--part editing|loading|pairs|corpus]...',
);
for (const part of parts) {
  assert.ok(allParts.includes(part), `Unknown part: ${part}`);
}

async function readScores(folder) {
  const names = await readdir(folder, { recursive: true });
  const scores = names.filter((name) => name.endsWith('.byzx')).sort();
  assert.ok(scores.length > 0, `No .byzx files in ${folder}`);
  return Promise.all(
    scores.map(async (name) => ({
      name,
      json: JSON.parse(await readFile(path.join(folder, name), 'utf8')),
    })),
  );
}

// Starts a build once for all the cases.
async function open(app, build) {
  app.start({ appArgs: [path.resolve(build)] });
  await app.ready();
  const { evaluate } = await app.debugger();
  // Calls wait for each other in the renderer.
  const options = { timeoutMs: 15 * 60_000 };
  const info = await evaluate(
    `(async () => {
      const api = window.__neanesBarParity;
      if (api === undefined) {
        return null;
      }
      window.__barParity = (${createBarParity})(api);
      await Promise.all([...document.fonts].map((font) => font.load()));
      return { commit: api.commit, sourceChanged: api.sourceChanged };
    })()`,
    options,
  );
  assert.ok(info, `${build} was not built with parity-build.mjs`);
  return {
    ...info,
    call: (method, ...args) =>
      evaluate(
        `window.__barParity[${JSON.stringify(method)}](...${JSON.stringify(args)})`,
        options,
      ),
  };
}

const files = parts.includes('corpus') ? await readScores(values.corpus) : [];
const apps = await Promise.all(
  ['master', 'branch'].map((name) => createSmokeApp(`neanes-bars-${name}-`)),
);
try {
  const [master, branch] = await Promise.all([
    open(apps[0], values.baseline),
    open(apps[1], values.candidate),
  ]);
  assert.ok(
    master.commit.startsWith(baselineCommit) && !master.sourceChanged,
    `The baseline must be an unchanged build of ${baselineCommit}, not ${master.commit}`,
  );
  console.log(
    `Comparing ${branch.commit}${branch.sourceChanged ? ' with changes' : ''} to ${master.commit}`,
  );

  const { ruleCounts, unexpected, failures } = await compareBars(
    master,
    branch,
    { files, parts, log: console.log },
  );

  console.log('Approved differences:');
  for (const { id, reason } of [...loadingRules, ...editingRules]) {
    console.log(`  ${ruleCounts.get(id)?.count ?? 0} ${id}: ${reason}`);
  }
  const sorted = [...unexpected].sort(([, a], [, b]) => b.count - a.count);
  for (const [name, { count, example }] of sorted) {
    console.error(`Unexpected (${count}): ${name}\n      ${example}`);
  }
  for (const failure of failures) {
    console.error(`Failed: ${failure}`);
  }
  // A rule that matches nothing is out of date.
  const unused = allParts.every((part) => parts.includes(part))
    ? [...loadingRules, ...editingRules].filter(({ id }) => !ruleCounts.has(id))
    : [];
  assert.deepEqual(
    {
      unexpected: unexpected.size,
      failures: failures.length,
      unused: unused.map(({ id }) => id),
    },
    { unexpected: 0, failures: 0, unused: [] },
  );
  console.log('Bar parity passed.');
} finally {
  await Promise.all(apps.map((app) => app.close()));
}
